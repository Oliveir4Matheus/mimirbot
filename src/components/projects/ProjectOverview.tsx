import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  AlertCircle, Bot as BotIcon, CheckCircle2, ChevronRight, Clock, Crown, DollarSign, HardDrive,
  ListChecks, MessagesSquare, RefreshCw, X,
} from "lucide-react";

import { BotAvatar } from "@/components/Avatar";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { api, type Bot } from "@/state/store";
import {
  type BotCostSummary, type OverviewBotsData, type OverviewCostData, type OverviewPeriod,
  type OverviewRoutineRun, type OverviewRoutinesData, type OverviewSection, type OverviewStorageData,
  type OverviewTaskItem, type OverviewTasksData, type ProjectOverviewSectionResponse, type StorageCategoryKey,
} from "../../../shared/project-overview";

export interface ProjectOverviewProps {
  project: { id: string; name: string; builtin?: true; archivedAt?: number; cwd?: string };
  bots: Bot[];
  period: OverviewPeriod;
  onPeriodChange: (period: OverviewPeriod) => void;
  onOpenBot: (projectId: string, botId: string) => void;
  onOpenTask: (item: OverviewTaskItem) => void;
  onOpenRoutines: () => void;
  onOpenRoutineRun: (run: OverviewRoutineRun) => void;
  onOpenBotsManagement: () => void;
  onViewConversations: () => void;
  onOpenUsage: () => void;
}

type TaskFilter = "all" | "inProgress" | "completed" | "blocked";

const CARD = "min-w-0 rounded-xl border border-hairline/40 bg-card";
const CHART_PALETTE = ["#2b82df", "#d97983", "#2f9e7a", "#d59b3d", "#8a6fd1", "#3aa6b9", "#c26a4a", "#7d8c9e"];
const STORAGE_COLORS: Record<StorageCategoryKey, string> = {
  workingDirectory: "#2b82df",
  botWorkspaces: "#6ea8e8",
  historyAndAttachments: "#a8c7e8",
  memoryAndLogs: "#aeb8c4",
};
const PERIODS: OverviewPeriod[] = ["last7Days", "last30Days", "all"];
const PERIOD_LABEL_KEY = {
  last7Days: "projects.overview.period.last7Days",
  last30Days: "projects.overview.period.last30Days",
  all: "projects.overview.period.all",
} as const;
const STORAGE_LABEL_KEY = {
  workingDirectory: "projects.overview.storage.category.workingDirectory",
  botWorkspaces: "projects.overview.storage.category.botWorkspaces",
  historyAndAttachments: "projects.overview.storage.category.historyAndAttachments",
  memoryAndLogs: "projects.overview.storage.category.memoryAndLogs",
} as const;
const ROUTINE_STATUS_KEY = {
  queued: "routines.status.queued",
  running: "routines.status.running",
  waiting: "routines.status.waiting",
  completed: "routines.status.completed",
  failed: "routines.status.failed",
  cancelled: "routines.status.cancelled",
  missed: "routines.status.missed",
} as const;
const TASK_STATUS_KEY = {
  inProgress: "projects.overview.tasks.status.inProgress",
  blocked: "projects.overview.tasks.status.blocked",
  completed: "projects.overview.tasks.status.completed",
  open: "projects.overview.tasks.status.open",
} as const;
const TASK_TONE: Record<OverviewTaskItem["status"], string> = {
  inProgress: "border-accent/30 bg-accent/10 text-accent-text",
  blocked: "border-warning/35 bg-warning/10 text-warning",
  completed: "border-success/30 bg-success/10 text-success",
  open: "border-hairline/60 bg-inset text-ink-secondary",
};
const BOT_STATUS_KEY = {
  working: "projects.overview.bots.state.working",
  waiting: "projects.overview.bots.state.waiting",
  idle: "projects.overview.bots.state.idle",
  paused: "projects.overview.bots.state.paused",
} as const;
const BOT_STATUS_TONE = {
  working: "bg-success",
  waiting: "bg-warning",
  idle: "bg-ink-tertiary",
  paused: "bg-ink-tertiary",
} as const;

function hashString(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  return hash;
}

function botColor(botId: string): string {
  return CHART_PALETTE[hashString(botId) % CHART_PALETTE.length]!;
}

function formatUsd(value: number): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
  } catch {
    return `$${value.toFixed(2)}`;
  }
}

function formatCompactUsd(value: number): string {
  try {
    return `$${new Intl.NumberFormat(undefined, { maximumFractionDigits: Math.abs(value) >= 1 ? 1 : 2 }).format(value)}`;
  } catch {
    return `$${value}`;
  }
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes >= 1_000_000_000) return `${trimNumber(bytes / 1_000_000_000)} GB`;
  if (bytes >= 1_000_000) return `${trimNumber(bytes / 1_000_000)} MB`;
  if (bytes >= 1_000) return `${trimNumber(bytes / 1_000)} KB`;
  return `${Math.round(bytes)} B`;
}

function trimNumber(value: number): string {
  try {
    return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
  } catch {
    return String(Math.round(value * 100) / 100);
  }
}

function formatPercent(value: number): string {
  try {
    return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value)}%`;
  } catch {
    return `${Math.round(value * 10) / 10}%`;
  }
}

function formatHours(durationMs: number): string {
  return trimNumber(Math.round((durationMs / 3_600_000) * 100) / 100);
}

function dateFromDayKey(key: string): Date {
  const [year, month, date] = key.split("-").map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, date ?? 1);
}

function formatDayShort(key: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(dateFromDayKey(key));
  } catch {
    return key;
  }
}

function formatDateTime(value: string | number): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
  } catch {
    return date.toISOString();
  }
}

function formatRelative(at: number): string {
  if (!Number.isFinite(at) || at <= 0) return "";
  const diff = Date.now() - at;
  if (diff < 60_000) return t("conversations.justNow");
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h`;
  return formatDayShort(new Date(at).toISOString().slice(0, 10));
}

function noteLabel(note: string): string {
  switch (note) {
    case "directory-unset": return t("projects.overview.storage.note.directoryUnset");
    case "directory-missing": return t("projects.overview.storage.note.directoryMissing");
    case "directory-not-directory": return t("projects.overview.storage.note.directoryUnreadable");
    case "directory-unreadable": return t("projects.overview.storage.note.directoryUnreadable");
    case "attachment-missing": return t("projects.overview.storage.note.attachmentMissing");
    case "too-many-files": return t("projects.overview.storage.note.tooManyFiles");
    case "measurement-failed": return t("projects.overview.storage.note.measurementFailed");
    case "file-unreadable": return t("projects.overview.storage.note.fileUnreadable");
    default: return "";
  }
}

