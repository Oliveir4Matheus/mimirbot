import assert from "node:assert/strict";
import test from "node:test";

import { createBotHudWindow } from "./bot-hud-window.mjs";

function harness({ platform = "linux", displays, monitor, mainBounds, session, failBounds = false } = {}) {
  const sent = [];
  const listeners = new Map();
  class FakeWindow {
    constructor(options) {
      this.options = options;
      this.webContents = {
        send: (channel, payload) => sent.push([channel, payload]),
        on: () => {},
        setWindowOpenHandler: () => {},
      };
      this.closed = false;
      this.destroyed = false;
      this.shown = 0;
      this.hidden = 0;
      this.ignored = [];
      this.bounds = options;
      FakeWindow.last = this;
    }
    on(event, handler) { listeners.set(event, handler); }
    loadURL(url) { this.url = url; return Promise.resolve(); }
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    setSkipTaskbar() {}
    setBounds(bounds) { if (failBounds) throw new Error("no position"); this.bounds = bounds; }
    setSize(width, height) { this.size = { width, height }; }
    show() { this.shown += 1; listeners.get("show")?.(); }
    showInactive() { this.shown += 1; listeners.get("show")?.(); }
    focus() { this.focused = true; }
    hide() { this.hidden += 1; listeners.get("hide")?.(); }
    setIgnoreMouseEvents(ignore, options) { this.ignored.push([ignore, options]); }
    isDestroyed() { return this.destroyed; }
    destroy() { this.destroyed = true; listeners.get("closed")?.(); }
  }
  const area = { x: 0, y: 0, width: 1920, height: 1080 };
  const screen = {
    getAllDisplays: () => displays ?? [{ id: 1, workArea: area }],
    getPrimaryDisplay: () => (displays ?? [{ id: 1, workArea: area }])[0],
    getDisplayMatching: (bounds) => (displays ?? [{ id: 1, workArea: area }]).find((display) =>
      bounds.x >= display.workArea.x && bounds.x < display.workArea.x + display.workArea.width) ?? (displays ?? [{ id: 1, workArea: area }])[0],
  };
  const hud = createBotHudWindow({
    BrowserWindow: FakeWindow,
    screen,
    rendererOrigin: "http://127.0.0.1:8799",
    preloadPath: "/tmp/preload-hud.cjs",
    platform,
    monitor,
    mainBounds,
    session,
  });
  return { hud, FakeWindow, sent, listeners };
}

test("creating the HUD uses the frameless, transparent, always-on-top flags", () => {
  const { hud, FakeWindow } = harness();
  hud.ensure();
  const options = FakeWindow.last.options;
  assert.equal(options.frame, false);
  assert.equal(options.transparent, true);
  assert.equal(options.skipTaskbar, true);
  assert.equal(options.resizable, false);
  assert.equal(options.alwaysOnTop, true);
  assert.equal(options.webPreferences.contextIsolation, true);
  assert.equal(options.webPreferences.sandbox, true);
  assert.equal(options.webPreferences.nodeIntegration, false);
  assert.equal(FakeWindow.last.url, "http://127.0.0.1:8799/hud.html");
});

test("the window is shown without focus until a shortcut or click asks for it", () => {
  const { hud, FakeWindow } = harness();
  hud.show();
  assert.equal(FakeWindow.last.shown, 1);
  assert.equal(FakeWindow.last.focused, undefined);
  assert.equal(hud.isVisible(), true);
  hud.toggle();
  assert.equal(hud.isVisible(), false);
  hud.toggle(true);
  assert.equal(hud.isVisible(), true);
  assert.equal(FakeWindow.last.focused, true);
});

test("surfaces resize tight bounds and the snapshot reaches the page", () => {
  const { hud, FakeWindow, sent } = harness();
  hud.show();
  hud.setSurfaces({ conversation: true });
  assert.equal(FakeWindow.last.bounds.width, 64 + 420);
  assert.equal(FakeWindow.last.bounds.y, 1080 - FakeWindow.last.bounds.height - 8);
  hud.publish({ v: 1, seq: 1 });
  assert.deepEqual(sent.at(-1), ["hud:state", { v: 1, seq: 1 }]);
});

test("click-through is only attempted where Electron forwards mouse moves", () => {
  const linux = harness();
  linux.hud.show();
  linux.hud.setClickThrough(true);
  assert.deepEqual(linux.FakeWindow.last.ignored, []);
  const win = harness({ platform: "win32" });
  win.hud.show();
  win.hud.setClickThrough(true);
  assert.deepEqual(win.FakeWindow.last.ignored, [[true, { forward: true }]]);
});

test("suppression hides and restores only the reason that hid it", () => {
  const { hud } = harness();
  hud.show();
  hud.suppress("lock");
  assert.equal(hud.isVisible(), false);
  hud.suppress("capture");
  hud.restore("capture");
  assert.equal(hud.isVisible(), false);
  hud.restore("lock");
  assert.equal(hud.isVisible(), true);
});

test("an empty display set still yields valid geometry", () => {
  const { hud } = harness({ displays: [] });
  const bounds = hud.bounds();
  assert.ok(bounds.width > 0 && bounds.height > 0);
});

test("a refused position is reported to the HUD instead of being silent", () => {
  const { hud, sent } = harness({ failBounds: true });
  hud.show();
  hud.setSurfaces({ conversation: true });
  assert.deepEqual(sent.filter(([channel]) => channel === "hud:warning").at(-1), ["hud:warning", { code: "positioning" }]);
});

test("Wayland keeps the panel size and leaves placement to the compositor", () => {
  const { hud, FakeWindow } = harness({ session: "wayland" });
  hud.show();
  const before = { ...FakeWindow.last.bounds };
  hud.setSurfaces({ conversation: true });
  assert.deepEqual(FakeWindow.last.bounds, before);
  assert.deepEqual(FakeWindow.last.size, { width: 64 + 420, height: Math.round(1080 * 0.6) });
});

test("the monitor preference chooses a display, follows the app window, or falls back", () => {
  const first = { id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1080 } };
  const second = { id: 2, workArea: { x: 1920, y: 0, width: 1280, height: 1024 } };
  const chosen = harness({ displays: [first, second], monitor: () => "display:2" });
  assert.equal(chosen.hud.display()?.id, 2);
  const following = harness({ displays: [first, second], monitor: () => "follow", mainBounds: () => ({ x: 2000, y: 10, width: 800, height: 600 }) });
  assert.equal(following.hud.display()?.id, 2);
  const missing = harness({ displays: [first, second], monitor: () => "display:99" });
  assert.equal(missing.hud.display()?.id, 1);
  assert.equal(harness({ displays: [first, second], monitor: () => "primary" }).hud.display()?.id, 1);
});
