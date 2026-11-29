import type { NotificationLogEntry, NotifyKind } from "./notification";
import type { StepQuiet } from "./turn-progress";
import type { BotActivity, ModelSelection } from "./wire";

/**
 * The Bot HUD contract: the projection the main renderer publishes, the
 * intents the HUD sends back, and the defaults the beta ships without a
 * settings screen.
 */
export const HUD_VERSION = 1;
/** The beta's default rail size; the person can change it from 3 to 12 in Settings → HUD. */
export const HUD_BOT_LIMIT = 6;
export const HUD_MIN_BOT_LIMIT = 3;
export const HUD_MAX_BOT_LIMIT = 12;
export const HUD_SNAPSHOT_MAX_BYTES = 512 * 1024;
export const HUD_NOTIFICATION_LIMIT = 120;
export const HUD_CONVERSATION_MESSAGES = 20;
/** Tool input and output are shown in the HUD's card; past this the projection keeps a prefix. */
export const HUD_TOOL_TEXT_MAX = 4_000;
export const HUD_DEFAULT_ACCELERATOR = "CommandOrControl+Alt+M";
export const HUD_CAPTURE_ACCELERATOR = "CommandOrControl+Alt+H";
export const HUD_MIN_CAPTURE_PX = 24;

export type HudMonitor = "primary" | "follow" | `display:${number}`;
export type HudAutoHide = "off" | "5m" | "15m" | "30m";

/** Everything the HUD's Settings → HUD page owns, persisted in userData/bot-hud.json. */
export interface HudPrefs {
  monitor: HudMonitor;
  startWithApp: boolean;
  autoHide: HudAutoHide;
  shortcut: string;
  botLimit: number;
  /** null means every bot, including ones added later. */
  botIds: string[] | null;
  muted: boolean;
}

export const HUD_PREFS: HudPrefs = {
  monitor: "primary",
  startWithApp: false,
  autoHide: "off",
  shortcut: HUD_DEFAULT_ACCELERATOR,
  botLimit: HUD_BOT_LIMIT,
  botIds: null,
  muted: false,
};

export interface HudDisplay {
  id: number;
  /** Empty when the OS has no display name; the renderer supplies a localized fallback. */
  label: string;
  index: number;
  primary: boolean;
  width: number;
  height: number;
  scaleFactor: number;
}

export interface HudPrefsResult {
  prefs: HudPrefs;
  shortcut: { ok: boolean; accelerator: string | null; fallbackUsed: boolean; reason: string | null } | null;
  error?: "shortcut-conflict" | "invalid";
}

export type HudSession = "x11" | "wayland" | "headless" | "unknown" | "other";

export interface HudPlatform {
  session: HudSession;
  /** False on Wayland unless the compositor itself pins the window (KWin scripting). */
  edgePinned: boolean;
}

export interface HudCaptureAvailability {
  available: boolean;
  reason?: "headless" | "unsupported" | "permission";
}

export function hudBotLimit(value: unknown, fallback = HUD_BOT_LIMIT): number {
  return typeof value === "number" && Number.isInteger(value) && value >= HUD_MIN_BOT_LIMIT && value <= HUD_MAX_BOT_LIMIT
    ? value
    : fallback;
}

/** The bots the rail may show: null is every bot; an array is the person's selection. */
export function hudSelectedBots<T extends { id: string }>(bots: readonly T[], prefs: Pick<HudPrefs, "botIds">): T[] {
  if (prefs.botIds === null) return [...bots];
  const selected = new Set(prefs.botIds);
  return bots.filter((bot) => selected.has(bot.id));
}


