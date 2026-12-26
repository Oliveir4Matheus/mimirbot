import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";
import { GENERAL_PROJECT_ID, projectComputerSection, projectMemoryKey } from "../shared/projects.ts";
import { projectCwdStatus } from "./project-context.ts";
import { readSectionContext, readSections } from "./section-context.ts";
import { TeamMemory } from "./team-memory.ts";
import type { BotRecord, Store } from "./store.ts";

export const PROJECTS_MIGRATION_VERSION = 1;
export const PROJECTS_MIGRATION_FILE = "projects-migration.json";
export const PROJECTS_MIGRATION_BACKUP_DIR = "projects-migration-backup";

export interface ProjectsMigrationState {
  version: number;
  migratedAt: number;
  backupDir?: string;
  /** Old department/section name to the project that replaced it. */
  sections: Record<string, string>;
  /** Original bot to project instance mappings created by migration. */
  instances: Array<{ projectId: string; sourceBotId: string; instanceId: string }>;
}

const BACKED_UP = ["bots.json", "groups.json", "section-contexts.json", "team-memory.json", "workflows.json", "team-computers.json", "projects.json"] as const;
const sectionKey = (section?: string | null): string => section?.trim() || "";

export function readProjectsMigrationState(dataDir = DATA_DIR): ProjectsMigrationState | null {
  const file = join(dataDir, PROJECTS_MIGRATION_FILE);
  if (!existsSync(file)) return null;
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<ProjectsMigrationState>;
    if (!raw || typeof raw.version !== "number") return null;
    return {
      version: raw.version,
      migratedAt: typeof raw.migratedAt === "number" ? raw.migratedAt : 0,
      ...(typeof raw.backupDir === "string" ? { backupDir: raw.backupDir } : {}),
      sections: raw.sections && typeof raw.sections === "object" ? raw.sections : {},
      instances: Array.isArray(raw.instances) ? raw.instances.filter((entry) => entry && typeof entry.projectId === "string" && typeof entry.sourceBotId === "string" && typeof entry.instanceId === "string") : [],
    };
  } catch {
    return null;
  }
}

function backupRegistries(dataDir: string): string {
  const dir = join(dataDir, PROJECTS_MIGRATION_BACKUP_DIR);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const name of BACKED_UP) {
    const source = join(dataDir, name);
    if (!existsSync(source)) continue;
    copyFileSync(source, join(dir, name));
  }
  return PROJECTS_MIGRATION_BACKUP_DIR;
}

