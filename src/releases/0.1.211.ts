import type { Release } from "@/lib/release-notes";

const release: Release = {
  version: "0.1.211",
  date: "2026-12-26",
  notes: {
    en: {
      lead: "Project Home becomes an operational dashboard with costs, storage, tasks, routine runs and bots — with the old Home preserved under Context.",
      features: [
        {
          title: "Project Home dashboard",
          body: "The Home now opens on Overview with five KPIs: AI spend, local storage, tasks in progress, completed tasks and routine runs. Switch between the last 7 days, 30 days or all time; storage and open tasks always reflect the current state.",
        },
        {
          title: "Daily bot costs and storage",
          body: "A stacked daily column chart shows real usage-ledger spend per bot, with per-day details and a per-bot breakdown. A storage pie chart breaks local usage into working directory, bot workspaces, history and attachments, and memory and logs, with partial or unavailable states instead of made-up zeros.",
        },
        {
          title: "Tasks, routines and bots",
          body: "Tasks have local status filters and open the existing conversation or task flow. Routine runs show executed, succeeded and failed counts with recent runs. The bot list spans the full width with chief, status, individual cost and open task counts.",
        },
        {
          title: "Context tab",
          body: "The previous Home content — working directory, chief, AGENTS.md, shared memory, roster, folders, rooms, workflows, routines and conversations — lives in the Context tab, with the same layouts for a project and for General.",
        },
      ],
      fixes: [],
    },
    "pt-br": {
      lead: "A Home do projeto vira um dashboard operacional com custos, armazenamento, tarefas, execuções de rotinas e bots — e a Home antiga fica preservada em Contexto.",
      features: [
        {
          title: "Dashboard da Home do projeto",
          body: "A Home agora abre em Visão geral com cinco indicadores: gasto com bots, armazenamento local, tarefas em andamento, concluídas e rotinas executadas. Alterne entre últimos 7 dias, 30 dias ou todo o período; armazenamento e pendências abertas sempre refletem o estado atual.",
        },
        {
          title: "Custos diários e armazenamento",
          body: "Um gráfico de colunas diárias empilhadas mostra o gasto real do ledger de uso por bot, com detalhes por dia e por bot. Uma pizza de armazenamento divide o uso local entre diretório de trabalho, workspaces dos bots, histórico e anexos, e memória e logs, com estados parciais ou indisponíveis em vez de zeros inventados.",
        },
        {
          title: "Tarefas, rotinas e bots",
          body: "Tarefas têm filtros locais de status e abrem o fluxo existente de conversa ou tarefa. Execuções de rotinas mostram quantidades executadas, sucesso e falhas com as execuções recentes. A lista de bots ocupa a largura integral com chief, estado, custo individual e tarefas em aberto.",
        },
        {
          title: "Aba Contexto",
          body: "O conteúdo anterior da Home — diretório de trabalho, chief, AGENTS.md, memória compartilhada, elenco, pastas, salas, workflows, rotinas e conversas — fica na aba Contexto, com o mesmo layout para projeto e para o Geral.",
        },
      ],
      fixes: [],
    },
  },
};

export default release;
