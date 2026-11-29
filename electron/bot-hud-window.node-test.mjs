import assert from "node:assert/strict";
import test from "node:test";

import { createBotHudWindow } from "./bot-hud-window.mjs";

function harness({ platform = "linux", displays, monitor, mainBounds, session, failBounds = false, positioner = null } = {}) {
  const sent = [];
  const listeners = new Map();
  const calls = [];
  class FakeWindow {
    constructor(options) {
      this.options = options;
      this.webContents = {
        send: (channel, payload) => sent.push([channel, payload]),
        on: (event, handler) => {
          if (!listeners.has(event)) listeners.set(event, []);
          listeners.get(event).push(handler);
        },
        setWindowOpenHandler: () => {},
      };
      this.closed = false;
      this.destroyed = false;
      this.shown = 0;
      this.hidden = 0;
      this.ignored = [];
      this.bounds = options;
      this.fullScreen = false;
      this.fullScreenable = options.fullscreenable;
      this.title = options.title;
      FakeWindow.last = this;
    }
    on(event, handler) {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event).push(handler);
    }
    once(event, handler) {
      const wrapper = (...args) => {
        const current = listeners.get(event) ?? [];
        listeners.set(event, current.filter((candidate) => candidate !== wrapper));
        handler(...args);
      };
      this.on(event, wrapper);
    }
    emit(event, ...args) {
      for (const handler of listeners.get(event) ?? []) handler(...args);
    }
    loadURL(url) { this.url = url; return Promise.resolve(); }
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    setSkipTaskbar() {}
    setBounds(bounds) {
      calls.push(["setBounds", bounds]);
      if (failBounds) throw new Error("no position");
      this.bounds = bounds;
    }
    setSize(width, height) {
      calls.push(["setSize", { width, height }]);
      this.size = { width, height };
    }
    setTitle(title) { this.title = title; calls.push(["setTitle", title]); }
    show() { this.shown += 1; this.emit("show"); }
    showInactive() { this.shown += 1; this.emit("show"); }
    focus() { this.focused = true; }
    hide() { this.hidden += 1; this.emit("hide"); }
    setIgnoreMouseEvents(ignore, options) { this.ignored.push([ignore, options]); }
    setFullScreenable(value) { this.fullScreenable = value; calls.push(["setFullScreenable", value]); }
    setFullScreen(value) {
      this.fullScreen = value;
      calls.push(["setFullScreen", value]);
      if (value) this.emit("enter-full-screen");
      else this.emit("leave-full-screen");
    }
    isFullScreen() { return this.fullScreen; }
    isDestroyed() { return this.destroyed; }
    destroy() { this.destroyed = true; this.emit("closed"); }
  }
  const area = { x: 0, y: 0, width: 1920, height: 1080 };
  const screen = {
    getAllDisplays: () => displays ?? [{ id: 1, bounds: area, workArea: area }],
    getPrimaryDisplay: () => (displays ?? [{ id: 1, bounds: area, workArea: area }])[0],
    getDisplayMatching: (bounds) => (displays ?? [{ id: 1, bounds: area, workArea: area }]).find((display) =>
      bounds.x >= display.workArea.x && bounds.x < display.workArea.x + display.workArea.width) ?? (displays ?? [{ id: 1, bounds: area, workArea: area }])[0],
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
    positioner,
  });
  return { hud, FakeWindow, sent, listeners, calls };
}

