import { hudSurfaceBounds } from "./bot-hud-bounds.mjs";
import { HUD_WINDOW_TITLE } from "./bot-hud-position.mjs";

const HUD_URL_PATH = "/hud.html";
const ALIVE_MS = 10_000;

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
  positioner = null,
  log = () => {},
}) {
  const listeners = new Set();
  const wayland = session === "wayland";
  const state = {
    win: null,
    visible: false,
    snapshot: null,
    surfaces: { dock: false, preview: false, conversation: false },
    suppressedBy: null,
    shortcut: null,
    positioner,
    warnedPositioning: false,
    overlayTimer: null,
    overlayOpen: false,
    aliveTimer: null,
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

  function workArea() {
    return display()?.workArea ?? { x: 0, y: 0, width: 1920, height: 1080 };
  }

  function anchor() {
    return "center";
  }

  function bounds() {
    return hudSurfaceBounds({
      workArea: workArea(),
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

  function warnPositioning() {
    if (state.warnedPositioning) return;
    state.warnedPositioning = true;
    send("hud:warning", { code: "positioning" });
  }

  function clearOverlayTimer() {
    if (state.overlayTimer) {
      clearTimeout(state.overlayTimer);
      state.overlayTimer = null;
    }
  }

  function startAlive() {
    stopAlive();
    // A Node timer keeps beating while the app window is minimized; the HUD's own renderer can be throttled.
    state.aliveTimer = setInterval(() => send("hud:alive"), ALIVE_MS);
    state.aliveTimer.unref?.();
  }

  function stopAlive() {
    if (!state.aliveTimer) return;
    clearInterval(state.aliveTimer);
    state.aliveTimer = null;
  }

  function applyBounds() {
    if (!state.win || state.win.isDestroyed?.()) return;
    // The capture selector owns the whole display; a pin here would shrink it back to the rail.
    if (wayland && state.overlayOpen) return;
    const next = bounds();
    try {
      // Wayland ignores a top-level position. KWin places the tight window through
      // its scripting service; other compositors keep the requested size only.
      if (wayland) {
        state.win.setSize?.(next.width, next.height);
        state.positioner?.pin(workArea(), anchor());
      } else {
        state.win.setBounds(next);
      }
    } catch (error) {
      log(`bot hud bounds failed: ${error?.message ?? error}`);
      warnPositioning();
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
      // Wayland enforces resizable through min/max size, which blocks the
      // conversation's shorter height; the app drives every size change.
      resizable: wayland,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      focusable: true,
      acceptFirstMouse: true,
      title: HUD_WINDOW_TITLE,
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
    win.on?.("page-title-updated", (event) => {
      event.preventDefault?.();
      try {
        win.setTitle?.(HUD_WINDOW_TITLE);
      } catch {}
    });
    win.webContents?.on?.("did-finish-load", () => {
      try {
        win.setTitle?.(HUD_WINDOW_TITLE);
      } catch {}
      if (state.warnedPositioning) send("hud:warning", { code: "positioning" });
    });
    win.on?.("closed", () => {
      if (state.win !== win) return;
      stopAlive();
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

  function reveal(focus) {
    const win = state.win;
    if (!win || win.isDestroyed?.()) return;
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
    startAlive();
  }

  function show({ focus = false } = {}) {
    const win = ensure();
    applyBounds();
    if (!wayland || !state.positioner) {
      reveal(focus);
      return;
    }
    const script = state.positioner.ensure(workArea(), anchor());
    if (state.visible) {
      void script.catch(() => {});
      reveal(focus);
      return;
    }
    state.visible = true;
    emitVisibility();
    void script.then((ok) => {
      if (!ok) warnPositioning();
      if (state.win !== win || !state.visible) return;
      reveal(focus);
    }).catch((error) => {
      log(`bot hud placement failed: ${error?.message ?? error}`);
      warnPositioning();
      if (state.win === win && state.visible) reveal(focus);
    });
  }

  function hide() {
    if (!state.win || state.win.isDestroyed?.()) return;
    clearOverlayTimer();
    stopAlive();
    if (state.overlayOpen && state.positioner) {
      state.overlayOpen = false;
      void state.positioner.overlay(workArea(), false, anchor());
    }
    if (wayland) {
      try {
        if (state.win.isFullScreen?.()) state.win.setFullScreen?.(false);
      } catch {}
      state.overlayTimer = setTimeout(() => {
        state.overlayTimer = null;
        try {
          state.win?.setFullScreenable?.(false);
        } catch {}
      }, 350);
    }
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
      const win = state.win;
      clearOverlayTimer();
      if (open !== true) {
        if (wayland) {
          const restore = () => {
            clearOverlayTimer();
            try {
              win.setFullScreenable?.(false);
            } catch {}
            applyBounds();
          };
          if (state.positioner) {
            state.overlayOpen = false;
            void state.positioner.overlay(workArea(), false, anchor());
          }
          try {
            win.once?.("leave-full-screen", restore);
            if (win.isFullScreen?.()) win.setFullScreen?.(false);
          } catch (error) {
            log(`bot hud overlay restore failed: ${error?.message ?? error}`);
          }
          state.overlayTimer = setTimeout(restore, 350);
          return;
        }
        applyBounds();
        return;
      }
      const current = display();
      if (!current) return;
      if (wayland && state.positioner) {
        state.overlayOpen = true;
        try {
          win.setFullScreenable?.(true);
          win.show?.();
          win.focus?.();
        } catch (error) {
          log(`bot hud overlay focus failed: ${error?.message ?? error}`);
        }
        void state.positioner.overlay(workArea(), true, anchor()).then((ok) => {
          if (ok) return;
          try {
            win.setFullScreen?.(true);
          } catch (error) {
            log(`bot hud overlay fallback failed: ${error?.message ?? error}`);
            warnPositioning();
          }
        });
        return;
      }
      try {
        if (wayland) {
          win.setFullScreenable?.(true);
          win.show?.();
          win.focus?.();
          win.setFullScreen?.(true);
        } else {
          win.setBounds(current.bounds);
        }
      } catch (error) {
        log(`bot hud overlay bounds failed: ${error?.message ?? error}`);
        warnPositioning();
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
      clearOverlayTimer();
      if (state.overlayOpen && state.positioner) {
        state.overlayOpen = false;
        void state.positioner.overlay(workArea(), false, anchor());
      }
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
