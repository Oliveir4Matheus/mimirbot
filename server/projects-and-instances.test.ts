import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

import { GENERAL_PROJECT_ID, projectMemoryKey } from "../shared/projects.ts";
import type { ModelSelection } from "./contracts.ts";
import { DATA_DIR } from "./config.ts";
import { canReachPeer, reachablePeers, type RosterMember } from "./peer-roster.ts";
import { readProjectsMigrationState, runProjectsMigration, PROJECTS_MIGRATION_FILE } from "./projects-migration.ts";
import { Store, type BotRecord } from "./store.ts";
import { readMemoryFile, ensureWorkspace, workspaceDir, writeMemoryFile } from "./workspace.ts";
import { soulFile } from "./bot-folder.ts";
import { projectAgentsPath, projectCwdStatus, readProjectAgents, writeProjectAgentsFile } from "./project-context.ts";
import { TeamMemory } from "./team-memory.ts";
import { writeSectionContext } from "./section-context.ts";

const selection = (model = "claude-sonnet-5"): ModelSelection => ({ instanceId: "claude", model });

function tempDir(name: string): string {
  const dir = mkdtempSync(join(tmpdir(), `omb-${name}-`));
  return dir;
}

function legacyBot(id: string, name: string, overrides: Partial<BotRecord> = {}): BotRecord {
  const threadId = `${id}-thread`;
  const createdAt = 1_700_000_000_000;
  return {
    id,
    threadId,
    name,
    title: `${name} role`,
    description: "",
    soul: `${name} soul`,
    color: "green",
    notifications: true,
    unread: false,
    modelSelection: selection(),
    resumeCursors: {},
    createdAt,
    tasks: [{ threadId, title: "Main", createdAt, updatedAt: createdAt, resumeCursors: {}, unread: false }],
    ...overrides,
  } as BotRecord;
}

