/** The HUD's IPC relay: sender checks, payload caps and the only channels both renderers may use. */

const HUD_SNAPSHOT_CAP = 512 * 1024;
const HUD_INTENT_CAP = 64 * 1024 * 1024;
const HUD_TEXT_CAP = 64 * 1024;
const HUD_ID_CAP = 160;
const HUD_ATTACHMENT_CAP = 10 * 1024 * 1024;
const INTENT_TYPES = new Set([
  "open-thread", "open-app", "read", "read-thread", "watch-thread", "unwatch-thread",
  "reply", "interrupt", "set-model", "toggle", "capture", "cancel-capture", "refresh",
]);

function stringWithin(value, cap = HUD_ID_CAP) {
  return typeof value === "string" && value.length > 0 && value.length <= cap;
}

function validSelection(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value) &&
    stringWithin(value.instanceId) && stringWithin(value.model, 240) &&
    (value.effort === undefined || typeof value.effort === "string") &&
    (value.variant === undefined || typeof value.variant === "string");
}

/** The main process checks the envelope; semantic validation stays in the TypeScript publisher. */
export function validHudIntent(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  if (!INTENT_TYPES.has(value.type)) return false;
  try {
    if (JSON.stringify(value).length > HUD_INTENT_CAP) return false;
  } catch {
    return false;
  }
  switch (value.type) {
    case "open-thread":
      return stringWithin(value.botId) && stringWithin(value.threadId) &&
        (value.workflowRunId === undefined || stringWithin(value.workflowRunId));
    case "open-app":
      return (value.botId === undefined || stringWithin(value.botId)) &&
        (value.threadId === undefined || stringWithin(value.threadId)) &&
        (value.workflowRunId === undefined || stringWithin(value.workflowRunId));
    case "read":
      return Array.isArray(value.ids) && value.ids.length <= 200 && value.ids.every((id) => stringWithin(id));
    case "read-thread":
    case "unwatch-thread":
      return stringWithin(value.threadId);
    case "watch-thread":
      return stringWithin(value.botId) && stringWithin(value.threadId) &&
        (value.limit === undefined || (Number.isInteger(value.limit) && value.limit > 0 && value.limit <= 200));
    case "reply": {
      if (!stringWithin(value.botId) || !stringWithin(value.threadId) || typeof value.text !== "string" || value.text.length > HUD_TEXT_CAP) return false;
      if (!stringWithin(value.sendId)) return false;
      if (!Array.isArray(value.attachments) || value.attachments.length > 4) return false;
      return value.attachments.every((attachment) =>
        Boolean(attachment) && typeof attachment === "object" &&
        stringWithin(attachment.name, 240) && typeof attachment.mime === "string" &&
        typeof attachment.size === "number" && attachment.size <= HUD_ATTACHMENT_CAP &&
        ((typeof attachment.dataUrl === "string" && attachment.dataUrl.startsWith("data:image/") && attachment.dataUrl.length <= HUD_ATTACHMENT_CAP * 1.4) ||
          (typeof attachment.path === "string" && /^\/api\/attachments\/[A-Za-z0-9-]+\.(?:png|jpg|gif|webp)$/.test(attachment.path))));
    }
    case "interrupt":
      return stringWithin(value.botId) && stringWithin(value.threadId);
    case "set-model":
      return stringWithin(value.botId) && (value.threadId === undefined || stringWithin(value.threadId)) &&
        validSelection(value.selection) && typeof value.updateBotDefault === "boolean";
    case "toggle":
      return value.visible === undefined || typeof value.visible === "boolean";
    case "capture":
      return value.mode === "area" || value.mode === "screen";
    case "cancel-capture":
    case "refresh":
      return true;
    default:
      return false;
  }
}

function validSnapshot(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  if (value.v !== 1 || typeof value.seq !== "number" || !Array.isArray(value.bots) || !Array.isArray(value.notifications)) return false;
  try {
    return JSON.stringify(value).length <= HUD_SNAPSHOT_CAP;
  } catch {
    return false;
  }
}

export function validHudSurfaces(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value) &&
    (value.dock === undefined || typeof value.dock === "boolean") &&
    (value.preview === undefined || typeof value.preview === "boolean") &&
    (value.conversation === undefined || typeof value.conversation === "boolean");
}

