// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { HudIntent, HudSnapshot } from "../../shared/bot-hud";
import type { Action, AppState, Bot } from "@/state/store";
import { useHudPublisher } from "./use-hud-publisher";

vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => true }));
vi.mock("@/lib/thread-preferences", () => ({ useShowThreads: () => true }));
vi.mock("@/lib/skins", () => ({ readSkin: () => "midnight" }));
vi.mock("@/components/NotificationsPanel", () => ({ postNotificationRead: vi.fn(async () => {}) }));

const postNotificationRead = (await import("@/components/NotificationsPanel")).postNotificationRead as unknown as ReturnType<typeof vi.fn>;

const now = Date.now();
function bot(overrides: Partial<Bot> = {}): Bot {
  return {
    id: "atlas", threadId: "t-atlas", name: "Atlas", title: "Research", description: "", notifications: true, color: "blue",
    unread: true, modelSelection: { instanceId: "claude", model: "sonnet" },
    tasks: [
      { threadId: "t-atlas", title: "Quarterly report", createdAt: now, busy: true, activity: "working" },
      { threadId: "t-idle", title: "Sources", createdAt: now },
    ],
    messages: [],
    ...overrides,
  } as Bot;
}

function state(overrides: Partial<AppState> = {}): AppState {
  return {
    bots: [bot()],
    groups: [],
    instances: [{ instanceId: "claude", driverKind: "claude", displayName: "Claude", snapshot: { state: "available" }, models: { default: "sonnet", options: [{ id: "sonnet", label: "Sonnet" }] } }],
    notifications: [{ id: "n1", at: now, read: false, kind: "approval", botId: "atlas", botName: "Atlas", threadId: "t-atlas", title: "Approve", body: "" }],
    modelVariantSessions: {},
    error: null,
    ...overrides,
  } as AppState;
}

const prefs = { monitor: "primary", startWithApp: false, autoHide: "off", shortcut: "CommandOrControl+Alt+M", botLimit: 6, botIds: null, muted: false } as const;
let onIntent: ((intent: HudIntent) => void) | null = null;
const publish = vi.fn();
const notice = vi.fn();
const sendThread = vi.fn();
let root: ReturnType<typeof createRoot> | null = null;

beforeEach(() => {
  postNotificationRead.mockClear();
  publish.mockClear();
  notice.mockClear();
  sendThread.mockClear();
  const hud = {
    publish,
    toggle: async () => true,
    minimizeAndShow: async () => true,
    prefs: async () => ({ prefs, displays: [], shortcut: { ok: true, accelerator: "CommandOrControl+Alt+M", fallbackUsed: false, reason: null } }),
    setPrefs: async () => ({ prefs, shortcut: null }),
    resetPrefs: async () => ({ prefs, shortcut: null }),
    displays: async () => [],
    visible: () => true,
    onIntent: (callback: (intent: HudIntent) => void) => { onIntent = callback; return () => {}; },
    onVisibility: () => () => {},
    onPrefs: () => () => {},
    onRequestState: () => () => {},
    sendThread,
    notice,
  };
  (globalThis.window as unknown as { ogb: unknown }).ogb = {
    hud,
    getCapabilities: async () => ({ host: { platform: "linux", session: "x11" }, screenPreview: { available: true } }),
  };
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  onIntent = null;
  delete (globalThis.window as unknown as { ogb?: unknown }).ogb;
});

function Harness({ appState, dispatch }: { appState: AppState; dispatch: (action: Action) => void }) {
  useHudPublisher({ state: appState, dispatch });
  return null;
}

async function render(stateValue: AppState, dispatch: (action: Action) => void) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(<Harness appState={stateValue} dispatch={dispatch} />); });
  await act(async () => { await Promise.resolve(); await new Promise((resolve) => setTimeout(resolve, 0)); });
}

