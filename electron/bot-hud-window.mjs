import { hudSurfaceBounds } from "./bot-hud-bounds.mjs";

const HUD_URL_PATH = "/hud.html";

/**
 * Owns the HUD BrowserWindow: flags, bounds, visibility and the IPC targets.
 * It never loads a remote page and never takes a navigation from the page.
 */
export function createBotHudWindow({
  BrowserWindow,
  screen,
  rendererOrigin,
  preloadPath,
  platform = process.platform,
  additionalArguments = [],
  session = "x11",
  backgroundThrottling = true,
  monitor = () => "primary",
  mainBounds = () => null,
  log = () => {},
}) {
  const listeners = new Set();
  const state = {
    win: null,
    visible: false,
    snapshot: null,
    surfaces: { dock: false, preview: false, conversation: false },
    suppressedBy: null,
    shortcut: null,
    warnedPositioning: false,
  };

  const emitVisibility = () => {
    for (const listener of listeners) {
      try {
        listener(state.visible);
      } catch (error) {
        log(`bot hud visibility listener failed: ${error?.message ?? error}`);
      }
    }
  };

  const origin = (() => {
    try {
      return new URL(rendererOrigin).origin;
    } catch {
      return null;
    }
  })();

  function display() {
    try {
      const mode = monitor();
      const displays = screen.getAllDisplays?.() ?? [];
      const primary = screen.getPrimaryDisplay?.() ?? displays[0] ?? { workArea: { x: 0, y: 0, width: 1920, height: 1080 } };
      if (mode === "follow") {
        const bounds = mainBounds();
        if (bounds && typeof screen.getDisplayMatching === "function") return screen.getDisplayMatching(bounds);
      }
      if (typeof mode === "string" && mode.startsWith("display:")) {
        const id = Number(mode.slice("display:".length));
        return displays.find((candidate) => candidate.id === id) ?? primary;
      }
      return primary;
    } catch {
      return null;
    }
  }

  function bounds() {
    const current = display();
    const workArea = current?.workArea ?? { x: 0, y: 0, width: 1920, height: 1080 };
    return hudSurfaceBounds({
      workArea,
      dock: state.surfaces.dock,
      preview: state.surfaces.preview,
      conversation: state.surfaces.conversation,
    });
  }

  function send(channel, payload) {
    if (!state.win || state.win.isDestroyed?.()) return false;
    try {
      state.win.webContents.send(channel, payload);
      return true;
    } catch (error) {
      log(`bot hud send ${channel} failed: ${error?.message ?? error}`);
      return false;
    }
  }

  function applyBounds() {
    if (!state.win || state.win.isDestroyed?.()) return;
    const next = bounds();
    try {
      // Wayland compositors may ignore a top-level's position; keep the size and let them place the panel.
      if (session === "wayland") state.win.setSize?.(next.width, next.height);
      else state.win.setBounds(next);
    } catch (error) {
      log(`bot hud bounds failed: ${error?.message ?? error}`);
      if (!state.warnedPositioning) {
        state.warnedPositioning = true;
        send("hud:warning", { code: "positioning" });
      }
    }
  }

  function ensure() {
    if (state.win && !state.win.isDestroyed?.()) return state.win;
    if (!origin) throw new Error("The HUD needs a local renderer origin.");
    const win = new BrowserWindow({
      ...bounds(),
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      focusable: true,
      acceptFirstMouse: true,
      title: "MimirBot HUD",
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        preload: preloadPath,
        backgroundThrottling,
        additionalArguments,
      },
    });
    state.win = win;
    try {
      win.setAlwaysOnTop(true, "floating");
    } catch {}
    try {
      win.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: false });
    } catch {}
    try {
      win.setSkipTaskbar?.(true);
    } catch {}
    win.webContents?.setWindowOpenHandler?.(() => ({ action: "deny" }));
    const guard = (event, url) => {
      let target = null;
      try {
        target = new URL(url).origin;
      } catch {}
      if (target && target === origin) return;
      event.preventDefault?.();
      log("bot hud blocked navigation to a foreign origin");
    };
    win.webContents?.on?.("will-navigate", guard);
    win.webContents?.on?.("will-redirect", guard);
    win.webContents?.on?.("will-frame-navigate", (details) => {
      if (details?.isMainFrame === false) details.preventDefault?.();
    });
    win.webContents?.on?.("did-finish-load", () => {
      if (state.warnedPositioning) send("hud:warning", { code: "positioning" });
    });
    win.on?.("closed", () => {
      if (state.win !== win) return;
      state.win = null;
      state.visible = false;
      emitVisibility();
    });
    win.on?.("hide", () => {
      if (state.win !== win || !state.visible) return;
      state.visible = false;
      emitVisibility();
    });
    win.on?.("show", () => {
      if (state.win !== win || state.visible) return;
      state.visible = true;
      emitVisibility();
    });
    try {
      win.setSkipTaskbar?.(true);
    } catch {}
    void Promise.resolve(win.loadURL(`${origin}${HUD_URL_PATH}`)).catch((error) => {
      log(`bot hud load failed: ${error?.message ?? error}`);
    });
    return win;
  }

  function show({ focus = false } = {}) {
    const win = ensure();
    applyBounds();
    try {
      win.setSkipTaskbar?.(true);
    } catch {}
    if (focus) {
      win.show();
      win.focus?.();
    } else {
      win.showInactive();
    }
    if (!state.visible) {
      state.visible = true;
      emitVisibility();
    }
  }

  function hide() {
    if (!state.win || state.win.isDestroyed?.()) return;
    try {
      state.win.hide();
    } catch (error) {
      log(`bot hud hide failed: ${error?.message ?? error}`);
    }
    if (state.visible) {
      state.visible = false;
      emitVisibility();
    }
  }

  return {
    ensure,
    show,
    hide,
    toggle(visible) {
      const next = visible ?? !state.visible;
      if (next) show({ focus: true });
      else hide();
      return state.visible;
    },
    isVisible: () => state.visible,
    snapshot: () => state.snapshot,
    publish(snapshot) {
      state.snapshot = snapshot;
      return send("hud:state", snapshot);
    },
    send,
    sendThread(tail) {
      return send("hud:thread", tail);
    },
    setSurfaces(surfaces) {
      state.surfaces = {
        dock: surfaces?.dock === true,
        preview: surfaces?.preview === true,
        conversation: surfaces?.conversation === true,
      };
      if (state.visible) applyBounds();
    },
    /** The capture selector covers the whole display; the normal tight bounds return afterwards. */
    setOverlay(open) {
      if (!state.win || state.win.isDestroyed?.()) return;
      if (open !== true) {
        if (session === "wayland") {
          try {
            state.win.once?.("leave-full-screen", () => applyBounds());
            state.win.setFullScreen?.(false);
          } catch (error) {
            log(`bot hud overlay restore failed: ${error?.message ?? error}`);
          }
          setTimeout(() => applyBounds(), 300);
          return;
        }
        applyBounds();
        return;
      }
      const current = display();
      if (!current) return;
      try {
        if (session === "wayland") {
          state.win.show?.();
          state.win.focus?.();
          state.win.setFullScreen?.(true);
        } else {
          state.win.setBounds(current.bounds);
        }
      } catch (error) {
        log(`bot hud overlay bounds failed: ${error?.message ?? error}`);
      }
    },
    setClickThrough(enabled) {
      if (!state.win || state.win.isDestroyed?.()) return;
      if (platform !== "darwin" && platform !== "win32") return;
      try {
        state.win.setIgnoreMouseEvents?.(enabled === true, { forward: true });
      } catch (error) {
        log(`bot hud click-through failed: ${error?.message ?? error}`);
      }
    },
    applyBounds,
    /** Fullscreen, lock or screen sharing: hide without losing whether it was up. */
    suppress(reason) {
      if (!state.visible) return;
      state.suppressedBy = reason;
      hide();
    },
    restore(reason) {
      if (state.suppressedBy !== reason) return;
      state.suppressedBy = null;
      show({ focus: false });
    },
    hideForCapture() {
      this.suppress("capture");
    },
    restoreAfterCapture() {
      this.restore("capture");
    },
    onVisibility(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setShortcut(result) {
      state.shortcut = result;
      send("hud:shortcut", result);
    },
    shortcut: () => state.shortcut,
    destroy() {
      listeners.clear();
      if (!state.win || state.win.isDestroyed?.()) {
        state.win = null;
        return;
      }
      const win = state.win;
      state.win = null;
      state.visible = false;
      try {
        win.destroy();
      } catch {}
      emitVisibility();
    },
    bounds,
    display,
    contents: () => (state.win && !state.win.isDestroyed?.() ? state.win.webContents : null),
    window: () => (state.win && !state.win.isDestroyed?.() ? state.win : null),
  };
}
