import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { desktopCapabilities } = require("./capabilities.cjs");

test("a remote server's page is told this computer offers no screen, voice or local control", () => {
  const local = desktopCapabilities({ platform: "darwin", env: {}, packaged: true, localConnection: { status: "ready", enabled: true } });
  const remote = desktopCapabilities({ platform: "darwin", env: {}, packaged: true, localConnection: { status: "ready", enabled: true }, remote: true });
  assert.equal(local.remote, false);
  assert.equal(local.screenPreview.available, true);
  assert.equal(remote.remote, true);
  assert.deepEqual(remote.screenPreview, { available: false, interaction: "none", reasonCode: "remote-server" });
  assert.equal(remote.dictation.available, false);
  assert.equal(remote.dictation.reasonCode, "remote-server");
  assert.equal(remote.localComputer.available, false);
  assert.equal(remote.localComputer.enabled, false);
  assert.equal(remote.localComputer.reasonCode, "remote-server");
  assert.equal(remote.host.platform, "darwin");
  assert.equal(remote.host.homeDir, "");
  assert.notEqual(local.host.homeDir, "");
});

test("a Wayland session with XWayland is forced to X11 so the HUD can pin to the edge", () => {
  const { forceX11ForHud } = require("./capabilities.cjs");
  const wayland = { XDG_SESSION_TYPE: "wayland", DISPLAY: ":0", WAYLAND_DISPLAY: "wayland-0" };
  assert.equal(forceX11ForHud("linux", wayland, []), true);
  assert.equal(forceX11ForHud("linux", { XDG_SESSION_TYPE: "wayland", WAYLAND_DISPLAY: "wayland-0" }, []), false);
  assert.equal(forceX11ForHud("linux", { ...wayland, ELECTRON_OZONE_PLATFORM_HINT: "wayland" }, []), false);
  assert.equal(forceX11ForHud("linux", wayland, ["--ozone-platform=wayland"]), false);
  assert.equal(forceX11ForHud("linux", { XDG_SESSION_TYPE: "x11", DISPLAY: ":0" }, []), false);
  const forced = desktopCapabilities({ platform: "linux", env: wayland, ozonePlatform: "x11" });
  assert.equal(forced.botHud.session, "x11");
  assert.equal(forced.botHud.edgePinned, true);
});

test("the HUD capability separates X11, Wayland and headless without promising an edge on Wayland", () => {
  const x11 = desktopCapabilities({ platform: "linux", env: { XDG_SESSION_TYPE: "x11" } });
  assert.deepEqual(x11.botHud, { available: true, session: "x11", edgePinned: true, capture: "direct" });
  const wayland = desktopCapabilities({ platform: "linux", env: { WAYLAND_DISPLAY: "wayland-0" } });
  assert.deepEqual(wayland.botHud, { available: true, session: "wayland", edgePinned: false, capture: "portal" });
  const headless = desktopCapabilities({ platform: "linux", env: {} });
  assert.equal(headless.botHud.available, false);
  assert.equal(headless.botHud.capture, "none");
  const windows = desktopCapabilities({ platform: "win32", env: {} });
  assert.deepEqual(windows.botHud, { available: true, session: "unknown", edgePinned: true, capture: "direct" });
  const remote = desktopCapabilities({ platform: "linux", env: { XDG_SESSION_TYPE: "x11" }, remote: true });
  assert.equal(remote.botHud.available, false);
  assert.equal(remote.botHud.edgePinned, false);
});

test("XWayland with both display variables is treated as X11 unless Electron's backend says otherwise", () => {
  const require = createRequire(import.meta.url);
  const { hudSession } = require("./capabilities.cjs");
  const both = { DISPLAY: ":0", WAYLAND_DISPLAY: "wayland-0" };
  assert.equal(hudSession("linux", both), "x11");
  assert.equal(hudSession("linux", { ...both, XDG_SESSION_TYPE: "x11" }), "x11");
  assert.equal(hudSession("linux", { ...both, XDG_SESSION_TYPE: "wayland" }), "wayland");
  assert.equal(hudSession("linux", both, "wayland"), "wayland");
  assert.equal(hudSession("linux", { ...both, XDG_SESSION_TYPE: "wayland" }, "x11"), "x11");
  assert.equal(hudSession("linux", { WAYLAND_DISPLAY: "wayland-0" }), "wayland");
  const xwayland = desktopCapabilities({ platform: "linux", env: both });
  assert.equal(xwayland.host.session, "wayland");
  assert.equal(xwayland.botHud.session, "x11");
  assert.equal(xwayland.botHud.edgePinned, true);
});
