import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import test from "node:test";
import vm from "node:vm";

import {
  createKwinHudPositioner,
  hudKwinScript,
  hudKwinTarget,
  kwinHudSupported,
} from "./bot-hud-position.mjs";

const area = { x: 0, y: 0, width: 1920, height: 1080 };

function fakeWindow({ caption = "MimirBot HUD", geometry = { x: 0, y: 0, width: 64, height: 760 } } = {}) {
  const connections = { geometry: 0, fullScreen: 0 };
  const win = {
    caption,
    frameGeometry: { ...geometry },
    pid: 0,
    fullScreen: false,
    minimized: false,
    keepAbove: false,
    skipTaskbar: false,
    skipSwitcher: false,
    skipPager: false,
    onAllDesktops: false,
    noBorder: false,
    frameGeometryChanged: { connect: (handler) => { connections.geometry += 1; win.geometryHandler = handler; } },
    fullScreenChanged: { connect: (handler) => { connections.fullScreen += 1; win.fullScreenHandler = handler; } },
    connections,
  };
  return win;
}

function runScript(script, windows) {
  const listeners = [];
  const context = {
    workspace: {
      windowAdded: { connect: (handler) => listeners.push(handler) },
      windowList: () => windows,
    },
  };
  vm.runInNewContext(script, context);
  return { add: (window) => listeners.forEach((handler) => handler(window)) };
}

test("KWin placement is offered only on a KDE Wayland session", () => {
  assert.equal(kwinHudSupported({ env: { KDE_FULL_SESSION: "true" }, session: "wayland" }), true);
  assert.equal(kwinHudSupported({ env: { XDG_CURRENT_DESKTOP: "KDE" }, session: "wayland" }), true);
  assert.equal(kwinHudSupported({ env: { XDG_CURRENT_DESKTOP: "plasma" }, session: "wayland" }), true);
  assert.equal(kwinHudSupported({ env: { XDG_CURRENT_DESKTOP: "GNOME" }, session: "wayland" }), false);
  assert.equal(kwinHudSupported({ env: { KDE_FULL_SESSION: "true" }, session: "x11" }), false);
  assert.equal(kwinHudSupported({ platform: "win32", env: { KDE_FULL_SESSION: "true" }, session: "wayland" }), false);
});

test("the target anchors to the right edge, centred or at the bottom", () => {
  assert.deepEqual(hudKwinTarget(64, 760, "center", 1920, 0, 1080, 8), { x: 1848, y: 160 });
  assert.deepEqual(hudKwinTarget(484, 648, "bottom", 1920, 0, 1080, 8), { x: 1428, y: 424 });
  assert.deepEqual(hudKwinTarget(424, 600, "center", -1920, -200, 1024, 8), { x: -2352, y: 12 });
  assert.deepEqual(hudKwinTarget(64, 400, "center", 1920, 0, 300, 8), { x: 1848, y: 8 });
});

test("the generated script pins, keeps the HUD above and leaves full screen alone", () => {
  const script = hudKwinScript({ right: 1920, top: 0, workHeight: 1080, margin: 8, anchor: "center" });
  const hud = fakeWindow();
  const other = fakeWindow({ caption: "Another window" });
  runScript(script, [hud, other]);
  assert.deepEqual({ ...hud.frameGeometry }, { x: 1848, y: 160, width: 64, height: 760 });
  assert.equal(hud.keepAbove, true);
  assert.equal(hud.skipTaskbar, true);
  assert.equal(hud.skipSwitcher, true);
  assert.equal(hud.skipPager, true);
  assert.equal(hud.onAllDesktops, true);
  assert.equal(hud.noBorder, true);
  assert.equal(other.keepAbove, false);
  assert.deepEqual({ ...other.frameGeometry }, { x: 0, y: 0, width: 64, height: 760 });

  hud.frameGeometry = { x: 10, y: 10, width: 424, height: 760 };
  hud.geometryHandler();
  assert.deepEqual({ ...hud.frameGeometry }, { x: 1488, y: 160, width: 424, height: 760 });

  hud.fullScreen = true;
  hud.frameGeometry = { x: 0, y: 0, width: 1920, height: 1080 };
  hud.geometryHandler();
  hud.fullScreenHandler();
  assert.deepEqual({ ...hud.frameGeometry }, { x: 0, y: 0, width: 1920, height: 1080 });

  hud.fullScreen = false;
  hud.frameGeometry = { x: 1488, y: 0, width: 424, height: 1080 };
  hud.geometryHandler();
  assert.deepEqual({ ...hud.frameGeometry }, { x: 1488, y: 0, width: 424, height: 1080 });

  hud.fullScreen = false;
  hud.frameGeometry = { x: 0, y: 0, width: 424, height: 760 };
  hud.fullScreenHandler();
  assert.deepEqual({ ...hud.frameGeometry }, { x: 1488, y: 160, width: 424, height: 760 });
});

