// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Bot } from "@/state/store";
import { ProjectOverview, type ProjectOverviewProps } from "./ProjectOverview";

const bot = (id: string, name: string, color = "blue"): Bot => ({
  id, threadId: `${id}-thread`, name, title: "Designer", description: "", color, unread: false, notifications: true,
  modelSelection: { instanceId: "claude", model: "sonnet" }, messages: [],
} as unknown as Bot);

const days = ["2026-01-09", "2026-01-10", "2026-01-11", "2026-01-12", "2026-01-13", "2026-01-14", "2026-01-15"];

function sections(overrides: Record<string, unknown> = {}) {
  return {
    cost: {
      totalUsd: 1.5, executionDurationMs: 3_600_000, timedTurns: 1, untimedTurns: 0, turns: 2, pricedTurns: 2, unpricedTurns: 0,
      estimatedUsd: null, availability: "complete",
      range: { fromDate: days[0], toDate: days[6], startInclusive: "2026-01-09T00:00:00.000Z", endExclusive: "2026-01-16T00:00:00.000Z" },
      daily: days.map((date, index) => ({
        date,
        totalUsd: index === 5 ? 1 : index === 6 ? 0.5 : 0,
        availability: "complete",
        bots: index === 5 ? [{ botId: "site-mira", botName: "Mira", costUsd: 1, availability: "complete" }]
          : index === 6 ? [{ botId: "site-nico", botName: "Nico", costUsd: 0.5, availability: "complete" }] : [],
      })),
      byBot: [
        { botId: "site-mira", botName: "Mira", costUsd: 1, availability: "complete", turns: 1, pricedTurns: 1, unpricedTurns: 0, estimatedUsd: null, executionDurationMs: 1_800_000 },
        { botId: "site-nico", botName: "Nico", costUsd: 0.5, availability: "complete", turns: 1, pricedTurns: 1, unpricedTurns: 0, estimatedUsd: null, executionDurationMs: 1_800_000 },
      ],
    },
    storage: {
      totalBytes: 2_000_000_000, measuredAt: "2026-01-15T12:00:00.000Z", availability: "complete", measuring: false,
      categories: [
        { key: "workingDirectory", bytes: 1_000_000_000, availability: "complete" },
        { key: "botWorkspaces", bytes: 500_000_000, availability: "complete" },
        { key: "historyAndAttachments", bytes: 300_000_000, availability: "complete" },
        { key: "memoryAndLogs", bytes: 200_000_000, availability: "complete" },
      ],
    },
    tasks: {
      inProgressCount: 1, blockedCount: 1, completedCount: 1, openCount: 4, availability: "complete",
      recent: [
        { threadId: "t-blocked", title: "Blocked work", botId: "site-mira", botName: "Mira", status: "blocked", createdAt: 1, updatedAt: 4 },
        { threadId: "t-progress", title: "Running work", botId: "site-nico", botName: "Nico", status: "inProgress", createdAt: 1, updatedAt: 3 },
        { threadId: "t-done", title: "Done work", botId: "site-mira", botName: "Mira", status: "completed", createdAt: 1, updatedAt: 2, completedAt: 2 },
        { threadId: "t-open", title: "Open work", botId: "site-mira", botName: "Mira", status: "open", createdAt: 1, updatedAt: 1 },
      ],
    },
    routines: {
      runCount: 3, successCount: 2, failureCount: 1, otherTerminalCount: 0, successRate: 66.666, availability: "complete",
      recent: [
        { id: "run-1", routineId: "r1", routineName: "Brief", botId: "site-mira", botName: "Mira", status: "failed", scheduledFor: 1, finishedAt: 2, error: "boom" },
      ],
    },
    bots: {
      availability: "complete",
      bots: [
        { id: "site-mira", name: "Mira", title: "Designer", chief: true, activity: "idle", status: "idle", openTasks: 2, costUsd: 1, costAvailability: "complete" },
        { id: "site-nico", name: "Nico", title: "Engineer", chief: false, activity: "working", status: "working", openTasks: 1, costUsd: 0.5, costAvailability: "complete" },
      ],
    },
    ...overrides,
  };
}

