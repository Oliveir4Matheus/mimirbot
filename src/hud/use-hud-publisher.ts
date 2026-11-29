import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { Action, AppState, Message } from "@/state/store";
import { api } from "@/state/api";
import { openNotificationTarget } from "@/state/thread-navigation";
import { postNotificationRead } from "@/components/NotificationsPanel";
import { useShowThreads } from "@/lib/thread-preferences";
import { useOwnerOrAdmin } from "@/lib/use-owner-or-admin";
import { activeLocale, t } from "@/lib/i18n";
import { readSkin } from "@/lib/skins";
import { imageAttachmentFromFile, composeMessage, type Attachment } from "@/lib/composer-attachments";
import type { HudCaptureAvailability, HudMessage, HudPlatform, HudPrefs, HudReplyAttachment, HudSnapshot, HudThreadTail } from "../../shared/bot-hud";
import { HUD_CONVERSATION_MESSAGES, HUD_PREFS, HUD_TOOL_TEXT_MAX, hudSnapshotWithinBudget, isHudIntent } from "../../shared/bot-hud";
import { readAdvancedMode } from "@/lib/interface-mode";
import { useTurnLive } from "@/state/turn-status";
import { buildHudSnapshot } from "./snapshot";
import { hudThreadPresence } from "./presence";

const VISIBLE_PUBLISH_MS = 80;

/** The bridge answers every `prefs()` with a fresh object; state only moves when the values do. */
function samePrefs(left: HudPrefs, right: HudPrefs): boolean {
  const ids = (value: HudPrefs["botIds"]) => (Array.isArray(value) ? value.join("\u0000") : (value ?? ""));
  return left.monitor === right.monitor
    && left.startWithApp === right.startWithApp
    && left.autoHide === right.autoHide
    && left.shortcut === right.shortcut
    && left.botLimit === right.botLimit
    && left.muted === right.muted
    && ids(left.botIds) === ids(right.botIds);
}

function toolText(value: string | undefined): string | undefined {
  if (!value) return undefined;
  return value.length > HUD_TOOL_TEXT_MAX ? `${value.slice(0, HUD_TOOL_TEXT_MAX)}\u2026` : value;
}

/** Kinds ChatView draws as their own chip; the compact transcript only has text and tool rows. */
const CHIP_KINDS = new Set(["digest", "compaction", "screen", "call"]);

function toHudMessage(message: Message): HudMessage {
  const attachments = (message.attachments ?? [])
    .filter((attachment) => attachment.kind === "image" || attachment.kind === "file")
    .slice(0, 8)
    .map((attachment) => ({
      kind: attachment.kind,
      path: attachment.path,
      name: attachment.name ?? attachment.path.split("/").pop() ?? "attachment",
      ...(attachment.mime ? { mime: attachment.mime } : {}),
    }));
  return {
    id: message.id,
    role: message.role,
    kind: message.kind,
    ...(message.text ? { text: message.text.slice(0, 40_000) } : {}),
    at: message.at,
    ...(message.tool ? {
      tool: {
        name: message.tool.name,
        ...(message.tool.ok !== undefined ? { ok: message.tool.ok } : {}),
        ...(message.tool.spoken ? { spoken: toolText(message.tool.spoken) } : {}),
        ...(message.tool.summary ? { summary: message.tool.summary.slice(0, 400) } : {}),
        ...(message.tool.input ? { input: toolText(message.tool.input) } : {}),
        ...(message.tool.output ? { output: toolText(message.tool.output) } : {}),
        ...(message.tool.setup ? { setup: true } : {}),
      },
    } : {}),
    ...(message.from ? { from: { botId: message.from.botId, name: message.from.name, color: message.from.color } } : {}),
    ...(attachments.length ? { attachments } : {}),
    ...(message.png ? { png: message.png } : {}),
    ...(message.mime ? { mime: message.mime } : {}),
  };
}

