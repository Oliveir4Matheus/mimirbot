// @vitest-environment happy-dom
// The app's chat and the HUD must draw one transcript: the same row, the same tool card, the same text leaves.
import { act, createElement, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Bot, InstanceInfo, Message } from "@/state/store";
import type { HudSnapshot, HudThreadTail } from "../../shared/bot-hud";
import type { ApprovalModeSelector } from "./ApprovalModeSelector";
import type { ModelPicker } from "./ModelPicker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const dispatch = vi.hoisted(() => vi.fn());
vi.mock("@/state/store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/store")>();
  return { ...original, useStore: () => ({
    state: { ...original.initialState, config: { features: { showToolCalls: true } }, instances: [{ instanceId: "test", driverKind: "claudeAgent", displayName: "Test" } as InstanceInfo] },
    dispatch,
  }) };
});
vi.mock("./DesktopCapabilities", async (importOriginal) => ({
  ...await importOriginal<typeof import("./DesktopCapabilities")>(),
  useDesktopCapabilities: () => ({ capabilities: { dictation: { available: false }, host: { packaged: true, platform: "other" }, localComputer: { available: false, reasonCode: "x", message: "" } }, ready: true }),
}));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/thread-preferences", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/thread-preferences")>(),
  useShowThreads: () => true,
}));
vi.mock("@/lib/interface-mode", () => ({ useAdvancedMode: () => true, setAdvancedMode: vi.fn() }));
vi.mock("./SidebarPopoverMenu", async (importOriginal) => ({
  ...await importOriginal<typeof import("./SidebarPopoverMenu")>(),
  SidebarPopoverMenu: (props: { renderTrigger: (state: { open: boolean }) => unknown }) => props.renderTrigger({ open: false }),
}));
vi.mock("@/lib/cloud-guest", () => ({ useCanWriteIn: () => null, useReactor: () => "user" }));
vi.mock("./CitationUI", async (importOriginal) => ({
  ...await importOriginal<typeof import("./CitationUI")>(),
  CitationSelectionToolbar: () => createElement("span"),
}));
vi.mock("./ModelPicker", () => ({ ModelPicker: (_props: ComponentProps<typeof ModelPicker>) => createElement("span") }));
vi.mock("./ApprovalModeSelector", () => ({ ApprovalModeSelector: (_props: ComponentProps<typeof ApprovalModeSelector>) => createElement("span") }));
vi.mock("@/components/Avatar", () => ({ BotAvatar: () => null }));

const { ChatView } = await import("./ChatView");
const { HudConversation } = await import("@/hud/HudConversation");

const now = Date.UTC(2026, 10, 1, 12, 0, 0);
const messages: Message[] = [
  { id: "u1", role: "user", kind: "text", at: now - 3_000, text: "Summarize the quarter." },
  { id: "a1", role: "bot", kind: "activity", at: now - 2_000, tool: { name: "execute", ok: true, summary: "pnpm test", input: '{"command":"pnpm test"}', output: "42 passed" } },
  { id: "b1", role: "bot", kind: "text", at: now, text: "The outline is ready." },
];

const bot: Bot = {
  id: "atlas", threadId: "t-atlas", name: "Atlas", title: "Quarterly report", description: "", color: "blue",
  notifications: true, unread: false, busy: false, messages,
  modelSelection: { instanceId: "test", model: "sonnet" },
  tasks: [{ threadId: "t-atlas", title: "Quarterly report", createdAt: 1, busy: false, activity: "idle" }],
};

const snapshot: HudSnapshot = {
  v: 1, seq: 1, at: now, locale: "en", skin: "midnight", visible: true, authority: true,
  prefs: { monitor: "primary", startWithApp: false, autoHide: "off", shortcut: "CommandOrControl+Alt+M", botLimit: 6, botIds: null, muted: false },
  platform: { session: "x11", edgePinned: true },
  capture: { available: true },
  bots: [{ id: "atlas", threadId: "t-atlas", name: "Atlas", title: "Quarterly report", color: "blue", modelSelection: { instanceId: "test", model: "sonnet" }, unread: false, unreadNotifications: 0, delivered: false, running: [] }],
  notifications: [],
  threads: { "t-atlas": { threadId: "t-atlas", botId: "atlas", title: "Quarterly report" } },
  instances: [{ instanceId: "test", driverKind: "claudeAgent", displayName: "Test", snapshot: { state: "available" }, models: { default: "sonnet", options: [{ id: "sonnet", label: "Sonnet" }] } }],
};

const tail: HudThreadTail = {
  threadId: "t-atlas", botId: "atlas", title: "Quarterly report", hasMore: false, at: now, presence: { visible: false },
  messages: [
    { id: "u1", role: "user", kind: "text", text: "Summarize the quarter.", at: now - 3_000 },
    { id: "a1", role: "bot", kind: "activity", at: now - 2_000, tool: { name: "execute", ok: true, summary: "pnpm test", input: '{"command":"pnpm test"}', output: "42 passed" } },
    { id: "b1", role: "bot", kind: "text", text: "The outline is ready.", at: now },
  ],
};

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("the transcript the app and the HUD share", () => {
  it("draws the app's own row, tool card and bot text", () => {
    act(() => root.render(createElement(ChatView, { bot })));
    expect(host.querySelector('[data-transcript-row][data-transcript-surface="app"]')).not.toBeNull();
    expect(host.querySelector('[data-transcript-text="bot"]')?.textContent).toContain("The outline is ready.");
    expect(host.querySelector('[data-testid="tool-activity"]')?.textContent).toContain("pnpm test");
  });

  it("draws the same row, tool card and bot text in the HUD", () => {
    act(() => root.render(createElement(HudConversation, {
      bot: snapshot.bots[0]!, threadId: "t-atlas", snapshot, tail, capture: null,
      onCaptureUsed: () => {}, onClose: () => {}, onOpenApp: () => {}, onIntent: () => {}, onCapture: () => {}, onNotice: () => {},
    })));
    expect(host.querySelector('[data-transcript-row][data-transcript-surface="hud"]')).not.toBeNull();
    expect(host.querySelector('[data-transcript-text="bot"]')?.textContent).toContain("The outline is ready.");
    expect(host.querySelector('[data-testid="tool-activity"]')?.textContent).toContain("pnpm test");
  });
});
