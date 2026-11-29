import { useState } from "react";
import { ArrowLeft } from "lucide-react";

import { t } from "@/lib/i18n";
import type { HudSnapshot } from "../../shared/bot-hud";
import type { NotificationLogEntry } from "../../shared/notification";
import { hudNotificationThreads } from "../../shared/bot-hud";
import { KIND_LOOK } from "@/components/notification-kind-look";
import { Select } from "@/components/Select";
import { hudTime } from "./hud-format";

export function HudNotificationDetail({
  entry,
  snapshot,
  onBack,
  onOpenThread,
  onOpenConversation,
}: {
  entry: NotificationLogEntry;
  snapshot: HudSnapshot;
  onBack: () => void;
  onOpenThread: (botId: string, threadId: string, workflowRunId?: string) => void;
  onOpenConversation: (botId: string, threadId: string) => void;
}) {
  const look = KIND_LOOK[entry.kind] ?? KIND_LOOK.done;
  const threads = hudNotificationThreads(snapshot.notifications, snapshot.threads, entry.botId);
  const options = threads.some((thread) => thread.threadId === entry.threadId)
    ? threads
    : [{ threadId: entry.threadId, botId: entry.botId, title: snapshot.threads[entry.threadId]?.title ?? entry.title }, ...threads];
  const [threadId, setThreadId] = useState(entry.threadId);
  const canReplyHere = entry.kind === "question";

  return (
    <section
      data-hud-surface
      aria-label={t("hud.detail.title")}
      className="flex h-full w-[360px] shrink-0 flex-col overflow-hidden border-l border-hairline/40 bg-card/97"
    >
      <header className="flex items-center gap-2 border-b border-hairline/40 px-3.5 py-2.5">
        <button
          type="button"
          onClick={onBack}
          aria-label={t("hud.detail.back")}
          title={t("hud.detail.back")}
          className="grid size-7 shrink-0 place-items-center rounded-md text-ink-secondary hover:bg-raised hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
        >
          <ArrowLeft size={15} />
        </button>
        <h2 className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink">{entry.botName}</h2>
        <span className={`shrink-0 text-[11px] font-medium ${look.className}`}>{t(look.status)}</span>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3">
        <h3 className="text-[13px] font-medium text-ink">{entry.title}</h3>
        {entry.body && <p className="mt-1.5 whitespace-pre-wrap text-[12.5px] leading-relaxed text-ink-secondary">{entry.body}</p>}
        <dl className="mt-3 space-y-1.5 text-[11.5px]">
          <div className="flex gap-2">
            <dt className="w-24 shrink-0 text-ink-tertiary">{t("hud.detail.type")}</dt>
            <dd className="text-ink">{t(look.status)}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-24 shrink-0 text-ink-tertiary">{t("hud.detail.conversation")}</dt>
            <dd className="min-w-0 flex-1 truncate text-ink">{snapshot.threads[threadId]?.title ?? entry.title}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-24 shrink-0 text-ink-tertiary">{t("hud.detail.at")}</dt>
            <dd className="text-ink-secondary"><time dateTime={new Date(entry.at).toISOString()}>{hudTime(entry.at)}</time></dd>
          </div>
        </dl>
        {options.length > 1 && (
          <div className="mt-3">
            <label className="mb-1 block text-[11px] text-ink-tertiary" htmlFor="hud-detail-thread">{t("hud.detail.chooseConversation")}</label>
            <Select id="hud-detail-thread" size="sm" className="w-full" value={threadId} onChange={(event) => setThreadId(event.target.value)}>
              {options.map((option) => <option key={option.threadId} value={option.threadId}>{option.title}</option>)}
            </Select>
          </div>
        )}
      </div>
      <footer className="flex flex-wrap gap-2 border-t border-hairline/40 px-3.5 py-2.5">
        <button
          type="button"
          onClick={() => onOpenThread(entry.botId, threadId, entry.workflowRunId)}
          className="rounded-md bg-accent px-3 py-1.5 text-[12px] font-medium text-accent-ink hover:brightness-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {t("hud.detail.open")}
        </button>
        {canReplyHere && (
          <button
            type="button"
            onClick={() => onOpenConversation(entry.botId, threadId)}
            className="rounded-md border border-hairline/60 px-3 py-1.5 text-[12px] text-ink hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
          >
            {t("hud.detail.replyHere")}
          </button>
        )}
      </footer>
    </section>
  );
}
