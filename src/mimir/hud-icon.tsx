import type { ReactNode } from "react";

function Glyph({ children, strokeWidth = 1.65 }: { children: ReactNode; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

/** The rail's HUD glyph, shared by the app's rail button and the HUD's own "open the app" button. */
export function HudRailGlyph() {
  return (
    <Glyph>
      <rect x="2.8" y="4.2" width="18.4" height="15.6" rx="2.4" />
      <path d="M15.4 4.6v14.8M18.2 8.2h.01M18.2 12h.01M18.2 15.8h.01" />
    </Glyph>
  );
}
