import assert from "node:assert/strict";
import test from "node:test";

import { installBotHudIpc, validHudIntent, validHudSurfaces } from "./bot-hud-ipc.mjs";

function harness() {
  const handlers = new Map();
  const listeners = new Map();
  const ipcMain = {
    handle(channel, fn) { handlers.set(channel, fn); },    on(channel, fn) { listeners.set(channel, fn); },
    removeHandler(channel) { handlers.delete(channel); },
    removeAllListeners(channel) { listeners.delete(channel); },
  };
  const sent = [];
  const mainContents = { send: (channel, payload) => sent.push([channel, payload]), isDestroyed: () => false };
  const hudContents = {};
  const calls = [];
  const hud = {
    contents: () => hudContents,
    publish: (snapshot) => calls.push(["publish", snapshot]),
    isVisible: () => true,
    toggle: (visible) => calls.push(["toggle", visible]),
    setSurfaces: (surfaces) => calls.push(["surfaces", surfaces]),
    setClickThrough: (enabled) => calls.push(["click-through", enabled]),
    sendThread: (tail) => calls.push(["thread", tail]),
    snapshot: () => ({ v: 1 }),
    hide: () => calls.push(["hide"]),
  };
  let focused = 0;
  installBotHudIpc({
    ipcMain,
    hud,
    isLocalSender: (event) => event.local === true,
    getMainContents: () => mainContents,
    focusMain: () => { focused += 1; },
    capture: async () => ({ dataUrl: "data:image/png;base64,AAAA", width: 10, height: 10, displayName: "Screen", mode: "screen" }),
  });
  return { ipcMain, handlers, listeners, sent, mainContents, hudContents, calls, focused: () => focused };
}

test("only the main renderer can publish a snapshot", () => {
  const { listeners, mainContents, hudContents, calls } = harness();
  listeners.get("hud:publish")({ sender: mainContents, local: true }, { v: 1, seq: 1, bots: [], notifications: [] });
  assert.equal(calls[0][0], "publish");
  listeners.get("hud:publish")({ sender: hudContents, local: true }, { v: 1, seq: 1, bots: [], notifications: [] });
  assert.equal(calls.length, 1);
});

test("the HUD's intents are validated and relayed to the main renderer", () => {
  const { listeners, sent, hudContents, focused } = harness();
  listeners.get("hud:intent")({ sender: hudContents, local: true }, { type: "open-thread", botId: "a", threadId: "t" });
  assert.deepEqual(sent.at(-1), ["hud:intent", { type: "open-thread", botId: "a", threadId: "t" }]);
  assert.equal(focused(), 1);
  listeners.get("hud:intent")({ sender: hudContents, local: true }, { type: "capture", mode: "window" });
  assert.equal(sent.length, 1);
  listeners.get("hud:intent")({ sender: {}, local: true }, { type: "refresh" });
  assert.equal(sent.length, 1);
});

test("open-app brings the main window forward and hides the HUD", () => {
  const { listeners, sent, hudContents, focused, calls } = harness();
  listeners.get("hud:intent")({ sender: hudContents, local: true }, { type: "open-app" });
  assert.equal(focused(), 1);
  assert.deepEqual(sent.at(-1), ["hud:intent", { type: "open-app" }]);
  assert.deepEqual(calls.at(-1), ["hide"]);
});

test("the main renderer can publish a thread tail but the HUD cannot", () => {
  const { listeners, mainContents, hudContents, calls } = harness();
  listeners.get("hud:thread")({ sender: mainContents, local: true }, { threadId: "t", messages: [] });
  assert.deepEqual(calls.at(-1), ["thread", { threadId: "t", messages: [] }]);
  listeners.get("hud:thread")({ sender: hudContents, local: true }, { threadId: "t", messages: [] });
  assert.equal(calls.length, 1);
});

test("capture answers only the HUD and reports typed failures", async () => {
  const { handlers, hudContents } = harness();
  const answer = await handlers.get("hud:capture")({ sender: hudContents }, "area");
  assert.equal(answer.ok, true);
  assert.equal(answer.result.mode, "screen");
  const refused = await handlers.get("hud:capture")({ sender: {} }, "area");
  assert.equal(refused.ok, false);
  assert.equal(refused.error.code, "forbidden");
});

test("intent and surface validation catch malformed payloads", () => {
  assert.equal(validHudIntent({ type: "read", ids: ["a"] }), true);
  assert.equal(validHudIntent({ type: "read", ids: ["a", 2] }), false);
  assert.equal(validHudIntent({ type: "reply", botId: "a", threadId: "t", text: "hi", sendId: "s", attachments: [] }), true);
  assert.equal(validHudIntent({ type: "reply", botId: "a", threadId: "t", text: "hi", sendId: "s", attachments: [{ name: "x", mime: "image/png", size: 10, dataUrl: "https://evil.test/x.png" }] }), false);
  assert.equal(validHudSurfaces({ dock: true }), true);
  assert.equal(validHudSurfaces({ dock: "yes" }), false);
  assert.equal(validHudSurfaces(null), false);
});
