import type { Release } from "@/lib/release-notes";

const release: Release = {
  version: "0.1.209",
  date: "2026-12-26",
  notes: {
    en: {
      lead: "Projects give bots real working context: a shared folder, AGENTS.md instructions, a project chief and isolated per-project bots.",
      features: [
        {
          title: "Projects with context",
          body: "Projects are now first-class: each has a working folder, AGENTS.md instructions, a required chief, member bots, rooms, workflows and shared memory. A new step-by-step flow creates a project with name, description, folder picker, bots to import and an option to use or recreate AGENTS.md.",
        },
        {
          title: "Bots in several projects",
          body: "The same bot can belong to multiple projects through project-scoped instances that inherit name, avatar, instructions and model live while keeping their own memory, skills, routines, permissions, workspace, history and folders. Conversations in a project never change the original bot's memory.",
        },
        {
          title: "Bots, Projects and Conversations views",
          body: "The sidebar switcher opens Bots, Projects and Conversations. Projects nest Home, Bots and group chats, opening the project's most recent conversation; Conversations lists every thread with project, bot and folder context. Bots keep their original row, model badge and right panel.",
        },
        {
          title: "Safe lifecycle and migration",
          body: "Removing a bot archives its project instance, re-adding offers reuse or a fresh instance, and deleting an original bot asks whether to remove its instances or keep them with a materialized identity. Existing folders stay visual folders and departments migrate to projects with AGENTS.md instructions.",
        },
      ],
      fixes: [],
    },
    "pt-br": {
      lead: "Projetos dão aos bots contexto de verdade: uma pasta compartilhada, instruções no AGENTS.md, um chief e bots isolados por projeto.",
      features: [
        {
          title: "Projetos com contexto",
          body: "Projetos agora são entidades de primeira classe: cada um tem diretório de trabalho, instruções no AGENTS.md, chief obrigatório, bots membros, salas, workflows e memória compartilhada. Um novo fluxo passo a passo cria o projeto com nome, descrição, seletor de pasta, bots para importar e a opção de usar ou recriar o AGENTS.md.",
        },
        {
          title: "O mesmo bot em vários projetos",
          body: "O mesmo bot pode participar de vários projetos por instâncias que herdam nome, avatar, instruções e modelo ao vivo, mas mantêm memória, skills, rotinas, permissões, workspace, histórico e pastas próprios. Conversas de projeto nunca alteram a memória do bot original.",
        },
        {
          title: "Visões de Bots, Projetos e Conversas",
          body: "O seletor na sidebar abre Bots, Projetos e Conversas. Projetos aninha Home, Bots e Chats em grupo, abrindo a conversa mais recente do projeto; Conversas lista todas as threads com projeto, bot e pasta. Bots mantém o container original, o ícone do modelo e o painel direito.",
        },
        {
          title: "Ciclo de vida seguro e migração",
          body: "Remover um bot arquiva a instância no projeto; adicionar de novo oferece reaproveitar ou criar uma nova. Apagar o bot original pergunta se apaga todas as instâncias ou só o original, preservando a identidade das instâncias. Pastas antigas continuam como pastas visuais e departamentos viram projetos com as instruções no AGENTS.md.",
        },
      ],
      fixes: [],
    },
  },
};

export default release;
