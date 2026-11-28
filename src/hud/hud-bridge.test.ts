// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";

import { captureFailureMessage, hudBridge, hudSnapshotOrNull, hudTailOrNull, isCaptureResult, sendHudIntent } from "./hud-bridge";
import type { HudSnapshot } from "../../shared/bot-hud";

const snapshot = {
  v: 1,
  seq: 1,
  at: 1,
  locale: "en",
  skin: "midnight",
  visible: true,
  authority: true,
  prefs: { monitor: "primary", startWithApp: false, autoHide: "off", shortcut: "CommandOrControl+Alt+M", botLimit: 6, botIds: null, muted: false },
  platform: { os: "linux", session: "x11", edgePinned: true },
  capture: { available: true, wayland: false },
  bots: [],
  notifications: [],
  threads: {},
  instances: [],
} satisfies HudSnapshot;

afterEach(() => {
  delete (window as unknown as { ogbHud?: unknown }).ogbHud;
});

describe("HUD bridge helpers", () => {
  it("accepts only the current snapshot and tail shapes", () => {
    expect(hudSnapshotOrNull(snapshot)?.v).toBe(1);
    expect(hudSnapshotOrNull({ v: 2 })).toBeNull();
    expect(hudSnapshotOrNull(null)).toBeNull();
    expect(hudTailOrNull({ threadId: "t", messages: [] })?.threadId).toBe("t");
    expect(hudTailOrNull({ messages: [] })).toBeNull();
  });

  it("maps capture failures to localized keys", () => {
    expect(captureFailureMessage({ code: "permission" })).toBe("hud.capture.permission");
    expect(captureFailureMessage({ code: "unavailable" })).toBe("hud.capture.unavailable");
    expect(captureFailureMessage(null)).toBe("hud.capture.failed");
  });

  it("recognizes a capture result and forwards intents through the page bridge", () => {
    expect(isCaptureResult({ dataUrl: "data:image/png;base64,AA", width: 1, height: 1 })).toBe(true);
    expect(isCaptureResult({ dataUrl: "https://example.test/x.png", width: 1, height: 1 })).toBe(false);
    const intent = vi.fn();
    (window as unknown as { ogbHud: unknown }).ogbHud = { intent };
    sendHudIntent({ type: "refresh" });
    expect(intent).toHaveBeenCalledWith({ type: "refresh" });
    expect(hudBridge()).toBeTruthy();
  });
});