test("the generated script ignores another process using the same title", () => {
  const script = hudKwinScript({ right: 1920, top: 0, workHeight: 1080, pid: 4242 });
  const other = fakeWindow();
  runScript(script, [other]);
  assert.deepEqual({ ...other.frameGeometry }, { x: 0, y: 0, width: 64, height: 760 });
  assert.equal(other.keepAbove, false);
});

test("the overlay script full-screens the HUD and leaves the tight placement alone", () => {
  const script = hudKwinScript({ right: 1920, top: 0, workHeight: 1080, anchor: "center", overlay: true });
  const hud = fakeWindow();
  runScript(script, [hud]);
  assert.equal(hud.fullScreen, true);
  assert.equal(hud.keepAbove, true);
  assert.deepEqual({ ...hud.frameGeometry }, { x: 0, y: 0, width: 64, height: 760 });
  assert.equal(hud.connections.geometry, 0);
});

test("the generated script watches a window once even when it is listed and added", () => {
  const script = hudKwinScript({ right: 1920, top: 0, workHeight: 1080 });
  const hud = fakeWindow();
  const { add } = runScript(script, [hud]);
  add(hud);
  assert.equal(hud.connections.geometry, 1);
  assert.equal(hud.connections.fullScreen, 1);
});

function runner({ fail = null, loaded = false } = {}) {
  const calls = [];
  let loadedNow = loaded;
  const run = async (file, args) => {
    calls.push([file, args]);
    if (fail && fail(file, args)) throw Object.assign(new Error("dbus failed"), { code: "ENOENT" });
    if (args.includes("isScriptLoaded")) return { stdout: loadedNow ? "b true" : "b false" };
    if (args.includes("loadScript")) {
      loadedNow = true;
      return { stdout: "i 0" };
    }
    if (args.includes("unloadScript")) {
      loadedNow = false;
      return { stdout: "b true" };
    }
    if (args.includes("start")) return { stdout: "" };
    return { stdout: "" };
  };
  return { run, calls };
}

test("the positioner loads the script before it reports success and reloads for a new anchor", async () => {
  const { run, calls } = runner();
  const written = [];
  const logs = [];
  const positioner = createKwinHudPositioner({
    userData: tmpdir(),
    env: { KDE_FULL_SESSION: "true" },
    session: "wayland",
    run,
    write: (path, content) => written.push([path, content]),
    log: (message) => logs.push(message),
  });
  assert.equal(positioner.supported, true);
  assert.equal(await positioner.ensure(area, "center"), true);
  assert.equal(positioner.status(), "active");
  assert.equal(written.length, 1);
  assert.match(written[0][1], /mimirbotHudRight = 1920/);
  assert.deepEqual(logs, []);

  const before = calls.length;
  positioner.pin(area, "center");
  await positioner.ensure(area, "center");
  assert.equal(calls.slice(before).some(([, args]) => args.includes("loadScript")), false);
  assert.equal(written.length, 1);

  await positioner.ensure(area, "bottom");
  assert.equal(written.length, 2);
  assert.match(written[1][1], /mimirbotHudAnchor = "bottom"/);
  positioner.stop();
});

test("a failed D-Bus client falls back to the next one and a failure stays quiet after the first", async () => {
  const calls = [];
  const run = async (file, args) => {
    calls.push(file);
    if (file === "busctl") throw Object.assign(new Error("missing"), { code: "ENOENT" });
    return { stdout: args.includes("isScriptLoaded") ? "(false,)" : args.includes("loadScript") ? "(0,)" : "" };
  };
  const logs = [];
  const positioner = createKwinHudPositioner({
    userData: tmpdir(),
    env: { KDE_FULL_SESSION: "true" },
    session: "wayland",
    run,
    write: () => {},
    log: (message) => logs.push(message),
  });
  assert.equal(await positioner.ensure(area), true);
  assert.deepEqual(calls.slice(0, 2), ["busctl", "gdbus"]);

  const failing = createKwinHudPositioner({
    userData: tmpdir(),
    env: { KDE_FULL_SESSION: "true" },
    session: "wayland",
    run: async () => { throw new Error("no KWin"); },
    write: () => {},
    log: (message) => logs.push(message),
  });
  assert.equal(await failing.ensure(area), false);
  assert.equal(failing.status(), "failed");
  assert.equal(await failing.ensure(area), false);
  assert.equal(logs.filter((line) => line.includes("failed")).length, 1);
});

test("a non-KDE session never calls D-Bus", async () => {
  const calls = [];
  const positioner = createKwinHudPositioner({
    userData: tmpdir(),
    env: { XDG_CURRENT_DESKTOP: "GNOME" },
    session: "wayland",
    run: async (file) => { calls.push(file); return { stdout: "" }; },
    write: () => {},
  });
  assert.equal(positioner.supported, false);
  assert.equal(await positioner.ensure(area), false);
  assert.deepEqual(calls, []);
});
