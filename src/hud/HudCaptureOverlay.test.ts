import { describe, expect, it } from "vitest";

import { captureSelectionPixels, normalizeCaptureSelection, usableCaptureSelection } from "./HudCaptureOverlay";

describe("capture selection", () => {
  it("normalizes a drag in any direction and clamps it to the screenshot", () => {
    expect(normalizeCaptureSelection({ x: 120, y: 80 }, { x: 20, y: 10 }, { width: 200, height: 100 }))
      .toEqual({ x: 20, y: 10, width: 100, height: 70 });
    expect(normalizeCaptureSelection({ x: -20, y: -50 }, { x: 500, y: 500 }, { width: 200, height: 100 }))
      .toEqual({ x: 0, y: 0, width: 200, height: 100 });
  });

  it("converts DIP to physical pixels for HiDPI displays", () => {
    expect(captureSelectionPixels({ x: 10, y: 20, width: 100, height: 50 }, 2))
      .toEqual({ x: 20, y: 40, width: 200, height: 100 });
  });

  it("refuses a selection below the 24 px minimum", () => {
    expect(usableCaptureSelection({ x: 0, y: 0, width: 23, height: 40 })).toBe(false);
    expect(usableCaptureSelection({ x: 0, y: 0, width: 24, height: 24 })).toBe(true);
  });
});
