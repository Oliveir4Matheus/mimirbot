import { readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname } from "node:path";
import { z } from "zod";

import { projectMemoryKey } from "../../shared/projects.ts";
import type { Project } from "../../shared/projects.ts";
import type { WireBot } from "../../shared/wire.ts";
import { validateBotCwd } from "../bot-cwd.ts";
import { projectAgentsPath, projectCwdStatus, projectOverlapWarnings, readProjectAgents, writeProjectAgentsFile } from "../project-context.ts";
import type { BotRecord, GroupRecord, Store } from "../store.ts";
import { TEAM_MEMORY_KINDS, TeamMemory, TeamMemoryConflict, type TeamMemoryKind, type TeamMemoryInput } from "../team-memory.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface ProjectRoutesDeps {
  store: Pick<Store,
    | "bot" | "bots" | "projects" | "projectRecord" | "projectInstances" | "projectForBot" | "createWorkspaceProject" | "patchWorkspaceProject"
    | "archiveWorkspaceProject" | "restoreWorkspaceProject" | "deleteWorkspaceProject" | "addBotToProject" | "removeBotFromProject"
    | "restoreProjectInstance" | "setProjectChief" | "createGroup" | "groups" | "deleteGroup" | "patchGroup" | "resolveInstanceView">;
  teamMemory: Pick<TeamMemory, "list" | "propose" | "resolve" | "update" | "remove" | "promptSelection">;
  wireBot(bot: BotRecord): WireBot;
  publicBot(bot: BotRecord): WireBot & { messages?: unknown[]; hasMore?: boolean; activeLeafId?: string | null };
  messagePage(threadId: string, limit: number | undefined): { messages: unknown[]; hasMore?: boolean; activeLeafId: string | null };
  /** Background managers follow the instances' identity when a project is destroyed. */
  onInstanceRemoved?(botId: string): void;
}

const projectName = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= 80 ? trimmed : null;
};

function projectSummary(project: Project, store: Pick<Store, "projectInstances">, deps: Pick<ProjectRoutesDeps, "wireBot">) {
  const status = projectCwdStatus(project.cwd);
  const agents = project.cwd && status.ok ? readProjectAgents(project.cwd) : null;
  return {
    ...project,
    cwdStatus: status,
    agentsPath: project.cwd ? projectAgentsPath(project.cwd) : null,
    agentsExists: Boolean(agents?.ok && agents.exists),
    agentsText: agents?.ok ? agents.text : "",
    memberIds: store.projectInstances(project.id, false).map((bot) => bot.id),
    archivedMemberIds: store.projectInstances(project.id).filter((bot) => bot.archivedAt !== undefined).map((bot) => bot.id),
    instances: store.projectInstances(project.id).map((bot) => deps.wireBot(bot)),
  };
}

function projectRooms(store: Pick<Store, "groups">, projectId: string): GroupRecord[] {
  return store.groups.filter((group) => group.projectId === projectId);
}

