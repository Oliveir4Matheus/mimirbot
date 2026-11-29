import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bell, ChevronLeft, Pin, Share2 } from "lucide-react";

import { t } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import type { HudBot, HudSnapshot } from "../../shared/bot-hud";
import { sortHudBots, hudRailBots } from "../../shared/bot-hud";
import { BotAvatar } from "@/components/Avatar";
import { BotModelBadge } from "@/components/BotModelBadge";
import { hudAvatarBot, hudBotStatusOf, hudInstanceList, hudModelLabel, hudStatusKey } from "./hud-format";
import { HudRailGlyph } from "@/mimir/hud-icon";

const OPEN_DELAY_MS = 170;
const CLOSE_DELAY_MS = 260;

export function HudRail({
  snapshot,
  openPanel,
  selectedBotId,
  conversationOpen,
  pinned,
  unreadTotal,
  onPreview,
  onOpenBot,
  onOpenAll,
  onOpenBell,
  onOpenApp,
  onCapture,
  onTogglePin,
}: {
  snapshot: HudSnapshot;
  openPanel: string;
  selectedBotId: string | null;
  conversationOpen: boolean;
  pinned: boolean;
  unreadTotal: number;
  onPreview: (botId: string | null) => void;
  onOpenBot: (botId: string) => void;
  onOpenAll: () => void;
  onOpenBell: () => void;
  onOpenApp: () => void;
  onCapture: () => void;
  onTogglePin: () => void;
}) {
  const sorted = sortHudBots(snapshot.bots, snapshot.notifications);
  const { shown, hidden } = hudRailBots(sorted, snapshot.prefs.botLimit);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [previewable, setPreviewable] = useState(true);
  const [pulse, setPulse] = useState(false);
  const previousUnread = useRef(unreadTotal);

  useEffect(() => {
    if (snapshot.prefs.muted) {
      previousUnread.current = unreadTotal;
      setPulse(false);
      return;
    }
    if (unreadTotal <= previousUnread.current) {
      previousUnread.current = unreadTotal;
      setPulse(false);
      return;
    }
    previousUnread.current = unreadTotal;
    setPulse(true);
    const timer = setTimeout(() => setPulse(false), 1_200);
    return () => clearTimeout(timer);
  }, [snapshot.prefs.muted, unreadTotal]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => {
    setPreviewable(openPanel !== "bot" && openPanel !== "notifications" && openPanel !== "detail" && openPanel !== "bots" && !conversationOpen);
  }, [openPanel, conversationOpen]);

  const schedule = (botId: string | null, delay: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => onPreview(botId), delay);
  };

  // Widening for the preview makes the compositor drop the pointer for a frame; only close when
  // neither the rail nor the preview is actually under it.
  const scheduleClose = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const rail = document.querySelector("nav[aria-label]");
      const preview = document.querySelector("[data-hud-preview]");
      if (rail?.matches(":hover") || preview?.matches(":hover")) return;
      onPreview(null);
    }, CLOSE_DELAY_MS);
  };

  return (
    <nav aria-label={t("hud.title")} data-hud-surface className="flex h-full w-[64px] shrink-0 flex-col items-center border-l border-hairline/50 bg-card/95 py-2 shadow-[0_0_18px_rgba(0,0,0,0.22)] backdrop-blur">
      <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-y-auto overflow-x-hidden py-1">
        {shown.map((bot) => (
          <RailBot
            key={bot.id}
            bot={bot}
            snapshot={snapshot}
            active={openPanel === "bot" && selectedBotId === bot.id}
            onOpen={() => { onPreview(null); onOpenBot(bot.id); }}
            onHover={() => { if (previewable) schedule(bot.id, OPEN_DELAY_MS); }}
            onLeave={() => { if (previewable) scheduleClose(); }}
            onFocus={() => { if (previewable) schedule(bot.id, 0); }}
            onBlur={() => { if (previewable) schedule(null, 0); }}
          />
        ))}
        {hidden.length > 0 && (
          <button
            type="button"
            onClick={() => { onPreview(null); onOpenAll(); }}
            aria-label={t("hud.rail.more", { count: hidden.length })}
            title={t("hud.rail.more", { count: hidden.length })}
            className="mt-0.5 grid size-10 place-items-center rounded-[13px] border border-hairline/50 text-[12px] font-semibold text-ink-secondary hover:bg-raised hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
          >
            +{hidden.length}
          </button>
        )}
      </div>

      <div className="mt-1 flex w-full flex-col items-center gap-1 border-t border-hairline/50 pt-2">
        <ToolButton label={t("hud.rail.bell")} onClick={onOpenBell} badge={unreadTotal} pulse={pulse}>
          <Bell size={19} />
        </ToolButton>
        <ToolButton
          label={snapshot.capture.available ? t("hud.rail.capture") : t(snapshot.capture.reason === "headless" ? "hud.capture.reason.headless" : "hud.capture.reason.unsupported")}
          disabled={!snapshot.capture.available}
          onClick={onCapture}
        >
          <Share2 size={19} />
        </ToolButton>
        <ToolButton label={t("hud.rail.allBots")} onClick={onOpenAll}>
          <ChevronLeft size={19} />
        </ToolButton>
        <ToolButton label={t("hud.rail.openApp")} onClick={onOpenApp}>
          <HudRailGlyph />
        </ToolButton>
        <ToolButton label={pinned ? t("hud.rail.unpin") : t("hud.rail.pin")} onClick={onTogglePin} pressed={pinned}>
          <Pin size={17} />
        </ToolButton>
      </div>
    </nav>
  );
}

