import type { InstanceInfo } from "@/state/store";
import type { AppState, Bot, Group } from "@/state/store";
import { turnLive } from "@/state/turn-status";
import { turnNowPhrases } from "@/lib/live-activity";
import {
  HUD_NOTIFICATION_LIMIT,
  HUD_PREFS,
  HUD_VERSION,
  hudDelivered,
  hudBotUnread,
  hudSelectedBots,
  type HudBot,
  type HudCaptureAvailability,
  type HudInstance,
  type HudPlatform,
  type HudPrefs,
  type HudRunningThread,
  type HudSnapshot,
  type HudThreadRef,
} from "../../shared/bot-hud";

const MODEL_OPTION_LIMIT = 24;

function instanceForSnapshot(instance: InstanceInfo): HudInstance {
  return {
    instanceId: instance.instanceId,
    driverKind: instance.driverKind,
    displayName: instance.displayName,
    ...(instance.icon ? { icon: instance.icon } : {}),
    ...(instance.readOnly ? { readOnly: true } : {}),
    ...(instance.trialCredit ? { trialCredit: instance.trialCredit } : {}),
    ...(instance.managed ? { managed: instance.managed } : {}),
    ...(instance.policy ? { policy: instance.policy } : {}),
    snapshot: {
      state: instance.snapshot.state,
      ...(instance.snapshot.reason ? { reason: instance.snapshot.reason } : {}),
      ...(instance.snapshot.authenticated !== undefined ? { authenticated: instance.snapshot.authenticated } : {}),
      ...(instance.snapshot.chatgptPlan ? { chatgptPlan: true } : {}),
      ...(instance.snapshot.freeFallback ? { freeFallback: true } : {}),
      ...(instance.snapshot.authenticationUnavailableReason ? { authenticationUnavailableReason: instance.snapshot.authenticationUnavailableReason } : {}),
      ...(instance.snapshot.account ? { account: instance.snapshot.account } : {}),
      ...(instance.snapshot.version !== undefined ? { version: instance.snapshot.version } : {}),
      ...(instance.snapshot.update ? { update: instance.snapshot.update } : {}),
      ...(instance.snapshot.billing ? { billing: instance.snapshot.billing } : {}),
      ...(instance.snapshot.warning ? { warning: instance.snapshot.warning } : {}),
    },
    models: {
      default: instance.models.default,
      options: instance.models.options.slice(0, MODEL_OPTION_LIMIT).map((option) => ({
        id: option.id,
        label: option.label,
        ...(option.custom ? { custom: true } : {}),
        ...(option.loaded ? { loaded: true } : {}),
        ...(option.provider ? { provider: option.provider } : {}),
      })),
    },
    ...(instance.capabilities ? {
      capabilities: {
        ...(instance.capabilities.images !== undefined ? { images: instance.capabilities.images } : {}),
        ...(instance.capabilities.effortLevels ? { effortLevels: instance.capabilities.effortLevels } : {}),
        ...(instance.capabilities.modelVariants !== undefined ? { modelVariants: instance.capabilities.modelVariants } : {}),
        ...(instance.capabilities.queueing !== undefined ? { queueing: instance.capabilities.queueing } : {}),
      },
    } : {}),
    ...(instance.access ? { access: instance.access } : {}),
  };
}

function runningThreads(bot: Bot): HudRunningThread[] {
  const running: HudRunningThread[] = [];
  const tasks = bot.tasks ?? [];
  for (const task of tasks) {
    if (!task.busy && task.activity !== "working") continue;
    const phrases = turnNowPhrases(turnLive(task.threadId).status);
    running.push({
      threadId: task.threadId,
      title: task.title,
      ...(task.activity ? { activity: task.activity } : {}),
      ...(task.turnStartedAt ? { startedAt: task.turnStartedAt } : {}),
      ...(phrases ? { label: phrases.phrases[0] } : {}),
    });
  }
  if (running.length === 0 && bot.busy) {
    const phrases = turnNowPhrases(turnLive(bot.threadId).status);
    running.push({
      threadId: bot.threadId,
      title: bot.title || bot.name,
      ...(bot.activity ? { activity: bot.activity } : {}),
      ...(bot.turnStartedAt ? { startedAt: bot.turnStartedAt } : {}),
      ...(phrases ? { label: phrases.phrases[0] } : {}),
    });
  }
  return running;
}

