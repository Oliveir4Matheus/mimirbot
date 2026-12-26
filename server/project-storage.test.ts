import { linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { DATA_DIR } from "./config.ts";
import { closeMessageDb, insertMessage, threadStorageFacts } from "./message-db.ts";
import { measureScopeStorage } from "./project-storage.ts";
import type { Message } from "./store.ts";

const dirs: string[] = [];
function tempDir(name: string): string {
  const dir = mkdtempSync(join(tmpdir(), `omb-storage-${name}-`));
  dirs.push(dir);
  return dir;
}

function write(path: string, content: string): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, content);
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("project storage measurement", () => {
  it("separates mutually exclusive categories, skips symlinks and does not double count hard links", async () => {
    const root = tempDir("root");
    const dataDir = join(root, "data");
    const cwd = join(root, "cwd");
    const outside = join(root, "outside.txt");
    writeFileSync(outside, "x".repeat(60));

    write(join(dataDir, "workspaces/b1/MEMORY.md"), "m".repeat(10));
    write(join(dataDir, "workspaces/b1/memory/topic.md"), "t".repeat(20));
    write(join(dataDir, "workspaces/b1/skills/skill.md"), "s".repeat(30));
    write(join(dataDir, "task-workspaces/b1/t1/out.txt"), "o".repeat(40));
    write(join(dataDir, "bots/b1/SOUL.md"), "s".repeat(5));
    write(join(dataDir, "checkpoints/b1/shadow/index"), "c".repeat(7));
    write(join(dataDir, "memory-journal/b1.ndjson"), "j".repeat(11));
    write(join(dataDir, "events/t1.ndjson"), "e".repeat(13));
    write(join(dataDir, "native/t1.ndjson"), "n".repeat(17));
    write(join(dataDir, "evidence/t1/shot.jpg"), "i".repeat(19));
    write(join(dataDir, "tool-results/t1/result.json"), "r".repeat(23));

    write(join(cwd, "project.txt"), "p".repeat(50));
    write(join(cwd, "src/app.ts"), "a".repeat(15));
    symlinkSync(outside, join(cwd, "outside-link.txt"));
    symlinkSync(join(dataDir, "workspaces/b1/MEMORY.md"), join(cwd, "memory-link.md"));
    linkSync(join(dataDir, "task-workspaces/b1/t1/out.txt"), join(cwd, "task-hardlink.txt"));

    const measured = await measureScopeStorage({
      dataDir,
      scope: { kind: "project", projectId: "p1" },
      project: { cwd },
      identities: ["b1"],
      threadIds: ["t1"],
      historyFacts: () => ({ bytes: 31 }),
    });

    const byKey = Object.fromEntries(measured.categories.map((category) => [category.key, category]));
    expect(measured.availability).toBe("complete");
    expect(byKey.workingDirectory).toMatchObject({ bytes: 65, availability: "complete" });
    expect(byKey.botWorkspaces).toMatchObject({ bytes: 82, availability: "complete" });
    expect(byKey.memoryAndLogs).toMatchObject({ bytes: 113, availability: "complete" });
    expect(byKey.historyAndAttachments).toMatchObject({ bytes: 31, availability: "complete" });
    expect(measured.totalBytes).toBe(65 + 82 + 113 + 31);
    expect(measured.categories.reduce((sum, category) => sum + (category.bytes ?? 0), 0)).toBe(measured.totalBytes);
  });

  it("omits the working folder category in General", async () => {
    const dataDir = tempDir("general");
    write(join(dataDir, "workspaces/original/MEMORY.md"), "m".repeat(10));
    write(join(dataDir, "workspaces/original/notes.md"), "n".repeat(5));
    const measured = await measureScopeStorage({
      dataDir,
      scope: { kind: "general" },
      identities: ["original"],
      threadIds: [],
      historyFacts: () => ({ bytes: 0 }),
    });
    expect(measured.categories.map((category) => category.key)).toEqual(["botWorkspaces", "historyAndAttachments", "memoryAndLogs"]);
    expect(measured.totalBytes).toBe(15);
    expect(measured.availability).toBe("complete");
  });

  it("reports a missing or unreadable working folder as unavailable and keeps the total partial", async () => {
    const dataDir = tempDir("partial");
    write(join(dataDir, "workspaces/b1/skills/skill.md"), "s".repeat(30));
    const missing = await measureScopeStorage({
      dataDir,
      scope: { kind: "project", projectId: "p1" },
      project: { cwd: join(dataDir, "does-not-exist") },
      identities: ["b1"],
      threadIds: [],
      historyFacts: () => ({ bytes: 10 }),
    });
    expect(missing.categories.find((category) => category.key === "workingDirectory")).toMatchObject({
      bytes: null, availability: "unavailable", notes: ["directory-missing"],
    });
    expect(missing.totalBytes).toBe(40);
    expect(missing.availability).toBe("partial");

    const notDirectory = await measureScopeStorage({
      dataDir,
      scope: { kind: "project", projectId: "p1" },
      project: { cwd: join(dataDir, "workspaces/b1/skills/skill.md") },
      identities: ["b1"],
      threadIds: [],
      historyFacts: () => ({ bytes: 0 }),
    });
    expect(notDirectory.categories.find((category) => category.key === "workingDirectory")).toMatchObject({
      bytes: null, availability: "unavailable", notes: ["directory-not-directory"],
    });
  });

  it("marks missing attachments and failed history reads as partial or unavailable", async () => {
    const dataDir = tempDir("history");
    const partial = await measureScopeStorage({
      dataDir,
      scope: { kind: "project", projectId: "p1" },
      project: { cwd: dataDir },
      identities: [],
      threadIds: [],
      historyFacts: () => ({ bytes: 50, missingAttachments: 1 }),
    });
    expect(partial.categories.find((category) => category.key === "historyAndAttachments")).toMatchObject({
      bytes: 50, availability: "partial", notes: ["attachment-missing"],
    });
    expect(partial.availability).toBe("partial");

    const unavailable = await measureScopeStorage({
      dataDir,
      scope: { kind: "project", projectId: "p1" },
      project: { cwd: dataDir },
      identities: [],
      threadIds: [],
      historyFacts: () => { throw new Error("db unreadable"); },
    });
    expect(unavailable.categories.find((category) => category.key === "historyAndAttachments")).toMatchObject({
      bytes: null, availability: "unavailable", notes: ["measurement-failed"],
    });
    expect(unavailable.availability).toBe("partial");
  });

  it("counts only attributable message rows and referenced attachments, marking missing attachments partial", async () => {
    closeMessageDb();
    rmSync(DATA_DIR, { recursive: true, force: true });
    mkdirSync(join(DATA_DIR, "attachments"), { recursive: true });
    writeFileSync(join(DATA_DIR, "attachments", "a.txt"), "a".repeat(40));
    const message = (id: string, extra: Partial<Message> = {}): Message => ({ id, role: "user", kind: "text", text: "hello", at: 1, ...extra }) as Message;
    const attachmentPath = join(DATA_DIR, "attachments", "a.txt");
    insertMessage("t1", message("m1", { attachments: [{ kind: "file", path: attachmentPath, mime: "text/plain", name: "a.txt" }] }));
    insertMessage("other-scope", message("m2"));
    const factsBefore = threadStorageFacts(["t1"]);
    const measured = await measureScopeStorage({ dataDir: DATA_DIR, scope: { kind: "general" }, identities: [], threadIds: ["t1"] });
    const history = measured.categories.find((category) => category.key === "historyAndAttachments")!;
    expect(history).toMatchObject({ bytes: factsBefore.bytes + 40, availability: "complete" });
    expect(measured.availability).toBe("complete");

    insertMessage("t1", message("m3", { attachments: [{ kind: "file", path: join(DATA_DIR, "attachments", "missing.txt"), mime: "text/plain", name: "missing.txt" }] }));
    const partial = await measureScopeStorage({ dataDir: DATA_DIR, scope: { kind: "general" }, identities: [], threadIds: ["t1"] });
    expect(partial.categories.find((category) => category.key === "historyAndAttachments")).toMatchObject({
      availability: "partial", notes: ["attachment-missing"],
    });
    expect(partial.availability).toBe("partial");
    closeMessageDb();
  });

  it("reports zero confirmed total for an empty scope", async () => {
    const dataDir = tempDir("zero");
    const cwd = tempDir("empty-cwd");
    const measured = await measureScopeStorage({
      dataDir,
      scope: { kind: "project", projectId: "p1" },
      project: { cwd },
      identities: [],
      threadIds: [],
      historyFacts: () => ({ bytes: 0 }),
    });
    expect(measured.totalBytes).toBe(0);
    expect(measured.availability).toBe("complete");
    expect(measured.categories.every((category) => category.bytes === 0 && category.availability === "complete")).toBe(true);
  });
});