function RailBot({
  bot,
  snapshot,
  active,
  onOpen,
  onHover,
  onLeave,
  onFocus,
  onBlur,
}: {
  bot: HudBot;
  snapshot: HudSnapshot;
  active: boolean;
  onOpen: () => void;
  onHover: () => void;
  onLeave: () => void;
  onFocus: () => void;
  onBlur: () => void;
}) {
  const status = hudBotStatusOf(bot, snapshot.notifications);
  const model = hudModelLabel(bot, snapshot.instances);
  const aria = t("hud.rail.bot", {
    name: bot.name,
    status: t(hudStatusKey(status)),
    unread: bot.unreadNotifications ? ` · ${t("hud.rail.unread", { count: bot.unreadNotifications })}` : "",
    model: model ? ` · ${model}` : "",
  });
  return (
    <button
      type="button"
      onClick={onOpen}
      onMouseEnter={onHover}
      onMouseLeave={onLeave}
      onFocus={onFocus}
      onBlur={onBlur}
      aria-label={aria}
      aria-current={active ? "true" : undefined}
      title={`${bot.name}${model ? ` · ${model}` : ""} · ${t(hudStatusKey(status))}`}
      className={cn(
        "relative grid size-11 shrink-0 place-items-center rounded-[13px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus",
        active ? "bg-raised" : "hover:bg-raised/60",
      )}
    >
      <span aria-hidden="true" className="relative block">
        <BotAvatar bot={hudAvatarBot(bot)} state={status === "working" ? "working" : "happy"} size={34} animated={status === "working"} />
        <BotModelBadge bot={{ modelSelection: bot.modelSelection }} instances={hudInstanceList(snapshot.instances)} avatarSize={34} placement="right" working={status === "working"} />
      </span>
      {bot.unreadNotifications > 0 && (
        <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-accent px-1 text-[9.5px] font-semibold text-accent-ink">
          {bot.unreadNotifications > 99 ? "99+" : bot.unreadNotifications}
        </span>
      )}
      {bot.pinned && <span aria-hidden="true" className="absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-ink-tertiary" />}
    </button>
  );
}

function ToolButton({
  label,
  onClick,
  badge = 0,
  pressed,
  pulse = false,
  disabled = false,
  title,
  children,
}: {
  label: string;
  onClick: () => void;
  badge?: number;
  pressed?: boolean;
  pulse?: boolean;
  disabled?: boolean;
  title?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={badge > 0 ? `${label} (${badge})` : label}
      aria-pressed={pressed}
      disabled={disabled}
      title={title ?? label}
      className={cn(
        "relative grid size-10 place-items-center rounded-[13px] text-ink-secondary hover:bg-raised hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent",
        pressed && "bg-raised text-accent",
      )}
    >
      {children}
      {badge > 0 && (
        <span aria-hidden="true" className={cn("absolute right-0.5 top-0.5 grid h-[15px] min-w-[15px] place-items-center rounded-full bg-accent px-1 text-[9.5px] font-semibold text-accent-ink", pulse && "motion-safe:animate-pulse")}>
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </button>
  );
}
