import type { Release } from "@/lib/release-notes";

const release: Release = {
  version: "0.1.210",
  date: "2026-12-26",
  notes: {
    en: {
      lead: "Fixes creating a project with the new step-by-step wizard and adding a bot to a project that had been auto-archived.",
      features: [],
      fixes: [
        "The New project wizard no longer submits when advancing from the bots step to AGENTS.md; the AGENTS.md step is shown and the chosen file is preserved or created as selected.",
        "Adding a bot to a project whose last member had been removed now reactivates the project so the new instance is active and visible.",
      ],
    },
    "pt-br": {
      lead: "Corrige a criação de projeto pelo novo assistente passo a passo e a adição de bot a um projeto que tinha sido arquivado automaticamente.",
      features: [],
      fixes: [
        "O assistente de Novo projeto não envia mais o formulário ao avançar do passo de bots para o AGENTS.md; o passo do AGENTS.md aparece e o arquivo escolhido é preservado ou criado conforme a seleção.",
        "Adicionar um bot a um projeto cujo último membro tinha sido removido agora reativa o projeto, deixando a nova instância ativa e visível.",
      ],
    },
  },
};

export default release;
