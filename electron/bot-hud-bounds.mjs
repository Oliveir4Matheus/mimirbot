/** Geometry for the frameless HUD strip. Pure so the multi-monitor and DPI cases are testable. */

export const HUD_RAIL_WIDTH = 64;
export const HUD_DOCK_WIDTH = 360;
export const HUD_CONVERSATION_WIDTH = 420;
export const HUD_MARGIN = 8;
export const HUD_MAX_HEIGHT = 760;
export const HUD_MIN_CONVERSATION_HEIGHT = 320;
export const HUD_CONVERSATION_RATIO = 0.6;

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

/**
 * Places the window against one edge of a display's work area. Bounds are DIP.
 * A display smaller than the requested surface shrinks the window instead of
 * producing negative geometry.
 */
export function resolveHudBounds({ workArea, width, height, edge = "right", margin = HUD_MARGIN, anchor = "center" }) {
  const usableWidth = Math.max(0, workArea.width - margin * 2);
  const usableHeight = Math.max(0, workArea.height - margin * 2);
  const fittedWidth = clamp(Math.round(width), 1, usableWidth || 1);
  const fittedHeight = clamp(Math.round(height), 1, usableHeight || 1);
  const x = edge === "left"
    ? workArea.x + margin
    : workArea.x + workArea.width - fittedWidth - margin;
  const y = anchor === "bottom"
    ? workArea.y + workArea.height - fittedHeight - margin
    : workArea.y + Math.max(margin, Math.round((workArea.height - fittedHeight) / 2));
  return { x: Math.round(x), y: Math.round(y), width: fittedWidth, height: fittedHeight };
}

/** 60% of the display's work area, with a floor that still fits the composer. */
export function hudConversationHeight(workArea, ratio = HUD_CONVERSATION_RATIO) {
  const usable = Math.max(0, workArea.height - HUD_MARGIN * 2);
  return Math.min(usable || 1, Math.max(HUD_MIN_CONVERSATION_HEIGHT, Math.round(workArea.height * ratio)));
}

/**
 * Tight bounds for the surfaces the HUD currently shows. Linux and Wayland
 * cannot forward mouse events through a transparent window, so the window
 * itself is as small as the open surfaces.
 */
export function hudSurfaceBounds({ workArea, railWidth = HUD_RAIL_WIDTH, dock = false, preview = false, conversation = false, edge = "right", margin = HUD_MARGIN }) {
  const conversationWidth = HUD_CONVERSATION_WIDTH + railWidth;
  const panelWidth = HUD_DOCK_WIDTH + railWidth;
  const width = conversation ? conversationWidth : dock || preview ? panelWidth : railWidth;
  const height = conversation
    ? hudConversationHeight(workArea)
    : Math.min(HUD_MAX_HEIGHT, Math.max(0, workArea.height - margin * 2));
  return resolveHudBounds({ workArea, width, height, edge, margin, anchor: conversation ? "bottom" : "center" });
}

/** Electron reports tracks/display ids as numbers; clamp a persisted id to one display. */
export function pickHudDisplay(displays, primaryId, preferredId = null) {
  if (!Array.isArray(displays) || displays.length === 0) return null;
  const preferred = preferredId === null ? null : displays.find((display) => display.id === preferredId);
  if (preferred) return preferred;
  return displays.find((display) => display.id === primaryId) ?? displays[0] ?? null;
}