export function createProjectRoutes(deps: ProjectRoutesDeps): RouteHandler {
  const { store, teamMemory, wireBot } = deps;
  const instancePayload = (bot: BotRecord) => ({
    ...deps.publicBot(bot),
    ...deps.messagePage(bot.threadId, 30),
  });
  const roomPayload = (room: GroupRecord) => ({
    id: room.id, name: room.name, description: room.description ?? "", bulletin: room.bulletin, threadId: room.threadId,
    memberIds: room.memberIds, defaultResponder: room.defaultResponder, projectId: room.projectId,
    cwd: room.cwd, pinnedCwd: room.pinnedCwd, createdAt: room.createdAt, unread: room.unread,
    tasks: room.tasks ?? [],
  });

  return async ({ req, res, url, path, method, json, readBody }) => {
    let m: RegExpMatchArray | null = null;

    if (path === "/api/projects/directory-agents" && method === "GET") {
      const raw = url.searchParams.get("cwd")?.trim();
      if (!raw) return json(res, 400, { error: "cwd is required" });
      const checked = validateBotCwd(raw);
      if (!checked.ok || !checked.cwd) return json(res, 400, { error: checked.ok ? "cwd is required" : checked.error });
      const read = readProjectAgents(checked.cwd);
      if (!read.ok) return json(res, 400, { error: read.error });
      return json(res, 200, { path: read.path, exists: read.exists, text: read.text });
    }

    if (path === "/api/projects/directories" && method === "GET") {
      const raw = url.searchParams.get("path")?.trim();
      const requested = raw ? raw.replace(/^~(?=\/|$)/, homedir()) : homedir();
      const checked = validateBotCwd(requested);
      if (!checked.ok || !checked.cwd) return json(res, 400, { error: checked.ok ? "path is required" : checked.error });
      const dir = checked.cwd;
      try {
        const dirs = readdirSync(dir, { withFileTypes: true })
          .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
          .map((entry) => ({ name: entry.name, path: `${dir === "/" ? "" : dir}/${entry.name}` }))
          .sort((a, b) => a.name.localeCompare(b.name));
        return json(res, 200, { path: dir, parent: dirname(dir) === dir ? null : dirname(dir), dirs });
      } catch (error) {
        return json(res, 400, { error: error instanceof Error ? error.message : String(error) });
      }
    }

    if (path === "/api/projects" && method === "GET") {
      const projects = store.projects.map((project) => projectSummary(project, store, { wireBot }));
      return json(res, 200, {
        projects,
        rooms: store.groups.filter((group) => !group.dm && group.projectId !== undefined).map(roomPayload),
        overlapWarnings: projectOverlapWarnings(store.projects),
      });
    }

    if (path === "/api/projects" && method === "POST") {
      const body = await readBody(req) as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) return json(res, 400, { error: "body must be a JSON object" });
      const name = projectName(body.name);
      if (!name) return json(res, 400, { error: "project name must be 1 to 80 characters" });
      if (body.emoji !== undefined && body.emoji !== null && (typeof body.emoji !== "string" || !body.emoji.length)) return json(res, 400, { error: "emoji must be one emoji or null" });
      let cwd: string | null | undefined;
      if (body.cwd !== undefined) {
        const checked = validateBotCwd(body.cwd);
        if (!checked.ok) return json(res, 400, { error: checked.error });
        cwd = checked.cwd;
      }
      try {
        const project = store.createWorkspaceProject({
          name,
          ...(typeof body.emoji === "string" ? { emoji: body.emoji } : {}),
          ...(typeof body.description === "string" ? { description: body.description } : {}),
          ...(cwd !== undefined ? { cwd } : {}),
        });
        if (!project) return json(res, 400, { error: "invalid project" });
        return json(res, 201, { project: projectSummary(project, store, { wireBot }) });
      } catch (error) {
        return json(res, 400, { error: error instanceof Error ? error.message : String(error) });
      }
    }

    m = path.match(/^\/api\/projects\/([\w-]+)$/);
    if (m && method === "GET") {
      const project = store.projectRecord(m[1]!);
      if (!project) return json(res, 404, { error: "no such project" });
      return json(res, 200, {
        project: projectSummary(project, store, { wireBot }),
        rooms: projectRooms(store, project.id).map(roomPayload),
      });
    }
    if (m && method === "PATCH") {
      const project = store.projectRecord(m[1]!);
      if (!project) return json(res, 404, { error: "no such project" });
      const body = await readBody(req) as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) return json(res, 400, { error: "body must be a JSON object" });
      const patch: { name?: string; emoji?: string | null; description?: string | null; cwd?: string | null } = {};
      if (body.name !== undefined) {
        const name = projectName(body.name);
        if (!name) return json(res, 400, { error: "project name must be 1 to 80 characters" });
        patch.name = name;
      }
      if (body.emoji !== undefined) {
        if (body.emoji !== null && typeof body.emoji !== "string") return json(res, 400, { error: "emoji must be one emoji or null" });
        patch.emoji = body.emoji as string | null;
      }
      if (body.description !== undefined) {
        if (body.description !== null && typeof body.description !== "string") return json(res, 400, { error: "description must be a string" });
        patch.description = body.description as string | null;
      }
      if (body.cwd !== undefined) {
        if (project.builtin) return json(res, 400, { error: "General has no working folder" });
        const checked = validateBotCwd(body.cwd);
        if (!checked.ok) return json(res, 400, { error: checked.error });
        patch.cwd = checked.cwd;
      }
      if (body.archived !== undefined) {
        if (typeof body.archived !== "boolean") return json(res, 400, { error: "archived must be true or false" });
        if (project.builtin) return json(res, 400, { error: "General cannot be archived" });
        if (body.archived) store.archiveWorkspaceProject(project.id);
        else store.restoreWorkspaceProject(project.id);
      }
      try {
        const updated = store.patchWorkspaceProject(project.id, patch);
        if (!updated) return json(res, 400, { error: "invalid project change" });
        return json(res, 200, { project: projectSummary(updated, store, { wireBot }), overlapWarnings: projectOverlapWarnings(store.projects) });
      } catch (error) {
        return json(res, 400, { error: error instanceof Error ? error.message : String(error) });
      }
    }
    if (m && method === "DELETE") {
      const project = store.projectRecord(m[1]!);
      if (!project) return json(res, 404, { error: "no such project" });
      if (project.builtin) return json(res, 400, { error: "General is built in and cannot be deleted" });
      const body = await readBody(req).catch(() => null);
      const confirm = url.searchParams.get("confirm") === "true" || (body && typeof body === "object" && (body as { confirm?: unknown }).confirm === true);
      if (!confirm) return json(res, 400, { error: "Deleting a project requires confirm: true" });
      const instances = store.projectInstances(project.id).map((bot) => bot.id);
      store.deleteWorkspaceProject(project.id);
      for (const botId of instances) deps.onInstanceRemoved?.(botId);
      const key = projectMemoryKey(project.id);
      for (const entry of teamMemory.list(key, true)) {
        try { teamMemory.remove(key, entry.id, entry.revision ?? ""); } catch { /* best effort for history entries */ }
      }
      return json(res, 200, { ok: true, deleted: project.id });
    }

    m = path.match(/^\/api\/projects\/([\w-]+)\/(archive|restore)$/);
    if (m && method === "POST") {
      const project = store.projectRecord(m[1]!);
      if (!project) return json(res, 404, { error: "no such project" });
      if (project.builtin) return json(res, 400, { error: "General cannot be archived" });
      const updated = m[2] === "archive" ? store.archiveWorkspaceProject(project.id) : store.restoreWorkspaceProject(project.id);
      return json(res, 200, { project: projectSummary(updated!, store, { wireBot }) });
    }

    m = path.match(/^\/api\/projects\/([\w-]+)\/agents$/);
    if (m && (method === "GET" || method === "PUT")) {
      const project = store.projectRecord(m[1]!);
      if (!project) return json(res, 404, { error: "no such project" });
      if (project.builtin) return json(res, 400, { error: "General has no AGENTS.md" });
      if (method === "GET") {
        if (!project.cwd) return json(res, 409, { error: "This project has no working folder" });
        const read = readProjectAgents(project.cwd);
        if (!read.ok) return json(res, 409, { error: read.error });
        return json(res, 200, { ...read, cwd: project.cwd });
      }
      if (!project.cwd) return json(res, 409, { error: "Choose a working folder before editing AGENTS.md" });
      const body = await readBody(req) as { text?: unknown } | null;
      if (!body || typeof body.text !== "string") return json(res, 400, { error: "text must be a string" });
      const written = writeProjectAgentsFile(project.cwd, body.text);
      if (!written.ok) return json(res, 400, { error: written.error });
      return json(res, 200, written);
    }

    m = path.match(/^\/api\/projects\/([\w-]+)\/bots$/);
    if (m && method === "POST") {
      const project = store.projectRecord(m[1]!);
      if (!project) return json(res, 404, { error: "no such project" });
      if (project.builtin) return json(res, 400, { error: "General houses original bots; add bots to a project" });
      const body = await readBody(req) as { botId?: unknown; reuseInstanceId?: unknown; reuseArchived?: unknown; createNew?: unknown } | null;
      if (!body || typeof body.botId !== "string" || !body.botId.trim()) return json(res, 400, { error: "botId is required" });
      const source = store.bot(body.botId.trim());
      if (!source) return json(res, 404, { error: "no such bot" });
      if (source.projectId) return json(res, 400, { error: "Only an original bot can be added to a project" });
      if (body.reuseInstanceId !== undefined && typeof body.reuseInstanceId !== "string") return json(res, 400, { error: "reuseInstanceId must be an instance id" });
      if (body.reuseArchived !== undefined && typeof body.reuseArchived !== "boolean") return json(res, 400, { error: "reuseArchived must be true or false" });
      if (body.createNew !== undefined && typeof body.createNew !== "boolean") return json(res, 400, { error: "createNew must be true or false" });
      const result = store.addBotToProject(project.id, source.id, {
        ...(typeof body.reuseInstanceId === "string" ? { reuseInstanceId: body.reuseInstanceId } : {}),
        ...(body.reuseArchived === true ? { reuseArchived: true } : {}),
        ...(body.createNew === true ? { createNew: true } : {}),
      });
      if (!result.ok) {
        if (result.reason === "needs-choice") {
          return json(res, 409, {
            error: "This bot already has an archived instance in this project. Reuse it or create a new one.",
            code: "archived-instance-choice",
            archivedInstances: (result.archivedInstances ?? []).map((bot) => wireBot(bot)),
          });
        }
        if (result.reason === "already-member") return json(res, 409, { error: "That bot is already an active member of this project" });
        if (result.reason === "source-not-found") return json(res, 400, { error: "Source must be an original bot" });
        if (result.reason === "builtin") return json(res, 400, { error: "General houses original bots; add bots to a project" });
        return json(res, 404, { error: "no such project" });
      }
      return json(res, 201, {
        instance: instancePayload(result.instance),
        reused: result.reused,
        project: projectSummary(store.projectRecord(project.id)!, store, { wireBot }),
      });
    }

    m = path.match(/^\/api\/projects\/([\w-]+)\/bots\/([\w-]+)$/);
    if (m && method === "DELETE") {
      const project = store.projectRecord(m[1]!);
      if (!project) return json(res, 404, { error: "no such project" });
      if (project.builtin) return json(res, 400, { error: "General houses original bots" });
      const body = await readBody(req).catch(() => null) as { successorInstanceId?: unknown; archiveProject?: unknown } | null;
      const successor = typeof body?.successorInstanceId === "string" ? body.successorInstanceId : url.searchParams.get("successorInstanceId") ?? undefined;
      const archiveProject = body?.archiveProject === true || url.searchParams.get("archiveProject") === "true";
      const result = store.removeBotFromProject(project.id, m[2]!, { ...(successor ? { successorInstanceId: successor } : {}), ...(archiveProject ? { archiveProject: true } : {}) });
      if (!result.ok) {
        if (result.reason === "need-successor") {
          return json(res, 409, { error: "Choose a successor chief or archive the project before removing its chief.", code: "need-successor" });
        }
        if (result.reason === "invalid-successor") return json(res, 400, { error: "successorInstanceId must name an active member of this project" });
        if (result.reason === "not-member") return json(res, 409, { error: "That bot is not an active member of this project" });
        return json(res, 404, { error: "no such project member" });
      }
      return json(res, 200, {
        ok: true,
        archivedProject: result.archivedProject,
        instance: wireBot(result.instance),
        project: projectSummary(store.projectRecord(project.id)!, store, { wireBot }),
      });
    }

    m = path.match(/^\/api\/projects\/([\w-]+)\/bots\/([\w-]+)\/restore$/);
    if (m && method === "POST") {
      const result = store.restoreProjectInstance(m[1]!, m[2]!);
      if (!result.ok) {
        const status = result.reason === "needs-choice" ? 409 : result.reason.includes("not-found") ? 404 : 400;
        return json(res, status, { error: `Could not restore that project bot: ${result.reason}` });
      }
      return json(res, 200, { instance: instancePayload(result.instance), project: projectSummary(store.projectRecord(m[1]!)!, store, { wireBot }) });
    }

    m = path.match(/^\/api\/projects\/([\w-]+)\/chief$/);
    if (m && method === "POST") {
      const body = await readBody(req) as { instanceId?: unknown } | null;
      if (!body || typeof body.instanceId !== "string") return json(res, 400, { error: "instanceId is required" });
      const project = store.setProjectChief(m[1]!, body.instanceId);
      if (!project) return json(res, 400, { error: "chief must be an active member of this project" });
      return json(res, 200, { project: projectSummary(project, store, { wireBot }) });
    }

    m = path.match(/^\/api\/projects\/([\w-]+)\/rooms$/);
    if (m && method === "POST") {
      const project = store.projectRecord(m[1]!);
      if (!project) return json(res, 404, { error: "no such project" });
      if (project.builtin) return json(res, 400, { error: "General rooms are free rooms and created with projectId absent" });
      const body = await readBody(req) as { name?: unknown; memberIds?: unknown; description?: unknown; bulletin?: unknown } | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) return json(res, 400, { error: "body must be a JSON object" });
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name || name.length > 100) return json(res, 400, { error: "room name must be 1 to 100 characters" });
      const active = new Set(store.projectInstances(project.id, false).map((bot) => bot.id));
      const requested = body.memberIds === undefined ? [...active] : Array.isArray(body.memberIds) && body.memberIds.every((id) => typeof id === "string") ? body.memberIds as string[] : null;
      if (!requested || requested.length === 0) return json(res, 400, { error: "memberIds must name active members of this project" });
      const unique = [...new Set(requested)];
      if (unique.some((id) => !active.has(id))) return json(res, 400, { error: "memberIds must name only active members of this project" });
      const group = store.createGroup(name, unique, false, undefined, {
        projectId: project.id,
        ...(typeof body.bulletin === "string" ? { bulletin: body.bulletin } : {}),
      });
      if (typeof body.description === "string" && body.description.trim()) {
        store.patchGroup(group.id, { description: body.description.trim().slice(0, 120) });
      }
      return json(res, 201, { room: roomPayload(store.groups.find((candidate) => candidate.id === group.id) ?? group) });
    }

    m = path.match(/^\/api\/projects\/([\w-]+)\/memory(?:\/([\w-]+))?$/);
    if (m && (method === "GET" || method === "POST" || method === "PATCH" || method === "DELETE")) {
      const project = store.projectRecord(m[1]!);
      if (!project) return json(res, 404, { error: "no such project" });
      const key = projectMemoryKey(project.id);
      if (!m[2]) {
        if (method === "GET") return json(res, 200, { entries: teamMemory.list(key), loadedIds: teamMemory.promptSelection(key).loadedIds });
        if (method === "POST") {
          const body = await readBody(req) as Record<string, unknown> | null;
          if (!body || typeof body !== "object" || !(TEAM_MEMORY_KINDS as readonly string[]).includes(String(body.kind))) {
            return json(res, 400, { error: `kind must be one of ${TEAM_MEMORY_KINDS.join(", ")}` });
          }
          try {
            const input: TeamMemoryInput = {
              kind: body.kind as TeamMemoryKind, name: String(body.name ?? ""), detail: String(body.detail ?? ""),
              ...(Array.isArray(body.aliases) ? { aliases: body.aliases.map(String) } : {}),
              ...(typeof body.key === "string" ? { key: body.key } : {}),
            };
            if (teamMemory.list(key).some((entry) => entry.status === "accepted" && entry.key === TeamMemory.normalize(input).key)) {
              return json(res, 409, { error: "This fact already exists. Edit its current revision instead of adding a replacement." });
            }
            const proposed = teamMemory.propose(key, input, { botId: "", botName: "you", threadId: "", at: Date.now() });
            if (proposed.status === "proposed") teamMemory.resolve(key, proposed.entry.id, "accept");
            return json(res, 201, { entries: teamMemory.list(key), loadedIds: teamMemory.promptSelection(key).loadedIds });
          } catch (error) {
            return json(res, 400, { error: error instanceof Error ? error.message : String(error) });
          }
        }
        return json(res, 405, { error: "method not allowed" });
      }
      const body = method === "DELETE" ? { expectedRevision: url.searchParams.get("revision") } : await readBody(req) as Record<string, unknown> | null;
      if (!body || typeof body.expectedRevision !== "string" || !body.expectedRevision) {
        return json(res, 428, { error: "Reload this memory and send its expectedRevision." });
      }
      try {
        if (method === "DELETE") {
          if (!teamMemory.remove(key, m[2]!, body.expectedRevision)) return json(res, 404, { error: "no such entry" });
        } else if (body.accept === true) {
          if (!teamMemory.resolve(key, m[2]!, "accept", body.expectedRevision).claimed) return json(res, 404, { error: "no such entry" });
        } else {
          const parsed = z.object({
            name: z.string().optional(), detail: z.string().optional(), aliases: z.array(z.string()).optional(),
            kind: z.enum(TEAM_MEMORY_KINDS).optional(), pinned: z.boolean().optional(), key: z.string().optional(),
          }).safeParse(body);
          if (!parsed.success) return json(res, 400, { error: "Invalid memory edit" });
          if (!teamMemory.update(key, m[2]!, parsed.data, body.expectedRevision)) return json(res, 404, { error: "no such entry" });
        }
        return json(res, 200, { entries: teamMemory.list(key), loadedIds: teamMemory.promptSelection(key).loadedIds });
      } catch (error) {
        return json(res, error instanceof TeamMemoryConflict ? 409 : 400, { error: error instanceof Error ? error.message : String(error) });
      }
    }

    return PASS;
  };
}

