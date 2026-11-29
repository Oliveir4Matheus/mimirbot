// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import type { HudSnapshot } from "../../shared/bot-hud";
import type { NotificationLogEntry } from "../../shared/notification";
import { HudNotificationList } from "./HudNotificationList";
import { HudHoverPreview } from "./HudHoverPreview";

function entry(overrides: Partial<NotificationLogEntry> = {}): NotificationLogEntry {
  return {
    id: "n1", at: 1, read: false, kind: "done", botId: "atlas", botName: "Atlas", threadId: "t1", title: "Done", body: "",
    ...overrides,
  };
}

function snapshot(overrides: Partial<HudSnapshot> = {}): HudSnapshot {
  return {
    v: 1, seq: 1, at: Date.now(), locale: "en", skin: "default", visible: true, authority: true,
    prefs: { monitor: "primary", startWithApp: false, autoHide: "off", shortcut: "CommandOrControl+Alt+M", botLimit: 6, botIds: null, muted: false },
    platform: { session: "x11", edgePinned: true },
    capture: { available: true },
    bots: [{
      id: "atlas", threadId: "t-atlas", name: "Atlas", title: "Research", color: "blue",
      modelSelection: { instanceId: "claude", model: "sonnet" }, unread: false, unreadNotifications: 2, delivered: true, running: [],
    }],
    notifications: [
      entry({ id: "new", at: 3, kind: "question", title: "New question" }),
      entry({ id: "old", at: 1, kind: "done", title: "Old delivery" }),
    ],
    threads: { t1: { threadId: "t1", botId: "atlas", title: "Research thread" } },
    instances: [],
    ...overrides,
  };
}

describe("HUD surfaces", () => {
  it("renders loaded notifications oldest first", () => {
    const html = renderToStaticMarkup(
      <HudNotificationList entries={[...snapshot().notifications].sort((a, b) => a.at - b.at)} snapshot={snapshot()} onOpen={() => {}} showBot empty="Nothing" />,
    );
    expect(html.indexOf("Old delivery")).toBeLessThan(html.indexOf("New question"));
    expect(html).toContain("Research thread");
  });

  it("shows at most ten notification rows and keeps the rest scrollable", () => {
    const many = Array.from({ length: 12 }, (_, index) => entry({ id: `n${index}`, at: index + 1, title: `Item ${index}` }));
    const html = renderToStaticMarkup(
      <HudNotificationList entries={many} snapshot={snapshot({ notifications: many })} onOpen={() => {}} showBot empty="Nothing" />,
    );
    expect(html).toContain('data-hud-notification-limit="10"');
    expect(html).toContain("max-height:600px");
    expect(html).toContain("Item 11");
  });

  it("shows only the hovered bot's notifications and its status on the right", () => {
    const html = renderToStaticMarkup(
      <HudHoverPreview bot={snapshot().bots[0]!} snapshot={snapshot({
        notifications: [entry({ id: "a", botId: "atlas", title: "Atlas item" }), entry({ id: "b", botId: "scout", title: "Scout item" })],
      })} onOpenBot={() => {}} onOpenDetail={() => {}} />,
    );
    expect(html).toContain("Atlas item");
    expect(html).not.toContain("Scout item");
    expect(html).toContain("Delivered");
  });
});
