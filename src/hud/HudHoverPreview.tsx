import { t } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import type { HudBot, HudSnapshot } from "../../shared/bot-hud";
import { hudBotStatusOf, hudAvatarBot, hudInstanceList, hudModelLabel, hudStatusKey, hudTime } from "./hud-format";
import { BotAvatar } from "@/components/Avatar";
import { BotModelBadge } from "@/components/BotModelBadge";
import { InstanceProviderMark } from "@/components/ProviderIcons";
import { KIND_LOOK } from "@/components/notification-kind-look";

export function HudHoverPreview({
  bot,
  snapshot,
  onOpenBot,
  onOpenDetail,
}: {
  bot: HudBot;
  snapshot: HudSnapshot;
  onOpenBot: () => void;
  onOpenDetail: (id: string) => void;
}) {
  const status = hudBotStatusOf(bot, snapshot.notifications);
  const model = hudModelLabel(bot, snapshot.instances);
  const entries = snapshot.notifications
    .filter((entry) => entry.botId === bot.id)
    .sort((a, b) => a.at - b.at);
  const shown = entries.slice(-2);
  const instances = hudInstanceList(snapshot.instances);
  const instance = instances.find((candidate) => candidate.instanceId === bot.modelSelection.instanceId);

  return (
    <section
      data-hud-surface
      data-hud-preview
      aria-label={t("hud.preview.title", { name: bot.name })}
      className="flex w-[340px] max-w-[calc(100vw-80px)] shrink-0 flex-col overflow-hidden rounded-xl border border-hairline/60 bg-card/97 shadow-xl backdrop-blur"
    >
      <header className="flex items-center gap-2 border-b border-hairline/40 px-3 py-2.5">
        <span aria-hidden="true" className="relative block shrink-0">
          <BotAvatar bot={hudAvatarBot(bot)} state={status === "working" ? "working" : "happy"} size={30} animated={status === "working"} />
          <BotModelBadge bot={{ modelSelection: bot.modelSelection }} instances={instances} avatarSize={30} placement="right" working={status === "working"} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-ink">{bot.name}</span>
          {model && (
            <span className="flex min-w-0 items-center gap-1 text-[11px] text-ink-secondary">
              {instance && <InstanceProviderMark instance={instance as never} size={11} />}
              <span className="truncate">{model}</span>
            </span>
          )}
        </span>
        <span className={cn("shrink-0 text-[11px] font-medium", statusColor(status))}>{t(hudStatusKey(status))}</span>
      </header>
      <div className="min-h-0 overflow-y-auto">
        {shown.length === 0 && <p className="px-3 py-3 text-[12px] text-ink-secondary">{t("hud.preview.empty")}</p>}
        {shown.map((entry) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => onOpenDetail(entry.id)}
            className="flex w-full flex-col gap-0.5 border-b border-hairline/20 px-3 py-2 text-left last:border-b-0 hover:bg-raised/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
          >
            <span className="flex items-baseline gap-1.5">
              <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-ink">{entry.title}</span>
              <span className={cn("shrink-0 text-[10.5px] font-medium", entry.read ? "text-ink-tertiary" : "text-accent")}>
                {t(KIND_LOOK[entry.kind]?.status ?? "notifications.status.done")}
              </span>
            </span>
            <span className="flex items-baseline justify-between gap-2 text-[11px] text-ink-tertiary">
              <span className="min-w-0 truncate">{snapshot.threads[entry.threadId]?.title ?? ""}</span>
              <time dateTime={new Date(entry.at).toISOString()}>{hudTime(entry.at)}</time>
            </span>
          </button>
        ))}
      </div>
      {entries.length > shown.length && (
        <button
          type="button"
          onClick={onOpenBot}
          className="border-t border-hairline/40 px-3 py-2 text-left text-[11.5px] text-accent hover:bg-raised/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
        >
          {t("hud.preview.all", { count: entries.length })}
        </button>
      )}
    </section>
  );
}

function statusColor(status: ReturnType<typeof hudBotStatusOf>): string {
  if (status === "needs") return "text-warning";
  if (status === "working") return "text-accent";
  if (status === "delivered") return "text-success";
  return "text-ink-tertiary";
}
