import type { HudCaptureResult, HudIntent, HudSnapshot, HudThreadTail } from "../../shared/bot-hud";
import type { LocaleKey } from "@/locales";

export function hudBridge(): Window["ogbHud"] {
  return typeof window === "undefined" ? undefined : window.ogbHud;
}

export function hudSnapshotOrNull(value: unknown): HudSnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const snapshot = value as HudSnapshot;
  return snapshot.v === 1 && Array.isArray(snapshot.bots) && Array.isArray(snapshot.notifications) ? snapshot : null;
}

export function hudTailOrNull(value: unknown): HudThreadTail | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const tail = value as HudThreadTail;
  return typeof tail.threadId === "string" && Array.isArray(tail.messages) ? tail : null;
}

export function sendHudIntent(intent: HudIntent): void {
  hudBridge()?.intent(intent);
}

/** The capture failure the person sees, never a stack trace. */
export function captureFailureMessage(error: { code?: string; message?: string } | null | undefined): LocaleKey {
  switch (error?.code) {
    case "permission":
      return "hud.capture.permission";
    case "unavailable":
      return "hud.capture.unavailable";
    default:
      return "hud.capture.failed";
  }
}

export function isCaptureResult(value: unknown): value is HudCaptureResult {
  return Boolean(value) && typeof value === "object" &&
    typeof (value as HudCaptureResult).dataUrl === "string" &&
    (value as HudCaptureResult).dataUrl.startsWith("data:image/") &&
    typeof (value as HudCaptureResult).width === "number" &&
    typeof (value as HudCaptureResult).height === "number";
}
