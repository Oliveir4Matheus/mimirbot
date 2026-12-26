import { readdirSync } from "node:fs";
import { join } from "node:path";

import type {
  BotCostSummary, BotOverviewSummary, DailyBotCost, DailyCostDay, MetricAvailability, OverviewBotsData,
  OverviewCostData, OverviewPeriod, OverviewRange, OverviewRoutineRun, OverviewRoutinesData, OverviewSection,
  OverviewStorageData, OverviewTaskItem, OverviewTasksData, ProjectOverviewData, ProjectOverviewSectionResponse,
  StorageCategory, StorageCategoryKey,
} from "../shared/project-overview.ts";
import type { Project } from "../shared/projects.ts";
import type { RoutineGoalStatus, RoutineRun, RoutineRunStatus } from "../shared/routines.ts";
import type { GroupRecord, Store, TaskRecord } from "./store.ts";
import { costSourceOf, readUsage, type UsageRow } from "./usage-ledger.ts";
import { measureScopeStorage, type MeasureScopeStorageInput } from "./project-storage.ts";

const DAY_MS = 86_400_000;
const TERMINAL_RUN_STATUSES = new Set<RoutineRunStatus>(["completed", "failed", "cancelled", "missed"]);
const RECENT_PER_STATUS = 4;
const RECENT_RUN_LIMIT = 6;

export interface OverviewBounds {
  startMs: number;
  endExclusiveMs: number;
  fromDate: string;
  toDate: string;
  today: string;
}

export function localDayKey(ms: number, tzOffsetMinutes: number): string {
  return new Date(ms - tzOffsetMinutes * 60_000).toISOString().slice(0, 10);
}

function parseDayKey(day: string): [number, number, number] {
  const [year, month, date] = day.split("-").map(Number);
  return [year ?? 1970, month ?? 1, date ?? 1];
}

export function localMidnightMs(day: string, tzOffsetMinutes: number): number {
  const [year, month, date] = parseDayKey(day);
  return Date.UTC(year, month - 1, date) + tzOffsetMinutes * 60_000;
}

export function shiftDayKey(day: string, deltaDays: number): string {
  const [year, month, date] = parseDayKey(day);
  return new Date(Date.UTC(year, month - 1, date) + deltaDays * DAY_MS).toISOString().slice(0, 10);
}

export function resolveOverviewBounds(period: OverviewPeriod, tzOffsetMinutes: number, nowMs: number): OverviewBounds {
  const today = localDayKey(nowMs, tzOffsetMinutes);
  const endExclusiveMs = localMidnightMs(shiftDayKey(today, 1), tzOffsetMinutes);
  if (period === "all") return { startMs: 0, endExclusiveMs, fromDate: today, toDate: today, today };
  const days = period === "last7Days" ? 7 : 30;
  const fromDate = shiftDayKey(today, -(days - 1));
  return {
    startMs: localMidnightMs(fromDate, tzOffsetMinutes),
    endExclusiveMs,
    fromDate,
    toDate: today,
    today,
  };
}

function dayKeys(fromDate: string, toDate: string): string[] {
  const keys: string[] = [];
  for (let day = fromDate; day <= toDate; day = shiftDayKey(day, 1)) keys.push(day);
  return keys;
}

function scopeForProject(project: Project): ProjectOverviewData["scope"] {
  return project.builtin ? { kind: "general" } : { kind: "project", projectId: project.id };
}

interface ScopeInfo {
  project: Project;
  scope: ProjectOverviewData["scope"];
  /** Every identity attributed to the scope, including archived project instances. */
  identities: Store["bots"];
  /** Members shown in the dashboard: active project instances, or original bots in General. */
  activeMembers: Store["bots"];
  botIds: Set<string>;
  rooms: GroupRecord[];
  threadIds: string[];
}

