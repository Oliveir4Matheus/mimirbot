import type { Message } from "@/state/store";
import { isStatusActivity } from "@/lib/activity-runs";
import { failedTurnCause } from "@/lib/failed-turn";
import { plainErrorLine } from "@/lib/plain-error";
import type { Place } from "@/lib/place";
import { ErrorBanner } from "./ErrorBanner";
import { StatusActivityLine } from "./StatusActivityLine";
import { ToolActivity } from "./ToolActivity";

/** One row of an activity as the projection can draw it: the app's tool card, its status line, or its failed-turn
 * banner. The app's own chat adds retry, sign-in and setup actions around these when it has the state to offer them. */
export function ActivityRow({
  message,
  live = false,
  place = null,
}: {
  message: Message;
  live?: boolean;
  place?: Place | null;
}) {
  const tool = message.tool;
  if (!tool) return null;
  if (isStatusActivity(message)) return <StatusActivityLine message={message} />;
  const cause = failedTurnCause(tool.name);
  if (cause !== null) return <ErrorBanner message={plainErrorLine(cause) ?? cause} />;
  return <ToolActivity tool={tool} live={live} place={place} />;
}
