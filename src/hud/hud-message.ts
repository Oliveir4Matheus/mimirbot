import type { Message } from "@/state/store";

import type { HudMessage } from "../../shared/bot-hud";

/** The projection back into the row shape the app's own components read. */
export function hudChatMessage(message: HudMessage): Message {
  return {
    id: message.id,
    role: message.role,
    kind: message.kind as Message["kind"],
    at: message.at,
    ...(message.text ? { text: message.text } : {}),
    ...(message.tool ? { tool: message.tool } : {}),
  };
}