/** An engine the model picker may offer, without credentials or local folders. */
export interface HudInstance {
  instanceId: string;
  driverKind: string;
  displayName: string;
  icon?: import("./provider-icon").ProviderIcon;
  readOnly?: boolean;
  trialCredit?: "active" | "used_up" | "ended";
  managed?: { organizationId: string; organizationName: string };
  policy?: { organizationName: string; reason: string };
  snapshot: {
    state: "available" | "unavailable";
    reason?: string;
    authenticated?: boolean;
    chatgptPlan?: boolean;
    freeFallback?: boolean;
    authenticationUnavailableReason?: string;
    account?: { email?: string; organization?: string; method?: "login" | "api-key" };
    version?: string | null;
    update?: { title: string; message: string; command: string };
    billing?: "metered" | "subscription";
    warning?: { title: string; message: string };
  };
  models: {
    default: string;
    options: Array<{ id: string; label: string; custom?: boolean; loaded?: boolean; provider?: string }>;
  };
  capabilities?: {
    images?: boolean;
    effortLevels?: readonly import("./wire").EffortLevel[];
    modelVariants?: boolean;
    queueing?: boolean;
  };
  access?: "subscription" | "custom" | "api";
}

export interface HudRunningThread {
  threadId: string;
  title: string;
  activity?: BotActivity;
  startedAt?: number;
  /** The app's live activity label, already localized; absent when it has none. */
  label?: string;
}

export interface HudBot {
  id: string;
  threadId: string;
  name: string;
  title: string;
  color: import("./wire").MausColor;
  mascotBody?: string | null;
  avatarUrl?: string | null;
  modelSelection: ModelSelection;
  activity?: BotActivity;
  busy?: boolean;
  waitingForTeammates?: boolean;
  unread: boolean;
  unreadNotifications: number;
  delivered: boolean;
  pinned?: boolean;
  running: HudRunningThread[];
}

export interface HudThreadRef {
  threadId: string;
  botId: string;
  title: string;
  modelSelection?: ModelSelection;
  busy?: boolean;
  /** Same fields the app orders its thread list by. */
  pinned?: boolean;
  createdAt?: number;
  updatedAt?: number;
  lastThreadOrderAt?: number;
}

export interface HudSnapshot {
  v: 1;
  seq: number;
  at: number;
  locale: string;
  skin: string;
  /** The app's simple/advanced choice, so the HUD's cards use the same words. */
  advanced?: boolean;
  visible: boolean;
  /** Whether the person may change shared settings; the picker hides "apply to bot" otherwise. */
  authority: boolean | null;
  prefs: HudPrefs;
  bots: HudBot[];
  /** Newest first, the same order the app's feed keeps. */
  notifications: NotificationLogEntry[];
  threads: Record<string, HudThreadRef>;
  instances: HudInstance[];
  platform: HudPlatform;
  capture: HudCaptureAvailability;
}

export interface HudMessageAuthor {
  botId: string;
  name: string;
  color?: string;
}

export interface HudMessageAttachment {
  kind: "image" | "file";
  path: string;
  name: string;
  mime?: string;
}

export interface HudTool {
  name: string;
  ok?: boolean;
  /** The engine's own words for the call, when it gave any. */
  spoken?: string;
  summary?: string;
  input?: string;
  output?: string;
  /** The call is the one that would sign an engine in. */
  setup?: boolean;
}

export interface HudMessage {
  id: string;
  role: "bot" | "user";
  kind: string;
  text?: string;
  at: number;
  tool?: HudTool;
  from?: HudMessageAuthor;
  attachments?: HudMessageAttachment[];
  png?: string;
  mime?: string;
}

export interface HudNowStep {
  id: string;
  label: string;
  state: "done" | "failed" | "now";
  hover?: string;
}

/**
 * The working line the app's chat draws under the transcript, already
 * localized: the same avatar, phrases, timer and Now card, projected for the
 * HUD. Absent when the turn has nothing to say.
 */
export interface HudPresence {
  visible: boolean;
  /** The mascot is working a call, not only thinking. */
  working?: boolean;
  phrases?: string[];
  phase?: string;
  since?: number;
  size?: string;
  hover?: string;
  quiet?: StepQuiet;
  steps?: HudNowStep[];
  tail?: string[];
}

