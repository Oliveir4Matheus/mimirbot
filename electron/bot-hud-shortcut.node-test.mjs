import assert from "node:assert/strict";
import test from "node:test";

import { registerHudShortcut, unregisterHudShortcuts } from "./bot-hud-shortcut.mjs";

function shortcut({ refuse = new Set() } = {}) {
  const registered = [];
  return {
    registered,
    register(accelerator) {
      if (refuse.has(accelerator)) return false;
      registered.push(accelerator);
      return true;
    },
    unregister(accelerator) {
      const at = registered.indexOf(accelerator);
      if (at >= 0) registered.splice(at, 1);
    },
  };
}

test("the default shortcut is registered when free", () => {
  const globalShortcut = shortcut();
  const result = registerHudShortcut({ globalShortcut, onToggle: () => {} });
  assert.deepEqual(result, { ok: true, accelerator: "CommandOrControl+Alt+M", fallbackUsed: false, reason: null });
  assert.deepEqual(globalShortcut.registered, ["CommandOrControl+Alt+M"]);
});

test("a conflict falls back and says the fallback is in use", () => {
  const globalShortcut = shortcut({ refuse: new Set(["CommandOrControl+Alt+M"]) });
  const result = registerHudShortcut({ globalShortcut, onToggle: () => {} });
  assert.equal(result.ok, true);
  assert.equal(result.accelerator, "CommandOrControl+Alt+B");
  assert.equal(result.fallbackUsed, true);
});

test("two refusals are reported, not thrown", () => {
  const globalShortcut = shortcut({ refuse: new Set(["CommandOrControl+Alt+M", "CommandOrControl+Alt+B"]) });
  const result = registerHudShortcut({ globalShortcut, onToggle: () => {} });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "conflict");
  assert.equal(result.accelerator, null);
});

test("a throwing platform is treated as unavailable", () => {
  const result = registerHudShortcut({ globalShortcut: { register() { throw new Error("NotAllowed"); } }, onToggle: () => {} });
  assert.equal(result.ok, false);
});

test("unregister drops only what was registered", () => {
  const globalShortcut = shortcut();
  registerHudShortcut({ globalShortcut, onToggle: () => {} });
  unregisterHudShortcuts(globalShortcut, ["CommandOrControl+Alt+M", null, "CommandOrControl+Alt+H"]);
  assert.deepEqual(globalShortcut.registered, []);
});