const response = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const errorResponse = () => new Response(JSON.stringify({ error: "boom" }), { status: 500, headers: { "content-type": "application/json" } });

function fetchBySection(data: ReturnType<typeof sections>, overrides: { cost?: (url: URL) => Promise<Response>; storage?: (url: URL) => Promise<Response>; tasks?: (url: URL) => Promise<Response> } = {}) {
  return vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input), "http://localhost");
    const section = url.searchParams.get("section") as keyof typeof data;
    if (section === "cost" && overrides.cost) return overrides.cost(url);
    if (section === "storage" && overrides.storage) return overrides.storage(url);
    if (section === "tasks" && overrides.tasks) return overrides.tasks(url);
    const base = {
      scope: { kind: "project", projectId: "site" }, period: url.searchParams.get("period") ?? "last7Days",
      timeZoneOffsetMinutes: 0, generatedAt: "2026-01-15T12:00:00.000Z",
    };
    return Promise.resolve(response(section ? { ...base, [section]: data[section] } : { ...base, ...data }));
  });
}

let host: HTMLDivElement;
let root: Root;

function baseProps(overrides: Partial<ProjectOverviewProps> = {}): ProjectOverviewProps {
  return {
    project: { id: "site", name: "Site", cwd: "/tmp/site" },
    bots: [bot("site-mira", "Mira"), bot("site-nico", "Nico")],
    period: "last7Days",
    onPeriodChange: vi.fn(),
    onOpenBot: vi.fn(),
    onOpenTask: vi.fn(),
    onOpenRoutines: vi.fn(),
    onOpenRoutineRun: vi.fn(),
    onOpenBotsManagement: vi.fn(),
    onViewConversations: vi.fn(),
    onOpenUsage: vi.fn(),
    ...overrides,
  };
}

