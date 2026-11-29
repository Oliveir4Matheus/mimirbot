/**
 * Drives the real HUD window, preload and IPC against a fixed snapshot.
 *
 * Run from a checkout with `dist/` built:
 *   xvfb-run -a node_modules/.bin/electron --no-sandbox scripts/hud-e2e.mjs
 *
 * It serves its own copy of `dist` on loopback, uses a temporary userData
 * folder and never starts the app's server or reads the person's data.
 */
import { strict as assert } from "node:assert";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, ipcMain, screen } from "electron";

import { createBotHudWindow } from "../electron/bot-hud-window.mjs";
import { installBotHudIpc } from "../electron/bot-hud-ipc.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(ROOT, "dist");
const HUD_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2" };
const NOW = Date.now();

if (!existsSync(join(DIST, "hud.html"))) {
  console.error("dist/hud.html is missing; run pnpm build first");
  process.exit(1);
}

const temp = mkdtempSync(join(tmpdir(), "hud-e2e-"));
app.setPath("userData", temp);
app.commandLine.appendSwitch("disable-gpu");

function snapshot() {
  return {
    v: 1, seq: 1, at: NOW, locale: "en", skin: "midnight", advanced: false, visible: true, authority: true,
    prefs: { monitor: "primary", startWithApp: false, autoHide: "off", shortcut: "CommandOrControl+Alt+M", botLimit: 6, botIds: null, muted: false },
    platform: { session: "x11", edgePinned: true },
    capture: { available: true },
    bots: [
      {
        id: "atlas", threadId: "t-atlas", name: "Atlas", title: "Research", color: "blue",
        modelSelection: { instanceId: "claude", model: "sonnet" }, busy: true, unread: true, unreadNotifications: 2, delivered: false,
        running: [{ threadId: "t-atlas", title: "Quarterly report", activity: "working", startedAt: NOW - 42_000, label: "Reading the sources" }],
      },
      {
        id: "scout", threadId: "t-scout", name: "Scout", title: "Scouting", color: "green",
        modelSelection: { instanceId: "claude", model: "haiku" }, unread: false, unreadNotifications: 0, delivered: true, running: [],
      },
    ],
    notifications: [
      { id: "n1", at: NOW - 60_000, read: false, kind: "approval", botId: "atlas", botName: "Atlas", threadId: "t-atlas", title: "Approve the outline", body: "The outline is ready." },
      { id: "n2", at: NOW - 40_000, read: false, kind: "done", botId: "atlas", botName: "Atlas", threadId: "t-atlas-2", title: "Sources collected", body: "12 sources." },
      { id: "n3", at: NOW - 20_000, read: false, kind: "done", botId: "scout", botName: "Scout", threadId: "t-scout", title: "Scout finished", body: "Done." },
    ],
    threads: {
      "t-atlas": { threadId: "t-atlas", botId: "atlas", title: "Quarterly report", modelSelection: { instanceId: "claude", model: "sonnet" }, busy: true, createdAt: NOW },
      "t-atlas-2": { threadId: "t-atlas-2", botId: "atlas", title: "Sources", modelSelection: { instanceId: "claude", model: "sonnet" }, createdAt: NOW - 1_000 },
      "t-scout": { threadId: "t-scout", botId: "scout", title: "Scouting", modelSelection: { instanceId: "claude", model: "haiku" }, createdAt: NOW },
      ...Object.fromEntries(Array.from({ length: 19 }, (_, index) => [`t-old-${index}`, {
        threadId: `t-old-${index}`, botId: "atlas", title: `Older chat ${index + 1}`, modelSelection: { instanceId: "claude", model: "sonnet" }, createdAt: NOW - 100_000 - index * 1_000,
      }])),
    },
    instances: [{ instanceId: "claude", driverKind: "claude", displayName: "Claude", snapshot: { state: "available" }, models: { default: "sonnet", options: [{ id: "sonnet", label: "Sonnet" }, { id: "haiku", label: "Haiku" }] } }],
  };
}

function staticServer() {
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    const file = join(DIST, path === "/" ? "index.html" : path);
    try {
      const data = readFileSync(file);
      response.writeHead(200, {
        "content-type": MIME[extname(file)] ?? "application/octet-stream",
        ...(path === "/hud.html" ? { "content-security-policy": HUD_CSP } : {}),
      });
      response.end(data);
    } catch {
      response.writeHead(404);
      response.end();
    }
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, origin: `http://127.0.0.1:${server.address().port}` }));
  });
}

