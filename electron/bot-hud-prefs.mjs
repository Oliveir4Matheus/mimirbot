/**
 * Settings → HUD, persisted in userData/bot-hud.json. A bad field falls back
 * to its default; an unreadable or unwritable file never stops the app.
 */

export const BOT_HUD_DEFAULTS = Object.freeze({
  monitor: "primary",
  startWithApp: false,
  autoHide: "off",
  shortcut: "CommandOrControl+Alt+M",
  botLimit: 6,
  botIds: null,
  muted: false,
});

export const HUD_BOT_LIMIT_MIN = 3;
export const HUD_BOT_LIMIT_MAX = 12;
const AUTO_HIDE = new Set(["off", "5m", "15m", "30m"]);
const SHORTCUT = /^[A-Za-z0-9+⌘⌥⇧⌃]{1,64}$/;
const MONITOR = /^(?:primary|follow|display:-?\d+)$/;
const ID = 160;
const MAX_BOTS = 200;

function monitor(value) {
  return typeof value === "string" && MONITOR.test(value) ? value : BOT_HUD_DEFAULTS.monitor;
}

function shortcut(value) {
  return typeof value === "string" && SHORTCUT.test(value) && value.includes("+")
    ? value
    : BOT_HUD_DEFAULTS.shortcut;
}

function botLimit(value) {
  return Number.isInteger(value) && value >= HUD_BOT_LIMIT_MIN && value <= HUD_BOT_LIMIT_MAX
    ? value
    : BOT_HUD_DEFAULTS.botLimit;
}

function botIds(value) {
  if (value === null) return null;
  if (!Array.isArray(value) || value.length > MAX_BOTS) return BOT_HUD_DEFAULTS.botIds;
  const ids = [];
  for (const id of value) {
    if (typeof id !== "string" || !id || id.length > ID) return BOT_HUD_DEFAULTS.botIds;
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

export function parseBotHudPrefs(raw) {
  const record = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  return {
    monitor: monitor(record.monitor),
    startWithApp: record.startWithApp === true,
    autoHide: AUTO_HIDE.has(record.autoHide) ? record.autoHide : BOT_HUD_DEFAULTS.autoHide,
    shortcut: shortcut(record.shortcut),
    botLimit: botLimit(record.botLimit),
    botIds: botIds(record.botIds),
    muted: record.muted === true,
  };
}

export function createBotHudPrefs({ read, write }) {
  let current = null;
  const get = () => {
    if (current) return current;
    let raw = null;
    try {
      raw = read();
    } catch {
      // A missing or unreadable file is the same as defaults.
    }
    return (current = parseBotHudPrefs(raw));
  };
  const save = (next) => {
    current = next;
    try {
      write(next);
    } catch {
      // The choice still applies for this launch.
    }
    return next;
  };
  return {
    get,
    set(patch) {
      const clean = patch && typeof patch === "object" && !Array.isArray(patch) ? patch : {};
      return save(parseBotHudPrefs({ ...get(), ...clean }));
    },
    reset() {
      return save({ ...BOT_HUD_DEFAULTS, botIds: null });
    },
  };
}
