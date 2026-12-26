import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { OverviewCostData, OverviewRoutinesData, OverviewStorageData, OverviewTasksData, OverviewBotsData } from "../shared/project-overview.ts";
import { DATA_DIR } from "./config.ts";
import type { ModelSelection } from "./contracts.ts";
import { createProjectOverviewService, localDayKey, resolveOverviewBounds } from "./project-overview.ts";
import type { RoutineRun } from "./routines.ts";
import { Store, type TaskRecord } from "./store.ts";

const selection = (): ModelSelection => ({ instanceId: "claude", model: "claude-sonnet-5" });
const NOW = Date.UTC(2026, 0, 15, 15, 0, 0);
const tempDirs: string[] = [];

function tempDir(name: string): string {
  const dir = mkdtempSync(join(tmpdir(), `omb-overview-${name}-`));
  tempDirs.push(dir);
  return dir;
}

function writeUsage(dataDir: string, rows: Array<Record<string, unknown> & { at: string; botId: string; costUsd: number | null }>): void {
  mkdirSync(join(dataDir, "usage"), { recursive: true });
  const byMonth = new Map<string, string[]>();
  for (const row of rows) {
    const record = {
      botName: row.botId,
      threadId: "thread",
      instanceId: "claude",
      driverKind: "claudeAgent",
      model: "claude-sonnet-5",
      input: 100,
      output: 50,
      trigger: { kind: "owner" },
      ...row,
    };
    const month = row.at.slice(0, 7);
    byMonth.set(month, [...(byMonth.get(month) ?? []), JSON.stringify(record)]);
  }
  for (const [month, lines] of byMonth) writeFileSync(join(dataDir, "usage", `${month}.jsonl`), `${lines.join("\n")}\n`);
}

function serviceFor(dataDir: string, routines: RoutineRun[] = [], historyBytes = 0) {
  return createProjectOverviewService({
    store: { get bots() { return storeRef!.bots; }, get groups() { return storeRef!.groups; }, projectInstances: (id, includeArchived) => storeRef!.projectInstances(id, includeArchived) },
    dataDir,
    routines: () => ({ listRuns: () => routines }),
    now: () => NOW,
    historyFacts: () => ({ bytes: historyBytes }),
  });
}

let storeRef: Store | null = null;

beforeEach(() => {
  rmSync(DATA_DIR, { recursive: true, force: true });
  storeRef = new Store(selection);
});

