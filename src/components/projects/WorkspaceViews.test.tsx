// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StoreContext, initialState, type Action, type Bot, type Group } from "@/state/store";
import { WorkspaceViews } from "./WorkspaceViews";

const bot = (id: string, name: string, extra: Partial<Bot> = {}): Bot => ({
  id, threadId: `${id}-thread`, name, title: "Designer", description: "", color: "green", unread: false, notifications: true,
  modelSelection: { instanceId: "claude", model: "sonnet" }, messages: [],
  tasks: [{ threadId: `${id}-thread`, title: "Latest work", createdAt: 10, updatedAt: 10 }], ...extra,
});
const group = (id: string, name: string, projectId: string): Group => ({
  id, threadId: `${id}-thread`, name, projectId, memberIds: ["site-mira"], defaultResponder: { kind: "mentions" }, bulletin: "",
  description: "Shared room", unread: false, createdAt: 1, messages: [],
});

let host: HTMLDivElement;
let root: Root;
let dispatches: Action[] = [];
const original = { bots: initialState.bots, groups: initialState.groups, projects: initialState.projects, activeView: initialState.activeView, selectedId: initialState.selectedId };
const response = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }));
const overviewSections = {
  cost: {
    totalUsd: 2.5, executionDurationMs: 3_600_000, timedTurns: 2, untimedTurns: 0, turns: 2, pricedTurns: 2, unpricedTurns: 0,
    estimatedUsd: null, availability: "complete",
    range: { fromDate: "2026-01-09", toDate: "2026-01-15", startInclusive: "2026-01-09T00:00:00.000Z", endExclusive: "2026-01-16T00:00:00.000Z" },
    daily: [
      { date: "2026-01-14", totalUsd: 1, availability: "complete", bots: [{ botId: "site-mira", botName: "Mira", costUsd: 1, availability: "complete" }] },
      { date: "2026-01-15", totalUsd: 1.5, availability: "complete", bots: [{ botId: "site-mira", botName: "Mira", costUsd: 1.5, availability: "complete" }] },
    ],
    byBot: [{ botId: "site-mira", botName: "Mira", costUsd: 2.5, availability: "complete", turns: 2, pricedTurns: 2, unpricedTurns: 0, estimatedUsd: null, executionDurationMs: 3_600_000 }],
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
    inProgressCount: 1, blockedCount: 1, completedCount: 1, openCount: 3, availability: "complete",
    recent: [
      { threadId: "blocked-thread", title: "Blocked work", botId: "site-mira", botName: "Mira", status: "blocked", createdAt: 1, updatedAt: 3 },
      { threadId: "done-thread", title: "Done work", botId: "site-mira", botName: "Mira", status: "completed", createdAt: 1, updatedAt: 2, completedAt: 2 },
    ],
  },
  routines: {
    runCount: 2, successCount: 1, failureCount: 1, otherTerminalCount: 0, successRate: 50, availability: "complete",
    recent: [{ id: "run-1", routineId: "r1", routineName: "Brief", botId: "site-mira", botName: "Mira", status: "failed", scheduledFor: 1, finishedAt: 2, error: "boom" }],
  },
  bots: {
    availability: "complete",
    bots: [{ id: "site-mira", name: "Mira", title: "Designer", chief: true, activity: "idle", status: "idle", openTasks: 2, costUsd: 2.5, costAvailability: "complete" }],
  },
} as const;

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  const originalBot = bot("original-mira", "Mira", { folders: [{ id: "f1", name: "Brand" }] });
  const siteBot = bot("site-mira", "Mira", { projectId: "site", sourceBotId: "original-mira", folders: [{ id: "f2", name: "Landing" }] });
  Object.assign(initialState, {
    bots: [originalBot, siteBot],
    groups: [group("room-site", "Studio", "site"), group("room-free", "Lounge", undefined as unknown as string)],
    projects: [
      { id: "general", name: "General", builtin: true, createdAt: 1 },
      { id: "site", name: "Site", emoji: "🖥️", cwd: "/tmp/site", chiefInstanceId: "site-mira", createdAt: 2 },
    ],
    activeView: "projects",
    selectedId: "original-mira",
  });
  dispatches = [];
  vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url === "/api/projects") return response({
      projects: [
        { id: "general", name: "General", builtin: true, createdAt: 1 },
        { id: "site", name: "Site", emoji: "🖥️", cwd: "/tmp/site", chiefInstanceId: "site-mira", createdAt: 2, cwdStatus: { ok: true, cwd: "/tmp/site" }, agentsText: "Project rules", agentsExists: true },
      ],
      overlapWarnings: [],
    });
    if (url.includes("/overview")) {
      const parsed = new URL(url, "http://localhost");
      const section = parsed.searchParams.get("section") as keyof typeof overviewSections | null;
      const projectId = url.includes("/projects/general/") ? "general" : "site";
      const base = { scope: projectId === "general" ? { kind: "general" } : { kind: "project", projectId }, period: parsed.searchParams.get("period") ?? "last7Days", timeZoneOffsetMinutes: 0, generatedAt: "2026-01-15T12:00:00.000Z" };
      return response(section ? { ...base, [section]: overviewSections[section] } : { ...base, ...overviewSections });
    }
    if (url === "/api/workflows") return response({ workflows: [] });
    if (url === "/api/routines") return response({ routines: [] });
    if (url.includes("/memory")) return response({ entries: [{ id: "m1", kind: "term", name: "Checklist", detail: "Release rules", status: "accepted" }] });
    return response({});
  }));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  Object.assign(initialState, original);
  vi.unstubAllGlobals();
});

