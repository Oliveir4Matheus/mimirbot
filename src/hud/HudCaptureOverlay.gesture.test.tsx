// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HudCaptureOverlay } from "./HudCaptureOverlay";

const rect = { x: 0, y: 0, left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 };
let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLDivElement;

function pointer(type: string, x: number, y: number) {
  return act(async () => {
    host.querySelector('[role="dialog"]')!.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));
  });
}

async function render(onConfirm = vi.fn(), onCancel = vi.fn()) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <HudCaptureOverlay
        shot={{ dataUrl: "data:image/png;base64,AA==", width: 1600, height: 1200, displayName: "Display", mode: "area", fellBackToFullScreen: false }}
        mode="area"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
  });
  const dialog = host.querySelector<HTMLElement>('[role="dialog"]')!;
  dialog.getBoundingClientRect = () => ({ ...rect, toJSON: () => rect }) as DOMRect;
  await act(async () => { window.dispatchEvent(new Event("resize")); });
  return { onConfirm, onCancel };
}

const attach = () => [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Attach"))!;
const sizeLabel = () => host.textContent ?? "";

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host.remove();
});

describe("capture overlay gesture", () => {
  it("selects with two clicks without dropping the first corner", async () => {
    await render();
    await pointer("pointerdown", 100, 100);
    await pointer("pointerup", 100, 100);
    expect(attach().disabled).toBe(true);

    await pointer("pointermove", 300, 250);
    expect(sizeLabel()).toContain("400 × 300");

    await pointer("pointerdown", 300, 250);
    expect(attach().disabled).toBe(false);
    expect(sizeLabel()).toContain("400 × 300");

    await pointer("pointerup", 300, 250);
    expect(attach().disabled).toBe(false);
  });

  it("also keeps a finished drag and starts over on the next press", async () => {
    await render();
    await pointer("pointerdown", 50, 60);
    await pointer("pointermove", 250, 210);
    await pointer("pointerup", 250, 210);
    expect(sizeLabel()).toContain("400 × 300");

    await pointer("pointerdown", 400, 400);
    expect(attach().disabled).toBe(true);
  });

  it("ignores a press on the action buttons", async () => {
    const { onCancel } = await render();
    await act(async () => { attach().click(); });
    expect(onCancel).not.toHaveBeenCalled();
  });
});
