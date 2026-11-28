import { AlertTriangle, AtSign, CheckCircle2, CircleHelp, Clock, HandHelping, Info, LogIn, Newspaper, RotateCcw, Wallet, type LucideIcon } from "lucide-react";

import type { LocaleKey } from "@/locales";
import type { NotifyKind } from "../../shared/notification";

/** The icon and status label the app uses for each notification kind; shared without importing the store. */
export const KIND_LOOK: Record<NotifyKind, { Icon: LucideIcon; className: string; status: LocaleKey }> = {
  done: { Icon: CheckCircle2, className: "text-success", status: "notifications.status.done" },
  "delegation-settled": { Icon: CheckCircle2, className: "text-success", status: "notifications.status.done" },
  approval: { Icon: HandHelping, className: "text-warning", status: "notifications.status.approval" },
  question: { Icon: CircleHelp, className: "text-warning", status: "notifications.status.question" },
  "sign-in": { Icon: LogIn, className: "text-warning", status: "notifications.status.signIn" },
  mention: { Icon: AtSign, className: "text-accent", status: "notifications.status.mention" },
  incident: { Icon: AlertTriangle, className: "text-danger", status: "notifications.status.incident" },
  "turn-failed": { Icon: AlertTriangle, className: "text-danger", status: "notifications.status.failed" },
  "routine-failed": { Icon: AlertTriangle, className: "text-danger", status: "notifications.status.failed" },
  "routine-deferred": { Icon: RotateCcw, className: "text-accent", status: "notifications.status.deferred" },
  spend: { Icon: Wallet, className: "text-accent", status: "notifications.status.spend" },
  brief: { Icon: Newspaper, className: "text-accent", status: "notifications.status.brief" },
  wait: { Icon: CheckCircle2, className: "text-success", status: "notifications.status.done" },
  notice: { Icon: Info, className: "text-accent", status: "notifications.status.notice" },
  "workflow-waiting": { Icon: Clock, className: "text-warning", status: "notifications.status.workflowWaiting" },
};