function threadTitles(bots: readonly Bot[], groups: readonly Group[]): Record<string, HudThreadRef> {
  const threads: Record<string, HudThreadRef> = {};
  for (const bot of bots) {
    threads[bot.threadId] = threads[bot.threadId] ?? { threadId: bot.threadId, botId: bot.id, title: bot.title || bot.name, modelSelection: bot.modelSelection };
    for (const task of bot.tasks ?? []) {
      if (task.routineRunId) continue;
      if (task.archivedAt !== undefined && task.threadId !== bot.threadId) continue;
      threads[task.threadId] = {
        threadId: task.threadId,
        botId: bot.id,
        title: task.title,
        ...(task.modelSelection ? { modelSelection: task.modelSelection } : {}),
        ...(task.busy ? { busy: true } : {}),
        ...(task.pinned ? { pinned: true } : {}),
        ...(task.createdAt ? { createdAt: task.createdAt } : {}),
        ...(task.updatedAt ? { updatedAt: task.updatedAt } : {}),
        ...(task.lastThreadOrderAt ? { lastThreadOrderAt: task.lastThreadOrderAt } : {}),
      };
    }
  }
  for (const group of groups) {
    threads[group.threadId] = threads[group.threadId] ?? { threadId: group.threadId, botId: group.id, title: group.name };
    for (const task of group.tasks ?? []) {
      threads[task.threadId] = { threadId: task.threadId, botId: group.id, title: `${group.name} · ${task.title}` };
    }
  }
  return threads;
}

/**
 * Projects the app's state into the HUD. Nothing here is persisted: the next
 * publish replaces the whole snapshot.
 */
export function buildHudSnapshot({
  state,
  seq,
  visible,
  authority,
  locale,
  skin,
  advanced,
  prefs = HUD_PREFS,
  platform = { session: "x11", edgePinned: true },
  capture = { available: true },
}: {
  state: AppState;
  seq: number;
  visible: boolean;
  authority: boolean | null;
  locale: string;
  skin: string;
  advanced?: boolean;
  prefs?: HudPrefs;
  platform?: HudPlatform;
  capture?: HudCaptureAvailability;
}): HudSnapshot {
  const bots: HudBot[] = hudSelectedBots(state.bots.filter((bot) => !bot.hidden), prefs)
    .map((bot) => ({
      id: bot.id,
      threadId: bot.threadId,
      name: bot.name,
      title: bot.title,
      color: bot.color,
      ...(bot.mascotBody !== undefined ? { mascotBody: bot.mascotBody } : {}),
      ...(bot.avatarUrl !== undefined ? { avatarUrl: bot.avatarUrl } : {}),
      modelSelection: bot.modelSelection,
      ...(bot.activity ? { activity: bot.activity } : {}),
      ...(bot.busy ? { busy: true } : {}),
      ...(bot.waitingForTeammates ? { waitingForTeammates: true } : {}),
      unread: bot.unread,
      unreadNotifications: hudBotUnread(state.notifications, bot.id),
      delivered: false,
      ...(bot.pinned ? { pinned: true } : {}),
      running: runningThreads(bot),
    }));
  for (const bot of bots) bot.delivered = hudDelivered(bot, state.notifications);

  return {
    v: HUD_VERSION,
    seq,
    at: Date.now(),
    locale,
    skin,
    ...(advanced !== undefined ? { advanced } : {}),
    visible,
    authority,
    prefs,
    bots,
    notifications: state.notifications.slice(0, HUD_NOTIFICATION_LIMIT),
    threads: threadTitles(state.bots, state.groups),
    instances: state.instances.map(instanceForSnapshot),
    platform,
    capture,
  };
}
