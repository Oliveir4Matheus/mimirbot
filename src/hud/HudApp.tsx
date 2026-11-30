import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Monitor, Scan } from "lucide-react";

import { t, setLocale, documentLanguage } from "@/lib/i18n";
import { setAdvancedModeOverride } from "@/lib/interface-mode";
import { cn } from "@/lib/cn";
import type { HudCaptureResult, HudIntent, HudSnapshot, HudThreadTail } from "../../shared/bot-hud";
import { hudRailBots, sortHudBots } from "../../shared/bot-hud";
import { HUD_INITIAL_STATE, hudSurfacesFor, reduceHudUi } from "./hud-state";
import { captureFailureMessage, hudBridge, hudSnapshotOrNull, hudTailOrNull, isCaptureResult, sendHudIntent } from "./hud-bridge";
import { HudRail } from "./HudRail";
import { HudHoverPreview } from "./HudHoverPreview";
import { HudBotDock } from "./HudBotDock";
import { HudNotificationsPanel } from "./HudNotificationsPanel";
import { HudNotificationDetail } from "./HudNotificationDetail";
import { HudBotsList } from "./HudBotsList";
import { HudCaptureOverlay } from "./HudCaptureOverlay";

const HudConversation = lazy(() => import("./HudConversation").then((module) => ({ default: module.HudConversation })));

type Notice = { kind: "error" | "info"; message: string } | null;

