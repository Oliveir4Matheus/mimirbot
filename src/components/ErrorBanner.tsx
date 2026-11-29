import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";

import { t } from "@/lib/i18n";

/** The danger bubble a failed turn draws; the app adds recovery actions below it, the HUD shows the line alone. */
export function ErrorBanner({
  message,
  headline: plainHeadline,
  detailLabel,
  children,
}: {
  message: string;
  headline?: string;
  detailLabel?: string;
  children?: ReactNode;
}) {
  const headline = plainHeadline ?? message;
  return (
    <div className="flex justify-start">
      <div className="w-fit max-w-[min(var(--chat-bubble-max),var(--chat-bubble-pct))] rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-[13.5px] text-danger">
        <div className="flex items-start gap-2">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <span className="min-w-0 break-words">{headline}</span>
        </div>
        {headline !== message && (
          <details className="mt-2 text-[12px] text-ink-secondary">
            <summary className="cursor-pointer">{detailLabel ?? t("chat.error.details")}</summary>
            <p className="mt-1 break-words">{message}</p>
          </details>
        )}
        {children}
      </div>
    </div>
  );
}
