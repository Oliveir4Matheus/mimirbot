import type { Release } from "@/lib/release-notes";

const release: Release = {
  version: "0.1.197",
  date: "2026-12-13",
  notes: {
    en: {
      lead: "Computer use moves to Cua Driver 0.63.3, and the Bot HUD can bring the app back with one click.",
      features: [
        {
          title: "Maximize from the HUD",
          body: "The rail under All bots now has a Maximize the app button, with the same window glyph the app uses for the HUD. It restores the main window and closes the HUD panel you were in.",
        },
        {
          title: "Cua Driver 0.63.3",
          body: "The bundled desktop driver and SDK move to 0.63.3 on macOS, Windows and Linux. The Local VM and VPS desktops use the 0.58.1 wheel. The first use after this update rebuilds the desktop image once, which usually takes a few minutes.",
        },
      ],
      fixes: [
        "Bots no longer see the driver's unreviewed batch runners or virtual-display tools, and saved steps accept the tree revision newer drivers send.",
      ],
    },
    "pt-br": {
      lead: "O uso do computador passa para o Cua Driver 0.63.3, e o HUD dos bots pode trazer o app de volta com um clique.",
      features: [
        {
          title: "Maximizar a partir do HUD",
          body: "O rail abaixo de Todos os bots agora tem um botão Maximizar o app, com o mesmo ícone de janela que o app usa para o HUD. Ele restaura a janela principal e fecha o painel do HUD em que você estava.",
        },
        {
          title: "Cua Driver 0.63.3",
          body: "O driver e o SDK incluídos passam para a 0.63.3 no macOS, Windows e Linux. Os desktops da VM Local e da VPS usam o wheel 0.58.1. O primeiro uso depois desta atualização reconstrói a imagem do desktop uma vez, o que costuma levar alguns minutos.",
        },
      ],
      fixes: [
        "Os bots não veem mais os executores em lote nem as ferramentas de display virtual ainda não revisadas do driver, e os passos salvos aceitam a revisão de árvore que os drivers novos enviam.",
      ],
    },
  },
};

export default release;
