import type { ProviderRegistry } from "../harness/registry.ts";
import type { RoutineManager } from "../routines.ts";
import type { BotRecord, GroupRecord, Store } from "../store.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface BotLifecycleRouteDeps {
  store: Pick<Store, "bots" | "bot" | "materializeInstancesForOriginal" | "deleteInstancesForOriginal">;
  routines(): RoutineManager | null;
  interruptAllDirectThreads(botId: string): Promise<void>;
  cancelDirectTurnDispatch(botId: string, expectedThreadId?: string): unknown;
  revokeInternalCapabilitiesForThread(threadId: string): void;
  activeGroupTurnForBot(botId: string): { group: GroupRecord; threadId: string } | null;
  cancelGroupTurnOperations(groupId: string, threadId: string): void;
  runningTurnInstance(bot: BotRecord | null | undefined, threadId: string): ReturnType<ProviderRegistry["get"]>;
  closeOpenApprovals(threadId: string): void;
  deleteBotWithLifecycle(botId: string): Promise<{ status: number; body: unknown }>;
  /** Background managers follow deleted instances' identity. */
  onInstanceRemoved?(botId: string): void;
}

export function createBotLifecycleRoutes(deps: BotLifecycleRouteDeps): RouteHandler {
  const {
    store, interruptAllDirectThreads, cancelDirectTurnDispatch, revokeInternalCapabilitiesForThread, activeGroupTurnForBot,
    cancelGroupTurnOperations, runningTurnInstance, closeOpenApprovals, deleteBotWithLifecycle,
  } = deps;
  return async ({ req, res, url, path, method, json, readBody }) => {
    let m: RegExpMatchArray | null = null;
    const routines = deps.routines();
    if (method === "POST" && path === "/api/local-computer/interrupt") {
      if (!String(req.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) {
        return json(res, 415, { error: "content-type must be application/json" });
      }
      await Promise.allSettled(
        store.bots
          .filter((bot) => bot.computer === "local")
          .map(async (bot) => {
            await interruptAllDirectThreads(bot.id);
            const routineRun = routines!.activeBotRunForBot(bot.id);
            if (routineRun) {
              cancelDirectTurnDispatch(bot.id, routineRun.threadId);
              if (routineRun.threadId) {
                revokeInternalCapabilitiesForThread(routineRun.threadId);
              }
              await routines!.cancelRun(routineRun.id);
            }
            const groupTurn = activeGroupTurnForBot(bot.id);
            if (groupTurn) {
              cancelGroupTurnOperations(groupTurn.group.id, groupTurn.threadId);
              revokeInternalCapabilitiesForThread(groupTurn.threadId);
              await runningTurnInstance(bot, groupTurn.threadId)?.adapter.interruptTurn(groupTurn.threadId).catch(() => {});
              closeOpenApprovals(groupTurn.threadId);
            }
          }),
      );
      return json(res, 200, { ok: true });
    }
    m = path.match(/^\/api\/bots\/([\w-]+)$/);
    if (m && method === "DELETE") {
      const target = store.bot(m[1]!);
      if (!target) return json(res, 404, { error: "no such bot" });
      const instances = store.bots.filter((bot) => bot.sourceBotId === target.id && bot.projectId);
      let body: { instances?: unknown; deleteInstances?: unknown; keepInstances?: unknown } | null | undefined;
      if (Number(req.headers["content-length"] ?? 0) > 0) {
        try { body = await readBody(req) as typeof body; } catch { body = null; }
      }
      const requested = url.searchParams.get("instances") ?? body?.instances
        ?? (body?.keepInstances === true ? "only" : body?.deleteInstances === true ? "all" : undefined);
      if (requested !== undefined && requested !== "only" && requested !== "all") {
        return json(res, 400, { error: "instances must be only or all" });
      }
      if (instances.length && requested === undefined) {
        return json(res, 409, {
          error: "This bot is a member of projects. Choose whether to delete all of its instances or only the original bot (instances keep a snapshot of its identity).",
          code: "original-instances-choice",
          instances: instances.map((bot) => ({ id: bot.id, projectId: bot.projectId, archivedAt: bot.archivedAt })),
        });
      }
      if (requested === "all" && instances.length && instances.some((bot) => bot.busy)) {
        return json(res, 409, { error: "Stop this bot's project instances before deleting them" });
      }
      if (requested === "only" && instances.length) store.materializeInstancesForOriginal(target.id);
      if (requested === "all" && instances.length) {
        const ids = instances.map((bot) => bot.id);
        store.deleteInstancesForOriginal(target.id);
        for (const id of ids) deps.onInstanceRemoved?.(id);
      }
      const result = await deleteBotWithLifecycle(target.id);
      return json(res, result.status, result.body);
    }
    return PASS;
  };
}