async function main() {
  const { server, origin } = await staticServer();
  const header = await fetch(`${origin}/hud.html`);
  assert.match(header.headers.get("content-security-policy") ?? "", /default-src 'self'/);
  assert.match(header.headers.get("content-security-policy") ?? "", /script-src 'self'/);
  assert.doesNotMatch(header.headers.get("content-security-policy") ?? "", /unsafe-eval/);

  const intents = [];
  const consoleErrors = [];
  let hud = null;
  const mainContents = {
    send(channel, payload) {
      if (channel === "hud:request-state") hud.publish(snapshot());
      if (channel === "hud:intent") {
        intents.push(payload);
        if (payload.type === "watch-thread") {
          hud.sendThread({
            threadId: payload.threadId, botId: payload.botId, title: "Quarterly report", hasMore: false, at: Date.now(),
            messages: [
              { id: "m1", role: "user", kind: "text", text: "Summarize the quarter.", at: NOW - 10_000 },
              { id: "m2", role: "bot", kind: "activity", at: NOW - 9_500, tool: { name: "execute", ok: true, summary: "pnpm test", input: '{"command":"pnpm test"}', output: "42 passed in 3.1s" } },
              { id: "m3", role: "bot", kind: "text", text: "The outline is ready.", at: NOW - 9_000 },
            ],
            presence: {
              visible: true, working: true, phrases: ["Reading the sources", "Looking it over"], phase: "chat.activity.readFile",
              since: NOW - 42_000, steps: [{ id: "s1", label: "Read sources.md", state: "done" }],
            },
          });
        }
      }
    },
    isDestroyed: () => false,
  };

  hud = createBotHudWindow({
    BrowserWindow,
    screen,
    rendererOrigin: origin,
    preloadPath: join(ROOT, "electron", "preload-hud.cjs"),
    platform: process.platform,
    session: "x11",
    backgroundThrottling: false,
    log: (message) => console.error(message),
  });
  installBotHudIpc({
    ipcMain,
    hud,
    isLocalSender: () => true,
    getMainContents: () => mainContents,
    focusMain: () => {},
    capture: async (mode) => ({ dataUrl: "data:image/png;base64,AAAA", width: 10, height: 10, displayName: "Screen", mode }),
  });
  const win = hud.ensure();
  // A hidden window never grows to the conversation surface (setSurfaces only resizes a visible one), so give the
  // renderer a window big enough to lay the panel out.
  win.setBounds({ x: 0, y: 0, width: 520, height: 760 });
  hud.publish(snapshot());
  win.webContents.on("console-message", (_event, level, message) => { if (level >= 2) consoleErrors.push(message); });
  const loaded = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("the HUD window did not finish loading")), 20_000);
    win.webContents.once("did-finish-load", () => { clearTimeout(timer); resolve(); });
  });
  await loaded;
  assert.equal(win.isVisible(), false, "the E2E window must stay hidden");
  console.error("[hud-e2e] window loaded");

  const js = (code) => win.webContents.executeJavaScript(code, true);
  const waitFor = async (code, timeout = 8_000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (await js(code)) return;
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    throw new Error(`timed out: ${code}`);
  };
  const click = async (label) => {
    const clicked = await js(`(() => {
      const button = [...document.querySelectorAll("button")].find((candidate) =>
        candidate.getAttribute("aria-label") === ${JSON.stringify(label)} || candidate.textContent.trim() === ${JSON.stringify(label)});
      if (!button) return false;
      button.click();
      return true;
    })()`);
    assert.equal(clicked, true, `button not found: ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 120));
  };
  const text = () => js("document.body.innerText");
  const checks = [];

  await waitFor(`Boolean(document.querySelector('nav[aria-label="Bot HUD"]'))`);
  const rail = await js(`[...document.querySelectorAll("button")].map((b) => b.getAttribute("aria-label")).filter(Boolean)`);
  assert.ok(rail.some((label) => label.startsWith("Atlas") && label.includes("Needs you")));
  assert.ok(rail.some((label) => label.startsWith("Scout") && label.includes("Delivered")));
  checks.push("rail order and status", "window stayed hidden");

  await click("Atlas · Needs you · 2 new · Sonnet");
  await waitFor(`document.body.innerText.includes("RUNNING")`);
  const dock = await text();
  assert.match(dock, /Quarterly report/);
  assert.match(dock, /Reading the sources/);
  assert.match(dock, /The outline is ready\./);
  assert.doesNotMatch(dock, /Scout finished/);
  checks.push("dock running + only its notifications");

  const beforeNewChat = intents.filter((intent) => intent.type === "new-thread").length;
  await click("New conversation");
  assert.equal(intents.filter((intent) => intent.type === "new-thread").length, beforeNewChat + 1);
  assert.deepEqual(intents.filter((intent) => intent.type === "new-thread").at(-1), { type: "new-thread", botId: "atlas" });
  checks.push("new chat intent");

  await waitFor(`Boolean(document.querySelector('[data-hud-recent]'))`);
  const recent = await js(`document.querySelector('[data-hud-recent]').innerText`);
  assert.match(recent, /Quarterly report/);
  assert.match(recent, /Sources/);
  checks.push("dock shows recent conversations");

  const pager = await js(`document.querySelector('[data-hud-recent] [data-conversations-pages]')?.textContent ?? ""`);
  assert.match(pager, /Page 1 of 3/);
  const firstPage = await js(`[...document.querySelectorAll('[data-hud-recent] [role=listitem]')].length`);
  assert.equal(firstPage, 10);
  await js(`document.querySelector('[data-hud-recent] [data-conversations-next]').click()`);
  await waitFor(`document.querySelector('[data-hud-recent] [data-conversations-pages]').textContent.includes("Page 2 of 3")`);
  checks.push("conversation pagination");

  await click("Notifications (3)");
  await waitFor(`document.body.innerText.includes("Mark all read")`);
  const bell = await text();
  assert.ok(bell.indexOf("Quarterly report") < bell.indexOf("Sources"));
  assert.ok(bell.indexOf("Sources") < bell.indexOf("Scouting"));
  checks.push("bell chronological order");

  await js(`(() => { const row = [...document.querySelectorAll("button[title]")].find((b) => b.title === "Approve the outline"); row?.click(); })()`);
  await waitFor(`document.body.innerText.includes("Approval") && document.body.innerText.includes("The outline is ready.")`);
  await click("Open conversation");
  const open = intents.filter((intent) => intent.type === "open-thread").at(-1);
  assert.deepEqual(open, { type: "open-thread", botId: "atlas", threadId: "t-atlas" });
  checks.push("exact bot+thread navigation");

  await click("Atlas · Needs you · 2 new · Sonnet");
  await waitFor(`document.body.innerText.includes("Open conversation")`);
  await click("Open conversation");
  await waitFor(`Boolean(document.querySelector('textarea'))`);
  console.error("[hud-e2e] conversation open");
  const compact = await text();
  assert.match(compact, /Quarterly report/);
  assert.match(compact, /Summarize the quarter\./);
  assert.match(compact, /The outline is ready\./);
  assert.equal(await js(`Boolean(document.querySelector('[data-transcript-row][data-transcript-surface="hud"]'))`), true);
  assert.equal(await js(`Boolean(document.querySelector('[data-transcript-text="bot"]'))`), true);
  const toolCard = await js(`document.querySelector('[data-testid="tool-activity"]')?.textContent ?? ""`);
  assert.match(toolCard, /Run a command/);
  assert.match(toolCard, /pnpm test/);
  assert.match(await js(`document.querySelector('[data-testid="tool-activity"]')?.textContent ?? ""`), /42 passed/);
  assert.equal(await js(`Boolean(document.querySelector('[data-hud-presence] .turn-presence'))`), true);
  const presenceLine = await js(`document.querySelector('[data-turn-status]')?.textContent ?? ""`);
  assert.match(presenceLine, /Working/);
  assert.match(presenceLine, /Reading the sources/);
  checks.push("compact conversation draws the app's row, tool card and working line");
  assert.equal(await js(`Boolean(document.querySelector('[data-tour="model"]')?.disabled)`), true);
  const beforeReply = intents.filter((intent) => intent.type === "reply").length;
  await js(`(() => {
    const field = document.querySelector("textarea");
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    setter.call(field, "Keep the outline short.");
    field.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  await click("Send message");
  const sendDeadline = Date.now() + 3_000;
  while (intents.filter((intent) => intent.type === "reply").length <= beforeReply && Date.now() < sendDeadline) {
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  const reply = intents.filter((intent) => intent.type === "reply").at(-1);
  assert.equal(intents.filter((intent) => intent.type === "reply").length, beforeReply + 1);
  assert.equal(reply.botId, "atlas");
  assert.equal(reply.threadId, "t-atlas-2");
  assert.match(reply.text, /Keep the outline short/);
  checks.push("conversation render, composer send and busy-model block");

  console.error("[hud-e2e] conversation checked");
  mkdirSync(join(ROOT, "tmp"), { recursive: true });
  // A hidden window keeps its last painted frame; show it off-screen for one paint so the shot is the live panel.
  win.setPosition(-4000, -4000);
  win.showInactive();
  await new Promise((resolve) => setTimeout(resolve, 500));
  const screenshot = await win.webContents.capturePage();
  win.hide();
  writeFileSync(join(ROOT, "tmp", "hud-chat-e2e.png"), screenshot.toPNG());
  assert.ok(screenshot.getSize().width > 0 && screenshot.getSize().height > 0);
  checks.push("screenshot of the compact conversation");

  const blocked = consoleErrors.filter((message) => /Content Security Policy|Refused to|unsafe-eval/i.test(message));
  assert.deepEqual(blocked, []);
  checks.push("HUD loads without CSP violations");

  console.log(JSON.stringify({ ok: true, checks, intents, consoleErrors }, null, 2));
  hud.destroy();
  server.close();
  rmSync(temp, { recursive: true, force: true });
  app.exit(0);
}

app.whenReady().then(main).catch(async (error) => {
  console.error(error?.stack ?? error);
  try { rmSync(temp, { recursive: true, force: true }); } catch {}
  app.exit(1);
});
