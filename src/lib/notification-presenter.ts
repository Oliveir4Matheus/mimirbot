import type { NotificationLogEntry } from "../../shared/notification";
import { showNotification, type NotificationTarget } from "./notify";

export type NotificationSurface = "hud" | "os";

/** One event, one surface: a visible HUD takes the notification instead of the OS banner. */
export function notificationSurface(hudVisible: boolean): NotificationSurface {
  return hudVisible ? "hud" : "os";
}

export function hudIsShowing(): boolean {
  try {
    return window.ogb?.hud?.visible() === true;
  } catch {
    return false;
  }
}

/**
 * The renderer's only notification emitter. The HUD never calls this; it only
 * receives the snapshot that follows the feed update.
 */
export function presentNotification(
  entry: NotificationLogEntry,
  onOpen: (target: NotificationTarget) => void,
  avatarUrl: string | null | undefined,
  visibleThreadId: string | null,
): NotificationSurface {
  const surface = notificationSurface(hudIsShowing());
  if (surface === "os") showNotification(entry, onOpen, avatarUrl, visibleThreadId);
  return surface;
}
