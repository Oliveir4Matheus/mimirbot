import { useCallback, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";

import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";

/** Ten rows without a last line; a page taller than this raises the reserve, so the pager never moves between pages. */
export const CONVERSATIONS_PER_PAGE = 10;
const PAGE_MIN_HEIGHT = "22.5rem";

/** The Conversations card's search and new-chat buttons, shared by the bot panel and the HUD dock. */
export function ConversationTools({ searching, onToggleSearch, onNew }: { searching: boolean; onToggleSearch: () => void; onNew: () => void }) {
  return (
    <span className="flex shrink-0 items-center gap-0.5">
      <button
        type="button"
        data-conversations-search
        aria-label={t("botPanel.conversations.search")}
        title={t("botPanel.conversations.search")}
        aria-pressed={searching}
        onClick={onToggleSearch}
        className={cn("flex size-7 items-center justify-center rounded-full hover:bg-ink/[0.06] hover:text-ink", searching && "bg-ink/[0.06] text-ink")}
      >
        <Search size={14} aria-hidden="true" />
      </button>
      <button
        type="button"
        data-conversations-new
        aria-label={t("botPanel.conversations.new")}
        title={t("botPanel.conversations.new")}
        onClick={onNew}
        className="flex size-7 items-center justify-center rounded-full hover:bg-ink/[0.06] hover:text-ink"
      >
        <Plus size={15} aria-hidden="true" />
      </button>
    </span>
  );
}

export function ConversationSearchBox({
  value,
  onChange,
  onEscape,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  onEscape: () => void;
  placeholder: string;
}) {
  return (
    <input
      autoFocus
      type="search"
      data-conversations-query
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        onEscape();
      }}
      placeholder={placeholder}
      aria-label={placeholder}
      className="mb-1.5 w-full rounded-[10px] border border-hairline/60 bg-inset px-3 py-1.5 text-[13px] text-ink outline-none placeholder:text-ink-tertiary focus:border-focus"
    />
  );
}

export function ConversationPages({ current, pages, onPage }: { current: number; pages: number; onPage: (page: number) => void }) {
  if (pages <= 1) return null;
  return (
    <nav data-conversations-pages aria-label={t("botPanel.conversations.title")} className="mt-1 flex items-center justify-between gap-2 px-3 py-1.5">
      <span className="text-[12.5px] tabular-nums text-ink-secondary">{t("usage.v.pageOf", { page: current + 1, pages })}</span>
      <span className="flex items-center gap-1">
        <button
          type="button"
          data-conversations-prev
          disabled={current === 0}
          onClick={() => onPage(current - 1)}
          aria-label={t("usage.v.prevPage")}
          title={t("usage.v.prevPage")}
          className="flex size-7 items-center justify-center rounded-full hover:bg-ink/[0.06] hover:text-ink disabled:pointer-events-none disabled:opacity-40"
        >
          <ChevronLeft size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          data-conversations-next
          disabled={current >= pages - 1}
          onClick={() => onPage(current + 1)}
          aria-label={t("usage.v.nextPage")}
          title={t("usage.v.nextPage")}
          className="flex size-7 items-center justify-center rounded-full hover:bg-ink/[0.06] hover:text-ink disabled:pointer-events-none disabled:opacity-40"
        >
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      </span>
    </nav>
  );
}

/** The list body keeps one height across pages so the pager never jumps under the cursor. */
export function ConversationRows({ pages, labelId, children }: { pages: number; labelId?: string; children: ReactNode }) {
  const [tallest, setTallest] = useState(0);
  const measure = useCallback((node: HTMLDivElement | null) => {
    const height = node?.offsetHeight ?? 0;
    if (height > tallest) setTallest(height);
  }, [tallest]);
  return (
    <div
      ref={measure}
      role="list"
      aria-labelledby={labelId}
      className="flex flex-col gap-px"
      style={pages > 1 ? { minHeight: `max(${PAGE_MIN_HEIGHT}, ${tallest}px)` } : undefined}
    >
      {children}
    </div>
  );
}

export function useConversationPage(total: number) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(total / CONVERSATIONS_PER_PAGE));
  const current = Math.min(page, pages - 1);
  const start = current * CONVERSATIONS_PER_PAGE;
  return { pages, current, start, setPage, reset: () => setPage(0) };
}
