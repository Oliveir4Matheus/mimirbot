import type { IncomingMessage, ServerResponse } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { workflowDefinitionSchema } from "../../shared/workflow.ts";
import { DATA_DIR } from "../config.ts";
import type { ModelSelection } from "../contracts.ts";
import { Store } from "../store.ts";
import { createWorkflowStore } from "./store.ts";
import { createWorkflowInternalRoutes, createWorkflowRoutes, type WorkflowInternalContext, type WorkflowRoutesDeps } from "../routes/workflows.ts";
import type { RouteContext } from "../routes/table.ts";

const selection = (): ModelSelection => ({ instanceId: "claude", model: "claude-sonnet-5" });
const definition = (overrides: Record<string, unknown> = {}) => workflowDefinitionSchema.parse({
  id: "8a5b1c2d-3e4f-4a5b-8c9d-0e1f2a3b4c5d",
  version: 1,
  name: "Project flow",
  department: "Project",
  steps: [{ id: "collect", name: "Collect", botId: "PLACEHOLDER", instructions: "Collect.", outputs: [{ path: "out.txt" }] }],
  triggers: [{ id: "manual", kind: "manual", name: "Manual" }],
  createdAt: 1,
  updatedAt: 1,
  ...overrides,
});

describe("workflow project scope", () => {
  let root: string;
  let projectDir: string;
  beforeEach(() => {
    rmSync(DATA_DIR, { recursive: true, force: true });
    root = mkdtempSync(join(tmpdir(), "omb-workflow-projects-"));
    projectDir = mkdtempSync(join(tmpdir(), "omb-workflow-project-dir-"));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(projectDir, { recursive: true, force: true });
  });

  it("keeps project workflows and free workflows from mixing bots, and validates steps on save and run", async () => {
    const store = new Store(selection);
    const original = store.createBot({ name: "Mira" }, { seedMessages: false });
    const project = store.createWorkspaceProject({ name: "Site", cwd: projectDir })!;
    const added = store.addBotToProject(project.id, original.id);
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const instance = added.instance;
    const workflowStore = createWorkflowStore({ dataDir: join(root, "data"), env: { OMB_WORKFLOWS_ROOT: join(root, "runs") }, now: () => 1, log: () => {} });
    const started: string[] = [];
    const deps: WorkflowRoutesDeps = {
      store: workflowStore,
      engine: {
        start: (id: string) => { started.push(id); return { ok: true, run: { id: "run", workflowId: id } }; },
      } as unknown as WorkflowRoutesDeps["engine"],
      bot: (id) => store.bot(id) ?? undefined,
      project: (id) => store.projectRecord(id),
      now: () => 1,
      log: () => {},
    };
    const publicRoutes = createWorkflowRoutes(deps);
    const internalRoutes = createWorkflowInternalRoutes(deps);
    const state: { status: number; body: unknown } = { status: 0, body: undefined };
    const res = { headersSent: false, writableEnded: false } as unknown as ServerResponse;
    const json = ((_res: ServerResponse, status: number, body: unknown) => { state.status = status; state.body = body; (res as unknown as { writableEnded: boolean }).writableEnded = true; }) as RouteContext["json"];
    const readBody = (async () => state.body) as RouteContext["readBody"];
    const call = async (method: string, path: string, body?: unknown) => {
      state.status = 0; state.body = body; (res as unknown as { writableEnded: boolean }).writableEnded = false;
      const url = new URL(`http://127.0.0.1${path}`);
      await publicRoutes({ req: {} as IncomingMessage, res, url, path, method, auth: {} as RouteContext["auth"], json, readBody });
      return { status: state.status, body: state.body };
    };
    const callInternal = async (method: string, path: string, botId: string, body?: unknown) => {
      state.status = 0; state.body = body; (res as unknown as { writableEnded: boolean }).writableEnded = false;
      const ctx: WorkflowInternalContext = { method, path, res, json, readBody: async () => body, botId, threadId: "thread-1" };
      await internalRoutes(ctx);
      return { status: state.status, body: state.body };
    };

    const projectDef = definition({ projectId: project.id, steps: [{ id: "collect", name: "Collect", botId: instance.id, instructions: "Collect.", outputs: [{ path: "out.txt" }] }] });
    const saved = await call("PUT", `/api/workflows/${projectDef.id}`, projectDef);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);

    // A project workflow refuses an original bot; a free workflow refuses a project instance.
    const mixed = definition({ id: "9a5b1c2d-3e4f-4a5b-8c9d-0e1f2a3b4c5d", projectId: project.id, steps: [{ id: "collect", name: "Collect", botId: original.id, instructions: "Collect.", outputs: [{ path: "out.txt" }] }] });
    expect((await call("PUT", `/api/workflows/${mixed.id}`, mixed)).status).toBe(400);
    const freeWithInstance = definition({ id: "aa5b1c2d-3e4f-4a5b-8c9d-0e1f2a3b4c5d", department: "General", steps: [{ id: "collect", name: "Collect", botId: instance.id, instructions: "Collect.", outputs: [{ path: "out.txt" }] }] });
    expect((await call("PUT", `/api/workflows/${freeWithInstance.id}`, freeWithInstance)).status).toBe(400);
    const free = definition({ id: "ab5b1c2d-3e4f-4a5b-8c9d-0e1f2a3b4c5d", department: "General", steps: [{ id: "collect", name: "Collect", botId: original.id, instructions: "Collect.", outputs: [{ path: "out.txt" }] }] });
    expect((await call("PUT", `/api/workflows/${free.id}`, free)).status).toBe(200);

    // Listing and running follow the caller's scope.
    const instanceList = await callInternal("GET", "/api/internal/workflows", instance.id);
    expect((instanceList.body as { workflows: Array<{ id: string }> }).workflows.map((workflow) => workflow.id)).toEqual([projectDef.id]);
    const originalList = await callInternal("GET", "/api/internal/workflows", original.id);
    expect((originalList.body as { workflows: Array<{ id: string }> }).workflows.map((workflow) => workflow.id)).toEqual([free.id]);
    expect((await callInternal("POST", `/api/internal/workflows/${free.id}/run`, instance.id)).status).toBe(403);
    expect((await callInternal("POST", `/api/internal/workflows/${projectDef.id}/run`, original.id)).status).toBe(403);
    expect((await callInternal("POST", `/api/internal/workflows/${projectDef.id}/run`, instance.id)).status).toBe(202);
    expect(started).toEqual([projectDef.id]);
    expect(workflowStore.readRun("run")).toBeUndefined();

    // Archived instance steps are invalidated at save and at run time.
    store.removeBotFromProject(project.id, instance.id);
    expect((await callInternal("POST", `/api/internal/workflows/${projectDef.id}/run`, instance.id)).status).toBe(403);
    const savedAgain = await call("PUT", `/api/workflows/${projectDef.id}`, projectDef);
    expect(savedAgain.status).toBe(400);
  });

  it("keeps a run's project scope on the stored run", async () => {
    const store = new Store(selection);
    const original = store.createBot({ name: "Mira" }, { seedMessages: false });
    const project = store.createWorkspaceProject({ name: "Site", cwd: projectDir })!;
    const instance = (store.addBotToProject(project.id, original.id) as { ok: true; instance: { id: string } }).instance;
    const workflowStore = createWorkflowStore({ dataDir: join(root, "data"), env: { OMB_WORKFLOWS_ROOT: join(root, "runs") }, now: () => 100, log: () => {} });
    const workflow = workflowStore.saveWorkflow(definition({ projectId: project.id, steps: [{ id: "collect", name: "Collect", botId: instance.id, instructions: "Collect.", outputs: [{ path: "out.txt" }] }] }));
    expect(workflow.ok).toBe(true);
    if (!workflow.ok) return;
    const run = workflowStore.createRun(workflow.workflow, { requestedBy: { botId: instance.id, threadId: "thread-1" } });
    expect(run.projectId).toBe(project.id);
    expect(workflowStore.readRun(run.id)?.projectId).toBe(project.id);
  });
});
