// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { HudSnapshot } from "../../shared/bot-hud";

vi.mock("@/components/Avatar", () => ({ BotAvatar: () => null }));

const now = Date.now();
const snapshot: HudSnapshot = {
  v: 1, seq: 1, at: now, locale: "en", skin: "midnight", visible: true, authority: true,
  prefs: { monitor: "primary", startWithApp: false, autoHide: "off", shortcut: "CommandOrControl+Alt+M", botLimit: 6, botIds: null, muted: false },
  platform: { session: "x11", edgePinned: true },
  capture: { available: true },
  bots: [
    { id: "atlas", threadId: "t-atlas", name: "Atlas", title: "Research", color: "blue", modelSelection: { instanceId: "claude", model: "sonnet" }, busy: false, unread: true, unreadNotifications: 1, delivered: false, running: [{ threadId: "t-atlas", title: "Quarterly report", activity: "working", startedAt: now - 30_000, label: "Reading the sources" }] },
    { id: "scout", threadId: "t-scout", name: "Scout", title: "Scouting", color: "green", modelSelection: { instanceId: "claude", model: "haiku" }, unread: false, unreadNotifications: 0, delivered: true, running: [] },
  ],
  notifications: [
    { id: "n1", at: now - 20_000, read: false, kind: "approval", botId: "atlas", botName: "Atlas", threadId: "t-atlas", title: "Approve the outline", body: "The outline is ready." },
    { id: "n2", at: now - 10_000, read: false, kind: "done", botId: "scout", botName: "Scout", threadId: "t-scout", title: "Scout finished", body: "" },
  ],
  threads: {
    "t-atlas": { threadId: "t-atlas", botId: "atlas", title: "Quarterly report", modelSelection: { instanceId: "claude", model: "sonnet" } },
    "t-scout": { threadId: "t-scout", botId: "scout", title: "Scouting", modelSelection: { instanceId: "claude", model: "haiku" } },
  },
  instances: [{ instanceId: "claude", driverKind: "claude", displayName: "Claude", snapshot: { state: "available" }, models: { default: "sonnet", options: [{ id: "sonnet", label: "Sonnet" }, { id: "haiku", label: "Haiku" }] } }],
};

const intent = vi.fn();
const setSurfaces = vi.fn();
let currentSnapshot: HudSnapshot = snapshot;
let root: ReturnType<typeof createRoot> | null = null;

beforeEach(() => {
  (globalThis.window as unknown as { ogbHud: unknown }).ogbHud = {
    state: async () => currentSnapshot,
    onState: () => () => {},
    onVisibility: () => () => {},
    onThread: () => () => {},
    onCaptureRequest: () => () => {},
    onShortcut: () => () => {},
    onNotice: () => () => {},
    intent,
    setSurfaces,
    setInteractive: vi.fn(),
    setOverlay: vi.fn(),
    capture: async () => ({ ok: false, error: { code: "unavailable", message: "" } }),
  };
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  delete (globalThis.window as unknown as { ogbHud?: unknown }).ogbHud;
  intent.mockClear();
  currentSnapshot = snapshot;
});

const flush = () => act(async () => { await Promise.resolve(); await new Promise((resolve) => setTimeout(resolve, 0)); });
const click = async (label: string) => {
  const button = [...document.querySelectorAll("button")].find((candidate) =>
    candidate.getAttribute("aria-label") === label || candidate.textContent?.trim() === label);
  expect(button, `button ${label}`).toBeTruthy();
  await act(async () => { button!.click(); });
};

describe("HudApp", () => {
  it("drives rail, dock, bell and lazy conversation from one projection", async () => {
    const { HudApp } = await import("./HudApp");
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<HudApp />); });
    await flush();
    expect(host.querySelector('nav[aria-label="Bot HUD"]')).toBeTruthy();
    expect(host.querySelector('[data-hud-panel="rail"]')).toBeTruthy();

    await click("Atlas · Needs you · 1 new · Sonnet");
    expect(host.querySelector('[data-hud-panel="bot"]')).toBeTruthy();
    expect(host.textContent).toContain("Quarterly report");
    expect(host.textContent).toContain("The outline is ready.");

    await click("Notifications (2)");
    expect(host.querySelector('[data-hud-panel="notifications"]')).toBeTruthy();
    expect(host.textContent).toContain("Scouting");

    await click("Atlas · Needs you · 1 new · Sonnet");
    await click("Open conversation");
    for (let attempt = 0; attempt < 100 && !host.querySelector("textarea"); attempt += 1) {
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    }
    expect(host.querySelector("textarea")).toBeTruthy();
    expect(host.textContent).toContain("Research");
    expect(host.querySelector('[data-tour="model"]')).toBeTruthy();
  });

  it("widens the window while the capture menu is open, so the menu stays inside it", async () => {
    const { HudApp } = await import("./HudApp");
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<HudApp />); });
    await flush();
    setSurfaces.mockClear();
    await click("Share a screen capture");
    expect(setSurfaces.mock.calls.at(-1)?.[0]).toMatchObject({ dock: true, conversation: false });
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(setSurfaces.mock.calls.at(-1)?.[0]).toMatchObject({ dock: false });
  });

  it("warns once when Wayland cannot pin the edge", async () => {
    currentSnapshot = { ...snapshot, platform: { session: "wayland", edgePinned: false } };
    const { HudApp } = await import("./HudApp");
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<HudApp />); });
    await flush();
    expect(host.textContent).toContain("On Wayland the compositor decides where the HUD sits");
  });

  it("turns a typed message into one reply intent", async () => {
    const { HudApp } = await import("./HudApp");
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<HudApp />); });
    await flush();
    await click("Atlas · Needs you · 1 new · Sonnet");
    await click("Open conversation");
    for (let attempt = 0; attempt < 100 && !host.querySelector("textarea"); attempt += 1) {
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    }
    const field = host.querySelector("textarea");
    expect(field).toBeTruthy();
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(field!, "Keep it short.");
      field!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click("Send message");
    const reply = intent.mock.calls.map(([value]) => value).filter((value) => value?.type === "reply").at(-1);
    expect(reply).toMatchObject({ type: "reply", botId: "atlas", threadId: "t-atlas", text: "Keep it short." });
  });
});