export interface HudThreadTail {
  threadId: string;
  botId: string;
  title: string;
  messages: HudMessage[];
  hasMore: boolean;
  at: number;
  presence?: HudPresence;
}

export interface HudReplyAttachment {
  name: string;
  mime: string;
  size: number;
  /** A `data:` URL; the main renderer uploads it through the existing attachment pipeline. */
  dataUrl?: string;
  /** An already-uploaded app attachment path, reused when the draft came from the app. */
  path?: string;
}

export type HudIntent =
  | { type: "open-thread"; botId: string; threadId: string; workflowRunId?: string }
  | { type: "open-app"; botId?: string; threadId?: string; workflowRunId?: string }
  | { type: "new-thread"; botId: string }
  | { type: "read"; ids: string[] }
  | { type: "read-thread"; threadId: string }
  | { type: "watch-thread"; botId: string; threadId: string; limit?: number }
  | { type: "unwatch-thread"; threadId: string }
  | { type: "reply"; botId: string; threadId: string; text: string; attachments: HudReplyAttachment[]; sendId: string }
  | { type: "interrupt"; botId: string; threadId: string }
  | { type: "set-model"; botId: string; threadId?: string; selection: ModelSelection; updateBotDefault: boolean }
  | { type: "toggle"; visible?: boolean }
  | { type: "capture"; mode: "area" | "screen" }
  | { type: "cancel-capture" }
  | { type: "refresh" };

export interface HudCaptureResult {
  dataUrl: string;
  width: number;
  height: number;
  displayName: string;
  mode: "area" | "screen";
  /** Wayland portals may only offer a whole screen; the HUD then crops locally. */
  fellBackToFullScreen?: boolean;
}

const DELIVERED_KINDS: ReadonlySet<NotifyKind> = new Set(["done", "delegation-settled", "wait", "mention", "routine-deferred", "brief"]);

export function hudBotUnread(entries: readonly NotificationLogEntry[], botId: string): number {
  let count = 0;
  for (const entry of entries) if (entry.botId === botId && !entry.read) count += 1;
  return count;
}

/** The rail's dependency order: incident, approval, question, delivery, working, idle; unread first within a rank. */
export function hudBotRank(bot: HudBot, entries: readonly NotificationLogEntry[]): number {
  const unread = entries.filter((entry) => entry.botId === bot.id && !entry.read);
  if (unread.some((entry) => entry.kind === "incident")) return 0;
  if (unread.some((entry) => entry.kind === "approval")) return 1;
  if (unread.some((entry) => entry.kind === "question" || entry.kind === "sign-in")) return 2;
  if (unread.length > 0 || bot.delivered) return 3;
  if (bot.busy || bot.activity === "working") return 4;
  return 5;
}

export function hudBotStatus(bot: HudBot, entries: readonly NotificationLogEntry[]): "needs" | "working" | "delivered" | "idle" {
  const rank = hudBotRank(bot, entries);
  if (rank <= 2) return "needs";
  if (rank === 4) return "working";
  if (rank === 3) return "delivered";
  return "idle";
}

export function sortHudBots(bots: readonly HudBot[], entries: readonly NotificationLogEntry[]): HudBot[] {
  return [...bots].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    const rank = hudBotRank(a, entries) - hudBotRank(b, entries);
    if (rank !== 0) return rank;
    const unread = (b.unreadNotifications > 0 ? 1 : 0) - (a.unreadNotifications > 0 ? 1 : 0);
    if (unread !== 0) return unread;
    return a.name.localeCompare(b.name);
  });
}

/** Six on the rail; the rest collapse into "+N" and open the full list. */
export function hudRailBots(sorted: readonly HudBot[], limit = HUD_BOT_LIMIT): { shown: HudBot[]; hidden: HudBot[] } {
  const capped = Math.max(0, Math.floor(limit));
  return { shown: sorted.slice(0, capped), hidden: sorted.slice(capped) };
}

