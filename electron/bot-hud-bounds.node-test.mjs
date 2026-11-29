import assert from "node:assert/strict";
import test from "node:test";

import {
  HUD_CONVERSATION_WIDTH,
  HUD_DOCK_WIDTH,
  HUD_MARGIN,
  HUD_RAIL_WIDTH,
  hudConversationHeight,
  hudSurfaceBounds,
  pickHudDisplay,
  resolveHudBounds,
} from "./bot-hud-bounds.mjs";

const display = { x: 0, y: 0, width: 1920, height: 1080 };

test("the HUD sits against the right edge, centred vertically", () => {
  const bounds = resolveHudBounds({ workArea: display, width: 424, height: 760 });
  assert.equal(bounds.x, 1920 - 424 - HUD_MARGIN);
  assert.equal(bounds.y, Math.round((1080 - 760) / 2));
  assert.equal(bounds.width, 424);
  assert.equal(bounds.height, 760);
});

test("a monitor left of the primary keeps its negative origin", () => {
  const left = { x: -1280, y: -200, width: 1280, height: 1024 };
  const bounds = resolveHudBounds({ workArea: left, width: 424, height: 600 });
  assert.equal(bounds.x, -1280 + 1280 - 424 - HUD_MARGIN);
  assert.equal(bounds.y, -200 + Math.round((1024 - 600) / 2));
});

test("the left edge and the bottom anchor are supported", () => {
  const left = resolveHudBounds({ workArea: display, width: 200, height: 400, edge: "left" });
  assert.equal(left.x, HUD_MARGIN);
  const bottom = resolveHudBounds({ workArea: display, width: 200, height: 400, anchor: "bottom" });
  assert.equal(bottom.y, 1080 - 400 - HUD_MARGIN);
});

test("a small work area shrinks the window instead of going negative", () => {
  const small = { x: 0, y: 0, width: 200, height: 150 };
  const bounds = resolveHudBounds({ workArea: small, width: 424, height: 760 });
  assert.equal(bounds.width, 200 - HUD_MARGIN * 2);
  assert.equal(bounds.height, 150 - HUD_MARGIN * 2);
  assert.ok(bounds.x >= 0 && bounds.y >= 0);
});

test("the compact conversation takes 60% of the work area", () => {
  assert.equal(hudConversationHeight(display), Math.round(1080 * 0.6));
  assert.equal(hudConversationHeight({ x: 0, y: 0, width: 800, height: 300 }), 300 - HUD_MARGIN * 2);
});

test("tight bounds grow with the open surfaces and center every surface", () => {
  const rail = hudSurfaceBounds({ workArea: display });
  assert.equal(rail.width, HUD_RAIL_WIDTH);
  const dock = hudSurfaceBounds({ workArea: display, dock: true });
  assert.equal(dock.width, HUD_RAIL_WIDTH + HUD_DOCK_WIDTH);
  const conversation = hudSurfaceBounds({ workArea: display, conversation: true });
  assert.equal(conversation.width, HUD_RAIL_WIDTH + HUD_CONVERSATION_WIDTH);
  assert.equal(conversation.y, Math.max(HUD_MARGIN, Math.round((1080 - conversation.height) / 2)));
});

test("a preferred display wins and a missing one falls back to the primary", () => {
  const primary = { id: 1, workArea: display };
  const second = { id: 2, workArea: { ...display, x: 1920 } };
  assert.equal(pickHudDisplay([primary, second], 1, 2)?.id, 2);
  assert.equal(pickHudDisplay([primary, second], 1, 9)?.id, 1);
  assert.equal(pickHudDisplay([], 1), null);
  assert.equal(pickHudDisplay([second, primary], 999)?.id, 2);
});