function buildScopeInfo(store: Pick<Store, "bots" | "groups" | "projectInstances">, project: Project): ScopeInfo {
  const identities = project.builtin
    ? store.bots.filter((bot) => !bot.projectId)
    : store.projectInstances(project.id, true);
  const activeMembers = project.builtin
    ? identities.filter((bot) => !bot.hidden)
    : identities.filter((bot) => bot.archivedAt === undefined && !bot.hidden);
  const rooms = project.builtin
    ? store.groups.filter((group) => !group.dm && !group.projectId)
    : store.groups.filter((group) => !group.dm && group.projectId === project.id);
  const threadIds = new Set<string>();
  for (const bot of identities) {
    if (bot.threadId) threadIds.add(bot.threadId);
    if (bot.mainThreadId) threadIds.add(bot.mainThreadId);
    for (const task of bot.tasks ?? []) threadIds.add(task.threadId);
  }
  for (const room of rooms) {
    threadIds.add(room.threadId);
    for (const task of room.tasks ?? []) threadIds.add(task.threadId);
  }
  return {
    project,
    scope: scopeForProject(project),
    identities,
    activeMembers,
    botIds: new Set(identities.map((bot) => bot.id)),
    rooms,
    threadIds: [...threadIds],
  };
}

function scopedUsageRows(
  dataDir: string,
  botIds: ReadonlySet<string>,
  bounds: OverviewBounds,
  period: OverviewPeriod,
): UsageRow[] {
  if (!botIds.size) return [];
  let rows: UsageRow[];
  if (period === "all") {
    let months: string[];
    try {
      months = readdirSync(join(dataDir, "usage"))
        .filter((name) => /^\d{4}-\d{2}\.jsonl$/.test(name))
        .sort();
    } catch {
      return [];
    }
    if (!months.length) return [];
    const [year, month] = months[0]!.slice(0, 7).split("-").map(Number);
    rows = readUsage(dataDir, {
      from: new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, 1)),
      to: new Date(bounds.endExclusiveMs - 1),
    });
  } else {
    rows = readUsage(dataDir, { from: new Date(bounds.startMs), to: new Date(bounds.endExclusiveMs - 1) });
  }
  return rows.filter((row) => {
    if (!botIds.has(row.botId)) return false;
    const at = Date.parse(row.at);
    return Number.isFinite(at) && at >= bounds.startMs && at < bounds.endExclusiveMs;
  });
}

interface CostAcc {
  turns: number;
  pricedTurns: number;
  unpricedTurns: number;
  costUsd: number;
  estimatedUsd: number;
  estimatedTurns: number;
  durationMs: number;
  timedTurns: number;
}

function emptyCostAcc(): CostAcc {
  return { turns: 0, pricedTurns: 0, unpricedTurns: 0, costUsd: 0, estimatedUsd: 0, estimatedTurns: 0, durationMs: 0, timedTurns: 0 };
}

function addUsageToAcc(acc: CostAcc, row: UsageRow): void {
  acc.turns += 1;
  const cost = typeof row.costUsd === "number" && Number.isFinite(row.costUsd) && row.costUsd >= 0 ? row.costUsd : null;
  if (cost === null) acc.unpricedTurns += 1;
  else {
    acc.pricedTurns += 1;
    acc.costUsd += cost;
    if (costSourceOf(row) === "estimated") {
      acc.estimatedUsd += cost;
      acc.estimatedTurns += 1;
    }
  }
  const started = row.startedAt ? Date.parse(row.startedAt) : NaN;
  const ended = row.endedAt ? Date.parse(row.endedAt) : NaN;
  if (Number.isFinite(started) && Number.isFinite(ended) && ended >= started) {
    acc.durationMs += ended - started;
    acc.timedTurns += 1;
  }
}

function mergeCostAcc(into: CostAcc, from: CostAcc): void {
  into.turns += from.turns;
  into.pricedTurns += from.pricedTurns;
  into.unpricedTurns += from.unpricedTurns;
  into.costUsd += from.costUsd;
  into.estimatedUsd += from.estimatedUsd;
  into.estimatedTurns += from.estimatedTurns;
  into.durationMs += from.durationMs;
  into.timedTurns += from.timedTurns;
}

