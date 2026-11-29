import type { Bot, Message } from "@/state/store";
import type { TurnLive } from "@/state/turn-status";
import { friendlyNowPhrases } from "@/lib/friendly-activity";
import { turnNowPhrases } from "@/lib/live-activity";
import { nowSteps } from "@/lib/now-steps";
import { lastNonReceipt } from "@/lib/receipts";
import { showWorkingDots } from "@/lib/turn-tail";
import type { HudPresence } from "../../shared/bot-hud";

/**
 * The working line the chat draws, projected for the HUD. The app keeps live
 * turn state outside its store, so the publisher sends the already-localized
 * phrases, timer, quiet note and Now card steps with the tail.
 */
export function hudPresence({
  busy,
  activity,
  since,
  live,
  messages,
  advanced,
}: {
  busy: boolean;
  activity?: Bot["activity"];
  since?: number;
  live: TurnLive;
  messages: readonly Message[];
  advanced: boolean;
}): HudPresence {
  const last = lastNonReceipt(messages);
  const visible = busy && activity !== "waiting-on-you" && showWorkingDots(busy, last, undefined, live.ended);
  if (!visible) return { visible: false };
  const status = live.status;
  const exact = turnNowPhrases(status, last);
  const shown = advanced ? exact : friendlyNowPhrases(status, last);
  const steps = nowSteps(messages, status);
  const tail = status?.activity === "command" && "tail" in status ? status.tail : undefined;
  const quiet = status && "quiet" in status ? status.quiet : undefined;
  const working = (last?.kind === "activity" && last.tool?.ok === undefined) ||
    Boolean(status && status.activity !== "thinking" && status.activity !== "reply");
  return {
    visible: true,
    ...(working ? { working: true } : {}),
    ...(shown ? {
      phrases: shown.phrases,
      phase: shown.phase,
      ...(shown.size ? { size: shown.size } : {}),
      ...(shown.hover ? { hover: shown.hover } : {}),
    } : {}),
    ...(since ? { since } : {}),
    ...(quiet ? { quiet } : {}),
    ...(steps.length ? { steps } : {}),
    ...(tail?.length ? { tail } : {}),
  };
}

/** Reads the watched thread's busy state off the bot, then projects its working line. */
export function hudThreadPresence(
  bot: Bot,
  threadId: string,
  messages: readonly Message[],
  live: TurnLive,
  advanced: boolean,
): HudPresence {
  const task = bot.tasks?.find((candidate) => candidate.threadId === threadId);
  const main = bot.threadId === threadId;
  return hudPresence({
    busy: task ? Boolean(task.busy) : main && bot.busy === true,
    activity: task?.activity ?? (main ? bot.activity : undefined),
    since: task?.turnStartedAt ?? (main ? bot.turnStartedAt ?? undefined : undefined),
    live,
    messages,
    advanced,
  });
}
