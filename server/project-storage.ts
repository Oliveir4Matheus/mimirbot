import { lstat, readdir, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";

import type { OverviewScope, MetricAvailability, StorageCategory, StorageCategoryKey } from "../shared/project-overview.ts";
import { attachmentNames } from "./cloud-chat-merge.ts";
import { threadStorageFacts } from "./message-db.ts";
import { projectCwdStatus } from "./project-context.ts";

const SAFE_SEGMENT = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_ENTRIES = 250_000;
const INTERNAL_ROOTS = [
  "workspaces", "task-workspaces", "bots", "checkpoints", "events", "native",
  "evidence", "tool-results", "memory-journal", "attachments", "usage",
] as const;

export interface StorageHistoryFacts {
  bytes: number;
  missingAttachments?: number;
}

export interface MeasureScopeStorageInput {
  dataDir: string;
  scope: OverviewScope;
  project?: { cwd?: string; builtin?: true };
  /** Every identity that belongs to the scope, including archived instances. */
  identities: readonly string[];
  /** Every conversation thread that belongs to the scope. */
  threadIds: readonly string[];
  /** Test seam; production reads message rows and referenced attachments from disk. */
  historyFacts?: (threadIds: readonly string[], dataDir: string) => Promise<StorageHistoryFacts> | StorageHistoryFacts;
}

export interface StorageMeasurement {
  totalBytes: number | null;
  categories: StorageCategory[];
  availability: MetricAvailability;
  notes?: string[];
}

interface Seen {
  files: Set<string>;
  directories: Set<string>;
  entries: number;
  capped: boolean;
}

interface TreeResult {
  bytes: number;
  errors: string[];
  fatal: boolean;
  measured: boolean;
}

function emptyTree(): TreeResult {
  return { bytes: 0, errors: [], fatal: false, measured: true };
}

function inodeKey(stat: { dev: number; ino: number }): string | null {
  return stat.ino === 0 ? null : `${stat.dev}:${stat.ino}`;
}

function inside(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

async function measurePath(
  root: string,
  seen: Seen,
  options: { excludeTopLevel?: ReadonlySet<string>; excludedPrefixes?: readonly string[] } = {},
): Promise<TreeResult> {
  let rootStat;
  try {
    rootStat = await lstat(root);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return emptyTree();
    return { bytes: 0, errors: ["file-unreadable"], fatal: true, measured: false };
  }
  if (rootStat.isSymbolicLink()) return emptyTree();
  if (rootStat.isFile()) {
    const key = inodeKey(rootStat);
    if (key && seen.files.has(key)) return emptyTree();
    if (key) seen.files.add(key);
    seen.entries += 1;
    if (seen.entries > MAX_ENTRIES) seen.capped = true;
    return { bytes: rootStat.size, errors: [], fatal: false, measured: true };
  }
  if (!rootStat.isDirectory()) return emptyTree();

  const excluded = options.excludedPrefixes?.map((prefix) => resolve(prefix)) ?? [];
  const result: TreeResult = { bytes: 0, errors: [], fatal: false, measured: true };
  const stack = [root];
  const rootDirKey = inodeKey(rootStat);
  if (rootDirKey) seen.directories.add(rootDirKey);

  while (stack.length) {
    const dir = stack.pop()!;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      if (dir === root) {
        result.fatal = true;
        result.measured = false;
      }
      result.errors.push((error as NodeJS.ErrnoException).code === "EACCES" ? "directory-unreadable" : "file-unreadable");
      continue;
    }
    for (const entry of entries) {
      if (seen.entries > MAX_ENTRIES) {
        seen.capped = true;
        break;
      }
      if (dir === root && options.excludeTopLevel?.has(entry.name)) continue;
      const full = join(dir, entry.name);
      if (excluded.some((prefix) => inside(prefix, resolve(full)))) continue;
      let stat;
      try {
        stat = await lstat(full);
      } catch {
        result.errors.push("file-unreadable");
        continue;
      }
      // Symlinks are never followed: they can point outside the scope or loop back into it.
      if (stat.isSymbolicLink()) continue;
      if (stat.isDirectory()) {
        const key = inodeKey(stat);
        if (key && seen.directories.has(key)) continue;
        if (key) seen.directories.add(key);
        seen.entries += 1;
        stack.push(full);
        continue;
      }
      if (!stat.isFile()) continue;
      const key = inodeKey(stat);
      if (key && seen.files.has(key)) continue;
      if (key) seen.files.add(key);
      seen.entries += 1;
      result.bytes += stat.size;
    }
  }
  if (seen.capped) result.errors.push("too-many-files");
  return result;
}

async function measureRoots(
  roots: Array<{ path: string; excludeTopLevel?: ReadonlySet<string> }>,
  seen: Seen,
  options: { excludedPrefixes?: readonly string[] } = {},
): Promise<{ bytes: number | null; availability: MetricAvailability; notes: string[] }> {
  let bytes = 0;
  const notes = new Set<string>();
  let failures = 0;
  let measuredSuccessfully = false;
  for (const root of roots) {
    const result = await measurePath(root.path, seen, {
      ...(root.excludeTopLevel ? { excludeTopLevel: root.excludeTopLevel } : {}),
      ...(options.excludedPrefixes ? { excludedPrefixes: options.excludedPrefixes } : {}),
    });
    if (result.measured) measuredSuccessfully = true;
    if (result.errors.length) {
      failures += 1;
      for (const note of result.errors) notes.add(note);
    }
    if (result.fatal) continue;
    bytes += result.bytes;
  }
  if (seen.capped) {
    failures += 1;
    notes.add("too-many-files");
  }
  if (failures === 0) return { bytes, availability: "complete", notes: [...notes] };
  if (!measuredSuccessfully) return { bytes: null, availability: "unavailable", notes: [...notes] };
  return { bytes, availability: "partial", notes: [...notes] };
}

function safeThreadIds(threadIds: readonly string[]): string[] {
  return [...new Set(threadIds)].filter((id) => SAFE_SEGMENT.test(id));
}

async function defaultHistoryFacts(threadIds: readonly string[], dataDir: string): Promise<StorageHistoryFacts> {
  const safe = safeThreadIds(threadIds);
  const facts = threadStorageFacts(safe);
  const names = new Set<string>();
  for (const message of facts.attachmentMessages) {
    for (const name of attachmentNames(message, dataDir)) names.add(name);
  }
  let bytes = facts.bytes;
  for (const threadId of safe) {
    const legacy = join(dataDir, `messages-${threadId}.json`);
    try {
      const stat = await lstat(legacy);
      if (stat.isFile() && !stat.isSymbolicLink()) bytes += stat.size;
    } catch {
    }
  }
  let missingAttachments = 0;
  for (const name of names) {
    try {
      const stat = await lstat(join(dataDir, "attachments", name));
      if (stat.isFile() && !stat.isSymbolicLink()) bytes += stat.size;
      else missingAttachments += 1;
    } catch {
      missingAttachments += 1;
    }
  }
  return { bytes, ...(missingAttachments ? { missingAttachments } : {}) };
}

export async function measureScopeStorage(input: MeasureScopeStorageInput): Promise<StorageMeasurement> {
  const dataDir = resolve(input.dataDir);
  const identities = [...new Set(input.identities)].filter((id) => SAFE_SEGMENT.test(id));
  const threads = safeThreadIds(input.threadIds);
  const seen: Seen = { files: new Set(), directories: new Set(), entries: 0, capped: false };
  const memoryTopLevel = new Set(["MEMORY.md", "memory"]);

  const memoryRoots: Array<{ path: string }> = [];
  const workspaceRoots: Array<{ path: string; excludeTopLevel?: ReadonlySet<string> }> = [];
  for (const id of identities) {
    memoryRoots.push({ path: join(dataDir, "workspaces", id, "MEMORY.md") });
    memoryRoots.push({ path: join(dataDir, "workspaces", id, "memory") });
    memoryRoots.push({ path: join(dataDir, "memory-journal", `${id}.ndjson`) });
    workspaceRoots.push({ path: join(dataDir, "workspaces", id), excludeTopLevel: memoryTopLevel });
    workspaceRoots.push({ path: join(dataDir, "task-workspaces", id) });
    workspaceRoots.push({ path: join(dataDir, "bots", id) });
    workspaceRoots.push({ path: join(dataDir, "checkpoints", id) });
  }
  for (const threadId of threads) {
    memoryRoots.push({ path: join(dataDir, "events", `${threadId}.ndjson`) });
    memoryRoots.push({ path: join(dataDir, "native", `${threadId}.ndjson`) });
    memoryRoots.push({ path: join(dataDir, "evidence", threadId) });
    memoryRoots.push({ path: join(dataDir, "tool-results", threadId.replace(/[^\w.-]/g, "_")) });
  }

  // Measure internal state first so hard links or overlapping paths are attributed here before the working directory.
  const memory = await measureRoots(memoryRoots, seen);
  const workspaces = await measureRoots(workspaceRoots, seen);

  let history: { bytes: number | null; availability: MetricAvailability; notes: string[] };
  try {
    const facts = await (input.historyFacts ?? defaultHistoryFacts)(threads, dataDir);
    const notes: string[] = [];
    if ((facts.missingAttachments ?? 0) > 0) notes.push("attachment-missing");
    history = {
      bytes: facts.bytes,
      availability: notes.length ? "partial" : "complete",
      notes,
    };
  } catch {
    history = { bytes: null, availability: "unavailable", notes: ["measurement-failed"] };
  }

  let working: { bytes: number | null; availability: MetricAvailability; notes: string[] } | null = null;
  if (input.scope.kind === "project") {
    const cwd = input.project?.cwd?.trim();
    if (!cwd) {
      working = { bytes: null, availability: "unavailable", notes: ["directory-unset"] };
    } else {
      const status = projectCwdStatus(cwd);
      if (!status.ok) {
        working = { bytes: null, availability: "unavailable", notes: [`directory-${status.reason}`] };
      } else {
        try {
          const root = await realpath(cwd);
          const excludedPrefixes = INTERNAL_ROOTS.map((name) => join(dataDir, name));
          const result = await measureRoots([{ path: root }], seen, { excludedPrefixes });
          working = { ...result, notes: result.availability === "complete" ? [] : result.notes };
        } catch {
          working = { bytes: null, availability: "unavailable", notes: ["directory-unreadable"] };
        }
      }
    }
  }

  const entries: Array<{ key: StorageCategoryKey; measured: { bytes: number | null; availability: MetricAvailability; notes: string[] } }> = [];
  if (working) entries.push({ key: "workingDirectory", measured: working });
  entries.push({ key: "botWorkspaces", measured: workspaces });
  entries.push({ key: "historyAndAttachments", measured: history });
  entries.push({ key: "memoryAndLogs", measured: memory });

  const categories: StorageCategory[] = entries.map(({ key, measured }) => ({
    key,
    bytes: measured.bytes,
    availability: measured.availability,
    ...(measured.notes.length ? { notes: [...new Set(measured.notes)] } : {}),
  }));

  const knownBytes = categories.reduce((sum, category) => sum + (category.bytes ?? 0), 0);
  const allComplete = categories.every((category) => category.availability === "complete");
  const anyKnown = categories.some((category) => category.bytes !== null);
  const notes = [...new Set(categories.flatMap((category) => category.notes ?? []))];
  const availability: MetricAvailability = allComplete ? "complete" : anyKnown ? "partial" : "unavailable";
  return {
    totalBytes: availability === "unavailable" ? null : knownBytes,
    categories,
    availability,
    ...(notes.length ? { notes } : {}),
  };
}
