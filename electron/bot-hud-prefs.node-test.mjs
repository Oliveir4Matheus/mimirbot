import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { BOT_HUD_DEFAULTS, createBotHudPrefs, parseBotHudPrefs } from "./bot-hud-prefs.mjs";
import { jsonFile } from "./desktop-prefs.mjs";

test("defaults match the beta: primary monitor, six bots, every bot, off, standard shortcut", () => {
  assert.deepEqual(parseBotHudPrefs(null), BOT_HUD_DEFAULTS);
  assert.equal(parseBotHudPrefs({}).botLimit, 6);
  assert.equal(parseBotHudPrefs({}).startWithApp, false);
  assert.equal(parseBotHudPrefs({}).autoHide, "off");
  assert.equal(parseBotHudPrefs({}).botIds, null);
  assert.equal(parseBotHudPrefs({}).muted, false);
});

test("a saved file keeps valid values and rejects each malformed field independently", () => {
  assert.deepEqual(parseBotHudPrefs({
    monitor: "display:12",
    startWithApp: true,
    autoHide: "15m",
    shortcut: "CommandOrControl+Shift+H",
    botLimit: 9,
    botIds: ["atlas", "scout", "atlas"],
    muted: true,
  }), {
    monitor: "display:12",
    startWithApp: true,
    autoHide: "15m",
    shortcut: "CommandOrControl+Shift+H",
    botLimit: 9,
    botIds: ["atlas", "scout"],
    muted: true,
  });
  const fallback = parseBotHudPrefs({
    monitor: "all",
    autoHide: "1h",
    shortcut: "not a shortcut",
    botLimit: 2,
    botIds: "atlas",
    muted: "yes",
  });
  assert.deepEqual(fallback, BOT_HUD_DEFAULTS);
});

test("the monitor can follow the app window and negative display ids survive", () => {
  assert.equal(parseBotHudPrefs({ monitor: "follow" }).monitor, "follow");
  assert.equal(parseBotHudPrefs({ monitor: "display:-3" }).monitor, "display:-3");
});

test("the store writes atomically through its file and keeps a choice when writing fails", () => {
  const writes = [];
  const prefs = createBotHudPrefs({
    read: () => ({ botLimit: 4, botIds: ["atlas"] }),
    write: (value) => writes.push(value),
  });
  assert.equal(prefs.get().botLimit, 4);
  assert.deepEqual(prefs.get().botIds, ["atlas"]);
  prefs.set({ botLimit: 8, botIds: [] });
  assert.equal(writes.at(-1).botLimit, 8);
  assert.deepEqual(writes.at(-1).botIds, []);
  const failing = createBotHudPrefs({ read: () => { throw new Error("missing"); }, write: () => { throw new Error("read-only"); } });
  assert.equal(failing.get().botLimit, 6);
  assert.equal(failing.set({ muted: true }).muted, true);
  assert.equal(failing.get().muted, true);
  assert.deepEqual(failing.reset(), BOT_HUD_DEFAULTS);
});

test("settings survive a restart in userData/bot-hud.json", () => {
  const dir = mkdtempSync(join(tmpdir(), "bot-hud-prefs-"));
  const file = join(dir, "bot-hud.json");
  try {
    const first = createBotHudPrefs(jsonFile(file));
    first.set({ monitor: "display:2", startWithApp: true, autoHide: "15m", botLimit: 9, botIds: ["atlas"], muted: true, shortcut: "CommandOrControl+Shift+H" });
    const saved = JSON.parse(readFileSync(file, "utf8"));
    assert.equal(saved.botLimit, 9);
    assert.deepEqual(saved.botIds, ["atlas"]);
    const restarted = createBotHudPrefs(jsonFile(file));
    assert.equal(restarted.get().startWithApp, true);
    assert.equal(restarted.get().autoHide, "15m");
    assert.equal(restarted.get().muted, true);
    assert.equal(restarted.get().shortcut, "CommandOrControl+Shift+H");
    restarted.reset();
    assert.equal(JSON.parse(readFileSync(file, "utf8")).botLimit, 6);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
