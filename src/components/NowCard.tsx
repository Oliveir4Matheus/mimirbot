import { useMemo } from "react";
import { useStore, type Bot, type Message } from "@/state/store";
import type { TurnLive } from "@/state/turn-status";
import { focusActivityRun } from "@/lib/activity-focus";
import { friendlyNowPhrases } from "@/lib/friendly-activity";
import { t } from "@/lib/i18n";
import { turnNowPhrases } from "@/lib/live-activity";
import { nowSteps } from "@/lib/now-steps";
import { NowCard } from "./NowCardView";

export { NowCard } from "./NowCardView";

/** Everything the working line of a bot's chat shows: what is happening now, in each mode's words, how a long step is
 * doing, and the card it unfolds. */
export function useTurnNow(bot: Pick<Bot, "id" | "name" | "threadId">, messages: readonly Message[], lastMessage: Message | undefined, live: TurnLive, advanced: boolean) {
  const { dispatch } = useStore();
  const status = live.status;
  const exact = turnNowPhrases(status, lastMessage);
  const shown = advanced ? exact : friendlyNowPhrases(status, lastMessage);
  const steps = useMemo(() => nowSteps(messages, status), [messages, status]);
  const quiet = status && "quiet" in status ? status.quiet : undefined;
  const tail = status?.activity === "command" && "tail" in status ? status.tail : undefined;
  const turnId = live.turnId ?? lastMessage?.turnId;
  const remote = typeof window !== "undefined" && window.ogb?.remoteClient?.active === true;
  const openActivity = remote ? undefined : () => {
    focusActivityRun({ botId: bot.id, threadId: bot.threadId, ...(turnId ? { turnId } : {}) });
    dispatch({ type: "toggleActivity", open: true });
  };
  return {
    phrases: shown?.phrases,
    phase: shown?.phase,
    size: shown?.size,
    detail: advanced ? undefined : exact?.phrases[0],
    hover: exact?.hover,
    quiet,
    cardLabel: t("chat.now.title", { name: bot.name }),
    card: steps.length > 0 || tail?.length ? <NowCard steps={steps} tail={tail} onOpenActivity={openActivity} /> : undefined,
  };
}
