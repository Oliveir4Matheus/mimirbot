import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, ArrowUpRight, Camera, Paperclip, Plus, Square, X } from "lucide-react";

import { t } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import type { MentionPeer } from "@/lib/mentions";
import { ActivityRow } from "@/components/ActivityRow";
import { CopyButton, MessageActions, messageActionClass, ReplyAction } from "@/components/MessageActions";
import { MessageBoundary } from "@/components/MessageBoundary";
import { BotText, TranscriptRow, UserText } from "@/components/TranscriptRow";
import { NowCard } from "@/components/NowCardView";
import { TurnPresence } from "@/components/TurnPresence";
import { ComposerAttachments } from "@/components/ComposerAttachments";
import { AttachmentGallery } from "@/components/AttachmentGallery";
import { useComposerDraft } from "@/lib/drafts";
import { sendsMessage, useSendKey, sendKeyLabel } from "@/lib/send-key";
import {
  handoffAttachmentImagePreview,
  clipboardImageFiles,
  clipboardHasImages,
  splitTranscriptAttachments,
  type Attachment,
  type ImageAttachment,
} from "@/lib/composer-attachments";
import type { HudBot, HudCaptureResult, HudIntent, HudMessage, HudSnapshot, HudThreadTail } from "../../shared/bot-hud";
import { hudAvatarBot, hudBotStatusOf, hudStatusKey, hudTime } from "./hud-format";
import { BotAvatar } from "@/components/Avatar";
import { HudModelPicker } from "./HudModelPicker";
import { hudChatMessage } from "./hud-message";