function accAvailability(acc: CostAcc): MetricAvailability {
  if (acc.turns === 0 || acc.unpricedTurns === 0) return "complete";
  return acc.pricedTurns === 0 ? "unavailable" : "partial";
}

function accCostUsd(acc: CostAcc): number | null {
  return acc.pricedTurns === 0 && acc.unpricedTurns > 0 ? null : acc.costUsd;
}

function accEstimatedUsd(acc: CostAcc): number | null {
  return acc.estimatedTurns > 0 ? acc.estimatedUsd : null;
}

function accDurationMs(acc: CostAcc): number | null {
  if (acc.timedTurns > 0) return acc.durationMs;
  return acc.turns > 0 ? null : 0;
}

interface CostBuildInput {
  store: Pick<Store, "bots">;
  dataDir: string;
  scopeInfo: ScopeInfo;
  bounds: OverviewBounds;
  period: OverviewPeriod;
  tzOffsetMinutes: number;
}

function buildCostData(input: CostBuildInput): OverviewCostData {
  const rows = scopedUsageRows(input.dataDir, input.scopeInfo.botIds, input.bounds, input.period);
  const storeById = new Map(input.store.bots.map((bot) => [bot.id, bot]));
  const latestRowName = new Map<string, string>();
  const totalAcc = emptyCostAcc();
  const byBot = new Map<string, CostAcc>();
  const byDay = new Map<string, Map<string, CostAcc>>();

  for (const row of rows) {
    if (row.botName) latestRowName.set(row.botId, row.botName);
    addUsageToAcc(totalAcc, row);
    let botAcc = byBot.get(row.botId);
    if (!botAcc) {
      botAcc = emptyCostAcc();
      byBot.set(row.botId, botAcc);
    }
    addUsageToAcc(botAcc, row);
    const date = localDayKey(Date.parse(row.at), input.tzOffsetMinutes);
    let dayMap = byDay.get(date);
    if (!dayMap) {
      dayMap = new Map();
      byDay.set(date, dayMap);
    }
    let dayBot = dayMap.get(row.botId);
    if (!dayBot) {
      dayBot = emptyCostAcc();
      dayMap.set(row.botId, dayBot);
    }
    addUsageToAcc(dayBot, row);
  }

  const botName = (botId: string): string => storeById.get(botId)?.name || latestRowName.get(botId) || botId;
  const fromDate = input.period === "all"
    ? (() => {
        const earliest = [...byDay.keys()].sort()[0];
        return earliest && earliest <= input.bounds.toDate ? earliest : input.bounds.toDate;
      })()
    : input.bounds.fromDate;
  const toDate = input.bounds.toDate;
  const daily: DailyCostDay[] = [];
  for (const date of dayKeys(fromDate, toDate)) {
    const dayMap = byDay.get(date);
    if (!dayMap || dayMap.size === 0) {
      daily.push({ date, totalUsd: 0, availability: "complete", bots: [] });
      continue;
    }
    const dayTotal = emptyCostAcc();
    const bots: DailyBotCost[] = [];
    for (const [botId, acc] of [...dayMap.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      mergeCostAcc(dayTotal, acc);
      bots.push({
        botId,
        botName: botName(botId),
        costUsd: accCostUsd(acc),
        availability: accAvailability(acc),
      });
    }
    daily.push({
      date,
      totalUsd: accCostUsd(dayTotal),
      availability: accAvailability(dayTotal),
      bots,
    });
  }

  const activeIds = input.scopeInfo.activeMembers.map((bot) => bot.id);
  for (const id of activeIds) {
    if (!byBot.has(id)) byBot.set(id, emptyCostAcc());
  }
  const summaries: BotCostSummary[] = [...byBot.entries()].map(([botId, acc]) => ({
    botId,
    botName: botName(botId),
    costUsd: accCostUsd(acc),
    availability: accAvailability(acc),
    turns: acc.turns,
    pricedTurns: acc.pricedTurns,
    unpricedTurns: acc.unpricedTurns,
    estimatedUsd: accEstimatedUsd(acc),
    executionDurationMs: accDurationMs(acc),
  }));
  summaries.sort((a, b) => {
    const costA = a.costUsd ?? Number.NEGATIVE_INFINITY;
    const costB = b.costUsd ?? Number.NEGATIVE_INFINITY;
    return costB - costA || a.botName.localeCompare(b.botName) || a.botId.localeCompare(b.botId);
  });

  const startInclusive = input.period === "all"
    ? new Date(localMidnightMs(fromDate, input.tzOffsetMinutes)).toISOString()
    : new Date(input.bounds.startMs).toISOString();
  const range: OverviewRange = {
    fromDate,
    toDate,
    startInclusive,
    endExclusive: new Date(input.bounds.endExclusiveMs).toISOString(),
  };

  return {
    totalUsd: accCostUsd(totalAcc),
    executionDurationMs: accDurationMs(totalAcc),
    timedTurns: totalAcc.timedTurns,
    untimedTurns: totalAcc.turns - totalAcc.timedTurns,
    turns: totalAcc.turns,
    pricedTurns: totalAcc.pricedTurns,
    unpricedTurns: totalAcc.unpricedTurns,
    estimatedUsd: accEstimatedUsd(totalAcc),
    availability: accAvailability(totalAcc),
    range,
    daily,
    byBot: summaries,
  };
}

function completionTime(task: Pick<TaskRecord, "closedBy" | "archivedAt">): number | undefined {
  const closedAt = task.closedBy?.at;
  if (typeof closedAt === "number" && Number.isFinite(closedAt) && closedAt >= 0) return closedAt;
  if (typeof task.archivedAt === "number" && Number.isFinite(task.archivedAt) && task.archivedAt >= 0) return task.archivedAt;
  return undefined;
}

function inWindow(at: number | undefined, bounds: OverviewBounds): at is number {
  return at !== undefined && at >= bounds.startMs && at < bounds.endExclusiveMs;
}

function taskStatusForOpen(task: Pick<TaskRecord, "activity" | "busy" | "waitingForTeammates">): "inProgress" | "blocked" | "open" {
  if (task.activity === "waiting-on-you" || task.waitingForTeammates === true) return "blocked";
  if (task.activity === "working" || (task.busy === true && task.activity !== "no-signal")) return "inProgress";
  return "open";
}

function botOpenTaskCount(bot: Store["bots"][number], projectArchived: boolean): number {
  if (projectArchived || bot.archivedAt !== undefined || bot.projectArchived) return 0;
  return (bot.tasks ?? []).filter((task) => !task.routineRunId && completionTime(task) === undefined).length;
}

function buildTasksData(scopeInfo: ScopeInfo, bounds: OverviewBounds): OverviewTasksData {
  const projectArchived = scopeInfo.project.archivedAt !== undefined;
  const pools: Record<OverviewTaskItem["status"], OverviewTaskItem[]> = { blocked: [], inProgress: [], open: [], completed: [] };
  const updateTime = (task: TaskRecord): number => task.updatedAt ?? task.lastThreadOrderAt ?? task.createdAt;

  for (const bot of scopeInfo.identities) {
    if (bot.hidden) continue;
    const canBeCurrent = !projectArchived && bot.archivedAt === undefined && !bot.projectArchived;
    for (const task of bot.tasks ?? []) {
      if (task.routineRunId) continue;
      const completedAt = completionTime(task);
      if (completedAt !== undefined) {
        if (!inWindow(completedAt, bounds)) continue;
        pools.completed.push({
          threadId: task.threadId,
          title: task.title,
          botId: bot.id,
          botName: bot.name,
          status: "completed",
          createdAt: task.createdAt,
          updatedAt: updateTime(task),
          completedAt,
        });
        continue;
      }
      if (!canBeCurrent) continue;
      const status = taskStatusForOpen(task);
      pools[status].push({
        threadId: task.threadId,
        title: task.title,
        botId: bot.id,
        botName: bot.name,
        status,
        createdAt: task.createdAt,
        updatedAt: updateTime(task),
      });
    }
  }

  if (!projectArchived) {
    for (const room of scopeInfo.rooms) {
      for (const task of room.tasks ?? []) {
        const working = task.working === true || (task.threadId === room.threadId && Boolean(room.busyBotId));
        const status: OverviewTaskItem["status"] = working ? "inProgress" : "open";
        pools[status].push({
          threadId: task.threadId,
          title: task.title,
          botId: null,
          botName: null,
          roomId: room.id,
          roomName: room.name,
          status,
          createdAt: task.createdAt,
          updatedAt: task.updatedAt ?? task.lastThreadOrderAt ?? task.createdAt,
        });
      }
    }
  }

  const byUpdated = (a: OverviewTaskItem, b: OverviewTaskItem): number => b.updatedAt - a.updatedAt;
  for (const status of ["blocked", "inProgress", "open"] as const) pools[status].sort(byUpdated);
  pools.completed.sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0) || byUpdated(a, b));
  const sampled = [
    ...pools.blocked.slice(0, RECENT_PER_STATUS),
    ...pools.inProgress.slice(0, RECENT_PER_STATUS),
    ...pools.open.slice(0, RECENT_PER_STATUS),
    ...pools.completed.slice(0, RECENT_PER_STATUS),
  ];
  const priority: Record<OverviewTaskItem["status"], number> = { blocked: 0, inProgress: 1, open: 2, completed: 3 };
  sampled.sort((a, b) => priority[a.status] - priority[b.status] ||
    (a.status === "completed" ? (b.completedAt ?? 0) - (a.completedAt ?? 0) : 0) || byUpdated(a, b));

  const inProgressCount = pools.inProgress.length;
  const blockedCount = pools.blocked.length;
  const openOnlyCount = pools.open.length;
  const completedCount = pools.completed.length;
  return {
    inProgressCount,
    blockedCount,
    completedCount,
    openCount: inProgressCount + blockedCount + openOnlyCount,
    recent: sampled,
    availability: "complete",
  };
}

