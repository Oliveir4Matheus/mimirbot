import type { CSSProperties, ReactNode } from "react";

import { cn } from "@/lib/cn";
import type { MentionPeer, MentionPerson } from "@/lib/mentions";
import { ChatMarkdown, type DeliveredFiles } from "./ChatMarkdown";
import { MESSAGE_ROW } from "./MessageActions";
import { ThreadRefText } from "./ThreadRefs";

/** One line of a transcript. The app's chat and the HUD draw the same row, bubble included, so a change here reaches
 * both. `surface` says which window drew it, never what it looks like. */
export function TranscriptRow({
  side,
  surface,
  actions,
  timestamp,
  timestampClassName,
  bubbleClassName,
  bubbleStyle,
  title,
  above,
  below,
  children,
  className,
}: {
  side: "user" | "bot";
  surface: "app" | "hud";
  actions?: ReactNode;
  timestamp: ReactNode;
  timestampClassName?: string;
  bubbleClassName?: string;
  bubbleStyle?: CSSProperties;
  title?: string;
  above?: ReactNode;
  below?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const user = side === "user";
  return (
    <div
      {...{ [MESSAGE_ROW]: "" }}
      data-transcript-row=""
      data-transcript-surface={surface}
      className={cn("group flex w-full flex-col", user ? "items-end" : "items-start", className)}
    >
      {above}
      <div className={cn("flex w-full items-center gap-1.5", user ? "justify-end" : "justify-start")}>
        {user && actions}
        <div data-chat-bubble className={bubbleClassName} style={bubbleStyle} title={title}>
          {children}
        </div>
        {!user && actions}
        <span className={timestampClassName}>{timestamp}</span>
      </div>
      {below}
    </div>
  );
}

/** A bot reply's text, drawn the same in the app's chat and the HUD. */
export function BotText({
  text,
  botId,
  threadId,
  messageId,
  mentionPeers,
  mentionPerson,
  delivered,
  attachedFiles,
}: {
  text: string;
  botId: string;
  threadId: string;
  messageId: string;
  mentionPeers?: readonly MentionPeer[];
  mentionPerson?: MentionPerson;
  delivered?: DeliveredFiles;
  attachedFiles?: readonly string[];
}) {
  return (
    <div
      data-transcript-text="bot"
      data-citation-source={messageId}
      data-citation-owner-type="bot"
      data-citation-owner={botId}
      data-citation-thread={threadId}
    >
      <ChatMarkdown
        text={text}
        mentionPeers={mentionPeers}
        mentionPerson={mentionPerson}
        message={{ threadId, messageId }}
        delivered={delivered}
        attachedFiles={attachedFiles}
      />
    </div>
  );
}

/** A person's text, drawn the same in the app's chat and the HUD. */
export function UserText({
  text,
  botId,
  threadId,
  messageId,
  mentionPeers,
  className,
}: {
  text: string;
  botId: string;
  threadId: string;
  messageId: string;
  mentionPeers?: readonly MentionPeer[];
  className?: string;
}) {
  return (
    <div
      className={cn("chat-text", className)}
      data-transcript-text="user"
      data-citation-source={messageId}
      data-citation-owner-type="bot"
      data-citation-owner={botId}
      data-citation-thread={threadId}
    >
      <ThreadRefText text={text} peers={mentionPeers} />
    </div>
  );
}