/** The lists always read oldest first; urgency never reorders them. */
export function hudNotificationOrder(entries: readonly NotificationLogEntry[]): NotificationLogEntry[] {
  return [...entries].sort((a, b) => a.at - b.at);
}

/** The conversations a notification may open, one per thread, newest activity first. */
export function hudNotificationThreads(
  entries: readonly NotificationLogEntry[],
  threads: Readonly<Record<string, HudThreadRef>>,
  botId: string,
): HudThreadRef[] {
  const seen = new Map<string, HudThreadRef>();
  for (const entry of entries) {
    if (entry.botId !== botId || seen.has(entry.threadId)) continue;
    const known = threads[entry.threadId];
    seen.set(entry.threadId, known ?? { threadId: entry.threadId, botId: entry.botId, title: entry.title });
  }
  return [...seen.values()];
}

export function hudDelivered(bot: HudBot, entries: readonly NotificationLogEntry[]): boolean {
  return entries.some((entry) => entry.botId === bot.id && !entry.read && DELIVERED_KINDS.has(entry.kind));
}

export function isHudIntent(value: unknown): value is HudIntent {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  switch (candidate.type) {
    case "new-thread":
      return typeof candidate.botId === "string";
    case "open-thread":
      return typeof candidate.botId === "string" && typeof candidate.threadId === "string" &&
        (candidate.workflowRunId === undefined || typeof candidate.workflowRunId === "string");
    case "open-app":
      return (candidate.botId === undefined || typeof candidate.botId === "string") &&
        (candidate.threadId === undefined || typeof candidate.threadId === "string") &&
        (candidate.workflowRunId === undefined || typeof candidate.workflowRunId === "string");
    case "read":
      return Array.isArray(candidate.ids) && candidate.ids.every((id) => typeof id === "string");
    case "read-thread":
      return typeof candidate.threadId === "string";
    case "watch-thread":
      return typeof candidate.botId === "string" && typeof candidate.threadId === "string" &&
        (candidate.limit === undefined || typeof candidate.limit === "number");
    case "unwatch-thread":
      return typeof candidate.threadId === "string";
    case "reply":
      return typeof candidate.botId === "string" && typeof candidate.threadId === "string" &&
        typeof candidate.text === "string" && typeof candidate.sendId === "string" && Array.isArray(candidate.attachments);
    case "interrupt":
      return typeof candidate.botId === "string" && typeof candidate.threadId === "string";
    case "set-model":
      return typeof candidate.botId === "string" && typeof candidate.selection === "object" &&
        candidate.selection !== null && typeof candidate.updateBotDefault === "boolean";
    case "toggle":
      return candidate.visible === undefined || typeof candidate.visible === "boolean";
    case "capture":
      return candidate.mode === "area" || candidate.mode === "screen";
    case "cancel-capture":
    case "refresh":
      return true;
    default:
      return false;
  }
}

/** Drops whatever the HUD does not need before the snapshot crosses IPC. */
export function hudSnapshotWithinBudget(snapshot: HudSnapshot): HudSnapshot {
  let next = snapshot;
  const tooBig = () => new TextEncoder().encode(JSON.stringify(next)).byteLength > HUD_SNAPSHOT_MAX_BYTES;
  if (!tooBig()) return next;
  next = { ...next, notifications: next.notifications.slice(0, 60) };
  if (!tooBig()) return next;
  next = {
    ...next,
    instances: next.instances.map((instance) => ({
      ...instance,
      models: { ...instance.models, options: instance.models.options.slice(0, 24) },
    })),
    notifications: next.notifications.map((entry) => ({
      ...entry,
      body: entry.body.slice(0, 200),
      title: entry.title.slice(0, 200),
    })),
  };
  if (!tooBig()) return next;
  return { ...next, notifications: [] };
}