export function HudConversation({
  bot,
  threadId,
  snapshot,
  tail,
  capture,
  onCaptureUsed,
  onClose,
  onOpenApp,
  onIntent,
  onCapture,
  captureAvailable = true,
  captureReason,
  onNotice,
}: {
  bot: HudBot;
  threadId: string;
  snapshot: HudSnapshot;
  tail: HudThreadTail | null;
  captureAvailable?: boolean;
  captureReason?: string;
  capture: HudCaptureResult | null;
  onCaptureUsed: () => void;
  onClose: () => void;
  onOpenApp: () => void;
  onIntent: (intent: HudIntent) => void;
  onCapture: () => void;
  onNotice: (message: string) => void;
}) {
  const status = hudBotStatusOf(bot, snapshot.notifications);
  const threadBusy = snapshot.threads[threadId]?.busy ?? bot.busy === true;
  const draftId = `bot:${bot.id}:${threadId}`;
  const [text, setText, attachments, setAttachments] = useComposerDraft(draftId);
  const [replyTo, setReplyTo] = useState<HudMessage | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [plusOpen, setPlusOpen] = useState(false);
  const plusRef = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const sendKey = useSendKey();
  const listRef = useRef<HTMLDivElement>(null);
  const consumedCapture = useRef<string | null>(null);
  const [stick, setStick] = useState(true);
  const messages = tail?.messages ?? [];
  const presence = tail?.presence;
  const mentionPeers: MentionPeer[] = snapshot.bots
    .filter((candidate) => candidate.id !== bot.id)
    .map((candidate) => ({ name: candidate.name, color: candidate.color }));

  useEffect(() => {
    if (!plusOpen) return;
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && !plusRef.current?.contains(event.target)) setPlusOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setPlusOpen(false); };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", escape);
    return () => { window.removeEventListener("pointerdown", close); window.removeEventListener("keydown", escape); };
  }, [plusOpen]);

  useEffect(() => {
    if (!capture || consumedCapture.current === capture.dataUrl) return;
    consumedCapture.current = capture.dataUrl;
    const id = crypto.randomUUID();
    const path = `hud-${id}.png`;
    handoffAttachmentImagePreview(path, capture.dataUrl);
    const image: ImageAttachment = {
      kind: "image",
      id,
      path,
      name: `screenshot-${capture.displayName.replace(/[^\w.-]+/g, "-")}.png`,
      size: Math.round((capture.dataUrl.length * 3) / 4),
      mime: "image/png",
      previewUrl: capture.dataUrl,
    };
    setAttachments((current) => [...current, image]);
    setNotice(t("hud.capture.attached", { width: capture.width, height: capture.height, name: capture.displayName }));
    onCaptureUsed();
  }, [capture, onCaptureUsed, setAttachments]);

  useLayoutEffect(() => {
    const element = listRef.current;
    if (element && stick) element.scrollTop = element.scrollHeight;
  }, [messages.length, presence?.visible, presence?.phrases?.[0], stick]);

  const uploadImage = async (file: File): Promise<Attachment | null> => {
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
    if (!dataUrl) return null;
    const id = crypto.randomUUID();
    const path = `hud-${id}.png`;
    handoffAttachmentImagePreview(path, dataUrl);
    return {
      kind: "image",
      id,
      path,
      name: file.name || "image.png",
      size: file.size,
      mime: file.type || "image/png",
      previewUrl: dataUrl,
    };
  };

  const send = () => {
    if (!text.trim() && attachments.length === 0) return;
    const images = attachments.filter((attachment): attachment is ImageAttachment => attachment.kind === "image");
    if (images.length !== attachments.length) {
      setNotice(t("hud.composer.imagesOnly"));
      onNotice(t("hud.composer.imagesOnly"));
    }
    const replyAttachments = images.map((attachment) => ({
      name: attachment.name,
      mime: attachment.mime,
      size: attachment.size,
      ...(attachment.path.startsWith("/api/attachments/") ? { path: attachment.path } : {}),
      ...(attachment.previewUrl ? { dataUrl: attachment.previewUrl } : {}),
    }));
    onIntent({
      type: "reply",
      botId: bot.id,
      threadId,
      text: replyTo ? `> ${(replyTo.text ?? "").split("\n").join("\n> ")}\n\n${text}` : text,
      attachments: replyAttachments,
      sendId: crypto.randomUUID(),
    });
    setText("");
    setAttachments([]);
    setReplyTo(null);
    setNotice(null);
  };

  return (
    <section
      data-hud-surface
      aria-label={t("hud.conversation.title", { name: bot.name })}
      className="flex h-full w-[360px] max-w-[calc(100vw-72px)] shrink-0 flex-col overflow-visible border-l border-hairline/40 bg-card/98 shadow-[-12px_0_30px_rgba(0,0,0,0.22)]"
    >
      <header className="flex items-start gap-2 border-b border-hairline/40 px-3 py-2">
        <span aria-hidden="true" className="mt-0.5 shrink-0">
          <BotAvatar bot={hudAvatarBot(bot)} state={status === "working" ? "working" : "happy"} size={28} animated={status === "working"} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <p className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-ink">{bot.name}</p>
            <button
              type="button"
              onClick={onOpenApp}
              aria-label={t("hud.conversation.openApp")}
              title={t("hud.conversation.openApp")}
              className="grid size-7 shrink-0 place-items-center rounded-md text-ink-secondary hover:bg-raised hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
            >
              <ArrowUpRight size={15} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("common.close")}
              title={t("common.close")}
              className="grid size-7 shrink-0 place-items-center rounded-md text-ink-secondary hover:bg-raised hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
            >
              <X size={15} />
            </button>
          </div>
          <div className="mt-0.5 flex items-center gap-2">
            <p className="min-w-0 flex-1 truncate text-[10.5px] text-ink-tertiary">
              {tail?.title ?? (bot.title || bot.name)} · {t(hudStatusKey(status))}
            </p>
            <span className="shrink-0">
              <HudModelPicker
                bot={bot}
                threadId={threadId}
                snapshot={snapshot}
                onIntent={onIntent}
                onOpenApp={onOpenApp}
              />
            </span>
          </div>
        </div>
      </header>

      <div
        ref={listRef}
        onScroll={(event) => {
          const element = event.currentTarget;
          setStick(element.scrollHeight - element.scrollTop - element.clientHeight < 48);
        }}
        className="min-h-0 flex-1 overflow-y-auto px-3 py-2"
        aria-live="polite"
      >
        {messages.length === 0 && <p className="px-1 py-6 text-center text-[12px] text-ink-secondary">{t("hud.conversation.empty")}</p>}
        {messages.map((message) => (
          <HudMessageRow
            key={message.id}
            message={message}
            botId={bot.id}
            threadId={threadId}
            mentionPeers={mentionPeers}
            live={presence?.visible === true}
            onReply={() => { setReplyTo(message); }}
          />
        ))}
        {presence?.visible && (
          <div data-hud-presence className="mt-1">
            <TurnPresence
              avatar={<BotAvatar bot={hudAvatarBot(bot)} state={presence.working ? "working" : "thinking"} size={28} forward={false} lookAround={1} trackPointer={false} />}
              visible={presence.visible}
              phrases={presence.phrases}
              phase={presence.phase}
              seed={`${bot.id}:${threadId}:${presence.since ?? ""}`}
              since={presence.since ?? null}
              size={presence.size}
              hover={presence.hover}
              quiet={presence.quiet}
              card={presence.steps?.length || presence.tail?.length ? <NowCard steps={presence.steps ?? []} tail={presence.tail} /> : undefined}
              cardLabel={t("chat.now.title", { name: bot.name })}
            />
          </div>
        )}
      </div>

      <div className="border-t border-hairline/40 px-2.5 pb-2 pt-1.5">
        {replyTo && (
          <div className="mb-1 flex items-center gap-2 rounded-md bg-raised/60 px-2 py-1 text-[11px] text-ink-secondary">
            <span className="min-w-0 flex-1 truncate">{t("chat.reply")}: {replyTo.text?.slice(0, 80)}</span>
            <button type="button" onClick={() => setReplyTo(null)} aria-label={t("common.close")} className="shrink-0 rounded p-0.5 hover:bg-raised">
              <X size={12} />
            </button>
          </div>
        )}
        <ComposerAttachments
          items={attachments}
          onAdd={(next) => setAttachments((current) => [...current, ...next])}
          onRemove={(id) => setAttachments((current) => current.filter((attachment) => attachment.id !== id))}
          onChangeCitation={() => {}}
          onDisplayInChatBox={() => {}}
          notice={notice}
          onNotice={setNotice}
          uploadImage={uploadImage}
        />
        <div className="flex items-end gap-1 rounded-[22px] border border-hairline/60 bg-panel/95 px-1.5 py-1 shadow-[0_2px_12px_rgba(0,0,0,0.05)] focus-within:border-hairline">
          <div className="relative shrink-0" ref={plusRef}>
            <button
              type="button"
              onClick={() => setPlusOpen((open) => !open)}
              aria-label={t("common.add")}
              aria-expanded={plusOpen}
              title={t("common.add")}
              className="grid size-8 place-items-center rounded-full text-ink-secondary hover:bg-raised hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
            >
              <Plus size={18} />
            </button>
            {plusOpen && (
              <div role="menu" className="absolute bottom-10 left-0 z-50 w-52 overflow-hidden rounded-xl border border-hairline/60 bg-card/98 p-1 shadow-2xl">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setPlusOpen(false); fileInput.current?.click(); }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] text-ink hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
                >
                  <Paperclip size={15} className="text-ink-secondary" /> {t("hud.composer.attach")}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setPlusOpen(false); onCapture(); }}
                  disabled={!captureAvailable}
                  title={captureAvailable ? t("hud.composer.capture") : captureReason}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] text-ink hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Camera size={15} className="text-ink-secondary" /> {t("hud.composer.capture")}
                </button>
              </div>
            )}
          </div>
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              void uploadImage(file).then((attachment) => {
                if (attachment) setAttachments((current) => [...current, attachment]);
              });
            }}
          />
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            onPaste={(event) => {
              const files = clipboardImageFiles(event.clipboardData);
              if (files.length === 0 && !clipboardHasImages(event.clipboardData)) return;
              event.preventDefault();
              for (const file of files) {
                void uploadImage(file).then((attachment) => {
                  if (attachment) setAttachments((current) => [...current, attachment]);
                });
              }
            }}
            onKeyDown={(event) => {
              if (!sendsMessage(event.nativeEvent, sendKey)) return;
              event.preventDefault();
              send();
            }}
            rows={1}
            placeholder={t("composer.placeholder.bot", { name: bot.name })}
            aria-label={t("hud.composer.label", { name: bot.name })}
            className="max-h-32 min-h-9 min-w-0 flex-1 resize-none bg-transparent px-1 py-1.5 text-[13px] leading-5 text-ink placeholder:text-ink-tertiary focus:outline-none"
          />
          {threadBusy ? (
            <button
              type="button"
              onClick={() => onIntent({ type: "interrupt", botId: bot.id, threadId })}
              aria-label={t("chat.stop")}
              title={t("chat.stop")}
              className="grid size-8 shrink-0 place-items-center rounded-full bg-raised text-ink-secondary hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
            >
              <Square size={14} className="fill-current" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={send}
            disabled={!text.trim() && attachments.length === 0}
            aria-label={t("composer.send.message")}
            title={`${t("composer.send.message")} (${sendKeyLabel(sendKey)})`}
            className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-accent-ink hover:brightness-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-40"
          >
            <ArrowUp size={16} />
          </button>
        </div>
      </div>
    </section>
  );
}