/**
 * Wires both sides. The main renderer publishes snapshots and receives HUD
 * intents; the HUD asks for the cached snapshot and sends intents. Neither
 * channel accepts a different sender.
 */
export function installBotHudIpc({ ipcMain, hud, isLocalSender, getMainContents, focusMain, capture, log = () => {} }) {
  const fromMain = (event) => Boolean(isLocalSender?.(event)) && event.sender === getMainContents?.();
  const fromHud = (event) => event.sender === hud.contents();
  const fail = (channel) => log(`bot hud rejected ${channel} from an unexpected sender`);

  ipcMain.on("hud:publish", (event, snapshot) => {
    if (!fromMain(event)) return fail("hud:publish");
    if (!validSnapshot(snapshot)) return log("bot hud dropped an invalid snapshot");
    hud.publish(snapshot);
  });

  ipcMain.on("hud:surfaces", (event, surfaces) => {
    if (!fromHud(event)) return fail("hud:surfaces");
    if (!validHudSurfaces(surfaces)) return log("bot hud dropped invalid surfaces");
    hud.setSurfaces(surfaces);
  });

  ipcMain.on("hud:interactive", (event, interactive) => {
    if (!fromHud(event)) return fail("hud:interactive");
    hud.setClickThrough(interactive !== true);
  });

  ipcMain.on("hud:overlay", (event, open) => {
    if (!fromHud(event)) return fail("hud:overlay");
    hud.setOverlay(open === true);
  });

  ipcMain.on("hud:intent", (event, intent) => {
    if (!fromHud(event)) return fail("hud:intent");
    if (!validHudIntent(intent)) return log("bot hud dropped an invalid intent");
    if (intent.type === "open-thread" || intent.type === "open-app") focusMain?.();
    const contents = getMainContents();
    if (!contents || contents.isDestroyed?.()) return;
    contents.send("hud:intent", intent);
  });

  ipcMain.on("hud:thread", (event, tail) => {
    if (!fromMain(event)) return fail("hud:thread");
    if (!tail || typeof tail !== "object" || !stringWithin(tail.threadId) || !Array.isArray(tail.messages)) return;
    hud.sendThread(tail);
  });

  ipcMain.on("hud:thread-patch", (event, patch) => {
    if (!fromMain(event)) return fail("hud:thread-patch");
    if (!patch || typeof patch !== "object" || !stringWithin(patch.threadId)) return;
    hud.sendThreadPatch(patch);
  });

  ipcMain.on("hud:notice", (event, notice) => {
    if (!fromMain(event)) return fail("hud:notice");
    if (!notice || typeof notice !== "object" || (notice.kind !== "error" && notice.kind !== "info")) return;
    if (typeof notice.message !== "string" || notice.message.length > 2_000) return;
    hud.send("hud:notice", notice);
  });

  ipcMain.handle("hud:state", (event) => {
    if (!fromHud(event)) return null;
    const snapshot = hud.snapshot();
    if (snapshot) return snapshot;
    const contents = getMainContents();
    if (contents && !contents.isDestroyed?.()) contents.send("hud:request-state");
    return null;
  });

  ipcMain.handle("hud:capture", async (event, mode) => {
    if (!fromHud(event)) {
      fail("hud:capture");
      return { ok: false, error: { code: "forbidden", message: "Not the HUD." } };
    }
    if (mode !== "area" && mode !== "screen") {
      return { ok: false, error: { code: "mode", message: "Unknown capture mode." } };
    }
    try {
      return { ok: true, result: await capture(mode) };
    } catch (error) {
      log(`bot hud capture failed: ${error?.code ?? "error"}`);
      return { ok: false, error: { code: error?.code ?? "error", message: error?.message ?? "The screen could not be captured." } };
    }
  });

  return {
    dispose() {
      for (const channel of ["hud:publish", "hud:surfaces", "hud:interactive", "hud:overlay", "hud:intent", "hud:thread", "hud:thread-patch", "hud:notice"]) {
        ipcMain.removeAllListeners?.(channel);
      }
      for (const channel of ["hud:state", "hud:capture"]) {
        ipcMain.removeHandler?.(channel);
      }
    },
  };
}
