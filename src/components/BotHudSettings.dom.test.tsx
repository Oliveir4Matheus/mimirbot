// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { HudPrefs } from "../../shared/bot-hud";

const state = vi.hoisted(() => ({
  bots: [
    { id: "atlas", name: "Atlas", title: "Research", color: "blue", mascotBody: "maus", unread: false, modelSelection: { instanceId: "claude", model: "sonnet" } },
    { id: "scout", name: "Scout", title: "Scouting", color: "green", mascotBody: "maus", unread: false, modelSelection: { instanceId: "claude", model: "sonnet" } },
  ],
}));

vi.mock("@/state/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/state/store")>(),
  useStore: () => ({ state: { bots: state.bots }, dispatch: vi.fn() }),
}));
vi.mock("@/components/Avatar", () => ({ BotAvatar: () => null }));
vi.mock("@/components/DesktopCapabilities", () => ({
  useDesktopCapabilities: () => ({ capabilities: { botHud: { available: true } }, ready: true }),
}));

const prefs: HudPrefs = {
  monitor: "primary",
  startWithApp: false,
  autoHide: "off",
  shortcut: "CommandOrControl+Alt+M",
  botLimit: 6,
  botIds: ["atlas"],
  muted: false,
};
const setPrefs = vi.fn(async (patch: Partial<HudPrefs>) => ({
  prefs: { ...prefs, ...patch },
  shortcut: { ok: true, accelerator: "CommandOrControl+Alt+M", fallbackUsed: false, reason: null },
}));
const resetPrefs = vi.fn(async () => ({
  prefs,
  shortcut: { ok: true, accelerator: "CommandOrControl+Alt+M", fallbackUsed: false, reason: null },
}));

let root: ReturnType<typeof createRoot> | null = null;

beforeEach(() => {
  (globalThis.window as unknown as { ogb?: unknown }).ogb = {
    hud: {
      prefs: async () => ({
        prefs,
        displays: [{ id: 1, label: "", index: 1, primary: true, width: 1920, height: 1080, scaleFactor: 1 }],
        shortcut: { ok: true, accelerator: "CommandOrControl+Alt+M", fallbackUsed: false, reason: null },
      }),
      displays: async () => [],
      setPrefs,
      resetPrefs,
      onPrefs: () => () => {},
      minimizeAndShow: async () => true,
      toggle: async () => true,
      visible: () => true,
      publish: () => {},
      onIntent: () => () => {},
      onVisibility: () => () => {},
      sendThread: () => {},
      notice: () => {},
    },
  };
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  delete (globalThis.window as unknown as { ogb?: unknown }).ogb;
});


describe("Settings → HUD", () => {
  it("stacks General, Bots in the HUD, Appearance and Notifications, with the bot switches and counter", async () => {
    const { BotHudSettings } = await import("./BotHudSettings");
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(<BotHudSettings />);
    });
    await act(async () => { await Promise.resolve(); });
    const text = host.textContent ?? "";
    for (const heading of ["General", "Bots in the HUD", "Appearance", "Notifications"]) expect(text).toContain(heading);
    expect(text).toContain("1 of 6 bots on the rail.");
    expect(text.indexOf("General")).toBeLessThan(text.indexOf("Bots in the HUD"));
    expect(text.indexOf("Bots in the HUD")).toBeLessThan(text.indexOf("Appearance"));
    expect(text.indexOf("Appearance")).toBeLessThan(text.indexOf("Notifications"));
    const switches = [...host.querySelectorAll('[role="switch"]')];
    expect(switches.some((element) => element.getAttribute("aria-label") === "Show Atlas in the HUD" && element.getAttribute("aria-checked") === "true")).toBe(true);
    expect(switches.some((element) => element.getAttribute("aria-label") === "Show Scout in the HUD" && element.getAttribute("aria-checked") === "false")).toBe(true);
    expect(host.textContent).toContain("Display 1");
  });
});
