import { useEffect, useMemo, useState } from "react";
import { SquarePen, X } from "lucide-react";

import { t } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import type { HudBot, HudSnapshot } from "../../shared/bot-hud";
import { hudBotStatusOf, hudAvatarBot, hudInstanceList, hudModelLabel, hudStatusKey } from "./hud-format";
import { BotAvatar } from "@/components/Avatar";
import { BotModelBadge } from "@/components/BotModelBadge";
import { HudNotificationList } from "./HudNotificationList";
import { hudNotificationOrder } from "../../shared/bot-hud";

export function HudBotDock({
  bot,
  snapshot,
  onClose,
  onOpenDetail,
  onOpenConversation,
  onOpenAppThread,
  onNewChat,
}: {
  bot: HudBot;
  snapshot: HudSnapshot;
  onClose: () => void;
  onOpenDetail: (id: string) => void;
  onOpenConversation: (threadId: string) => void;
  onOpenAppThread: (threadId: string) => void;
  onNewChat: (botId: string) => void;
}) {
  const status = hudBotStatusOf(bot, snapshot.notifications);
  const model = hudModelLabel(bot, snapshot.instances);
  const entries = hudNotificationOrder(snapshot.notifications.filter((entry) => entry.botId === bot.id && !entry.read));
  const threads = useMemo(() => {
    const seen = new Map<string, string>();
    seen.set(bot.threadId, bot.title || bot.name);
    for (const thread of Object.values(snapshot.threads)) {
      if (thread.botId === bot.id) seen.set(thread.threadId, thread.title);
    }
    for (const running of bot.running) seen.set(running.threadId, running.title);
    for (const entry of entries) seen.set(entry.threadId, snapshot.threads[entry.threadId]?.title ?? entry.title);
    return [...seen.entries()].map(([threadId, title]) => ({ threadId, title }));
  }, [bot, entries, snapshot.threads]);
  const [selectedThread, setSelectedThread] = useState(entries.at(-1)?.threadId ?? bot.running[0]?.threadId ?? threads[0]?.threadId ?? "");
  useEffect(() => {
    if (!threads.some((thread) => thread.threadId === selectedThread)) setSelectedThread(threads[0]?.threadId ?? "");
  }, [selectedThread, threads]);

  return (
    <section
      data-hud-surface
      aria-label={t("hud.dock.title", { name: bot.name })}
      className="flex h-full w-[360px] shrink-0 flex-col overflow-hidden border-l border-hairline/40 bg-card/97"
    >
      <header className="flex items-start gap-2.5 border-b border-hairline/40 px-3.5 py-3">
        <span aria-hidden="true" className="relative mt-0.5 block shrink-0">
          <BotAvatar bot={hudAvatarBot(bot)} state={status === "working" ? "working" : "happy"} size={38} animated={status === "working"} />
          <BotModelBadge bot={{ modelSelection: bot.modelSelection }} instances={hudInstanceList(snapshot.instances)} avatarSize={38} placement="right" working={status === "working"} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[14px] font-semibold text-ink">{bot.name}</h2>
          <p className="truncate text-[11.5px] text-ink-secondary">{model ?? bot.title}</p>
          <p className={cn("mt-0.5 text-[11px] font-medium", status === "needs" ? "text-warning" : status === "working" ? "text-accent" : status === "delivered" ? "text-success" : "text-ink-tertiary")}>
            {t(hudStatusKey(status))}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNewChat(bot.id)}
          aria-label={t("hud.dock.newChat")}
          title={t("hud.dock.newChat")}
          className="grid size-7 shrink-0 place-items-center rounded-md text-ink-secondary hover:bg-raised hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
        >
          <SquarePen size={15} />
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

      <section aria-label={t("hud.dock.running")} className="border-b border-hairline/40 px-3.5 py-2.5">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-tertiary">{t("hud.dock.running")}</h3>
        {bot.running.length === 0 ? (
          <p className="mt-1.5 text-[12px] text-ink-secondary">{t("hud.dock.nothingRunning")}</p>
        ) : (
          <ul className="mt-1.5 space-y-2">
            {bot.running.map((running) => (
              <RunningRow key={running.threadId} running={running} onView={() => onOpenAppThread(running.threadId)} />
            ))}
          </ul>
        )}
      </section>

      <section aria-label={t("hud.dock.recent")} data-hud-recent className="border-b border-hairline/40 px-3.5 py-2.5">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-tertiary">{t("hud.dock.recent")}</h3>
        {threads.length === 0 ? (
          <p className="mt-1.5 text-[12px] text-ink-secondary">{t("hud.dock.recentEmpty")}</p>
        ) : (
          <ul className="mt-1.5 space-y-0.5">
            {threads.slice(0, 10).map((thread) => (
              <li key={thread.threadId}>
                <button
                  type="button"
                  onClick={() => { setSelectedThread(thread.threadId); onOpenConversation(thread.threadId); }}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-ink hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
                >
                  <span className="min-w-0 flex-1 truncate">{thread.title}</span>
                  {thread.threadId === bot.threadId && <span className="size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex items-center gap-2 border-b border-hairline/40 px-3.5 py-2">
        <h3 className="min-w-0 flex-1 text-[11px] font-semibold uppercase tracking-wide text-ink-tertiary">
          {t("hud.dock.notifications", { count: entries.length })}
        </h3>
        <button
          type="button"
          onClick={() => selectedThread && onOpenConversation(selectedThread)}
          className="shrink-0 text-[11.5px] text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
        >
          {t("hud.dock.openConversation")}
        </button>
      </div>
      <HudNotificationList entries={entries} snapshot={snapshot} onOpen={onOpenDetail} showBot={false} empty={t("hud.dock.emptyUnread")} />
    </section>
  );
}

function RunningRow({
  running,
  onView,
}: {
  running: HudBot["running"][number];
  onView: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);
  const seconds = running.startedAt ? Math.max(0, Math.round((now - running.startedAt) / 1_000)) : null;
  return (
    <li className="rounded-lg border border-hairline/40 bg-raised/30 px-2.5 py-2">
      <p className="truncate text-[12px] font-medium text-ink">{running.title}</p>
      {running.label && <p className="mt-0.5 truncate text-[11.5px] text-ink-secondary">{running.label}</p>}
      <div className="mt-1.5 flex items-center gap-2">
        {seconds !== null && <span className="text-[10.5px] tabular-nums text-ink-tertiary">{formatElapsed(seconds)}</span>}
        <span aria-hidden="true" className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-hairline/40">
          <span className="block h-full w-1/3 rounded-full bg-accent/70 motion-safe:animate-pulse" />
        </span>
        <button
          type="button"
          onClick={onView}
          className="shrink-0 text-[11px] text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
        >
          {t("hud.dock.viewLive")}
        </button>
      </div>
    </li>
  );
}

function formatElapsed(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
}