/** Versioned, idempotent and recoverable migration of folders and departments into projects. */
export function runProjectsMigration(store: Store, dataDir = DATA_DIR): ProjectsMigrationState | null {
  const existing = readProjectsMigrationState(dataDir);
  if (existing && existing.version >= PROJECTS_MIGRATION_VERSION) return existing;
  const hadProjectsFile = existsSync(join(dataDir, "projects.json"));
  let backupDir: string | undefined;
  try {
    backupDir = backupRegistries(dataDir);
    const sections = new Set<string>();
    for (const name of readSections()) if (sectionKey(name)) sections.add(sectionKey(name));
    for (const bot of store.bots) if (sectionKey(bot.section)) sections.add(sectionKey(bot.section));
    for (const group of store.groups) if (sectionKey(group.section)) sections.add(sectionKey(group.section));
    if (existsSync(join(dataDir, "section-contexts.json"))) {
      try {
        const raw = JSON.parse(readFileSync(join(dataDir, "section-contexts.json"), "utf8")) as { contexts?: Record<string, unknown> };
        for (const key of Object.keys(raw.contexts ?? {})) if (sectionKey(key)) sections.add(sectionKey(key));
      } catch {}
    }

    const teamMemoryFile = join(dataDir, "team-memory.json");
    const teamMemory = existsSync(teamMemoryFile) ? new TeamMemory(teamMemoryFile) : null;

    const general = store.projectRecord(GENERAL_PROJECT_ID);
    const generalInstructions = readSectionContext("")?.text;
    if (general && generalInstructions?.trim() && !general.generalContext) store.setGeneralContext(generalInstructions);
    if (teamMemory) {
      const generalEntries = teamMemory.list("");
      if (generalEntries.length) teamMemory.adopt(projectMemoryKey(GENERAL_PROJECT_ID), generalEntries);
    }

    const state: ProjectsMigrationState = {
      version: PROJECTS_MIGRATION_VERSION,
      migratedAt: Date.now(),
      ...(backupDir ? { backupDir } : {}),
      sections: {},
      instances: [],
    };

    for (const section of [...sections].sort()) {
      const name = sectionKey(section);
      if (!name) continue;
      const existingProject = store.projects.find((project) => !project.builtin && project.name === name);
      const members = store.bots.filter((bot): bot is BotRecord => !bot.projectId && sectionKey(bot.section) === name);
      const context = readSectionContext(name)?.text ?? "";
      let cwd: string | undefined;
      for (const member of members) {
        if (member.cwd && projectCwdStatus(member.cwd).ok) { cwd = member.cwd; break; }
      }
      let project = existingProject;
      if (!project) {
        try {
          project = store.createWorkspaceProject({
            name,
            ...(cwd ? { cwd } : {}),
            ...(context.trim() ? { migratedInstructions: context } : {}),
          }) ?? undefined;
        } catch (error) {
          console.warn(`[projects-migration] could not create project for ${JSON.stringify(name)}: ${error instanceof Error ? error.message : String(error)}`);
          project = undefined;
        }
      }
      if (!project) continue;
      state.sections[name] = project.id;

      const instanceByBot = new Map<string, string>();
      for (const member of members) {
        const added = store.addBotToProject(project.id, member.id, { createNew: true });
        if (!added.ok) continue;
        instanceByBot.set(member.id, added.instance.id);
        state.instances.push({ projectId: project.id, sourceBotId: member.id, instanceId: added.instance.id });
        if (member.chiefOfStaff) store.setProjectChief(project.id, added.instance.id);
      }
      if (teamMemory) {
        const entries = teamMemory.list(name);
        if (entries.length) teamMemory.adopt(projectMemoryKey(project.id), entries);
      }
      for (const room of store.groups.filter((group) => !group.dm && !group.projectId && sectionKey(group.section) === name)) {
        const mapped = room.memberIds.map((id) => instanceByBot.get(id)).filter((id): id is string => Boolean(id));
        if (mapped.length) {
          store.patchGroup(room.id, { memberIds: mapped });
          store.assignRoomToProject(room.id, project.id);
        }
      }
    }

    migrateWorkflowScopes(dataDir, state.sections);
    migrateTeamComputers(dataDir, state.sections);
    writeFileAtomic(join(dataDir, PROJECTS_MIGRATION_FILE), JSON.stringify(state, null, 2), { mode: 0o600 });
    return state;
  } catch (error) {
    try {
      const dir = join(dataDir, backupDir ?? PROJECTS_MIGRATION_BACKUP_DIR);
      for (const name of BACKED_UP) {
        const backup = join(dir, name);
        if (existsSync(backup)) copyFileSync(backup, join(dataDir, name));
        else if (name === "projects.json" && !hadProjectsFile) rmSync(join(dataDir, name), { force: true });
      }
    } catch {}
    throw error;
  }
}

function migrateWorkflowScopes(dataDir: string, sections: Record<string, string>): void {
  const file = join(dataDir, "workflows.json");
  if (!existsSync(file)) return;
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as { version?: number; workflows?: unknown[] };
    if (!Array.isArray(raw.workflows)) return;
    let changed = false;
    for (const entry of raw.workflows) {
      if (!entry || typeof entry !== "object") continue;
      const definition = entry as Record<string, unknown>;
      if (typeof definition.projectId === "string") continue;
      const department = sectionKey(typeof definition.department === "string" ? definition.department : "");
      const projectId = sections[department];
      if (!projectId) continue;
      definition.projectId = projectId;
      changed = true;
    }
    if (changed) writeFileAtomic(file, JSON.stringify(raw), { mode: 0o600 });
  } catch (error) {
    console.warn(`[projects-migration] could not map workflows: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function migrateTeamComputers(dataDir: string, sections: Record<string, string>): void {
  const file = join(dataDir, "team-computers.json");
  if (!existsSync(file)) return;
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as { version?: number; environmentId?: string; computers?: Array<Record<string, unknown>> };
    if (!Array.isArray(raw.computers)) return;
    let changed = false;
    for (const computer of raw.computers) {
      if (!computer || typeof computer !== "object" || typeof computer.section !== "string") continue;
      const projectId = sections[sectionKey(computer.section)];
      if (!projectId) continue;
      computer.section = projectComputerSection(projectId);
      changed = true;
    }
    if (changed) writeFileAtomic(file, JSON.stringify(raw), { mode: 0o600 });
  } catch (error) {
    console.warn(`[projects-migration] could not map team computers: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function revertProjectsMigrationFiles(dataDir: string, backupDir = PROJECTS_MIGRATION_BACKUP_DIR): boolean {
  const dir = join(dataDir, backupDir);
  if (!existsSync(dir)) return false;
  for (const name of BACKED_UP) {
    const backup = join(dir, name);
    if (existsSync(backup)) copyFileSync(backup, join(dataDir, name));
  }
  rmSync(join(dataDir, PROJECTS_MIGRATION_FILE), { force: true });
  return true;
}
