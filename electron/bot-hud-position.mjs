import { execFile as execFileCallback } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

import { HUD_MARGIN } from "./bot-hud-bounds.mjs";

/** KWin's scripting service, the only place a Wayland client can ask for a placement. */
const KWIN_SERVICE = "org.kde.KWin";
const KWIN_PATH = "/Scripting";
const KWIN_INTERFACE = "org.kde.kwin.Scripting";
const SCRIPT_NAME = "mimirbot-bot-hud";
const SCRIPT_FILE = "bot-hud-kwin.js";
export const HUD_WINDOW_TITLE = "MimirBot HUD";

const runFile = promisify(execFileCallback);

/**
 * The requested top-left for a HUD window. Serialized into the KWin script, so
 * it must stay free of imports and of names from this module.
 */
export function hudKwinTarget(width, height, anchor, right, top, workHeight, margin) {
  var x = Math.round(right - width - margin);
  var y = anchor === "bottom"
    ? Math.round(top + workHeight - height - margin)
    : Math.round(top + Math.max(margin, (workHeight - height) / 2));
  return { x: x, y: y };
}

/** True only for a KDE Wayland session, where KWin's scripting service positions top-level windows. */
export function kwinHudSupported({ platform = process.platform, env = process.env, session } = {}) {
  if (platform !== "linux") return false;
  if (session !== undefined && session !== "wayland") return false;
  if (env.KDE_FULL_SESSION === "true") return true;
  const desktop = `${env.XDG_CURRENT_DESKTOP ?? ""}:${env.XDG_SESSION_DESKTOP ?? ""}`.toLowerCase();
  return desktop.includes("kde") || desktop.includes("plasma");
}

/**
 * The script KWin runs. It matches the title and the app's PID because Wayland
 * gives no per-window class: the HUD window keeps its title through the
 * page-title guard.
 */
export function hudKwinScript({ title = HUD_WINDOW_TITLE, pid = 0, right, top, workHeight, margin = HUD_MARGIN, anchor = "center", overlay = false }) {
  return `var mimirbotHudTitle = ${JSON.stringify(title)};
var mimirbotHudPid = ${Number.isInteger(pid) ? pid : 0};
var mimirbotHudRight = ${Math.round(right)};
var mimirbotHudTop = ${Math.round(top)};
var mimirbotHudWorkHeight = ${Math.round(workHeight)};
var mimirbotHudMargin = ${Math.round(margin)};
var mimirbotHudAnchor = ${JSON.stringify(anchor === "bottom" ? "bottom" : "center")};
var mimirbotHudOverlay = ${overlay ? "true" : "false"};
var mimirbotHudWatched = [];

${hudKwinTarget.toString()}

function mimirbotHudPlace(window) {
  if (!window || window.caption !== mimirbotHudTitle || window.fullScreen || window.minimized) {
    return;
  }
  var geometry = window.frameGeometry;
  if (geometry.height >= mimirbotHudWorkHeight - 1) {
    return;
  }
  var target = hudKwinTarget(geometry.width, geometry.height, mimirbotHudAnchor, mimirbotHudRight, mimirbotHudTop, mimirbotHudWorkHeight, mimirbotHudMargin);
  if (geometry.x !== target.x || geometry.y !== target.y) {
    window.frameGeometry = { x: target.x, y: target.y, width: geometry.width, height: geometry.height };
  }
}

function mimirbotHudWatch(window) {
  if (!window || window.caption !== mimirbotHudTitle || window.pid !== mimirbotHudPid) {
    return;
  }
  window.keepAbove = true;
  window.skipTaskbar = true;
  window.skipSwitcher = true;
  window.skipPager = true;
  window.onAllDesktops = true;
  window.noBorder = true;
  if (mimirbotHudOverlay) {
    window.fullScreen = true;
    return;
  }
  if (window.fullScreen) {
    window.fullScreen = false;
  }
  if (mimirbotHudWatched.indexOf(window) >= 0) {
    mimirbotHudPlace(window);
    return;
  }
  mimirbotHudWatched.push(window);
  window.frameGeometryChanged.connect(function () { mimirbotHudPlace(window); });
  window.fullScreenChanged.connect(function () { mimirbotHudPlace(window); });
  mimirbotHudPlace(window);
}

workspace.windowAdded.connect(mimirbotHudWatch);
var mimirbotHudWindows = workspace.windowList();
for (var mimirbotHudIndex = 0; mimirbotHudIndex < mimirbotHudWindows.length; mimirbotHudIndex += 1) {
  mimirbotHudWatch(mimirbotHudWindows[mimirbotHudIndex]);
}
`;
}

function intResult(stdout) {
  const match = String(stdout ?? "").match(/-?\d+/);
  return match ? Number(match[0]) : 0;
}

