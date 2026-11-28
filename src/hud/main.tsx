import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { applySkin, readSkin } from "@/lib/skins";
import { applyFont, readFont } from "@/lib/fonts";
import { setLocale } from "@/lib/i18n";
import { HudApp } from "./HudApp";
import "../styles.css";

applySkin(readSkin());
applyFont(readFont());
setLocale(globalThis.navigator?.language);
if ((window.ogbHud as { softwareRendering?: boolean } | undefined)?.softwareRendering === true) {
  document.documentElement.dataset.softwareRendering = "";
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <HudApp />
  </StrictMode>,
);
