import { afterEach, describe, expect, it, vi } from "vitest";

const showNotification = vi.fn();
vi.mock("./notify", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./notify")>();
  return { ...actual, showNotification: (...args: unknown[]) => showNotification(...args) };
});

import { notificationSurface, presentNotification } from "./notification-presenter";
import type { NotificationLogEntry } from "../../shared/notification";

function entry(overrides: Partial<NotificationLogEntry> = {}): NotificationLogEntry {
  return { id: "n1", at: 1, read: false, kind: "done", botId: "a", botName: "Atlas", threadId: "t", title: "Done", body: "", ...overrides };
}

describe("notification presenter", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("a visible HUD is the only surface", () => {
    expect(notificationSurface(true)).toBe("hud");
    expect(notificationSurface(false)).toBe("os");
  });

  it("does not show an OS banner while the HUD is visible", () => {
    showNotification.mockClear();
    vi.stubGlobal("window", { ogb: { hud: { visible: () => true } } });
    expect(presentNotification(entry(), () => {}, null, null)).toBe("hud");
    expect(showNotification).not.toHaveBeenCalled();
  });

  it("falls back to the OS banner when the HUD is hidden", () => {
    showNotification.mockClear();
    vi.stubGlobal("window", { ogb: { hud: { visible: () => false } } });
    expect(presentNotification(entry(), () => {}, null, null)).toBe("os");
    expect(showNotification).toHaveBeenCalledTimes(1);
  });
});