function buildRoutinesData(
  store: Pick<Store, "bots">,
  routines: { listRuns(): RoutineRun[] } | null,
  scopeInfo: ScopeInfo,
  bounds: OverviewBounds,
): OverviewRoutinesData {
  const runs = routines?.listRuns() ?? [];
  const botNames = new Map(store.bots.map((bot) => [bot.id, bot.name]));
  const settled = runs.flatMap((run) => {
    if (!scopeInfo.botIds.has(run.botId) || !TERMINAL_RUN_STATUSES.has(run.status)) return [];
    const at = run.finishedAt ?? run.createdAt;
    if (!Number.isFinite(at) || at < bounds.startMs || at >= bounds.endExclusiveMs) return [];
    return [{ run, at }];
  });
  let successCount = 0;
  let failureCount = 0;
  let otherTerminalCount = 0;
  for (const { run } of settled) {
    if (run.status === "completed") successCount += 1;
    else if (run.status === "failed") failureCount += 1;
    else otherTerminalCount += 1;
  }
  const recent: OverviewRoutineRun[] = [...settled]
    .sort((a, b) => b.at - a.at)
    .slice(0, RECENT_RUN_LIMIT)
    .map(({ run, at }) => ({
      id: run.id,
      routineId: run.routineId,
      routineName: run.routineName || run.routineId,
      botId: run.botId,
      botName: botNames.get(run.botId) ?? null,
      status: run.status,
      ...(run.goalStatus ? { goalStatus: run.goalStatus as RoutineGoalStatus } : {}),
      scheduledFor: run.scheduledFor,
      finishedAt: Number.isFinite(run.finishedAt) ? run.finishedAt! : at,
      ...(typeof run.error === "string" && run.error ? { error: run.error.slice(0, 500) } : {}),
    }));
  const runCount = settled.length;
  return {
    runCount,
    successCount,
    failureCount,
    otherTerminalCount,
    successRate: runCount > 0 ? (successCount / runCount) * 100 : null,
    recent,
    availability: "complete",
  };
}

