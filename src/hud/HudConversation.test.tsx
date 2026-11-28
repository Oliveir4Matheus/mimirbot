// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { HudSnapshot, HudThreadTail } from "../../shared/bot-hud";
import { HudConversation } from "./HudConversation";

vi.mock("@/components/Avatar", () => ({ BotAvatar: () => null }));

const now = Date.now();
const snapshot: HudSnapshot = {
  v: 1, seq: 1, at: now, locale: "en", skin: "midnight", visible: true, authority: true,
  prefs: { monitor: "primary", startWithApp: false, autoHide: "off", shortcut: "CommandOrControl+Alt+M", botLimit: 6, botIds: null, muted: false },
  platform: { os: "linux", session: "x11", edgePinned: true },
  capture: { available: true, wayland: false },
  bots: [{ id: "atlas", threadId: "t-atlas", name: "Atlas", title: "Research", color: "blue", modelSelection: { instanceId: "claude", model: "sonnet" }, busy: false, unread: false, unreadNotifications: 0, delivered: false, running: [] }],
  notifications: [],
  threads: { "t-atlas": { threadId: "t-atlas", botId: "atlas", title: "Quarterly report", modelSelection: { instanceId: "claude", model: "sonnet" } } },
  instances: [{ instanceId: "claude", driverKind: "claude", displayName: "Claude", snapshot: { state: "available" }, models: { default: "sonnet", options: [{ id: "sonnet", label: "Sonnet" }] } }],
};
const tail: HudThreadTail = {
  threadId: "t-atlas", botId: "atlas", title: "Quarterly report", hasMore: false, at: now,
  messages: [{ id: "m1", role: "user", kind: "text", text: "Summarize the quarter.", at: now - 1000 }, { id: "m2", role: "bot", kind: "text", text: "The outline is ready.", at: now }],
};

let root: ReturnType<typeof createRoot> | null = null;
afterEach(async () => { await act(async () => root?.unmount()); root = null; });

describe("HudConversation", () => {
  it("renders the tail and sends one reply intent", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    const onIntent = vi.fn();
    await act(async () => {
      root!.render(<HudConversation bot={snapshot.bots[0]!} threadId="t-atlas" snapshot={snapshot} tail={tail} capture={null} onCaptureUsed={() => {}} onClose={() => {}} onOpenApp={() => {}} onIntent={onIntent} onCapture={() => {}} onNotice={() => {}} />);
    });
    expect(host.textContent).toContain("Summarize the quarter.");
    expect(host.textContent).toContain("The outline is ready.");
    const field = host.querySelector("textarea")!;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(field, "Keep it short.");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const send = host.querySelector<HTMLButtonElement>('button[aria-label="Send message"]')!;
    await act(async () => { send.click(); });
    expect(onIntent).toHaveBeenCalledWith(expect.objectContaining({ type: "reply", botId: "atlas", threadId: "t-atlas", text: "Keep it short." }));
  });

  it("attaches a screenshot preview before anything is sent", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    const onIntent = vi.fn();
    const onCaptureUsed = vi.fn();
    await act(async () => {
      root!.render(<HudConversation bot={snapshot.bots[0]!} threadId="t-atlas" snapshot={snapshot} tail={tail} capture={{ dataUrl: "data:image/png;base64,AAAA", width: 10, height: 10, displayName: "Screen", mode: "area" }} onCaptureUsed={onCaptureUsed} onClose={() => {}} onOpenApp={() => {}} onIntent={onIntent} onCapture={() => {}} onNotice={() => {}} />);
    });
    expect(onCaptureUsed).toHaveBeenCalled();
    expect(host.textContent).toContain("10 × 10");
    expect(onIntent).not.toHaveBeenCalled();
  });
});
