import assert from "node:assert/strict";
import test from "node:test";

import { HudCaptureError, captureDisplay, chooseCaptureSource } from "./bot-hud-capture.mjs";

const display = { id: 7, scaleFactor: 2, size: { width: 1280, height: 720 }, bounds: { x: 0, y: 0, width: 1280, height: 720 } };

function fakeSource({ displayId = "", name = "Screen 1", url = "data:image/png;base64,AAAA" } = {}) {
  return {
    display_id: displayId,
    name,
    thumbnail: {
      isEmpty: () => url === "",
      getSize: () => ({ width: 2560, height: 1440 }),
      toDataURL: () => url,
    },
  };
}

test("a source is matched to the display id when the platform reports one", () => {
  const first = fakeSource({ displayId: "3" });
  const second = fakeSource({ displayId: "7" });
  assert.equal(chooseCaptureSource([first, second], 7).source, second);
  assert.equal(chooseCaptureSource([first, second], 7).exact, true);
});

test("an anonymous single source is the Wayland fallback", () => {
  const source = fakeSource();
  assert.equal(chooseCaptureSource([source], 7).exact, false);
  assert.equal(chooseCaptureSource([source], 7).source, source);
});

test("capture asks for the display's physical resolution", async () => {
  let asked = null;
  const result = await captureDisplay({
    display,
    desktopCapturer: {
      async getSources(options) {
        asked = options;
        return [fakeSource({ displayId: "7" })];
      },
    },
  });
  assert.deepEqual(asked.thumbnailSize, { width: 2560, height: 1440 });
  assert.equal(asked.types[0], "screen");
  assert.equal(result.width, 2560);
  assert.equal(result.height, 1440);
  assert.equal(result.fellBackToFullScreen, false);
});

test("a denied or empty capture is a typed error", async () => {
  await assert.rejects(
    captureDisplay({ display, desktopCapturer: { async getSources() { throw new Error("denied"); } } }),
    (error) => error instanceof HudCaptureError && error.code === "permission",
  );
  await assert.rejects(
    captureDisplay({ display, desktopCapturer: { async getSources() { return [fakeSource({ url: "" })]; } } }),
    (error) => error instanceof HudCaptureError && error.code === "empty",
  );
  await assert.rejects(
    captureDisplay({ display, desktopCapturer: null }),
    (error) => error instanceof HudCaptureError && error.code === "unavailable",
  );
});
