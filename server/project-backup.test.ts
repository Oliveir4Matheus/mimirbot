import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { applyPendingWorkspaceRestore, commitPendingWorkspaceRestore, createWorkspaceBackupSnapshot, stageWorkspaceBackup } from "./workspace-backup.ts";

const PASSWORD = "correct horse battery staple";
const scratch: string[] = [];
function dir(name: string): string {
  const path = mkdtempSync(join(tmpdir(), `omb-${name}-`));
  scratch.push(path);
  return path;
}
afterEach(() => { for (const path of scratch.splice(0)) rmSync(path, { recursive: true, force: true }); });

describe("project backup and restore", () => {
  it("restores project definitions and signals an external project folder missing on another machine", async () => {
    const source = dir("project-backup-source");
    const external = dir("project-external-folder");
    mkdirSync(join(source, "workspaces", "instance-1"), { recursive: true });
    writeFileSync(join(source, "workspaces", "instance-1", "MEMORY.md"), "Project instance memory");
    writeFileSync(join(source, "bots.json"), JSON.stringify([
      { id: "source", threadId: "thread", name: "Mira", tasks: [{ threadId: "thread" }] },
      { id: "instance-1", threadId: "thread-i", projectId: "project-1", sourceBotId: "source", tasks: [{ threadId: "thread-i" }] },
    ]));
    writeFileSync(join(source, "projects.json"), JSON.stringify([
      { id: "general", name: "General", builtin: true, createdAt: 1 },
      { id: "project-1", name: "Site", cwd: external, chiefInstanceId: "instance-1", createdAt: 1 },
    ]));
    const exported = await createWorkspaceBackupSnapshot(source, { password: PASSWORD });
    expect(exported.summary.files).toBeGreaterThanOrEqual(3);
    // On another machine the external project folder is absent.
    rmSync(external, { recursive: true, force: true });

    const target = dir("project-backup-target");
    const staged = await stageWorkspaceBackup(target, exported.path, { password: PASSWORD });
    const stagedData = join(target, ".backups", staged.id, "staged", "data");
    expect(JSON.parse(readFileSync(join(stagedData, "projects.json"), "utf8")).find((project: { id: string }) => project.id === "project-1").cwd).toBe(external);
    // The external project folder is not duplicated into the backup.
    expect(existsSync(join(stagedData, external))).toBe(false);
    commitPendingWorkspaceRestore(target, staged.id);
    const result = applyPendingWorkspaceRestore(target);
    expect(result).toMatchObject({ restored: true });
    expect(result.leftBehind?.paths).toContain(external);
    const projects = JSON.parse(readFileSync(join(target, "projects.json"), "utf8")) as Array<{ id: string; cwd?: string; chiefInstanceId?: string }>;
    const restored = projects.find((project) => project.id === "project-1")!;
    expect(restored.cwd).toBe(external);
    expect(restored.chiefInstanceId).toBe("instance-1");
    expect(readFileSync(join(target, "workspaces", "instance-1", "MEMORY.md"), "utf8")).toBe("Project instance memory");
    // The missing folder is signalled instead of silently falling back.
    expect(existsSync(restored.cwd!)).toBe(false);
  }, 60_000);
});
