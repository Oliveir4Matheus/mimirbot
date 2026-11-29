// End-to-end on the fakes: a scripted bot shows a page inline, and its Share publishes it on this computer with no
// MimirBot account. The page is written under the fixture's data directory, served by its own loopback listener, listed
// in Published apps, and taken down for good. No external service and no model is reached.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { launchVerificationServer, runControlOmb } from "../scripts/control-omb.ts";

let fixture: Awaited<ReturnType<typeof launchVerificationServer>>;
const PAGE = "<!doctype html><h1>Bake sale</h1><p>Saturday</p>";

beforeAll(async () => {
  fixture = await launchVerificationServer({ ...process.env }, undefined, undefined, undefined, undefined, { scripted: true });
}, 90_000);
afterAll(async () => { await fixture?.close(); });

it("shares a bot's page on this computer without an account, lists it, and takes it down", async () => {
  const cli = (...args: string[]) => runControlOmb(args, { env: { OPENMAUSBOT_URL: fixture.info.url } }) as Promise<any>;
  const api = async (path: string, init: RequestInit = {}) => {
    const response = await fetch(`${fixture.info.url}${path}`, { ...init, headers: { "content-type": "application/json" } });
    return { status: response.status, body: await response.json() as any };
  };
  const planPath = join(fixture.info.dataDir, "room-plan.json");
  const evidence = (botId: string) => (existsSync(`${planPath}.evidence.jsonl`) ? readFileSync(`${planPath}.evidence.jsonl`, "utf8").trim().split("\n").filter(Boolean) : [])
    .map((line) => JSON.parse(line)).filter((entry: any) => entry.botId === botId);
  const turn = async (bot: any, steps: unknown[]) => {
    writeFileSync(planPath, JSON.stringify({ [bot.id]: { steps, reply: "Done." } }));
    await cli("send", "--bot", bot.id, "--task", bot.activeTaskId, "--text", "Show me the bake sale page.");
    expect((await cli("wait", "--bot", bot.id, "--task", bot.activeTaskId, "--timeout", "30")).status).toBe("settled");
    return evidence(bot.id).at(-1).evidence.filter((entry: any) => entry.step).map((entry: any) => entry.response.result.content[0].text as string);
  };

  const baker = (await cli("new-bot", "--name", "Baker")).bot;
  const [shown] = await turn(baker, [{ tool: "show_html", arguments: { html: PAGE, title: "Bake sale" } }]);
  const appId = /^Shown as app ([\w-]+)\./.exec(shown!)?.[1];
  expect(appId, shown).toBeTruthy();

  // The page card's Share, the same route PageToolbar calls.
  const shared = await api(`/api/threads/${baker.activeTaskId}/messages/${appId}/app/publish`, { method: "POST", body: JSON.stringify({ rev: 0 }) });
  expect(shared.status).toBe(200);
  expect(shared.body.card).toMatchObject({ state: "live", title: "Bake sale", local: true });
  expect(shared.body.card.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/[a-z0-9]{32}\/$/);
  const { pageId, url } = shared.body.card as { pageId: string; url: string };

  const page = await fetch(url);
  expect(page.status).toBe(200);
  expect(page.headers.get("content-type")).toBe("text/html; charset=utf-8");
  expect(await page.text()).toContain("<h1>Bake sale</h1>");
  expect(existsSync(join(fixture.info.dataDir, "published-pages", pageId, "index.html"))).toBe(true);

  const listed = (await api("/api/published-apps")).body.apps as any[];
  expect(listed).toEqual([expect.objectContaining({ id: pageId, title: "Bake sale", url, bot: { id: baker.id, name: "Baker" } })]);
  const rows = (await api(`/api/threads/${baker.activeTaskId}/messages?limit=50`)).body.messages as any[];
  expect(rows.find((message) => message.id === appId)?.publishedPage).toMatchObject({ state: "live", pageId, url, local: true });

  expect((await api(`/api/published-pages/${pageId}/unpublish`, { method: "POST", body: "{}" })).body).toMatchObject({ ok: true, card: { state: "unpublished" } });
  expect((await fetch(url)).status).toBe(404);
  expect(existsSync(join(fixture.info.dataDir, "published-pages", pageId))).toBe(false);
  expect((await api("/api/published-apps")).body.apps).toEqual([]);
}, 120_000);