function buildBotsData(scopeInfo: ScopeInfo, cost: Pick<OverviewCostData, "byBot">): OverviewBotsData {
  const costById = new Map(cost.byBot.map((entry) => [entry.botId, entry]));
  const projectArchived = scopeInfo.project.archivedAt !== undefined;
  const bots: BotOverviewSummary[] = scopeInfo.activeMembers.map((bot) => {
    const activity = bot.activity ?? (bot.busy ? "working" : "idle");
    const status: BotOverviewSummary["status"] = projectArchived || bot.projectArchived
      ? "paused"
      : activity === "waiting-on-you"
        ? "waiting"
        : bot.busy || activity === "working"
          ? "working"
          : "idle";
    const costEntry = costById.get(bot.id);
    return {
      id: bot.id,
      name: bot.name,
      title: bot.title ?? "",
      chief: Boolean(scopeInfo.project.chiefInstanceId === bot.id && bot.archivedAt === undefined),
      activity,
      status,
      openTasks: botOpenTaskCount(bot, projectArchived),
      costUsd: costEntry ? costEntry.costUsd : 0,
      costAvailability: costEntry ? costEntry.availability : "complete",
    };
  });
  return { bots, availability: "complete" };
}

export interface ProjectOverviewServiceDeps {
  store: Pick<Store, "bots" | "groups" | "projectInstances">;
  dataDir: string;
  routines: () => { listRuns(): RoutineRun[] } | null;
  now?: () => number;
  storageTtlMs?: number;
  historyFacts?: MeasureScopeStorageInput["historyFacts"];
}