describe("useHudPublisher", () => {
  it("asks the host for prefs once even though the bridge answers with a fresh object", async () => {
    const hud = (globalThis.window as unknown as { ogb: { hud: { prefs: () => Promise<unknown> } } }).ogb.hud;
    let calls = 0;
    hud.prefs = async () => {
      calls += 1;
      return { prefs: { ...prefs }, displays: [], shortcut: null };
    };
    await render(state(), vi.fn());
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 250)); });
    expect(calls).toBeLessThanOrEqual(2);
    expect(publish.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it("republishes once when the skin changes, without polling", async () => {
    await render(state(), vi.fn());
    publish.mockClear();
    act(() => { document.documentElement.dataset.skin = "halloween"; });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it("publishes the selected projection with the host prefs and capabilities", async () => {
    await render(state(), vi.fn());
    const snapshots = publish.mock.calls.map(([value]) => value as HudSnapshot);
    expect(snapshots.length).toBeGreaterThan(0);
    const last = snapshots.at(-1)!;
    expect(last.prefs.botLimit).toBe(6);
    expect(last.platform.session).toBe("x11");
    expect(last.capture.available).toBe(true);
  });

  it("applies read and exact thread navigation through the existing store", async () => {
    const dispatch = vi.fn();
    await render(state(), dispatch);
    act(() => onIntent!({ type: "open-thread", botId: "atlas", threadId: "t-atlas" }));
    expect(dispatch).toHaveBeenCalledWith({ type: "notificationRead", id: "n1" });
    expect(dispatch).toHaveBeenCalledWith({ type: "select", id: "atlas" });
    expect(dispatch).toHaveBeenCalledWith({ type: "switchTask", botId: "atlas", threadId: "t-atlas" });
    expect(postNotificationRead).toHaveBeenCalledWith("/api/notifications/n1/read", dispatch);
  });

  it("blocks a model change for a running thread and reports the 409 reason", async () => {
    const dispatch = vi.fn();
    await render(state(), dispatch);
    act(() => onIntent!({ type: "set-model", botId: "atlas", threadId: "t-atlas", selection: { instanceId: "claude", model: "haiku" }, updateBotDefault: false }));
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: "setModel" }));
    expect(notice).toHaveBeenCalledWith({ kind: "error", message: expect.stringContaining("running turn") });
  });

  it("surfaces a store conflict (409) as a short HUD notice", async () => {
    await render(state({ error: "That turn is already running" }), vi.fn());
    expect(notice).toHaveBeenCalledWith({ kind: "error", message: "That turn is already running" });
  });

  it("sends the app's working line and the card's full tool fields with the watched tail", async () => {
    const messages = [
      { id: "m1", role: "user", kind: "text", at: now - 1_000, text: "Run it." },
      { id: "m2", role: "bot", kind: "activity", at: now - 500, tool: { name: "execute", ok: true, summary: "pnpm test", input: '{"command":"pnpm test"}', output: "42 passed" } },
    ];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ messages, hasMore: false }), { status: 200, headers: { "content-type": "application/json" } })));
    await render(state(), vi.fn());
    act(() => onIntent!({ type: "watch-thread", botId: "atlas", threadId: "t-atlas" }));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 320)); });
    const sent = sendThread.mock.calls.at(-1)?.[0];
    expect(sent?.messages.find((message: { id: string }) => message.id === "m2")?.tool).toMatchObject({
      name: "execute", ok: true, summary: "pnpm test", input: '{"command":"pnpm test"}', output: "42 passed",
    });
    expect(sent?.presence).toMatchObject({ visible: true });
    expect(sent?.presence?.phrases?.length).toBeGreaterThan(0);
  });

  it("keeps the app's chip messages out of the compact transcript", async () => {
    const messages = [
      { id: "m1", role: "user", kind: "text", at: now - 1_000, text: "Run it." },
      { id: "m2", role: "bot", kind: "digest", at: now - 500, text: "[digest] · no tool activity observed in this turn" },
      { id: "m3", role: "bot", kind: "text", at: now - 100, text: "Done." },
    ];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ messages, hasMore: false }), { status: 200, headers: { "content-type": "application/json" } })));
    await render(state(), vi.fn());
    act(() => onIntent!({ type: "watch-thread", botId: "atlas", threadId: "t-atlas" }));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 320)); });
    const sent = sendThread.mock.calls.at(-1)?.[0];
    expect(sent?.messages.map((message: { id: string }) => message.id)).toEqual(["m1", "m3"]);
  });

  it("dispatches a model change for an idle thread and a reply for the composer", async () => {
    const dispatch = vi.fn();
    const idle = state({ bots: [bot({ busy: false, tasks: [{ threadId: "t-idle", title: "Sources", createdAt: now }] })] });
    await render(idle, dispatch);
    act(() => onIntent!({ type: "set-model", botId: "atlas", threadId: "t-idle", selection: { instanceId: "claude", model: "haiku" }, updateBotDefault: false }));
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "setModel", threadId: "t-idle", selection: { instanceId: "claude", model: "haiku" } }));
    dispatch.mockClear();
    act(() => onIntent!({ type: "reply", botId: "atlas", threadId: "t-atlas", text: "Keep it short.", attachments: [], sendId: "s1" }));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "send", botId: "atlas", threadId: "t-atlas", text: "Keep it short.", sendId: "s1" }));
  });
});
