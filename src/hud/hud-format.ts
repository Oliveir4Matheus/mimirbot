import type { Bot, InstanceInfo } from "@/state/store";
import type { LocaleKey } from "@/locales";
import { botModel } from "@/components/BotModelBadge";
import { hudBotStatus } from "../../shared/bot-hud";
import type { HudBot, HudInstance } from "../../shared/bot-hud";
import type { NotificationLogEntry } from "../../shared/notification";

const TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

export function hudTime(at: number): string {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? "" : TIME.format(date);
}

export function hudStatusKey(status: ReturnType<typeof hudBotStatus>): LocaleKey {
  switch (status) {
    case "needs":
      return "hud.status.needs";
    case "working":
      return "hud.status.working";
    case "delivered":
      return "hud.status.delivered";
    default:
      return "hud.status.idle";
  }
}

export function hudBotStatusOf(bot: HudBot, entries: readonly NotificationLogEntry[]) {
  return hudBotStatus(bot, entries);
}

export function hudModelLabel(bot: HudBot, instances: HudInstance[]): string | null {
  const model = botModel(bot as unknown as Bot, instances as unknown as InstanceInfo[]);
  return model?.label ?? null;
}

/** The avatar components read the app's bot shape; the HUD snapshot carries exactly those fields. */
export function hudAvatarBot(bot: HudBot): Bot {
  return {
    ...bot,
    avatarCrop: undefined,
    avatarZoom: 1,
    avatarFocusX: 0.5,
    avatarFocusY: 0.5,
  } as unknown as Bot;
}

export function hudInstanceList(instances: HudInstance[]): InstanceInfo[] {
  return instances as unknown as InstanceInfo[];
}
