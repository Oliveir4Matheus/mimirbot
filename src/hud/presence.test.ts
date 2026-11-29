import { beforeEach, describe, expect, it } from "vitest";

import type { Message } from "@/state/store";
import type { RuntimeEvent } from "../../shared/runtime-events";
import { noteTurnEvent, resetTurnLive, turnLive } from "@/state/turn-status";
import { hudPresence } from "./presence";

const started = Date.UTC(2026, 10, 1, 12, 0, 0);
const ask: Message = { id: "ask", role: "user", kind: "text", at: started, text: "Build the dashboard" };
const intro: Message = { id: "intro", role: "bot", kind: "text", at: started + 5_000, text: "On it.", turnId: "t1" };
const call: Message = { id: "call", role: "bot", kind: "activity", at: started + 6_000, turnId: "t1", tool: { name: "Write", itemId: "toolu_1" } };

let seq = 0;
const engine = (event: Partial<RuntimeEvent>) => noteTurnEvent({
  eventId: `e${++seq}`,
  provider: "claudeAgent",
  threadId: "t1",
  createdAt: new Date().toISOString(),
  turnId: "t1",
  ...event,
} as RuntimeEvent);

beforeEach(() => resetTurnLive());

describe("hudPresence", () => {
  it("stays hidden when the thread is not working", () => {
    expect(hudPresence({ busy: false, live: turnLive("t1"), messages: [ask], advanced: true })).toEqual({ visible: false });
  });

  it("stays hidden when the bot is waiting on the person", () => {
    const presence = hudPresence({ busy: true, activity: "waiting-on-you", live: turnLive("t1"), messages: [ask], advanced: true });
    expect(presence.visible).toBe(false);
  });

  it("carries the words, timer and avatar state the app's working line shows", () => {
    engine({ type: "content.delta", streamKind: "assistant_text", text: "On it." } as Partial<RuntimeEvent>);
    const presence = hudPresence({
      busy: true,
      activity: "working",
      since: started,
      live: turnLive("t1"),
      messages: [ask, intro],
      advanced: true,
    });
    expect(presence).toMatchObject({ visible: true, since: started });
    expect(presence.working).toBeUndefined();
    expect(presence.phrases?.length).toBeGreaterThan(0);
  });

  it("names the live file write and its size, and keeps the Now card steps", () => {
    engine({ type: "turn.progress", activity: "write", itemId: "toolu_2", file: "index.html", bytes: 14 * 1024 + 300 } as Partial<RuntimeEvent>);
    const presence = hudPresence({
      busy: true,
      activity: "working",
      since: started,
      live: turnLive("t1"),
      messages: [ask, intro, call],
      advanced: true,
    });
    expect(presence.working).toBe(true);
    expect(presence.phrases).toEqual(["Writing index.html"]);
    expect(presence.size).toBe("14 KB");
    expect(presence.steps?.map((step) => step.id)).toEqual(["call", "live:toolu_2"]);
    expect(presence.steps?.map((step) => step.state)).toEqual(["now", "now"]);
  });

  it("uses the simpler words the app's non-advanced mode draws", () => {
    engine({ type: "turn.progress", activity: "write", itemId: "toolu_3", file: "index.html" } as Partial<RuntimeEvent>);
    const presence = hudPresence({
      busy: true,
      activity: "working",
      since: started,
      live: turnLive("t1"),
      messages: [ask, intro, call],
      advanced: false,
    });
    expect(presence.phrases?.length).toBeGreaterThan(0);
    expect(presence.phrases?.[0]).not.toBe("Working");
  });
});