describe("projects and bot instances", () => {
  beforeEach(() => {
    rmSync(DATA_DIR, { recursive: true, force: true });
  });

  it("reactivates an archived project when a bot is added to it", () => {
    const store = new Store(selection);
    const dir = tempDir("project-revive");
    const original = store.createBot({ name: "Solo", title: "Solo", soul: "Solo soul" }, { seedMessages: false });
    const project = store.createWorkspaceProject({ name: "Solo", cwd: dir })!;
    const first = store.addBotToProject(project.id, original.id);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(store.removeBotFromProject(project.id, first.instance.id).ok).toBe(true);
    expect(store.projectRecord(project.id)?.archivedAt).toBeDefined();
    const second = store.addBotToProject(project.id, original.id, { createNew: true });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(store.projectRecord(project.id)?.archivedAt).toBeUndefined();
    expect(store.projectInstances(project.id, false).map((bot) => bot.id)).toEqual([second.instance.id]);
  });

  it("keeps the same original bot in two projects and a free chat with isolated state", () => {
    const store = new Store(selection);
    const dirA = tempDir("project-a");
    const dirB = tempDir("project-b");
    const original = store.createBot({ name: "Mira", title: "Designer", soul: "Original soul" }, { seedMessages: false });
    const projectA = store.createWorkspaceProject({ name: "Site", cwd: dirA })!;
    const projectB = store.createWorkspaceProject({ name: "App", cwd: dirB })!;

    const first = store.addBotToProject(projectA.id, original.id);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = store.addBotToProject(projectB.id, original.id);
    expect(second.ok).toBe(true);
    if (!second.ok) return;

    expect(first.instance.id).not.toBe(original.id);
    expect(second.instance.id).not.toBe(original.id);
    expect(first.instance.id).not.toBe(second.instance.id);
    expect(first.instance).toMatchObject({ projectId: projectA.id, sourceBotId: original.id, name: "Mira", title: "Designer", soul: "Original soul" });
    expect(store.projectRecord(projectA.id)?.chiefInstanceId).toBe(first.instance.id);
    expect(store.projectRecord(projectB.id)?.chiefInstanceId).toBe(second.instance.id);
    expect(store.bot(original.id)?.name).toBe("Mira");
    expect(store.bot(original.id)?.projectId).toBeUndefined();
    expect(store.bot(original.id)?.sourceBotId).toBeUndefined();
    expect(store.addBotToProject(projectA.id, original.id)).toEqual({ ok: false, reason: "already-member" });

    // Free conversation stays with the original; project conversations belong to their instances.
    expect(store.tasks(original.id)).toHaveLength(1);
    expect(store.tasks(first.instance.id)).toHaveLength(1);
    expect(store.tasks(second.instance.id)).toHaveLength(1);
    expect(first.instance.tasks![0]!.threadId).not.toBe(original.threadId);
    expect(second.instance.tasks![0]!.threadId).not.toBe(first.instance.tasks![0]!.threadId);

    // Empty instances hold metadata only: no workspace copy, no SOUL mirror, no history.
    expect(existsSync(workspaceDir(first.instance.id))).toBe(false);
    expect(existsSync(soulFile(first.instance.id))).toBe(false);
    const persisted = JSON.parse(readFileSync(join(DATA_DIR, "bots.json"), "utf8")) as Array<Record<string, unknown>>;
    const persistedInstance = persisted.find((entry) => entry.id === first.instance.id)!;
    expect(persistedInstance).toMatchObject({ projectId: projectA.id, sourceBotId: original.id });
    for (const key of ["name", "title", "description", "soul", "avatarUrl", "modelSelection"]) expect(persistedInstance).not.toHaveProperty(key);

    // Memory starts empty and stays isolated per identity.
    writeMemoryFile(original.id, "Free memory of the original");
    expect(readMemoryFile(first.instance.id).text).toBe("");
    ensureWorkspace(first.instance.id);
    writeMemoryFile(first.instance.id, "Site memory");
    ensureWorkspace(second.instance.id);
    writeMemoryFile(second.instance.id, "App memory");
    expect(readMemoryFile(first.instance.id).text).toBe("Site memory");
    expect(readMemoryFile(second.instance.id).text).toBe("App memory");
    expect(readMemoryFile(original.id).text).toBe("Free memory of the original");
    expect(readMemoryFile(first.instance.id).text).not.toContain("App memory");

    // Permissions and model defaults are own state; changing an instance never touches the original.
    store.patchBot(first.instance.id, { alwaysAllow: ["Read"], approvalMode: "auto", autoApprove: true });
    store.applyModelDefault(second.instance.id, selection("claude-opus-5-5"));
    expect(store.bot(original.id)?.modelSelection).toEqual(selection());
    expect(store.bot(original.id)?.alwaysAllow).toBeUndefined();
    expect(store.bot(first.instance.id)).toMatchObject({ alwaysAllow: ["Read"], approvalMode: "auto", autoApprove: true, modelSelection: selection() });
    expect(store.bot(second.instance.id)?.modelSelection).toEqual(selection("claude-opus-5-5"));
    expect(store.bot(first.instance.id)?.modelSelection).toEqual(selection());

    // Live inheritance: original persona/model changes reach the next turn view, not stored overrides.
    store.patchBotProfile(original.id, { name: "Mira Two", title: "Lead Designer", soul: "Updated soul" });
    store.applyModelDefault(original.id, selection("claude-haiku-4-5"));
    expect(store.botForTurn(first.instance.id)).toMatchObject({ name: "Mira Two", title: "Lead Designer", soul: "Updated soul", modelSelection: selection("claude-haiku-4-5") });
    // The second instance overrides its own model and keeps it.
    expect(store.botForTurn(second.instance.id)?.modelSelection).toEqual(selection("claude-opus-5-5"));
    expect(store.botForTurn(second.instance.id)?.name).toBe("Mira Two");
    // Overrides remain isolated from the original and other instance.
    store.patchBot(first.instance.id, { name: "Site Mira", soul: "Site rules", title: "Site designer" });
    expect(store.bot(original.id)).toMatchObject({ name: "Mira Two", soul: "Updated soul", title: "Lead Designer" });
    expect(store.botForTurn(second.instance.id)).toMatchObject({ name: "Mira Two", soul: "Updated soul" });
    expect(store.botForTurn(first.instance.id)).toMatchObject({ name: "Site Mira", soul: "Site rules" });
  });

  it("pins project.cwd before bot.cwd, creates AGENTS.md, and never moves existing conversations", () => {
    const store = new Store(selection);
    const dirA = tempDir("cwd-a");
    const dirB = tempDir("cwd-b");
    const original = store.createBot({ name: "Otto", cwd: dirB }, { seedMessages: false });
    const project = store.createWorkspaceProject({ name: "Site", cwd: dirA })!;
    expect(existsSync(projectAgentsPath(dirA))).toBe(true);
    const added = store.addBotToProject(project.id, original.id);
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const instance = added.instance;
    const task = store.createTask(instance.id, "First")!;
    expect(store.pinTaskCwd(instance.id, task.threadId)).toBe(dirA);
    expect(store.taskByThread(instance.id, task.threadId)?.cwd).toBe(dirA);

    writeProjectAgentsFile(dirA, "# Site rules\n\nAlways run the site check.\n");
    const saved = readProjectAgents(dirA);
    expect(saved.ok && saved.text).toContain("Always run the site check.");

    // Changing project.cwd only affects new sessions.
    store.patchWorkspaceProject(project.id, { cwd: dirB });
    expect(store.taskByThread(instance.id, task.threadId)?.cwd).toBe(dirA);
    const next = store.createTask(instance.id, "Second")!;
    expect(store.pinTaskCwd(instance.id, next.threadId)).toBe(dirB);
    expect(existsSync(projectAgentsPath(dirB))).toBe(true);

    // Missing project folders are reported, never silently replaced.
    store.patchWorkspaceProject(project.id, { cwd: dirB });
    rmSync(dirB, { recursive: true, force: true });
    expect(projectCwdStatus(dirB)).toMatchObject({ ok: false, reason: "missing" });
    expect(projectCwdStatus(join(dirB, "missing"))).toMatchObject({ ok: false, reason: "missing" });
  });

  it("archives on removal, chooses reuse or a fresh bot when adding again, and enforces one active instance", () => {
    const store = new Store(selection);
    const dir = tempDir("lifecycle");
    const original = store.createBot({ name: "Mira" }, { seedMessages: false });
    const project = store.createWorkspaceProject({ name: "Site", cwd: dir })!;
    const other = store.createBot({ name: "Nico" }, { seedMessages: false });
    const added = store.addBotToProject(project.id, original.id);
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const archivedThread = added.instance.threadId;
    store.appendMessage(archivedThread, { role: "user", kind: "text", text: "Keep this history" });

    const addedOther = store.addBotToProject(project.id, other.id);
    expect(addedOther.ok).toBe(true);
    if (!addedOther.ok) return;
    // Removing the chief in a project with remaining members needs a successor unless the project is archived.
    expect(store.removeBotFromProject(project.id, added.instance.id)).toEqual({ ok: false, reason: "need-successor" });
    const removed = store.removeBotFromProject(project.id, added.instance.id, { successorInstanceId: addedOther.instance.id });
    expect(removed).toMatchObject({ ok: true, archivedProject: false });
    expect(store.bot(added.instance.id)?.archivedAt).toBeTypeOf("number");
    expect(store.projectRecord(project.id)?.chiefInstanceId).toBe(addedOther.instance.id);
    expect(store.messagesFor(archivedThread).some((message) => message.text === "Keep this history")).toBe(true);

    // Adding again offers reuse or a fresh bot; archived stays readable when creating fresh.
    const choice = store.addBotToProject(project.id, original.id);
    expect(choice.ok).toBe(false);
    if (!choice.ok) expect(choice.reason).toBe("needs-choice");

    const fresh = store.addBotToProject(project.id, original.id, { createNew: true });
    expect(fresh.ok).toBe(true);
    if (!fresh.ok) return;
    expect(fresh.reused).toBe(false);
    expect(fresh.instance.id).not.toBe(added.instance.id);
    expect(store.bot(added.instance.id)?.archivedAt).toBeTypeOf("number");
    expect(store.tasks(fresh.instance.id)).toHaveLength(1);

    // New fresh instance cannot be duplicated; removing it leads to needs-choice again.
    expect(store.addBotToProject(project.id, original.id)).toEqual({ ok: false, reason: "already-member" });
    expect(store.removeBotFromProject(project.id, fresh.instance.id).ok).toBe(true);
    const reuse = store.addBotToProject(project.id, original.id, { reuseArchived: true });
    expect(reuse.ok).toBe(true);
    if (!reuse.ok) return;
    expect(reuse.reused).toBe(true);
    expect(reuse.instance.id).toBe(fresh.instance.id);
    expect(store.bot(reuse.instance.id)?.archivedAt).toBeUndefined();
    expect(store.messagesFor(archivedThread).some((message) => message.text === "Keep this history")).toBe(true);

    // Removing the last active member archives the project.
    const removingOther = store.removeBotFromProject(project.id, addedOther.instance.id, { successorInstanceId: reuse.instance.id });
    expect(removingOther.ok).toBe(true);
    const removingLast = store.removeBotFromProject(project.id, reuse.instance.id);
    expect(removingLast).toMatchObject({ ok: true, archivedProject: true });
    expect(store.projectRecord(project.id)?.archivedAt).toBeTypeOf("number");
    expect(store.projectInstances(project.id, false)).toHaveLength(0);

    // Reactivating the project keeps archived members archived.
    store.restoreWorkspaceProject(project.id);
    expect(store.projectRecord(project.id)?.archivedAt).toBeUndefined();
    expect(store.projectInstances(project.id, false)).toHaveLength(0);
    const reactivated = store.restoreProjectInstance(project.id, reuse.instance.id);
    expect(reactivated.ok).toBe(true);
    expect(store.projectRecord(project.id)?.chiefInstanceId).toBe(reuse.instance.id);
  });

  it("materializes instance identity when deleting only the original, and removes all instances on choice", () => {
    const store = new Store(selection);
    const dirA = tempDir("delete-a");
    const dirB = tempDir("delete-b");
    const original = store.createBot({ name: "Mira", title: "Designer", soul: "Original soul" }, { seedMessages: false });
    store.patchBot(original.id, { avatarUrl: "/api/attachments/avatar.png" });
    const projectA = store.createWorkspaceProject({ name: "Site", cwd: dirA })!;
    const projectB = store.createWorkspaceProject({ name: "App", cwd: dirB })!;
    const a = store.addBotToProject(projectA.id, original.id);
    const b = store.addBotToProject(projectB.id, original.id);
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    store.patchBot(a.instance.id, { title: "Site designer" });

    store.materializeInstancesForOriginal(original.id);
    store.deleteBot(original.id);
    expect(store.bot(original.id)).toBeNull();
    for (const [instance, project] of [[a.instance, projectA], [b.instance, projectB]] as const) {
      const resolved = store.botForTurn(instance.id)!;
      expect(resolved).toMatchObject({ name: "Mira", soul: "Original soul", projectId: project.id, avatarUrl: "/api/attachments/avatar.png" });
      expect(resolved.sourceBotId).toBeUndefined();
      expect(store.projectInstances(project.id, false).map((bot) => bot.id)).toEqual([instance.id]);
    }
    expect(store.botForTurn(a.instance.id)?.title).toBe("Site designer");
    expect(store.botForTurn(b.instance.id)?.title).toBe("Designer");
    // Materialized snapshot survives a restart without the original.
    const reloaded = new Store(selection);
    expect(reloaded.botForTurn(a.instance.id)).toMatchObject({ name: "Mira", title: "Site designer", soul: "Original soul", modelSelection: selection() });
    expect(reloaded.bot(a.instance.id)?.sourceBotId).toBeUndefined();

    // Second original: delete all instances leaves projects without their chief.
    const other = reloaded.createBot({ name: "Nico" }, { seedMessages: false });
    const p = reloaded.createWorkspaceProject({ name: "Brand", cwd: tempDir("brand") })!;
    const added = reloaded.addBotToProject(p.id, other.id);
    expect(added.ok).toBe(true);
    expect(reloaded.deleteInstancesForOriginal(other.id)).toBe(1);
    expect(reloaded.bot(other.id)).not.toBeNull();
    expect(reloaded.projectInstances(p.id)).toHaveLength(0);
    expect(reloaded.projectRecord(p.id)?.chiefInstanceId).toBeUndefined();
  });

  it("deletes a project destructively while originals and other projects stay intact", () => {
    const store = new Store(selection);
    const original = store.createBot({ name: "Mira" }, { seedMessages: false });
    const site = store.createWorkspaceProject({ name: "Site", cwd: tempDir("del-site") })!;
    const app = store.createWorkspaceProject({ name: "App", cwd: tempDir("del-app") })!;
    const siteBot = store.addBotToProject(site.id, original.id);
    const appBot = store.addBotToProject(app.id, original.id);
    expect(siteBot.ok && appBot.ok).toBe(true);
    if (!siteBot.ok || !appBot.ok) return;
    store.appendMessage(siteBot.instance.threadId, { role: "user", kind: "text", text: "Site thread" });

    expect(store.deleteWorkspaceProject(GENERAL_PROJECT_ID)).toBe(false);
    expect(store.deleteWorkspaceProject(site.id)).toBe(true);
    expect(store.projectRecord(site.id)).toBeUndefined();
    expect(store.bot(siteBot.instance.id)).toBeNull();
    expect(store.messagesFor(siteBot.instance.threadId)).toEqual([]);
    expect(store.bot(original.id)).not.toBeNull();
    expect(store.projectRecord(app.id)?.chiefInstanceId).toBe(appBot.instance.id);
    expect(store.bot(appBot.instance.id)).not.toBeNull();
  });

  it("enforces project boundaries for peers, delegation, archivists and original bots", () => {
    const store = new Store(selection);
    const original = store.createBot({ name: "Mira" }, { seedMessages: false });
    const other = store.createBot({ name: "Nico" }, { seedMessages: false });
    const originalChief = store.createBot({ name: "Chief" }, { seedMessages: false });
    store.patchBot(originalChief.id, { chiefOfStaff: true });
    const dirA = tempDir("peer-a");
    const dirB = tempDir("peer-b");
    const projectA = store.createWorkspaceProject({ name: "Site", cwd: dirA })!;
    const projectB = store.createWorkspaceProject({ name: "App", cwd: dirB })!;
    const a = store.addBotToProject(projectA.id, original.id);
    const a2 = store.addBotToProject(projectA.id, other.id);
    const b = store.addBotToProject(projectB.id, original.id);
    expect(a.ok && a2.ok && b.ok).toBe(true);
    if (!a.ok || !a2.ok || !b.ok) return;
    const members = store.bots;
    const aBot = store.botForTurn(a.instance.id)!;
    const bBot = store.botForTurn(b.instance.id)!;
    const originalView = store.botForTurn(original.id)!;
    const originalChiefView = store.botForTurn(originalChief.id)!;
    expect(canReachPeer(aBot, originalView)).toBe(false);
    expect(canReachPeer(originalView, aBot)).toBe(false);
    expect(canReachPeer(aBot, bBot)).toBe(false);
    expect(canReachPeer({ ...originalChiefView, chiefOfStaff: true } as RosterMember, aBot)).toBe(false);
    expect(reachablePeers(members, originalView).every((peer) => !peer.projectId)).toBe(true);
    expect(reachablePeers(members, aBot).map((peer) => peer.id)).toEqual([a2.instance.id]);
    expect(reachablePeers(members, { ...aBot, archivedAt: 1 }).length).toBe(0);
    store.patchGroup(store.createGroup("Site room", [a.instance.id, a2.instance.id], false, undefined, { projectId: projectA.id }).id, {});
    expect(store.projectRecord(projectA.id)?.chiefInstanceId).toBe(a.instance.id);
    // Archive a member: it leaves the peer roster and cannot receive delegation.
    store.removeBotFromProject(projectA.id, a2.instance.id);
    expect(store.bot(a2.instance.id)?.archivedAt).toBeTypeOf("number");
    expect(reachablePeers(store.bots, store.botForTurn(a.instance.id)!).map((peer) => peer.id)).toEqual([]);
  });

  it("migrates folders and departments into projects once, with AGENTS.md, memory, rooms, chief, workflows and computers", () => {
    const dir = tempDir("migration-cwd");
    const otherDir = tempDir("migration-other");
    mkdirSync(join(DATA_DIR, "workspaces", "lead"), { recursive: true });
    writeFileSync(join(DATA_DIR, "workspaces", "lead", "MEMORY.md"), "Personal memory of the original");
    const lead = legacyBot("lead", "Lead", { section: "Launch", chiefOfStaff: true, cwd: dir, projects: [{ id: "folder-1", name: "Old folder", emoji: "📁" }] });
    const helper = legacyBot("helper", "Helper", { section: "Launch", cwd: otherDir });
    const free = legacyBot("free", "Free", { section: "" });
    (lead.tasks![0] as unknown as Record<string, unknown>).projectId = "folder-1";
    writeFileSync(join(DATA_DIR, "bots.json"), JSON.stringify([lead, helper, free], null, 2));
    writeFileSync(join(DATA_DIR, "groups.json"), JSON.stringify([
      { id: "room-launch", threadId: "room-launch-thread", name: "Launch room", memberIds: ["lead", "helper"], defaultResponder: { kind: "mentions" }, bulletin: "", unread: false, createdAt: 1, section: "Launch", tasks: [{ threadId: "room-launch-thread", title: "Room", createdAt: 1, updatedAt: 1 }] },
    ], null, 2));
    writeSectionContext("Launch", "Ship carefully. Never skip the checklist.");
    writeSectionContext("", "General house rules");
    const teamMemory = new TeamMemory(join(DATA_DIR, "team-memory.json"));
    const proposed = teamMemory.propose("Launch", { kind: "term", name: "Launchpad", detail: "The release checklist" }, { botId: "lead", botName: "Lead", threadId: "t", at: 1 });
    teamMemory.resolve("Launch", proposed.entry.id, "accept");
    writeFileSync(join(DATA_DIR, "workflows.json"), JSON.stringify({
      version: 1,
      workflows: [{
        id: "11111111-1111-4111-8111-111111111111", version: 1, name: "Launch flow", department: "Launch",
        steps: [{ id: "collect", kind: "bot", name: "Collect", botId: "lead", instructions: "Collect.", outputs: [{ path: "out.txt" }] }],
        triggers: [{ id: "manual", kind: "manual", name: "Manual" }], createdAt: 1, updatedAt: 1,
      }],
    }, null, 2));
    writeFileSync(join(DATA_DIR, "team-computers.json"), JSON.stringify({ version: 1, environmentId: "env-1", computers: [{ id: "comp-1", name: "Launch desktop", section: "Launch", createdAt: 1 }] }, null, 2));

    const store = new Store(selection);
    const launch = store.projects.find((project) => !project.builtin && project.name === "Launch")!;
    expect(launch).toMatchObject({ cwd: dir });
    expect(readProjectAgents(dir).ok && readProjectAgents(dir)).toMatchObject({ exists: true });
    expect((readProjectAgents(dir) as { text: string }).text).toContain("Ship carefully. Never skip the checklist.");
    const instances = store.projectInstances(launch.id);
    expect(instances).toHaveLength(2);
    expect(instances.map((instance) => instance.sourceBotId).sort()).toEqual(["helper", "lead"]);
    const leadInstance = instances.find((instance) => instance.sourceBotId === "lead")!;
    expect(store.projectRecord(launch.id)?.chiefInstanceId).toBe(leadInstance.id);
    // Personal memory is not copied to the instance; shared memory is visible on the project key.
    expect(existsSync(workspaceDir(leadInstance.id))).toBe(false);
    expect(new TeamMemory(join(DATA_DIR, "team-memory.json")).list(projectMemoryKey(launch.id)).map((entry) => entry.name)).toContain("Launchpad");
    expect(store.projectRecord(GENERAL_PROJECT_ID)?.generalContext).toBe("General house rules");
    expect(new TeamMemory(join(DATA_DIR, "team-memory.json")).list(projectMemoryKey(GENERAL_PROJECT_ID))).toBeDefined();

    // Folder IDs are preserved and tasks carry folderId; old projectId mirror remains for compatibility.
    const migratedLead = store.bot("lead")!;
    expect(migratedLead.folders).toEqual([{ id: "folder-1", name: "Old folder", emoji: "📁" }]);
    expect(store.taskByThread("lead", "lead-thread")?.folderId).toBe("folder-1");

    // Room belongs to the project with mapped instance members; workflow and computer follow scope.
    const room = store.group("room-launch")!;
    expect(room.projectId).toBe(launch.id);
    expect(room.memberIds.sort()).toEqual(instances.map((instance) => instance.id).sort());
    const workflows = JSON.parse(readFileSync(join(DATA_DIR, "workflows.json"), "utf8")) as { workflows: Array<{ projectId?: string }> };
    expect(workflows.workflows[0]?.projectId).toBe(launch.id);
    const computers = JSON.parse(readFileSync(join(DATA_DIR, "team-computers.json"), "utf8")) as { computers: Array<{ section: string }> };
    expect(computers.computers[0]?.section).toBe(`project:${launch.id}`);

    const state = readProjectsMigrationState();
    expect(state).toMatchObject({ version: 1, sections: { Launch: launch.id } });
    expect(state?.instances).toEqual(expect.arrayContaining([expect.objectContaining({ sourceBotId: "lead", projectId: launch.id })]));
    expect(existsSync(join(DATA_DIR, "projects-migration-backup", "bots.json"))).toBe(true);
    const originalBackup = JSON.parse(readFileSync(join(DATA_DIR, "projects-migration-backup", "bots.json"), "utf8")) as Array<{ id: string }>;
    expect(originalBackup.map((bot) => bot.id).sort()).toEqual(["free", "helper", "lead"]);

    // Versioned and idempotent: opening again creates no new instances, and migration run again is a no-op.
    const reloaded = new Store(selection);
    expect(reloaded.projectInstances(launch.id)).toHaveLength(2);
    expect(runProjectsMigration(reloaded)).toMatchObject({ version: 1 });
    expect(existsSync(join(DATA_DIR, PROJECTS_MIGRATION_FILE))).toBe(true);
  });
});
