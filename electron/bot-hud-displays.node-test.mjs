import assert from "node:assert/strict";
import test from "node:test";

import { publicHudDisplays } from "./bot-hud-displays.mjs";

test("a display without an OS label keeps an empty label and its 1-based index", () => {
  const [first, second] = publicHudDisplays([
    { id: 1, label: "", size: { width: 1920, height: 1080 }, scaleFactor: 1 },
    { id: 2, label: "  External  ", size: { width: 2560, height: 1440 }, scaleFactor: 2 },
  ], 1);
  assert.deepEqual(first, { id: 1, label: "", index: 1, primary: true, width: 1920, height: 1080, scaleFactor: 1 });
  assert.deepEqual(second, { id: 2, label: "External", index: 2, primary: false, width: 2560, height: 1440, scaleFactor: 2 });
  assert.deepEqual(publicHudDisplays(null, 1), []);
});
