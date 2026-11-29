import { statusActivity } from "@/lib/activity-runs";
import { useStore, type Message } from "@/state/store";
import { CancelledTurnRow } from "./CancelledTurnRow";
import { FirstReplyRescueRow } from "./FirstReplyRescueRow";
import { StatusActivityLine } from "./StatusActivityLine";

/** The app's status row: the shared line plus the two follow-ups only the app can act on. */
export function StatusActivityRow({ message }: { message: Message }) {
  const { dispatch } = useStore();
  const status = statusActivity(message);
  if (!status) return null;
  if (status.kind === "stopped") return <CancelledTurnRow name={message.tool?.name} />;
  if (message.tool?.rescue) return <FirstReplyRescueRow rescue={message.tool.rescue} text={status.text} at={message.at} />;
  return (
    <StatusActivityLine
      message={message}
      onOpenSettings={() => dispatch({ type: "toggleAppSettings", open: true, section: "engines" })}
    />
  );
}
