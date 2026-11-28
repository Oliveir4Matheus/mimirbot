import { describe, expect, it } from "vitest";

import { buildHudSnapshot } from "./snapshot";
import type { AppState, Bot, Group, InstanceInfo } from "@/state/store";

function bot(overrides: Partial<Bot> = {}): Bot {
  return {
    id: "atlas",
    threadId: "t-atlas",
    name: "Atlas",
    title: "Main",
    description: "",
    notifications: true,
    color: "blue",
    unread: false,
    modelSelection: { instanceId: "claude", model: "sonnet" },
    ...overrides,
  } as Bot;
}

function state(overrides: Partial<AppState> = {}): AppState {
  return {
    bots: [],
    groups: [],
    instances: [],
    notifications: [],
    modelVariantSessions: {},
    ...overrides,
  } as AppState;
}

const instance = {
  instanceId: "claude",
  driverKind: "claude",
  displayName: "Claude",
  claudeAccount: { configDir: "/home/person/.claude" },
  models: { default: "sonnet", options: Array.from({ length: 40 }, (_, index) => ({ id: `m${index}`, label: `Model ${index}` })) },
  snapshot: { state: "available" },
} as unknown as InstanceInfo;

describe("HUD snapshot", () => {
  it("drops hidden bots and carries the rail-relevant state", () => {
    const snapshot = buildHudSnapshot({
      state: state({ bots: [bot(), bot({ id: "hidden", name: "Hidden", hidden: true, threadId: "t-hidden" })] }),
      seq: 1,
      visible: true,
      authority: true,
      locale: "en",
      skin: "default",
    });
    expect(snapshot.bots.map((candidate) => candidate.id)).toEqual(["atlas"]);
    expect(snapshot.v).toBe(1);
    expect(snapshot.prefs.botLimit).toBe(6);
  });

  it("projects only the bots the person kept in the HUD", () => {
    const snapshot = buildHudSnapshot({
      state: state({ bots: [bot(), bot({ id: "scout", name: "Scout", threadId: "t-scout" })] }),
      seq: 2,
      visible: true,
      authority: true,
      locale: "en",
      skin: "default",
      prefs: { monitor: "primary", startWithApp: true, autoHide: "15m", shortcut: "CommandOrControl+Alt+M", botLimit: 9, botIds: ["scout"], muted: true },
    });
    expect(snapshot.bots.map((candidate) => candidate.id)).toEqual(["scout"]);
    expect(snapshot.prefs).toMatchObject({ startWithApp: true, autoHide: "15m", botLimit: 9, muted: true });
  });

  it("counts unread notifications per bot and marks delivery", () => {
    const snapshot = buildHudSnapshot({
      state: state({
        bots: [bot()],
        notifications: [{
          id: "n1", at: 1, read: false, kind: "done", botId: "atlas", botName: "Atlas", threadId: "t-atlas", title: "Done", body: "",
        }],
      }),
      seq: 2,
      visible: true,
      authority: null,
      locale: "en",
      skin: "default",
    });
    expect(snapshot.bots[0]!.unreadNotifications).toBe(1);
    expect(snapshot.bots[0]!.delivered).toBe(true);
  });

  it("keeps task titles for the conversation dropdown", () => {
    const snapshot = buildHudSnapshot({
      state: state({
        bots: [bot({ tasks: [{ threadId: "t-task", title: "Weekly report", createdAt: 1 }] as Bot["tasks"] })],
        groups: [{ id: "g1", threadId: "t-room", name: "Research", tasks: [{ threadId: "t-room-task", title: "Sources" }] }] as unknown as Group[],
      }),
      seq: 3,
      visible: true,
      authority: true,
      locale: "en",
      skin: "default",
    });
    expect(snapshot.threads["t-task"]?.title).toBe("Weekly report");
    expect(snapshot.threads["t-room-task"]?.title).toBe("Research · Sources");
  });

  it("sanitizes instances and caps the model list", () => {
    const snapshot = buildHudSnapshot({
      state: state({ instances: [instance] }),
      seq: 4,
      visible: true,
      authority: true,
      locale: "en",
      skin: "default",
    });
    expect(snapshot.instances[0]!.models.options).toHaveLength(24);
    expect(JSON.stringify(snapshot)).not.toContain(".claude");
  });

  it("reports a running task with the app's live label", () => {
    const snapshot = buildHudSnapshot({
      state: state({
        bots: [bot({ busy: true, tasks: [{ threadId: "t-run", title: "Build", busy: true, activity: "working" }] as Bot["tasks"] })],
      }),
      seq: 5,
      visible: true,
      authority: true,
      locale: "en",
      skin: "default",
    });
    expect(snapshot.bots[0]!.running[0]).toMatchObject({ threadId: "t-run", title: "Build", activity: "working" });
  });
});
