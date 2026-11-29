export type HudPanel = "rail" | "bots" | "bot" | "notifications" | "detail";

export interface HudUiState {
  panel: HudPanel;
  botId: string | null;
  notificationId: string | null;
  /** The list the detail opened from, so Back returns with its filter. */
  detailFrom: "bot" | "notifications" | null;
  previewBotId: string | null;
  conversation: { botId: string; threadId: string } | null;
  filterBotId: string | null;
  capture: boolean;
}

export const HUD_INITIAL_STATE: HudUiState = {
  panel: "rail",
  botId: null,
  notificationId: null,
  detailFrom: null,
  previewBotId: null,
  conversation: null,
  filterBotId: null,
  capture: false,
};

export type HudUiAction =
  | { type: "open-bot"; botId: string }
  | { type: "open-bell" }
  | { type: "open-bots" }
  | { type: "open-detail"; notificationId: string; from: "bot" | "notifications" }
  | { type: "back" }
  | { type: "close-panel" }
  | { type: "preview"; botId: string | null }
  | { type: "open-conversation"; botId: string; threadId: string }
  | { type: "close-conversation" }
  | { type: "filter"; botId: string | null }
  | { type: "capture-start" }
  | { type: "capture-end" }
  | { type: "reset" };

/** One panel at a time; Back moves one level; the conversation is a layer above the panel. */
export function reduceHudUi(state: HudUiState, action: HudUiAction): HudUiState {
  switch (action.type) {
    case "open-bot":
      return { ...state, panel: "bot", botId: action.botId, notificationId: null, detailFrom: null, previewBotId: null, conversation: null };
    case "open-bell":
      return { ...state, panel: "notifications", botId: null, notificationId: null, detailFrom: null, previewBotId: null, conversation: null };
    case "open-bots":
      return { ...state, panel: "bots", previewBotId: null, conversation: null };
    case "open-detail":
      return { ...state, panel: "detail", notificationId: action.notificationId, detailFrom: action.from, previewBotId: null, conversation: null };
    case "back":
      if (state.conversation) return { ...state, conversation: null };
      if (state.panel === "detail") return { ...state, panel: state.detailFrom === "bot" ? "bot" : "notifications", notificationId: null, detailFrom: null };
      if (state.panel === "bots") return { ...state, panel: "rail" };
      return { ...state, panel: "rail", botId: null, notificationId: null, detailFrom: null };
    case "close-panel":
      return { ...state, panel: "rail", botId: null, notificationId: null, detailFrom: null, previewBotId: null };
    case "preview":
      return { ...state, previewBotId: action.botId };
    case "open-conversation":
      return { ...state, conversation: { botId: action.botId, threadId: action.threadId }, previewBotId: null };
    case "close-conversation":
      return { ...state, conversation: null };
    case "filter":
      return { ...state, filterBotId: action.botId };
    case "capture-start":
      return { ...state, capture: true, previewBotId: null };
    case "capture-end":
      return { ...state, capture: false };
    case "reset":
      return HUD_INITIAL_STATE;
  }
}

export function hudSurfacesFor(state: HudUiState): { dock: boolean; preview: boolean; conversation: boolean } {
  return {
    dock: state.panel === "bot" || state.panel === "notifications" || state.panel === "detail" || state.panel === "bots",
    preview: Boolean(state.previewBotId),
    conversation: state.conversation !== null,
  };
}
