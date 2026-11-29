import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Check, X } from "lucide-react";

import { t } from "@/lib/i18n";
import { HUD_MIN_CAPTURE_PX, type HudCaptureResult } from "../../shared/bot-hud";

export interface CaptureSelection {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Clamps a drag to the screenshot and converts CSS pixels to image pixels. */
export function normalizeCaptureSelection(start: { x: number; y: number }, end: { x: number; y: number }, bounds: { width: number; height: number }): CaptureSelection {
  const x = Math.min(start.x, end.x);
  const y = Math.min(start.y, end.y);
  const width = Math.abs(end.x - start.x);
  const height = Math.abs(end.y - start.y);
  return {
    x: Math.max(0, Math.min(x, bounds.width)),
    y: Math.max(0, Math.min(y, bounds.height)),
    width: Math.max(0, Math.min(width, bounds.width - Math.max(0, x))),
    height: Math.max(0, Math.min(height, bounds.height - Math.max(0, y))),
  };
}

export function captureSelectionPixels(selection: CaptureSelection, scale: number): CaptureSelection {
  return {
    x: Math.round(selection.x * scale),
    y: Math.round(selection.y * scale),
    width: Math.round(selection.width * scale),
    height: Math.round(selection.height * scale),
  };
}

export function usableCaptureSelection(selection: CaptureSelection, minimum = HUD_MIN_CAPTURE_PX): boolean {
  return selection.width >= minimum && selection.height >= minimum;
}

export async function cropCapture(dataUrl: string, selection: CaptureSelection, scale: number): Promise<{ dataUrl: string; width: number; height: number } | null> {
  const pixels = captureSelectionPixels(selection, scale);
  if (pixels.width <= 0 || pixels.height <= 0) return null;
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = pixels.width;
  canvas.height = pixels.height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(image, pixels.x, pixels.y, pixels.width, pixels.height, 0, 0, pixels.width, pixels.height);
  return { dataUrl: canvas.toDataURL("image/png"), width: pixels.width, height: pixels.height };
}

export function HudCaptureOverlay({
  shot,
  mode,
  onConfirm,
  onCancel,
}: {
  shot: HudCaptureResult;
  mode: "area" | "screen";
  onConfirm: (result: { dataUrl: string; width: number; height: number }) => void;
  onCancel: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [start, setStart] = useState<{ x: number; y: number } | null>(null);
  const [end, setEnd] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [settled, setSettled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const measure = () => {
      const rect = rootRef.current?.getBoundingClientRect();
      if (!rect) return;
      setSize({ width: rect.width, height: rect.height });
      setScale(shot.width / Math.max(1, rect.width));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [shot.width]);

  const selection = useMemo(() => {
    if (mode === "screen" || !start || !end) return null;
    return normalizeCaptureSelection(start, end, size);
  }, [end, mode, size, start]);

  const confirm = useCallback(async () => {
    if (busy) return;
    if (mode === "screen") {
      onConfirm({ dataUrl: shot.dataUrl, width: shot.width, height: shot.height });
      return;
    }
    if (!selection || !usableCaptureSelection(selection)) return;
    setBusy(true);
    setFailed(false);
    try {
      const cropped = await cropCapture(shot.dataUrl, selection, scale);
      if (cropped) onConfirm(cropped);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, [busy, mode, onConfirm, scale, selection, shot]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
      }
      if (event.key === "Enter") {
        event.preventDefault();
        void confirm();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirm, onCancel]);

  const pointer = (event: ReactPointerEvent) => {
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  return (
    <div
      ref={rootRef}
      data-hud-surface
      role="dialog"
      aria-modal="true"
      aria-label={mode === "area" ? t("hud.capture.selectArea") : t("hud.capture.fullScreen")}
      className="fixed inset-0 z-50 select-none bg-black/10"
      style={{ cursor: mode === "area" ? "crosshair" : "default" }}
      onPointerDown={(event) => {
        if (mode !== "area" || busy) return;
        if (event.target instanceof Element && event.target.closest("button")) return;
        const point = pointer(event);
        if (settled) {
          setStart(point);
          setEnd(point);
          setSettled(false);
          setDragging(true);
          event.currentTarget.setPointerCapture?.(event.pointerId);
          return;
        }
        if (start) {
          setEnd(point);
          setSettled(true);
          setDragging(false);
          return;
        }
        setStart(point);
        setEnd(point);
        setSettled(false);
        setDragging(true);
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (mode !== "area" || !start || settled) return;
        setEnd(pointer(event));
      }}
      onPointerUp={(event) => {
        if (!dragging) return;
        setDragging(false);
        if (!start) return;
        const point = pointer(event);
        if (usableCaptureSelection(normalizeCaptureSelection(start, point, size))) {
          setEnd(point);
          setSettled(true);
        } else {
          setEnd(start);
        }
      }}
      onPointerCancel={() => setDragging(false)}
    >
      <img src={shot.dataUrl} alt={t("hud.capture.previewAlt", { name: shot.displayName })} draggable={false} className="pointer-events-none absolute inset-0 size-full object-fill" />
      {selection && (
        <div
          className="pointer-events-none absolute border-2 border-accent bg-transparent"
          style={{
            left: selection.x,
            top: selection.y,
            width: selection.width,
            height: selection.height,
            boxShadow: "0 0 0 9999px rgba(0,0,0,0.45)",
          }}
        >
          <span className="absolute -top-6 left-0 rounded bg-accent px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-accent-ink">
            {Math.round(selection.width * scale)} × {Math.round(selection.height * scale)}
          </span>
        </div>
      )}
      {mode === "screen" && <div className="pointer-events-none absolute inset-0 bg-accent/10 ring-2 ring-inset ring-accent/70" />}
      <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-hairline/60 bg-card/95 px-2.5 py-2 shadow-xl backdrop-blur">
        <span className="px-1 text-[11.5px] text-ink-secondary">
          {failed ? t("hud.capture.failed") : mode === "screen"
            ? t("hud.capture.fullSize", { width: shot.width, height: shot.height })
            : t("hud.capture.hint")}
        </span>
        <button
          type="button"
          onClick={() => void confirm()}
          disabled={busy || (mode === "area" && (!selection || !usableCaptureSelection(selection)))}
          className="flex items-center gap-1 rounded-md bg-accent px-2.5 py-1.5 text-[11.5px] font-medium text-accent-ink disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <Check size={13} /> {t("hud.capture.confirm")}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="flex items-center gap-1 rounded-md border border-hairline/60 px-2.5 py-1.5 text-[11.5px] text-ink hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
        >
          <X size={13} /> {t("hud.capture.cancel")}
        </button>
      </div>
      <p className="absolute top-3 left-1/2 -translate-x-1/2 rounded-md bg-card/90 px-2.5 py-1 text-[11px] text-ink-secondary shadow">
        {shot.fellBackToFullScreen ? t("hud.capture.wayland") : t("hud.capture.display", { name: shot.displayName })}
      </p>
    </div>
  );
}
