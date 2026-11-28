import { useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { RotateCcw } from "lucide-react";

import { useStore, type Bot } from "@/state/store";
import { useDesktopCapabilities } from "@/components/DesktopCapabilities";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import type { LocaleKey } from "@/locales";
import { BotAvatar } from "@/components/Avatar";
import { Card, SettingRow, Switch } from "@/components/SettingsPrimitives";
import { Select } from "@/components/Select";
import {
  HUD_DEFAULT_ACCELERATOR,
  HUD_MAX_BOT_LIMIT,
  HUD_MIN_BOT_LIMIT,
  hudBotLimit,
  type HudAutoHide,
  type HudDisplay,
  type HudPrefs,
} from "../../shared/bot-hud";

const AUTO_HIDE: Array<{ id: HudAutoHide; labelKey: LocaleKey }> = [
  { id: "off", labelKey: "hud.settings.autoHide.off" },
  { id: "5m", labelKey: "hud.settings.autoHide.5m" },
  { id: "15m", labelKey: "hud.settings.autoHide.15m" },
  { id: "30m", labelKey: "hud.settings.autoHide.30m" },
];

const MODIFIER_CODES = new Set(["ControlLeft", "ControlRight", "MetaLeft", "MetaRight", "AltLeft", "AltRight", "ShiftLeft", "ShiftRight"]);
const NAMED_KEYS: Record<string, string> = {
  Space: "Space",
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  Backspace: "Backspace",
  Delete: "Delete",
  Insert: "Insert",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  Enter: "Return",
  Escape: "Esc",
  Tab: "Tab",
};

/** An Electron accelerator from what the person pressed, or null for a lone modifier. */
export function acceleratorFromKeyboard(event: {
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): string | null {
  if (MODIFIER_CODES.has(event.code)) return null;
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push("CommandOrControl");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");
  if (parts.length === 0) return null;
  const key = event.code.startsWith("Key") ? event.code.slice(3)
    : event.code.startsWith("Digit") ? event.code.slice(5)
      : /^F\d{1,2}$/.test(event.code) ? event.code
        : NAMED_KEYS[event.code] ?? null;
  if (!key) return null;
  parts.push(key);
  return parts.join("+");
}

export function BotHudSettings() {
  const { state, dispatch } = useStore();
  const { capabilities } = useDesktopCapabilities();
  const bridge = window.ogb?.hud;
  const [prefs, setPrefs] = useState<HudPrefs | null>(null);
  const [displays, setDisplays] = useState<HudDisplay[]>([]);
  const [shortcut, setShortcut] = useState<{ ok: boolean; accelerator: string | null; fallbackUsed: boolean; reason: string | null } | null>(null);
  const [recording, setRecording] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!bridge) return;
    void bridge.prefs().then((result) => {
      if (!result) return;
      setPrefs(result.prefs);
      setDisplays(result.displays);
      setShortcut(result.shortcut);
    }).catch(() => setNotice(t("hud.settings.unavailable")));
    const off = bridge.onPrefs?.((next) => {
      setPrefs(next);
      void bridge.displays().then(setDisplays).catch(() => {});
    }) ?? (() => {});
    return off;
  }, [bridge]);

  if (!bridge || capabilities.botHud?.available === false) {
    return <Card title={t("settings.section.hud")} subtitle={t("hud.settings.unavailable")} />;
  }
  if (!prefs) {
    return <Card title={t("settings.section.hud")} subtitle={t("hud.settings.loading")} />;
  }

  const bots = state.bots.filter((bot) => !bot.hidden);
  const allIds = bots.map((bot) => bot.id);
  const selected = new Set(prefs.botIds ?? allIds);
  const selectedCount = bots.filter((bot) => selected.has(bot.id)).length;
  const limit = hudBotLimit(prefs.botLimit);
  const first = bots.slice(0, limit);
  const rest = bots.slice(limit);

  const save = async (patch: Partial<HudPrefs>) => {
    const result = await bridge.setPrefs(patch);
    if (!result) return;
    setPrefs(result.prefs);
    setShortcut(result.shortcut);
    if (result.error === "shortcut-conflict") setNotice(t("hud.settings.shortcutConflict"));
    else setNotice(null);
  };

  const toggleBot = (id: string) => {
    const next = selected.has(id) ? [...selected].filter((candidate) => candidate !== id) : [...selected, id];
    const every = next.length === allIds.length && allIds.every((candidate) => next.includes(candidate));
    void save({ botIds: every ? null : next });
  };

  const recordShortcut = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!recording) return;
    if (event.key === "Escape") {
      event.preventDefault();
      setRecording(false);
      return;
    }
    event.preventDefault();
    const accelerator = acceleratorFromKeyboard(event);
    if (!accelerator) {
      setNotice(t("hud.settings.shortcutModifier"));
      return;
    }
    setRecording(false);
    void save({ shortcut: accelerator });
  };

  return (
    <div className="space-y-4">
      <Card title={t("hud.settings.general")}>
        <div className="space-y-4">
          <SettingRow className="px-0" title={t("hud.settings.monitor")} subtitle={t("hud.settings.monitorHint")}>
            <Select
              size="sm"
              className="w-full"
              aria-label={t("hud.settings.monitor")}
              value={prefs.monitor}
              onChange={(event) => void save({ monitor: event.target.value as HudPrefs["monitor"] })}
            >
              <option value="primary">{t("hud.settings.monitor.primary")}</option>
              <option value="follow">{t("hud.settings.monitor.follow")}</option>
              {prefs.monitor.startsWith("display:") && !displays.some((display) => `display:${display.id}` === prefs.monitor) && (
                <option value={prefs.monitor}>{t("hud.settings.monitor.missing")}</option>
              )}
              {displays.map((display) => (
                <option key={display.id} value={`display:${display.id}`}>
                  {display.label || t("hud.settings.displayFallback", { n: display.index })}{display.primary ? ` · ${t("hud.settings.monitor.primaryTag")}` : ""} · {display.width}×{display.height}
                </option>
              ))}
            </Select>
          </SettingRow>
          <SettingRow className="px-0" title={t("hud.settings.startWithApp")} subtitle={t("hud.settings.startWithAppHint")}>
            <Switch checked={prefs.startWithApp} aria-label={t("hud.settings.startWithApp")} onClick={() => void save({ startWithApp: !prefs.startWithApp })} />
          </SettingRow>
          <SettingRow className="px-0" title={t("hud.settings.autoHide")} subtitle={t("hud.settings.autoHideHint")}>
            <Select
              size="sm"
              className="w-full"
              aria-label={t("hud.settings.autoHide")}
              value={prefs.autoHide}
              onChange={(event) => void save({ autoHide: event.target.value as HudAutoHide })}
            >
              {AUTO_HIDE.map((option) => <option key={option.id} value={option.id}>{t(option.labelKey)}</option>)}
            </Select>
          </SettingRow>
          <SettingRow
            className="px-0"
            title={t("hud.settings.shortcut")}
            subtitle={t("hud.settings.shortcutHint")}
            message={
              shortcut && !shortcut.ok ? <span className="text-danger">{t("hud.settings.shortcutConflict")}</span>
                : shortcut?.fallbackUsed ? <span className="text-warning">{t("hud.settings.shortcutFallback", { accelerator: shortcut.accelerator ?? "" })}</span>
                  : null
            }
          >
            <button
              type="button"
              onClick={() => { setRecording(true); setNotice(null); }}
              onKeyDown={recordShortcut}
              onBlur={() => setRecording(false)}
              aria-label={t("hud.settings.shortcut")}
              aria-pressed={recording}
              className={cn(
                "w-full rounded-md border px-2 py-1.5 text-[12px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus",
                recording ? "border-accent bg-accent/10 text-accent" : "border-hairline/60 text-ink hover:bg-raised",
              )}
            >
              {recording ? t("hud.settings.shortcutRecording") : shortcut?.accelerator ?? prefs.shortcut ?? HUD_DEFAULT_ACCELERATOR}
            </button>
          </SettingRow>
        </div>
      </Card>

      <Card title={t("hud.settings.bots")} subtitle={t("hud.settings.botsHint", { selected: selectedCount, limit })}>
        <div className="space-y-3">
          <SettingRow className="px-0" title={t("hud.settings.limit")} subtitle={t("hud.settings.limitHint")}>
            <Select
              size="sm"
              className="w-full"
              aria-label={t("hud.settings.limit")}
              value={String(limit)}
              onChange={(event) => void save({ botLimit: Number(event.target.value) })}
            >
              {Array.from({ length: HUD_MAX_BOT_LIMIT - HUD_MIN_BOT_LIMIT + 1 }, (_, index) => HUD_MIN_BOT_LIMIT + index)
                .map((value) => <option key={value} value={value}>{t("hud.settings.limitValue", { count: value })}</option>)}
            </Select>
          </SettingRow>
          <div className="space-y-1">
            {first.map((bot) => (
              <BotRow
                key={bot.id}
                bot={bot}
                checked={selected.has(bot.id)}
                onToggle={() => toggleBot(bot.id)}
              />
            ))}
            {rest.length > 0 && (
              <details className="rounded-lg border border-hairline/40 px-3 py-2">
                <summary className="cursor-pointer text-[12px] text-ink-secondary">
                  {t("hud.settings.others", { count: rest.length })}
                </summary>
                <div className="mt-2 space-y-1">
                  {rest.map((bot) => (
                    <BotRow
                      key={bot.id}
                      bot={bot}
                      checked={selected.has(bot.id)}
                      onToggle={() => toggleBot(bot.id)}
                    />
                  ))}
                </div>
              </details>
            )}
            {bots.length === 0 && <p className="px-1 py-2 text-[12px] text-ink-secondary">{t("hud.settings.noBots")}</p>}
          </div>
        </div>
      </Card>

      <Card title={t("hud.settings.appearance")} subtitle={t("hud.settings.appearanceHint")}>
        <button
          type="button"
          onClick={() => dispatch({ type: "toggleAppSettings", open: true, section: "appearance" })}
          className="rounded-md border border-hairline/60 px-2.5 py-1.5 text-[12px] text-ink hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
        >
          {t("hud.settings.openAppearance")}
        </button>
      </Card>

      <Card title={t("hud.settings.notifications")} subtitle={t("hud.settings.notificationsHint")}>
        <div className="space-y-3">
          <SettingRow className="px-0" title={t("hud.settings.mute")} subtitle={t("hud.settings.muteHint")}>
            <Switch checked={prefs.muted} aria-label={t("hud.settings.mute")} onClick={() => void save({ muted: !prefs.muted })} />
          </SettingRow>
          <button
            type="button"
            onClick={() => dispatch({ type: "toggleAppSettings", open: true, section: "appearance" })}
            className="rounded-md border border-hairline/60 px-2.5 py-1.5 text-[12px] text-ink hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
          >
            {t("hud.settings.openNotifications")}
          </button>
        </div>
      </Card>

      <div className="flex items-center justify-between gap-3">
        <p role="status" className="min-w-0 text-[12px] text-ink-secondary">{notice}</p>
        <button
          type="button"
          onClick={async () => {
            const result = await bridge.resetPrefs();
            if (!result) return;
            setPrefs(result.prefs);
            setShortcut(result.shortcut);
            setNotice(t("hud.settings.resetDone"));
          }}
          className="flex shrink-0 items-center gap-1.5 rounded-md border border-hairline/60 px-2.5 py-1.5 text-[12px] text-ink hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
        >
          <RotateCcw size={13} /> {t("hud.settings.reset")}
        </button>
      </div>
    </div>
  );
}

function BotRow({ bot, checked, onToggle }: { bot: Bot; checked: boolean; onToggle: () => void }) {
  return (
    <div className="flex items-center gap-2 rounded-lg px-1 py-1.5">
      <span aria-hidden="true" className="shrink-0">
        <BotAvatar bot={bot} state="happy" size={26} animated={false} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12.5px] font-medium text-ink">{bot.name}</span>
        <span className="block truncate text-[11px] text-ink-secondary">{bot.title}</span>
      </span>
      <Switch checked={checked} aria-label={t("hud.settings.toggleBot", { name: bot.name })} onClick={onToggle} />
    </div>
  );
}