const draw = () => flushSync(() => root.render(createElement(StoreContext.Provider, {
  value: {
    state: initialState,
    dispatch: ((action: Action) => { dispatches.push(action); }) as never,
    flushBotPatches: async () => null,
    refreshInstances: async () => {},
    refreshModels: async () => {},
  },
}, createElement(WorkspaceViews))));

describe("projects workspace views", () => {
  it("renders General and projects as a nested tree with Home, Bots and Group chats, without an Instance label", () => {
    draw();
    const text = host.textContent ?? "";
    expect(text).toContain("General");
    expect(text).toContain("Site");
    expect(text).toContain("Home");
    expect(text).toContain("Bots");
    expect(text).toContain("Group chats");
    expect(text).toContain("Studio");
    expect(text).toContain("Mira");
    expect(text).not.toMatch(/Instância/i);
    expect(host.querySelectorAll("[data-projects-sidebar]").length).toBe(1);
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Projects");
  });

  it("opens project bots with their latest conversation and project rooms", () => {
    draw();
    const siteButton = [...host.querySelectorAll("button")].find((button) => button.textContent?.trim().startsWith("🖥️") && button.textContent?.includes("Site"));
    expect(siteButton).toBeTruthy();
    flushSync(() => siteButton!.click());
    const botsBranch = [...host.querySelectorAll("button")].filter((button) => button.textContent?.trim().startsWith("Bots") && button.getAttribute("role") !== "tab" && button.textContent?.trim() !== "Bots originais").at(-1);
    expect(botsBranch).toBeTruthy();
    flushSync(() => botsBranch!.click());
    expect(dispatches).toContainEqual({ type: "selectProjectItem", id: "site-mira" });
    expect(dispatches).toContainEqual({ type: "switchTask", botId: "site-mira", threadId: "site-mira-thread", preserveView: true });

    const roomButton = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Studio"));
    expect(roomButton).toBeTruthy();
    flushSync(() => roomButton!.click());
    expect(dispatches).toContainEqual({ type: "selectProjectItem", id: "room-site" });
  });

  it("opens on Overview and preserves directory, AGENTS.md, chief and memory in the context tab", async () => {
    draw();
    const siteButton = [...host.querySelectorAll("button")].find((button) => button.textContent?.trim().startsWith("🖥️") && button.textContent?.includes("Site"));
    flushSync(() => siteButton!.click());
    expect(host.querySelector('[role="tab"][aria-selected="true"][id^="project-home-tab-"]')?.textContent).toBe("Overview");
    await vi.waitFor(() => expect(host.textContent).toContain("$2.50"));
    expect(host.textContent).not.toContain("/tmp/site");
    const contextTab = host.querySelector<HTMLButtonElement>("#project-home-tab-context");
    expect(contextTab?.textContent).toBe("Project context");
    flushSync(() => contextTab!.click());
    await vi.waitFor(() => expect(host.textContent).toContain("/tmp/site"));
    await vi.waitFor(() => expect(host.textContent).toContain("Checklist"));
    expect(host.textContent).toContain("Site");
    expect(host.textContent).toContain("AGENTS.md");
    expect(host.textContent).not.toMatch(/Instância/i);
  });

  it("shows the operational dashboard with KPIs, charts, tasks, routines and bots", async () => {
    draw();
    const siteButton = [...host.querySelectorAll("button")].find((button) => button.textContent?.trim().startsWith("🖥️") && button.textContent?.includes("Site"));
    flushSync(() => siteButton!.click());
    await vi.waitFor(() => expect(host.textContent).toContain("$2.50"));
    expect(host.textContent).toContain("Spend on bots");
    expect(host.textContent).toContain("2 GB");
    expect(host.textContent).toContain("Bot spend");
    expect(host.textContent).toContain("Blocked work");
    expect(host.textContent).toContain("Routine runs");
    expect(host.textContent).toContain("Project bots");
    expect(host.textContent).toContain("Chief");
    expect(host.textContent).toContain("2 open");
    expect(host.textContent).toContain("50%");
    const tabLabels = [...host.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent?.trim());
    expect(tabLabels).not.toContain("Activity");
    expect(tabLabels).not.toContain("Atividade");
    expect(tabLabels).toEqual(expect.arrayContaining(["Overview", "Project context"]));
    expect(host.querySelectorAll('button[aria-pressed]').length).toBeGreaterThanOrEqual(4);
  });

  it("shows only original bots in the Bots view and opens an original bot's latest free conversation", () => {
    Object.assign(initialState, { activeView: "chat" as const, selectedId: "site-mira" });
    draw();
    const sidebar = host.querySelector("[data-projects-sidebar]")!;
    expect(sidebar.textContent).toContain("Mira");
    expect(sidebar.textContent).not.toContain("Site");
    const row = [...sidebar.querySelectorAll("button")].find((button) => button.textContent?.includes("Mira"));
    expect(row).toBeTruthy();
    flushSync(() => row!.click());
    expect(dispatches).toContainEqual({ type: "selectProjectItem", id: "original-mira" });
    expect(dispatches).toContainEqual({ type: "switchTask", botId: "original-mira", threadId: "original-mira-thread", preserveView: true });
  });

  it("switches sidebar tabs between Bots, Projects and Conversations", () => {
    draw();
    const conversationsTab = host.querySelector<HTMLButtonElement>('[role="tab"]:not([aria-selected="true"])');
    expect(conversationsTab).toBeTruthy();
    const tabs = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    flushSync(() => tabs.find((tab) => tab.textContent === "Conversations")!.click());
    expect(dispatches).toContainEqual({ type: "showConversations" });
    flushSync(() => tabs.find((tab) => tab.textContent === "Bots")!.click());
    expect(dispatches).toContainEqual({ type: "showChat" });
  });
});
