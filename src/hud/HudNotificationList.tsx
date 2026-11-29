import { t } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import type { HudSnapshot } from "../../shared/bot-hud";
import type { NotificationLogEntry } from "../../shared/notification";
import { BotAvatar } from "@/components/Avatar";
import { KIND_LOOK } from "@/components/notification-kind-look";
import { hudAvatarBot, hudTime } from "./hud-format";

export const HUD_NOTIFICATION_VIEWPORT = 10;
const HUD_NOTIFICATION_ROW_HEIGHT = 60;

export function HudNotificationList({
  entries,
  snapshot,
  onOpen,
  showBot,
  empty,
}: {
  entries: NotificationLogEntry[];
  snapshot: HudSnapshot;
  onOpen: (id: string) => void;
  showBot: boolean;
  empty: string;
}) {
  if (entries.length === 0) return <p className="px-3.5 py-6 text-[12.5px] text-ink-secondary">{empty}</p>;
  return (
    <ul
      className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
      aria-label={t("hud.notifications.title")}
      data-hud-notification-limit={HUD_NOTIFICATION_VIEWPORT}
      style={{ maxHeight: HUD_NOTIFICATION_VIEWPORT * HUD_NOTIFICATION_ROW_HEIGHT }}
    >
      {entries.map((entry) => {
        const bot = snapshot.bots.find((candidate) => candidate.id === entry.botId);
        const look = KIND_LOOK[entry.kind] ?? KIND_LOOK.done;
        const Icon = look.Icon;
        return (
          <li key={entry.id}>
            <button
              type="button"
              onClick={() => onOpen(entry.id)}
              title={entry.title}
              className="flex h-[60px] w-full gap-2.5 overflow-hidden border-b border-hairline/20 px-3.5 py-1.5 text-left hover:bg-raised/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
            >
              {bot ? (
                <span className="mt-px shrink-0" aria-hidden="true">
                  <BotAvatar bot={hudAvatarBot(bot)} state="happy" size={24} animated={false} />
                </span>
              ) : (
                <Icon size={16} aria-hidden="true" className={cn("mt-0.5 shrink-0", look.className)} />
              )}
              <span className="min-w-0 flex-1 leading-tight">
                <span className="flex items-baseline gap-1.5 text-[12.5px] font-medium text-ink">
                  {!entry.read && <span className="size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />}
                  {showBot && <span className="shrink-0 max-w-[45%] truncate">{entry.botName}</span>}
                  {showBot && <span className="shrink-0 text-ink-tertiary" aria-hidden="true">·</span>}
                  <span className="min-w-0 flex-1 truncate">{snapshot.threads[entry.threadId]?.title ?? entry.title}</span>
                  <span className={cn("shrink-0 text-[10.5px] font-medium", look.className)}>{t(look.status)}</span>
                </span>
                {entry.body && <span className="mt-0.5 block truncate text-[11.5px] text-ink-secondary">{entry.body}</span>}
                <span className="mt-0.5 block text-[10.5px] text-ink-tertiary">
                  <time dateTime={new Date(entry.at).toISOString()}>{hudTime(entry.at)}</time>
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
