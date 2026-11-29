// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { HudBot, HudSnapshot } from "../../shared/bot-hud";
import { HudBotDock } from "./HudBotDock";

vi.mock("@/components/Avatar", () => ({ BotAvatar: () => null }));
vi.mock("@/components/BotModelBadge", () => ({ BotModelBadge: () => null, botModel: () => null }));

const now = Date.now();

function bot(overrides: Partial<HudBot> = {}): HudBot {
  return {
    id: "atlas", threadId: "t0", name: "Atlas", title: "Research", color: "blue",
    modelSelection: { instanceId: "claude", model: "sonnet" },
    unread: false, unreadNotifications: 0, delivered: true, running: [],
    ...overrides,
  };
}

function snapshot(overrides: Partial<HudSnapshot> = {}): HudSnapshot {
  const threads: HudSnapshot["threads"] = {};
  for (let index = 0; index < 23; index += 1) {
    threads[`t${index}`] = { threadId: `t${index}`, botId: "atlas", title: `Chat ${index}`, createdAt: now - index * 1_000 };
  }  return {
    v: 1, seq: 1, at: now, locale: "en", skin: "midnight", visible: true, authority: true,
    prefs: { monitor: "primary", startWithApp: false, autoHide: "off", shortcut: "CommandOrControl+Alt+M", botLimit: 6, botIds: null, muted: false },
    platform: { session: "wayland", edgePinned: true },
    capture: { available: true },
    bots: [bot()],
    notifications: [],
    threads,
    instances: [],
    ...overrides,
  };
}

let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLDivElement;
const openConversation = vi.fn();
const newChat = vi.fn();

async function render(value: HudSnapshot = snapshot()) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <HudBotDock
        bot={value.bots[0]!}
        snapshot={value}
        onClose={() => {}}
        onOpenDetail={() => {}}
        onOpenConversation={openConversation}
        onOpenAppThread={() => {}}
        onNewChat={newChat}
      />,
    );
  });
}

const rows = () => [...host.querySelectorAll("[data-hud-recent] [role=listitem] button")].map((node) => node.textContent ?? "");
const label = () => host.querySelector("[data-hud-recent] [data-conversations-pages]")?.textContent ?? "";
const click = (node: Element | null | undefined) => act(() => { (node as HTMLElement).click(); });

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  openConversation.mockClear();
  newChat.mockClear();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host.remove();
});

describe("HUD dock conversations", () => {
  it("pages the conversations ten at a time with the app's pager", async () => {
    await render();
    expect(rows()).toHaveLength(10);
    expect(rows()[0]).toBe("Chat 0");
    expect(label()).toContain("Page 1 of 3");
    expect(host.querySelector("[data-conversations-prev]")!.hasAttribute("disabled")).toBe(true);

    click(host.querySelector("[data-conversations-next]"));
    expect(rows()[0]).toBe("Chat 10");
    expect(label()).toContain("Page 2 of 3");

    click(host.querySelector("[data-conversations-next]"));
    expect(rows()).toHaveLength(3);
    expect(label()).toContain("Page 3 of 3");
    expect(host.querySelector("[data-conversations-next]")!.hasAttribute("disabled")).toBe(true);
  });

  it("searches every page and returns to the first", async () => {
    await render();
    click(host.querySelector("[data-conversations-search]"));
    const input = host.querySelector<HTMLInputElement>("[data-conversations-query]")!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
      setter.call(input, "Chat 21");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(rows()).toEqual(["Chat 21"]);
    expect(host.querySelector("[data-conversations-pages]")).toBeNull();
  });

  it("opens the new chat from the same plus button the bot panel uses", async () => {
    await render();
    click(host.querySelector("[data-conversations-new]"));
    expect(newChat).toHaveBeenCalledWith("atlas");
  });

  it("opens the picked conversation", async () => {
    await render();
    click(host.querySelectorAll("[data-hud-recent] [role=listitem] button")[1]);
    expect(openConversation).toHaveBeenCalledWith("t1");
  });

  it("keeps the app's order: pinned first, then the newest", async () => {
    const value = snapshot();
    value.threads.t22 = { ...value.threads.t22!, pinned: true };
    await render(value);
    expect(rows()[0]).toBe("Chat 22");
  });
});