afterEach(() => {
  storeRef = null;
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("project overview period bounds", () => {
  it("builds half-open local-calendar ranges including today", () => {
    const now = Date.UTC(2026, 0, 15, 2, 0, 0);
    const tz = 180;
    expect(localDayKey(now, tz)).toBe("2026-01-14");
    const week = resolveOverviewBounds("last7Days", tz, now);
    expect(week.fromDate).toBe("2026-01-08");
    expect(week.toDate).toBe("2026-01-14");
    expect(new Date(week.startMs).toISOString()).toBe("2026-01-08T03:00:00.000Z");
    expect(new Date(week.endExclusiveMs).toISOString()).toBe("2026-01-15T03:00:00.000Z");
    const month = resolveOverviewBounds("last30Days", tz, now);
    expect(month.fromDate).toBe("2025-12-16");
    expect(month.toDate).toBe("2026-01-14");
    const all = resolveOverviewBounds("all", tz, now);
    expect(all.startMs).toBe(0);
    expect(all.toDate).toBe("2026-01-14");
  });

  it("assigns usage rows to local days and excludes the next midnight", async () => {
    const dataDir = tempDir("tz");
    const store = storeRef!;
    const original = store.createBot({ name: "Mira" }, { seedMessages: false });
    const project = store.createWorkspaceProject({ name: "Site" })!;
    const added = store.addBotToProject(project.id, original.id);
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const instance = added.instance;
    const localNow = Date.UTC(2026, 0, 15, 2, 0, 0);
    writeUsage(dataDir, [
      { at: "2026-01-15T02:30:00.000Z", botId: instance.id, costUsd: 1 },
      { at: "2026-01-15T03:00:00.000Z", botId: instance.id, costUsd: 5 },
    ]);
    const service = createProjectOverviewService({
      store: { get bots() { return store.bots; }, get groups() { return store.groups; }, projectInstances: (id, includeArchived) => store.projectInstances(id, includeArchived) },
      dataDir,
      routines: () => ({ listRuns: () => [] }),
      now: () => localNow,
      historyFacts: () => ({ bytes: 0 }),
    });
    const overview = await service.overview(project, { period: "last7Days", tzOffsetMinutes: 180 });
    const cost = (overview as { cost: OverviewCostData }).cost;
    expect(cost.totalUsd).toBe(1);
    expect(cost.daily).toHaveLength(7);
    expect(cost.daily.at(-1)?.date).toBe("2026-01-14");
    expect(cost.daily.at(-1)?.totalUsd).toBe(1);
    expect(cost.daily.at(-1)?.bots).toEqual([expect.objectContaining({ botId: instance.id, costUsd: 1, availability: "complete" })]);
  });
});

describe("project overview cost aggregation", () => {
  it("isolates project instances, General originals and archived instance history, and reconciles daily costs", async () => {
    const dataDir = tempDir("cost");
    const store = storeRef!;
    const originalA = store.createBot({ name: "Mira" }, { seedMessages: false });
    const originalB = store.createBot({ name: "Lila" }, { seedMessages: false });
    const originalC = store.createBot({ name: "Theo" }, { seedMessages: false });
    const projectA = store.createWorkspaceProject({ name: "Site" })!;
    const projectB = store.createWorkspaceProject({ name: "App" })!;
    const addA = store.addBotToProject(projectA.id, originalA.id);
    const addB = store.addBotToProject(projectB.id, originalA.id);
    const addC = store.addBotToProject(projectA.id, originalC.id);
    expect(addA.ok && addB.ok && addC.ok).toBe(true);
    if (!addA.ok || !addB.ok || !addC.ok) return;
    const instanceA = addA.instance;
    const instanceB = addB.instance;
    const archivedC = addC.instance;
    expect(store.removeBotFromProject(projectA.id, archivedC.id).ok).toBe(true);

    writeUsage(dataDir, [
      { at: "2026-01-15T10:00:00.000Z", botId: instanceA.id, costUsd: 1.5, costSource: "estimated", startedAt: "2026-01-15T09:50:00.000Z", endedAt: "2026-01-15T09:55:00.000Z" },
      { at: "2026-01-14T10:00:00.000Z", botId: instanceA.id, costUsd: null },
      { at: "2026-01-13T10:00:00.000Z", botId: archivedC.id, costUsd: 0.5, startedAt: "2026-01-13T09:00:00.000Z", endedAt: "2026-01-13T09:10:00.000Z" },
      { at: "2026-01-12T10:00:00.000Z", botId: instanceB.id, costUsd: 9 },
      { at: "2026-01-11T10:00:00.000Z", botId: originalA.id, costUsd: 2 },
      { at: "2026-01-08T10:00:00.000Z", botId: instanceA.id, costUsd: 5 },
    ]);
    const service = serviceFor(dataDir);

    const overviewA = await service.overview(projectA, { period: "last7Days", tzOffsetMinutes: 0 });
    const costA = (overviewA as { cost: OverviewCostData }).cost;
    expect(costA.turns).toBe(3);
    expect(costA.pricedTurns).toBe(2);
    expect(costA.unpricedTurns).toBe(1);
    expect(costA.totalUsd).toBe(2);
    expect(costA.availability).toBe("partial");
    expect(costA.estimatedUsd).toBe(1.5);
    expect(costA.executionDurationMs).toBe(15 * 60_000);
    expect(costA.timedTurns).toBe(2);
    expect(costA.untimedTurns).toBe(1);
    expect(costA.range.fromDate).toBe("2026-01-09");
    expect(costA.daily.map((day) => day.date)).toEqual([
      "2026-01-09", "2026-01-10", "2026-01-11", "2026-01-12", "2026-01-13", "2026-01-14", "2026-01-15",
    ]);
    const knownDaily = costA.daily.reduce((sum, day) => sum + (day.totalUsd ?? 0), 0);
    expect(knownDaily).toBe(costA.totalUsd);
    const zeroDay = costA.daily.find((day) => day.date === "2026-01-10")!;
    expect(zeroDay).toMatchObject({ totalUsd: 0, availability: "complete", bots: [] });
    const unpricedDay = costA.daily.find((day) => day.date === "2026-01-14")!;
    expect(unpricedDay).toMatchObject({ totalUsd: null, availability: "unavailable" });
    expect(unpricedDay.bots[0]).toMatchObject({ botId: instanceA.id, costUsd: null, availability: "unavailable" });
    expect(costA.byBot.map((bot) => bot.botId).sort()).toEqual([instanceA.id, archivedC.id].sort());
    expect(costA.byBot.find((bot) => bot.botId === archivedC.id)).toMatchObject({ costUsd: 0.5, availability: "complete" });

    const overviewA30 = await service.overview(projectA, { period: "last30Days", tzOffsetMinutes: 0 });
    const costA30 = (overviewA30 as { cost: OverviewCostData }).cost;
    expect(costA30.daily).toHaveLength(30);
    expect(costA30.totalUsd).toBe(7);
    expect(costA30.turns).toBe(4);

    const overviewAAll = await service.overview(projectA, { period: "all", tzOffsetMinutes: 0 });
    const costAAll = (overviewAAll as { cost: OverviewCostData }).cost;
    expect(costAAll.range.fromDate).toBe("2026-01-08");
    expect(costAAll.daily.map((day) => day.date)[0]).toBe("2026-01-08");
    expect(costAAll.totalUsd).toBe(7);

    const overviewB = await service.overview(projectB, { period: "last7Days", tzOffsetMinutes: 0 });
    const costB = (overviewB as { cost: OverviewCostData }).cost;
    expect(costB.totalUsd).toBe(9);
    expect(costB.turns).toBe(1);
    expect(costB.availability).toBe("complete");

    const general = await service.overview(store.projectRecord("general")!, { period: "last7Days", tzOffsetMinutes: 0 });
    const generalCost = (general as { cost: OverviewCostData }).cost;
    expect(generalCost.totalUsd).toBe(2);
    expect(generalCost.turns).toBe(1);
    expect(generalCost.byBot.some((bot) => bot.botId === instanceA.id || bot.botId === instanceB.id)).toBe(false);
    expect(generalCost.byBot.find((bot) => bot.botId === originalA.id)).toMatchObject({ costUsd: 2 });
    expect(generalCost.byBot.find((bot) => bot.botId === originalB.id)).toMatchObject({ costUsd: 0, availability: "complete" });
  });

  it("reports unavailable cost when every turn lacks a price and complete zero when there are no rows", async () => {
    const dataDir = tempDir("cost-null");
    const store = storeRef!;
    const original = store.createBot({ name: "Mira" }, { seedMessages: false });
    const project = store.createWorkspaceProject({ name: "Site" })!;
    const added = store.addBotToProject(project.id, original.id);
    if (!added.ok) return;
    writeUsage(dataDir, [{ at: "2026-01-15T10:00:00.000Z", botId: added.instance.id, costUsd: null }]);
    const service = serviceFor(dataDir);
    const overview = await service.overview(project, { period: "last7Days", tzOffsetMinutes: 0 });
    const cost = (overview as { cost: OverviewCostData }).cost;
    expect(cost.totalUsd).toBeNull();
    expect(cost.availability).toBe("unavailable");
    expect(cost.executionDurationMs).toBeNull();

    const emptyDir = tempDir("cost-empty");
    const emptyService = serviceFor(emptyDir);
    const emptyOverview = await emptyService.overview(project, { period: "last7Days", tzOffsetMinutes: 0 });
    const emptyCost = (emptyOverview as { cost: OverviewCostData }).cost;
    expect(emptyCost.totalUsd).toBe(0);
    expect(emptyCost.availability).toBe("complete");
    expect(emptyCost.executionDurationMs).toBe(0);
  });
});

describe("project overview tasks and routines", () => {
  it("maps current and completed tasks without counting routine execution threads or out-of-window closures", async () => {
    const dataDir = tempDir("tasks");
    const store = storeRef!;
    const original = store.createBot({ name: "Mira" }, { seedMessages: false });
    const project = store.createWorkspaceProject({ name: "Site" })!;
    const added = store.addBotToProject(project.id, original.id);
    if (!added.ok) return;
    const instance = added.instance;
    const create = (title: string): TaskRecord => store.createTask(instance.id, title)!;

    const working = create("Working task");
    store.setTaskActivity(instance.id, working.threadId, "working");
    const waiting = create("Waiting task");
    store.setTaskActivity(instance.id, waiting.threadId, "waiting-on-you");
    const teammate = create("Teammate task");
    Object.assign(store.taskByThread(instance.id, teammate.threadId)!, { waitingForTeammates: true });
    const doneIn = create("Done today");
    store.setTaskClosedBy(instance.id, doneIn.threadId, { botId: instance.id, name: "Mira", at: NOW - 86_400_000 });
    const doneOut = create("Done long ago");
    store.setTaskClosedBy(instance.id, doneOut.threadId, { botId: instance.id, name: "Mira", at: NOW - 10 * 86_400_000 });
    const archivedIn = create("Archived today");
    store.patchTask(instance.id, archivedIn.threadId, { archivedAt: NOW - 2 * 86_400_000 });
    const routine = create("Routine execution");
    Object.assign(store.taskByThread(instance.id, routine.threadId)!, { routineRunId: "run-1" });
    const room = store.createGroup("Studio", [instance.id], false, undefined, { projectId: project.id });
    store.patchGroup(room.id, { busyBotId: instance.id });

    const service = serviceFor(dataDir);
    const overview = await service.overview(project, { period: "last7Days", tzOffsetMinutes: 0 });
    const tasks = (overview as { tasks: OverviewTasksData }).tasks;
    expect(tasks.inProgressCount).toBe(2);
    expect(tasks.blockedCount).toBe(2);
    expect(tasks.completedCount).toBe(2);
    expect(tasks.recent.map((item) => item.title)).not.toContain("Done long ago");
    expect(tasks.recent.map((item) => item.title)).not.toContain("Routine execution");
    expect(tasks.recent.slice(0, 2).every((item) => item.status === "blocked")).toBe(true);
    expect(tasks.recent.some((item) => item.roomName === "Studio" && item.status === "inProgress")).toBe(true);
    expect(tasks.recent.find((item) => item.title === "Done today")).toMatchObject({ status: "completed", completedAt: NOW - 86_400_000 });

    const thirty = await service.overview(project, { period: "last30Days", tzOffsetMinutes: 0 });
    expect((thirty as { tasks: OverviewTasksData }).tasks.completedCount).toBe(3);

    const botsOverview = await service.overview(project, { period: "last7Days", tzOffsetMinutes: 0, section: "bots" });
    const bots = (botsOverview as { bots: OverviewBotsData }).bots;
    expect(bots.bots).toHaveLength(1);
    expect(bots.bots[0]).toMatchObject({ id: instance.id, chief: true, openTasks: 4 });
  });

  it("counts terminal routine runs in the period and keeps other terminal categories separate", async () => {
    const dataDir = tempDir("routines");
    const store = storeRef!;
    const original = store.createBot({ name: "Mira" }, { seedMessages: false });
    const other = store.createBot({ name: "Lila" }, { seedMessages: false });
    const project = store.createWorkspaceProject({ name: "Site" })!;
    const added = store.addBotToProject(project.id, original.id);
    if (!added.ok) return;
    const instance = added.instance;
    const run = (id: string, status: RoutineRun["status"], at: number, botId = instance.id): RoutineRun => ({
      id, routineId: "r1", routineName: "Brief", botId, target: "bot", runOn: "maus",
      scheduledFor: at, status, manual: false, createdAt: at, finishedAt: at, ...(status === "failed" ? { error: "boom" } : {}),
    }) as RoutineRun;
    const service = serviceFor(dataDir, [
      run("a", "completed", NOW - 1 * 3_600_000),
      run("b", "completed", NOW - 2 * 3_600_000),
      run("c", "failed", NOW - 3 * 3_600_000),
      run("d", "cancelled", NOW - 4 * 3_600_000),
      run("e", "missed", NOW - 5 * 3_600_000),
      run("queued", "queued", NOW - 5_000),
      run("running", "running", NOW - 6_000),
      run("outside", "completed", NOW - 10 * 86_400_000),
      run("other", "failed", NOW - 7_000, other.id),
    ]);
    const overview = await service.overview(project, { period: "last7Days", tzOffsetMinutes: 0, section: "routines" });
    const routines = (overview as { routines: OverviewRoutinesData }).routines;
    expect(routines).toMatchObject({ runCount: 5, successCount: 2, failureCount: 1, otherTerminalCount: 2, availability: "complete" });
    expect(routines.successRate).toBeCloseTo(40, 6);
    expect(routines.recent.map((item) => item.id)).toEqual(["a", "b", "c", "d", "e"]);
    expect(routines.recent[2]).toMatchObject({ botName: "Mira", status: "failed", error: "boom" });

    const thirty = await service.overview(project, { period: "last30Days", tzOffsetMinutes: 0, section: "routines" });
    const routines30 = (thirty as { routines: OverviewRoutinesData }).routines;
    expect(routines30.runCount).toBe(6);
    expect(routines30.successCount).toBe(3);

    const none = serviceFor(dataDir, []);
    const empty = await none.overview(project, { period: "last7Days", tzOffsetMinutes: 0, section: "routines" });
    const emptyRoutines = (empty as { routines: OverviewRoutinesData }).routines;
    expect(emptyRoutines).toMatchObject({ runCount: 0, successCount: 0, failureCount: 0, otherTerminalCount: 0, successRate: null });
  });

  it("lists only active members as bots and pauses them when the project is archived", async () => {
    const dataDir = tempDir("bots");
    const store = storeRef!;
    const first = store.createBot({ name: "Mira" }, { seedMessages: false });
    const second = store.createBot({ name: "Lila" }, { seedMessages: false });
    const third = store.createBot({ name: "Theo" }, { seedMessages: false });
    const project = store.createWorkspaceProject({ name: "Site" })!;
    const addFirst = store.addBotToProject(project.id, first.id);
    const addSecond = store.addBotToProject(project.id, second.id);
    const addThird = store.addBotToProject(project.id, third.id);
    if (!addFirst.ok || !addSecond.ok || !addThird.ok) return;
    expect(store.removeBotFromProject(project.id, addThird.instance.id).ok).toBe(true);
    store.setTaskActivity(addFirst.instance.id, addFirst.instance.tasks![0]!.threadId, "working");
    writeUsage(dataDir, [{ at: "2026-01-15T10:00:00.000Z", botId: addFirst.instance.id, costUsd: 3 }]);

    const service = serviceFor(dataDir);
    const overview = await service.overview(project, { period: "last7Days", tzOffsetMinutes: 0, section: "bots" });
    const bots = (overview as { bots: OverviewBotsData }).bots.bots;
    expect(bots.map((bot) => bot.id).sort()).toEqual([addFirst.instance.id, addSecond.instance.id].sort());
    expect(bots.find((bot) => bot.id === addFirst.instance.id)).toMatchObject({ chief: true, costUsd: 3, costAvailability: "complete", openTasks: 1 });
    expect(bots.find((bot) => bot.id === addSecond.instance.id)).toMatchObject({ chief: false, costUsd: 0, costAvailability: "complete" });

    store.archiveWorkspaceProject(project.id);
    const archived = await service.overview(project, { period: "last7Days", tzOffsetMinutes: 0, section: "bots" });
    const archivedBots = (archived as { bots: OverviewBotsData }).bots.bots;
    expect(archivedBots.every((bot) => bot.status === "paused" && bot.openTasks === 0)).toBe(true);
  });
});

describe("project overview storage service", () => {
  it("returns a measuring placeholder, caches the background measurement and reuses it across periods", async () => {
    const dataDir = tempDir("storage-data");
    const cwd = tempDir("storage-cwd");
    writeFileSync(join(cwd, "file.txt"), "0123456789");
    const store = storeRef!;
    const original = store.createBot({ name: "Mira" }, { seedMessages: false });
    const project = store.createWorkspaceProject({ name: "Site", cwd })!;
    const added = store.addBotToProject(project.id, original.id);
    expect(added.ok).toBe(true);
    const workingBytes = 10 + statSync(join(cwd, "AGENTS.md")).size;
    let calls = 0;
    const service = createProjectOverviewService({
      store: { get bots() { return store.bots; }, get groups() { return store.groups; }, projectInstances: (id, includeArchived) => store.projectInstances(id, includeArchived) },
      dataDir,
      routines: () => ({ listRuns: () => [] }),
      now: () => NOW,
      historyFacts: () => { calls += 1; return { bytes: 20 }; },
    });
    const first = await service.overview(project, { period: "last7Days", tzOffsetMinutes: 0, section: "storage" });
    const storageFirst = (first as { storage: OverviewStorageData }).storage;
    expect(storageFirst.measuring).toBe(true);
    expect(storageFirst.measuredAt).toBeNull();
    const measured = await service.measureStorageNow(project);
    expect(measured.measuring).toBe(false);
    expect(measured.measuredAt).toBe(new Date(NOW).toISOString());
    expect(measured.totalBytes).toBe(workingBytes + 20);
    expect(measured.availability).toBe("complete");
    expect(measured.categories.find((category) => category.key === "workingDirectory")).toMatchObject({ bytes: workingBytes, availability: "complete" });
    expect(measured.categories.find((category) => category.key === "historyAndAttachments")).toMatchObject({ bytes: 20, availability: "complete" });
    expect(calls).toBe(1);

    const cachedMonth = await service.overview(project, { period: "last30Days", tzOffsetMinutes: 0, section: "storage" });
    const storageMonth = (cachedMonth as { storage: OverviewStorageData }).storage;
    expect(storageMonth.measuredAt).toBe(measured.measuredAt);
    expect(calls).toBe(1);

    const refreshed = await service.overview(project, { period: "last7Days", tzOffsetMinutes: 0, section: "storage", refreshStorage: true });
    const storageRefreshed = (refreshed as { storage: OverviewStorageData }).storage;
    expect(storageRefreshed.measuring).toBe(false);
    expect(storageRefreshed.measuredAt).toBe(new Date(NOW).toISOString());
    expect(calls).toBe(2);
  });
});
