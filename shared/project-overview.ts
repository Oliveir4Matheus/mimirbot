/** Read contract for the Projects Home dashboard. All counts and costs are scoped to one project or to General. */
import type { RoutineGoalStatus, RoutineRunStatus } from "./routines.ts";
import type { BotActivity } from "./wire.ts";

export type OverviewScope =
  | { kind: "general" }
  | { kind: "project"; projectId: string };

export type OverviewPeriod = "last7Days" | "last30Days" | "all";
export const OVERVIEW_PERIODS: readonly OverviewPeriod[] = ["last7Days", "last30Days", "all"];

/** `partial`: some values are known and some are missing; `unavailable`: no reliable value exists. */
export type MetricAvailability = "complete" | "partial" | "unavailable";

export type OverviewSection = "cost" | "storage" | "tasks" | "routines" | "bots";
export const OVERVIEW_SECTIONS: readonly OverviewSection[] = ["cost", "storage", "tasks", "routines", "bots"];

export interface OverviewRange {
  /** Calendar days included in the daily cost series, in the viewer's time zone. */
  fromDate: string;
  toDate: string;
  /** Half-open boundaries actually used for period-filtered data. */
  startInclusive: string;
  endExclusive: string;
}

export interface DailyBotCost {
  botId: string;
  botName: string;
  costUsd: number | null;
  availability: MetricAvailability;
}

export interface DailyCostDay {
  date: string;
  totalUsd: number | null;
  availability: MetricAvailability;
  bots: DailyBotCost[];
}

export interface BotCostSummary {
  botId: string;
  botName: string;
  costUsd: number | null;
  availability: MetricAvailability;
  turns: number;
  pricedTurns: number;
  unpricedTurns: number;
  estimatedUsd: number | null;
  executionDurationMs: number | null;
}

export interface OverviewCostData {
  totalUsd: number | null;
  executionDurationMs: number | null;
  timedTurns: number;
  untimedTurns: number;
  turns: number;
  pricedTurns: number;
  unpricedTurns: number;
  estimatedUsd: number | null;
  availability: MetricAvailability;
  range: OverviewRange;
  daily: DailyCostDay[];
  byBot: BotCostSummary[];
}

export type StorageCategoryKey = "workingDirectory" | "botWorkspaces" | "historyAndAttachments" | "memoryAndLogs";

export interface StorageCategory {
  key: StorageCategoryKey;
  bytes: number | null;
  availability: MetricAvailability;
  notes?: string[];
}

export interface OverviewStorageData {
  totalBytes: number | null;
  categories: StorageCategory[];
  measuredAt: string | null;
  availability: MetricAvailability;
  measuring: boolean;
  notes?: string[];
}

export interface OverviewTaskItem {
  threadId: string;
  title: string;
  botId: string | null;
  botName: string | null;
  roomId?: string;
  roomName?: string;
  status: "inProgress" | "blocked" | "completed" | "open";
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
}

export interface OverviewTasksData {
  inProgressCount: number;
  blockedCount: number;
  completedCount: number;
  openCount: number;
  recent: OverviewTaskItem[];
  availability: MetricAvailability;
}

export interface OverviewRoutineRun {
  id: string;
  routineId: string;
  routineName: string;
  botId: string;
  botName: string | null;
  status: RoutineRunStatus;
  goalStatus?: RoutineGoalStatus;
  scheduledFor: number;
  finishedAt: number | null;
  error?: string;
}

export interface OverviewRoutinesData {
  runCount: number;
  successCount: number;
  failureCount: number;
  otherTerminalCount: number;
  /** Success / terminal runs × 100; null when there are no terminal runs. */
  successRate: number | null;
  recent: OverviewRoutineRun[];
  availability: MetricAvailability;
}

export interface BotOverviewSummary {
  id: string;
  name: string;
  title: string;
  chief: boolean;
  activity: BotActivity;
  status: "working" | "waiting" | "idle" | "paused";
  openTasks: number;
  costUsd: number | null;
  costAvailability: MetricAvailability;
}

export interface OverviewBotsData {
  bots: BotOverviewSummary[];
  availability: MetricAvailability;
}

export interface ProjectOverviewData {
  scope: OverviewScope;
  period: OverviewPeriod;
  timeZoneOffsetMinutes: number;
  generatedAt: string;
  cost: OverviewCostData;
  storage: OverviewStorageData;
  tasks: OverviewTasksData;
  routines: OverviewRoutinesData;
  bots: OverviewBotsData;
}

export type ProjectOverviewSectionResponse = Pick<
  ProjectOverviewData,
  "scope" | "period" | "timeZoneOffsetMinutes" | "generatedAt"
> & Partial<Pick<ProjectOverviewData, OverviewSection>>;

export function isOverviewSection(value: unknown): value is OverviewSection {
  return typeof value === "string" && (OVERVIEW_SECTIONS as readonly string[]).includes(value);
}

export function isOverviewPeriod(value: unknown): value is OverviewPeriod {
  return typeof value === "string" && (OVERVIEW_PERIODS as readonly string[]).includes(value);
}
