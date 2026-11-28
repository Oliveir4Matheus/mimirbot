/** Captures a display for the HUD; the main process owns the screen permission. */

export class HudCaptureError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "HudCaptureError";
    this.code = code;
  }
}

/**
 * Electron only exposes `display_id` where the platform allows matching a
 * source to a display. A portal may return one anonymous source; using it is
 * the documented Wayland fallback, and the caller is told to crop locally.
 */
export function chooseCaptureSource(sources, displayId) {
  const list = Array.isArray(sources) ? sources : [];
  const wanted = displayId === null || displayId === undefined ? null : String(displayId);
  const exact = wanted === null ? null : list.find((source) => String(source.display_id ?? "") === wanted) ?? null;
  if (exact) return { source: exact, exact: true };
  if (list.length === 1) return { source: list[0], exact: false };
  return { source: list[0] ?? null, exact: false };
}

export async function captureDisplay({ desktopCapturer, display, wait = null }) {
  if (!desktopCapturer || typeof desktopCapturer.getSources !== "function") {
    throw new HudCaptureError("unavailable", "Screen capture is not available in this session.");
  }
  if (wait) await wait;
  const scaleFactor = display?.scaleFactor || 1;
  const width = Math.max(1, Math.round((display?.size?.width ?? display?.bounds?.width ?? 1920) * scaleFactor));
  const height = Math.max(1, Math.round((display?.size?.height ?? display?.bounds?.height ?? 1080) * scaleFactor));
  let sources;
  try {
    sources = await desktopCapturer.getSources({
      types: ["screen"],
      thumbnailSize: { width, height },
      fetchWindowIcons: false,
    });
  } catch (error) {
    throw new HudCaptureError("permission", `The screen could not be captured: ${error?.message ?? "permission denied"}`);
  }
  const { source, exact } = chooseCaptureSource(sources, display?.id);
  if (!source) throw new HudCaptureError("empty", "No display was offered for capture.");
  const thumbnail = source.thumbnail;
  if (!thumbnail || thumbnail.isEmpty?.()) {
    throw new HudCaptureError("empty", "The display returned an empty frame.");
  }
  return {
    dataUrl: thumbnail.toDataURL(),
    width: thumbnail.getSize?.().width ?? width,
    height: thumbnail.getSize?.().height ?? height,
    displayName: source.name || "Display",
    mode: "screen",
    fellBackToFullScreen: !exact,
  };
}

/**
 * Both MimirBot windows stay out of the frame: the HUD and the main window are
 * hidden before the compositor is read, then restored without taking focus.
 */
export async function captureWithHudAndMainHidden({ hud, mainWindow, capture, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), delayMs = 120 }) {
  const mainVisible = Boolean(mainWindow && !mainWindow.isDestroyed?.() && mainWindow.isVisible?.());
  if (mainVisible) mainWindow.hide?.();
  hud.hideForCapture();
  try {
    await wait(delayMs);
    return await capture();
  } finally {
    hud.restoreAfterCapture();
    if (mainVisible) {
      if (typeof mainWindow.showInactive === "function") mainWindow.showInactive();
      else mainWindow.show?.();
    }
  }
}
