import { Star, X } from "lucide-react";

import { t } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import type { HudSnapshot } from "../../shared/bot-hud";
import { sortHudBots } from "../../shared/bot-hud";
import { BotAvatar } from "@/components/Avatar";
import { hudAvatarBot, hudBotStatusOf, hudModelLabel, hudStatusKey } from "./hud-format";

export function HudBotsList({
  snapshot,
  onOpenBot,
  onClose,
}: {
  snapshot: HudSnapshot;
  onOpenBot: (botId: string) => void;
  onClose: () => void;
}) {
  const bots = sortHudBots(snapshot.bots, snapshot.notifications);
  return (
    <section
      data-hud-surface
      aria-label={t("hud.rail.allBots")}
      className="flex h-full w-[360px] shrink-0 flex-col overflow-hidden border-l border-hairline/40 bg-card/97"
    >
      <header className="flex items-center gap-2 border-b border-hairline/40 px-3.5 py-2.5">
        <h2 className="min-w-0 flex-1 text-[13.5px] font-semibold text-ink">{t("hud.rail.allBots")}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("common.close")}
          title={t("common.close")}
          className="grid size-7 shrink-0 place-items-center rounded-md text-ink-secondary hover:bg-raised hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
        >
          <X size={15} />
        </button>
      </header>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {bots.map((bot) => {
          const status = hudBotStatusOf(bot, snapshot.notifications);
          return (
            <li key={bot.id}>
              <button
                type="button"
                onClick={() => onOpenBot(bot.id)}
                className="flex w-full items-center gap-2.5 border-b border-hairline/20 px-3.5 py-2.5 text-left hover:bg-raised/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
              >
                <span aria-hidden="true" className="shrink-0">
                  <BotAvatar bot={hudAvatarBot(bot)} state={status === "working" ? "working" : "happy"} size={28} animated={status === "working"} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[12.5px] font-medium text-ink">{bot.name}</span>
                    {bot.pinned && <Star size={11} className="shrink-0 text-ink-tertiary" aria-label={t("hud.rail.pinned")} />}
                  </span>
                  <span className="block truncate text-[11px] text-ink-secondary">{hudModelLabel(bot, snapshot.instances) ?? bot.title}</span>
                </span>
                <span className={cn("shrink-0 text-[11px] font-medium", status === "needs" ? "text-warning" : status === "working" ? "text-accent" : status === "delivered" ? "text-success" : "text-ink-tertiary")}>
                  {t(hudStatusKey(status))}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