function dataUrlFile(dataUrl: string, name: string, mime: string): File {
  const comma = dataUrl.indexOf(",");
  const base64 = dataUrl.slice(comma + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new File([bytes], name, { type: mime });
}

async function uploadReplyAttachments(attachments: HudReplyAttachment[], sendId: string): Promise<Attachment[] | null> {
  const uploaded: Attachment[] = [];
  for (const [index, attachment] of attachments.entries()) {
    if (!attachment.mime.startsWith("image/")) continue;
    if (attachment.path) {
      uploaded.push({ kind: "image", id: `${sendId}-${index}`, path: attachment.path, name: attachment.name, size: attachment.size, mime: attachment.mime });
      continue;
    }
    if (!attachment.dataUrl) return null;
    try {
      const file = dataUrlFile(attachment.dataUrl, attachment.name, attachment.mime);
      const result = await imageAttachmentFromFile(file, { id: `${sendId}-${index}`, previewUrl: attachment.dataUrl });
      if (result) uploaded.push(result);
    } catch {
      return null;
    }
  }
  return uploaded;
}

/**
 * Publishes the app's projection to the HUD and applies the HUD's intents
 * through the existing store actions. It never opens a second feed or socket.
 */
export function useHudPublisher({ state, dispatch }: { state: AppState; dispatch: (action: Action) => void }) {
  const bridge = typeof window === "undefined" ? undefined : window.ogb?.hud;
  const showThreads = useShowThreads();
  const authority = useOwnerOrAdmin();
  const [visible, setVisible] = useState(() => bridge?.visible() === true);
  const [prefs, setPrefs] = useState<HudPrefs>(HUD_PREFS);
  const [platform, setPlatform] = useState<HudPlatform>({ session: "x11", edgePinned: true });
  const [capture, setCapture] = useState<HudCaptureAvailability>({ available: true });
  const [watched, setWatched] = useState<{ botId: string; threadId: string } | null>(null);
  const stateRef = useRef(state);
  const visibleRef = useRef(visible);
  const authorityRef = useRef(authority);
  const showThreadsRef = useRef(showThreads);
  const prefsRef = useRef(prefs);
  const platformRef = useRef(platform);
  const captureRef = useRef(capture);
  const watchedRef = useRef<{ botId: string; threadId: string } | null>(null);
  const rawTailRef = useRef<{ botId: string; threadId: string; title: string; messages: Message[]; hasMore: boolean } | null>(null);
  const presenceSigRef = useRef("");
  const presenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const threadSeqRef = useRef(0);
  const seqRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useTurnLive(watched?.threadId ?? null);
  const liveRef = useRef(live);

  stateRef.current = state;
  visibleRef.current = visible;
  authorityRef.current = authority;
  showThreadsRef.current = showThreads;
  prefsRef.current = prefs;
  platformRef.current = platform;
  captureRef.current = capture;
  liveRef.current = live;

  // Stable on purpose: the mount effect calls it and depends on it, so a new identity per prefs
  // update would ask the bridge for its prefs again, forever.
  const publish = useCallback(() => {
    if (!bridge) return;
    seqRef.current += 1;
    const snapshot: HudSnapshot = buildHudSnapshot({
      state: stateRef.current,
      seq: seqRef.current,
      visible: visibleRef.current,
      authority: authorityRef.current,
      locale: activeLocale(),
      skin: readSkin(),
      advanced: readAdvancedMode(),
      prefs: prefsRef.current,
      platform: platformRef.current,
      capture: captureRef.current,
    });
    try {
      bridge.publish(hudSnapshotWithinBudget(snapshot));
    } catch {
      // The HUD is a projection: an IPC failure never breaks the app.
    }
  }, [bridge]);

  useEffect(() => {
    if (!bridge || !visible) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(publish, VISIBLE_PUBLISH_MS);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
    };
  }, [bridge, publish, state, visible, authority, showThreads, prefs, platform, capture]);

  useEffect(() => {
    if (!bridge || !visible) return;
    // The HUD shows its reconnecting badge after 15s without a snapshot, and an idle app sends
    // none; this keepalive is one publish every 12s, not a loop.
    const id = setInterval(publish, 12_000);
    return () => clearInterval(id);
  }, [bridge, publish, visible]);

  useEffect(() => {
    if (!bridge) return;
    void window.ogb?.getCapabilities?.().then((capabilities) => {
      const botHud = capabilities.botHud;
      const session = botHud?.session ?? capabilities.host.session;
      const captureAvailable = botHud
        ? botHud.capture !== "none"
        : capabilities.host.platform === "win32" || (capabilities.host.platform === "linux" && session !== "headless");
      setPlatform({ session, edgePinned: botHud?.edgePinned ?? (session === "x11" || capabilities.host.platform === "win32") });
      setCapture({
        available: captureAvailable,
        ...(captureAvailable ? {} : { reason: session === "headless" ? "headless" : "unsupported" }),
      });
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!bridge) return;
    void bridge.prefs().then((result) => {
      if (result?.prefs) setPrefs((current) => (samePrefs(current, result.prefs) ? current : result.prefs));
    }).catch(() => {});
    const offPrefs = bridge.onPrefs?.((next) => setPrefs((current) => (samePrefs(current, next) ? current : next))) ?? (() => {});
    publish();
    const offVisibility = bridge.onVisibility((next) => {
      setVisible(next);
      if (next) publish();
    });
    const offRequest = bridge.onRequestState?.(() => publish());
    const skin = new MutationObserver(() => publish());
    skin.observe(document.documentElement, { attributes: true, attributeFilter: ["data-skin"] });
    return () => {
      offVisibility();
      offRequest?.();
      offPrefs();
      skin.disconnect();
    };
  }, [bridge, publish]);

  useEffect(() => {
    if (!bridge || !visible || !state.error) return;
    bridge.notice?.({ kind: "error", message: state.error });
  }, [bridge, state.error, visible]);

  const tailFor = useCallback((raw: NonNullable<typeof rawTailRef.current>): HudThreadTail => {
    const bot = stateRef.current.bots.find((candidate) => candidate.id === raw.botId);
    const presence = bot
      ? hudThreadPresence(bot, raw.threadId, raw.messages, liveRef.current, readAdvancedMode())
      : { visible: false };
    presenceSigRef.current = JSON.stringify(presence);
    return {
      threadId: raw.threadId,
      botId: raw.botId,
      title: raw.title,
      messages: raw.messages.filter((message) => !CHIP_KINDS.has(message.kind)).slice(-HUD_CONVERSATION_MESSAGES).map(toHudMessage),
      hasMore: raw.hasMore,
      at: Date.now(),
      presence,
    };
  }, []);

  const loadTail = useCallback(async (botId: string, threadId: string) => {
    if (!bridge) return;
    const sequence = ++threadSeqRef.current;
    try {
      const page = await api<{ messages?: Message[]; hasMore?: boolean }>(`/api/threads/${threadId}/messages?limit=${HUD_CONVERSATION_MESSAGES}`);
      if (sequence !== threadSeqRef.current || watchedRef.current?.threadId !== threadId) return;
      const bot = stateRef.current.bots.find((candidate) => candidate.id === botId);
      const title = bot?.tasks?.find((task) => task.threadId === threadId)?.title ?? bot?.title ?? "";
      rawTailRef.current = { botId, threadId, title, messages: page.messages ?? [], hasMore: page.hasMore === true };
      bridge.sendThread(tailFor(rawTailRef.current));
    } catch {
      bridge.notice?.({ kind: "error", message: t("hud.error.conversationLoad") });
    }
  }, [bridge, tailFor]);

  useEffect(() => {
    if (!bridge || !visible || !watched) return;
    const raw = rawTailRef.current;
    if (!raw || raw.threadId !== watched.threadId) return;
    const bot = state.bots.find((candidate) => candidate.id === raw.botId);
    if (!bot) return;
    const presence = hudThreadPresence(bot, raw.threadId, raw.messages, live, readAdvancedMode());
    const signature = JSON.stringify(presence);
    if (signature === presenceSigRef.current) return;
    if (presenceTimerRef.current) clearTimeout(presenceTimerRef.current);
    presenceTimerRef.current = setTimeout(() => {
      presenceTimerRef.current = null;
      if (rawTailRef.current !== raw) return;
      presenceSigRef.current = signature;
      bridge.sendThread({ ...tailFor(raw), presence });
    }, 120);
    return () => {
      if (presenceTimerRef.current) {
        clearTimeout(presenceTimerRef.current);
        presenceTimerRef.current = null;
      }
    };
  }, [bridge, visible, watched, live, state, tailFor]);

  const tailSignal = useMemo(() => {
    if (!watched) return "";
    const bot = state.bots.find((candidate) => candidate.id === watched.botId);
    const task = bot?.tasks?.find((candidate) => candidate.threadId === watched.threadId);
    const last = state.notifications.find((entry) => entry.threadId === watched.threadId);
    return [
      last?.id ?? "",
      task?.updatedAt ?? "",
      task?.busy ? "1" : "0",
      bot?.busy ? "1" : "0",
      task?.activity ?? bot?.activity ?? "",
    ].join(":");
  }, [state, watched]);

  useEffect(() => {
    if (!bridge) return;
    return bridge.onIntent((raw) => {
      if (!isHudIntent(raw)) return;
      const intent = raw;
      switch (intent.type) {
        case "open-thread": {
          const unread = stateRef.current.notifications.filter((entry) => entry.threadId === intent.threadId && !entry.read);
          for (const entry of unread) {
            dispatch({ type: "notificationRead", id: entry.id });
            void postNotificationRead(`/api/notifications/${entry.id}/read`, dispatch);
          }
          openNotificationTarget(dispatch, { botId: intent.botId, threadId: intent.threadId, ...(intent.workflowRunId ? { workflowRunId: intent.workflowRunId } : {}) }, stateRef.current, showThreadsRef.current);
          break;
        }
        case "new-thread": {
          dispatch({ type: "newTask", botId: intent.botId });
          break;
        }
        case "open-app": {
          if (intent.threadId) {
            openNotificationTarget(dispatch, { botId: intent.botId ?? "", threadId: intent.threadId, ...(intent.workflowRunId ? { workflowRunId: intent.workflowRunId } : {}) }, stateRef.current, showThreadsRef.current);
          }
          break;
        }
        case "read": {
          for (const id of intent.ids) {
            dispatch({ type: "notificationRead", id });
            void postNotificationRead(`/api/notifications/${id}/read`, dispatch);
          }
          break;
        }
        case "read-thread": {
          const entries = stateRef.current.notifications.filter((entry) => entry.threadId === intent.threadId && !entry.read);
          for (const entry of entries) {
            dispatch({ type: "notificationRead", id: entry.id });
            void postNotificationRead(`/api/notifications/${entry.id}/read`, dispatch);
          }
          break;
        }
        case "watch-thread":
          watchedRef.current = { botId: intent.botId, threadId: intent.threadId };
          setWatched({ botId: intent.botId, threadId: intent.threadId });
          break;
        case "unwatch-thread":
          if (watchedRef.current?.threadId === intent.threadId) watchedRef.current = null;
          setWatched((current) => (current?.threadId === intent.threadId ? null : current));
          threadSeqRef.current += 1;
          break;
        case "interrupt":
          dispatch({ type: "interrupt", botId: intent.botId, threadId: intent.threadId });
          break;
        case "reply": {
          void (async () => {
            const attachments = await uploadReplyAttachments(intent.attachments, intent.sendId);
            if (attachments === null) {
              bridge.notice?.({ kind: "error", message: t("hud.error.attachmentUpload") });
              return;
            }
            const text = composeMessage(intent.text, attachments);
            if (!text.trim()) return;
            dispatch({ type: "send", botId: intent.botId, threadId: intent.threadId, text, sendId: intent.sendId });
            if (watchedRef.current?.threadId === intent.threadId) void loadTail(intent.botId, intent.threadId);
          })();
          break;
        }
        case "set-model": {
          const bot = stateRef.current.bots.find((candidate) => candidate.id === intent.botId);
          const task = intent.threadId ? bot?.tasks?.find((candidate) => candidate.threadId === intent.threadId) : undefined;
          const busy = intent.threadId
            ? task?.busy ?? (bot?.threadId === intent.threadId ? bot?.busy === true : false)
            : bot?.busy === true;
          if (busy) {
            bridge.notice?.({ kind: "error", message: t("hud.error.modelBusy") });
            break;
          }
          dispatch({
            type: "setModel",
            botId: intent.botId,
            ...(intent.threadId ? { threadId: intent.threadId } : {}),
            ...(intent.updateBotDefault ? { updateBotDefault: true } : {}),
            selection: intent.selection,
          });
          break;
        }
        case "toggle":
          void bridge.toggle(intent.visible);
          break;
        case "refresh":
          publish();
          break;
        case "capture":
        case "cancel-capture":
          break;
      }
    });
  }, [bridge, dispatch, loadTail, publish]);

  useEffect(() => {
    if (!bridge || !watched || !visible) return;
    const timer = setTimeout(() => {
      void loadTail(watched.botId, watched.threadId);
    }, 250);
    return () => clearTimeout(timer);
  }, [bridge, watched, visible, tailSignal, loadTail]);

  const toggle = useCallback(async (next?: boolean) => {
    if (!bridge) return false;
    const result = await bridge.toggle(next);
    setVisible(result);
    if (result) publish();
    return result;
  }, [bridge, publish]);

  return { visible, toggle, publish };
}
