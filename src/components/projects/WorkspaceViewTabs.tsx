import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { useStore } from "@/state/store";

export type WorkspaceViewTab = "bots" | "projects" | "conversations";

const TABS: Array<[WorkspaceViewTab, "sidebar.section.bots" | "projects.title" | "conversations.title"]> = [
  ["bots", "sidebar.section.bots"],
  ["projects", "projects.title"],
  ["conversations", "conversations.title"],
];

export function WorkspaceViewTabs({ active, className }: { active?: WorkspaceViewTab; className?: string }) {
  const { dispatch } = useStore();
  const choose = (tab: WorkspaceViewTab) => {
    if (tab === "bots") dispatch({ type: "showChat" });
    else if (tab === "projects") dispatch({ type: "showProjects" });
    else dispatch({ type: "showConversations" });
  };
  return (
    <div role="tablist" aria-label={t("projects.views")} className={cn("grid grid-cols-3 gap-0.5 rounded-[10px] bg-inset p-0.5", className)}>
      {TABS.map(([id, key]) => (
        <button key={id} type="button" role="tab" aria-selected={active === id} onClick={() => choose(id)}
          className={cn("flex h-7 items-center justify-center rounded-lg text-[12px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
            active === id ? "bg-raised text-ink shadow-[0_1px_2px_rgb(0_0_0/0.10)]" : "text-ink-secondary hover:text-ink")}>
          {t(key)}
        </button>
      ))}
    </div>
  );
}