export interface ProjectOverviewQuery {
  period: OverviewPeriod;
  tzOffsetMinutes: number;
  section?: OverviewSection;
  refreshStorage?: boolean;
}

export interface ProjectOverviewService {
  overview(project: Project, query: ProjectOverviewQuery): Promise<ProjectOverviewData | ProjectOverviewSectionResponse>;
  measureStorageNow(project: Project): Promise<OverviewStorageData>;
  invalidateStorage(): void;
}

function storageCategoryKeys(scope: ProjectOverviewData["scope"]): StorageCategoryKey[] {
  return scope.kind === "general"
    ? ["botWorkspaces", "historyAndAttachments", "memoryAndLogs"]
    : ["workingDirectory", "botWorkspaces", "historyAndAttachments", "memoryAndLogs"];
}

function placeholderStorage(scope: ProjectOverviewData["scope"]): OverviewStorageData {
  const categories: StorageCategory[] = storageCategoryKeys(scope).map((key) => ({
    key,
    bytes: null,
    availability: "unavailable",
  }));
  return { totalBytes: null, categories, measuredAt: null, availability: "unavailable", measuring: true };
}

export function createProjectOverviewService(deps: ProjectOverviewServiceDeps): ProjectOverviewService {
  const now = deps.now ?? Date.now;
  const storageTtlMs = deps.storageTtlMs ?? 60_000;
  const storageCache = new Map<string, { data: OverviewStorageData; expiresAt: number }>();
  const storageJobs = new Map<string, Promise<void>>();

  const storageKey = (scopeInfo: ScopeInfo): string =>
    `${scopeInfo.scope.kind}:${scopeInfo.scope.kind === "project" ? scopeInfo.scope.projectId : ""}:` +
    `${scopeInfo.project.cwd ?? ""}:${scopeInfo.identities.map((bot) => bot.id).sort().join(",")}`;

  const runStorageJob = (key: string, scopeInfo: ScopeInfo): Promise<void> => {
    const existing = storageJobs.get(key);
    if (existing) return existing;
    const job = (async () => {
      try {
        const measurement = await measureScopeStorage({
          dataDir: deps.dataDir,
          scope: scopeInfo.scope,
          project: scopeInfo.project,
          identities: scopeInfo.identities.map((bot) => bot.id),
          threadIds: scopeInfo.threadIds,
          ...(deps.historyFacts ? { historyFacts: deps.historyFacts } : {}),
        });
        const measuredAt = new Date(now()).toISOString();
        storageCache.set(key, {
          data: { ...measurement, measuredAt, measuring: false },
          expiresAt: now() + storageTtlMs,
        });
      } catch (error) {
        console.warn(`project overview storage measurement failed: ${error instanceof Error ? error.message : String(error)}`);
        const categories: StorageCategory[] = storageCategoryKeys(scopeInfo.scope).map((category) => ({
          key: category,
          bytes: null,
          availability: "unavailable",
        }));
        storageCache.set(key, {
          data: {
            totalBytes: null,
            categories,
            measuredAt: null,
            availability: "unavailable",
            measuring: false,
            notes: ["measurement-failed"],
          },
          expiresAt: now() + 5_000,
        });
      } finally {
        storageJobs.delete(key);
      }
    })();
    storageJobs.set(key, job);
    return job;
  };

  const storageFor = async (scopeInfo: ScopeInfo, refresh: boolean): Promise<OverviewStorageData> => {
    const key = storageKey(scopeInfo);
    if (refresh) storageCache.delete(key);
    const cached = storageCache.get(key);
    const nowMs = now();
    if (cached && cached.expiresAt > nowMs) return { ...cached.data, measuring: false };
    const job = runStorageJob(key, scopeInfo);
    if (cached) return { ...cached.data, measuring: true };
    if (refresh) {
      await job;
      const finished = storageCache.get(key);
      if (finished) return { ...finished.data, measuring: false };
    }
    return placeholderStorage(scopeInfo.scope);
  };

  const measureStorageNow = async (project: Project): Promise<OverviewStorageData> => {
    const scopeInfo = buildScopeInfo(deps.store, project);
    const key = storageKey(scopeInfo);
    storageCache.delete(key);
    const existing = storageJobs.get(key);
    if (existing) await existing;
    if (!storageCache.has(key)) await runStorageJob(key, scopeInfo);
    return storageCache.get(key)?.data ?? placeholderStorage(scopeInfo.scope);
  };

  const overview = async (project: Project, query: ProjectOverviewQuery): Promise<ProjectOverviewData | ProjectOverviewSectionResponse> => {
    const nowMs = now();
    const scopeInfo = buildScopeInfo(deps.store, project);
    const bounds = resolveOverviewBounds(query.period, query.tzOffsetMinutes, nowMs);
    const base = {
      scope: scopeInfo.scope,
      period: query.period,
      timeZoneOffsetMinutes: query.tzOffsetMinutes,
      generatedAt: new Date(nowMs).toISOString(),
    };
    const costInput: CostBuildInput = {
      store: deps.store,
      dataDir: deps.dataDir,
      scopeInfo,
      bounds,
      period: query.period,
      tzOffsetMinutes: query.tzOffsetMinutes,
    };

    if (query.section) {
      const section = query.section;
      if (section === "cost") return { ...base, cost: buildCostData(costInput) };
      if (section === "tasks") return { ...base, tasks: buildTasksData(scopeInfo, bounds) };
      if (section === "routines") return { ...base, routines: buildRoutinesData(deps.store, deps.routines(), scopeInfo, bounds) };
      if (section === "storage") return { ...base, storage: await storageFor(scopeInfo, query.refreshStorage === true) };
      const cost = buildCostData(costInput);
      return { ...base, bots: buildBotsData(scopeInfo, cost) };
    }

    const cost = buildCostData(costInput);
    const tasks = buildTasksData(scopeInfo, bounds);
    const routines = buildRoutinesData(deps.store, deps.routines(), scopeInfo, bounds);
    const bots = buildBotsData(scopeInfo, cost);
    const storage = await storageFor(scopeInfo, query.refreshStorage === true);
    return { ...base, cost, storage, tasks, routines, bots };
  };

  return {
    overview,
    measureStorageNow,
    invalidateStorage: () => storageCache.clear(),
  };
}
