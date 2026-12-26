import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Archive, ArchiveRestore, ArrowUpRight, Bot as BotIcon, Brain, ChevronDown, ChevronRight, Clock,
  Crown, Folder, FolderKanban, FolderOpen, House, Layers, MessagesSquare,
  MoreHorizontal, Plus, Search, Trash2, Workflow as WorkflowIcon, X,
} from "lucide-react";

import { BotAvatar } from "@/components/Avatar";
import { BotModelBadge } from "@/components/BotModelBadge";
import { ChatView } from "@/components/ChatView";
import { BotProjectDialog } from "@/components/BotProjects";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { GlassBar, GlassScrollFrame, GlassScroller } from "@/components/GlassScrollFrame";
import { GroupView } from "@/components/GroupView";
import { useDesktopCapabilities } from "@/components/DesktopCapabilities";
import { SidebarEdgeToggle } from "@/components/SidebarSimpleTop";
import { useCloudOwner } from "@/components/CloudOwner";
import { MimirWorkspaceButton } from "@/mimir/MimirTopBar";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { api, ApiError, useStore, type Bot, type Group, type Task } from "@/state/store";
import { GENERAL_PROJECT_ID, type Project } from "../../../shared/projects";
import type { OverviewPeriod, OverviewRoutineRun, OverviewTaskItem } from "../../../shared/project-overview";
import { ProjectOverview } from "./ProjectOverview";

type ProjectSection = "home" | "bots" | "rooms";
type ViewTab = "bots" | "projects" | "conversations";
type ConvFilter = "all" | "free" | "project";

type ProjectSummary = Project & {
  cwdStatus?: { ok: boolean; message?: string; reason?: string };
  agentsPath?: string | null;
  agentsExists?: boolean;
  agentsText?: string;
  memberIds?: string[];
  archivedMemberIds?: string[];
};

type MemoryEntry = { id: string; kind: string; name: string; detail: string; status: string };
type WorkflowRow = { id: string; name: string; description?: string; projectId?: string; steps?: unknown[] };
type RoutineRow = { id: string; name: string; botId: string; schedule?: unknown; enabled?: boolean };
type ConversationItem = {
  key: string;
  threadId: string;
  title: string;
  botId?: string;
  groupId?: string;
  ownerKind: "original" | "instance" | "room";
  projectId: string;
  projectName: string;
  folderName?: string;
  updatedAt: number;
  preview?: string;
};

const CARD = "rounded-xl border border-hairline/40 bg-card";
const URL_KEYS = ["view", "project", "section", "bot", "room", "thread"] as const;

function readUrl(key: (typeof URL_KEYS)[number]): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get(key);
}