type SectionDataMap = {
  cost: OverviewCostData;
  storage: OverviewStorageData;
  tasks: OverviewTasksData;
  routines: OverviewRoutinesData;
  bots: OverviewBotsData;
};

interface SectionState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
}

function useOverviewSection<K extends OverviewSection>(projectId: string, period: OverviewPeriod, section: K): SectionState<SectionDataMap[K]> {
  const tz = useRef(typeof Date === "undefined" ? 0 : new Date().getTimezoneOffset()).current;
  const sectionKey = `${projectId}|${period}|${section}`;
  const [state, setState] = useState<{ key: string; data: SectionDataMap[K] | null; loading: boolean; error: string | null }>({
    key: sectionKey,
    data: null,
    loading: true,
    error: null,
  });
  const generation = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const load = useCallback((keepData: boolean, refreshStorage = false) => {
    const requestKey = `${projectId}|${period}|${section}`;
    const current = ++generation.current;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setState((previous) => keepData && previous.key === requestKey
      ? { ...previous, error: null }
      : { key: requestKey, data: null, loading: true, error: null });
    const params = new URLSearchParams({ period, tz: String(tz), section });
    if (refreshStorage) params.set("refreshStorage", "1");
    void api<ProjectOverviewSectionResponse>(`/api/projects/${encodeURIComponent(projectId)}/overview?${params.toString()}`, { signal: controller.signal })
      .then((body) => {
        if (current !== generation.current) return;
        const value = body[section] as SectionDataMap[K] | undefined;
        if (!value) throw new Error("missing section");
        setState({ key: requestKey, data: value, loading: false, error: null });
      })
      .catch((error: unknown) => {
        if (current !== generation.current || controller.signal.aborted) return;
        setState((previous) => ({
          key: requestKey,
          data: keepData && previous.key === requestKey ? previous.data : null,
          loading: false,
          error: error instanceof Error ? error.message : String(error),
        }));
      });
  }, [projectId, period, section, tz]);

  useEffect(() => {
    load(false);
    return () => {
      generation.current += 1;
      controllerRef.current?.abort();
    };
  }, [load]);

  const current = state.key === sectionKey ? state : { key: sectionKey, data: null, loading: true, error: null };

  useEffect(() => {
    if (section !== "storage") return;
    const storage = current.data as OverviewStorageData | null;
    if (!storage?.measuring) return;
    const timer = window.setTimeout(() => load(true), 400);
    return () => window.clearTimeout(timer);
  }, [section, current.data, load]);

  return {
    data: current.data,
    loading: current.loading,
    error: current.error,
    retry: () => load(false, section === "storage"),
  };
}

function Tag({ tone = "neutral", children, className }: { tone?: "neutral" | "muted" | "warning" | "danger" | "success" | "accent"; children: ReactNode; className?: string }) {
  return (
    <span className={cn(
      "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[10px] font-medium leading-none",
      tone === "warning" ? "border-warning/35 bg-warning/10 text-warning"
        : tone === "danger" ? "border-danger/35 bg-danger/10 text-danger"
          : tone === "success" ? "border-success/30 bg-success/10 text-success"
            : tone === "accent" ? "border-accent/30 bg-accent/10 text-accent-text"
              : tone === "muted" ? "border-transparent bg-raised/60 text-ink-tertiary"
                : "border-hairline/60 bg-inset text-ink-secondary",
      className,
    )}>
      {children}
    </span>
  );
}

function availabilityTag(availability: "complete" | "partial" | "unavailable") {
  if (availability === "partial") return <Tag tone="warning">{t("projects.overview.partial")}</Tag>;
  if (availability === "unavailable") return <Tag tone="warning">{t("projects.overview.unavailable")}</Tag>;
  return null;
}

function Skeleton({ lines = 2, className }: { lines?: number; className?: string }) {
  return (
    <div aria-busy="true" aria-label={t("projects.overview.loading")} className={cn("flex animate-pulse flex-col gap-2", className)}>
      {Array.from({ length: lines }, (_, index) => (
        <div key={index} className="h-3 rounded bg-raised/70" style={{ width: index === 0 && lines > 1 ? "62%" : index === lines - 1 ? "78%" : "100%" }} />
      ))}
    </div>
  );
}

function SectionError({ message, onRetry }: { message?: string | null; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-lg border border-danger/25 bg-danger/5 px-3 py-2.5 text-[12px] text-danger">
      <span className="flex items-start gap-1.5"><AlertCircle size={14} className="mt-0.5 shrink-0" /><span>{message || t("projects.overview.error")}</span></span>
      <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 rounded-md border border-danger/30 px-2 py-1 text-[11px] font-medium hover:bg-danger/10">
        <RefreshCw size={11} />{t("projects.overview.retry")}
      </button>
    </div>
  );
}

function CardError({ message, onRetry }: { message?: string | null; onRetry: () => void }) {
  return <SectionError message={message ? t("projects.overview.error") : undefined} onRetry={onRetry} />;
}

function MetricCard({
  label, icon, tone = "accent", value, foot, badges, ariaLabel, onClick, loading, error, onRetry, empty,
}: {
  label: string;
  icon: ReactNode;
  tone?: "accent" | "success" | "warning";
  value: ReactNode;
  foot?: ReactNode;
  badges?: ReactNode;
  ariaLabel?: string;
  onClick?: () => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  empty?: boolean;
}) {
  const body = (
    <>
      <div className="flex items-center gap-2 text-[12px] font-medium text-ink-secondary">
        <span className={cn(
          "grid size-7 shrink-0 place-items-center rounded-md",
          tone === "success" ? "bg-success/10 text-success" : tone === "warning" ? "bg-warning/10 text-warning" : "bg-accent/10 text-accent-text",
        )}>{icon}</span>
        <span className="min-w-0 truncate">{label}</span>
      </div>
      {loading ? (
        <div className="mt-2 flex flex-col gap-2">
          <div className="h-6 w-24 animate-pulse rounded bg-raised/70" />
          <div className="h-3 w-28 animate-pulse rounded bg-raised/50" />
        </div>
      ) : error ? (
        <div className="mt-2 flex flex-col items-start gap-1">
          <span className="text-[20px] font-semibold leading-6 text-ink">—</span>
          <button type="button" onClick={(event) => { event.stopPropagation(); onRetry?.(); }}
            className="inline-flex items-center gap-1 text-[10.5px] text-danger hover:underline">
            <RefreshCw size={10} />{t("projects.overview.retry")}
          </button>
        </div>
      ) : (
        <>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="text-[24px] font-semibold leading-7 tracking-tight text-ink tabular-nums">{value}</span>
            {badges}
          </div>
          {foot && <div className="mt-1 text-[11px] leading-snug text-ink-secondary">{foot}</div>}
        </>
      )}
    </>
  );
  const classes = cn(
    "flex min-w-0 flex-col rounded-xl border border-hairline/40 bg-card p-3 text-left",
    onClick && !loading && !error && "transition-colors hover:border-hairline hover:bg-raised/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
  );
  if (onClick && !loading && !error) {
    return (
      <button type="button" onClick={onClick} aria-label={ariaLabel ?? label} className={classes} data-empty={empty ? "true" : undefined}>
        {body}
      </button>
    );
  }
  return <div className={classes} data-empty={empty ? "true" : undefined}>{body}</div>;
}