function render(props: ProjectOverviewProps) {
  flushSync(() => root.render(createElement(ProjectOverview, props)));
}

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("ProjectOverview", () => {
  it("renders KPIs, stacked daily columns, storage pie, local task filters, routines and bots", async () => {
    const data = sections();
    vi.stubGlobal("fetch", fetchBySection(data));
    const props = baseProps();
    render(props);
    await vi.waitFor(() => expect(host.textContent).toContain("$1.50"));
    expect(host.textContent).toContain("Spend on bots");
    expect(host.textContent).toContain("1 h of execution recorded");
    expect(host.textContent).toContain("2 GB");
    expect(host.textContent).toContain("In progress");
    expect(host.textContent).toContain("Completed");
    expect(host.textContent).toContain("Routines run");
    expect(host.textContent).toContain("66.7% success");
    expect(host.querySelectorAll("[data-cost-day]")).toHaveLength(7);
    const pie = host.querySelector('[role="img"]');
    expect(pie?.getAttribute("aria-label")).toContain("Working folder: 1 GB, 50%");
    expect(pie?.getAttribute("style")).toContain("conic-gradient");

    const tasksSection = host.querySelector("#overview-tasks-title")!.closest("section")!;
    expect(tasksSection.querySelectorAll("tr[data-task-status]")).toHaveLength(4);
    const completedFilter = [...tasksSection.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Completed")!;
    flushSync(() => completedFilter.click());
    expect([...tasksSection.querySelectorAll("tr[data-task-status]")].map((row) => row.getAttribute("data-task-status"))).toEqual(["completed"]);
    expect(host.querySelector('button[aria-label^="In progress"]')?.textContent).toContain("1");

    const day = host.querySelector<HTMLButtonElement>('[data-cost-day="2026-01-14"]')!;
    flushSync(() => day.focus());
    const readout = host.querySelector('[aria-live="polite"]')!;
    expect(readout.textContent).toContain("Day total");
    expect(readout.textContent).toContain("Mira");
    expect(readout.textContent).toContain("$1.00");

    const detail = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "View details")!;
    flushSync(() => detail.click());
    expect(host.querySelector('[role="dialog"]')?.textContent).toContain("Spend by bot");
    expect(host.querySelector('[role="dialog"]')?.textContent).toContain("Nico");
    flushSync(() => [...host.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((button) => button.getAttribute("aria-label") === "Close")!.click());
    expect(host.querySelector('[role="dialog"]')).toBeNull();

    const taskButton = [...tasksSection.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Done work")!;
    flushSync(() => taskButton.click());
    expect(props.onOpenTask).toHaveBeenCalledWith(expect.objectContaining({ threadId: "t-done", status: "completed" }));

    const routineButton = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Brief"))!;
    flushSync(() => routineButton.click());
    expect(props.onOpenRoutineRun).toHaveBeenCalledWith(expect.objectContaining({ id: "run-1" }));

    const botButton = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label") === "Open Mira's conversation")!;
    flushSync(() => botButton.click());
    expect(props.onOpenBot).toHaveBeenCalledWith("site", "site-mira");

    const manage = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Manage")!;
    flushSync(() => manage.click());
    expect(props.onOpenBotsManagement).toHaveBeenCalled();
  });

  it("isolates a failed section and retries only that section", async () => {
    const data = sections();
    let taskCalls = 0;
    vi.stubGlobal("fetch", fetchBySection(data, {
      tasks: () => {
        taskCalls += 1;
        return Promise.resolve(taskCalls === 1 ? errorResponse() : response({ scope: { kind: "project", projectId: "site" }, period: "last7Days", timeZoneOffsetMinutes: 0, generatedAt: "2026-01-15T12:00:00.000Z", tasks: data.tasks }));
      },
    }));
    render(baseProps());
    await vi.waitFor(() => expect(host.querySelector("#overview-tasks-title")?.closest("section")?.textContent).toContain("Couldn't load this block."));
    expect(host.textContent).toContain("$1.50");
    expect(host.textContent).toContain("2 GB");
    const tasksSection = host.querySelector("#overview-tasks-title")!.closest("section")!;
    expect(tasksSection.textContent).not.toContain("Blocked work");
    const retry = [...tasksSection.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Try again"))!;
    flushSync(() => retry.click());
    await vi.waitFor(() => expect(tasksSection.textContent).toContain("Blocked work"));
    expect(tasksSection.textContent).not.toContain("Couldn't load this block.");
    expect(taskCalls).toBe(2);
  });

  it("discards a stale period response when the period changes", async () => {
    const data = sections();
    let resolveOld: ((value: Response) => void) | null = null;
    const oldCost = new Promise<Response>((resolve) => { resolveOld = resolve; });
    vi.stubGlobal("fetch", fetchBySection({
      ...data,
      cost: { ...data.cost, totalUsd: 9.75, daily: data.cost.daily.map((day) => ({ ...day, totalUsd: day.totalUsd === 0 ? 0 : day.totalUsd })) },
    }, {
      cost: (url) => {
        if (url.searchParams.get("period") === "last7Days") return oldCost;
        return Promise.resolve(response({ scope: { kind: "project", projectId: "site" }, period: "last30Days", timeZoneOffsetMinutes: 0, generatedAt: "2026-01-15T12:00:00.000Z", cost: { ...data.cost, totalUsd: 9.75, daily: data.cost.daily } }));
      },
    }));
    const props = baseProps();
    render(props);
    await vi.waitFor(() => expect(host.textContent).toContain("2 GB"));
    const select = host.querySelector<HTMLSelectElement>('select[aria-label="Period"]')!;
    flushSync(() => {
      select.value = "last30Days";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(props.onPeriodChange).toHaveBeenCalledWith("last30Days");
    const wrapped = baseProps({ period: "last30Days", onPeriodChange: props.onPeriodChange });
    render(wrapped);
    await vi.waitFor(() => expect(host.textContent).toContain("$9.75"));
    flushSync(() => resolveOld?.(response({ scope: { kind: "project", projectId: "site" }, period: "last7Days", timeZoneOffsetMinutes: 0, generatedAt: "2026-01-15T12:00:00.000Z", cost: { ...data.cost, totalUsd: 1.11 } })));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(host.textContent).toContain("$9.75");
    expect(host.textContent).not.toContain("$1.11");
  });

  it("polls while storage is measuring and then shows the measured result", async () => {
    const data = sections();
    let storageCalls = 0;
    const measured = data.storage;
    vi.stubGlobal("fetch", fetchBySection(data, {
      storage: () => {
        storageCalls += 1;
        const base = { scope: { kind: "project", projectId: "site" }, period: "last7Days", timeZoneOffsetMinutes: 0, generatedAt: "2026-01-15T12:00:00.000Z" };
        if (storageCalls === 1) {
          return Promise.resolve(response({ ...base, storage: { totalBytes: null, categories: measured.categories.map((category) => ({ key: category.key, bytes: null, availability: "unavailable" })), measuredAt: null, availability: "unavailable", measuring: true } }));
        }
        return Promise.resolve(response({ ...base, storage: measured }));
      },
    }));
    render(baseProps());
    await vi.waitFor(() => expect(host.textContent).toContain("Measuring storage"));
    await vi.waitFor(() => expect(host.textContent).toContain("2 GB"), { timeout: 2_000 });
    expect(storageCalls).toBeGreaterThanOrEqual(2);
    expect(host.textContent).not.toContain("Measuring storage…");
  });

  it("shows partial, unavailable, empty and non-applicable storage states honestly", async () => {
    const data = sections({
      storage: {
        totalBytes: 1_000, measuredAt: "2026-01-15T12:00:00.000Z", availability: "partial", measuring: false,
        notes: ["directory-missing"],
        categories: [
          { key: "workingDirectory", bytes: null, availability: "unavailable", notes: ["directory-missing"] },
          { key: "botWorkspaces", bytes: 1_000, availability: "complete" },
          { key: "historyAndAttachments", bytes: 0, availability: "complete" },
          { key: "memoryAndLogs", bytes: 0, availability: "complete" },
        ],
      },
      cost: { ...sections().cost, totalUsd: null, availability: "unavailable", daily: [], byBot: [], turns: 1, unpricedTurns: 1, pricedTurns: 0 },
      routines: { runCount: 0, successCount: 0, failureCount: 0, otherTerminalCount: 0, successRate: null, availability: "complete", recent: [] },
      tasks: { inProgressCount: 0, blockedCount: 0, completedCount: 0, openCount: 0, availability: "complete", recent: [] },
      bots: { availability: "complete", bots: [] },
    });
    vi.stubGlobal("fetch", fetchBySection(data));
    render(baseProps());
    await vi.waitFor(() => expect(host.textContent).toContain("Partial"));
    expect(host.textContent).toContain("Some files could not be read; the numbers are partial.");
    expect(host.textContent).toContain("The working folder does not exist.");
    expect(host.textContent).toContain("Unavailable");
    expect(host.textContent).toContain("Success rate: — (no runs)");
    expect(host.textContent).toContain("No routine runs in this period.");
    expect(host.textContent).toContain("No tasks with this status.");
    expect(host.textContent).toContain("No bots in this scope.");
  });

  it("shows the empty storage state for a confirmed zero total", async () => {
    const data = sections({
      storage: {
        totalBytes: 0, measuredAt: "2026-01-15T12:00:00.000Z", availability: "complete", measuring: false,
        categories: [
          { key: "workingDirectory", bytes: 0, availability: "complete" },
          { key: "botWorkspaces", bytes: 0, availability: "complete" },
          { key: "historyAndAttachments", bytes: 0, availability: "complete" },
          { key: "memoryAndLogs", bytes: 0, availability: "complete" },
        ],
      },
    });
    vi.stubGlobal("fetch", fetchBySection(data));
    render(baseProps());
    await vi.waitFor(() => expect(host.textContent).toContain("No files attributed to this scope yet."));
    expect(host.textContent).toContain("0 B");
  });
});