function writeUrl(values: Partial<Record<(typeof URL_KEYS)[number], string | null>>) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(values)) {
    if (value === null || value === undefined || value === "") url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

const taskTime = (task: Task | undefined, fallback = 0): number =>
  task ? (task.lastThreadOrderAt ?? task.updatedAt ?? task.createdAt ?? fallback) : fallback;

function latestTask(bot: Bot): Task | undefined {
  const tasks = (bot.tasks ?? []).filter((task) => !task.routineRunId);
  return [...tasks].sort((a, b) => taskTime(b, 0) - taskTime(a, 0))[0];
}

function latestTaskOfBot(bot: Bot, preferred?: string): Task | undefined {
  if (preferred) {
    const chosen = bot.tasks?.find((task) => task.threadId === preferred);
    if (chosen) return chosen;
  }
  return latestTask(bot);
}

function activeMembers(bots: Bot[], projectId: string): Bot[] {
  if (projectId === GENERAL_PROJECT_ID) return bots.filter((bot) => !bot.projectId && !bot.hidden);
  return bots.filter((bot) => bot.projectId === projectId && bot.archivedAt === undefined);
}

function allMembers(bots: Bot[], projectId: string): Bot[] {
  if (projectId === GENERAL_PROJECT_ID) return bots.filter((bot) => !bot.projectId && !bot.hidden);
  return bots.filter((bot) => bot.projectId === projectId);
}

function projectRooms(groups: Group[], projectId: string): Group[] {
  return groups.filter((group) => !group.dm && (projectId === GENERAL_PROJECT_ID ? !group.projectId : group.projectId === projectId));
}

function roomTime(group: Group): number {
  const taskTimes = (group.tasks ?? []).map((task) => task.lastThreadOrderAt ?? task.updatedAt ?? task.createdAt ?? group.createdAt);
  const messageTimes = (group.messages ?? []).map((message) => message.at);
  return Math.max(group.createdAt ?? 0, ...taskTimes, ...messageTimes);
}

function latestRoom(rooms: Group[]): Group | undefined {
  return [...rooms].sort((a, b) => roomTime(b) - roomTime(a))[0];
}

function latestConversationForMember(bot: Bot, preferred?: string): Task | undefined {
  return latestTaskOfBot(bot, preferred);
}

function latestProjectConversation(bots: Bot[], projectId: string, preferred?: string): { bot: Bot; task?: Task } | undefined {
  const members = activeMembers(bots, projectId);
  let best: { bot: Bot; task?: Task; time: number } | undefined;
  for (const bot of members) {
    const task = latestConversationForMember(bot, preferred && bot.id ? preferred : undefined);
    const time = task ? taskTime(task, 0) : 0;
    if (!best || time > best.time) best = { bot, task, time };
  }
  return best ? { bot: best.bot, task: best.task } : undefined;
}

function lastMessagePreview(bot: Bot | undefined, threadId: string | undefined): string | undefined {
  if (!bot || !threadId || bot.threadId !== threadId) return undefined;
  const text = [...(bot.messages ?? [])].reverse().find((message) => message.kind === "text" && message.text?.trim());
  return text?.text?.replace(/\s+/g, " ").slice(0, 120);
}

function groupPreview(group: Group, threadId: string | undefined): string | undefined {
  if (!threadId) return undefined;
  const rows = threadId === group.threadId ? group.messages : [];
  const text = [...rows].reverse().find((message) => message.kind === "text" && message.text?.trim());
  return text?.text?.replace(/\s+/g, " ").slice(0, 120);
}

function formatWhen(at: number): string {
  if (!Number.isFinite(at) || at <= 0) return "";
  const diff = Date.now() - at;
  if (diff < 60_000) return t("conversations.justNow");
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h`;
  try {
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(at));
  } catch {
    return "";
  }
}

function Tag({ tone = "neutral", className, children }: { tone?: "neutral" | "warning" | "muted"; className?: string; children: ReactNode }) {
  return (
    <span className={cn(
      "inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium leading-none",
      tone === "warning" ? "border-warning/40 bg-warning/10 text-warning" : tone === "muted" ? "border-transparent bg-raised/60 text-ink-tertiary" : "border-hairline/60 bg-inset text-ink-secondary",
      className,
    )}>
      {children}
    </span>
  );
}

function OriginalTag() {
  return <Tag tone="neutral">{t("projects.original")}</Tag>;
}

function ChiefTag() {
  return <Tag tone="neutral"><Crown size={10} className="text-accent" />{t("projects.chief")}</Tag>;
}

function ProjectTag({ project }: { project: Pick<Project, "name" | "emoji"> }) {
  return (
    <Tag tone="muted">
      {project.emoji && <span aria-hidden className="text-[10px] leading-none">{project.emoji}</span>}
      <span className="max-w-[110px] truncate">{project.name}</span>
    </Tag>
  );
}

function BotListRow({ bot, selected = false, onClick, className }: { bot: Bot; selected?: boolean; originalBadge?: boolean; onClick?: () => void; className?: string }) {
  const { state, dispatch } = useStore();
  const tasks = (bot.tasks ?? []).filter((task) => !task.routineRunId);
  const latest = [...tasks].sort((a, b) => taskTime(b, 0) - taskTime(a, 0))[0];
  const latestAt = latest ? (latest.updatedAt ?? latest.lastThreadOrderAt ?? latest.createdAt) : undefined;
  const time = latestAt ? new Date(latestAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  const working = bot.busy === true || bot.activity === "working";
  const unread = Boolean(bot.unread) || tasks.some((task) => task.unread === true);
  const classes = cn(
    "flex h-[43px] max-md:h-[38px] w-full items-center gap-[10px] max-md:gap-2 rounded-lg pl-[9px] pr-[30px] max-md:pl-2 max-md:pr-[27px] text-left outline-none transition-colors duration-150 focus-visible:ring-1 focus-visible:ring-accent/60",
    selected ? "bg-raised shadow-[0_1px_2px_rgb(0_0_0/0.10)]" : "hover:bg-raised/50",
    className,
  );
  return (
    <div className="group relative" data-sidebar-bot-row={bot.id}>
      <button type="button" aria-current={selected ? "page" : undefined} onClick={onClick} className={classes}>
        <span className="relative flex shrink-0 max-md:scale-90">
          <BotAvatar bot={bot} size={30} animated={false} />
          <BotModelBadge bot={bot} instances={state.instances} avatarSize={30} placement="right" working={working} />
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate text-[12px] font-medium leading-none text-ink">{bot.name}</span>
          {bot.chiefOfStaff && (
            <Crown size={12} strokeWidth={2.25} className="shrink-0 text-accent" role="img" aria-label={t("sidebar.bot.chiefOfStaff")}>
              <title>{t("sidebar.bot.chiefOfStaff")}</title>
            </Crown>
          )}
          {working ? (
            <span role="status" aria-label={t("chat.activity.working")} title={t("chat.activity.working")} className="flex shrink-0 items-center gap-[3px]">
              {[0, 1, 2].map((dot) => <span key={dot} aria-hidden="true" className="size-[3px] animate-pulse rounded-full bg-success" style={{ animationDelay: `${dot * 160}ms` }} />)}
            </span>
          ) : unread ? <span role="status" aria-label={t("task.unread")} title={t("task.unread")} className="size-[7px] shrink-0 rounded-full bg-accent" /> : null}
          {time && <span className="shrink-0 text-[10px] leading-none tabular-nums text-ink-secondary">{time}</span>}
        </span>
      </button>
      <button type="button" data-bot-actions={bot.id} aria-label={t("sidebar.bot.actions", { name: bot.name })} title={t("sidebar.bot.actions", { name: bot.name })} aria-haspopup="menu"
        onClick={(event) => { event.stopPropagation(); dispatch({ type: "select", id: bot.id }); dispatch({ type: "toggleSettings", open: true }); }}
        className="absolute right-[7px] top-1/2 flex h-[27px] w-[23px] -translate-y-1/2 items-center justify-center rounded text-ink-secondary opacity-0 hover:bg-raised hover:text-ink group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 max-md:h-[24px] max-md:w-[21px] touch:opacity-70">
        <MoreHorizontal size={17} />
      </button>
    </div>
  );
}

function TreeItem({ icon: Icon, label, count, active, onClick }: { icon: typeof House; label: string; count?: number; active: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-current={active ? "page" : undefined} onClick={onClick}
      className={cn("flex h-[30px] w-full items-center gap-2 rounded-lg px-2 text-left text-[12.5px] outline-none transition-colors focus-visible:ring-1 focus-visible:ring-accent/60",
        active ? "bg-raised font-medium text-ink shadow-[0_1px_2px_rgb(0_0_0/0.10)]" : "text-ink-secondary hover:bg-raised/40 hover:text-ink")}>
      <Icon size={14} className={cn("shrink-0", active ? "text-ink" : "text-ink-tertiary")} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count !== undefined && <span className="shrink-0 text-[10.5px] tabular-nums text-ink-tertiary">{count}</span>}
    </button>
  );
}

function TreeBranchItem({ icon: Icon, label, count, active, expanded, onToggle, onClick }: { icon: typeof House; label: string; count?: number; active: boolean; expanded: boolean; onToggle: () => void; onClick: () => void }) {
  return (
    <div className="flex items-center">
      <button type="button" aria-current={active ? "page" : undefined} onClick={onClick}
        className={cn("flex h-[30px] min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-left text-[12.5px] outline-none transition-colors focus-visible:ring-1 focus-visible:ring-accent/60",
          active ? "bg-raised font-medium text-ink shadow-[0_1px_2px_rgb(0_0_0/0.10)]" : "text-ink-secondary hover:bg-raised/40 hover:text-ink")}>
        <Icon size={14} className={cn("shrink-0", active ? "text-ink" : "text-ink-tertiary")} />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {count !== undefined && <span className="shrink-0 text-[10.5px] tabular-nums text-ink-tertiary">{count}</span>}
      </button>
      <button type="button" aria-label={expanded ? t("projects.collapseBranch", { name: label }) : t("projects.expandBranch", { name: label })} aria-expanded={expanded} onClick={onToggle}
        className="flex size-5 shrink-0 items-center justify-center rounded text-ink-secondary outline-none hover:bg-raised/50 hover:text-ink focus-visible:ring-1 focus-visible:ring-accent/60">
        <ChevronRight size={11} className={cn("transition-transform", expanded && "rotate-90")} />
      </button>
    </div>
  );
}

function Section({ title, hint, action, children }: { title: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="text-[13px] font-semibold leading-5 text-ink">{title}</h2>
          {hint && <span className="truncate text-[11px] text-ink-tertiary">{hint}</span>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function ModalShell({ label, title, description, children, onClose }: { label: string; title: string; description?: string; children: ReactNode; onClose: () => void }) {
  return (
    <div role="presentation" onClick={(event) => event.target === event.currentTarget && onClose()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div role="dialog" aria-modal="true" aria-label={label} className="w-full max-w-[440px] rounded-2xl border border-hairline/50 bg-panel p-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
            {description && <p className="mt-1 text-[12px] leading-relaxed text-ink-secondary">{description}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label={t("common.close")} title={t("common.close")} className="rounded-md p-1.5 text-ink-secondary hover:bg-control hover:text-ink"><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Skeleton({ text }: { text: string }) {
  return <div className="flex h-full items-center justify-center p-8 text-[13px] text-ink-secondary">{text}</div>;
}

function ProjectHome({
  project, detail, members, chief, bots, rooms, workflows, routines, conversations, memory, overlapWarnings,
  onOpenBot, onOpenRoom, onOpenSection, onAddBot, onToggleArchive, onDelete, onViewConversations, onOpenConversation, onSetChief, onRemoveBot, onEditAgents,
  onOpenTask, onOpenRoutines, onOpenRoutineRun, onOpenBotsManagement, onOpenUsage,
}: {
  project: ProjectSummary;
  detail?: ProjectSummary;
  members: Bot[];
  chief?: Bot;
  bots: Bot[];
  rooms: Group[];
  workflows: WorkflowRow[];
  routines: RoutineRow[];
  conversations: ConversationItem[];
  memory: MemoryEntry[];
  overlapWarnings: string[];
  onOpenBot: (projectId: string, botId: string) => void;
  onOpenRoom: (projectId: string, roomId: string) => void;
  onOpenSection: (section: ProjectSection) => void;
  onAddBot: () => void;
  onToggleArchive: () => void;
  onDelete: () => void;
  onViewConversations: () => void;
  onOpenConversation: (item: ConversationItem) => void;
  onSetChief: (instanceId: string) => void;
  onRemoveBot: (member: Bot) => void;
  onEditAgents: () => void;
  onOpenTask: (item: OverviewTaskItem) => void;
  onOpenRoutines: () => void;
  onOpenRoutineRun: (run: OverviewRoutineRun) => void;
  onOpenBotsManagement: () => void;
  onOpenUsage: () => void;
}) {
  const free = Boolean(project.builtin);
  const [tab, setTab] = useState<"overview" | "context">("overview");
  const [period, setPeriod] = useState<OverviewPeriod>("last7Days");
  const cwdStatus = detail?.cwdStatus;
  const agentsText = detail?.agentsText ?? "";
  const projectConversations = conversations.filter((item) => item.projectId === project.id);
  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-app text-ink">
      <header className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-hairline/40 px-6 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-xl border border-hairline/40 bg-card text-[18px]">{project.emoji ?? (free ? "🌐" : "📁")}</span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[17px] font-semibold leading-6 text-ink">{project.name}</h1>
                {free ? <Tag tone="neutral">{t("projects.builtin")}</Tag> : <Tag tone="neutral">{t("projects.projectTag")}</Tag>}
                {project.archivedAt !== undefined && <Tag tone="warning"><Archive size={10} />{t("projects.archived")}</Tag>}
              </div>
              {project.description && <p className="mt-0.5 text-[12px] text-ink-secondary">{project.description}</p>}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!free && (
            <button type="button" className="ui-button ui-button-primary" onClick={onAddBot}><Plus size={14} />{t("projects.addBot")}</button>
          )}
          {!free && (
            <button type="button" className="ui-button" onClick={onToggleArchive}>
              {project.archivedAt !== undefined ? <ArchiveRestore size={14} /> : <Archive size={14} />}
              {project.archivedAt !== undefined ? t("projects.restoreProject") : t("projects.archiveProject")}
            </button>
          )}
          {!free && (
            <button type="button" className="ui-button" onClick={onDelete} title={t("projects.deleteProject")} aria-label={t("projects.deleteProject")}>
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </header>
      {project.archivedAt !== undefined && (
        <div className="flex shrink-0 items-center gap-2.5 border-b border-warning/20 bg-warning/10 px-6 py-2.5 text-[12.5px] text-warning">
          <Archive size={15} className="shrink-0" />
          <span className="min-w-0 flex-1">{t("projects.archivedNotice")}</span>
          <button type="button" className="ui-button ui-button-sm" onClick={onToggleArchive}><ArchiveRestore size={13} />{t("projects.restoreProject")}</button>
        </div>
      )}
      {!free && cwdStatus && !cwdStatus.ok && (
        <div className="flex shrink-0 items-center gap-2 border-b border-warning/20 bg-warning/10 px-6 py-2 text-[11.5px] text-warning">
          <FolderOpen size={13} className="shrink-0" />{cwdStatus.message}
        </div>
      )}
      {overlapWarnings.map((warning) => (
        <div key={warning} className="flex shrink-0 items-center gap-2 border-b border-warning/20 bg-warning/10 px-6 py-2 text-[11.5px] text-warning">
          <FolderOpen size={13} className="shrink-0" />{warning}
        </div>
      ))}
      <div role="tablist" aria-label={t("projects.home.tabs")} className="flex shrink-0 items-center gap-6 border-b border-hairline/40 bg-panel px-6">
        {(["overview", "context"] as const).map((option) => (
          <button key={option} type="button" role="tab" id={`project-home-tab-${option}`} aria-selected={tab === option} aria-controls={`project-home-panel-${option}`}
            onClick={() => setTab(option)}
            className={cn(
              "-mb-px border-b-2 px-0.5 py-2.5 text-[12.5px] font-medium outline-none transition-colors focus-visible:ring-1 focus-visible:ring-focus",
              tab === option ? "border-accent text-accent-text" : "border-transparent text-ink-secondary hover:text-ink",
            )}>
            {option === "overview" ? t("projects.overview.tab") : free ? t("projects.contextTab.general") : t("projects.contextTab.project")}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto" role="tabpanel" id={`project-home-panel-${tab}`} aria-labelledby={`project-home-tab-${tab}`}>
        {tab === "overview" ? (
          <ProjectOverview
            project={project}
            bots={bots}
            period={period}
            onPeriodChange={setPeriod}
            onOpenBot={onOpenBot}
            onOpenTask={onOpenTask}
            onOpenRoutines={onOpenRoutines}
            onOpenRoutineRun={onOpenRoutineRun}
            onOpenBotsManagement={onOpenBotsManagement}
            onViewConversations={onViewConversations}
            onOpenUsage={onOpenUsage}
          />
        ) : (
        <div className="mx-auto flex w-full max-w-[980px] flex-col gap-6 px-6 py-6">
          {free ? (
            <>
              <div className="grid gap-4 md:grid-cols-2">
                <Section title={t("projects.home.builtinScope")}>
                  <div className={cn(CARD, "p-4")}>
                    <div className="flex items-start gap-2.5">
                      <Layers size={16} className="mt-0.5 shrink-0 text-ink-secondary" />
                      <p className="text-[12.5px] leading-relaxed text-ink-secondary">{t("projects.home.builtinScopeBody")}</p>
                    </div>
                  </div>
                </Section>
                <Section title={t("projects.sharedMemory")}>
                  <div className={cn(CARD, "flex flex-col gap-2 p-4")}>
                    {memory.filter((entry) => entry.status === "accepted").map((entry) => (
                      <div key={entry.id} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-secondary">
                        <Brain size={13} className="mt-1 shrink-0 text-ink-tertiary" /><span>{entry.name}: {entry.detail}</span>
                      </div>
                    ))}
                    {memory.length === 0 && <span className="text-[12px] text-ink-secondary">{t("projects.noSharedMemory")}</span>}
                  </div>
                </Section>
              </div>
              {project.generalContext && (
                <Section title={t("projects.generalInstructions")}>
                  <pre className={cn(CARD, "max-h-[200px] overflow-auto whitespace-pre-wrap px-4 py-3 font-mono text-[11.5px] leading-relaxed text-ink-secondary")}>{project.generalContext}</pre>
                </Section>
              )}
              <Section title={t("projects.originalBots")} hint={`${members.length}`}>
                <div className="flex flex-col gap-[2px]">
                  {members.map((bot) => <BotListRow key={bot.id} bot={bot} originalBadge onClick={() => onOpenBot(project.id, bot.id)} />)}
                  {members.length === 0 && <span className="px-2 py-3 text-[12px] text-ink-secondary">{t("projects.emptyBots")}</span>}
                </div>
              </Section>
              <div className="grid gap-4 md:grid-cols-2">
                <Section title={t("projects.visualFolders")} hint={t("projects.visualFoldersHint")}>
                  <div className={cn(CARD, "divide-y divide-hairline/30")}>
                    {members.map((bot) => (
                      <div key={bot.id} className="flex items-start gap-2.5 px-3.5 py-2.5">
                        <BotAvatar bot={bot} size={22} animated={false} />
                        <div className="min-w-0 flex-1">
                          <span className="block truncate text-[12px] font-medium text-ink">{bot.name}</span>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {(bot.folders ?? bot.projects ?? []).length > 0 ? (bot.folders ?? bot.projects ?? []).map((folder) => (
                              <Tag key={folder.id} tone="muted"><Folder size={10} />{folder.name}</Tag>
                            )) : <span className="text-[11px] text-ink-tertiary">{t("projects.noFolders")}</span>}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </Section>
                <Section title={t("projects.freeRooms")} hint={`${rooms.length}`} action={<button type="button" className="text-[11.5px] text-ink-secondary hover:text-ink" onClick={() => onOpenSection("rooms")}>{t("projects.seeAll")}</button>}>
                  <div className={cn(CARD, "divide-y divide-hairline/30")}>
                    {rooms.map((room) => (
                      <button key={room.id} type="button" onClick={() => onOpenRoom(project.id, room.id)} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-raised/40">
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-hairline/40 bg-inset text-ink-secondary"><MessagesSquare size={15} /></span>
                        <div className="min-w-0 flex-1">
                          <span className="block truncate text-[12.5px] font-medium text-ink">{room.name}</span>
                          {room.description && <span className="block truncate text-[11px] text-ink-secondary">{room.description}</span>}
                        </div>
                        <ChevronRight size={14} className="shrink-0 text-ink-tertiary" />
                      </button>
                    ))}
                    {rooms.length === 0 && <span className="block px-3.5 py-3 text-[12px] text-ink-secondary">{t("projects.noRooms")}</span>}
                  </div>
                </Section>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <Section title={t("projects.freeWorkflows")}>
                  <div className={cn(CARD, "divide-y divide-hairline/30")}>
                    {workflows.map((workflow) => (
                      <div key={workflow.id} className="flex items-start gap-2.5 px-3.5 py-2.5">
                        <WorkflowIcon size={15} className="mt-0.5 shrink-0 text-ink-secondary" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2"><span className="truncate text-[12.5px] font-medium text-ink">{workflow.name}</span><Tag tone="muted">{workflow.steps?.length ?? 0} {t("projects.steps")}</Tag></div>
                        </div>
                      </div>
                    ))}
                    {workflows.length === 0 && <span className="block px-3.5 py-3 text-[12px] text-ink-secondary">{t("projects.noWorkflows")}</span>}
                  </div>
                </Section>
                <Section title={t("projects.freeRoutines")}>
                  <div className={cn(CARD, "divide-y divide-hairline/30")}>
                    {routines.map((routine) => {
                      const owner = bots.find((bot) => bot.id === routine.botId);
                      return (
                        <div key={routine.id} className="flex items-center gap-2.5 px-3.5 py-2.5">
                          <Clock size={15} className="shrink-0 text-ink-secondary" />
                          <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-ink">{routine.name}</span>
                          {owner && <BotAvatar bot={owner} size={20} animated={false} />}
                        </div>
                      );
                    })}
                    {routines.length === 0 && <span className="block px-3.5 py-3 text-[12px] text-ink-secondary">{t("projects.noRoutines")}</span>}
                  </div>
                </Section>
              </div>
            </>
          ) : (
            <>
              <div className="grid gap-4 md:grid-cols-2">
                <Section title={t("projects.workingDirectory")}>
                  <div className={cn(CARD, "p-4")}>
                    <div className="flex items-start gap-2.5">
                      <FolderOpen size={16} className="mt-0.5 shrink-0 text-ink-secondary" />
                      <div className="min-w-0 flex-1">
                        <code className="block break-all rounded-lg bg-inset px-2.5 py-1.5 font-mono text-[12px] text-ink">{project.cwd ?? t("projects.noDirectory")}</code>
                        {cwdStatus && !cwdStatus.ok && <p className="mt-2 text-[11.5px] leading-relaxed text-warning">{cwdStatus.message}</p>}
                        <p className="mt-2 text-[11.5px] leading-relaxed text-ink-secondary">{t("projects.workingDirectoryHint")}</p>
                        {project.cwd && cwdStatus?.ok !== false && window.ogb?.revealInFolder && !window.ogb?.remoteClient?.active && (
                          <button type="button" className="ui-button ui-button-sm mt-2.5" onClick={() => void window.ogb?.revealInFolder?.(project.cwd!)}>
                            <FolderOpen size={13} />{t("projects.openDirectory")}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </Section>
                <Section title={t("projects.chief")}>
                  {chief ? (
                    <div className={cn(CARD, "p-4")}>
                      <div className="flex items-start gap-3">
                        <BotAvatar bot={chief} size={38} animated={false} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-[13.5px] font-medium text-ink">{chief.name}</span>
                            <ChiefTag />
                          </div>
                          <p className="mt-0.5 text-[11.5px] text-ink-secondary">{chief.title}</p>
                          <button type="button" className="ui-button ui-button-sm mt-3" onClick={() => onOpenBot(project.id, chief.id)}>{t("projects.openChiefChat")}</button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className={cn(CARD, "p-4 text-[12px] text-warning")}>{t("projects.noChief")}</div>
                  )}
                </Section>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <Section title="AGENTS.md" hint={detail?.agentsPath ?? t("projects.agentsHint")} action={<button type="button" className="text-[11.5px] text-ink-secondary hover:text-ink" onClick={onEditAgents}>{t("projects.editAgents")}</button>}>
                  <div className={cn(CARD, "overflow-hidden")}>
                    <pre className="max-h-[210px] overflow-auto whitespace-pre-wrap px-4 py-3 font-mono text-[11.5px] leading-relaxed text-ink-secondary">{agentsText || t("projects.agentsEmpty")}</pre>
                  </div>
                </Section>
                <Section title={t("projects.sharedMemory")} hint={t("projects.sharedMemoryHint")}>
                  <div className={cn(CARD, "flex flex-col gap-2 p-4")}>
                    {memory.filter((entry) => entry.status === "accepted").map((entry) => (
                      <div key={entry.id} className="flex items-start gap-2 text-[12px] leading-relaxed text-ink-secondary">
                        <Brain size={13} className="mt-1 shrink-0 text-ink-tertiary" /><span>{entry.name}: {entry.detail}</span>
                      </div>
                    ))}
                    {memory.length === 0 && <span className="text-[12px] text-ink-secondary">{t("projects.noSharedMemory")}</span>}
                  </div>
                </Section>
              </div>
              <Section title={t("projects.roster")} hint={`${members.length} ${t("projects.bots")} · 1 ${t("projects.chief")}`}>
                <div className="flex flex-col gap-[2px]">
                  {members.map((member) => (
                    <div key={member.id} className="flex items-center gap-1">
                      <div className="min-w-0 flex-1">
                        <BotListRow bot={member} selected={chief?.id === member.id} onClick={() => onOpenBot(project.id, member.id)} />
                      </div>
                      {chief?.id === member.id && <ChiefTag />}
                      {!free && chief?.id !== member.id && (
                        <button type="button" className="rounded p-1 text-[10px] text-ink-tertiary hover:bg-raised hover:text-ink" title={t("projects.makeChief")} aria-label={t("projects.makeChief")} onClick={() => onSetChief(member.id)}><Crown size={12} /></button>
                      )}
                      {!free && (
                        <button type="button" className="rounded p-1 text-ink-tertiary hover:bg-raised hover:text-danger" title={t("projects.removeBot")} aria-label={t("projects.removeBot")} onClick={() => onRemoveBot(member)}><Trash2 size={12} /></button>
                      )}
                    </div>
                  ))}
                  {members.length === 0 && <span className="px-2 py-3 text-[12px] text-ink-secondary">{t("projects.emptyBots")}</span>}
                </div>
              </Section>
              <div className="grid gap-4 md:grid-cols-2">
                <Section title={t("projects.botFolders")} hint={t("projects.visualFoldersHint")}>
                  <div className={cn(CARD, "divide-y divide-hairline/30")}>
                    {members.map((bot) => (
                      <div key={bot.id} className="flex items-start gap-2.5 px-3.5 py-2.5">
                        <BotAvatar bot={bot} size={22} animated={false} />
                        <div className="min-w-0 flex-1">
                          <span className="block truncate text-[12px] font-medium text-ink">{bot.name}</span>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {(bot.folders ?? bot.projects ?? []).length > 0 ? (bot.folders ?? bot.projects ?? []).map((folder) => (
                              <Tag key={folder.id} tone="muted"><Folder size={10} />{folder.name}</Tag>
                            )) : <span className="text-[11px] text-ink-tertiary">{t("projects.noFolders")}</span>}
                          </div>
                        </div>
                      </div>
                    ))}
                    {members.length === 0 && <span className="block px-3.5 py-3 text-[12px] text-ink-secondary">{t("projects.noFolders")}</span>}
                  </div>
                </Section>
                <Section title={t("projects.rooms")} hint={`${rooms.length}`} action={<button type="button" className="text-[11.5px] text-ink-secondary hover:text-ink" onClick={() => onOpenSection("rooms")}>{t("projects.seeAll")}</button>}>
                  <div className={cn(CARD, "divide-y divide-hairline/30")}>
                    {rooms.map((room) => (
                      <button key={room.id} type="button" onClick={() => onOpenRoom(project.id, room.id)} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-raised/40">
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-hairline/40 bg-inset text-ink-secondary"><MessagesSquare size={15} /></span>
                        <div className="min-w-0 flex-1">
                          <span className="block truncate text-[12.5px] font-medium text-ink">{room.name}</span>
                          {room.description && <span className="block truncate text-[11px] text-ink-secondary">{room.description}</span>}
                        </div>
                        <ChevronRight size={14} className="shrink-0 text-ink-tertiary" />
                      </button>
                    ))}
                    {rooms.length === 0 && <span className="block px-3.5 py-3 text-[12px] text-ink-secondary">{t("projects.noRooms")}</span>}
                  </div>
                </Section>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <Section title={t("workflows.title")}>
                  <div className={cn(CARD, "divide-y divide-hairline/30")}>
                    {workflows.map((workflow) => (
                      <div key={workflow.id} className="flex items-start gap-2.5 px-3.5 py-2.5">
                        <WorkflowIcon size={15} className="mt-0.5 shrink-0 text-ink-secondary" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2"><span className="truncate text-[12.5px] font-medium text-ink">{workflow.name}</span><Tag tone="muted">{workflow.steps?.length ?? 0} {t("projects.steps")}</Tag></div>
                        </div>
                      </div>
                    ))}
                    {workflows.length === 0 && <span className="block px-3.5 py-3 text-[12px] text-ink-secondary">{t("projects.noWorkflows")}</span>}
                  </div>
                </Section>
                <Section title={t("projects.routines")}>
                  <div className={cn(CARD, "divide-y divide-hairline/30")}>
                    {routines.map((routine) => {
                      const owner = bots.find((bot) => bot.id === routine.botId);
                      return (
                        <div key={routine.id} className="flex items-center gap-2.5 px-3.5 py-2.5">
                          <Clock size={15} className="shrink-0 text-ink-secondary" />
                          <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-ink">{routine.name}</span>
                          {owner && <BotAvatar bot={owner} size={20} animated={false} />}
                        </div>
                      );
                    })}
                    {routines.length === 0 && <span className="block px-3.5 py-3 text-[12px] text-ink-secondary">{t("projects.noRoutines")}</span>}
                  </div>
                </Section>
              </div>
            </>
          )}
          <Section title={free ? t("projects.freeConversations") : t("projects.projectConversations")} hint={`${projectConversations.length}`}
            action={<button type="button" className="inline-flex items-center gap-1 text-[11.5px] text-ink-secondary hover:text-ink" onClick={onViewConversations}>{t("projects.viewInConversations")} <ArrowUpRight size={11} /></button>}>
            <div className={cn(CARD, "divide-y divide-hairline/30")}>
              {projectConversations.slice(0, 8).map((item) => {
                const bot = item.botId ? bots.find((candidate) => candidate.id === item.botId) : undefined;
                return (
                  <button key={item.key} type="button" onClick={() => onOpenConversation(item)} className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-raised/40">
                    {bot && <BotAvatar bot={bot} size={24} animated={false} />}
                    <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-ink">{item.title}</span>
                    <span className="shrink-0 text-[10.5px] tabular-nums text-ink-tertiary">{formatWhen(item.updatedAt)}</span>
                    <ChevronRight size={14} className="shrink-0 text-ink-tertiary" />
                  </button>
                );
              })}
              {projectConversations.length === 0 && <span className="block px-3.5 py-3 text-[12px] text-ink-secondary">{t("projects.emptyConversations")}</span>}
            </div>
          </Section>
        </div>
        )}
      </div>
    </main>
  );
}

function ProjectBotsPage({ project, members, onOpenBot, onAddBot }: { project: ProjectSummary; members: Bot[]; onOpenBot: (projectId: string, botId: string) => void; onAddBot: () => void }) {
  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-app text-ink">
      <header className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-hairline/40 px-6 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11.5px] text-ink-secondary">
            <span aria-hidden>{project.emoji}</span><span className="truncate">{project.name}</span><ChevronRight size={11} /><span>{t("sidebar.section.bots")}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[17px] font-semibold leading-6 text-ink">{project.builtin ? t("projects.originalBots") : t("projects.projectBots")}</h1>
            <Tag tone="neutral">{members.length} {t("projects.bots")}</Tag>
          </div>
        </div>
        {!project.builtin && <button type="button" className="ui-button ui-button-sm" onClick={onAddBot}><Plus size={13} />{t("projects.addBot")}</button>}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-[2px] px-6 py-5">
          {members.map((member) => <BotListRow key={member.id} bot={member} originalBadge={Boolean(project.builtin)} onClick={() => onOpenBot(project.id, member.id)} />)}
          {members.length === 0 && <span className="px-2 py-3 text-[12px] text-ink-secondary">{t("projects.emptyBots")}</span>}
        </div>
      </div>
    </main>
  );
}

function ProjectRoomsPage({ project, rooms, onOpenRoom, onNewRoom }: { project: ProjectSummary; rooms: Group[]; onOpenRoom: (projectId: string, roomId: string) => void; onNewRoom?: () => void }) {
  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-app text-ink">
      <header className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-hairline/40 px-6 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11.5px] text-ink-secondary">
            <span aria-hidden>{project.emoji}</span><span className="truncate">{project.name}</span><ChevronRight size={11} /><span>{t("projects.groupChats")}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[17px] font-semibold leading-6 text-ink">{t("projects.groupChats")}</h1>
            <Tag tone="neutral">{rooms.length} {t("projects.rooms")}</Tag>
          </div>
        </div>
        {onNewRoom && <button type="button" className="ui-button ui-button-sm" onClick={onNewRoom}><Plus size={13} />{t("projects.newRoom")}</button>}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-2.5 px-6 py-5">
          {rooms.map((room) => (
            <button key={room.id} type="button" onClick={() => onOpenRoom(project.id, room.id)}
              className="flex w-full flex-col gap-3 rounded-xl border border-hairline/40 bg-card p-4 text-left transition-colors hover:border-hairline hover:bg-raised/40">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-hairline/40 bg-inset text-ink-secondary"><MessagesSquare size={17} /></span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2"><span className="truncate text-[13.5px] font-medium text-ink">{room.name}</span><Tag tone="muted">{room.memberIds.length} {t("projects.members")}</Tag></div>
                    {room.description && <p className="mt-0.5 truncate text-[12px] text-ink-secondary">{room.description}</p>}
                  </div>
                </div>
                <ChevronRight size={15} className="mt-1 shrink-0 text-ink-tertiary" />
              </div>
            </button>
          ))}
          {rooms.length === 0 && <span className="px-2 py-3 text-[12px] text-ink-secondary">{t("projects.noRooms")}</span>}
        </div>
      </div>
    </main>
  );
}


function WorkspaceSidebar({
  view, projects, bots, groups, query, onQuery, activeProjectId, activeSection, expandedProjects, onToggleProject,
  onOpenSection, openProjectBotId, openRoomId, onOpenProjectBot, onOpenRoom, conversations, convFilter, onConvFilter, convProjectFilter,
  onProjectFilterChange, selectedConversationKey, onSelectConversation, onSelectOriginal, selectedOriginalId, onNewProject, onViewTab,
}: {
  view: ViewTab;
  projects: ProjectSummary[];
  bots: Bot[];
  groups: Group[];
  query: string;
  onQuery: (value: string) => void;
  activeProjectId: string;
  activeSection: ProjectSection;
  expandedProjects: Record<string, boolean>;
  onToggleProject: (id: string) => void;
  onOpenSection: (projectId: string, section: ProjectSection) => void;
  openProjectBotId: string | null;
  openRoomId: string | null;
  onOpenProjectBot: (projectId: string, botId: string) => void;
  onOpenRoom: (projectId: string, roomId: string) => void;
  conversations: ConversationItem[];
  convFilter: ConvFilter;
  onConvFilter: (filter: ConvFilter) => void;
  convProjectFilter: string;
  onProjectFilterChange: (value: string) => void;
  selectedConversationKey: string | null;
  onSelectConversation: (item: ConversationItem) => void;
  selectedOriginalId: string;
  onSelectOriginal: (botId: string) => void;
  onNewProject: () => void;
  onViewTab: (view: ViewTab) => void;
}) {
  const { state, dispatch } = useStore();
  const { capabilities } = useDesktopCapabilities();
  const browser = capabilities.host.label === "Browser";
  const cloudOwner = useCloudOwner(state.config?.cloudHome === true);
  const [collapsed, setCollapsed] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);
  const [branchOverrides, setBranchOverrides] = useState<Record<string, boolean>>({});
  const setBranchOpen = (key: string, open: boolean) => setBranchOverrides((previous) => ({ ...previous, [key]: open }));
  const needle = query.trim().toLowerCase();
  const originals = bots.filter((bot) => !bot.projectId && !bot.hidden);
  const placeholder = view === "bots" ? t("projects.searchBots") : view === "projects" ? t("projects.searchProjects") : t("conversations.search");
  const filteredOriginals = originals.filter((bot) => !needle || bot.name.toLowerCase().includes(needle) || (bot.title ?? "").toLowerCase().includes(needle));
  const filteredProjects = projects.filter((project) => {
    if (!needle) return true;
    if (project.name.toLowerCase().includes(needle)) return true;
    if (allMembers(bots, project.id).some((member) => member.name.toLowerCase().includes(needle))) return true;
    return groups.some((room) => !room.dm && (project.builtin ? !room.projectId : room.projectId === project.id) && room.name.toLowerCase().includes(needle));
  });
  const visibleConversations = conversations
    .filter((item) => {
      if (convProjectFilter !== "all") return item.projectId === convProjectFilter;
      if (convFilter === "free") return item.projectId === GENERAL_PROJECT_ID;
      if (convFilter === "project") return item.projectId !== GENERAL_PROJECT_ID;
      return true;
    })
    .filter((item) => {
      if (!needle) return true;
      const fields = [item.title, item.botId ? bots.find((bot) => bot.id === item.botId)?.name ?? "" : "", item.projectName, item.folderName ?? "", item.preview ?? ""];
      return fields.some((field) => field.toLowerCase().includes(needle));
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);

  const tabs: Array<[ViewTab, string]> = [[ "bots", t("sidebar.section.bots") ], ["projects", t("projects.title")], ["conversations", t("conversations.title")]];
  if (collapsed) {
    return (
      <aside ref={sidebarRef} data-projects-sidebar="" className="relative h-full w-0 shrink-0">
        <SidebarEdgeToggle collapsed onToggle={() => setCollapsed(false)} anchorRef={sidebarRef} />
      </aside>
    );
  }
  return (
    <aside ref={sidebarRef} data-sidebar-root="" data-projects-sidebar="" className="flex h-full w-[292px] shrink-0 flex-col border-r border-hairline/40 bg-panel">
      <SidebarEdgeToggle collapsed={false} onToggle={() => setCollapsed(true)} anchorRef={sidebarRef} />
      <GlassScrollFrame className="flex-1">
        <GlassBar edge="top">
          <div className="flex h-[46px] items-center gap-2 border-b border-hairline/40 pl-4 pr-2">
            {browser ? (
              <div className="flex shrink-0 items-center gap-2">
                <span className="size-3 rounded-full bg-[#ff5f57]" />
                <span className="size-3 rounded-full bg-[#febc2e]" />
                <span className="size-3 rounded-full bg-[#28c840]" />
              </div>
            ) : null}
            <div className="flex min-w-0 flex-1 items-center">
              <MimirWorkspaceButton
                cloudHome={state.config?.cloudHome === true}
                owner={cloudOwner}
                howTo={state.cloudHowTo}
                onMenuClosed={() => dispatch({ type: "cloudHowTo", open: false })}
              />
            </div>
            {view === "projects" && <button type="button" onClick={onNewProject} title={t("projects.newProject")} aria-label={t("projects.newProject")} className="grid size-7 shrink-0 place-items-center rounded-md text-ink-secondary hover:bg-raised hover:text-ink"><Plus size={15} /></button>}
          </div>
          <div role="tablist" aria-label={t("projects.views")} className="mx-3 mb-2 mt-2 grid grid-cols-3 gap-0.5 rounded-[10px] bg-inset p-0.5">
            {tabs.map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={view === id}
                onClick={() => onViewTab(id)}
                className={cn("flex h-7 items-center justify-center rounded-lg text-[12px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                  view === id ? "bg-raised text-ink shadow-[0_1px_2px_rgb(0_0_0/0.10)]" : "text-ink-secondary hover:text-ink")}>{label}</button>
            ))}
          </div>
          <div className="px-3 pb-3">
            <div className="flex items-center gap-2 rounded-md border border-hairline/40 bg-inset/40 px-2.5 py-1.5 focus-within:border-focus">
              <Search size={14} className="shrink-0 text-ink-secondary" />
              <input value={query} onChange={(event) => onQuery(event.target.value)} onKeyDown={(event) => event.key === "Escape" && onQuery("")}
                placeholder={placeholder} aria-label={placeholder}
                className="w-full min-w-0 bg-transparent text-[12.5px] text-ink placeholder:text-ink-secondary focus:outline-none" />
              {query && <button type="button" onClick={() => onQuery("")} aria-label={t("projects.clearSearch")} title={t("projects.clearSearch")} className="flex size-4 shrink-0 items-center justify-center rounded-full text-ink-tertiary hover:bg-raised hover:text-ink"><X size={11} /></button>}
            </div>
          </div>
        </GlassBar>
        <GlassScroller className="px-[9px]">
          {view === "bots" && (
            <div className="flex flex-col gap-[2px] pt-1">
              <div className="flex items-center justify-between px-2.5 pb-1.5 pt-1">
                <span className="text-[11.5px] font-medium tracking-[0.01em] text-ink-tertiary">{t("projects.originalBots")}</span>
                <span className="text-[10.5px] tabular-nums text-ink-tertiary">{filteredOriginals.length}</span>
              </div>
              {filteredOriginals.map((bot) => <BotListRow key={bot.id} bot={bot} selected={selectedOriginalId === bot.id && view === "bots"} originalBadge onClick={() => onSelectOriginal(bot.id)} />)}
              {filteredOriginals.length === 0 && <div className="px-3 py-6 text-center text-[13px] text-ink-secondary">{t("projects.emptyBots")}</div>}
            </div>
          )}
          {view === "projects" && (
            <div className="flex flex-col gap-0.5 pt-1">
              <div className="flex items-center justify-between px-2.5 pb-1.5 pt-1">
                <span className="text-[11.5px] font-medium tracking-[0.01em] text-ink-tertiary">{t("projects.title")}</span>
                <span className="text-[10.5px] tabular-nums text-ink-tertiary">{filteredProjects.length}</span>
              </div>
              {filteredProjects.map((project) => {
                const expanded = needle ? true : expandedProjects[project.id] !== false;
                const members = activeMembers(bots, project.id);
                const current = activeProjectId === project.id;
                const projectNameMatches = Boolean(needle) && project.name.toLowerCase().includes(needle);
                const projectBots = projectNameMatches ? members : members.filter((member) => member.name.toLowerCase().includes(needle) || (member.title ?? "").toLowerCase().includes(needle));
                const projectRoomsList = projectRooms(groups, project.id).filter((room) => projectNameMatches || room.name.toLowerCase().includes(needle));
                const botsKey = `${project.id}:bots`;
                const roomsKey = `${project.id}:rooms`;
                const botsExpanded = Boolean(needle) || (branchOverrides[botsKey] ?? true);
                const roomsExpanded = Boolean(needle) || (branchOverrides[roomsKey] ?? true);
                return (
                  <div key={project.id} className="flex flex-col">
                    <div className="flex items-center gap-0.5">
                      <button type="button" aria-label={expanded ? t("projects.collapseProject", { name: project.name }) : t("projects.expandProject", { name: project.name })} aria-expanded={expanded}
                        onClick={() => onToggleProject(project.id)}
                        className="flex size-6 shrink-0 items-center justify-center rounded text-ink-secondary outline-none hover:bg-raised/50 hover:text-ink focus-visible:ring-1 focus-visible:ring-accent/60">
                        <ChevronRight size={13} className={cn("transition-transform", expanded && "rotate-90")} />
                      </button>
                      <button type="button" onClick={() => onOpenSection(project.id, "home")}
                        className={cn("flex min-h-[34px] min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1 text-left text-[12.5px] transition-colors",
                          current ? "font-medium text-ink" : "text-ink-secondary hover:bg-raised/50 hover:text-ink")}>
                        <span aria-hidden className="shrink-0 text-[14px] leading-none">{project.emoji ?? (project.builtin ? "🌐" : "📁")}</span>
                        <span className="min-w-0 flex-1 truncate">{project.builtin ? t("projects.generalName") : project.name}</span>
                        {project.builtin && <span className="shrink-0 text-[10px] font-normal text-ink-tertiary">{t("projects.builtin")}</span>}
                        {project.archivedAt !== undefined && <Archive size={11} className="shrink-0 text-ink-tertiary" aria-label={t("projects.archived")} />}
                      </button>
                    </div>
                    {expanded && (
                      <div className="ml-[15px] mt-0.5 flex flex-col gap-0.5 border-l border-hairline/40 pl-2.5">
                        <TreeItem icon={House} label={t("projects.home.title")} active={current && activeSection === "home"} onClick={() => onOpenSection(project.id, "home")} />
                        <div className="flex flex-col gap-0.5">
                          <TreeBranchItem icon={BotIcon} label={t("sidebar.section.bots")} count={members.length} active={current && activeSection === "bots"}
                            expanded={botsExpanded} onToggle={() => setBranchOpen(botsKey, !botsExpanded)}
                            onClick={() => { setBranchOpen(botsKey, true); onOpenSection(project.id, "bots"); }} />
                          {botsExpanded && (
                            <div className="ml-[11px] flex flex-col gap-[2px] border-l border-hairline/40 pb-0.5 pl-2.5 pt-0.5">
                              {projectBots.map((member) => (
                                <BotListRow key={member.id} bot={member} selected={current && activeSection === "bots" && openProjectBotId === member.id} originalBadge={Boolean(project.builtin)} onClick={() => onOpenProjectBot(project.id, member.id)} />
                              ))}
                              {projectBots.length === 0 && <div className="px-2 py-2 text-[11px] text-ink-secondary">{t("projects.emptyBots")}</div>}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <TreeBranchItem icon={MessagesSquare} label={t("projects.groupChats")} count={projectRoomsList.length} active={current && activeSection === "rooms"}
                            expanded={roomsExpanded} onToggle={() => setBranchOpen(roomsKey, !roomsExpanded)}
                            onClick={() => { setBranchOpen(roomsKey, true); onOpenSection(project.id, "rooms"); }} />
                          {roomsExpanded && (
                            <div className="ml-[11px] flex flex-col gap-[2px] border-l border-hairline/40 pb-0.5 pl-2.5 pt-0.5">
                              {projectRoomsList.map((room) => {
                                const selected = current && activeSection === "rooms" && openRoomId === room.id;
                                return (
                                  <button key={room.id} type="button" aria-current={selected ? "page" : undefined} onClick={() => onOpenRoom(project.id, room.id)}
                                    className={cn("flex h-[30px] w-full items-center gap-2 rounded-lg px-1.5 text-left text-[12px] outline-none transition-colors focus-visible:ring-1 focus-visible:ring-accent/60",
                                      selected ? "bg-raised font-medium text-ink shadow-[0_1px_2px_rgb(0_0_0/0.10)]" : "text-ink-secondary hover:bg-raised/40 hover:text-ink")}>
                                    <MessagesSquare size={13} className={cn("shrink-0", selected ? "text-ink" : "text-ink-tertiary")} />
                                    <span className="min-w-0 flex-1 truncate leading-none">{room.name}</span>
                                    <span className="shrink-0 text-[9.5px] tabular-nums text-ink-tertiary">{formatWhen(roomTime(room))}</span>
                                  </button>
                                );
                              })}
                              {projectRoomsList.length === 0 && <div className="px-2 py-2 text-[11px] text-ink-secondary">{t("projects.noRooms")}</div>}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              {filteredProjects.length === 0 && <div className="px-3 py-6 text-center text-[13px] text-ink-secondary">{t("projects.emptyProjects")}</div>}
            </div>
          )}
          {view === "conversations" && (
            <div className="flex flex-col gap-2 pt-1">
              <div className="flex flex-col gap-2 px-1.5 pt-1">
                <div role="group" aria-label={t("conversations.filterLabel")} className="grid grid-cols-3 gap-0.5 rounded-[10px] bg-inset p-0.5">
                  {([["all", t("conversations.all")], ["free", t("conversations.free")], ["project", t("conversations.project")]] as Array<[ConvFilter, string]>).map(([id, label]) => (
                    <button key={id} type="button" aria-pressed={convProjectFilter === "all" && convFilter === id}
                      onClick={() => { onProjectFilterChange("all"); onConvFilter(id); }}
                      className={cn("flex h-7 items-center justify-center rounded-lg text-[11.5px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                        convProjectFilter === "all" && convFilter === id ? "bg-raised text-ink shadow-[0_1px_2px_rgb(0_0_0/0.10)]" : "text-ink-secondary hover:text-ink")}>{label}</button>
                  ))}
                </div>
                <div className="flex items-center gap-2 rounded-md border border-hairline/40 bg-inset/40 px-2.5 py-1.5">
                  <FolderKanban size={13} className="shrink-0 text-ink-secondary" />
                  <select aria-label={t("conversations.filterByProject")} value={convProjectFilter} onChange={(event) => onProjectFilterChange(event.target.value)}
                    className="min-w-0 flex-1 cursor-pointer appearance-none bg-transparent text-[12px] text-ink focus:outline-none">
                    <option value="all">{t("conversations.allProjects")}</option>
                    {projects.filter((project) => !project.builtin).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
                  </select>
                  <ChevronDown size={12} className="shrink-0 text-ink-secondary" />
                </div>
              </div>
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center justify-between px-2.5 pb-1 pt-1">
                  <span className="text-[11.5px] font-medium tracking-[0.01em] text-ink-tertiary">{t("conversations.title")}</span>
                  <span className="text-[10.5px] tabular-nums text-ink-tertiary">{visibleConversations.length}</span>
                </div>
                {visibleConversations.map((item) => {
                  const bot = item.botId ? bots.find((candidate) => candidate.id === item.botId) : undefined;
                  const project = projects.find((candidate) => candidate.id === item.projectId) ?? projects.find((candidate) => candidate.builtin);
                  const selected = selectedConversationKey === item.key;
                  return (
                    <button key={item.key} type="button" aria-current={selected ? "page" : undefined} onClick={() => onSelectConversation(item)}
                      className={cn("flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left outline-none transition-colors focus-visible:ring-1 focus-visible:ring-accent/60",
                        selected ? "bg-raised shadow-[0_1px_2px_rgb(0_0_0/0.10)]" : "hover:bg-raised/50")}>
                      {bot ? <BotAvatar bot={bot} size={28} animated={false} /> : <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-inset text-ink-secondary"><MessagesSquare size={14} /></span>}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <span className="min-w-0 flex-1 truncate text-[12px] font-medium leading-4 text-ink">{item.title}</span>
                          <span className="shrink-0 text-[10px] leading-none tabular-nums text-ink-tertiary">{formatWhen(item.updatedAt)}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {bot && <span className="text-[10.5px] leading-none text-ink-secondary">{bot.name}</span>}
                          {item.ownerKind === "original" && <OriginalTag />}
                          {project && <ProjectTag project={project} />}
                          {item.folderName && <span className="inline-flex items-center gap-1 text-[10px] leading-none text-ink-tertiary"><Folder size={10} />{item.folderName}</span>}
                        </div>
                        {item.preview && <p className="mt-1 truncate text-[11px] leading-4 text-ink-secondary">{item.preview}</p>}
                      </div>
                    </button>
                  );
                })}
                {visibleConversations.length === 0 && <div className="px-3 py-6 text-center text-[13px] text-ink-secondary">{t("projects.emptyConversations")}</div>}
              </div>
            </div>
          )}
        </GlassScroller>
      </GlassScrollFrame>
    </aside>
  );
}

function AddBotDialog({ project, originals, members, onAdded, onClose }: {
  project: ProjectSummary;
  originals: Bot[];
  members: Bot[];
  onAdded: (instance: Bot) => void;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState<{ botId: string; archived: Array<{ id: string; name?: string }> } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const memberSourceIds = new Set(members.map((member) => member.sourceBotId).filter((id): id is string => Boolean(id)));
  const add = async (botId: string, extra: { reuseArchived?: boolean; createNew?: boolean; reuseInstanceId?: string } = {}) => {
    setBusy(true); setError(null);
    try {
      const result = await api<{ instance: Bot }>(`/api/projects/${project.id}/bots`, { method: "POST", body: JSON.stringify({ botId, ...extra }) });
      onAdded(result.instance);
    } catch (cause) {
      if (cause instanceof ApiError && cause.body?.code === "archived-instance-choice") {
        const archived = Array.isArray(cause.body.archivedInstances) ? cause.body.archivedInstances as Array<{ id: string; name?: string }> : [];
        setChoice({ botId, archived });
      } else setError(cause instanceof Error ? cause.message : String(cause));
    } finally { setBusy(false); }
  };
  return (
    <ModalShell label={t("projects.addBotTo", { project: project.name })} title={t("projects.addBotTo", { project: project.name })} description={t("projects.addBotDescription")} onClose={onClose}>
      {choice ? (
        <div className="mt-4 flex flex-col gap-3">
          <p className="text-[12px] leading-relaxed text-ink-secondary">{t("projects.archivedChoice")}</p>
          <button type="button" className="ui-button ui-button-primary justify-start" disabled={busy} onClick={() => void add(choice.botId, { reuseArchived: true })}>
            <ArchiveRestore size={14} />{t("projects.reuseArchived")}
          </button>
          <button type="button" className="ui-button justify-start" disabled={busy} onClick={() => void add(choice.botId, { createNew: true })}>
            <Plus size={14} />{t("projects.createFresh")}
          </button>
          {error && <p role="alert" className="text-[12px] text-danger">{error}</p>}
          <div className="flex justify-end"><button type="button" className="ui-button ui-button-sm" onClick={onClose}>{t("common.close")}</button></div>
        </div>
      ) : (
        <>
          <div className="mt-4 flex max-h-[320px] flex-col gap-1.5 overflow-y-auto">
            {originals.map((bot) => {
              const already = memberSourceIds.has(bot.id);
              return (
                <div key={bot.id} className="flex items-center gap-3 rounded-xl border border-hairline/40 bg-card px-3 py-2.5">
                  <BotAvatar bot={bot} size={30} animated={false} />
                  <div className="min-w-0 flex-1"><span className="block truncate text-[12.5px] font-medium text-ink">{bot.name}</span><span className="block truncate text-[11px] text-ink-secondary">{bot.title}</span></div>
                  {already ? <span className="shrink-0 text-[11px] text-ink-tertiary">{t("projects.alreadyMember")}</span>
                    : <button type="button" className="ui-button ui-button-sm shrink-0" disabled={busy} onClick={() => void add(bot.id)}><Plus size={12} />{t("projects.add")}</button>}
                </div>
              );
            })}
            {originals.length === 0 && <span className="py-3 text-center text-[12px] text-ink-secondary">{t("projects.emptyBots")}</span>}
          </div>
          {error && <p role="alert" className="mt-3 text-[12px] text-danger">{error}</p>}
          <div className="mt-4 flex justify-end"><button type="button" className="ui-button ui-button-sm" onClick={onClose}>{t("common.close")}</button></div>
        </>
      )}
    </ModalShell>
  );
}

function DirectoryPickerDialog({ initialPath, onSelect, onClose }: { initialPath: string; onSelect: (path: string) => void; onClose: () => void }) {
  const [path, setPath] = useState(initialPath);
  const [listing, setListing] = useState<{ path: string; parent: string | null; dirs: Array<{ name: string; path: string }> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async (target: string) => {
    setLoading(true); setError(null);
    try {
      const result = await api<{ path: string; parent: string | null; dirs: Array<{ name: string; path: string }> }>(`/api/projects/directories${target.trim() ? `?path=${encodeURIComponent(target.trim())}` : ""}`);
      setListing(result); setPath(result.path);
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(initialPath); }, [load, initialPath]);
  const current = listing?.path ?? path;
  return (
    <ModalShell label={t("projects.pickDirectoryTitle")} title={t("projects.pickDirectoryTitle")} onClose={onClose}>
      <div className="mt-3 flex items-center gap-2">
        <button type="button" className="ui-button ui-button-sm shrink-0" disabled={!listing?.parent || loading} onClick={() => listing?.parent && void load(listing.parent)}>
          <ArrowUpRight size={13} className="rotate-[-135deg]" />{t("projects.pickDirectoryUp")}
        </button>
        <code className="min-w-0 flex-1 truncate rounded-lg border border-hairline/40 bg-inset px-2.5 py-1.5 font-mono text-[11.5px] text-ink" title={current}>{current}</code>
      </div>
      <div className="mt-3 flex max-h-[280px] flex-col gap-0.5 overflow-y-auto rounded-lg border border-hairline/40 bg-card p-1">
        {loading && <span className="px-2 py-2 text-[12px] text-ink-secondary">{t("projects.pickDirectoryLoading")}</span>}
        {!loading && listing?.dirs.map((dir) => (
          <button key={dir.path} type="button" onClick={() => void load(dir.path)}
            className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-ink hover:bg-raised/50">
            <Folder size={14} className="shrink-0 text-ink-secondary" /><span className="truncate">{dir.name}</span>
          </button>
        ))}
        {!loading && !error && listing && listing.dirs.length === 0 && <span className="px-2 py-2 text-[12px] text-ink-secondary">{t("projects.pickDirectoryEmpty")}</span>}
      </div>
      {error && <p role="alert" className="mt-2 text-[12px] text-danger">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="ui-button ui-button-sm" onClick={onClose}>{t("common.cancel")}</button>
        <button type="button" className="ui-button ui-button-sm ui-button-primary" disabled={!current || loading} onClick={() => onSelect(current)}>
          <FolderOpen size={13} />{t("projects.pickDirectorySelect")}
        </button>
      </div>
    </ModalShell>
  );
}

function NewProjectDialog({ onCreated, onClose }: { onCreated: (project: Project) => void; onClose: () => void }) {
  const { state } = useStore();
  const [step, setStep] = useState(1);
  const [emoji, setEmoji] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [cwd, setCwd] = useState("");
  const [selectedBots, setSelectedBots] = useState<Record<string, boolean>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [agentsInfo, setAgentsInfo] = useState<{ path: string; exists: boolean; text: string } | null>(null);
  const [agentsLoading, setAgentsLoading] = useState(false);
  const [agentsChoice, setAgentsChoice] = useState<"existing" | "new">("new");
  const [newAgentsText, setNewAgentsText] = useState("# Project instructions\n\n");
  const [createAgents, setCreateAgents] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const originals = state.bots.filter((bot) => !bot.projectId && !bot.hidden);
  const chosen = originals.filter((bot) => selectedBots[bot.id]);
  const canPick = Boolean(window.ogb?.pickFolder);
  const pickDirectory = async () => {
    const chosenPath = await window.ogb?.pickFolder?.(cwd || undefined);
    if (chosenPath) { setCwd(chosenPath); setError(null); }
  };
  const inspectAgents = useCallback(async (target: string) => {
    if (!target.trim()) { setAgentsInfo(null); return; }
    setAgentsLoading(true);
    try {
      const result = await api<{ path: string; exists: boolean; text: string }>(`/api/projects/directory-agents?cwd=${encodeURIComponent(target.trim())}`);
      setAgentsInfo(result);
      setAgentsChoice(result.exists ? "existing" : "new");
      setCreateAgents(!result.exists);
    } catch (cause) {
      setAgentsInfo(null);
      setAgentsChoice("new");
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally { setAgentsLoading(false); }
  }, []);
  useEffect(() => {
    if (step === 3) void inspectAgents(cwd);
  }, [step, cwd, inspectAgents]);
  const next = () => {
    if (step === 1) {
      if (!name.trim()) { setError(t("projects.nameRequired")); return; }
      setError(null); setStep(2); return;
    }
    if (step === 2) { setError(null); setStep(3); }
  };
  const back = () => { setError(null); setStep((current) => Math.max(1, current - 1)); };
  const submit = async () => {
    if (!name.trim()) { setError(t("projects.nameRequired")); setStep(1); return; }
    setBusy(true); setError(null);
    try {
      const result = await api<{ project: Project }>("/api/projects", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          cwd: cwd.trim() || null,
          ...(emoji.trim() ? { emoji: emoji.trim() } : {}),
          ...(description.trim() ? { description: description.trim() } : {}),
        }),
      });
      for (const bot of chosen) {
        await api(`/api/projects/${result.project.id}/bots`, { method: "POST", body: JSON.stringify({ botId: bot.id }) });
      }
      const writeAgents = Boolean(cwd.trim()) && (agentsInfo?.exists ? agentsChoice === "new" : createAgents);
      if (writeAgents) {
        await api(`/api/projects/${result.project.id}/agents`, { method: "PUT", body: JSON.stringify({ text: newAgentsText }) });
      }
      onCreated(result.project);
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  };
  const footer = (
    <div className="mt-4 flex items-center justify-between gap-2">
      <span className="text-[11px] text-ink-tertiary">{t("projects.step", { current: step, total: 3 })}</span>
      <div className="flex items-center gap-2">
        <button type="button" className="ui-button ui-button-sm" onClick={onClose} disabled={busy}>{t("common.cancel")}</button>
        {step > 1 && <button type="button" className="ui-button ui-button-sm" onClick={back} disabled={busy}>{t("projects.back")}</button>}
        {step < 3 ? (
          <button key="next" type="button" className="ui-button ui-button-sm ui-button-primary" onClick={next} disabled={busy}>{t("projects.next")}</button>
        ) : (
          <button key="create" type="button" className="ui-button ui-button-sm ui-button-primary" onClick={() => void submit()} disabled={busy}><Plus size={13} />{t("projects.create")}</button>
        )}
      </div>
    </div>
  );
  return (
    <ModalShell label={t("projects.newProject")} title={t("projects.newProject")} description={t("projects.newProjectDescription")} onClose={onClose}>
      <form className="mt-4 flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); if (step === 3) void submit(); else next(); }}>
        {step === 1 && (
          <>
            <div className="grid grid-cols-[80px_1fr] gap-2">
              <label className="flex flex-col gap-1 text-[11.5px] text-ink-secondary">{t("projects.icon")}
                <input autoFocus value={emoji} onChange={(event) => setEmoji(event.target.value)} maxLength={8} className="rounded-lg border border-hairline/50 bg-inset px-2.5 py-1.5 text-center text-[15px] text-ink focus:outline-none" />
              </label>
              <label className="flex flex-col gap-1 text-[11.5px] text-ink-secondary">{t("projects.name")}
                <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} className="rounded-lg border border-hairline/50 bg-inset px-2.5 py-1.5 text-[13px] text-ink focus:outline-none" />
              </label>
            </div>
            <label className="flex flex-col gap-1 text-[11.5px] text-ink-secondary">{t("projects.description")}
              <input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={200} className="rounded-lg border border-hairline/50 bg-inset px-2.5 py-1.5 text-[13px] text-ink focus:outline-none" />
            </label>
            <label className="flex flex-col gap-1 text-[11.5px] text-ink-secondary">{t("projects.directory")}
              <span className="flex items-center gap-2">
                <input value={cwd} onChange={(event) => { setCwd(event.target.value); setError(null); }} placeholder="/path/to/project" disabled={busy}
                  className="min-w-0 flex-1 rounded-lg border border-hairline/50 bg-inset px-2.5 py-1.5 font-mono text-[12px] text-ink focus:outline-none" />
                <button type="button" className="ui-button ui-button-sm shrink-0" disabled={busy}
                  onClick={() => { if (canPick) void pickDirectory(); else setPickerOpen(true); }}>
                  <FolderOpen size={13} />{t("projects.chooseDirectory")}
                </button>
              </span>
            </label>
          </>
        )}
        {step === 2 && (
          <div className="flex flex-col gap-1.5">
            <div>
              <span className="block text-[12px] font-medium text-ink">{t("projects.importBots")}</span>
              <span className="mt-0.5 block text-[11px] leading-relaxed text-ink-tertiary">{t("projects.importBotsHint")}</span>
            </div>
            <div className="flex max-h-[280px] flex-col gap-1 overflow-y-auto rounded-lg border border-hairline/40 bg-card p-1">
              {originals.map((bot) => {
                const selected = Boolean(selectedBots[bot.id]);
                return (
                  <label key={bot.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[12px] text-ink hover:bg-raised/50">
                    <input type="checkbox" checked={selected} onChange={(event) => setSelectedBots((previous) => ({ ...previous, [bot.id]: event.target.checked }))} />
                    <BotAvatar bot={bot} size={22} animated={false} />
                    <span className="min-w-0 flex-1 truncate">{bot.name}</span>
                  </label>
                );
              })}
              {originals.length === 0 && <span className="px-2 py-2 text-center text-[11.5px] text-ink-secondary">{t("projects.emptyBots")}</span>}
            </div>
          </div>
        )}
        {step === 3 && (
          <div className="flex flex-col gap-2.5">
            <span className="text-[12px] font-medium text-ink">{t("projects.importAgents")}</span>
            {!cwd.trim() ? (
              <p className="rounded-lg border border-hairline/40 bg-card px-3 py-2.5 text-[12px] leading-relaxed text-ink-secondary">{t("projects.agentsNoDirectory")}</p>
            ) : agentsLoading ? (
              <p className="text-[12px] text-ink-secondary">{t("projects.agentsLoading")}</p>
            ) : (
              <>
                <p className="text-[12px] leading-relaxed text-ink-secondary">{agentsInfo?.exists ? t("projects.agentsFound", { path: agentsInfo.path }) : t("projects.agentsNotFound")}</p>
                {agentsInfo?.exists ? (
                  <div className="flex flex-col gap-1.5">
                    <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-hairline/40 bg-card px-2.5 py-2 text-[12px] text-ink">
                      <input type="radio" name="agents-choice" checked={agentsChoice === "existing"} onChange={() => setAgentsChoice("existing")} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{t("projects.agentsUseExisting")}</span>
                        <span className="mt-0.5 block text-[11px] text-ink-secondary">{agentsInfo.path}</span>
                      </span>
                    </label>
                    <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-hairline/40 bg-card px-2.5 py-2 text-[12px] text-ink">
                      <input type="radio" name="agents-choice" checked={agentsChoice === "new"} onChange={() => setAgentsChoice("new")} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{t("projects.agentsCreateNew")}</span>
                        <span className="mt-0.5 block text-[11px] text-ink-secondary">{t("projects.agentsReplaceWarning")}</span>
                      </span>
                    </label>
                    {agentsChoice === "existing" && (
                      <pre className="max-h-[140px] overflow-auto whitespace-pre-wrap rounded-lg border border-hairline/40 bg-card px-3 py-2 font-mono text-[11px] leading-relaxed text-ink-secondary">{agentsInfo.text || t("projects.agentsEmpty")}</pre>
                    )}
                  </div>
                ) : (
                  <label className="flex cursor-pointer items-center gap-2 text-[12px] text-ink">
                    <input type="checkbox" checked={createAgents} onChange={(event) => setCreateAgents(event.target.checked)} />
                    {t("projects.agentsCreateNew")}
                  </label>
                )}
                {(agentsChoice === "new" && agentsInfo?.exists) || (!agentsInfo?.exists && createAgents) ? (
                  <label className="flex flex-col gap-1 text-[11.5px] text-ink-secondary">{t("projects.agentsContent")}
                    <textarea value={newAgentsText} onChange={(event) => setNewAgentsText(event.target.value)} rows={5} maxLength={24000}
                      className="resize-y rounded-lg border border-hairline/50 bg-inset px-2.5 py-1.5 font-mono text-[11.5px] leading-relaxed text-ink focus:outline-none" />
                  </label>
                ) : null}
              </>
            )}
          </div>
        )}
        {error && <p role="alert" className="text-[12px] text-danger">{error}</p>}
        {footer}
      </form>
      {pickerOpen && <DirectoryPickerDialog initialPath={cwd} onSelect={(chosenPath) => { setCwd(chosenPath); setError(null); setPickerOpen(false); }} onClose={() => setPickerOpen(false)} />}
    </ModalShell>
  );
}


function NewRoomDialog({ project, members, onCreated, onClose }: { project: ProjectSummary; members: Bot[]; onCreated: (roomId: string) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<Record<string, boolean>>(() => Object.fromEntries(members.map((member) => [member.id, true])));
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const memberIds = members.filter((member) => selected[member.id]).map((member) => member.id);
  const submit = async () => {
    if (!name.trim() || memberIds.length === 0) { setError(t("projects.newRoomRequired")); return; }
    setBusy(true); setError(null);
    try {
      const result = await api<{ room: { id: string } }>(`/api/projects/${project.id}/rooms`, { method: "POST", body: JSON.stringify({ name: name.trim(), memberIds, ...(description.trim() ? { description: description.trim() } : {}) }) });
      onCreated(result.room.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  };
  return (
    <ModalShell label={t("projects.newRoom")} title={`${t("projects.newRoom")} · ${project.name}`} onClose={onClose}>
      <form className="mt-4 flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <label className="flex flex-col gap-1 text-[11.5px] text-ink-secondary">{t("projects.name")}
          <input autoFocus value={name} onChange={(event) => setName(event.target.value)} maxLength={100} className="rounded-lg border border-hairline/50 bg-inset px-2.5 py-1.5 text-[13px] text-ink focus:outline-none" />
        </label>
        <label className="flex flex-col gap-1 text-[11.5px] text-ink-secondary">{t("projects.description")}
          <input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={120} className="rounded-lg border border-hairline/50 bg-inset px-2.5 py-1.5 text-[13px] text-ink focus:outline-none" />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className="text-[11.5px] text-ink-secondary">{t("projects.members")}</span>
          {members.map((member) => (
            <label key={member.id} className="flex items-center gap-2 rounded-lg border border-hairline/40 bg-card px-2.5 py-1.5 text-[12px] text-ink">
              <input type="checkbox" checked={Boolean(selected[member.id])} onChange={(event) => setSelected((previous) => ({ ...previous, [member.id]: event.target.checked }))} />
              <BotAvatar bot={member} size={22} animated={false} /><span className="truncate">{member.name}</span>
            </label>
          ))}
        </div>
        {error && <p role="alert" className="text-[12px] text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="ui-button ui-button-sm" onClick={onClose}>{t("common.cancel")}</button>
          <button type="submit" className="ui-button ui-button-sm ui-button-primary" disabled={busy}><Plus size={13} />{t("projects.create")}</button>
        </div>
      </form>
    </ModalShell>
  );
}

export function WorkspaceViews({ rightPanel }: { rightPanel?: ReactNode } = {}) {
  const { state, dispatch } = useStore();
  const view: ViewTab = state.activeView === "projects" ? "projects" : state.activeView === "conversations" ? "conversations" : "bots";
  const [remoteProjects, setRemoteProjects] = useState<ProjectSummary[]>([]);
  const [details, setDetails] = useState<Record<string, ProjectSummary>>({});
  const [memory, setMemory] = useState<Record<string, MemoryEntry[]>>({});
  const [workflows, setWorkflows] = useState<WorkflowRow[]>([]);
  const [routines, setRoutines] = useState<RoutineRow[]>([]);
  const [overlapWarnings, setOverlapWarnings] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({});
  const [addBotProjectId, setAddBotProjectId] = useState<string | null>(null);
  const [newRoomProjectId, setNewRoomProjectId] = useState<string | null>(null);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [deleteOriginal, setDeleteOriginal] = useState<Bot | null>(null);
  const [agentsDraft, setAgentsDraft] = useState<{ project: ProjectSummary; text: string } | null>(null);
  const [folderDialogBot, setFolderDialogBot] = useState<Bot | null>(null);
  const [confirmProject, setConfirmProject] = useState<{ kind: "archive" | "delete"; project: ProjectSummary } | null>(null);
  const [removeMember, setRemoveMember] = useState<{ project: ProjectSummary; member: Bot; successorId: string } | null>(null);
  const [selectedConversationKey, setSelectedConversationKey] = useState<string | null>(() => readUrl("thread"));
  const [convFilter, setConvFilter] = useState<ConvFilter>("all");
  const [convProjectFilter, setConvProjectFilter] = useState("all");
  const [activeProjectId, setActiveProjectId] = useState<string>(() => readUrl("project") ?? GENERAL_PROJECT_ID);
  const [activeSection, setActiveSection] = useState<ProjectSection>(() => {
    const value = readUrl("section");
    return value === "bots" || value === "rooms" ? value : "home";
  });
  const [openProjectBotId, setOpenProjectBotId] = useState<string | null>(() => readUrl("bot"));
  const [openRoomId, setOpenRoomId] = useState<string | null>(() => readUrl("room"));
  const [selectedOriginalId, setSelectedOriginalId] = useState<string>(() => {
    const selected = state.bots.find((bot) => bot.id === state.selectedId && !bot.projectId);
    return selected?.id ?? state.bots.find((bot) => !bot.projectId)?.id ?? "";
  });

  const projects = remoteProjects.length > 0 ? remoteProjects : state.projects as ProjectSummary[];

  const refreshProjects = useCallback(async () => {
    try {
      const result = await api<{ projects: ProjectSummary[]; overlapWarnings?: Array<string | { message: string }> }>("/api/projects");
      setRemoteProjects(result.projects ?? []);
      setOverlapWarnings((result.overlapWarnings ?? []).map((warning) => typeof warning === "string" ? warning : warning.message).filter(Boolean));
      const map: Record<string, ProjectSummary> = {};
      for (const project of result.projects ?? []) map[project.id] = project;
      setDetails(map);
    } catch { /* offline or test fixture: keep state.projects */ }
  }, []);

  useEffect(() => { void refreshProjects(); }, [refreshProjects, state.projects]);
  useEffect(() => {
    void api<{ workflows: WorkflowRow[] }>("/api/workflows").then((result) => setWorkflows(result.workflows ?? [])).catch(() => {});
    void api<{ routines: RoutineRow[] }>("/api/routines").then((result) => setRoutines(result.routines ?? [])).catch(() => {});
  }, []);
  useEffect(() => {
    if (!activeProjectId) return;
    void api<{ entries: MemoryEntry[] }>(`/api/projects/${activeProjectId}/memory`).then((result) => {
      setMemory((previous) => ({ ...previous, [activeProjectId]: result.entries ?? [] }));
    }).catch(() => {});
  }, [activeProjectId, state.projects]);

  useEffect(() => {
    if (!projects.some((project) => project.id === activeProjectId)) {
      const fallback = projects.find((project) => !project.builtin) ?? projects.find((project) => project.builtin) ?? projects[0];
      if (fallback) setActiveProjectId(fallback.id);
    }
  }, [projects, activeProjectId]);

  const activeProject = projects.find((project) => project.id === activeProjectId) ?? projects.find((project) => project.builtin) ?? projects[0];
  const detail = activeProject ? details[activeProject.id] ?? activeProject : undefined;
  const projectMembers = activeProject ? activeMembers(state.bots, activeProject.id) : [];
  const allProjectMembers = activeProject ? allMembers(state.bots, activeProject.id) : [];
  const chief = activeProject?.chiefInstanceId ? state.bots.find((bot) => bot.id === activeProject.chiefInstanceId) : undefined;
  const projectRoomsList = activeProject ? projectRooms(state.groups, activeProject.id) : [];
  const projectWorkflows = activeProject ? workflows.filter((workflow) => activeProject.builtin ? !workflow.projectId : workflow.projectId === activeProject.id) : [];
  const projectRoutines = activeProject ? routines.filter((routine) => projectMembers.some((member) => member.id === routine.botId)) : [];

  const conversations = useMemo<ConversationItem[]>(() => {
    const items: ConversationItem[] = [];
    const projectName = (id: string) => projects.find((project) => project.id === id)?.name ?? t("projects.generalName");
    for (const bot of state.bots) {
      if (bot.hidden) continue;
      const projectId = bot.projectId ?? GENERAL_PROJECT_ID;
      const folders = bot.folders ?? bot.projects ?? [];
      const tasks = (bot.tasks ?? []).filter((task) => !task.routineRunId);
      const rows = tasks.length ? tasks : [{ threadId: bot.threadId, title: t("task.newShort"), createdAt: 0 } as Task];
      for (const task of rows) {
        const folderId = task.folderId ?? task.projectId;
        const folder = folders.find((candidate) => candidate.id === folderId);
        items.push({
          key: task.threadId,
          threadId: task.threadId,
          title: task.title || t("task.newShort"),
          botId: bot.id,
          ownerKind: bot.projectId ? "instance" : "original",
          projectId,
          projectName: projectName(projectId),
          folderName: folder?.name,
          updatedAt: taskTime(task, 0),
          preview: lastMessagePreview(bot, task.threadId),
        });
      }
    }
    for (const group of state.groups) {
      if (group.dm) continue;
      const projectId = group.projectId ?? GENERAL_PROJECT_ID;
      const tasks = (group.tasks ?? []).filter((task) => task.threadId);
      const rows = tasks.length ? tasks : [{ threadId: group.threadId, title: group.name, createdAt: group.createdAt ?? 0, updatedAt: group.createdAt ?? 0 }];
      for (const task of rows) {
        const threadId = task.threadId;
        const updatedAt = Math.max(task.lastThreadOrderAt ?? 0, task.updatedAt ?? task.createdAt ?? 0, group.createdAt ?? 0);
        items.push({
          key: threadId,
          threadId,
          title: task.title || group.name,
          groupId: group.id,
          ownerKind: "room",
          projectId,
          projectName: projectName(projectId),
          updatedAt,
          preview: groupPreview(group, threadId),
        });
      }
    }
    return items;
  }, [state.bots, state.groups, projects]);

  const selectedConversation = conversations.find((item) => item.key === selectedConversationKey)
    ?? [...conversations].sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const selectedConversationBot = selectedConversation?.botId ? state.bots.find((bot) => bot.id === selectedConversation.botId) : undefined;
  const selectedConversationGroup = selectedConversation?.groupId ? state.groups.find((group) => group.id === selectedConversation.groupId) : undefined;

  useEffect(() => {
    if (view === "conversations" && !selectedConversationKey && selectedConversation) setSelectedConversationKey(selectedConversation.key);
  }, [view, selectedConversationKey, selectedConversation]);

  useEffect(() => {
    if (view !== "projects" || !activeProject) return;
    if (activeSection === "home") {
      writeUrl({ view: "projects", project: activeProject.id, section: "home", bot: null, room: null, thread: null });
    } else if (activeSection === "rooms") {
      writeUrl({ view: "projects", project: activeProject.id, section: "rooms", bot: null, room: openRoomId, thread: null });
    } else {
      writeUrl({ view: "projects", project: activeProject.id, section: "bots", bot: openProjectBotId, room: null, thread: null });
    }
  }, [view, activeProject, activeSection, openProjectBotId, openRoomId]);

  useEffect(() => {
    if (view === "conversations" && selectedConversation) writeUrl({ view: "conversations", thread: selectedConversation.threadId, project: null, section: null, bot: null, room: null });
    else if (view === "bots") writeUrl({ view: "bots", project: null, section: null, bot: selectedOriginalId || null, room: null, thread: null });
  }, [view, selectedConversation, selectedOriginalId]);

  const openMemberChat = useCallback((projectId: string, botId: string, preferredThreadId?: string) => {
    const bot = state.bots.find((candidate) => candidate.id === botId);
    if (!bot) return;
    const task = latestConversationForMember(bot, preferredThreadId);
    setActiveProjectId(projectId);
    setActiveSection("bots");
    setOpenProjectBotId(bot.id);
    setOpenRoomId(null);
    setExpandedProjects((previous) => ({ ...previous, [projectId]: true }));
    dispatch({ type: "selectProjectItem", id: bot.id });
    if (task) dispatch({ type: "switchTask", botId: bot.id, threadId: task.threadId, preserveView: true });
    else dispatch({ type: "selectProjectItem", id: bot.id });
  }, [dispatch, state.bots]);

  const openRoom = useCallback((projectId: string, roomId: string) => {
    setActiveProjectId(projectId);
    setActiveSection("rooms");
    setOpenRoomId(roomId);
    setOpenProjectBotId(null);
    setExpandedProjects((previous) => ({ ...previous, [projectId]: true }));
    dispatch({ type: "selectProjectItem", id: roomId });
  }, [dispatch]);

  const openProjectSection = useCallback((projectId: string, section: ProjectSection) => {
    const project = projects.find((candidate) => candidate.id === projectId);
    setActiveProjectId(projectId);
    setActiveSection(section);
    setExpandedProjects((previous) => ({ ...previous, [projectId]: true }));
    if (section === "home") {
      setOpenProjectBotId(null); setOpenRoomId(null);
      writeUrl({ view: "projects", project: projectId, section: "home", bot: null, room: null });
    } else if (section === "rooms") {
      const latest = latestRoom(projectRooms(state.groups, projectId));
      setOpenProjectBotId(null);
      setOpenRoomId(latest?.id ?? null);
      if (latest) dispatch({ type: "selectProjectItem", id: latest.id });
      writeUrl({ view: "projects", project: projectId, section: "rooms", room: latest?.id ?? null, bot: null });
    } else if (project) {
      const latest = latestProjectConversation(state.bots, projectId);
      setOpenRoomId(null);
      if (latest) {
        setOpenProjectBotId(latest.bot.id);
        dispatch({ type: "selectProjectItem", id: latest.bot.id });
        if (latest.task) dispatch({ type: "switchTask", botId: latest.bot.id, threadId: latest.task.threadId, preserveView: true });
        writeUrl({ view: "projects", project: projectId, section: "bots", bot: latest.bot.id, room: null });
      } else {
        setOpenProjectBotId(null);
        writeUrl({ view: "projects", project: projectId, section: "bots", bot: null, room: null });
      }
    }
  }, [dispatch, projects, state.bots, state.groups]);

  const selectOriginal = useCallback((botId: string) => {
    setSelectedOriginalId(botId);
    const bot = state.bots.find((candidate) => candidate.id === botId && !candidate.projectId);
    if (!bot) { dispatch({ type: "showChat" }); return; }
    const task = latestTask(bot);
    dispatch({ type: "selectProjectItem", id: bot.id });
    if (task) dispatch({ type: "switchTask", botId: bot.id, threadId: task.threadId, preserveView: true });
    else dispatch({ type: "select", id: bot.id });
  }, [dispatch, state.bots]);

  const selectConversation = useCallback((item: ConversationItem) => {
    setSelectedConversationKey(item.key);
    if (item.groupId) {
      dispatch({ type: "selectProjectItem", id: item.groupId });
      const group = state.groups.find((candidate) => candidate.id === item.groupId);
      if (group && group.threadId !== item.threadId) dispatch({ type: "switchGroupTask", groupId: group.id, threadId: item.threadId });
    } else if (item.botId) {
      dispatch({ type: "selectProjectItem", id: item.botId });
      const bot = state.bots.find((candidate) => candidate.id === item.botId);
      if (bot && bot.threadId !== item.threadId) dispatch({ type: "switchTask", botId: bot.id, threadId: item.threadId, preserveView: true });
    }
  }, [dispatch, state.groups, state.bots]);

  const openConversation = useCallback((item: ConversationItem) => {
    setSelectedConversationKey(item.key);
    dispatch({ type: "showConversations" });
    if (item.groupId) {
      dispatch({ type: "selectProjectItem", id: item.groupId });
      const group = state.groups.find((candidate) => candidate.id === item.groupId);
      if (group && group.threadId !== item.threadId) dispatch({ type: "switchGroupTask", groupId: group.id, threadId: item.threadId });
    } else if (item.botId) {
      dispatch({ type: "selectProjectItem", id: item.botId });
      const bot = state.bots.find((candidate) => candidate.id === item.botId);
      if (bot && bot.threadId !== item.threadId) dispatch({ type: "switchTask", botId: bot.id, threadId: item.threadId, preserveView: true });
    }
  }, [dispatch, state.bots, state.groups]);

  const toggleArchive = async () => {
    if (!activeProject) return;
    const archive = activeProject.archivedAt === undefined;
    try {
      await api(`/api/projects/${activeProject.id}/${archive ? "archive" : "restore"}`, { method: "POST", body: "{}" });
      setConfirmProject(null);
      await refreshProjects();
    } catch (error) { setConfirmProject(null); window.alert?.(error instanceof Error ? error.message : String(error)); }
  };

  const deleteProject = async () => {
    if (!activeProject) return;
    try {
      await api(`/api/projects/${activeProject.id}?confirm=true`, { method: "DELETE" });
      setConfirmProject(null);
      setActiveProjectId(GENERAL_PROJECT_ID);
      await refreshProjects();
    } catch (error) { setConfirmProject(null); window.alert?.(error instanceof Error ? error.message : String(error)); }
  };

  const removeBotFromProject = async (successorInstanceId?: string) => {
    if (!removeMember) return;
    try {
      await api(`/api/projects/${removeMember.project.id}/bots/${removeMember.member.id}`, { method: "DELETE", body: JSON.stringify(successorInstanceId ? { successorInstanceId } : {}) });
      setRemoveMember(null);
      await refreshProjects();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (error instanceof ApiError && error.body?.code === "need-successor") {
        const next = projectMembers.find((member) => member.id !== removeMember.member.id);
        setRemoveMember({ ...removeMember, successorId: next?.id ?? "" });
      } else window.alert?.(message);
    }
  };

  const setProjectChief = async (instanceId: string) => {
    if (!activeProject) return;
    try { await api(`/api/projects/${activeProject.id}/chief`, { method: "POST", body: JSON.stringify({ instanceId }) }); await refreshProjects(); }
    catch (error) { window.alert?.(error instanceof Error ? error.message : String(error)); }
  };

  useEffect(() => {
    const selected = state.bots.find((bot) => bot.id === state.selectedId && !bot.projectId);
    if (selected) setSelectedOriginalId(selected.id);
  }, [state.selectedId, state.bots]);

  const selectedOriginalBot = (() => {
    const match = state.bots.find((bot) => bot.id === selectedOriginalId && !bot.projectId);
    return match ?? state.bots.find((bot) => !bot.projectId);
  })();
  const selectedRoomInBots = view === "bots" ? state.groups.find((group) => group.id === state.selectedId) : undefined;
  useEffect(() => {
    if (view !== "bots") return;
    const current = state.bots.find((bot) => bot.id === state.selectedId);
    if (current && !current.projectId) {
      if (selectedOriginalId !== current.id) setSelectedOriginalId(current.id);
      return;
    }
    if (!current && state.groups.some((group) => group.id === state.selectedId)) return;
    if (selectedOriginalBot && selectedOriginalId !== selectedOriginalBot.id) setSelectedOriginalId(selectedOriginalBot.id);
  }, [view, selectedOriginalBot, selectedOriginalId, state.selectedId, state.bots, state.groups]);

  const selectedProjectBot = openProjectBotId ? state.bots.find((bot) => bot.id === openProjectBotId && (activeProject?.builtin ? !bot.projectId : bot.projectId === activeProject?.id) && bot.archivedAt === undefined) : undefined;
  const selectedRoom = openRoomId ? state.groups.find((group) => group.id === openRoomId && projectRoomsList.some((room) => room.id === group.id)) : undefined;

  const archiveTarget = confirmProject?.project;

  return (
    <>
      <WorkspaceSidebar
        view={view}
        projects={projects}
        bots={state.bots}
        groups={state.groups}
        query={query}
        onQuery={setQuery}
        activeProjectId={activeProject?.id ?? GENERAL_PROJECT_ID}
        activeSection={activeSection}
        expandedProjects={expandedProjects}
        onToggleProject={(id) => setExpandedProjects((previous) => ({ ...previous, [id]: previous[id] === false }))}
        onOpenSection={openProjectSection}
        openProjectBotId={openProjectBotId}
        openRoomId={openRoomId}
        onOpenProjectBot={(projectId, botId) => openMemberChat(projectId, botId)}
        onOpenRoom={openRoom}
        conversations={conversations}
        convFilter={convFilter}
        onConvFilter={setConvFilter}
        convProjectFilter={convProjectFilter}
        onProjectFilterChange={setConvProjectFilter}
        selectedConversationKey={selectedConversation?.key ?? null}
        onSelectConversation={selectConversation}
        selectedOriginalId={selectedOriginalId}
        onSelectOriginal={selectOriginal}
        onNewProject={() => setNewProjectOpen(true)}
        onViewTab={(next) => {
          if (next === "bots") dispatch({ type: "showChat" });
          else if (next === "projects") dispatch({ type: "showProjects" });
          else dispatch({ type: "showConversations" });
        }}
      />
      <div className="relative flex min-w-0 flex-1">
        {view === "bots" ? (
          selectedRoomInBots ? (
            <GroupView key={selectedRoomInBots.id} group={selectedRoomInBots} />
          ) : selectedOriginalBot ? (
            <ChatView key={`${selectedOriginalBot.id}-${selectedOriginalBot.threadId}`} bot={selectedOriginalBot} />
          ) : <Skeleton text={t("projects.emptyBots")} />
        ) : view === "conversations" ? (
          selectedConversation ? (
            selectedConversationGroup ? (
              <GroupView key={selectedConversationGroup.id} group={selectedConversationGroup} />
            ) : selectedConversationBot ? (
              <ChatView key={`${selectedConversationBot.id}-${selectedConversationBot.threadId}`} bot={selectedConversationBot} />
            ) : <Skeleton text={t("projects.emptyConversations")} />
          ) : <Skeleton text={t("projects.emptyConversations")} />
        ) : !activeProject ? (
          <Skeleton text={t("projects.emptyProjects")} />
        ) : activeSection === "home" ? (
          <ProjectHome
            key={activeProject.id}
            project={activeProject}
            detail={detail}
            members={allProjectMembers.filter((member) => activeProject.builtin || member.archivedAt === undefined)}
            chief={chief}
            bots={state.bots}
            rooms={projectRoomsList}
            workflows={projectWorkflows}
            routines={projectRoutines}
            conversations={conversations}
            memory={memory[activeProject.id] ?? []}
            overlapWarnings={activeProject.builtin ? [] : overlapWarnings}
            onOpenBot={openMemberChat}
            onOpenRoom={openRoom}
            onOpenSection={(section) => openProjectSection(activeProject.id, section)}
            onAddBot={() => setAddBotProjectId(activeProject.id)}
            onToggleArchive={() => setConfirmProject({ kind: "archive", project: activeProject })}
            onDelete={() => setConfirmProject({ kind: "delete", project: activeProject })}
            onViewConversations={() => { setConvFilter(activeProject.builtin ? "free" : "project"); setConvProjectFilter(activeProject.builtin ? "all" : activeProject.id); dispatch({ type: "showConversations" }); }}
            onOpenConversation={openConversation}
            onSetChief={(instanceId) => void setProjectChief(instanceId)}
            onRemoveBot={(member) => setRemoveMember({ project: activeProject, member, successorId: activeProject.chiefInstanceId === member.id ? (projectMembers.find((candidate) => candidate.id !== member.id)?.id ?? "") : "" })}
            onEditAgents={() => setAgentsDraft({ project: activeProject, text: details[activeProject.id]?.agentsText ?? "" })}
            onOpenTask={(item) => {
              if (item.roomId) {
                setActiveProjectId(activeProject.id);
                setActiveSection("rooms");
                setOpenRoomId(item.roomId);
                setOpenProjectBotId(null);
                dispatch({ type: "selectProjectItem", id: item.roomId });
                const room = state.groups.find((candidate) => candidate.id === item.roomId);
                if (room && room.threadId !== item.threadId) dispatch({ type: "switchGroupTask", groupId: room.id, threadId: item.threadId });
              } else if (item.botId) {
                openMemberChat(activeProject.id, item.botId, item.threadId);
              }
            }}
            onOpenRoutines={() => dispatch({ type: "showRoutines", section: "logs", view: "list", ...(projectMembers.length === 1 ? { botId: projectMembers[0]!.id } : {}) })}
            onOpenRoutineRun={(run) => dispatch({ type: "showRoutines", section: "schedule", view: "list", routineId: run.routineId, botId: run.botId })}
            onOpenBotsManagement={() => {
              setActiveProjectId(activeProject.id);
              setActiveSection("bots");
              setOpenProjectBotId(null);
              setOpenRoomId(null);
              setExpandedProjects((previous) => ({ ...previous, [activeProject.id]: true }));
              writeUrl({ view: "projects", project: activeProject.id, section: "bots", bot: null, room: null });
            }}
            onOpenUsage={() => dispatch({ type: "showUsage" })}
          />
        ) : activeSection === "rooms" ? (
          selectedRoom ? (
            <GroupView key={`${selectedRoom.id}-${selectedRoom.threadId}`} group={selectedRoom} />
          ) : <ProjectRoomsPage project={activeProject} rooms={projectRoomsList} onOpenRoom={openRoom} onNewRoom={activeProject.builtin ? undefined : () => setNewRoomProjectId(activeProject.id)} />
        ) : selectedProjectBot ? (
          <ChatView key={`${selectedProjectBot.id}-${selectedProjectBot.threadId}`} bot={selectedProjectBot} />
        ) : (
          <ProjectBotsPage project={activeProject} members={projectMembers} onOpenBot={openMemberChat} onAddBot={() => setAddBotProjectId(activeProject.id)} />
        )}
        {rightPanel}
      </div>
      {addBotProjectId && (() => {
        const project = projects.find((candidate) => candidate.id === addBotProjectId);
        if (!project) return null;
        return (
          <AddBotDialog
            project={project}
            originals={state.bots.filter((bot) => !bot.projectId)}
            members={allMembers(state.bots, project.id)}
            onAdded={(instance) => {
              setAddBotProjectId(null);
              void refreshProjects();
              openMemberChat(project.id, instance.id);
            }}
            onClose={() => setAddBotProjectId(null)}
          />
        );
      })()}
      {folderDialogBot && <BotProjectDialog bot={folderDialogBot} onClose={() => setFolderDialogBot(null)} />}
      {newProjectOpen && <NewProjectDialog onClose={() => setNewProjectOpen(false)} onCreated={(project) => { setNewProjectOpen(false); setActiveProjectId(project.id); setActiveSection("home"); void refreshProjects(); dispatch({ type: "showProjects" }); }} />}
      <ConfirmDialog
        open={confirmProject !== null}
        title={confirmProject?.kind === "delete" ? t("projects.deleteProjectTitle", { name: archiveTarget?.name ?? "" }) : archiveTarget?.archivedAt !== undefined ? t("projects.restoreProjectTitle") : t("projects.archiveProjectTitle", { name: archiveTarget?.name ?? "" })}
        body={confirmProject?.kind === "delete" ? t("projects.deleteProjectBody") : archiveTarget?.archivedAt !== undefined ? t("projects.restoreProjectBody") : t("projects.archiveProjectBody")}
        confirmLabel={confirmProject?.kind === "delete" ? t("projects.deleteProject") : archiveTarget?.archivedAt !== undefined ? t("projects.restoreProject") : t("projects.archiveProject")}
        tone={confirmProject?.kind === "delete" ? "danger" : "neutral"}
        onCancel={() => setConfirmProject(null)}
        onConfirm={() => void (confirmProject?.kind === "delete" ? deleteProject() : toggleArchive())}
      />
      {deleteOriginal && (
        <ModalShell label={t("projects.deleteOriginalTitle", { name: deleteOriginal.name })} title={t("projects.deleteOriginalTitle", { name: deleteOriginal.name })} description={t("projects.deleteOriginalDescription")} onClose={() => setDeleteOriginal(null)}>
          <div className="mt-4 flex flex-col gap-2.5">
            <button type="button" className="ui-button justify-start" onClick={async () => {
              try {
                await api(`/api/bots/${deleteOriginal.id}?instances=only`, { method: "DELETE" });
                dispatch({ type: "removeBotsLocal", botIds: [deleteOriginal.id] });
                setDeleteOriginal(null);
                await refreshProjects();
              } catch (error) { window.alert?.(error instanceof Error ? error.message : String(error)); }
            }}>
              <BotIcon size={14} />{t("projects.deleteOnlyOriginal")}
            </button>
            <button type="button" className="ui-button justify-start" onClick={async () => {
              try {
                const instances = state.bots.filter((bot) => bot.sourceBotId === deleteOriginal.id && bot.projectId).map((bot) => bot.id);
                await api(`/api/bots/${deleteOriginal.id}?instances=all`, { method: "DELETE" });
                dispatch({ type: "removeBotsLocal", botIds: [deleteOriginal.id, ...instances] });
                setDeleteOriginal(null);
                await refreshProjects();
              } catch (error) { window.alert?.(error instanceof Error ? error.message : String(error)); }
            }}>
              <Trash2 size={14} />{t("projects.deleteAllInstances")}
            </button>
            <div className="flex justify-end"><button type="button" className="ui-button ui-button-sm" onClick={() => setDeleteOriginal(null)}>{t("common.cancel")}</button></div>
          </div>
        </ModalShell>
      )}
      {agentsDraft && (
        <ModalShell label={t("projects.editAgents")} title={`AGENTS.md · ${agentsDraft.project.name}`} description={t("projects.editAgentsDescription")} onClose={() => setAgentsDraft(null)}>
          <textarea value={agentsDraft.text} onChange={(event) => setAgentsDraft({ ...agentsDraft, text: event.target.value })} rows={14}
            className="mt-4 w-full rounded-lg border border-hairline/50 bg-inset p-3 font-mono text-[12px] leading-relaxed text-ink focus:outline-none" />
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" className="ui-button ui-button-sm" onClick={() => setAgentsDraft(null)}>{t("common.cancel")}</button>
            <button type="button" className="ui-button ui-button-sm ui-button-primary" onClick={async () => {
              try { await api(`/api/projects/${agentsDraft.project.id}/agents`, { method: "PUT", body: JSON.stringify({ text: agentsDraft.text }) }); setAgentsDraft(null); await refreshProjects(); }
              catch (error) { window.alert?.(error instanceof Error ? error.message : String(error)); }
            }}>{t("projects.saveAgents")}</button>
          </div>
        </ModalShell>
      )}
      {newRoomProjectId && (() => {
        const project = projects.find((candidate) => candidate.id === newRoomProjectId);
        const members = project ? activeMembers(state.bots, project.id) : [];
        return project ? (
          <NewRoomDialog
            project={project}
            members={members}
            onCreated={(roomId) => { setNewRoomProjectId(null); void refreshProjects(); openRoom(project.id, roomId); }}
            onClose={() => setNewRoomProjectId(null)}
          />
        ) : null;
      })()}
      {removeMember && (
        <ModalShell label={t("projects.removeBotTitle", { name: removeMember.member.name })} title={t("projects.removeBotTitle", { name: removeMember.member.name })} description={t("projects.removeBotDescription")} onClose={() => setRemoveMember(null)}>
          {removeMember.project.chiefInstanceId === removeMember.member.id && projectMembers.length > 1 ? (
            <div className="mt-4 flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-[11.5px] text-ink-secondary">{t("projects.chooseSuccessor")}
                <select value={removeMember.successorId} onChange={(event) => setRemoveMember({ ...removeMember, successorId: event.target.value })} className="rounded-lg border border-hairline/50 bg-inset px-2.5 py-1.5 text-[13px] text-ink">
                  {projectMembers.filter((member) => member.id !== removeMember.member.id).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                </select>
              </label>
              <div className="flex justify-end gap-2">
                <button type="button" className="ui-button ui-button-sm" onClick={() => setRemoveMember(null)}>{t("common.cancel")}</button>
                <button type="button" className="ui-button ui-button-sm ui-button-primary" disabled={!removeMember.successorId} onClick={() => void removeBotFromProject(removeMember.successorId)}>{t("projects.removeBot")}</button>
              </div>
            </div>
          ) : (
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="ui-button ui-button-sm" onClick={() => setRemoveMember(null)}>{t("common.cancel")}</button>
              <button type="button" className="ui-button ui-button-sm ui-button-primary" onClick={() => void removeBotFromProject()}>{t("projects.removeBot")}</button>
            </div>
          )}
        </ModalShell>
      )}
    </>
  );
}
