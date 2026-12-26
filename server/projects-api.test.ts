import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { launchVerificationServer, type VerificationServer } from "../scripts/control-omb.ts";

describe("projects and instances through an isolated HTTP fixture", () => {
  let fixture: VerificationServer;
  let model: string;
  let dumpPath: string;
  let projectDir: string;
  const selection = () => ({ instanceId: "claude", model });
  const api = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`${fixture.info.url}${path}`, {
      method,
      headers: { "content-type": "application/json", origin: fixture.info.url },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const value = await response.json().catch(() => ({})) as any;
    return { status: response.status, body: value };
  };
  const list = async () => (await api("GET", "/api/bots?messages=30")).body;

  beforeAll(async () => {
    fixture = await launchVerificationServer();
    dumpPath = join(fixture.info.dataDir, "fake-claude-dump.json");
    const wrapper = join(fixture.info.dataDir, "project-turn-fixture.mjs");
    writeFileSync(wrapper, [
      "#!/usr/bin/env node",
      'process.env.FAKE_CLAUDE_MODE = "happy";',
      `process.env.FAKE_CLAUDE_DUMP = ${JSON.stringify(dumpPath)};`,
      `await import(${JSON.stringify(pathToFileURL(join(process.cwd(), "server/testing/fake-claude-cli.ts")).href)});`,
    ].join("\n"), { mode: 0o700 });
    expect((await api("PATCH", "/api/instances/claude", { cli: wrapper })).status).toBe(200);
    const catalog = (await api("GET", "/api/instances")).body.instances.find((instance: any) => instance.instanceId === "claude");
    model = catalog.models.options[0].id;
    projectDir = mkdtempSync(join(tmpdir(), "omb-project-http-"));
    writeFileSync(join(projectDir, "AGENTS.md"), "# Site rules\n\nAlways check the site before replying.\n");
  });

  afterAll(async () => {
    if (projectDir) rmSync(projectDir, { recursive: true, force: true });
    if (fixture) await fixture.close();
  });

  it("creates projects, adds the same bot to two projects, serves AGENTS.md and project rooms/memory", async () => {
    const first = (await api("POST", "/api/bots", { name: "Mira", modelSelection: selection() })).body.bot;
    const second = (await api("POST", "/api/bots", { name: "Nico", modelSelection: selection() })).body.bot;
    const created = await api("POST", "/api/projects", { name: "Site", cwd: projectDir, emoji: "🖥️", description: "Public site" });
    expect(created.status).toBe(201);
    const project = created.body.project;
    expect(project).toMatchObject({ name: "Site", cwd: projectDir, emoji: "🖥️", description: "Public site" });
    expect(project.cwdStatus).toMatchObject({ ok: true });
    expect(project.agentsExists).toBe(true);
    expect(existsSync(join(projectDir, "AGENTS.md"))).toBe(true);

    const agents = await api("GET", `/api/projects/${project.id}/agents`);
    expect(agents.status).toBe(200);
    expect(agents.body.text).toContain("Always check the site");

    const updated = await api("PUT", `/api/projects/${project.id}/agents`, { text: "# Site rules\n\nUse the project checklist.\n" });
    expect(updated.status).toBe(200);
    expect(readFileSync(join(projectDir, "AGENTS.md"), "utf8")).toContain("Use the project checklist.");

    const added = await api("POST", `/api/projects/${project.id}/bots`, { botId: first.id });
    expect(added.status).toBe(201);
    const mira = added.body.instance;
    expect(mira).toMatchObject({ projectId: project.id, sourceBotId: first.id, name: "Mira" });
    expect(added.body.project.chiefInstanceId).toBe(mira.id);
    expect((await api("GET", `/api/bots/${mira.id}/memory`)).status).toBe(200);

    // At most one active bot per (project, source original); archived removal/project deletion are explicit.
    expect((await api("POST", `/api/projects/${project.id}/bots`, { botId: first.id })).status).toBe(409);
    expect((await api("POST", `/api/projects/${project.id}/bots`, { botId: mira.id })).status).toBe(400);
    const nico = (await api("POST", `/api/projects/${project.id}/bots`, { botId: second.id })).body.instance;
    expect((await api("POST", `/api/projects/${project.id}/chief`, { instanceId: nico.id })).status).toBe(200);
    expect((await api("POST", `/api/projects/${project.id}/chief`, { instanceId: first.id })).status).toBe(400);

    // Room validation only admits active instances of the project.
    expect((await api("POST", `/api/projects/${project.id}/rooms`, { name: "Bad room", memberIds: [first.id] })).status).toBe(400);
    const room = await api("POST", `/api/projects/${project.id}/rooms`, { name: "Site room", memberIds: [mira.id, nico.id], description: "Shared work" });
    expect(room.status).toBe(201);
    expect(room.body.room).toMatchObject({ name: "Site room", projectId: project.id });
    expect(room.body.room.memberIds.sort()).toEqual([mira.id, nico.id].sort());

    // Project shared memory is scoped to the project key.
    const memory = await api("POST", `/api/projects/${project.id}/memory`, { kind: "term", name: "Checklist", detail: "The release checklist" });
    expect(memory.status).toBe(201);
    expect(memory.body.entries.map((entry: any) => entry.name)).toContain("Checklist");

    // Global bots list keeps originals separate from project instances and carries project metadata.
    const listed = await list();
    expect(listed.bots.map((bot: any) => bot.id)).toEqual(expect.arrayContaining([first.id, second.id]));
    expect(listed.bots.some((bot: any) => bot.id === mira.id)).toBe(false);
    expect(listed.instances.map((bot: any) => bot.id)).toEqual(expect.arrayContaining([mira.id, nico.id]));
    expect(listed.projects.map((entry: any) => entry.id)).toEqual(expect.arrayContaining([project.id, "general"]));

    // Second project for the same original gets its own independent instance.
    const projectDirB = mkdtempSync(join(tmpdir(), "omb-project-http-b-"));
    try {
      const other = await api("POST", "/api/projects", { name: "App", cwd: projectDirB });
      expect(other.status).toBe(201);
      const miraB = (await api("POST", `/api/projects/${other.body.project.id}/bots`, { botId: first.id })).body.instance;
      expect(miraB.id).not.toBe(mira.id);
      expect(miraB.projectId).toBe(other.body.project.id);
      expect((await api("GET", `/api/bots/${mira.id}/memory`)).body.text).not.toContain("App");
    } finally {
      rmSync(projectDirB, { recursive: true, force: true });
    }
  });

  it("runs an instance turn in project.cwd with AGENTS.md and isolated memory", async () => {
    const original = (await api("POST", "/api/bots", { name: "Otto", modelSelection: selection() })).body.bot;
    const project = (await api("POST", "/api/projects", { name: "Runtime", cwd: projectDir })).body.project;
    const instance = (await api("POST", `/api/projects/${project.id}/bots`, { botId: original.id })).body.instance;

    const shared = await api("POST", `/api/projects/${project.id}/memory`, { kind: "term", name: "RuntimeCheck", detail: "Shared only in Runtime" });
    expect(shared.status).toBe(201);
    const sent = await api("POST", `/api/bots/${instance.id}/messages`, { threadId: instance.threadId, text: "Summarize the project rules." });
    expect(sent.status, JSON.stringify(sent.body)).toBe(202);
    await expect.poll(() => existsSync(dumpPath), { timeout: 20_000 }).toBe(true);
    await expect.poll(async () => {
      const current = (await list()).instances.find((bot: any) => bot.id === instance.id);
      return current?.busy === false;
    }, { timeout: 20_000 }).toBe(true);
    const dump = JSON.parse(readFileSync(dumpPath, "utf8"));
    expect(dump.cwd).toBe(projectDir);
    expect(JSON.stringify(dump)).toContain("Use the project checklist.");
    expect(JSON.stringify(dump)).toContain("Shared only in Runtime");
    expect((await api("GET", `/api/bots/${original.id}/memory`)).body.text).not.toContain("checklist");

    // The original's free conversation never reads the project's instructions or shared memory.
    writeFileSync(dumpPath, "");
    const free = await api("POST", `/api/bots/${original.id}/messages`, { threadId: original.threadId, text: "Say hello from a free chat." });
    expect(free.status, JSON.stringify(free.body)).toBe(202);
    await expect.poll(async () => {
      const current = (await list()).bots.find((bot: any) => bot.id === original.id);
      return current?.busy === false && readFileSync(dumpPath, "utf8").trim().length > 0;
    }, { timeout: 20_000 }).toBe(true);
    const freeDump = JSON.parse(readFileSync(dumpPath, "utf8"));
    expect(freeDump.cwd).not.toBe(projectDir);
    expect(JSON.stringify(freeDump)).not.toContain("Use the project checklist.");
    expect(JSON.stringify(freeDump)).not.toContain("Shared only in Runtime");
  });

  it("handles archiving, original deletion choices and destructive project deletion", async () => {
    const original = (await api("POST", "/api/bots", { name: "Ada", modelSelection: selection() })).body.bot;
    const other = (await api("POST", "/api/bots", { name: "Bo", modelSelection: selection() })).body.bot;
    const project = (await api("POST", "/api/projects", { name: "Lifecycle", cwd: projectDir })).body.project;
    const ada = (await api("POST", `/api/projects/${project.id}/bots`, { botId: original.id })).body.instance;
    const bo = (await api("POST", `/api/projects/${project.id}/bots`, { botId: other.id })).body.instance;

    // Removing the chief needs a successor.
    expect((await api("DELETE", `/api/projects/${project.id}/bots/${ada.id}`)).status).toBe(409);
    const removed = await api("DELETE", `/api/projects/${project.id}/bots/${ada.id}`, { successorInstanceId: bo.id });
    expect(removed.status).toBe(200);
    expect(removed.body.instance.archivedAt).toBeTypeOf("number");
    expect(removed.body.project.chiefInstanceId).toBe(bo.id);

    // Adding the same bot again offers reuse or fresh.
    const choice = await api("POST", `/api/projects/${project.id}/bots`, { botId: original.id });
    expect(choice.status).toBe(409);
    expect(choice.body.code).toBe("archived-instance-choice");
    const fresh = await api("POST", `/api/projects/${project.id}/bots`, { botId: original.id, createNew: true });
    expect(fresh.status).toBe(201);
    expect(fresh.body.instance.id).not.toBe(ada.id);
    expect(fresh.body.reused).toBe(false);

    // Delete the original bot: choosing only the original materializes its instances.
    expect((await api("DELETE", `/api/bots/${original.id}`)).status).toBe(409);
    const only = await api("DELETE", `/api/bots/${original.id}?instances=only`);
    expect(only.status).toBe(200);
    const projects = (await api("GET", "/api/projects")).body.projects;
    const lifecycle = projects.find((entry: any) => entry.id === project.id);
    const materialized = lifecycle.instances.find((entry: any) => entry.id === fresh.body.instance.id);
    expect(materialized.name).toBe("Ada");
    expect(materialized.sourceBotId).toBeUndefined();
    expect(materialized.projectId).toBe(project.id);

    // Archive and restore the project; deletion requires confirmation.
    expect((await api("POST", `/api/projects/${project.id}/archive`)).body.project.archivedAt).toBeTypeOf("number");
    expect((await api("POST", `/api/projects/${project.id}/restore`)).body.project.archivedAt).toBeUndefined();
    expect((await api("DELETE", `/api/projects/${project.id}`)).status).toBe(400);
    expect((await api("DELETE", `/api/projects/${project.id}?confirm=true`)).status).toBe(200);
    expect((await api("GET", "/api/projects")).body.projects.some((entry: any) => entry.id === project.id)).toBe(false);
    // General cannot be deleted or archived.
    expect((await api("DELETE", "/api/projects/general?confirm=true")).status).toBe(400);
    expect((await api("POST", "/api/projects/general/archive")).status).toBe(400);
    // The Bo original stays intact after its project disappears.
    expect((await list()).bots.some((bot: any) => bot.id === other.id)).toBe(true);
  });

  it("deletes all instances when choosing all for an original bot", async () => {
    const original = (await api("POST", "/api/bots", { name: "Cleo", modelSelection: selection() })).body.bot;
    const project = (await api("POST", "/api/projects", { name: "All instances", cwd: projectDir })).body.project;
    const instance = (await api("POST", `/api/projects/${project.id}/bots`, { botId: original.id })).body.instance;
    expect((await api("DELETE", `/api/bots/${original.id}?instances=all`)).status).toBe(200);
    expect((await api("GET", "/api/projects")).body.projects.find((entry: any) => entry.id === project.id).instances.some((entry: any) => entry.id === instance.id)).toBe(false);
    expect((await api("GET", `/api/projects/${project.id}`)).body.project.chiefInstanceId).toBeUndefined();
  });
});