function OverviewDialog({ title, description, onClose, children, footer }: {
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const titleId = useId();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div role="presentation" onClick={(event) => event.target === event.currentTarget && onClose()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby={titleId}
        className="flex max-h-[85vh] w-full max-w-[540px] flex-col rounded-2xl border border-hairline/50 bg-panel p-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="text-[15px] font-semibold text-ink">{title}</h2>
            {description && <p className="mt-1 text-[12px] text-ink-secondary">{description}</p>}
          </div>
          <button type="button" autoFocus onClick={onClose} aria-label={t("common.close")} title={t("common.close")}
            className="rounded-md p-1.5 text-ink-secondary hover:bg-control hover:text-ink"><X size={16} /></button>
        </div>
        <div className="mt-3 min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && <div className="mt-4 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

function OverviewMetrics({
  projectName, isGeneral, period, cost, storage, tasks, routines, onOpenCost, onOpenStorage, onOpenTasks, onOpenRoutines,
}: {
  projectName: string;
  isGeneral: boolean;
  period: OverviewPeriod;
  cost: SectionState<OverviewCostData>;
  storage: SectionState<OverviewStorageData>;
  tasks: SectionState<OverviewTasksData>;
  routines: SectionState<OverviewRoutinesData>;
  onOpenCost: () => void;
  onOpenStorage: () => void;
  onOpenTasks: (filter: TaskFilter) => void;
  onOpenRoutines: () => void;
}) {
  const costData = cost.data;
  const storageData = storage.data;
  const tasksData = tasks.data;
  const routinesData = routines.data;
  const costFoot = costData?.executionDurationMs === null
    ? t("projects.overview.metrics.noDuration")
    : costData ? t("projects.overview.metrics.hoursRecorded", { hours: formatHours(costData.executionDurationMs) }) : undefined;
  const periodLabel = t(PERIOD_LABEL_KEY[period]);
  const storageMeasuring = storageData?.measuring === true && !storageData.measuredAt;
  return (
    <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-label={t("projects.overview.metrics.label")}>
      <MetricCard
        label={t("projects.overview.metrics.cost")}
        icon={<DollarSign size={15} />}
        value={costData?.totalUsd === null ? "—" : costData ? formatUsd(costData.totalUsd) : ""}
        badges={<>{costData && availabilityTag(costData.availability)}{costData && costData.estimatedUsd !== null ? <Tag tone="warning">{t("projects.overview.metrics.estimated")}</Tag> : null}</>}
        foot={costFoot}
        ariaLabel={`${t("projects.overview.metrics.cost")} · ${t("projects.overview.cost.details")}`}
        onClick={onOpenCost}
        loading={cost.loading}
        error={cost.error}
        onRetry={cost.retry}
        empty={(costData?.totalUsd ?? 0) === 0 && costData?.availability === "complete"}
      />
      <MetricCard
        label={t("projects.overview.metrics.storage")}
        icon={<HardDrive size={15} />}
        value={storageData?.totalBytes === null || storageData?.totalBytes === undefined ? "—" : formatBytes(storageData.totalBytes)}
        badges={storageData ? availabilityTag(storageData.availability) : null}
        foot={storageMeasuring ? t("projects.overview.storage.measuring") : t("projects.overview.metrics.storageFoot")}
        ariaLabel={`${t("projects.overview.metrics.storage")} · ${t("projects.overview.storage.details")}`}
        onClick={onOpenStorage}
        loading={storage.loading || storageMeasuring}
        error={storage.error}
        onRetry={storage.retry}
        empty={storageData?.availability === "complete" && storageData.totalBytes === 0}
      />
      <MetricCard
        label={t("projects.overview.metrics.inProgress")}
        icon={<Clock size={15} />}
        tone="warning"
        value={tasksData ? tasksData.inProgressCount : ""}
        foot={tasksData ? t("projects.overview.metrics.blocked", { count: tasksData.blockedCount }) : undefined}
        ariaLabel={`${t("projects.overview.metrics.inProgress")} · ${periodLabel}`}
        onClick={() => onOpenTasks("inProgress")}
        loading={tasks.loading}
        error={tasks.error}
        onRetry={tasks.retry}
        empty={tasksData?.inProgressCount === 0 && tasksData?.blockedCount === 0}
      />
      <MetricCard
        label={t("projects.overview.metrics.completed")}
        icon={<CheckCircle2 size={15} />}
        tone="success"
        value={tasksData ? tasksData.completedCount : ""}
        foot={tasksData ? t("projects.overview.metrics.completedFoot") : undefined}
        ariaLabel={`${t("projects.overview.metrics.completed")} · ${periodLabel}`}
        onClick={() => onOpenTasks("completed")}
        loading={tasks.loading}
        error={tasks.error}
        onRetry={tasks.retry}
        empty={tasksData?.completedCount === 0}
      />
      <MetricCard
        label={t("projects.overview.metrics.routines")}
        icon={<ListChecks size={15} />}
        value={routinesData ? routinesData.runCount : ""}
        foot={routinesData
          ? routinesData.runCount === 0
            ? t("projects.overview.metrics.noRuns")
            : t("projects.overview.metrics.successRate", { percent: formatPercent(routinesData.successRate ?? 0).replace("%", "") })
          : undefined}
        ariaLabel={`${t("projects.overview.metrics.routines")} · ${isGeneral ? t("projects.overview.subtitleGeneral") : projectName}`}
        onClick={onOpenRoutines}
        loading={routines.loading}
        error={routines.error}
        onRetry={routines.retry}
        empty={routinesData?.runCount === 0}
      />
    </div>
  );
}

function niceStep(peak: number): number {
  if (!(peak > 0)) return 0.25;
  const raw = peak / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const normalized = raw / magnitude;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return step * magnitude;
}

function BotCostChart({ cost, onOpenDetails }: {
  cost: SectionState<OverviewCostData>;
  onOpenDetails: () => void;
}) {
  const [activeDate, setActiveDate] = useState<string | null>(null);
  const data = cost.data;
  const days = data?.daily ?? [];
  const peak = Math.max(0, ...days.map((day) => day.totalUsd ?? 0));
  const step = niceStep(peak);
  const max = step * 4;
  const ticks = [4, 3, 2, 1, 0];
  const legend = (data?.byBot ?? []).filter((bot) => bot.turns > 0);
  const activeDay = activeDate ? days.find((day) => day.date === activeDate) ?? null : null;
  const labelEvery = days.length <= 14 ? 1 : Math.ceil(days.length / 8);
  const scrollMinWidth = Math.max(days.length * (days.length <= 7 ? 34 : 18), 220);
  const activeLabel = activeDay ? formatDayShort(activeDay.date) : "";
  const dayTotalText = (day: { totalUsd: number | null; availability: "complete" | "partial" | "unavailable" }) =>
    day.availability === "unavailable" || day.totalUsd === null ? t("projects.overview.cost.unavailable") : formatUsd(day.totalUsd);

  return (
    <section className={CARD} aria-labelledby="overview-cost-title">
      <div className="flex items-start justify-between gap-2 px-4 pt-4">
        <div className="min-w-0">
          <h3 id="overview-cost-title" className="text-[13.5px] font-semibold text-ink">{t("projects.overview.cost.title")}</h3>
          <p className="mt-0.5 text-[11px] text-ink-secondary">{t("projects.overview.cost.subtitle")}</p>
        </div>
        <button type="button" onClick={onOpenDetails} disabled={!data}
          className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-accent-text hover:underline disabled:opacity-40">
          {t("projects.overview.cost.details")}
        </button>
      </div>
      <div className="px-4 pb-4 pt-3">
        {cost.loading ? <Skeleton lines={4} className="py-4" /> : cost.error ? (
          <CardError message={cost.error} onRetry={cost.retry} />
        ) : !data ? null : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-[22px] font-semibold tracking-tight text-ink tabular-nums">
                  {data.totalUsd === null ? "—" : formatUsd(data.totalUsd)}
                </strong>
                {availabilityTag(data.availability)}
                {data.estimatedUsd !== null && <Tag tone="warning">{t("projects.overview.metrics.estimated")}</Tag>}
              </div>
              {ledgerLegend(legend)}
            </div>
            {data.unpricedTurns > 0 && <p className="mt-1.5 text-[11px] text-warning">{t("projects.overview.cost.unpricedNote", { count: data.unpricedTurns })}</p>}
            {data.turns === 0 ? (
              <div className="flex min-h-[132px] items-center justify-center text-[12px] text-ink-secondary">{t("projects.overview.cost.empty")}</div>
            ) : (
              <>
                <div className="mt-3 flex min-w-0 gap-2">
                  <div className="flex h-[116px] w-9 shrink-0 flex-col justify-between text-right text-[10px] tabular-nums text-ink-tertiary" aria-hidden="true">
                    {ticks.map((tick) => <span key={tick} className="leading-none">{formatCompactUsd(tick * step)}</span>)}
                  </div>
                  <div className="min-w-0 flex-1 overflow-x-auto pb-1">
                    <div style={{ minWidth: scrollMinWidth }}>
                      <div className="grid h-[116px] items-end gap-[3px] rounded border-b border-l border-hairline/50 bg-[linear-gradient(to_top,transparent_calc(25%-0.5px),var(--color-hairline)_25%,transparent_calc(25%+0.5px),transparent_calc(50%-0.5px),var(--color-hairline)_50%,transparent_calc(50%+0.5px),transparent_calc(75%-0.5px),var(--color-hairline)_75%,transparent_calc(75%+0.5px))] px-1 pt-1"
                        style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
                        {days.map((day) => {
                          const total = day.totalUsd ?? 0;
                          const height = Math.max(0, Math.min(100, (total / max) * 100));
                          const selected = activeDate === day.date;
                          const breakdown = day.bots.map((bot) => `${bot.botName}: ${bot.costUsd === null ? t("projects.overview.cost.unavailable") : formatUsd(bot.costUsd)}`).join(", ");
                          const aria = t("projects.overview.cost.dayAria", {
                            date: formatDayShort(day.date),
                            total: dayTotalText(day),
                            breakdown: breakdown || t("projects.overview.cost.empty"),
                          });
                          return (
                            <button key={day.date} type="button" data-cost-day={day.date} aria-label={aria} aria-pressed={selected}
                              title={aria}
                              onMouseEnter={() => setActiveDate(day.date)}
                              onFocus={() => setActiveDate(day.date)}
                              onClick={() => setActiveDate(day.date)}
                              className={cn(
                                "group relative flex h-full min-w-0 items-end justify-center rounded-t outline-none focus-visible:ring-2 focus-visible:ring-focus",
                                selected && "bg-accent/5",
                              )}>
                              {day.availability === "unavailable" ? (
                                <span aria-hidden="true" className="mb-0 h-full w-full max-w-[26px] rounded-t border border-dashed border-warning/60 bg-warning/5" />
                              ) : (
                                <span className={cn(
                                  "relative flex w-full max-w-[26px] flex-col-reverse overflow-hidden rounded-t",
                                  day.availability === "partial" && "border border-dashed border-warning/60",
                                )} style={{ height: `${height}%` }}>
                                  {day.bots.filter((bot) => (bot.costUsd ?? 0) > 0).map((bot) => (
                                    <span key={bot.botId} aria-hidden="true" className="block w-full"
                                      style={{ height: `${total > 0 ? ((bot.costUsd ?? 0) / total) * 100 : 0}%`, backgroundColor: botColor(bot.botId) }} />
                                  ))}
                                </span>
                              )}
                              {total === 0 && day.availability === "complete" && (
                                <span aria-hidden="true" className="absolute bottom-0 h-px w-2 rounded bg-hairline" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-1 grid gap-[3px] px-1"
                        style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
                        {days.map((day, index) => (
                          <span key={day.date} className="overflow-hidden whitespace-nowrap text-center text-[9.5px] leading-3 text-ink-tertiary tabular-nums">
                            {index === 0 || index === days.length - 1 || index % labelEvery === 0 ? formatDayShort(day.date) : ""}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
                <div aria-live="polite" className="mt-2 min-h-[32px] rounded-lg bg-inset/60 px-2.5 py-2 text-[11.5px] leading-snug text-ink-secondary">
                  {activeDay ? (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-medium text-ink">{activeLabel}</span>
                      <span>{t("projects.overview.cost.dayTotal")}: <b className="font-medium text-ink tabular-nums">{dayTotalText(activeDay)}</b></span>
                      {activeDay.availability !== "complete" && availabilityTag(activeDay.availability)}
                      {activeDay.bots.length > 0 ? activeDay.bots.map((bot) => (
                        <span key={bot.botId} className="inline-flex items-center gap-1">
                          <span aria-hidden="true" className="size-2 rounded-[2px]" style={{ backgroundColor: botColor(bot.botId) }} />
                          {bot.botName}: {bot.costUsd === null ? t("projects.overview.cost.unavailable") : formatUsd(bot.costUsd)}
                        </span>
                      )) : <span>{t("projects.overview.cost.empty")}</span>}
                    </div>
                  ) : t("projects.overview.cost.readout")}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function ledgerLegend(legend: BotCostSummary[]) {
  if (!legend.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-secondary">
      {legend.map((bot) => (
        <span key={bot.botId} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2 rounded-[2px]" style={{ backgroundColor: botColor(bot.botId) }} />
          <span className="max-w-[130px] truncate" title={bot.botName}>{bot.botName}</span>
        </span>
      ))}
    </div>
  );
}

function storageLegendItems(data: OverviewStorageData): Array<{ key: StorageCategoryKey; bytes: number; percent: number }> {
  const measured = data.categories.flatMap((category) => category.bytes === null ? [] : [{ key: category.key, bytes: category.bytes }]);
  const total = measured.reduce((sum, category) => sum + category.bytes, 0);
  return measured.map((category) => ({
    key: category.key,
    bytes: category.bytes,
    percent: total > 0 ? (category.bytes / total) * 100 : 0,
  }));
}

function storagePieStyle(data: OverviewStorageData): string {
  const items = storageLegendItems(data);
  const total = items.reduce((sum, item) => sum + item.bytes, 0);
  if (total <= 0) return "";
  let angle = 0;
  const stops = items.map((item) => {
    const start = angle;
    angle += (item.bytes / total) * 100;
    return `${STORAGE_COLORS[item.key]} ${start}% ${angle}%`;
  });
  return `conic-gradient(${stops.join(", ")})`;
}

function StorageBreakdown({ storage, onOpenDetails }: {
  storage: SectionState<OverviewStorageData>;
  onOpenDetails: () => void;
}) {
  const data = storage.data;
  const measuring = data?.measuring === true && !data.measuredAt;
  const legend = data ? storageLegendItems(data) : [];
  const pie = data ? storagePieStyle(data) : "";
  const ariaLabel = legend.map((item) => `${t(STORAGE_LABEL_KEY[item.key])}: ${formatBytes(item.bytes)}, ${formatPercent(item.percent)}`).join("; ");
  return (
    <section className={CARD} aria-labelledby="overview-storage-title">
      <div className="flex items-start justify-between gap-2 px-4 pt-4">
        <div className="min-w-0">
          <h3 id="overview-storage-title" className="text-[13.5px] font-semibold text-ink">{t("projects.overview.storage.title")}</h3>
          <p className="mt-0.5 text-[11px] text-ink-secondary">{t("projects.overview.storage.subtitle")}</p>
        </div>
        <button type="button" onClick={onOpenDetails} disabled={!data}
          className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-accent-text hover:underline disabled:opacity-40">
          {t("projects.overview.storage.details")}
        </button>
      </div>
      <div className="px-4 pb-4 pt-3">
        {storage.loading ? <Skeleton lines={4} className="py-4" /> : storage.error ? (
          <CardError message={storage.error} onRetry={storage.retry} />
        ) : !data ? null : measuring ? (
          <div aria-busy="true" className="flex items-center gap-3 py-3">
            <div className="size-[92px] animate-pulse rounded-full bg-raised/70" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton lines={2} />
              <span className="text-[11.5px] text-ink-secondary">{t("projects.overview.storage.measuring")}</span>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-[22px] font-semibold tracking-tight text-ink tabular-nums">
                  {data.totalBytes === null ? "—" : formatBytes(data.totalBytes)}
                </strong>
                <span className="text-[11px] text-ink-secondary">{t("projects.overview.storage.total")}</span>
                {availabilityTag(data.availability)}
              </div>
              {data.measuredAt && <span className="text-[10.5px] text-ink-tertiary">{t("projects.overview.storage.measuredAt", { when: formatDateTime(data.measuredAt) })}</span>}
            </div>
            {data.availability === "unavailable" && (
              <div className="mt-3 rounded-lg border border-warning/25 bg-warning/5 px-3 py-2.5 text-[12px] text-warning">
                <p>{t("projects.overview.storage.unavailableNote")}</p>
                <button type="button" onClick={() => storage.retry()}
                  className="mt-2 inline-flex items-center gap-1 rounded-md border border-warning/35 px-2 py-1 text-[11px] font-medium hover:bg-warning/10">
                  <RefreshCw size={11} />{t("projects.overview.retry")}
                </button>
              </div>
            )}
            {data.availability === "partial" && (
              <p className="mt-3 rounded-lg border border-warning/25 bg-warning/5 px-3 py-2.5 text-[11.5px] text-warning">
                {t("projects.overview.storage.partialNote")}
                {(data.notes ?? []).map((note) => noteLabel(note)).filter(Boolean).length > 0 && (
                  <span className="mt-1 block">{(data.notes ?? []).map((note) => noteLabel(note)).filter(Boolean).join(" · ")}</span>
                )}
              </p>
            )}
            {data.availability === "complete" && data.totalBytes === 0 ? (
              <div className="flex min-h-[120px] items-center justify-center text-[12px] text-ink-secondary">{t("projects.overview.storage.empty")}</div>
            ) : data.totalBytes !== null && data.totalBytes > 0 ? (
              <div className="mt-3 flex flex-wrap items-center gap-4 sm:flex-nowrap">
                <div role="img" aria-label={ariaLabel || t("projects.overview.storage.title")} className="size-[128px] shrink-0 rounded-full border border-hairline/50"
                  style={pie ? ({ background: pie } as CSSProperties) : { background: "var(--color-inset)" }} />
                <ul className="flex min-w-0 flex-1 flex-col gap-1.5">
                  {data.categories.map((category) => {
                    const item = legend.find((entry) => entry.key === category.key);
                    return (
                      <li key={category.key} className="flex min-w-0 items-center gap-2 text-[11.5px]">
                        <span aria-hidden="true" className="size-2.5 shrink-0 rounded-[2px]" style={{ backgroundColor: STORAGE_COLORS[category.key] }} />
                        <span className="min-w-0 flex-1 break-words text-ink-secondary">{t(STORAGE_LABEL_KEY[category.key])}</span>
                        <span className="shrink-0 tabular-nums font-medium text-ink">{category.bytes === null ? "—" : formatBytes(category.bytes)}</span>
                        <span className="w-10 shrink-0 text-right tabular-nums text-ink-tertiary">{item ? formatPercent(item.percent) : "—"}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
            <p className="mt-3 text-[10.5px] text-ink-tertiary">{t("projects.overview.storage.note")}</p>
          </>
        )}
      </div>
    </section>
  );
}

function TasksCard({ tasks, bots, filter, onFilterChange, onOpenTask, onViewConversations }: {
  tasks: SectionState<OverviewTasksData>;
  bots: Bot[];
  filter: TaskFilter;
  onFilterChange: (filter: TaskFilter) => void;
  onOpenTask: (item: OverviewTaskItem) => void;
  onViewConversations: () => void;
}) {
  const data = tasks.data;
  const botById = useMemo(() => new Map(bots.map((bot) => [bot.id, bot])), [bots]);
  const items = data
    ? data.recent.filter((item) => filter === "all" || item.status === filter)
    : [];
  const filters: TaskFilter[] = ["all", "inProgress", "completed", "blocked"];
  const filterKey = {
    all: "projects.overview.tasks.filter.all",
    inProgress: "projects.overview.tasks.filter.inProgress",
    completed: "projects.overview.tasks.filter.completed",
    blocked: "projects.overview.tasks.filter.blocked",
  } as const;
  return (
    <section className={CARD} aria-labelledby="overview-tasks-title">
      <div className="flex items-start justify-between gap-2 px-4 pt-4">
        <div className="min-w-0">
          <h3 id="overview-tasks-title" className="text-[13.5px] font-semibold text-ink">{t("projects.overview.tasks.title")}</h3>
          <p className="mt-0.5 text-[11px] text-ink-secondary">{t("projects.overview.tasks.subtitle")}</p>
        </div>
        <button type="button" onClick={onViewConversations}
          className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-accent-text hover:underline">
          {t("projects.overview.tasks.seeAll")}
        </button>
      </div>
      <div className="flex flex-wrap gap-1 px-4 pt-3" role="group" aria-label={t("projects.overview.tasks.filters")}>
        {filters.map((option) => (
          <button key={option} type="button" aria-pressed={filter === option}
            onClick={() => onFilterChange(option)}
            className={cn(
              "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
              filter === option ? "border-accent/40 bg-accent/10 text-accent-text" : "border-hairline/50 bg-inset/40 text-ink-secondary hover:text-ink",
            )}>
            {t(filterKey[option])}
          </button>
        ))}
      </div>
      <div className="px-4 pb-4 pt-3">
        {tasks.loading ? <Skeleton lines={4} className="py-3" /> : tasks.error ? (
          <CardError message={tasks.error} onRetry={tasks.retry} />
        ) : !data ? null : (
          <>
            {data.availability !== "complete" && <div className="mb-2">{availabilityTag(data.availability)}</div>}
            {items.length === 0 ? (
              <div className="flex min-h-[96px] items-center justify-center rounded-lg border border-dashed border-hairline/50 px-3 text-center text-[12px] text-ink-secondary">
                {t("projects.overview.tasks.empty")}
              </div>
            ) : (
              <div className="max-h-[260px] overflow-y-auto overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-hairline/40 text-[10.5px] uppercase tracking-wide text-ink-tertiary">
                      <th scope="col" className="py-2 pr-2 font-medium">{t("projects.overview.tasks.column.task")}</th>
                      <th scope="col" className="px-2 py-2 font-medium">{t("projects.overview.tasks.column.bot")}</th>
                      <th scope="col" className="py-2 pl-2 font-medium">{t("projects.overview.tasks.column.status")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline/30">
                    {items.map((item) => (
                      <tr key={`${item.roomId ?? item.botId ?? "task"}:${item.threadId}`} data-task-status={item.status}>
                        <td className="py-2 pr-2 align-middle">
                          <button type="button" onClick={() => onOpenTask(item)}
                            className="block w-full break-words text-left text-[12px] font-medium leading-snug text-ink outline-none hover:text-accent-text focus-visible:rounded focus-visible:ring-1 focus-visible:ring-focus"
                            title={item.title}>
                            {item.title}
                          </button>
                        </td>
                        <td className="px-2 py-2 align-middle">
                          <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-ink-secondary">
                            {item.roomId ? <MessagesSquare size={13} className="shrink-0 text-ink-tertiary" />
                              : item.botId && botById.get(item.botId) ? <BotAvatar bot={botById.get(item.botId)!} size={18} animated={false} />
                                : item.botId ? <BotAvatarName name={item.botName ?? item.botId} /> : <BotIcon size={13} className="shrink-0 text-ink-tertiary" />}
                            <span className="min-w-0 break-words">{item.roomName ?? item.botName ?? t("projects.overview.tasks.unowned")}</span>
                          </span>
                        </td>
                        <td className="py-2 pl-2 align-middle">
                          <span className={cn("inline-flex items-center whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[10px] font-medium leading-none", TASK_TONE[item.status])}>
                            {t(TASK_STATUS_KEY[item.status])}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function BotAvatarName({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center rounded-full bg-inset text-[9px] font-semibold text-ink-secondary">
      {name.trim().slice(0, 1).toUpperCase() || "?"}
    </span>
  );
}

function routineStatusTone(status: OverviewRoutineRun["status"]): string {
  if (status === "completed") return "border-success/30 bg-success/10 text-success";
  if (status === "failed") return "border-danger/30 bg-danger/10 text-danger";
  if (status === "cancelled" || status === "missed") return "border-warning/30 bg-warning/10 text-warning";
  return "border-hairline/60 bg-inset text-ink-secondary";
}

function RoutineRunsCard({ routines, onOpenRoutines, onOpenRoutineRun }: {
  routines: SectionState<OverviewRoutinesData>;
  onOpenRoutines: () => void;
  onOpenRoutineRun: (run: OverviewRoutineRun) => void;
}) {
  const data = routines.data;
  return (
    <section className={CARD} aria-labelledby="overview-routines-title">
      <div className="flex items-start justify-between gap-2 px-4 pt-4">
        <div className="min-w-0">
          <h3 id="overview-routines-title" className="text-[13.5px] font-semibold text-ink">{t("projects.overview.routines.title")}</h3>
          <p className="mt-0.5 text-[11px] text-ink-secondary">{t("projects.overview.routines.subtitle")}</p>
        </div>
        <button type="button" onClick={onOpenRoutines}
          className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-accent-text hover:underline">
          {t("projects.overview.routines.seeAll")}
        </button>
      </div>
      <div className="px-4 pb-4 pt-3">
        {routines.loading ? <Skeleton lines={4} className="py-3" /> : routines.error ? (
          <CardError message={routines.error} onRetry={routines.retry} />
        ) : !data ? null : (
          <>
            <div className="grid grid-cols-3 gap-2 rounded-lg border border-hairline/40 bg-inset/30 px-3 py-2.5 sm:grid-cols-4">
              <div><b className="block text-[18px] font-semibold leading-6 text-ink tabular-nums">{data.runCount}</b><span className="text-[10.5px] text-ink-secondary">{t("projects.overview.routines.executed")}</span></div>
              <div><b className="block text-[18px] font-semibold leading-6 text-success tabular-nums">{data.successCount}</b><span className="text-[10.5px] text-ink-secondary">{t("projects.overview.routines.success")}</span></div>
              <div><b className="block text-[18px] font-semibold leading-6 text-danger tabular-nums">{data.failureCount}</b><span className="text-[10.5px] text-ink-secondary">{t("projects.overview.routines.failures")}</span></div>
              {data.otherTerminalCount > 0 && (
                <div><b className="block text-[18px] font-semibold leading-6 text-warning tabular-nums">{data.otherTerminalCount}</b><span className="text-[10.5px] text-ink-secondary">{t("projects.overview.routines.other")}</span></div>
              )}
            </div>
            {data.recent.length === 0 ? (
              <div className="mt-3 flex min-h-[80px] items-center justify-center rounded-lg border border-dashed border-hairline/50 px-3 text-center text-[12px] text-ink-secondary">
                {t("projects.overview.routines.empty")}
              </div>
            ) : (
              <ul className="mt-2 flex flex-col divide-y divide-hairline/30">
                {data.recent.map((run) => (
                  <li key={run.id}>
                    <button type="button" onClick={() => onOpenRoutineRun(run)}
                      className="flex w-full items-center gap-3 rounded-md px-1.5 py-2.5 text-left transition-colors hover:bg-raised/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                      title={run.error}>
                      <div className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] font-medium text-ink">{run.routineName}</span>
                        <span className="mt-0.5 block truncate text-[10.5px] text-ink-secondary">
                          {run.botName ?? t("projects.overview.routines.missingBot")} · {formatRelative(run.finishedAt ?? run.scheduledFor)}
                        </span>
                      </div>
                      <span className={cn("inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[10px] font-medium leading-none", routineStatusTone(run.status))}>
                        {t(ROUTINE_STATUS_KEY[run.status])}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function botCostText(costUsd: number | null): string {
  return costUsd === null ? "—" : formatUsd(costUsd);
}

function ScopeBotsCard({ bots, storeBots, project, onOpenBot, onOpenBotsManagement }: {
  bots: SectionState<OverviewBotsData>;
  storeBots: Bot[];
  project: ProjectOverviewProps["project"];
  onOpenBot: (projectId: string, botId: string) => void;
  onOpenBotsManagement: () => void;
}) {
  const storeById = useMemo(() => new Map(storeBots.map((bot) => [bot.id, bot])), [storeBots]);
  const data = bots.data;
  const title = project.builtin ? t("projects.overview.bots.titleGeneral") : t("projects.overview.bots.titleProject");
  return (
    <section className={CARD} aria-labelledby="overview-bots-title">
      <div className="flex items-start justify-between gap-2 px-4 pt-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="overview-bots-title" className="text-[13.5px] font-semibold text-ink">{title}</h3>
            {data && <Tag tone="muted">{data.bots.length}</Tag>}
          </div>
          <p className="mt-0.5 text-[11px] text-ink-secondary">{t("projects.overview.bots.subtitle")}</p>
        </div>
        <button type="button" onClick={onOpenBotsManagement}
          className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-accent-text hover:underline">
          {t("projects.overview.bots.manage")}
        </button>
      </div>
      <div className="px-4 pb-4 pt-3">
        {bots.loading ? <Skeleton lines={4} className="py-3" /> : bots.error ? (
          <CardError message={bots.error} onRetry={bots.retry} />
        ) : !data ? null : data.bots.length === 0 ? (
          <div className="flex min-h-[96px] items-center justify-center rounded-lg border border-dashed border-hairline/50 px-3 text-center text-[12px] text-ink-secondary">
            {t("projects.overview.bots.empty")}
          </div>
        ) : (
          <ul className="divide-y divide-hairline/30">
            {data.bots.map((bot) => (
              <li key={bot.id}>
                <button type="button" onClick={() => onOpenBot(project.id, bot.id)}
                  aria-label={t("projects.overview.bots.openConversation", { name: bot.name })}
                  className="flex w-full flex-wrap items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-raised/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
                  {storeById.get(bot.id)
                    ? <BotAvatar bot={storeById.get(bot.id)!} size={30} animated={false} />
                    : <span className="grid size-[30px] shrink-0 place-items-center rounded-full bg-inset text-[11px] font-semibold text-ink-secondary">{bot.name.trim().slice(0, 1).toUpperCase() || "?"}</span>}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="min-w-0 max-w-full truncate text-[12.5px] font-medium text-ink">{bot.name}</span>
                      {bot.chief && (
                        <Tag tone="neutral"><Crown size={10} className="text-accent" />{t("projects.chief")}</Tag>
                      )}
                    </div>
                    {bot.title && <span className="mt-0.5 block truncate text-[11px] text-ink-secondary">{bot.title}</span>}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-secondary">
                      <span aria-hidden="true" className={cn("size-2 rounded-full", BOT_STATUS_TONE[bot.status])} />
                      {t(BOT_STATUS_KEY[bot.status])}
                    </span>
                    <div className="min-w-[86px] text-right">
                      <span className="flex items-center justify-end gap-1 text-[12px] font-medium tabular-nums text-ink">
                        {botCostText(bot.costUsd)}
                        {bot.costAvailability !== "complete" && availabilityTag(bot.costAvailability)}
                      </span>
                      <span className="block text-[10.5px] text-ink-tertiary">{t("projects.overview.bots.openTasks", { count: bot.openTasks })}</span>
                    </div>
                    <ChevronRight size={14} className="shrink-0 text-ink-tertiary" />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export function ProjectOverview({
  project, bots, period, onPeriodChange, onOpenBot, onOpenTask, onOpenRoutines, onOpenRoutineRun, onOpenBotsManagement,
  onViewConversations, onOpenUsage,
}: ProjectOverviewProps) {
  const cost = useOverviewSection(project.id, period, "cost");
  const storage = useOverviewSection(project.id, period, "storage");
  const tasks = useOverviewSection(project.id, period, "tasks");
  const routines = useOverviewSection(project.id, period, "routines");
  const botsSection = useOverviewSection(project.id, period, "bots");
  const [taskFilter, setTaskFilter] = useState<TaskFilter>("all");
  const [dialog, setDialog] = useState<"cost" | "storage" | null>(null);
  const tasksRef = useRef<HTMLDivElement>(null);
  const isGeneral = Boolean(project.builtin);

  const focusTasks = (filter: TaskFilter) => {
    setTaskFilter(filter);
    const node = tasksRef.current;
    if (node && typeof node.focus === "function") node.focus({ preventScroll: true });
    if (node && typeof node.scrollIntoView === "function") node.scrollIntoView({ block: "nearest" });
  };

  const costLegend = cost.data?.byBot ?? [];
  const storageData = storage.data;
  const storageLegend = storageData ? storageLegendItems(storageData) : [];

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-6 py-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[18px] font-semibold tracking-tight text-ink">{t("projects.overview.tab")}</h2>
          <p className="mt-0.5 text-[12px] text-ink-secondary">{isGeneral ? t("projects.overview.subtitleGeneral") : t("projects.overview.subtitleProject")}</p>
        </div>
        <label className="flex items-center gap-2 text-[11px] text-ink-secondary">
          <span>{t("projects.overview.periodLabel")}</span>
          <select value={period} onChange={(event) => onPeriodChange(event.target.value as OverviewPeriod)}
            aria-label={t("projects.overview.periodLabel")}
            className="rounded-lg border border-hairline/50 bg-card px-2.5 py-1.5 text-[12px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
            {PERIODS.map((option) => <option key={option} value={option}>{t(PERIOD_LABEL_KEY[option])}</option>)}
          </select>
        </label>
      </div>
      <OverviewMetrics
        projectName={project.name}
        isGeneral={isGeneral}
        period={period}
        cost={cost}
        storage={storage}
        tasks={tasks}
        routines={routines}
        onOpenCost={() => setDialog("cost")}
        onOpenStorage={() => setDialog("storage")}
        onOpenTasks={focusTasks}
        onOpenRoutines={onOpenRoutines}
      />
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.48fr)_minmax(0,1fr)]">
        <BotCostChart cost={cost} onOpenDetails={() => setDialog("cost")} />
        <StorageBreakdown storage={storage} onOpenDetails={() => setDialog("storage")} />
      </div>
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.48fr)_minmax(0,1fr)]">
        <div ref={tasksRef} tabIndex={-1} className="min-w-0 outline-none">
          <TasksCard tasks={tasks} bots={bots} filter={taskFilter} onFilterChange={setTaskFilter} onOpenTask={onOpenTask} onViewConversations={onViewConversations} />
        </div>
        <RoutineRunsCard routines={routines} onOpenRoutines={onOpenRoutines} onOpenRoutineRun={onOpenRoutineRun} />
      </div>
      <ScopeBotsCard bots={botsSection} storeBots={bots} project={project} onOpenBot={onOpenBot} onOpenBotsManagement={onOpenBotsManagement} />
      {dialog === "cost" && cost.data && (
        <OverviewDialog
          title={t("projects.overview.cost.dialogTitle")}
          description={`${project.name} · ${t(PERIOD_LABEL_KEY[period])}`}
          onClose={() => setDialog(null)}
          footer={(
            <>
              <button type="button" className="ui-button ui-button-sm" onClick={onOpenUsage}>{t("projects.overview.cost.openUsage")}</button>
              <button type="button" className="ui-button ui-button-sm" onClick={() => setDialog(null)}>{t("common.close")}</button>
            </>
          )}>
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2 border-b border-hairline/40 pb-2 text-[12px]">
              <span className="font-medium text-ink">{t("projects.overview.cost.total")}</span>
              <span className="flex items-center gap-2 font-semibold tabular-nums text-ink">
                {cost.data.totalUsd === null ? "—" : formatUsd(cost.data.totalUsd)}
                {availabilityTag(cost.data.availability)}
                {cost.data.estimatedUsd !== null && <Tag tone="warning">{t("projects.overview.metrics.estimated")}</Tag>}
              </span>
            </div>
            {costLegend.map((bot) => (
              <div key={bot.botId} className="flex items-center justify-between gap-3 py-1.5 text-[12px]">
                <span className="flex min-w-0 items-center gap-2">
                  <span aria-hidden="true" className="size-2.5 shrink-0 rounded-[2px]" style={{ backgroundColor: botColor(bot.botId) }} />
                  <span className="min-w-0 break-words text-ink">{bot.botName}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2 tabular-nums text-ink">
                  {cost.data && bot.executionDurationMs !== null && bot.executionDurationMs > 0 ? <span className="text-[11px] text-ink-secondary">{formatHours(bot.executionDurationMs)} h</span> : null}
                  <span className="text-[11px] text-ink-tertiary">{t("projects.overview.cost.dialogTurnCount", { count: bot.turns })}</span>
                  {bot.estimatedUsd !== null && <Tag tone="warning">{t("projects.overview.metrics.estimated")}</Tag>}
                  {availabilityTag(bot.availability)}
                  <span className="min-w-[72px] text-right font-medium">{bot.costUsd === null ? "—" : formatUsd(bot.costUsd)}</span>
                </span>
              </div>
            ))}
            {cost.data.unpricedTurns > 0 && <p className="mt-2 text-[11.5px] text-warning">{t("projects.overview.cost.unpricedNote", { count: cost.data.unpricedTurns })}</p>}
          </div>
        </OverviewDialog>
      )}
      {dialog === "storage" && storageData && (
        <OverviewDialog
          title={t("projects.overview.storage.dialogTitle")}
          description={`${project.name}${storageData.measuredAt ? ` · ${t("projects.overview.storage.measuredAt", { when: formatDateTime(storageData.measuredAt) })}` : ""}`}
          onClose={() => setDialog(null)}
          footer={<button type="button" className="ui-button ui-button-sm" onClick={() => setDialog(null)}>{t("common.close")}</button>}>
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 border-b border-hairline/40 pb-2 text-[12px]">
              <span className="font-medium text-ink">{t("projects.overview.storage.total")}</span>
              <span className="flex items-center gap-2 font-semibold tabular-nums text-ink">
                {storageData.totalBytes === null ? "—" : formatBytes(storageData.totalBytes)}
                {availabilityTag(storageData.availability)}
              </span>
            </div>
            {storageData.categories.map((category) => {
              const item = storageLegend.find((entry) => entry.key === category.key);
              return (
                <div key={category.key} className="flex items-start gap-2 py-1.5 text-[12px]">
                  <span aria-hidden="true" className="mt-0.5 size-2.5 shrink-0 rounded-[2px]" style={{ backgroundColor: STORAGE_COLORS[category.key] }} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-ink">{t(STORAGE_LABEL_KEY[category.key])}</span>
                      <span className="tabular-nums text-ink">{category.bytes === null ? "—" : formatBytes(category.bytes)} · {item ? formatPercent(item.percent) : "—"}</span>
                    </div>
                    {category.notes?.length ? <span className="mt-0.5 block text-[11px] text-warning">{category.notes.map(noteLabel).filter(Boolean).join(" · ")}</span> : null}
                  </div>
                </div>
              );
            })}
            {storageData.notes?.length ? <p className="mt-1 text-[11px] text-warning">{storageData.notes.map(noteLabel).filter(Boolean).join(" · ")}</p> : null}
            <p className="mt-1 text-[11px] text-ink-tertiary">{t("projects.overview.storage.note")}</p>
          </div>
        </OverviewDialog>
      )}
    </div>
  );
}
