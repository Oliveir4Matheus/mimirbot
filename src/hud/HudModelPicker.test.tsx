// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { HudSnapshot } from "../../shared/bot-hud";
import { HudModelPicker } from "./HudModelPicker";

const snapshot: HudSnapshot = {
  v: 1, seq: 1, at: Date.now(), locale: "en", skin: "midnight", visible: true, authority: true,
  prefs: { monitor: "primary", startWithApp: false, autoHide: "off", shortcut: "CommandOrControl+Alt+M", botLimit: 6, botIds: null, muted: false },
  platform: { os: "linux", session: "x11", edgePinned: true },
  capture: { available: true, wayland: false },
  bots: [{ id: "atlas", threadId: "t-atlas", name: "Atlas", title: "Research", color: "blue", modelSelection: { instanceId: "claude", model: "sonnet" }, busy: true, unread: false, unreadNotifications: 0, delivered: false, running: [] }],
  notifications: [],
  threads: { "t-atlas": { threadId: "t-atlas", botId: "atlas", title: "Research", modelSelection: { instanceId: "claude", model: "sonnet" }, busy: true } },
  instances: [{ instanceId: "claude", driverKind: "claude", displayName: "Claude", snapshot: { state: "available" }, models: { default: "sonnet", options: [{ id: "sonnet", label: "Sonnet" }, { id: "haiku", label: "Haiku" }] } }],
};

let root: ReturnType<typeof createRoot> | null = null;
afterEach(async () => { await act(async () => root?.unmount()); root = null; });

describe("HudModelPicker", () => {
  it("uses the app's model trigger and disables it for a running turn", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    const onIntent = vi.fn();
    await act(async () => {
      root!.render(<HudModelPicker bot={snapshot.bots[0]!} threadId="t-atlas" snapshot={snapshot} onIntent={onIntent} onOpenApp={() => {}} />);
    });
    expect(host.textContent).toContain("Sonnet");
    const trigger = host.querySelector<HTMLButtonElement>('[data-tour="model"]');
    expect(trigger).toBeTruthy();
    expect(trigger!.disabled).toBe(true);
    expect(onIntent).not.toHaveBeenCalled();
  });
});
