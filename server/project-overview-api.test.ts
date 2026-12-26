import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { launchVerificationServer, type VerificationServer } from "../scripts/control-omb.ts";
import type { OverviewBotsData, OverviewCostData, OverviewStorageData, OverviewTasksData } from "../shared/project-overview.ts";

describe("project overview through an isolated HTTP fixture", () => {
  let fixture: VerificationServer;
  const dirs: string[] = [];
  const api = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`${fixture.info.url}${path}`, {
      method,
      headers: { "content-type": "application/json", origin: fixture.info.url },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const value = await response.json().catch(() => ({})) as any;
    return { status: response.status, body: value, headers: response.headers };
  };
  const addUsage = (botId: string, costUsd: number | null, at = new Date().toISOString()) => {
    const dir = join(fixture.info.dataDir, "usage");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `${at.slice(0, 7)}.jsonl`);
    const row = {
      at, botId, botName: botId, threadId: "fixture-thread", instanceId: "claude", driverKind: "claudeAgent",
      model: "claude-sonnet-5", input: 10, output: 5, costUsd, trigger: { kind: "owner" },
    };
    try {
      writeFileSync(file, `${JSON.stringify(row)}\n`, { flag: "a" });
    } catch {
      writeFileSync(file, `${JSON.stringify(row)}\n`);
    }
  };

  beforeAll(async () => {
    fixture = await launchVerificationServer();
  });

  afterAll(async () => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
    if (fixture) await fixture.close();
  });

  it("isolates project instances from other projects and General, validates queries and measures storage in the background", async () => {
    const original = (await api("POST", "/api/bots", { name: "Mira" })).body.bot;
    const second = (await api("POST", "/api/bots", { name: "Lila" })).body.bot;
    const dirA = mkdtempSync(join(tmpdir(), "omb-overview-http-a-"));
    const dirB = mkdtempSync(join(tmpdir(), "omb-overview-http-b-"));
    dirs.push(dirA, dirB);
    writeFileSync(join(dirA, "project-file.txt"), "x".repeat(40));
    const projectA = (await api("POST", "/api/projects", { name: "Site", cwd: dirA })).body.project;
    const projectB = (await api("POST", "/api/projects", { name: "App", cwd: dirB })).body.project;
    const instanceA = (await api("POST", `/api/projects/${projectA.id}/bots`, { botId: original.id })).body.instance;
    const instanceA2 = (await api("POST", `/api/projects/${projectA.id}/bots`, { botId: second.id })).body.instance;
    const instanceB = (await api("POST", `/api/projects/${projectB.id}/bots`, { botId: original.id })).body.instance;

    addUsage(instanceA.id, 1.25);
    addUsage(instanceA.id, null);
    addUsage(instanceB.id, 7.5);
    addUsage(original.id, 3.5);

    const task = (await api("POST", `/api/bots/${instanceA.id}/tasks`, { title: "Finished task" })).body.task;
    expect((await api("PATCH", `/api/bots/${instanceA.id}/tasks/${task.threadId}`, { archivedAt: Date.now() - 1_000 })).status).toBe(200);

    const tz = new Date().getTimezoneOffset();
    const overviewA = await api("GET", `/api/projects/${projectA.id}/overview?period=last7Days&tz=${tz}`);
    expect(overviewA.status).toBe(200);
    expect(overviewA.headers.get("cache-control")).toBe("no-store");
    expect(overviewA.body).toMatchObject({ scope: { kind: "project", projectId: projectA.id }, period: "last7Days", timeZoneOffsetMinutes: tz });
    const costA = overviewA.body.cost as OverviewCostData;
    expect(costA.daily).toHaveLength(7);
    expect(costA.byBot.some((bot) => bot.botId === instanceB.id || bot.botId === original.id)).toBe(false);
    expect(costA.byBot.find((bot) => bot.botId === instanceA.id)).toMatchObject({ costUsd: 1.25, availability: "partial", unpricedTurns: 1 });
    expect(costA.totalUsd).toBe(1.25);
    expect(costA.availability).toBe("partial");
    const tasksA = overviewA.body.tasks as OverviewTasksData;
    expect(tasksA.completedCount).toBe(1);
    const botsA = overviewA.body.bots as OverviewBotsData;
    expect(botsA.bots.map((bot) => bot.id).sort()).toEqual([instanceA.id, instanceA2.id].sort());
    expect(botsA.bots.find((bot) => bot.id === instanceA.id)?.chief).toBe(true);

    const sectionCost = await api("GET", `/api/projects/${projectA.id}/overview?period=last7Days&tz=${tz}&section=cost`);
    expect(sectionCost.status).toBe(200);
    expect(sectionCost.body.cost.totalUsd).toBe(1.25);
    expect(sectionCost.body).not.toHaveProperty("tasks");

    const overviewB = await api("GET", `/api/projects/${projectB.id}/overview?period=last7Days&tz=${tz}&section=cost`);
    expect((overviewB.body.cost as OverviewCostData).totalUsd).toBe(7.5);
    const overviewGeneral = await api("GET", `/api/projects/general/overview?period=last7Days&tz=${tz}&section=cost`);
    expect(overviewGeneral.body).toMatchObject({ scope: { kind: "general" } });
    expect((overviewGeneral.body.cost as OverviewCostData).totalUsd).toBe(3.5);
    const generalBots = await api("GET", `/api/projects/general/overview?period=last7Days&tz=${tz}&section=bots`);
    const generalBotIds = (generalBots.body.bots as OverviewBotsData).bots.map((bot) => bot.id);
    expect(generalBotIds).toEqual(expect.arrayContaining([original.id, second.id]));
    expect(generalBotIds).not.toContain(instanceA.id);

    let storage: OverviewStorageData | null = null;
    await expect.poll(async () => {
      const response = await api("GET", `/api/projects/${projectA.id}/overview?period=last7Days&tz=${tz}&section=storage`);
      expect(response.status).toBe(200);
      storage = response.body.storage as OverviewStorageData;
      return storage.measuredAt;
    }, { timeout: 10_000 }).not.toBeNull();
    expect(storage!.categories.map((category) => category.key)).toContain("workingDirectory");
    expect(storage!.categories.find((category) => category.key === "workingDirectory")?.bytes).toBeGreaterThanOrEqual(40);
    expect(storage!.totalBytes).toBeGreaterThanOrEqual(40);

    let generalStorageData: OverviewStorageData | null = null;
    await expect.poll(async () => {
      const response = await api("GET", `/api/projects/general/overview?period=last7Days&tz=${tz}&section=storage`);
      expect(response.status).toBe(200);
      generalStorageData = response.body.storage as OverviewStorageData;
      return generalStorageData.measuredAt;
    }, { timeout: 10_000 }).not.toBeNull();
    expect(generalStorageData!.measuring).toBe(false);
    expect(generalStorageData!.categories.map((category) => category.key)).not.toContain("workingDirectory");

    expect((await api("GET", `/api/projects/${projectA.id}/overview?period=week`)).status).toBe(400);
    expect((await api("GET", `/api/projects/${projectA.id}/overview?tz=9999`)).status).toBe(400);
    expect((await api("GET", `/api/projects/${projectA.id}/overview?section=unknown`)).status).toBe(400);
    expect((await api("GET", "/api/projects/no-such-project/overview")).status).toBe(404);
    expect((await api("POST", `/api/projects/${projectA.id}/overview`)).status).toBe(405);
  }, 60_000);
});