function HudMessageRow({
  message,
  botId,
  threadId,
  mentionPeers,
  live,
  onReply,
}: {
  message: HudMessage;
  botId: string;
  threadId: string;
  mentionPeers: readonly MentionPeer[];
  live: boolean;
  onReply: () => void;
}) {
  if (message.kind === "activity") {
    if (!message.tool) return null;
    return (
      <div data-hud-activity className="mb-2 flex w-full justify-start">
        <ActivityRow message={hudChatMessage(message)} live={live && message.tool.ok === undefined} />
      </div>
    );
  }
  const user = message.role === "user";
  const rawText = message.text ?? "";
  const parsed = user ? splitTranscriptAttachments(rawText) : null;
  const text = parsed?.display ?? rawText;
  const images = [
    ...(parsed?.images ?? []),
    ...(message.attachments ?? []).filter((attachment) => attachment.kind === "image").map((attachment) => attachment.path),
  ];
  const files = [
    ...(parsed?.files ?? []),
    ...(message.attachments ?? []).filter((attachment) => attachment.kind === "file").map((attachment) => ({ path: attachment.path, name: attachment.name })),
  ];
  return (
    <TranscriptRow
      side={user ? "user" : "bot"}
      surface="hud"
      className="mb-2"
      actions={
        <MessageActions side={user ? "user" : "bot"}>
          <ReplyAction onReply={onReply} />
          {text ? <CopyButton text={text} className={messageActionClass} /> : null}
        </MessageActions>
      }
      timestamp={hudTime(message.at)}
      timestampClassName="self-end pb-1 text-[11px] tabular-nums text-ink-tertiary opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 touch:opacity-100"
      bubbleClassName={cn(
        "w-fit max-w-[92%] rounded-2xl px-3 py-2 text-[12.5px] leading-relaxed text-ink",
        user ? "whitespace-pre-wrap bg-bubble-user [overflow-wrap:anywhere]" : "bg-card",
      )}
      title={new Date(message.at).toLocaleString()}
    >
      {text ? (
        user ? (
          <UserText text={text} botId={botId} threadId={threadId} messageId={message.id} mentionPeers={mentionPeers} />
        ) : (
          <MessageBoundary fallbackText={text}>
            <BotText text={text} botId={botId} threadId={threadId} messageId={message.id} mentionPeers={mentionPeers} />
          </MessageBoundary>
        )
      ) : null}
      {images.length > 0 && (
        <AttachmentGallery
          images={images}
          files={files}
          message={{ threadId, messageId: message.id }}
          className={text ? "mt-1" : undefined}
        />
      )}
    </TranscriptRow>
  );
}