function fakePositioner({ ready = true, overlayReady = true } = {}) {
  const pins = [];
  const ensures = [];
  const overlays = [];
  let release = null;
  return {
    pins,
    ensures,
    overlays,
    pin: (area, anchor) => { pins.push({ area, anchor }); },
    ensure: (area, anchor) => {
      ensures.push({ area, anchor });
      if (release) return release;
      return Promise.resolve(ready);
    },
    overlay: (area, open, anchor) => {
      overlays.push({ area, open, anchor });
      return Promise.resolve(overlayReady);
    },
    hold() {
      let resolve;
      const promise = new Promise((done) => { resolve = done; });
      release = promise;
      return (value = true) => { resolve(value); release = null; };
    },
    stop() {},
  };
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

test("Wayland makes the HUD resizable so its height can follow the conversation", () => {
  const { hud, FakeWindow } = harness({ session: "wayland" });
  hud.ensure();
  assert.equal(FakeWindow.last.options.resizable, true);
  assert.equal(FakeWindow.last.options.fullscreenable, false);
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
  assert.equal(FakeWindow.last.bounds.y, Math.max(8, Math.round((1080 - FakeWindow.last.bounds.height) / 2)));
  hud.publish({ v: 1, seq: 1 });
  assert.deepEqual(sent.at(-1), ["hud:state", { v: 1, seq: 1 }]);
});

test("Wayland sizes the window and asks KWin to pin it instead of positioning it", () => {
  const positioner = fakePositioner();
  const { hud, FakeWindow, calls } = harness({ session: "wayland", positioner });
  hud.show();
  hud.setSurfaces({ conversation: true });
  assert.deepEqual(FakeWindow.last.size, { width: 64 + 420, height: Math.round(1080 * 0.6) });
  assert.deepEqual(positioner.pins.at(-1), { area: { x: 0, y: 0, width: 1920, height: 1080 }, anchor: "center" });
  assert.equal(calls.some(([name]) => name === "setBounds"), false);
  hud.setSurfaces({ dock: true });
  assert.deepEqual(positioner.pins.at(-1), { area: { x: 0, y: 0, width: 1920, height: 1080 }, anchor: "center" });
});

test("a Wayland compositor without KWin keeps the size and leaves placement alone", () => {
  const { hud, FakeWindow, calls } = harness({ session: "wayland" });
  hud.show();
  hud.setSurfaces({ conversation: true });
  assert.deepEqual(FakeWindow.last.size, { width: 64 + 420, height: Math.round(1080 * 0.6) });
  assert.equal(calls.some(([name]) => name === "setBounds"), false);
});

test("the HUD waits for the KWin script before it reveals the window", async () => {
  const positioner = fakePositioner();
  const finish = positioner.hold();
  const { hud, FakeWindow, sent } = harness({ session: "wayland", positioner });
  hud.show();
  assert.equal(FakeWindow.last.shown, 0);
  assert.equal(hud.isVisible(), true);
  finish(true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(FakeWindow.last.shown, 1);
  assert.equal(sent.filter(([channel]) => channel === "hud:warning").length, 0);
});

test("a failed placement warns and still shows the HUD", async () => {
  const positioner = fakePositioner({ ready: false });
  const { hud, FakeWindow, sent } = harness({ session: "wayland", positioner });
  hud.show();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(FakeWindow.last.shown, 1);
  assert.deepEqual(sent.filter(([channel]) => channel === "hud:warning"), [["hud:warning", { code: "positioning" }]]);
});

test("hiding while the script loads never reveals the window", async () => {
  const positioner = fakePositioner();
  const finish = positioner.hold();
  const { hud, FakeWindow } = harness({ session: "wayland", positioner });
  hud.show();
  hud.hide();
  finish(true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(FakeWindow.last.shown, 0);
  assert.equal(hud.isVisible(), false);
});

test("the KWin capture overlay asks the compositor for full screen only while it is open", async () => {
  const positioner = fakePositioner();
  const { hud, FakeWindow, calls } = harness({ session: "wayland", positioner });
  hud.show();
  hud.setOverlay(true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(FakeWindow.last.fullScreenable, true);
  assert.equal(FakeWindow.last.fullScreen, false);
  assert.deepEqual(positioner.overlays.at(-1), { area: { x: 0, y: 0, width: 1920, height: 1080 }, open: true, anchor: "center" });
  assert.equal(calls.some(([name]) => name === "setFullScreen"), false);
  hud.setOverlay(false);
  assert.deepEqual(positioner.overlays.at(-1), { area: { x: 0, y: 0, width: 1920, height: 1080 }, open: false, anchor: "center" });
  FakeWindow.last.emit("leave-full-screen");
  assert.equal(FakeWindow.last.fullScreenable, false);
  assert.deepEqual(calls.filter(([name]) => name === "setFullScreenable").at(-1), ["setFullScreenable", false]);
  hud.hide();
});

test("a surface change cannot shrink the HUD while the capture overlay is open", async () => {
  const positioner = fakePositioner();
  const { hud, calls } = harness({ session: "wayland", positioner });
  hud.show();
  hud.setOverlay(true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const sizesBefore = calls.filter(([name]) => name === "setSize").length;
  const pinsBefore = positioner.pins.length;
  hud.setSurfaces({ dock: false, preview: false, conversation: false });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(calls.filter(([name]) => name === "setSize").length, sizesBefore);
  assert.equal(positioner.pins.length, pinsBefore);
  assert.deepEqual(positioner.overlays.at(-1), { area: { x: 0, y: 0, width: 1920, height: 1080 }, open: true, anchor: "center" });
  hud.setOverlay(false);
  hud.hide();
});

test("the KWin overlay keeps the rail centered when it closes", async () => {
  const positioner = fakePositioner();
  const { hud } = harness({ session: "wayland", positioner });
  hud.show();
  hud.setSurfaces({ conversation: true });
  hud.setOverlay(true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(positioner.overlays.at(-1).anchor, "center");
  hud.setOverlay(false);
  assert.deepEqual(positioner.overlays.at(-1), { area: { x: 0, y: 0, width: 1920, height: 1080 }, open: false, anchor: "center" });
  hud.hide();
});

test("a failed KWin overlay falls back to the client full screen", async () => {
  const positioner = fakePositioner({ overlayReady: false });
  const { hud, FakeWindow, calls } = harness({ session: "wayland", positioner });
  hud.show();
  hud.setOverlay(true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(FakeWindow.last.fullScreen, true);
  assert.deepEqual(calls.filter(([name]) => name === "setFullScreen").at(-1), ["setFullScreen", true]);
  hud.setOverlay(false);
  assert.equal(FakeWindow.last.fullScreen, false);
  hud.hide();
});

test("the X11 capture overlay covers the display with bounds, not full screen", () => {
  const { hud, FakeWindow, calls } = harness();
  hud.show();
  hud.setOverlay(true);
  assert.deepEqual({ ...FakeWindow.last.bounds }, { x: 0, y: 0, width: 1920, height: 1080 });
  assert.equal(FakeWindow.last.fullScreen, false);
  assert.equal(calls.some(([name]) => name === "setFullScreen"), false);
  hud.setOverlay(false);
  assert.equal(FakeWindow.last.bounds.width, 64);
  hud.hide();
});

test("hiding a full-screen HUD leaves full screen so it cannot block the display", () => {
  const { hud, FakeWindow } = harness({ session: "wayland" });
  hud.show();
  hud.setOverlay(true);
  assert.equal(FakeWindow.last.fullScreen, true);
  hud.hide();
  assert.equal(FakeWindow.last.fullScreen, false);
  assert.equal(FakeWindow.last.hidden, 1);
});

test("the HUD keeps its title when the page changes document.title", () => {
  const { hud, FakeWindow, calls } = harness();
  hud.ensure();
  const event = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  FakeWindow.last.emit("page-title-updated", event);
  assert.equal(event.defaultPrevented, true);
  assert.equal(FakeWindow.last.title, "MimirBot HUD");
  assert.deepEqual(calls.filter(([name]) => name === "setTitle").at(-1), ["setTitle", "MimirBot HUD"]);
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
