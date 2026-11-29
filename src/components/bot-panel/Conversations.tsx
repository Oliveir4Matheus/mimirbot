import { useEffect, useMemo, useState } from "react";

import { llmThreadTitlesEnabled } from "@/lib/feature-flags";
import { activeLocale, t } from "@/lib/i18n";
import { SIDEBAR_INLINE, useMediaQuery } from "@/lib/use-media-query";
import { api, currentTaskBot, openBotThread, useStore, visibleMessages, type Bot, type Message } from "@/state/store";
import { lastLine } from "../sidebar-preview";
import { isArchived, orderedThreadList, SidebarThreadRow, stampClock, threadRecency, threadRowActions, useRelativeNow } from "../SidebarThreadRow";
import { filterTasks } from "../TaskPicker";
import { CardLabel } from "./rows";
import { CONVERSATIONS_PER_PAGE, ConversationPages, ConversationRows, ConversationSearchBox, ConversationTools } from "./ConversationsList";

export { CONVERSATIONS_PER_PAGE };

/** Ten rows without a last line; a page taller than this raises the reserve, so the pager never moves between pages. */
const LAST_LINE_PAGE = 8;
const MAX_CACHED = 200;

type Page = { messages?: Message[]; activeLeafId?: string | null };
const fetched = new Map<string, Message[]>();
const asked = new Set<string>();

const lineKey = (task: { threadId: string; updatedAt?: number; createdAt?: number }) => `${task.threadId}@${threadRecency(task)}`;

/** Each listed conversation's newest messages: the open one from the chat, the rest fetched once per change. */
function useRecentMessages(bot: Bot, threads: readonly { threadId: string; updatedAt?: number; createdAt?: number }[]): (threadId: string) => Message[] | undefined {
  const [, settle] = useState(0);
  const wanted = threads.filter((task) => task.threadId !== bot.threadId).map(lineKey);
  const missing = wanted.filter((key) => !fetched.has(key) && !asked.has(key)).join(",");
  useEffect(() => {
    if (!missing) return;
    for (const key of missing.split(",")) {
      asked.add(key);
      const threadId = key.slice(0, key.lastIndexOf("@"));
      void api<Page>(`/api/threads/${encodeURIComponent(threadId)}/messages?limit=${LAST_LINE_PAGE}`, { background: true })
        .then((page) => {
          fetched.set(key, visibleMessages({ messages: page.messages ?? [], activeLeafId: page.activeLeafId ?? undefined }));
          if (fetched.size > MAX_CACHED) fetched.delete(fetched.keys().next().value!);
          settle((count) => count + 1);
        })
        .catch(() => {})
        .finally(() => asked.delete(key));
    }
  }, [missing]);
  const open = visibleMessages(bot);
  const byThread = new Map(threads.map((task) => [task.threadId, lineKey(task)]));
  return (threadId) => threadId === bot.threadId ? open : fetched.get(byThread.get(threadId) ?? "");
}

/** Tests only. */
export function forgetConversationLines(): void {
  fetched.clear();
  asked.clear();
}

/** Every conversation with one bot: the Conversations tab of the bot panel. */
export function BotConversations({ bot }: { bot: Bot }) {
  const { state, dispatch } = useStore();
  const now = useRelativeNow();
  const phone = !useMediaQuery(SIDEBAR_INLINE, true);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [page, setPage] = useState(0);
  const generatedTitles = llmThreadTitlesEnabled(state.config);
  const actions = useMemo(() => {
    const { onRename, onRegenerateTitle, onDelete, onMove, onPin } = threadRowActions(bot.id, dispatch, generatedTitles);
    return { onRename, onRegenerateTitle, onDelete, onMove, onPin };
  }, [bot.id, dispatch, generatedTitles]);

  const conversations = orderedThreadList((bot.tasks ?? [{ threadId: bot.threadId, title: t("task.newShort"), createdAt: 0 }])
    .filter((task) => !task.routineRunId && (!isArchived(task) || task.threadId === bot.threadId)))
    .map((task) => {
      const thread = currentTaskBot(bot, task.threadId);
      return {
        ...task, busy: thread.busy, activity: thread.activity, waitingForTeammates: thread.waitingForTeammates,
        turnStartedAt: thread.turnStartedAt ?? undefined, queued: Boolean(state.pendingQueued[task.threadId]?.length),
      };
    });
  const needle = query.trim();
  const pageStart = (total: number) => Math.min(page, Math.max(0, Math.ceil(total / CONVERSATIONS_PER_PAGE) - 1)) * CONVERSATIONS_PER_PAGE;
  const unsearchedStart = pageStart(conversations.length);
  const recent = useRecentMessages(bot, needle ? conversations : conversations.slice(unsearchedStart, unsearchedStart + CONVERSATIONS_PER_PAGE));
  const preview = (threadId: string) => {
    const messages = recent(threadId);
    return messages ? lastLine(currentTaskBot(bot, threadId), messages, state.instances, false) : undefined;
  };
  const byTitle = filterTasks(conversations, needle);
  const matches = needle
    ? [...byTitle, ...conversations.filter((task) => !byTitle.includes(task) && preview(task.threadId)?.toLowerCase().includes(needle.toLowerCase()))]
    : conversations;
  const everything = needle ? matches : conversations;
  const pages = Math.max(1, Math.ceil(everything.length / CONVERSATIONS_PER_PAGE));
  const start = pageStart(everything.length);
  const current = start / CONVERSATIONS_PER_PAGE;
  const shown = everything.slice(start, start + CONVERSATIONS_PER_PAGE);
  const project = bot.projects?.find((folder) => folder.id === bot.tasks?.find((task) => task.threadId === bot.threadId)?.projectId);

  const finish = () => {
    if (phone) dispatch({ type: "toggleSettings", open: false });
  };
  const select = (task: { threadId: string }) => {
    if (task.threadId !== bot.threadId) openBotThread(dispatch, bot, task.threadId, false);
    finish();
  };
  const startNew = () => {
    dispatch({ type: "newTask", botId: bot.id, ...(project ? { projectId: project.id } : {}) });
    finish();
  };
  const stopSearching = () => {
    setQuery("");
    setPage(0);
    setSearching(false);
  };
  const labelId = "bot-panel-conversations";

  return (
    <section data-panel-card="conversations" aria-labelledby={labelId}>
      <CardLabel action={
        <ConversationTools
          searching={searching}
          onToggleSearch={() => (searching ? stopSearching() : setSearching(true))}
          onNew={startNew}
        />
      }>
        <span id={labelId}>{t("botPanel.conversations.title")}</span>
      </CardLabel>
      {searching && (
        <ConversationSearchBox
          value={query}
          onChange={(value) => { setQuery(value); setPage(0); }}
          onEscape={stopSearching}
          placeholder={t("botPanel.conversations.searchPlaceholder", { name: bot.name })}
        />
      )}
      <ConversationRows pages={pages} labelId={labelId}>
        {shown.map((task) => (
          <div role="listitem" key={task.threadId} data-conversation={task.threadId}>
            <SidebarThreadRow
              panel
              preview={preview(task.threadId)}
              task={task}
              ownerId={bot.id}
              current={task.threadId === bot.threadId}
              folders={bot.projects}
              now={stampClock(threadRecency(task), now)}
              locale={activeLocale()}
              onSelect={select}
              {...actions}
            />
          </div>
        ))}
      </ConversationRows>
      {needle && shown.length === 0 && (
        <p className="px-3 py-3 text-[12.5px] text-ink-secondary">{t("task.noMatch", { query: needle })}</p>
      )}
      <ConversationPages current={current} pages={pages} onPage={setPage} />
    </section>
  );
}
