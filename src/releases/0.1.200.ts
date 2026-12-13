import type { Release } from "@/lib/release-notes";

const release: Release = {
  version: "0.1.200",
  date: "2026-12-13",
  notes: {
    en: {
      lead: "The Bot HUD now disappears when its maximize button brings the app back.",
      features: [],
      fixes: [
        "The HUD's Maximize the app button hides the HUD after restoring the main window, instead of leaving it on screen.",
      ],
    },
    "pt-br": {
      lead: "O HUD dos bots agora some quando o botão de maximizar traz o app de volta.",
      features: [],
      fixes: [
        "O botão Maximizar o app do HUD agora esconde o HUD depois de restaurar a janela principal, em vez de deixá-lo na tela.",
      ],
    },
  },
};

export default release;
