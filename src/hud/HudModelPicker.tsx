import { useMemo } from "react";

import { StoreContext, type Action, type AppState, type Bot } from "@/state/store";
import { ModelPicker } from "@/components/ModelPicker";
import type { HudBot, HudIntent, HudSnapshot } from "../../shared/bot-hud";
import { hudInstanceList } from "./hud-format";

/**
 * The app's ModelPicker, hosted in the HUD: its reads come from the
 * snapshot and its writes become one `set-model` intent.
 */
export function HudModelPicker({
  bot,
  threadId,
  snapshot,
  onIntent,
  onOpenApp,
}: {
  bot: HudBot;
  threadId: string;
  snapshot: HudSnapshot;
  onIntent: (intent: HudIntent) => void;
  onOpenApp: () => void;
}) {
  const value = useMemo(() => {
    const threads = Object.values(snapshot.threads).filter((thread) => thread.botId === bot.id);
    if (!threads.some((thread) => thread.threadId === threadId)) {
      threads.unshift({ threadId, botId: bot.id, title: bot.title || bot.name, modelSelection: bot.modelSelection });
    }
    const activeSelection = snapshot.threads[threadId]?.modelSelection ?? bot.modelSelection;
    const profile = {
      ...bot,
      modelSelection: activeSelection,
      busy: snapshot.threads[threadId]?.busy ?? bot.busy === true,
      threadId,
      tasks: threads.map((thread) => ({
        threadId: thread.threadId,
        title: thread.title,
        createdAt: 0,
        updatedAt: 0,
        modelSelection: thread.modelSelection ?? bot.modelSelection,
        followsBotModel: true,
      })),
    } as unknown as Bot;
    const state = {
      bots: [profile],
      groups: [],
      instances: hudInstanceList(snapshot.instances),
      modelVariantSessions: {},
      config: null,
    } as unknown as AppState;
    const dispatch = (action: Action) => {
      if (action.type === "setModel") {
        onIntent({
          type: "set-model",
          botId: action.botId,
          ...(action.threadId ? { threadId: action.threadId } : {}),
          selection: action.selection,
          updateBotDefault: action.updateBotDefault === true,
        });
        return;
      }
      if (action.type === "toggleAppSettings" || action.type === "toggleSettings") onOpenApp();
    };
    return {
      state,
      dispatch,
      flushBotPatches: async () => null,
      refreshInstances: async () => {},
      refreshModels: async () => {},
    };
  }, [bot, onIntent, onOpenApp, snapshot, threadId]);

  const profileBot = value.state.bots[0]!;
  return (
    <StoreContext.Provider value={value}>
      <ModelPicker bot={profileBot} threadId={threadId} authority={snapshot.authority} />
    </StoreContext.Provider>
  );
}
