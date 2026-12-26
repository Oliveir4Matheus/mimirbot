import type { Release } from "@/lib/release-notes";

const release: Release = {
  version: "0.1.212",
  date: "2026-12-26",
  notes: {
    en: {
      lead: "The Projects and Conversations sidebars regain the collapse control.",
      features: [],
      fixes: [
        "The sidebar in Projects and Conversations now has the same edge toggle as Bots, so it can be collapsed to a handle and expanded again.",
      ],
    },
    "pt-br": {
      lead: "As barras laterais de Projetos e Conversas recuperam o controle de recolher.",
      features: [],
      fixes: [
        "A barra lateral de Projetos e Conversas agora tem o mesmo botão de borda da tela de Bots, podendo ser recolhida até um handle e expandida de novo.",
      ],
    },
  },
};

export default release;
