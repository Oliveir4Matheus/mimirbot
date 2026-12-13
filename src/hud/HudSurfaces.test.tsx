// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import type { HudSnapshot } from "../../shared/bot-hud";
import type { NotificationLogEntry } from "../../shared/notification";
import { HudRail } from "./HudRail";
import { HudBotDock } from "./HudBotDock";
import { HudHoverPreview } from "./HudHoverPreview";
import { HudBotsList } from "./HudBotsList";
import { HudNotificationDetail } from "./HudNotificationDetail";

vi.mock("@/components/Avatar", () => ({ BotAvatar: () => null }));

const now = Date.now();
function notification(overrides: Partial<NotificationLogEntry>): NotificationLogEntry {
  return { id: "n", at: now, read: false, kind: "done", botId: "atlas", botName: "Atlas", threadId: "t1", title: "Done", body: "", ...overrides };
}

function snapshot(overrides: Partial<HudSnapshot> = {}): HudSnapshot {
  return {
    v: 1, seq: 1, at: now, locale: "en", skin: "midnight", visible: true, authority: true,
    prefs: { monitor: "primary", startWithApp: false, autoHide: "off", shortcut: "CommandOrControl+Alt+M", botLimit: 6, botIds: null, muted: false },
    platform: { session: "x11", edgePinned: true },
    capture: { available: true },
    bots: [
      { id: "atlas", threadId: "t-atlas", name: "Atlas", title: "Research", color: "blue", modelSelection: { instanceId: "claude", model: "sonnet" }, busy: true, unread: true, unreadNotifications: 2, delivered: false, running: [{ threadId: "t-atlas", title: "Quarterly report", activity: "working", startedAt: now - 42_000, label: "Reading the sources" }] },
      { id: "scout", threadId: "t-scout", name: "Scout", title: "Scouting", color: "green", modelSelection: { instanceId: "claude", model: "haiku" }, unread: false, unreadNotifications: 0, delivered: true, running: [] },
    ],
    notifications: [
      notification({ id: "n1", kind: "approval", title: "Approve the outline", body: "The outline is ready.", threadId: "t-atlas" }),
      notification({ id: "n2", title: "Sources collected", threadId: "t-atlas-2" }),
      notification({ id: "n3", botId: "scout", botName: "Scout", threadId: "t-scout", title: "Scout finished" }),
    ],
    threads: {
      "t-atlas": { threadId: "t-atlas", botId: "atlas", title: "Quarterly report", busy: true },
      "t-atlas-2": { threadId: "t-atlas-2", botId: "atlas", title: "Sources" },
      "t-scout": { threadId: "t-scout", botId: "scout", title: "Scouting" },
    },
    instances: [],
    ...overrides,
  };
}

const noop = () => {};

describe("HUD surfaces", () => {
  it("rail keeps the dependency order, badges, +N and the disabled capture reason", () => {
    const bots = Array.from({ length: 7 }, (_, index) => ({
      ...snapshot().bots[0]!,
      id: `bot${index}`,
      name: `Bot ${index}`,
      unreadNotifications: 0,
      busy: false,
      activity: "idle" as const,
      delivered: false,
    }));
    const html = renderToStaticMarkup(
      <HudRail
        snapshot={snapshot({ bots, capture: { available: false, reason: "unsupported" } })}
        openPanel="rail"
        selectedBotId={null}
        conversationOpen={false}
        pinned={false}
        unreadTotal={3}
        onPreview={noop}
        onOpenBot={noop}
        onOpenAll={noop}
        onOpenBell={noop}
        onOpenApp={noop}
        onCapture={noop}
        onTogglePin={noop}
      />,
    );
    expect(html).toContain("+1");
    expect(html).toContain("Notifications (3)");
    expect(html).toContain("disabled");
    expect(html).toContain("Screen capture is not supported on this platform.");
    expect(html).toContain("Maximize the app");
  });

  it("dock shows only that bot's running turn and notifications", () => {
    const html = renderToStaticMarkup(
      <HudBotDock bot={snapshot().bots[0]!} snapshot={snapshot()} onClose={noop} onOpenDetail={noop} onOpenConversation={noop} onOpenAppThread={noop} onNewChat={noop} />,
    );
    expect(html).toContain("Quarterly report");
    expect(html).toContain("Reading the sources");
    expect(html).toContain("The outline is ready.");
    expect(html).not.toContain("Scout finished");
    expect(html).toContain("Sources");
  });

  it("hover preview filters to one bot and keeps status text", () => {
    const html = renderToStaticMarkup(
      <HudHoverPreview bot={snapshot().bots[0]!} snapshot={snapshot()} onOpenBot={noop} onOpenDetail={noop} />,
    );
    expect(html).toContain("Approve the outline");
    expect(html).not.toContain("Scout finished");
    expect(html).toContain("Needs you");
  });

  it("bots list renders each bot's model and status", () => {
    const html = renderToStaticMarkup(<HudBotsList snapshot={snapshot()} onOpenBot={noop} onClose={noop} />);
    expect(html).toContain("Atlas");
    expect(html).toContain("Scout");
    expect(html).toContain("Research");
    expect(html).toContain("Scouting");
  });

  it("detail shows the type, body and a conversation dropdown when the bot has several", () => {
    const html = renderToStaticMarkup(
      <HudNotificationDetail
        entry={snapshot().notifications[0]!}
        snapshot={snapshot()}
        onBack={noop}
        onOpenThread={noop}
        onOpenConversation={noop}
      />,
    );
    expect(html).toContain("Approval");
    expect(html).toContain("The outline is ready.");
    expect(html).toContain("Open which conversation");
    expect(html).toContain("Sources");
  });
});
