import { useState } from "react";
import { X } from "lucide-react";

import { t } from "@/lib/i18n";
import type { HudSnapshot } from "../../shared/bot-hud";
import { hudNotificationOrder } from "../../shared/bot-hud";
import { Select } from "@/components/Select";
import { HudNotificationList } from "./HudNotificationList";
import { ALL_BOTS, filterNotifications } from "@/components/NotificationsPanel";

export const HUD_ALL_BOTS = ALL_BOTS;

export function HudNotificationsPanel({
  snapshot,
  filter,
  onFilter,
  onRead,
  onClose,
  onOpenDetail,
}: {
  snapshot: HudSnapshot;
  filter: string;
  onFilter: (botId: string | null) => void;
  onRead: (ids: string[]) => void;
  onClose: () => void;
  onOpenDetail: (id: string) => void;
}) {
  const [localFilter, setLocalFilter] = useState(filter ?? HUD_ALL_BOTS);
  const bots = [...new Map(snapshot.notifications.map((entry) => [entry.botId, entry.botName])).entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const active = localFilter === HUD_ALL_BOTS || bots.some((bot) => bot.id === localFilter) ? localFilter : HUD_ALL_BOTS;
  const entries = hudNotificationOrder(filterNotifications(snapshot.notifications, active)).filter((entry) => !entry.read);
  const unread = snapshot.notifications.filter((entry) => !entry.read).map((entry) => entry.id);

  return (
    <section
      data-hud-surface
      aria-label={t("hud.notifications.title")}
      className="flex h-full w-[360px] shrink-0 flex-col overflow-hidden border-l border-hairline/40 bg-card/97"
    >
      <header className="flex items-center gap-2 border-b border-hairline/40 px-3.5 py-2.5">
        <h2 className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink">
          {t("hud.notifications.title")}
          {unread.length > 0 && <span className="ml-1.5 text-[11px] font-normal text-accent">· {t("hud.notifications.unread", { count: unread.length })}</span>}
        </h2>
        <button
          type="button"
          onClick={() => onRead(unread)}
          disabled={unread.length === 0}
          className="shrink-0 whitespace-nowrap text-[11.5px] text-accent hover:underline disabled:opacity-50 disabled:hover:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
        >
          {t("notifications.markAllRead")}
        </button>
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
      <div className="border-b border-hairline/40 px-3.5 py-2">
        <Select
          size="sm"
          className="w-full"
          aria-label={t("notifications.filter")}
          value={active}
          onChange={(event) => {
            setLocalFilter(event.target.value);
            onFilter(event.target.value === HUD_ALL_BOTS ? null : event.target.value);
          }}
        >
          <option value={HUD_ALL_BOTS}>{t("notifications.allBots")}</option>
          {bots.map((bot) => <option key={bot.id} value={bot.id}>{bot.name}</option>)}
        </Select>
      </div>
      <HudNotificationList
        entries={entries}
        snapshot={snapshot}
        onOpen={onOpenDetail}
        showBot
        empty={snapshot.notifications.length === 0 ? t("notifications.empty") : t("hud.notifications.emptyUnread")}
      />
    </section>
  );
}
