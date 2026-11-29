/** Global shortcuts for the HUD; a refused accelerator is reported, never assumed. */

export const HUD_ACCELERATOR = "CommandOrControl+Alt+M";
export const HUD_CAPTURE_ACCELERATOR = "CommandOrControl+Alt+H";
export const HUD_ACCELERATOR_FALLBACK = "CommandOrControl+Alt+B";

/**
 * Registers the show/hide shortcut, then the documented fallback. Returns the
 * accelerator actually registered so the menu can show it and the HUD can say
 * when the OS refused both.
 */
export function registerHudShortcut({ globalShortcut, onToggle, accelerator = HUD_ACCELERATOR, fallback = HUD_ACCELERATOR_FALLBACK } = {}) {
  if (!globalShortcut || typeof globalShortcut.register !== "function") {
    return { ok: false, accelerator: null, fallbackUsed: false, reason: "unavailable" };
  }
  const attempt = (candidate) => {
    try {
      return globalShortcut.register(candidate, onToggle) !== false;
    } catch {
      return false;
    }
  };
  if (attempt(accelerator)) return { ok: true, accelerator, fallbackUsed: false, reason: null };
  if (fallback && fallback !== accelerator && attempt(fallback)) {
    return { ok: true, accelerator: fallback, fallbackUsed: true, reason: "conflict" };
  }
  return { ok: false, accelerator: null, fallbackUsed: false, reason: "conflict" };
}

export function unregisterHudShortcuts(globalShortcut, accelerators) {
  if (!globalShortcut || typeof globalShortcut.unregister !== "function") return;
  for (const accelerator of accelerators ?? []) {
    if (!accelerator) continue;
    try {
      globalShortcut.unregister(accelerator);
    } catch {
      // A shortcut the OS already dropped is still gone.
    }
  }
}
