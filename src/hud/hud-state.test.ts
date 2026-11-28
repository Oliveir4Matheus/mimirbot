import { describe, expect, it } from "vitest";

import { HUD_INITIAL_STATE, hudSurfacesFor, reduceHudUi } from "./hud-state";

describe("HUD UI state", () => {
  it("opens one panel at a time and clears the preview", () => {
    let state = reduceHudUi(HUD_INITIAL_STATE, { type: "preview", botId: "a" });
    state = reduceHudUi(state, { type: "open-bot", botId: "a" });
    expect(state.panel).toBe("bot");
    expect(state.previewBotId).toBeNull();
    state = reduceHudUi(state, { type: "open-bell" });
    expect(state.panel).toBe("notifications");
    expect(state.botId).toBeNull();
  });

  it("back returns detail to the list it came from", () => {
    let state = reduceHudUi(HUD_INITIAL_STATE, { type: "open-bot", botId: "a" });
    state = reduceHudUi(state, { type: "open-detail", notificationId: "n1", from: "bot" });
    expect(state.panel).toBe("detail");
    state = reduceHudUi(state, { type: "back" });
    expect(state.panel).toBe("bot");
    expect(state.botId).toBe("a");
  });

  it("back closes the conversation before the panel", () => {
    let state = reduceHudUi(HUD_INITIAL_STATE, { type: "open-conversation", botId: "a", threadId: "t" });
    state = reduceHudUi(state, { type: "back" });
    expect(state.conversation).toBeNull();
    expect(state.panel).toBe("rail");
  });

  it("the capture layer clears on cancel", () => {
    const state = reduceHudUi(HUD_INITIAL_STATE, { type: "capture-start" });
    expect(state.capture).toBe(true);
    expect(reduceHudUi(state, { type: "capture-end" }).capture).toBe(false);
  });

  it("a panel click closes the compact conversation", () => {
    let state = reduceHudUi(HUD_INITIAL_STATE, { type: "open-conversation", botId: "a", threadId: "t" });
    state = reduceHudUi(state, { type: "open-bell" });
    expect(state.conversation).toBeNull();
    expect(state.panel).toBe("notifications");
  });

  it("surfaces tell the main process how tight the window should be", () => {
    const base = reduceHudUi(HUD_INITIAL_STATE, { type: "preview", botId: "a" });
    expect(hudSurfacesFor(base)).toEqual({ dock: false, preview: true, conversation: false });
    const dock = reduceHudUi(base, { type: "open-bot", botId: "a" });
    expect(hudSurfacesFor(dock)).toEqual({ dock: true, preview: false, conversation: false });
  });
});