export function HudApp() {
  const bridge = useMemo(() => hudBridge(), []);
  const [snapshot, setSnapshot] = useState<HudSnapshot | null>(null);
  const [tail, setTail] = useState<HudThreadTail | null>(null);
  const [ui, dispatchUi] = useReducer(reduceHudUi, HUD_INITIAL_STATE);
  const [pinned, setPinned] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [captureMenu, setCaptureMenu] = useState(false);
  const [captureShot, setCaptureShot] = useState<{ shot: HudCaptureResult; mode: "area" | "screen" } | null>(null);
  const [captureResult, setCaptureResult] = useState<HudCaptureResult | null>(null);
  const [lastBotId, setLastBotId] = useState<string | null>(null);
  const pendingNewChat = useRef<{ botId: string; from: string } | null>(null);
  const [stale, setStale] = useState(false);
  const [visible, setVisible] = useState(true);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The app window is usually minimized while the HUD is up, and Chromium throttles its timers,
  // so a missing snapshot does not mean the bridge is gone: ask the main process directly.
  const lastSeen = useRef(Date.now());
  useEffect(() => {
    if (!bridge) return;
    const check = () => {
      if (Date.now() - lastSeen.current > 15_000) setStale(true);
      void bridge.alive?.().then((ok) => {
        if (!ok) return;
        lastSeen.current = Date.now();
        setStale((was) => (was ? false : was));
      }).catch(() => {});
    };
    check();
    const timer = setInterval(check, 5_000);
    return () => clearInterval(timer);
  }, [bridge]);

  useEffect(() => {
    const pending = pendingNewChat.current;
    if (!pending || !snapshot) return;
    const bot = snapshot.bots.find((candidate) => candidate.id === pending.botId);
    if (!bot?.threadId || bot.threadId === pending.from) return;
    pendingNewChat.current = null;
    dispatchUi({ type: "open-conversation", botId: bot.id, threadId: bot.threadId });
    setLastBotId(bot.id);
  }, [snapshot]);

  useEffect(() => {
    if (!bridge || !snapshot || snapshot.prefs.autoHide === "off" || !visible) return;
    const delay = snapshot.prefs.autoHide === "5m" ? 5 * 60_000 : snapshot.prefs.autoHide === "15m" ? 15 * 60_000 : 30 * 60_000;
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => sendHudIntent({ type: "toggle", visible: false }), delay);
    };
    arm();
    window.addEventListener("pointerdown", arm);
    window.addEventListener("keydown", arm);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", arm);
      window.removeEventListener("keydown", arm);
    };
  }, [bridge, snapshot?.prefs.autoHide, visible]);

  const showNotice = useCallback((next: Notice, timeout = 5_000) => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    setNotice(next);
    if (next) noticeTimer.current = setTimeout(() => setNotice(null), timeout);
  }, []);

  const warnedWayland = useRef(false);
  useEffect(() => {
    if (!snapshot || snapshot.platform.session !== "wayland" || snapshot.platform.edgePinned || warnedWayland.current) return;
    warnedWayland.current = true;
    showNotice({ kind: "info", message: t("hud.wayland.edge") }, 8_000);
  }, [showNotice, snapshot?.platform.edgePinned, snapshot?.platform.session]);

  const startCapture = useCallback(async (mode: "area" | "screen") => {
    setCaptureMenu(false);
    if (!bridge) return;
    if (snapshot && !snapshot.capture.available) {
      showNotice({
        kind: "error",
        message: t(snapshot.capture.reason === "headless" ? "hud.capture.reason.headless" : "hud.capture.reason.unsupported"),
      }, 8_000);
      return;
    }
    const response = await bridge.capture(mode);
    if (!response.ok) {
      showNotice({ kind: "error", message: t(captureFailureMessage(response.error)) }, 8_000);
      return;
    }
    if (!isCaptureResult(response.result)) {
      showNotice({ kind: "error", message: t("hud.capture.failed") }, 8_000);
      return;
    }
    setCaptureShot({ shot: response.result, mode });
    bridge.setOverlay(true);
  }, [bridge, showNotice, snapshot?.capture.available, snapshot?.capture.reason]);

  const startCaptureRef = useRef(startCapture);
  startCaptureRef.current = startCapture;
  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    void bridge.state().then((value) => {
      const parsed = hudSnapshotOrNull(value);
      if (alive && parsed) applySnapshot(parsed);
    }).catch(() => {});
    const offState = bridge.onState((value) => {
      const parsed = hudSnapshotOrNull(value);
      if (parsed) applySnapshot(parsed);
    });
    const offVisibility = bridge.onVisibility((next) => {
      setVisible(next);
      if (!next) {
        dispatchUi({ type: "reset" });
        setTail(null);
        setCaptureMenu(false);
        setCaptureShot(null);
        setCaptureResult(null);
        setPinned(false);
      } else {
        void bridge.state().then((value) => {
          const parsed = hudSnapshotOrNull(value);
          if (parsed) applySnapshot(parsed);
        }).catch(() => {});
      }
    });
    const offThread = bridge.onThread((value) => {
      const parsed = hudTailOrNull(value);
      if (parsed) setTail(parsed);
    });

    const offCapture = bridge.onCaptureRequest((mode) => { void startCaptureRef.current(mode === "screen" ? "screen" : "area"); });
    const offShortcut = bridge.onShortcut((result) => {
      if (!result?.ok) showNotice({ kind: "error", message: t("hud.shortcut.failed") }, 8_000);
      else if (result.fallbackUsed) showNotice({ kind: "info", message: t("hud.shortcut.fallback", { accelerator: result.accelerator ?? "" }) }, 8_000);
    });
    const offNotice = bridge.onNotice((value) => {
      if (value && typeof value.message === "string") showNotice({ kind: value.kind === "error" ? "error" : "info", message: value.message });
    });
    const offWarning = bridge.onWarning?.((warning) => {
      if (warning?.code === "positioning") showNotice({ kind: "error", message: t("hud.positioning.failed") }, 8_000);
    }) ?? (() => {});
    function applySnapshot(next: HudSnapshot) {
      lastSeen.current = Date.now();
      setSnapshot(next);
      setLocale(next.locale);
      if (typeof next.advanced === "boolean") setAdvancedModeOverride(next.advanced);
      document.documentElement.dataset.skin = next.skin;
      document.documentElement.lang = documentLanguage(next.locale);
    }
    return () => {
      alive = false;
      offState();
      offVisibility();
      offThread();
      offCapture();
      offShortcut();
      offNotice();
      offWarning();
    };
  }, [bridge, showNotice]);

  useEffect(() => {
    if (!bridge) return;
    const surfaces = hudSurfacesFor(ui.conversation ? { ...ui, panel: "rail" } : ui);
    // The capture menu and the notice toast sit left of the rail, so they need the dock's width
    // to stay inside the window.
    const widen = captureMenu || Boolean(notice);
    bridge.setSurfaces(widen ? { ...surfaces, dock: true } : surfaces);
  }, [bridge, ui, captureMenu, notice]);

  useEffect(() => {
    if (!bridge) return;
    const watched = ui.conversation;
    if (!watched) {
      setTail(null);
      return;
    }
    setTail(null);
    sendHudIntent({ type: "watch-thread", botId: watched.botId, threadId: watched.threadId, limit: 20 });
    return () => {
      sendHudIntent({ type: "unwatch-thread", threadId: watched.threadId });
    };
  }, [bridge, ui.conversation]);

  useEffect(() => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = null;
  }, [notice]);

  useEffect(() => {
    let last = true;
    const onMove = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const over = Boolean(target?.closest("[data-hud-surface]"));
      if (over !== last) {
        last = over;
        bridge?.setInteractive(over);
      }
    };
    const onLeave = () => {
      if (!last) return;
      last = false;
      bridge?.setInteractive(false);
    };
    document.addEventListener("mousemove", onMove);
    document.documentElement.addEventListener("mouseleave", onLeave);
    return () => {
      document.removeEventListener("mousemove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeave);
    };
  }, [bridge]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" && event.key !== "Esc") return;
      if (captureShot) return;
      if (captureMenu) {
        setCaptureMenu(false);
        return;
      }
      if (notice) {
        setNotice(null);
        return;
      }
      if (ui.conversation) {
        dispatchUi({ type: "close-conversation" });
        return;
      }
      if (pinned) return;
      dispatchUi({ type: "back" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [captureMenu, captureShot, notice, pinned, ui.conversation]);

  const finishCapture = useCallback((result: { dataUrl: string; width: number; height: number }) => {
    if (!captureShot) return;
    bridge?.setOverlay(false);
    setCaptureResult({ ...captureShot.shot, ...result });
    setCaptureShot(null);
    const bot = snapshot?.bots.find((candidate) => candidate.id === (lastBotId ?? ui.botId)) ?? snapshot?.bots[0];
    if (!ui.conversation && bot) {
      const threadId = bot.running[0]?.threadId ?? bot.threadId;
      dispatchUi({ type: "open-conversation", botId: bot.id, threadId });
    }
  }, [bridge, captureShot, lastBotId, snapshot, ui.botId, ui.conversation]);

  const cancelCapture = useCallback(() => {
    bridge?.setOverlay(false);
    setCaptureShot(null);
    setCaptureMenu(false);
  }, [bridge]);

  const consumeCapture = useCallback(() => setCaptureResult(null), []);

  if (!snapshot) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-transparent">
        <p className="rounded-lg border border-hairline/50 bg-card/95 px-3 py-2 text-[12px] text-ink-secondary shadow-lg" role="status">
          {t("hud.reconnecting")}
        </p>
      </div>
    );
  }

  const sorted = sortHudBots(snapshot.bots, snapshot.notifications);
  const { shown } = hudRailBots(sorted, snapshot.prefs.botLimit);
  const selectedBot = snapshot.bots.find((bot) => bot.id === (ui.botId ?? lastBotId ?? shown[0]?.id ?? "")) ?? shown[0] ?? null;
  const previewBot = ui.previewBotId ? snapshot.bots.find((bot) => bot.id === ui.previewBotId) ?? null : null;
  const detail = ui.notificationId ? snapshot.notifications.find((entry) => entry.id === ui.notificationId) ?? null : null;
  const conversationBot = ui.conversation ? snapshot.bots.find((bot) => bot.id === ui.conversation!.botId) ?? null : null;
  const narrow = !ui.conversation && ui.panel === "rail" && !captureMenu;
  const unreadTotal = snapshot.notifications.reduce((count, entry) => count + (entry.read ? 0 : 1), 0);
  const openConversation = (botId: string, threadId: string) => {
    const bot = snapshot.bots.find((candidate) => candidate.id === botId);
    dispatchUi({ type: "open-conversation", botId, threadId });
    setLastBotId(botId);
    if (bot) setCaptureMenu(false);
  };
  const openThread = (botId: string, threadId: string, workflowRunId?: string) => {
    sendHudIntent({ type: "open-thread", botId, threadId, ...(workflowRunId ? { workflowRunId } : {}) });
    dispatchUi({ type: "close-conversation" });
    dispatchUi({ type: "close-panel" });
  };
  const openApp = (botId?: string, threadId?: string) => {
    sendHudIntent({ type: "open-app", ...(botId ? { botId } : {}), ...(threadId ? { threadId } : {}) });
    dispatchUi({ type: "close-conversation" });
    dispatchUi({ type: "close-panel" });
  };
  const sendIntent = (intent: HudIntent) => sendHudIntent(intent);
  const startNewChat = (botId: string) => {
    const bot = snapshot.bots.find((candidate) => candidate.id === botId);
    const pending = { botId, from: bot?.threadId ?? "" };
    pendingNewChat.current = pending;
    sendHudIntent({ type: "new-thread", botId });
    window.setTimeout(() => {
      if (pendingNewChat.current === pending) pendingNewChat.current = null;
    }, 10_000);
  };

  return (
    <div data-hud-panel={ui.panel} data-hud-conversation={ui.conversation?.threadId ?? ""} className="relative flex h-screen w-screen items-stretch justify-end overflow-hidden bg-transparent">
      {captureShot && (
        <HudCaptureOverlay
          shot={captureShot.shot}
          mode={captureShot.mode}
          onConfirm={finishCapture}
          onCancel={cancelCapture}
        />
      )}
      {!captureShot && ui.conversation && conversationBot && (
        <Suspense fallback={
          <div data-hud-surface className="flex h-full w-[360px] shrink-0 items-center justify-center border-l border-hairline/40 bg-card/98 text-[12px] text-ink-secondary">
            {t("hud.conversation.loading")}
          </div>
        }>
          <HudConversation
            bot={conversationBot}
            threadId={ui.conversation.threadId}
            snapshot={snapshot}
            tail={tail?.threadId === ui.conversation.threadId ? tail : null}
            capture={captureResult}
            onCaptureUsed={consumeCapture}
            onClose={() => dispatchUi({ type: "close-conversation" })}
            onOpenApp={() => openApp(conversationBot.id, ui.conversation!.threadId)}
            onIntent={sendIntent}
            onCapture={() => { void startCapture("area"); }}
            captureAvailable={snapshot.capture.available}
            captureReason={t(snapshot.capture.reason === "headless" ? "hud.capture.reason.headless" : "hud.capture.reason.unsupported")}
            onNotice={(message) => showNotice({ kind: "error", message })}
          />
        </Suspense>
      )}
      {!captureShot && !ui.conversation && ui.panel === "bot" && selectedBot && (
        <HudBotDock
          bot={selectedBot}
          snapshot={snapshot}
          onClose={() => dispatchUi({ type: "close-panel" })}
          onOpenDetail={(id) => dispatchUi({ type: "open-detail", notificationId: id, from: "bot" })}
          onOpenConversation={(threadId) => openConversation(selectedBot.id, threadId)}
          onOpenAppThread={(threadId) => openApp(selectedBot.id, threadId)}
          onNewChat={startNewChat}
        />
      )}
      {!captureShot && !ui.conversation && ui.panel === "notifications" && (
        <HudNotificationsPanel
          snapshot={snapshot}
          filter={ui.filterBotId ?? "all"}
          onFilter={(botId) => dispatchUi({ type: "filter", botId })}
          onRead={(ids) => ids.length > 0 && sendIntent({ type: "read", ids })}
          onClose={() => dispatchUi({ type: "close-panel" })}
          onOpenDetail={(id) => dispatchUi({ type: "open-detail", notificationId: id, from: "notifications" })}
        />
      )}
      {!captureShot && !ui.conversation && ui.panel === "detail" && detail && (
        <HudNotificationDetail
          entry={detail}
          snapshot={snapshot}
          onBack={() => dispatchUi({ type: "back" })}
          onOpenThread={openThread}
          onOpenConversation={openConversation}
        />
      )}
      {!captureShot && !ui.conversation && ui.panel === "bots" && (
        <HudBotsList
          snapshot={snapshot}
          onOpenBot={(botId) => { setLastBotId(botId); dispatchUi({ type: "open-bot", botId }); }}
          onClose={() => dispatchUi({ type: "close-panel" })}
        />
      )}
      {!captureShot && !ui.conversation && previewBot && ui.panel === "rail" && (
        <HudHoverPreview
          bot={previewBot}
          snapshot={snapshot}
          onOpenBot={() => { setLastBotId(previewBot.id); dispatchUi({ type: "open-bot", botId: previewBot.id }); }}
          onOpenDetail={(id) => dispatchUi({ type: "open-detail", notificationId: id, from: "bot" })}
        />
      )}
      {!captureShot && (
        <HudRail
          snapshot={snapshot}
          openPanel={ui.conversation ? "rail" : ui.panel}
          selectedBotId={selectedBot?.id ?? null}
          conversationOpen={ui.conversation !== null}
          pinned={pinned}
          unreadTotal={unreadTotal}
          onPreview={(botId) => dispatchUi({ type: "preview", botId })}
          onOpenBot={(botId) => { setLastBotId(botId); dispatchUi({ type: "open-bot", botId }); }}
          onOpenAll={() => dispatchUi({ type: "open-bots" })}
          onOpenBell={() => dispatchUi({ type: "open-bell" })}
          onOpenApp={() => openApp()}
          onCapture={() => setCaptureMenu((open) => !open)}
          onTogglePin={() => setPinned((value) => !value)}
        />
      )}

      {captureMenu && !captureShot && (
        <div data-hud-surface role="dialog" aria-label={t("hud.capture.title")} className="absolute bottom-16 right-[72px] z-40 w-[220px] overflow-hidden rounded-xl border border-hairline/60 bg-card/98 p-1 shadow-2xl">
          <button type="button" onClick={() => { void startCapture("area"); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] text-ink hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
            <Scan size={15} className="text-ink-secondary" /> {t("hud.capture.area")}
          </button>
          <button type="button" onClick={() => { void startCapture("screen"); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] text-ink hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
            <Monitor size={15} className="text-ink-secondary" /> {t("hud.capture.screen")}
          </button>
        </div>
      )}

      {notice && (
        <div role={notice.kind === "error" ? "alert" : "status"} className={cn(
          "absolute bottom-3 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-lg border px-3 py-2 text-[12px] shadow-lg",
          notice.kind === "error" ? "border-danger/40 bg-danger/15 text-danger" : "border-hairline/60 bg-card/95 text-ink-secondary",
        )}>
          {notice.message}
        </div>
      )}
      {stale && (narrow ? (
        <span
          role="status"
          aria-label={t("hud.reconnecting")}
          title={t("hud.reconnecting")}
          className="absolute left-1/2 top-2 z-40 size-2 -translate-x-1/2 rounded-full bg-warning shadow"
        />
      ) : (
        <p role="status" className="absolute left-1/2 top-2 z-40 -translate-x-1/2 rounded-full border border-warning/40 bg-card/95 px-2.5 py-1 text-[10.5px] text-warning shadow">
          {t("hud.reconnecting")}
        </p>
      ))}
    </div>
  );
}
