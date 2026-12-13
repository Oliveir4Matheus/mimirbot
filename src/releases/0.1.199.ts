import type { Release } from "@/lib/release-notes";

const release: Release = {
  version: "0.1.199",
  date: "2026-12-13",
  notes: {
    en: {
      lead: "Every automation run now reports in a chat of its own; workflow steps already do.",
      features: [
        {
          title: "A new chat for every automation run",
          body: "Scheduled and manual automation runs no longer collect in the bot's main thread. Each run gets its own new chat with the report, and Post results to now defaults to A new chat each run. Pick a chat there to keep one destination. The daily brief and a limit-reset continuation keep the chat they belong to.",
        },
        {
          title: "Workflow steps keep their own chats",
          body: "Workflow steps already started in a new chat for each step. This release keeps that behavior while automations follow the same rule.",
        },
      ],
      fixes: [],
    },
    "pt-br": {
      lead: "Cada execução de automação agora reporta em um chat próprio; os passos de workflow já faziam isso.",
      features: [
        {
          title: "Um novo chat para cada execução de automação",
          body: "Execuções agendadas e manuais não se acumulam mais na conversa principal do bot. Cada execução ganha um chat novo com o relatório, e Publicar resultados em agora vem com Um novo chat a cada execução. Escolha um chat para manter um destino fixo. O resumo diário e a continuação após limite mantêm o chat a que pertencem.",
        },
        {
          title: "Passos de workflow mantêm chats próprios",
          body: "Os passos de workflow já começavam em um chat novo por passo. Esta versão mantém esse comportamento e leva as automações para a mesma regra.",
        },
      ],
      fixes: [],
    },
  },
};

export default release;