function calls() {
  return [
    {
      name: "busctl",
      args: (method, signature, values) => ["--user", "call", KWIN_SERVICE, KWIN_PATH, KWIN_INTERFACE, method, ...(signature ? [signature, ...values] : [])],
    },
    {
      name: "gdbus",
      args: (method, _signature, values) => ["call", "--session", "--dest", KWIN_SERVICE, "--object-path", KWIN_PATH, "--method", `${KWIN_INTERFACE}.${method}`, ...values],
    },
    {
      name: "qdbus6",
      args: (method, _signature, values) => [KWIN_SERVICE, KWIN_PATH, `${KWIN_INTERFACE}.${method}`, ...values],
    },
    {
      name: "qdbus",
      args: (method, _signature, values) => [KWIN_SERVICE, KWIN_PATH, `${KWIN_INTERFACE}.${method}`, ...values],
    },
  ];
}

/**
 * Places the HUD through KWin scripting: no XWayland, no full-screen surface,
 * and no global pointer polling. Clicks outside the tight window keep going to
 * the desktop because the window never covers it.
 */
export function createKwinHudPositioner({
  userData,
  env = process.env,
  platform = process.platform,
  session,
  pid = process.pid,
  log = () => {},
  run = runFile,
  write = writeFileSync,
} = {}) {
  const supported = kwinHudSupported({ platform, env, session });
  const scriptPath = userData ? join(userData, SCRIPT_FILE) : null;
  const runners = calls();
  let runnerIndex = 0;
  let wired = Boolean(scriptPath);
  let status = supported ? "idle" : "unsupported";
  let desired = null;
  let queue = Promise.resolve(true);
  let stopped = false;
  let written = "";
  let currentKey = null;
  let warned = false;

  function warnOnce(error) {
    if (warned) return;
    warned = true;
    log(`bot hud KWin placement failed: ${error?.message ?? error}`);
  }

  async function call(method, signature, values = []) {
    let lastError = null;
    for (let index = runnerIndex; index < runners.length; index += 1) {
      const runner = runners[index];
      try {
        const result = await run(runner.name, runner.args(method, signature, values));
        runnerIndex = index;
        return result?.stdout ?? "";
      } catch (error) {
        lastError = error;
        if (error?.code !== "ENOENT") break;
      }
    }
    throw lastError ?? new Error(`No D-Bus client could call ${method}.`);
  }

  async function isLoaded() {
    const stdout = await call("isScriptLoaded", "s", [SCRIPT_NAME]);
    return /\btrue\b/.test(String(stdout));
  }

  async function unload() {
    try {
      await call("unloadScript", "s", [SCRIPT_NAME]);
    } catch {}
  }

  async function load(target) {
    const script = hudKwinScript(target);
    if (script !== written) {
      mkdirSync(dirname(scriptPath), { recursive: true });
      write(scriptPath, script, { mode: 0o600 });
      written = script;
    }
    if (await isLoaded()) await unload();
    const result = await call("loadScript", "ss", [scriptPath, SCRIPT_NAME]);
    if (intResult(result) < 0) throw new Error("KWin refused the HUD script.");
    await call("start", "", []);
  }

  async function apply(target, check) {
    if (stopped || !target) return false;
    if (desired?.key !== target.key) return status === "active";
    try {
      if (check && status === "active" && currentKey === target.key) {
        if (await isLoaded()) return true;
        status = "idle";
        currentKey = null;
      }
      if (status === "active" && currentKey === target.key && !check) return true;
      if (desired?.key !== target.key) return status === "active";
      await load(target);
      if (desired?.key !== target.key) return status === "active";
      status = "active";
      currentKey = target.key;
      return true;
    } catch (error) {
      status = "failed";
      currentKey = null;
      warnOnce(error);
      return false;
    }
  }

  function request(workArea, anchor, check, overlay = false) {
    if (!supported || !wired) return Promise.resolve(false);
    const target = {
      pid: Number.isInteger(pid) ? pid : 0,
      right: Math.round(workArea.x + workArea.width),
      top: Math.round(workArea.y),
      workHeight: Math.round(workArea.height),
      margin: HUD_MARGIN,
      anchor: anchor === "bottom" ? "bottom" : "center",
      overlay: overlay === true,
    };
    target.key = `${target.overlay ? "overlay" : target.anchor}:${target.right}:${target.top}:${target.workHeight}:${target.margin}:${target.pid}`;
    desired = target;
    queue = queue.catch(() => false).then(() => apply(target, check));
    return queue;
  }

  return {
    supported,
    status: () => status,
    scriptPath: () => scriptPath,
    ensure: (workArea, anchor = "center") => request(workArea, anchor, true, false),
    pin: (workArea, anchor = "center") => {
      void request(workArea, anchor, false, false);
    },
    overlay: (workArea, open, anchor = "center") => request(workArea, anchor, false, open === true),
    stop() {
      if (stopped) return;
      stopped = true;
      desired = null;
      if (!supported || !wired) return;
      void unload().catch(() => {});
    },
  };
}
