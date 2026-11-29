import { describe, expect, it } from "vitest";

import {
  HUD_BOT_LIMIT,
  hudBotRank,
  hudBotStatus,
  hudBotUnread,
  hudNotificationOrder,
  hudNotificationThreads,
  hudRailBots,
  hudSelectedBots,
  hudSnapshotWithinBudget,
  hudBotLimit,
  isHudIntent,
  sortHudBots,
  type HudBot,
  type HudSnapshot,
} from "./bot-hud";
import type { NotificationLogEntry } from "./notification";

function notification(overrides: Partial<NotificationLogEntry> = {}): NotificationLogEntry {
  return {
    id: "n1",
    at: 1,
    read: false,
    kind: "done",
    botId: "atlas",
    botName: "Atlas",
    threadId: "t1",
    title: "Done",
    body: "Finished the report",
    ...overrides,
  };
}

function bot(overrides: Partial<HudBot> = {}): HudBot {
  return {
    id: "atlas",
    threadId: "t-atlas",
    name: "Atlas",
    title: "Researcher",
    color: "blue",
    modelSelection: { instanceId: "claude", model: "sonnet" },
    unread: false,
    unreadNotifications: 0,
    delivered: false,
    running: [],
    ...overrides,
  };
}

describe("bot HUD contract", () => {
  it("counts only that bot's unread entries", () => {
    const entries = [
      notification({ id: "a", botId: "atlas" }),
      notification({ id: "b", botId: "atlas", read: true }),
      notification({ id: "c", botId: "scout" }),
    ];
    expect(hudBotUnread(entries, "atlas")).toBe(1);
    expect(hudBotUnread(entries, "scout")).toBe(1);
    expect(hudBotUnread(entries, "nobody")).toBe(0);
  });

  it("orders the rail by incident, approval, question, delivery, working, idle", () => {
    const entries = [
      notification({ id: "incident", botId: "incident", kind: "incident" }),
      notification({ id: "approval", botId: "approval", kind: "approval" }),
      notification({ id: "question", botId: "question", kind: "question" }),
      notification({ id: "done", botId: "done", kind: "done" }),
    ];
    const bots = [
      bot({ id: "idle", name: "Idle" }),
      bot({ id: "working", name: "Working", busy: true }),
      bot({ id: "done", name: "Done" }),
      bot({ id: "question", name: "Question" }),
      bot({ id: "approval", name: "Approval" }),
      bot({ id: "incident", name: "Incident" }),
    ];
    expect(sortHudBots(bots, entries).map((candidate) => candidate.id)).toEqual([
      "incident", "approval", "question", "done", "working", "idle",
    ]);
  });

  it("keeps pinned bots above the dependency order", () => {
    const entries = [notification({ id: "incident", botId: "incident", kind: "incident" })];
    const sorted = sortHudBots([
      bot({ id: "incident", name: "Incident" }),
      bot({ id: "pinned", name: "Pinned", pinned: true }),
    ], entries);
    expect(sorted[0]!.id).toBe("pinned");
  });

  it("shows six bots and turns the rest into the +N group", () => {
    const bots = Array.from({ length: HUD_BOT_LIMIT + 2 }, (_, index) => bot({ id: `b${index}`, name: `B${index}` }));
    const { shown, hidden } = hudRailBots(bots);
    expect(shown).toHaveLength(HUD_BOT_LIMIT);
    expect(hidden).toHaveLength(2);
  });

  it("filters the rail to the person's bot selection, or every bot when it is null", () => {
    const bots = [bot({ id: "a" }), bot({ id: "b" }), bot({ id: "c" })];
    expect(hudSelectedBots(bots, { botIds: null }).map((candidate) => candidate.id)).toEqual(["a", "b", "c"]);
    expect(hudSelectedBots(bots, { botIds: ["c", "a"] }).map((candidate) => candidate.id)).toEqual(["a", "c"]);
    expect(hudSelectedBots(bots, { botIds: [] })).toEqual([]);
  });

  it("keeps the bot limit inside 3–12 and falls back to 6", () => {
    expect(hudBotLimit(3)).toBe(3);
    expect(hudBotLimit(12)).toBe(12);
    expect(hudBotLimit(2)).toBe(6);
    expect(hudBotLimit(13)).toBe(6);
    expect(hudBotLimit(6.5)).toBe(6);
    expect(hudBotLimit("9")).toBe(6);
  });

  it("reads notifications oldest first regardless of urgency", () => {
    const ordered = hudNotificationOrder([
      notification({ id: "new", at: 3, kind: "incident" }),
      notification({ id: "old", at: 1, kind: "done" }),
      notification({ id: "middle", at: 2, kind: "question" }),
    ]);
    expect(ordered.map((entry) => entry.id)).toEqual(["old", "middle", "new"]);
  });

  it("lists a bot's conversations once and falls back to the notification title", () => {
    const threads = hudNotificationThreads([
      notification({ id: "a", threadId: "t1" }),
      notification({ id: "b", threadId: "t1" }),
      notification({ id: "c", threadId: "t2", title: "Weekly report" }),
    ], { t1: { threadId: "t1", botId: "atlas", title: "Inbox" } }, "atlas");
    expect(threads.map((thread) => thread.title)).toEqual(["Inbox", "Weekly report"]);
  });

  it("separates needs, working, delivered and idle", () => {
    const entries = [notification({ id: "done", kind: "done" })];
    expect(hudBotStatus(bot(), [notification({ kind: "approval" })])).toBe("needs");
    expect(hudBotStatus(bot({ busy: true }), [])).toBe("working");
    expect(hudBotStatus(bot({ delivered: true }), entries)).toBe("delivered");
    expect(hudBotStatus(bot(), [])).toBe("idle");
    expect(hudBotRank(bot({ busy: true }), [])).toBe(4);
  });

  it("validates every beta intent and rejects unknown shapes", () => {
    expect(isHudIntent({ type: "new-thread", botId: "a" })).toBe(true);
    expect(isHudIntent({ type: "open-thread", botId: "a", threadId: "t" })).toBe(true);
    expect(isHudIntent({ type: "reply", botId: "a", threadId: "t", text: "hi", attachments: [], sendId: "s" })).toBe(true);
    expect(isHudIntent({ type: "capture", mode: "area" })).toBe(true);
    expect(isHudIntent({ type: "set-model", botId: "a", selection: { instanceId: "i", model: "m" }, updateBotDefault: false })).toBe(true);
    expect(isHudIntent({ type: "capture", mode: "window" })).toBe(false);
    expect(isHudIntent({ type: "open-thread", botId: "a" })).toBe(false);
    expect(isHudIntent({ type: "new-thread" })).toBe(false);
    expect(isHudIntent(null)).toBe(false);
  });

  it("drops notifications before anything else when a snapshot exceeds its budget", () => {
    const long = "x".repeat(20_000);
    const snapshot: HudSnapshot = {
      v: 1,
      seq: 1,
      at: 1,
      locale: "en",
      skin: "default",
      visible: true,
      authority: true,
      prefs: { monitor: "primary", startWithApp: false, autoHide: "off", shortcut: "CommandOrControl+Alt+M", botLimit: 6, botIds: null, muted: false },
      bots: [bot()],
      notifications: Array.from({ length: 60 }, (_, index) => notification({ id: `n${index}`, at: index, body: long })),
      threads: {},
      instances: [],
    };
    const trimmed = hudSnapshotWithinBudget(snapshot);
    expect(JSON.stringify(trimmed).length).toBeLessThan(JSON.stringify(snapshot).length);
    expect(trimmed.notifications.every((entry) => entry.body.length <= 200)).toBe(true);
  });
});
