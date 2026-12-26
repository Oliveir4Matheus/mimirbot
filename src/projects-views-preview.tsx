// Dev-only preview of the Projects / Bots / Conversations views, served at /projects-views-preview.html.
import { StrictMode, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  Bot,
  Brain,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  CircleHelp,
  Clock,
  Copy,
  Crown,
  Folder,
  FolderKanban,
  FolderOpen,
  GitBranch,
  Globe,
  House,
  Laptop,
  Layers,
  ListChecks,
  MessageSquare,
  MessagesSquare,
  Mic,
  Monitor,
  MoreHorizontal,
  PanelRight,
  Plus,
  Puzzle,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  UsersRound,
  Workflow as WorkflowIcon,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { BotAvatar, InitialsAvatar } from "@/components/Avatar";
import { GlassBar, GlassScrollFrame, GlassScroller } from "@/components/GlassScrollFrame";
import { applyFont, readFont } from "@/lib/fonts";
import { applySkin, readSkin, SKIN_IDS, type SkinId } from "@/lib/skins";
import { cn } from "@/lib/cn";
import type { MausColor } from "@/lib/mascot";
import type { BotBodyId } from "../shared/bot-body";
import "./styles.css";

type View = "bots" | "projects" | "conversations";
type ProjectId = "geral" | "mobiusbot" | "site-empresa";
type Section = "home" | "bots" | "rooms";
type OwnerKind = "original" | "instance";
type ConvFilter = "all" | "free" | "project";
type ProjectFilter = "all" | ProjectId;

type MockBot = {
  id: string;
  name: string;
  title: string;
  color: MausColor;
  mascotBody: BotBodyId;
  model: string;
  folders: string[];
};

type MockMessage = {
  id: string;
  from: "user" | "bot";
  authorId?: string;
  text: string;
  at: string;
};

type MockConversation = {
  id: string;
  title: string;
  botId: string;
  projectId: ProjectId;
  ownerKind: OwnerKind;
  folder?: string;
  updatedAt: string;
  order: number;
  model: string;
  messages: MockMessage[];
};

type ProjectRoom = {
  id: string;
  name: string;
  description: string;
  memberBotIds: string[];
  updatedAt: string;
  order: number;
  messages: MockMessage[];
};

type ProjectInstance = {
  botId: string;
  role: "chief" | "member";
  folders: string[];
};

type ProjectWorkflow = {
  id: string;
  name: string;
  description: string;
  stepCount: number;
};

type ProjectRoutine = {
  id: string;
  name: string;
  schedule: string;
  ownerBotId: string;
};

type MockProject = {
  id: ProjectId;
  name: string;
  emoji: string;
  description: string;
  builtIn?: boolean;
  archived?: boolean;
  cwd?: string;
  agentsMd?: string;
  chiefBotId?: string;
  instances: ProjectInstance[];
  rooms: ProjectRoom[];
  workflows: ProjectWorkflow[];
  routines: ProjectRoutine[];
  sharedMemory: string[];
};

type ProjectMember = {
  botId: string;
  role: "chief" | "member";
  folders: string[];
  original: boolean;
};

const BOTS: MockBot[] = [
  { id: "mimir", name: "Mimir", title: "Coordenação e estratégia", color: "blue", mascotBody: "seixo-compacto", model: "Claude Opus 4.6", folders: ["Trabalho", "Pessoal", "Bugs", "Arquitetura"] },
  { id: "lila", name: "Lila", title: "Design e produto", color: "pink", mascotBody: "seixo-organico", model: "Claude Sonnet 4.6", folders: ["Trabalho", "Pessoal", "Arquitetura"] },
  { id: "atlas", name: "Atlas", title: "Engenharia", color: "green", mascotBody: "drop", model: "GPT-5.2 Codex", folders: ["Trabalho", "Bugs", "Arquitetura"] },
  { id: "nina", name: "Nina", title: "Pesquisa e conteúdo", color: "orange", mascotBody: "squircle", model: "Gemini 2.5 Pro", folders: ["Trabalho", "Pessoal"] },
];

const BOT_BY_ID = new Map(BOTS.map((bot) => [bot.id, bot] as const));

function botOf(id: string): MockBot {
  const bot = BOT_BY_ID.get(id);
  if (!bot) throw new Error(`Unknown bot: ${id}`);
  return bot;
}

function membersOf(project: MockProject): ProjectMember[] {
  if (project.builtIn) {
    return BOTS.map((bot) => ({ botId: bot.id, role: "member", folders: bot.folders, original: true }));
  }
  return project.instances.map((instance) => ({ ...instance, original: false }));
}

function latestConversationFor(conversations: MockConversation[], projectId: ProjectId, botId: string): MockConversation | undefined {
  return conversations
    .filter((conversation) => conversation.projectId === projectId && conversation.botId === botId && conversation.ownerKind === (projectId === "geral" ? "original" : "instance"))
    .sort((a, b) => b.order - a.order)[0];
}

function latestFreeConversation(conversations: MockConversation[], botId: string): MockConversation | undefined {
  return conversations
    .filter((conversation) => conversation.projectId === "geral" && conversation.botId === botId && conversation.ownerKind === "original")
    .sort((a, b) => b.order - a.order)[0];
}

function latestProjectConversation(conversations: MockConversation[], project: MockProject): MockConversation | undefined {
  const ownerKind: OwnerKind = project.builtIn ? "original" : "instance";
  return conversations
    .filter((conversation) => conversation.projectId === project.id && conversation.ownerKind === ownerKind)
    .sort((a, b) => b.order - a.order)[0];
}

function latestRoomFor(project: MockProject): ProjectRoom | undefined {
  return [...project.rooms].sort((a, b) => b.order - a.order)[0];
}

const CONVERSATIONS_INITIAL: MockConversation[] = [
  {
    id: "conv-site-lila",
    title: "Nova landing de contratação",
    botId: "lila",
    projectId: "site-empresa",
    ownerKind: "instance",
    folder: "Trabalho",
    updatedAt: "11:05",
    order: 100,
    model: "Claude Sonnet 4.6",
    messages: [
      { id: "m1", from: "user", text: "Lila, estrutura a nova landing de contratação.", at: "10:52" },
      { id: "m2", from: "bot", authorId: "lila", text: "Vou começar com uma promessa clara, três provas de cultura e um CTA único para vagas abertas.", at: "10:54" },
      { id: "m3", from: "user", text: "Inclui a seção do processo seletivo transparente.", at: "10:58" },
      { id: "m4", from: "bot", authorId: "lila", text: "Sim. Vou puxar os achados da pesquisa da Nina para abrir a seção com dados reais.", at: "11:05" },
    ],
  },
  {
    id: "conv-site-mimir",
    title: "Copy da página inicial",
    botId: "mimir",
    projectId: "site-empresa",
    ownerKind: "instance",
    folder: "Trabalho",
    updatedAt: "10:40",
    order: 97,
    model: "Claude Opus 4.6",
    messages: [
      { id: "m1", from: "user", text: "Mimir, revisa o texto da home do site?", at: "10:20" },
      { id: "m2", from: "bot", authorId: "mimir", text: "Deixei o título mais direto e cortei dois jargões. A proposta de valor ficou em uma frase.", at: "10:24" },
      { id: "m3", from: "user", text: "Mantém o tom institucional, sem parecer anúncio.", at: "10:31" },
      { id: "m4", from: "bot", authorId: "mimir", text: "Ajustado. Também alinhei a chamada final com a página de carreiras.", at: "10:40" },
    ],
  },
  {
    id: "conv-mobius-mimir",
    title: "Plano de entrega do Projetos",
    botId: "mimir",
    projectId: "mobiusbot",
    ownerKind: "instance",
    folder: "Arquitetura",
    updatedAt: "10:15",
    order: 95,
    model: "Claude Opus 4.6",
    messages: [
      { id: "m1", from: "user", text: "Mimir, como você conduz a entrega da visão de Projetos?", at: "09:55" },
      { id: "m2", from: "bot", authorId: "mimir", text: "Começo pela Home: é a página de visão geral do projeto. Depois abro a lista de bots do projeto — sem preview nem notificação — e as salas em grupo.", at: "10:01" },
      { id: "m3", from: "user", text: "E as conversas de projeto?", at: "10:08" },
      { id: "m4", from: "bot", authorId: "mimir", text: "São threads normais do bot no projeto. Aparecem simultaneamente em Projetos › MobiusBot › Bots e em Conversas, com o mesmo id.", at: "10:15" },
    ],
  },
  {
    id: "conv-free-mimir-semana",
    title: "Planejamento da semana",
    botId: "mimir",
    projectId: "geral",
    ownerKind: "original",
    folder: "Trabalho",
    updatedAt: "09:42",
    order: 91,
    model: "Claude Opus 4.6",
    messages: [
      { id: "m1", from: "user", text: "Mimir, qual o foco da semana?", at: "09:30" },
      { id: "m2", from: "bot", authorId: "mimir", text: "Três frentes:\n• Fechar a visão de Projetos (Home, Bots e Chats em grupo).\n• Validar o preview no shell real do app usando o visual padrão do MimirBot.\n• Revisar o isolamento entre projetos antes da implementação.", at: "09:33" },
      { id: "m3", from: "user", text: "Comece pela visão de Projetos. Quero ver a Home como página principal do projeto.", at: "09:38" },
      { id: "m4", from: "bot", authorId: "mimir", text: "Combinado. Vou separar o que é estrutura do projeto (diretório, AGENTS.md, chief, elenco) do que é organização visual (pastas).", at: "09:42" },
    ],
  },
  {
    id: "conv-mobius-lila",
    title: "Ajustes no botão de atualização",
    botId: "lila",
    projectId: "mobiusbot",
    ownerKind: "instance",
    folder: "Trabalho",
    updatedAt: "09:20",
    order: 88,
    model: "Claude Sonnet 4.6",
    messages: [
      { id: "m1", from: "user", text: "Lila, o botão de atualizar ainda parece muito discreto.", at: "09:08" },
      { id: "m2", from: "bot", authorId: "lila", text: "Vou manter o ícone do rail, mas tratar o estado com accent só quando há versão pendente. Sem ruído no restante.", at: "09:14" },
      { id: "m3", from: "user", text: "Boa. Mantém a mesma linguagem do botão de painel do chat.", at: "09:17" },
      { id: "m4", from: "bot", authorId: "lila", text: "Feito: mesmo raio, mesma altura e foco visível igual ao toggle do painel direito.", at: "09:20" },
    ],
  },
  {
    id: "conv-free-lila-marca",
    title: "Ideias para a nova marca",
    botId: "lila",
    projectId: "geral",
    ownerKind: "original",
    folder: "Pessoal",
    updatedAt: "Ontem",
    order: 80,
    model: "Claude Sonnet 4.6",
    messages: [
      { id: "m1", from: "user", text: "Lila, quero uma direção mais limpa para a marca.", at: "16:10" },
      { id: "m2", from: "bot", authorId: "lila", text: "Podemos reduzir a paleta a três tons e deixar o azul só para ações e foco. O restante fica em cinzas neutros, como os tokens do app.", at: "16:15" },
      { id: "m3", from: "user", text: "Gostei. Aplica isso aos cartões dos projetos.", at: "16:20" },
      { id: "m4", from: "bot", authorId: "lila", text: "Sim! Cards em bg-card com hairline de 40% mantêm a hierarquia sem competir com o conteúdo.", at: "16:22" },
    ],
  },
  {
    id: "conv-mobius-atlas",
    title: "Corrigir updater no Linux",
    botId: "atlas",
    projectId: "mobiusbot",
    ownerKind: "instance",
    folder: "Bugs",
    updatedAt: "Ontem",
    order: 78,
    model: "GPT-5.2 Codex",
    messages: [
      { id: "m1", from: "user", text: "Atlas, o AppImage está oferecendo atualização para a mesma versão?", at: "14:05" },
      { id: "m2", from: "bot", authorId: "atlas", text: "Era o feed lendo latest-linux.yml de um build diferente. Agora AppImage e feed saem do mesmo build.", at: "14:12" },
      { id: "m3", from: "user", text: "Adiciona um teste de fumaça para isso.", at: "14:18" },
      { id: "m4", from: "bot", authorId: "atlas", text: "Feito: o smoke de release confere a versão do pacote contra o latest-linux.yml.", at: "14:25" },
    ],
  },
  {
    id: "conv-site-nina",
    title: "Pesquisa com usuários",
    botId: "nina",
    projectId: "site-empresa",
    ownerKind: "instance",
    folder: "Pessoal",
    updatedAt: "Seg",
    order: 70,
    model: "Gemini 2.5 Pro",
    messages: [
      { id: "m1", from: "user", text: "Nina, o que mais pesou na pesquisa com candidatos?", at: "11:30" },
      { id: "m2", from: "bot", authorId: "nina", text: "Transparência sobre etapas e prazos. Quando o site não deixa claro quanto tempo leva o processo, a taxa de desistência aumenta.", at: "11:36" },
      { id: "m3", from: "user", text: "Vou levar isso para a Lila.", at: "11:40" },
      { id: "m4", from: "bot", authorId: "nina", text: "Sugiro transformar em um bloco visual com o passo a passo do processo seletivo.", at: "11:42" },
    ],
  },
  {
    id: "conv-free-atlas-bug",
    title: "Bug no build do Windows",
    botId: "atlas",
    projectId: "geral",
    ownerKind: "original",
    folder: "Bugs",
    updatedAt: "Seg",
    order: 68,
    model: "GPT-5.2 Codex",
    messages: [
      { id: "m1", from: "user", text: "Atlas, o updater do Windows está reportando 'up to date' mesmo com versão nova.", at: "10:10" },
      { id: "m2", from: "bot", authorId: "atlas", text: "Provavelmente o latest.yml não subiu junto com o NSIS. Sem ele o app compara contra um feed antigo.", at: "10:16" },
      { id: "m3", from: "user", text: "Corrige o workflow para publicar depois do Linux?", at: "10:22" },
      { id: "m4", from: "bot", authorId: "atlas", text: "Sim. O fork-release.yml já chama package-win.yml com publish: true; só precisa garantir o mesmo commit e tag.", at: "10:28" },
    ],
  },
  {
    id: "conv-free-mimir-arquitetura",
    title: "Arquitetura do sistema de plugins",
    botId: "mimir",
    projectId: "geral",
    ownerKind: "original",
    folder: "Arquitetura",
    updatedAt: "Sex",
    order: 60,
    model: "Claude Opus 4.6",
    messages: [
      { id: "m1", from: "user", text: "Como você organizaria as pastas visuais dos bots?", at: "17:05" },
      { id: "m2", from: "bot", authorId: "mimir", text: "Pastas continuam sendo organização visual dentro do dono da conversa. Projeto é outra coisa: define diretório, AGENTS.md, chief e elenco.", at: "17:11" },
      { id: "m3", from: "user", text: "Então uma conversa pode ter pasta mas não 'pertencer' a uma pasta?", at: "17:18" },
      { id: "m4", from: "bot", authorId: "mimir", text: "Exato. O projeto da conversa vem do dono (bot original ou bot do projeto); a pasta só agrupa visualmente.", at: "17:23" },
    ],
  },
  {
    id: "conv-free-nina-pesquisa",
    title: "Pesquisa sobre hábitos de trabalho",
    botId: "nina",
    projectId: "geral",
    ownerKind: "original",
    folder: "Trabalho",
    updatedAt: "Qua",
    order: 55,
    model: "Gemini 2.5 Pro",
    messages: [
      { id: "m1", from: "user", text: "Nina, resume os principais achados da pesquisa.", at: "15:02" },
      { id: "m2", from: "bot", authorId: "nina", text: "1) Pessoas alternam entre trabalho e pessoal no mesmo dia.\n2) Contexto de projeto precisa ser explícito para não misturar memória.\n3) Times pequenos querem um chief que coordene sem virar mais um bot para gerenciar.", at: "15:08" },
      { id: "m3", from: "user", text: "Ótimo resumo. Guarda isso na pasta Trabalho.", at: "15:12" },
      { id: "m4", from: "bot", authorId: "nina", text: "Guardado. Deixei separado dos rascunhos pessoais.", at: "15:14" },
    ],
  },
  {
    id: "conv-free-lila-pessoal",
    title: "Rascunho de identidade visual",
    botId: "lila",
    projectId: "geral",
    ownerKind: "original",
    folder: "Pessoal",
    updatedAt: "Ter",
    order: 50,
    model: "Claude Sonnet 4.6",
    messages: [
      { id: "m1", from: "user", text: "Lila, guarda essas referências na pasta Pessoal.", at: "19:30" },
      { id: "m2", from: "bot", authorId: "lila", text: "Guardei. Deixei separado do trabalho da MobiusBot para não misturar com as conversas de projeto.", at: "19:32" },
    ],
  },
];

const PROJECTS_INITIAL: MockProject[] = [
  {
    id: "geral",
    name: "Geral",
    emoji: "🏠",
    description: "Projeto embutido: bots originais, conversas livres, pastas visuais e salas livres.",
    builtIn: true,
    instances: [],
    rooms: [
      {
        id: "room-geral-time",
        name: "Geral do time",
        description: "Assuntos livres entre os bots originais.",
        memberBotIds: ["mimir", "lila", "atlas", "nina"],
        updatedAt: "10:02",
        order: 100,
        messages: [
          { id: "m1", from: "user", text: "Alguém já viu o novo desenho de Projetos?", at: "09:50" },
          { id: "m2", from: "bot", authorId: "mimir", text: "Estou fechando o racional de contexto: projeto define diretório, AGENTS.md e bots do projeto; pasta continua sendo só organização visual.", at: "09:54" },
          { id: "m3", from: "bot", authorId: "lila", text: "E na Home do projeto eu quero o diretório, o AGENTS.md e o elenco de bots logo no topo.", at: "09:58" },
          { id: "m4", from: "bot", authorId: "nina", text: "Na pesquisa, times pediram para ver onde cada bot está atuando sem misturar memória.", at: "10:02" },
        ],
      },
      {
        id: "room-geral-ideias",
        name: "Ideias e rascunhos",
        description: "Conversas leves de exploração e referências.",
        memberBotIds: ["lila", "nina"],
        updatedAt: "Ter",
        order: 80,
        messages: [
          { id: "m1", from: "user", text: "Lila, a linha visual dos cartões ficou boa?", at: "18:10" },
          { id: "m2", from: "bot", authorId: "lila", text: "Ficou. Mantive bg-card com borda hairline/40 e o azul só para ações e foco.", at: "18:12" },
          { id: "m3", from: "bot", authorId: "nina", text: "Concordo. Fica consistente com o visual do MimirBot.", at: "18:15" },
        ],
      },
    ],
    workflows: [
      { id: "wf-geral-resumo", name: "Resumo semanal", description: "Reúne conversas livres e monta o resumo da semana.", stepCount: 3 },
    ],
    routines: [
      { id: "rt-geral-diario", name: "Resumo do dia", schedule: "Todos os dias às 18:00", ownerBotId: "mimir" },
    ],
    sharedMemory: [
      "Bots originais não enxergam os bots dos projetos.",
      "O Projeto Geral não tem chief, cwd nem AGENTS.md.",
      "Conversas livres ficam no Geral e não são copiadas para projetos.",
    ],
  },
  {
    id: "mobiusbot",
    name: "MobiusBot",
    emoji: "🤖",
    description: "App desktop local-first e servidor de agentes. Foco em releases estáveis e na experiência de chat.",
    cwd: "~/workspace/mobiusbot",
    agentsMd: "# MobiusBot\n\nApp local-first para rodar um time de agentes no seu computador.\n\n## Regras do projeto\n- Rode `pnpm test` antes de abrir PR.\n- UI em `src/`, servidor em `server/`, contratos em `shared/`.\n- Nunca publique uma versão sem o `latest*.yml` do mesmo build.",
    chiefBotId: "mimir",
    instances: [
      { botId: "mimir", role: "chief", folders: ["Trabalho", "Arquitetura", "Bugs"] },
      { botId: "lila", role: "member", folders: ["Trabalho", "Arquitetura"] },
      { botId: "atlas", role: "member", folders: ["Trabalho", "Bugs"] },
    ],
    rooms: [
      {
        id: "room-mobius-sprint",
        name: "Sprint atual",
        description: "Coordenação do trabalho da semana e bloqueios.",
        memberBotIds: ["mimir", "lila", "atlas"],
        updatedAt: "09:18",
        order: 100,
        messages: [
          { id: "m1", from: "user", text: "Bom dia, time. O foco da semana é fechar a visão de Projetos e o preview navegável.", at: "09:08" },
          { id: "m2", from: "bot", authorId: "mimir", text: "Bom dia! Já dividi os blocos: Lila cuida da hierarquia visual da Home e dos bots do projeto; Atlas assume o shell de chat e os estados vazios.", at: "09:12" },
          { id: "m3", from: "bot", authorId: "lila", text: "Vou deixar a Home com diretório, AGENTS.md e elenco no topo, e as pastas por bot logo abaixo.", at: "09:14" },
          { id: "m4", from: "bot", authorId: "atlas", text: "Fechado. O composer e o painel direito seguem o padrão do app.", at: "09:16" },
          { id: "m5", from: "user", text: "Perfeito. Me avisem quando o preview estiver navegável.", at: "09:18" },
        ],
      },
      {
        id: "room-mobius-release",
        name: "Revisão de releases",
        description: "Checklist de build, AppImage e notas da versão.",
        memberBotIds: ["mimir", "atlas"],
        updatedAt: "Ontem",
        order: 80,
        messages: [
          { id: "m1", from: "user", text: "A 0.1.208 já está publicada no canal main?", at: "16:40" },
          { id: "m2", from: "bot", authorId: "atlas", text: "Sim. AppImage e latest-linux.yml saíram do mesmo build. Falta conferir o latest.yml do Windows.", at: "16:45" },
          { id: "m3", from: "bot", authorId: "mimir", text: "Anotei na memória do projeto: nunca publicar tag sem o latest*.yml do mesmo build.", at: "16:48" },
        ],
      },
      {
        id: "room-mobius-bugs",
        name: "Bugs e incidentes",
        description: "Triagem rápida de relatos enviados pelos usuários.",
        memberBotIds: ["mimir", "lila", "atlas"],
        updatedAt: "Seg",
        order: 60,
        messages: [
          { id: "m1", from: "user", text: "Chegou um relato de botão de atualização travado depois de reiniciar.", at: "11:15" },
          { id: "m2", from: "bot", authorId: "atlas", text: "Reproduzi no Linux. O watcher ignorava a pasta release/ e disparava reload no meio do update.", at: "11:20" },
          { id: "m3", from: "bot", authorId: "lila", text: "O estado de erro também precisa de uma mensagem mais clara; posso ajustar o copy.", at: "11:24" },
          { id: "m4", from: "bot", authorId: "mimir", text: "Atlas, abre um bug no projeto e liga ao workflow de triagem.", at: "11:27" },
        ],
      },
    ],
    workflows: [
      { id: "wf-release", name: "Publicar release", description: "Testa, empacota e publica a versão com os feeds.", stepCount: 4 },
      { id: "wf-triagem", name: "Triagem de bugs", description: "Coleta relatos, classifica e abre tarefas.", stepCount: 3 },
    ],
    routines: [
      { id: "rt-resumo", name: "Resumo diário do time", schedule: "Todos os dias às 08:30", ownerBotId: "mimir" },
      { id: "rt-backup", name: "Backup do workspace", schedule: "Todos os dias às 23:00", ownerBotId: "atlas" },
      { id: "rt-release", name: "Lembrete de releases", schedule: "Sextas às 16:00", ownerBotId: "mimir" },
    ],
    sharedMemory: [
      "Decisões de arquitetura ficam no AGENTS.md do diretório do projeto — nunca duplicar em banco.",
      "Nunca publicar tag sem latest*.yml do mesmo build.",
      "A visão de Projetos e a de Conversas mostram o mesmo registro de thread; o dono é o bot do projeto.",
      "Pastas são organização visual; projeto é contexto.",
    ],
  },
  {
    id: "site-empresa",
    name: "Site da Empresa",
    emoji: "🌐",
    description: "Site institucional e página de carreiras. Conteúdo claro, acessível e com resultados mensuráveis.",
    cwd: "~/workspace/site-empresa",
    agentsMd: "# Site da Empresa\n\nSite institucional e página de carreiras.\n\n## Tom de voz\n- Frases curtas e diretas, sem jargão.\n- Sempre incluir resultado mensurável em cases.\n- Conteúdo novo passa pela revisão da chief (Lila).",
    chiefBotId: "lila",
    instances: [
      { botId: "lila", role: "chief", folders: ["Trabalho", "Arquitetura"] },
      { botId: "mimir", role: "member", folders: ["Trabalho"] },
      { botId: "nina", role: "member", folders: ["Trabalho", "Pessoal"] },
    ],
    rooms: [
      {
        id: "room-site-lancamento",
        name: "Lançamento do site",
        description: "Alinhamento da nova landing e das páginas de contratação.",
        memberBotIds: ["lila", "mimir", "nina"],
        updatedAt: "11:05",
        order: 100,
        messages: [
          { id: "m1", from: "user", text: "Lila, como está a nova landing de contratação?", at: "10:44" },
          { id: "m2", from: "bot", authorId: "lila", text: "Já fechei a hierarquia da home. Falta o bloco do processo seletivo e a página de carreiras.", at: "10:48" },
          { id: "m3", from: "bot", authorId: "mimir", text: "Revisei o texto de cultura; deixei mais direto e sem jargão.", at: "10:53" },
          { id: "m4", from: "bot", authorId: "nina", text: "A pesquisa reforçou que transparência nas etapas é o ponto mais importante para candidatos.", at: "10:58" },
          { id: "m5", from: "bot", authorId: "lila", text: "Perfeito. Vou puxar esse achado para o topo da página de carreiras.", at: "11:05" },
        ],
      },
      {
        id: "room-site-conteudo",
        name: "Conteúdo e marca",
        description: "Tom de voz, cases e materiais de apoio.",
        memberBotIds: ["lila", "nina"],
        updatedAt: "Ter",
        order: 80,
        messages: [
          { id: "m1", from: "bot", authorId: "nina", text: "Separei três referências de tom de voz para os cases.", at: "15:02" },
          { id: "m2", from: "bot", authorId: "lila", text: "Gostei da segunda: frases curtas e resultado mensurável no começo.", at: "15:06" },
          { id: "m3", from: "bot", authorId: "mimir", text: "Posso revisar o texto final quando estiver pronto.", at: "15:09" },
        ],
      },
    ],
    workflows: [
      { id: "wf-site-deploy", name: "Publicar site", description: "Build, revisão de conteúdo e deploy.", stepCount: 3 },
      { id: "wf-site-revisao", name: "Revisão de conteúdo", description: "Rascunho, revisão de marca e aprovação.", stepCount: 3 },
    ],
    routines: [
      { id: "rt-site-a11y", name: "Relatório de acessibilidade", schedule: "Segundas às 09:00", ownerBotId: "lila" },
      { id: "rt-site-conteudo", name: "Digest de conteúdo", schedule: "Quartas às 10:00", ownerBotId: "nina" },
    ],
    sharedMemory: [
      "Tom de voz: frases curtas, sem jargão.",
      "A página de carreiras deve destacar o processo seletivo transparente.",
      "Paleta principal: azul #1084FE com cinzas neutros.",
      "Cases sempre com resultado mensurável.",
    ],
  },
];

const TAG_TONES = {
  neutral: "border-hairline/60 bg-inset text-ink-secondary",
  accent: "border-accent/40 bg-accent/10 text-accent-text",
  warning: "border-warning/40 bg-warning/10 text-warning",
  muted: "border-transparent bg-raised/60 text-ink-tertiary",
} as const;

function Tag({ tone = "neutral", className, children }: { tone?: keyof typeof TAG_TONES; className?: string; children: ReactNode }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium leading-none", TAG_TONES[tone], className)}>
      {children}
    </span>
  );
}

function OriginalTag() {
  return <Tag tone="neutral">Original</Tag>;
}

function ChiefTag() {
  return <Tag tone="neutral"><Crown size={10} className="text-accent" />Chief</Tag>;
}

function MemberTag() {
  return <Tag tone="muted">Membro</Tag>;
}

function ProjectTag({ project, className }: { project: MockProject; className?: string }) {
  return (
    <Tag tone="muted" className={className}>
      <span aria-hidden className="text-[10px] leading-none">{project.emoji}</span>
      <span className="max-w-[110px] truncate">{project.name}</span>
    </Tag>
  );
}

function BotListRow({ bot, selected = false, originalBadge = false, onClick, className }: { bot: MockBot; selected?: boolean; originalBadge?: boolean; onClick?: () => void; className?: string }) {
  const content = (
    <>
      <BotAvatar bot={bot} size={30} animated={false} />
      <span className="min-w-0 flex-1 truncate text-[12px] font-medium leading-none text-ink">{bot.name}</span>
      {originalBadge && (
        <span className="shrink-0 rounded-full border border-hairline/50 bg-inset px-1.5 py-0.5 text-[10px] font-medium leading-none text-ink-tertiary">Original</span>
      )}
    </>
  );
  const classes = cn(
    "flex h-[43px] w-full items-center gap-[10px] rounded-lg pl-[9px] pr-2.5 text-left outline-none transition-colors focus-visible:ring-1 focus-visible:ring-accent/60",
    selected ? "bg-raised shadow-[0_1px_2px_rgb(0_0_0/0.10)]" : "hover:bg-raised/50",
    className,
  );
  if (onClick) {
    return (
      <button type="button" aria-current={selected ? "page" : undefined} onClick={onClick} className={classes}>
        {content}
      </button>
    );
  }
  return <div className={classes}>{content}</div>;
}

function PanelToggleButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const label = open ? "Fechar painel" : "Abrir painel";
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={open}
      aria-label={label}
      title={label}
      className={cn(
        "hidden size-[33px] shrink-0 place-items-center rounded-[7px] transition-colors hover:bg-raised hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus xl:grid",
        open ? "text-ink" : "text-ink-tertiary",
      )}
    >
      <PanelRight size={18} />
    </button>
  );
}

function SidePanel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <aside className="hidden h-full w-[300px] shrink-0 flex-col border-l border-hairline/40 bg-panel xl:flex">
      <div className="flex h-[46px] shrink-0 items-center justify-between border-b border-hairline/40 px-4">
        <h2 className="text-[13px] font-semibold text-ink">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar painel"
          title="Fechar painel"
          className="rounded-md p-1.5 text-ink-secondary hover:bg-control hover:text-ink"
        >
          <X size={16} />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">{children}</div>
    </aside>
  );
}

function PanelLabel({ children }: { children: ReactNode }) {
  return <h3 className="text-[11.5px] font-medium tracking-[0.01em] text-ink-tertiary">{children}</h3>;
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)] gap-x-2 gap-y-0.5">
      <span className="text-[11.5px] leading-5 text-ink-tertiary">{label}</span>
      <div className="min-w-0 text-[12px] leading-5 text-ink">{children}</div>
    </div>
  );
}

function RailButton({ label, active = false, onClick, children }: { label: string; active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={active ? "page" : undefined}
      title={label}
      onClick={onClick}
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-[13px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
        active ? "bg-raised text-ink" : "text-ink-secondary hover:bg-raised/60 hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

function Rail({ view, onNavigate }: { view: View; onNavigate: (view: View) => void }) {
  const noop = () => {};
  return (
    <div data-mimir-rail="" className="flex h-full w-[66px] shrink-0 flex-col border-r border-hairline/40 bg-panel">
      <nav aria-label="Navegação principal" className="flex h-full w-full flex-col items-center pb-[9px] pt-2.5">
        <button
          type="button"
          aria-label="MimirBot"
          title="MimirBot"
          onClick={() => onNavigate("bots")}
          className="mb-3.5 grid size-8 shrink-0 place-items-center rounded-[9px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <img src="/app-icon.svg" alt="" className="size-7" />
        </button>
        <div className="flex w-full flex-col items-center gap-1.5">
          <RailButton label="Bots" active={view === "bots"} onClick={() => onNavigate("bots")}><Bot size={21} strokeWidth={1.7} /></RailButton>
          <RailButton label="Automações" onClick={noop}><Zap size={20} strokeWidth={1.7} /></RailButton>
          <RailButton label="Agenda" onClick={noop}><CalendarClock size={20} strokeWidth={1.7} /></RailButton>
          <RailButton label="Logs" onClick={noop}><ListChecks size={20} strokeWidth={1.7} /></RailButton>
          <RailButton label="Workflows" onClick={noop}><WorkflowIcon size={20} strokeWidth={1.7} /></RailButton>
          <RailButton label="Mapa do time" onClick={noop}><UsersRound size={20} strokeWidth={1.7} /></RailButton>
          <RailButton label="Arquivos" onClick={noop}><FolderOpen size={20} strokeWidth={1.7} /></RailButton>
          <RailButton label="Uso" onClick={noop}><Activity size={20} strokeWidth={1.7} /></RailButton>
        </div>
        <div className="mt-auto flex w-full flex-col items-center gap-1.5 pt-3">
          <RailButton label="Apps publicados" onClick={noop}><Globe size={20} strokeWidth={1.7} /></RailButton>
          <RailButton label="Apps conectados" onClick={noop}><Puzzle size={20} strokeWidth={1.7} /></RailButton>
          <RailButton label="Ajuda" onClick={noop}><CircleHelp size={20} strokeWidth={1.7} /></RailButton>
          <RailButton label="Configurações" onClick={noop}><Settings size={20} strokeWidth={1.7} /></RailButton>
          <button
            type="button"
            aria-label="Você"
            title="Você · Marina Costa"
            className="flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-raised/50"
          >
            <InitialsAvatar initials="MC" size={30} />
          </button>
        </div>
      </nav>
    </div>
  );
}

function Sidebar({
  view,
  onView,
  query,
  onQuery,
  selectedBotId,
  onSelectBot,
  projects,
  expandedProjects,
  onToggleProject,
  activeProjectId,
  activeSection,
  onOpenProjectSection,
  openProjectBot,
  openRoom,
  onOpenProjectBot,
  onOpenRoom,
  conversations,
  convFilter,
  onConvFilter,
  convProjectFilter,
  onProjectFilterChange,
  selectedConversationId,
  onSelectConversation,
}: {
  view: View;
  onView: (view: View) => void;
  query: string;
  onQuery: (query: string) => void;
  selectedBotId: string;
  onSelectBot: (botId: string) => void;
  projects: MockProject[];
  expandedProjects: Record<string, boolean>;
  onToggleProject: (projectId: ProjectId) => void;
  activeProjectId: ProjectId;
  activeSection: Section;
  onOpenProjectSection: (projectId: ProjectId, section: Section) => void;
  openProjectBot: { projectId: ProjectId; botId: string } | null;
  openRoom: { projectId: ProjectId; roomId: string } | null;
  onOpenProjectBot: (projectId: ProjectId, botId: string) => void;
  onOpenRoom: (projectId: ProjectId, roomId: string) => void;
  conversations: MockConversation[];
  convFilter: ConvFilter;
  onConvFilter: (filter: ConvFilter) => void;
  convProjectFilter: ProjectFilter;
  onProjectFilterChange: (projectId: ProjectFilter) => void;
  selectedConversationId: string;
  onSelectConversation: (conversationId: string) => void;
}) {
  const needle = query.trim().toLowerCase();
  const placeholder = view === "bots" ? "Buscar bots originais" : view === "projects" ? "Buscar projetos e bots" : "Buscar em conversas";
  const [branchOverrides, setBranchOverrides] = useState<Record<string, boolean>>({});
  const setBranchOpen = (key: string, open: boolean) => setBranchOverrides((previous) => ({ ...previous, [key]: open }));
  const filteredBots = BOTS.filter((bot) => !needle || bot.name.toLowerCase().includes(needle) || bot.title.toLowerCase().includes(needle));
  const filteredProjects = projects.filter((project) => {
    if (!needle) return true;
    if (project.name.toLowerCase().includes(needle)) return true;
    if (membersOf(project).some((member) => botOf(member.botId).name.toLowerCase().includes(needle))) return true;
    return project.rooms.some((room) => room.name.toLowerCase().includes(needle));
  });
  const visibleConversations = conversations
    .filter((conversation) => {
      if (convProjectFilter !== "all") return conversation.projectId === convProjectFilter;
      if (convFilter === "free") return conversation.projectId === "geral";
      if (convFilter === "project") return conversation.projectId !== "geral";
      return true;
    })
    .filter((conversation) => {
      if (!needle) return true;
      const bot = botOf(conversation.botId);
      const project = projects.find((candidate) => candidate.id === conversation.projectId);
      return [conversation.title, bot.name, project?.name ?? "", conversation.folder ?? "", conversation.messages.at(-1)?.text ?? ""]
        .some((value) => value.toLowerCase().includes(needle));
    })
    .sort((a, b) => b.order - a.order);

  return (
    <aside data-sidebar="" className="flex h-full w-[292px] shrink-0 flex-col border-r border-hairline/40 bg-panel">
      <GlassScrollFrame className="flex-1">
        <GlassBar edge="top">
          <div data-sidebar-top-row className="relative flex h-[46px] items-center border-b border-hairline/40 pl-4 pr-2">
            <div className="mr-3 flex shrink-0 items-center gap-2">
              <span className="size-3 rounded-full bg-[#ff5f57]" />
              <span className="size-3 rounded-full bg-[#febc2e]" />
              <span className="size-3 rounded-full bg-[#28c840]" />
            </div>
            <button type="button" className="flex h-[34px] min-w-0 flex-1 items-center gap-[7px] rounded-lg pr-1 text-left hover:bg-raised/40">
              <span className="grid size-[22px] shrink-0 place-items-center rounded-full bg-accent text-accent-ink">
                <Laptop size={12} strokeWidth={2.2} />
              </span>
              <span className="min-w-0 truncate text-[14px] font-semibold tracking-[-0.02em] text-ink">MimirBot</span>
              <ChevronsUpDown size={13} className="shrink-0 text-ink-tertiary" />
            </button>
          </div>
          <div role="tablist" aria-label="Visões" className="mx-3 mb-2 mt-2 grid grid-cols-3 gap-0.5 rounded-[10px] bg-inset p-0.5">
            {([
              ["bots", "Bots"],
              ["projects", "Projetos"],
              ["conversations", "Conversas"],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={view === id}
                onClick={() => onView(id)}
                className={cn(
                  "flex h-7 items-center justify-center rounded-lg text-[12px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                  view === id ? "bg-raised text-ink shadow-[0_1px_2px_rgb(0_0_0/0.10)]" : "text-ink-secondary hover:text-ink",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="px-3 pb-3">
            <div className="flex items-center gap-2 rounded-md border border-hairline/40 bg-inset/40 px-2.5 py-1.5 focus-within:border-focus">
              <Search size={14} className="shrink-0 text-ink-secondary" />
              <input
                value={query}
                onChange={(event) => onQuery(event.target.value)}
                onKeyDown={(event) => event.key === "Escape" && onQuery("")}
                placeholder={placeholder}
                aria-label={placeholder}
                className="w-full min-w-0 bg-transparent text-[12.5px] text-ink placeholder:text-ink-secondary focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => onQuery("")}
                  aria-label="Limpar busca"
                  title="Limpar busca"
                  className="flex size-4 shrink-0 items-center justify-center rounded-full text-ink-tertiary hover:bg-raised hover:text-ink"
                >
                  <X size={11} />
                </button>
              )}
            </div>
          </div>
        </GlassBar>

        <GlassScroller className="px-[9px]">
          {view === "bots" && (
            <div className="flex flex-col gap-[2px] pt-1">
              <div className="flex items-center justify-between px-2.5 pb-1.5 pt-1">
                <span className="text-[11.5px] font-medium tracking-[0.01em] text-ink-tertiary">Bots originais</span>
                <span className="text-[10.5px] tabular-nums text-ink-tertiary">{filteredBots.length}</span>
              </div>
              {filteredBots.map((bot) => (
                <BotListRow
                  key={bot.id}
                  bot={bot}
                  selected={selectedBotId === bot.id}
                  originalBadge
                  onClick={() => onSelectBot(bot.id)}
                />
              ))}
              {filteredBots.length === 0 && <div className="px-3 py-6 text-center text-[13px] text-ink-secondary">Nenhum bot encontrado.</div>}
            </div>
          )}

          {view === "projects" && (
            <div className="flex flex-col gap-0.5 pt-1">
              <div className="flex items-center justify-between px-2.5 pb-1.5 pt-1">
                <span className="text-[11.5px] font-medium tracking-[0.01em] text-ink-tertiary">Projetos</span>
                <span className="text-[10.5px] tabular-nums text-ink-tertiary">{filteredProjects.length}</span>
              </div>
              {filteredProjects.map((project) => {
                const expanded = needle ? true : expandedProjects[project.id] !== false;
                const members = membersOf(project);
                const current = activeProjectId === project.id;
                const projectNameMatches = Boolean(needle) && project.name.toLowerCase().includes(needle);
                const projectBots = members.filter((member) => {
                  if (!needle || projectNameMatches) return true;
                  const bot = botOf(member.botId);
                  return bot.name.toLowerCase().includes(needle) || bot.title.toLowerCase().includes(needle);
                });
                const projectRooms = [...project.rooms].sort((a, b) => b.order - a.order).filter((room) => {
                  if (!needle || projectNameMatches) return true;
                  return room.name.toLowerCase().includes(needle) || room.description.toLowerCase().includes(needle);
                });
                const botsKey = `${project.id}:bots`;
                const roomsKey = `${project.id}:rooms`;
                const botsExpanded = Boolean(needle) || (branchOverrides[botsKey] ?? (current && activeSection === "bots"));
                const roomsExpanded = Boolean(needle) || (branchOverrides[roomsKey] ?? (current && activeSection === "rooms"));
                return (
                  <div key={project.id} className="flex flex-col">
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        aria-label={expanded ? `Recolher ${project.name}` : `Expandir ${project.name}`}
                        aria-expanded={expanded}
                        onClick={() => onToggleProject(project.id)}
                        className="flex size-6 shrink-0 items-center justify-center rounded text-ink-secondary outline-none hover:bg-raised/50 hover:text-ink focus-visible:ring-1 focus-visible:ring-accent/60"
                      >
                        <ChevronRight size={13} className={cn("transition-transform", expanded && "rotate-90")} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenProjectSection(project.id, "home")}
                        className={cn(
                          "flex min-h-[34px] min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1 text-left text-[12.5px] transition-colors",
                          current ? "font-medium text-ink" : "text-ink-secondary hover:bg-raised/50 hover:text-ink",
                        )}
                      >
                        <span aria-hidden className="shrink-0 text-[14px] leading-none">{project.emoji}</span>
                        <span className="min-w-0 flex-1 truncate">{project.name}</span>
                        {project.builtIn && <span className="shrink-0 text-[10px] font-normal text-ink-tertiary">Embutido</span>}
                        {project.archived && <Archive size={11} className="shrink-0 text-ink-tertiary" aria-label="Arquivado" />}
                      </button>
                    </div>
                    {expanded && (
                      <div className="ml-[15px] mt-0.5 flex flex-col gap-0.5 border-l border-hairline/40 pl-2.5">
                        <TreeItem
                          icon={House}
                          label="Home"
                          active={current && activeSection === "home"}
                          onClick={() => onOpenProjectSection(project.id, "home")}
                        />
                        <div className="flex flex-col gap-0.5">
                          <TreeBranchItem
                            icon={Bot}
                            label="Bots"
                            count={members.length}
                            active={current && activeSection === "bots"}
                            expanded={botsExpanded}
                            onToggle={() => setBranchOpen(botsKey, !botsExpanded)}
                            onClick={() => {
                              setBranchOpen(botsKey, true);
                              onOpenProjectSection(project.id, "bots");
                            }}
                          />
                          {botsExpanded && (
                            <div className="ml-[11px] flex flex-col gap-[2px] border-l border-hairline/40 pb-0.5 pl-2.5 pt-0.5">
                              {projectBots.map((member) => {
                                const bot = botOf(member.botId);
                                const selected = current && openProjectBot?.projectId === project.id && openProjectBot.botId === bot.id;
                                return (
                                  <BotListRow
                                    key={bot.id}
                                    bot={bot}
                                    selected={selected}
                                    originalBadge={Boolean(project.builtIn)}
                                    onClick={() => onOpenProjectBot(project.id, bot.id)}
                                  />
                                );
                              })}
                              {projectBots.length === 0 && <div className="px-2 py-2 text-[11px] text-ink-secondary">Nenhum bot encontrado.</div>}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <TreeBranchItem
                            icon={MessagesSquare}
                            label="Chats em grupo"
                            count={project.rooms.length}
                            active={current && activeSection === "rooms"}
                            expanded={roomsExpanded}
                            onToggle={() => setBranchOpen(roomsKey, !roomsExpanded)}
                            onClick={() => {
                              setBranchOpen(roomsKey, true);
                              onOpenProjectSection(project.id, "rooms");
                            }}
                          />
                          {roomsExpanded && (
                            <div className="ml-[11px] flex flex-col gap-[2px] border-l border-hairline/40 pb-0.5 pl-2.5 pt-0.5">
                              {projectRooms.map((room) => {
                                const selected = current && openRoom?.projectId === project.id && openRoom.roomId === room.id;
                                return (
                                  <button
                                    key={room.id}
                                    type="button"
                                    aria-current={selected ? "page" : undefined}
                                    onClick={() => onOpenRoom(project.id, room.id)}
                                    className={cn(
                                      "flex h-[30px] w-full items-center gap-2 rounded-lg px-1.5 text-left text-[12px] outline-none transition-colors focus-visible:ring-1 focus-visible:ring-accent/60",
                                      selected ? "bg-raised font-medium text-ink shadow-[0_1px_2px_rgb(0_0_0/0.10)]" : "text-ink-secondary hover:bg-raised/40 hover:text-ink",
                                    )}
                                  >
                                    <MessagesSquare size={13} className={cn("shrink-0", selected ? "text-ink" : "text-ink-tertiary")} />
                                    <span className="min-w-0 flex-1 truncate leading-none">{room.name}</span>
                                    <span className="shrink-0 text-[9.5px] tabular-nums text-ink-tertiary">{room.updatedAt}</span>
                                  </button>
                                );
                              })}
                              {projectRooms.length === 0 && <div className="px-2 py-2 text-[11px] text-ink-secondary">Nenhuma sala encontrada.</div>}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              {filteredProjects.length === 0 && <div className="px-3 py-6 text-center text-[13px] text-ink-secondary">Nenhum projeto encontrado.</div>}
            </div>
          )}

          {view === "conversations" && (
            <div className="flex flex-col gap-2 pt-1">
              <div className="flex flex-col gap-2 px-1.5 pt-1">
                <div role="group" aria-label="Filtrar conversas" className="grid grid-cols-3 gap-0.5 rounded-[10px] bg-inset p-0.5">
                  {([
                    ["all", "Todas"],
                    ["free", "Livres"],
                    ["project", "De projeto"],
                  ] as const).map(([id, label]) => {
                    const active = convProjectFilter === "all" && convFilter === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onConvFilter(id)}
                        className={cn(
                          "flex h-7 items-center justify-center rounded-lg text-[11.5px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                          active ? "bg-raised text-ink shadow-[0_1px_2px_rgb(0_0_0/0.10)]" : "text-ink-secondary hover:text-ink",
                        )}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2 rounded-md border border-hairline/40 bg-inset/40 px-2.5 py-1.5">
                  <FolderKanban size={13} className="shrink-0 text-ink-secondary" />
                  <select
                    aria-label="Filtrar por projeto"
                    value={convProjectFilter}
                    onChange={(event) => onProjectFilterChange(event.target.value as ProjectFilter)}
                    className="min-w-0 flex-1 cursor-pointer appearance-none bg-transparent text-[12px] text-ink focus:outline-none"
                  >
                    <option value="all">Por projeto: todos</option>
                    {projects.filter((project) => !project.builtIn).map((project) => (
                      <option key={project.id} value={project.id}>{project.name}</option>
                    ))}
                  </select>
                  <ChevronDown size={12} className="shrink-0 text-ink-secondary" />
                </div>
              </div>
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center justify-between px-2.5 pb-1 pt-1">
                  <span className="text-[11.5px] font-medium tracking-[0.01em] text-ink-tertiary">Conversas</span>
                  <span className="text-[10.5px] tabular-nums text-ink-tertiary">{visibleConversations.length}</span>
                </div>
                {visibleConversations.map((conversation) => {
                  const bot = botOf(conversation.botId);
                  const project = projects.find((candidate) => candidate.id === conversation.projectId) ?? projects[0]!;
                  const last = conversation.messages.at(-1);
                  const selected = selectedConversationId === conversation.id;
                  return (
                    <button
                      key={conversation.id}
                      type="button"
                      aria-current={selected ? "page" : undefined}
                      onClick={() => onSelectConversation(conversation.id)}
                      className={cn(
                        "flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left outline-none transition-colors focus-visible:ring-1 focus-visible:ring-accent/60",
                        selected ? "bg-raised shadow-[0_1px_2px_rgb(0_0_0/0.10)]" : "hover:bg-raised/50",
                      )}
                    >
                      <BotAvatar bot={bot} size={28} animated={false} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <span className="min-w-0 flex-1 truncate text-[12px] font-medium leading-4 text-ink">{conversation.title}</span>
                          <span className="shrink-0 text-[10px] leading-none tabular-nums text-ink-tertiary">{conversation.updatedAt}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <span className="text-[10.5px] leading-none text-ink-secondary">{bot.name}</span>
                          {conversation.ownerKind === "original" && <OriginalTag />}
                          <ProjectTag project={project} />
                          {conversation.folder && (
                            <span className="inline-flex items-center gap-1 text-[10px] leading-none text-ink-tertiary">
                              <Folder size={10} />
                              {conversation.folder}
                            </span>
                          )}
                        </div>
                        {last && <p className="mt-1 truncate text-[11px] leading-4 text-ink-secondary">{last.text}</p>}
                      </div>
                    </button>
                  );
                })}
                {visibleConversations.length === 0 && <div className="px-3 py-6 text-center text-[13px] text-ink-secondary">Nenhuma conversa encontrada.</div>}
              </div>
            </div>
          )}
        </GlassScroller>

        <GlassBar edge="bottom">
          <div className="border-t border-hairline/40 px-3 pb-3 pt-2">
            <nav aria-label="Ferramentas" className="flex flex-col gap-0.5">
              <FooterRow icon={Zap} label="Automações" />
              <FooterRow icon={Puzzle} label="Apps conectados" />
              <FooterRow icon={Settings} label="Configurações" />
            </nav>
            <div className="mt-2 border-t border-hairline/40 pt-2">
              <button type="button" className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-raised/50">
                <InitialsAvatar initials="MC" size={28} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium leading-4 text-ink">Você</span>
                  <span className="block truncate text-[11px] leading-4 text-ink-secondary">Marina Costa</span>
                </span>
                <ChevronRight size={13} className="shrink-0 text-ink-tertiary" />
              </button>
            </div>
          </div>
        </GlassBar>
      </GlassScrollFrame>
    </aside>
  );
}

function TreeItem({ icon: Icon, label, count, active, onClick }: { icon: LucideIcon; label: string; count?: number; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={cn(
        "flex h-[30px] w-full items-center gap-2 rounded-lg px-2 text-left text-[12.5px] outline-none transition-colors focus-visible:ring-1 focus-visible:ring-accent/60",
        active ? "bg-raised font-medium text-ink shadow-[0_1px_2px_rgb(0_0_0/0.10)]" : "text-ink-secondary hover:bg-raised/40 hover:text-ink",
      )}
    >
      <Icon size={14} className={cn("shrink-0", active ? "text-ink" : "text-ink-tertiary")} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count !== undefined && <span className="shrink-0 text-[10.5px] tabular-nums text-ink-tertiary">{count}</span>}
    </button>
  );
}

function TreeBranchItem({ icon: Icon, label, count, active, expanded, onToggle, onClick }: { icon: LucideIcon; label: string; count?: number; active: boolean; expanded: boolean; onToggle: () => void; onClick: () => void }) {
  return (
    <div className="flex items-center">
      <button
        type="button"
        aria-current={active ? "page" : undefined}
        onClick={onClick}
        className={cn(
          "flex h-[30px] min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-left text-[12.5px] outline-none transition-colors focus-visible:ring-1 focus-visible:ring-accent/60",
          active ? "bg-raised font-medium text-ink shadow-[0_1px_2px_rgb(0_0_0/0.10)]" : "text-ink-secondary hover:bg-raised/40 hover:text-ink",
        )}
      >
        <Icon size={14} className={cn("shrink-0", active ? "text-ink" : "text-ink-tertiary")} />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {count !== undefined && <span className="shrink-0 text-[10.5px] tabular-nums text-ink-tertiary">{count}</span>}
      </button>
      <button
        type="button"
        aria-label={expanded ? `Recolher ${label}` : `Expandir ${label}`}
        aria-expanded={expanded}
        onClick={onToggle}
        className="flex size-5 shrink-0 items-center justify-center rounded text-ink-secondary outline-none hover:bg-raised/50 hover:text-ink focus-visible:ring-1 focus-visible:ring-accent/60"
      >
        <ChevronRight size={11} className={cn("transition-transform", expanded && "rotate-90")} />
      </button>
    </div>
  );
}

function FooterRow({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <button type="button" className="flex min-h-8 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] text-ink transition-colors hover:bg-raised/50">
      <Icon size={16} className="shrink-0 text-ink-secondary" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  );
}

function MessageTime({ at }: { at: string }) {
  return <span className="self-end pb-1 text-[11px] tabular-nums text-ink-tertiary opacity-0 transition-opacity group-hover:opacity-100">{at}</span>;
}

function UserBubbleRow({ message }: { message: MockMessage }) {
  return (
    <div className="group flex w-full flex-col items-end">
      <div className="flex w-full items-center justify-end gap-1.5">
        <MessageTime at={message.at} />
        <div className="w-fit max-w-[min(var(--chat-bubble-max),var(--chat-bubble-pct))] whitespace-pre-wrap [overflow-wrap:anywhere] rounded-2xl bg-bubble-user px-4 py-2.5 text-[15px] leading-relaxed text-ink">
          {message.text}
        </div>
      </div>
    </div>
  );
}

function BotMessageRow({ message }: { message: MockMessage }) {
  return (
    <div className="group flex w-full flex-col items-start">
      <div className="flex w-full items-start justify-start gap-1.5">
        <div className="w-fit max-w-[min(var(--chat-bubble-max),var(--chat-bubble-pct))] whitespace-pre-wrap [overflow-wrap:anywhere] rounded-2xl bg-card px-4 py-2.5 text-[15px] leading-relaxed text-ink">
          {message.text}
        </div>
        <button
          type="button"
          title="Copiar"
          aria-label="Copiar mensagem"
          className="mb-1 ml-1 flex size-7 shrink-0 items-center justify-center self-end rounded-md text-ink-tertiary opacity-0 transition-opacity hover:bg-raised hover:text-ink group-hover:opacity-100"
        >
          <Copy size={13} />
        </button>
        <MessageTime at={message.at} />
      </div>
    </div>
  );
}

function transcriptRows(messages: MockMessage[], group = false) {
  return messages.map((message, index) => {
    if (message.from === "user") return <UserBubbleRow key={message.id} message={message} />;
    if (!group) return <BotMessageRow key={message.id} message={message} />;
    const author = message.authorId ? botOf(message.authorId) : undefined;
    const previous = messages[index - 1];
    const showSpeaker = Boolean(author) && (!previous || previous.from !== "bot" || previous.authorId !== message.authorId);
    return (
      <div key={message.id} className="flex w-full flex-col">
        {showSpeaker && author && (
          <div className="mb-1 mt-1 flex items-center gap-1.5 pl-0.5">
            <BotAvatar bot={author} size={16} animated={false} />
            <span className="bot-identity text-[11px] font-medium" data-bot-color={author.color}>{author.name}</span>
          </div>
        )}
        <BotMessageRow message={message} />
      </div>
    );
  });
}

function ComposerPill({ placeholder, metaLeft, metaRight }: { placeholder: string; metaLeft: string; metaRight: string }) {
  const [value, setValue] = useState("");
  return (
    <div className="pointer-events-auto relative px-5 pb-3">
      <div className="relative w-full">
        <div className="rounded-3xl bg-composer px-2 py-1.5 ring-1 ring-composer-ring">
          <div className="flex items-end gap-1">
            <button
              type="button"
              title="Anexar"
              aria-label="Anexar"
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-control hover:text-ink"
            >
              <Plus size={17} />
            </button>
            <textarea
              value={value}
              onChange={(event) => setValue(event.target.value)}
              rows={1}
              placeholder={placeholder}
              aria-label={placeholder}
              className="block max-h-[9rem] min-h-6 w-full resize-none overflow-y-auto bg-transparent px-1 py-1 text-[15px] leading-6 text-ink placeholder:text-ink-secondary focus:outline-none"
            />
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Ditado"
                aria-label="Ditado"
                className="flex size-8 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-raised hover:text-ink"
              >
                <Mic size={16} />
              </button>
              {value.trim() && (
                <button
                  type="button"
                  title="Enviar"
                  aria-label="Enviar"
                  onClick={() => setValue("")}
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink hover:brightness-110"
                >
                  <ArrowUp size={16} strokeWidth={1.9} />
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-3 px-2 text-[10.5px] text-ink-tertiary">
          <span className="min-w-0 truncate">{metaLeft}</span>
          <span className="hidden shrink-0 sm:inline">{metaRight}</span>
        </div>
      </div>
    </div>
  );
}

function ChatHeaderTray({ title }: { title: string }) {
  return (
    <div className="relative z-[3] flex justify-center bg-app">
      <div className="conversation-submenu" title={title}>
        <svg className="conversation-submenu-outline" viewBox="0 0 298 41" preserveAspectRatio="none" aria-hidden="true">
          <path className="conversation-submenu-surface" d="M0 -4 H298 V0 C278 0 271 7 271 18 V27 Q271 40 257 40 H41 Q27 40 27 27 V18 C27 7 20 0 0 0 Z" />
          <path className="conversation-submenu-stroke" d="M0 0 C20 0 27 7 27 18 V27 Q27 40 41 40 H257 Q271 40 271 27 V18 C271 7 278 0 298 0" />
        </svg>
        <svg className="conversation-submenu-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 5.5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-4.5 3v-3H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
        </svg>
        <span className="conversation-submenu-title">
          <span className="truncate">{title}</span>
        </span>
      </div>
    </div>
  );
}

function ChatShell({
  bot,
  conversation,
  project,
  ownerKind,
  role,
  back,
  contextLink,
  archivedNotice,
  rightPanelOpen,
  onToggleRightPanel,
}: {
  bot: MockBot;
  conversation: MockConversation;
  project: MockProject;
  ownerKind: OwnerKind;
  role?: "chief" | "member";
  back?: { label: string; onClick: () => void };
  contextLink?: { label: string; onClick: () => void };
  archivedNotice?: string | null;
  rightPanelOpen: boolean;
  onToggleRightPanel: () => void;
}) {
  const model = conversation.model || bot.model;
  return (
    <main className="relative flex h-full min-w-0 flex-1 flex-col bg-app">
      <GlassScrollFrame className="flex-1 [--glass-tint:var(--color-app)]">
        <GlassBar edge="top" className="z-[25]">
          <div className="w-full border-b border-hairline bg-panel">
            <div className="grid h-[46px] grid-cols-[minmax(0,1fr)_minmax(0,max-content)_auto] items-center gap-3 pl-[26px] pr-[25px]">
              <div className="flex min-w-0 items-center gap-1">
                {back ? (
                  <button
                    type="button"
                    onClick={back.onClick}
                    className="flex min-h-[30px] items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] font-medium text-ink-secondary hover:bg-raised hover:text-ink"
                  >
                    <ArrowLeft size={14} />
                    <span className="truncate">{back.label}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-0.5 rounded-[10px] bg-inset p-0.5">
                    <button type="button" title="Voltar" aria-label="Voltar" className="grid size-8 place-items-center rounded-lg text-ink-tertiary hover:bg-raised hover:text-ink">
                      <ChevronLeft size={16} />
                    </button>
                    <button type="button" title="Avançar" aria-label="Avançar" className="grid size-8 place-items-center rounded-lg text-ink-tertiary hover:bg-raised hover:text-ink">
                      <ChevronRight size={16} />
                    </button>
                  </div>
                )}
              </div>
              <div className="flex min-w-0 items-center justify-center gap-2">
                <div className="flex min-w-0 max-w-[260px] items-center gap-2.5 rounded-[11px] py-0.5 pl-1 pr-2">
                  <BotAvatar bot={bot} size={34} animated={false} />
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="min-w-0 truncate text-[13px] font-[650] tracking-[-0.18px] text-ink">{bot.name}</span>
                      {ownerKind === "original" && <OriginalTag />}
                      {ownerKind === "instance" && role === "chief" && <ChiefTag />}
                    </div>
                    <div className="flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-ink-secondary">
                      <span className="truncate">{bot.title}</span>
                      <span className="shrink-0 text-ink-tertiary">·</span>
                      <span className="inline-flex min-w-0 items-center gap-1">
                        <span aria-hidden className="shrink-0">{project.emoji}</span>
                        <span className="truncate">{project.name}</span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-end gap-1">
                <button
                  type="button"
                  title="Nova tarefa"
                  className="flex items-center gap-1.5 rounded-full border border-hairline/50 bg-raised/60 px-2 py-1 text-[12px] font-medium text-ink-secondary hover:bg-raised hover:text-ink"
                >
                  <Plus size={13} strokeWidth={2.2} />
                  Tarefa
                </button>
                <button
                  type="button"
                  title={`Modelo: ${model}`}
                  className="flex min-h-[34px] shrink-0 items-center gap-[7px] rounded-lg py-[6px] pl-[8px] pr-[6px] text-[12.4px] font-[510] text-ink hover:bg-raised/60"
                >
                  <Sparkles size={15} className="shrink-0 text-ink-secondary" />
                  <span className="hidden truncate 2xl:inline">{model}</span>
                  <ChevronDown size={13} className="text-ink-secondary" />
                </button>
                <button type="button" title="Computador" aria-label="Computador" className="grid size-[33px] shrink-0 place-items-center rounded-[7px] text-ink-tertiary hover:bg-raised hover:text-ink">
                  <Monitor size={17} />
                </button>
                <button type="button" title="Mais ações" aria-label="Mais ações" className="grid size-[33px] shrink-0 place-items-center rounded-[7px] text-ink-tertiary hover:bg-raised hover:text-ink">
                  <MoreHorizontal size={18} />
                </button>
                <span className="h-[25px] w-px shrink-0 bg-hairline" />
                <PanelToggleButton open={rightPanelOpen} onToggle={onToggleRightPanel} />
              </div>
            </div>
          </div>
          <ChatHeaderTray title={conversation.title} />
          {contextLink && (
            <div className="flex justify-center bg-app pb-2">
              <button
                type="button"
                onClick={contextLink.onClick}
                className="inline-flex min-h-6 items-center gap-1 rounded-full border border-hairline/40 bg-panel px-2.5 py-0.5 text-[11px] font-medium text-ink-secondary hover:bg-raised hover:text-ink"
              >
                <ArrowUpRight size={11} />
                {contextLink.label}
              </button>
            </div>
          )}
        </GlassBar>
        <GlassScroller className="h-full overflow-x-hidden overflow-y-auto overscroll-y-contain px-5">
          <div className="glass-scroller-content chat-column relative flex w-full flex-col gap-3" style={{ paddingBottom: 176 }}>
            <div className="flex flex-col gap-3 pt-3">
              {archivedNotice && (
                <div className="mx-auto flex items-center gap-2 rounded-full border border-warning/30 bg-warning/10 px-3 py-1 text-[11.5px] text-warning">
                  <Archive size={12} />
                  {archivedNotice}
                </div>
              )}
              <div className="py-2 text-center text-[11px] text-ink-tertiary">Hoje</div>
              {conversation.messages.length === 0 && (
                <div className="mx-auto max-w-[360px] py-10 text-center text-[13px] leading-relaxed text-ink-secondary">
                  Nenhuma mensagem ainda. Escreva abaixo para começar esta conversa.
                </div>
              )}
              {transcriptRows(conversation.messages)}
            </div>
          </div>
        </GlassScroller>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] chat-column-dock">
          <ComposerPill
            key={conversation.id}
            placeholder={`Pergunte a ${bot.name}…`}
            metaLeft={`${model} · ${project.builtIn ? "conversa livre no Geral" : `contexto do projeto ${project.name}`}`}
            metaRight="Enter envia · Shift+Enter nova linha"
          />
        </div>
      </GlassScrollFrame>
    </main>
  );
}

function GroupChatShell({
  project,
  room,
  back,
  archivedNotice,
  rightPanelOpen,
  onToggleRightPanel,
}: {
  project: MockProject;
  room: ProjectRoom;
  back: { label: string; onClick: () => void };
  archivedNotice?: string | null;
  rightPanelOpen: boolean;
  onToggleRightPanel: () => void;
}) {
  const members = room.memberBotIds.map(botOf);
  return (
    <main className="relative flex h-full min-w-0 flex-1 flex-col bg-app">
      <GlassScrollFrame className="flex-1 [--glass-tint:var(--color-app)]">
        <GlassBar edge="top" className="z-[25]">
          <div className="border-b border-hairline bg-panel px-5 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={back.onClick}
                  className="flex min-h-[30px] shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] font-medium text-ink-secondary hover:bg-raised hover:text-ink"
                >
                  <ArrowLeft size={14} />
                  {back.label}
                </button>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="truncate text-[15px] font-semibold text-ink">{room.name}</h1>
                    <ProjectTag project={project} />
                  </div>
                  <p className="truncate text-[12px] leading-4 text-ink-secondary">{room.description}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-2 rounded-full border border-hairline/40 bg-card/70 py-0.5 pl-1.5 pr-2.5">
                  <div className="flex items-center gap-1">
                    {members.map((member) => <BotAvatar key={member.id} bot={member} size={22} animated={false} />)}
                  </div>
                  <span className="text-[11.5px] text-ink-secondary">{members.length} membros</span>
                </div>
                <button type="button" title="Adicionar membro" aria-label="Adicionar membro" className="grid size-[33px] shrink-0 place-items-center rounded-[7px] text-ink-tertiary hover:bg-raised hover:text-ink">
                  <Plus size={16} />
                </button>
                <span className="h-[25px] w-px shrink-0 bg-hairline" />
                <PanelToggleButton open={rightPanelOpen} onToggle={onToggleRightPanel} />
              </div>
            </div>
          </div>
        </GlassBar>
        <GlassScroller className="h-full overflow-x-hidden overflow-y-auto overscroll-y-contain px-5">
          <div className="glass-scroller-content chat-column relative flex w-full flex-col gap-3" style={{ paddingBottom: 176 }}>
            <div className="flex flex-col gap-3 pt-3">
              {archivedNotice && (
                <div className="mx-auto flex items-center gap-2 rounded-full border border-warning/30 bg-warning/10 px-3 py-1 text-[11.5px] text-warning">
                  <Archive size={12} />
                  {archivedNotice}
                </div>
              )}
              <div className="py-2 text-center text-[11px] text-ink-tertiary">Hoje</div>
              {room.messages.length === 0 && (
                <div className="mx-auto max-w-[360px] py-10 text-center text-[13px] leading-relaxed text-ink-secondary">
                  Nenhuma mensagem nesta sala ainda.
                </div>
              )}
              {transcriptRows(room.messages, true)}
            </div>
          </div>
        </GlassScroller>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] chat-column-dock">
          <ComposerPill
            key={room.id}
            placeholder={`Escreva para ${room.name}…`}
            metaLeft={`Sala do projeto ${project.name} · ${members.length} membros`}
            metaRight="Enter envia · Shift+Enter nova linha"
          />
        </div>
      </GlassScrollFrame>
    </main>
  );
}

function Section({ title, hint, action, children }: { title: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="text-[13px] font-semibold leading-5 text-ink">{title}</h2>
          {hint && <span className="truncate text-[11px] text-ink-tertiary">{hint}</span>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

const CARD = "rounded-xl border border-hairline/40 bg-card";

function ProjectHome({
  project,
  projects,
  conversations,
  rightPanelOpen,
  onToggleRightPanel,
  onOpenAddBot,
  onToggleArchive,
  onOpenBot,
  onOpenSection,
  onOpenRoom,
  onViewConversations,
  onOpenConversation,
}: {
  project: MockProject;
  projects: MockProject[];
  conversations: MockConversation[];
  rightPanelOpen: boolean;
  onToggleRightPanel: () => void;
  onOpenAddBot: () => void;
  onToggleArchive: () => void;
  onOpenBot: (projectId: ProjectId, botId: string) => void;
  onOpenSection: (section: Section) => void;
  onOpenRoom: (projectId: ProjectId, roomId: string) => void;
  onViewConversations: (project: MockProject) => void;
  onOpenConversation: (conversation: MockConversation) => void;
}) {
  const members = membersOf(project);
  const chief = project.chiefBotId ? botOf(project.chiefBotId) : undefined;
  const geral = projects.find((candidate) => candidate.id === "geral") ?? projects[0]!;
  const projectConversations = conversations
    .filter((conversation) => conversation.projectId === project.id && conversation.ownerKind === (project.builtIn ? "original" : "instance"))
    .sort((a, b) => b.order - a.order);
  const free = Boolean(project.builtIn);

  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-app text-ink">
      <header className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-hairline/40 px-6 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-xl border border-hairline/40 bg-card text-[18px]">{project.emoji}</span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[17px] font-semibold leading-6 text-ink">{project.name}</h1>
                {project.builtIn ? <Tag tone="neutral">Embutido</Tag> : <Tag tone="neutral">Projeto</Tag>}
                {project.archived && <Tag tone="warning"><Archive size={10} />Arquivado</Tag>}
              </div>
              <p className="mt-0.5 text-[12px] text-ink-secondary">{project.description}</p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!project.builtIn && (
            <button type="button" className="ui-button ui-button-primary" onClick={onOpenAddBot}>
              <Plus size={14} />
              Adicionar bot
            </button>
          )}
          {!project.builtIn && (
            <button type="button" className="ui-button" onClick={onToggleArchive}>
              {project.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
              {project.archived ? "Reativar projeto" : "Arquivar projeto"}
            </button>
          )}
          <PanelToggleButton open={rightPanelOpen} onToggle={onToggleRightPanel} />
        </div>
      </header>
      {project.archived && (
        <div className="flex shrink-0 items-center gap-2.5 border-b border-warning/20 bg-warning/10 px-6 py-2.5 text-[12.5px] text-warning">
          <Archive size={15} className="shrink-0" />
          <span className="min-w-0 flex-1">Projeto arquivado. Os bots do projeto não executam nem recebem delegação; o histórico continua consultável.</span>
          <button type="button" className="ui-button ui-button-sm" onClick={onToggleArchive}>
            <ArchiveRestore size={13} />
            Reativar projeto
          </button>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[980px] flex-col gap-6 px-6 py-6">
          {free ? (
            <>
              <div className="grid gap-4 md:grid-cols-2">
                <Section title="Escopo embutido">
                  <div className={cn(CARD, "p-4")}>
                    <div className="flex items-start gap-2.5">
                      <Layers size={16} className="mt-0.5 shrink-0 text-ink-secondary" />
                      <p className="text-[12.5px] leading-relaxed text-ink-secondary">
                        O Geral é o escopo padrão do app: reúne os bots originais, conversas livres, pastas visuais e salas livres. Não tem diretório de trabalho, AGENTS.md, chief nem bots de projeto — e não pode ser arquivado.
                      </p>
                    </div>
                  </div>
                </Section>
                <Section title="Memória compartilhada">
                  <div className={cn(CARD, "flex flex-col gap-2 p-4")}>
                    {project.sharedMemory.map((item) => (
                      <div key={item} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-secondary">
                        <Brain size={13} className="mt-1 shrink-0 text-ink-tertiary" />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </Section>
              </div>

              <Section title="Bots originais" hint={`${members.length} originais`}>
                <div className="flex flex-col gap-[2px]">
                  {members.map((member) => (
                    <BotListRow
                      key={member.botId}
                      bot={botOf(member.botId)}
                      originalBadge
                      onClick={() => onOpenBot("geral", member.botId)}
                    />
                  ))}
                </div>
              </Section>

              <div className="grid gap-4 md:grid-cols-2">
                <Section title="Pastas visuais dos bots originais" hint="organização visual">
                  <div className={cn(CARD, "divide-y divide-hairline/30")}>
                    {BOTS.map((bot) => (
                      <div key={bot.id} className="flex items-start gap-2.5 px-3.5 py-2.5">
                        <BotAvatar bot={bot} size={22} animated={false} />
                        <div className="min-w-0 flex-1">
                          <span className="block truncate text-[12px] font-medium text-ink">{bot.name}</span>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {bot.folders.map((folder) => (
                              <Tag key={folder} tone="muted"><Folder size={10} />{folder}</Tag>
                            ))}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </Section>
                <Section title="Salas livres" hint={`${project.rooms.length} salas`} action={<button type="button" className="text-[11.5px] text-ink-secondary hover:text-ink" onClick={() => onOpenSection("rooms")}>Ver todas</button>}>
                  <div className={cn(CARD, "divide-y divide-hairline/30")}>
                    {project.rooms.map((room) => {
                      const roomMembers = room.memberBotIds.map(botOf);
                      return (
                        <button
                          key={room.id}
                          type="button"
                          onClick={() => onOpenRoom("geral", room.id)}
                          className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-raised/40"
                        >
                          <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-hairline/40 bg-inset text-ink-secondary"><MessagesSquare size={15} /></span>
                          <div className="min-w-0 flex-1">
                            <span className="block truncate text-[12.5px] font-medium text-ink">{room.name}</span>
                            <span className="block truncate text-[11px] text-ink-secondary">{room.description}</span>
                          </div>
                          <div className="hidden items-center gap-1 sm:flex">
                            {roomMembers.slice(0, 3).map((member) => <BotAvatar key={member.id} bot={member} size={20} animated={false} />)}
                          </div>
                          <ChevronRight size={14} className="shrink-0 text-ink-tertiary" />
                        </button>
                      );
                    })}
                  </div>
                </Section>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <Section title="Workflows livres">
                  <div className={cn(CARD, "divide-y divide-hairline/30")}>
                    {project.workflows.map((workflow) => (
                      <div key={workflow.id} className="flex items-start gap-2.5 px-3.5 py-2.5">
                        <WorkflowIcon size={15} className="mt-0.5 shrink-0 text-ink-secondary" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[12.5px] font-medium text-ink">{workflow.name}</span>
                            <Tag tone="muted">{workflow.stepCount} passos</Tag>
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-ink-secondary">{workflow.description}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </Section>
                <Section title="Rotinas livres">
                  <div className={cn(CARD, "divide-y divide-hairline/30")}>
                    {project.routines.map((routine) => {
                      const owner = botOf(routine.ownerBotId);
                      return (
                        <div key={routine.id} className="flex items-center gap-2.5 px-3.5 py-2.5">
                          <Clock size={15} className="shrink-0 text-ink-secondary" />
                          <div className="min-w-0 flex-1">
                            <span className="block truncate text-[12.5px] font-medium text-ink">{routine.name}</span>
                            <span className="block truncate text-[11px] text-ink-secondary">{routine.schedule}</span>
                          </div>
                          <BotAvatar bot={owner} size={20} animated={false} />
                          <span className="hidden truncate text-[11px] text-ink-secondary sm:inline">{owner.name}</span>
                        </div>
                      );
                    })}
                  </div>
                </Section>
              </div>

              <Section
                title="Conversas livres"
                hint={`${projectConversations.length} threads no Geral`}
                action={<button type="button" className="inline-flex items-center gap-1 text-[11.5px] text-ink-secondary hover:text-ink" onClick={() => onViewConversations(geral)}>Ver em Conversas <ArrowUpRight size={11} /></button>}
              >
                <div className={cn(CARD, "divide-y divide-hairline/30")}>
                  {projectConversations.map((conversation) => {
                    const bot = botOf(conversation.botId);
                    return (
                      <button
                        key={conversation.id}
                        type="button"
                        onClick={() => onOpenConversation(conversation)}
                        className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-raised/40"
                      >
                        <BotAvatar bot={bot} size={24} animated={false} />
                        <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-ink">{conversation.title}</span>
                        <span className="hidden shrink-0 truncate text-[11px] text-ink-secondary sm:inline">{bot.name}</span>
                        {conversation.folder && <Tag tone="muted" className="hidden sm:inline-flex"><Folder size={10} />{conversation.folder}</Tag>}
                        <span className="shrink-0 text-[10.5px] tabular-nums text-ink-tertiary">{conversation.updatedAt}</span>
                        <ChevronRight size={14} className="shrink-0 text-ink-tertiary" />
                      </button>
                    );
                  })}
                </div>
              </Section>
            </>
          ) : (
            <>
              <div className="grid gap-4 md:grid-cols-2">
                <Section title="Diretório de trabalho">
                  <div className={cn(CARD, "p-4")}>
                    <div className="flex items-start gap-2.5">
                      <FolderOpen size={16} className="mt-0.5 shrink-0 text-ink-secondary" />
                      <div className="min-w-0 flex-1">
                        <code className="block break-all rounded-lg bg-inset px-2.5 py-1.5 font-mono text-[12px] text-ink">{project.cwd}</code>
                        <p className="mt-2 text-[11.5px] leading-relaxed text-ink-secondary">
                          Todos os membros do projeto executam neste diretório e compartilham os arquivos dele.
                        </p>
                      </div>
                    </div>
                  </div>
                </Section>
                <Section title="Chief">
                  {chief ? (
                    <div className={cn(CARD, "p-4")}>
                      <div className="flex items-start gap-3">
                        <BotAvatar bot={chief} size={38} animated={false} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-[13.5px] font-medium text-ink">{chief.name}</span>
                            <ChiefTag />
                          </div>
                          <p className="mt-0.5 text-[11.5px] text-ink-secondary">{chief.title}</p>
                          <p className="mt-2 text-[11.5px] leading-relaxed text-ink-secondary">
                            Coordena e delega apenas aos membros deste projeto. Não enxerga bots de fora.
                          </p>
                          <button type="button" className="ui-button ui-button-sm mt-3" onClick={() => onOpenBot(project.id, chief.id)}>
                            Abrir conversa da chief
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </Section>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <Section title="AGENTS.md" hint="lido do diretório de trabalho">
                  <div className={cn(CARD, "overflow-hidden")}>
                    <pre className="max-h-[210px] overflow-auto whitespace-pre-wrap px-4 py-3 font-mono text-[11.5px] leading-relaxed text-ink-secondary">{project.agentsMd}</pre>
                  </div>
                </Section>
                <Section title="Memória compartilhada" hint="visível só neste projeto">
                  <div className={cn(CARD, "flex flex-col gap-2 p-4")}>
                    {project.sharedMemory.map((item) => (
                      <div key={item} className="flex items-start gap-2 text-[12px] leading-relaxed text-ink-secondary">
                        <Brain size={13} className="mt-1 shrink-0 text-ink-tertiary" />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </Section>
              </div>

              <Section title="Elenco do projeto" hint={`${members.length} bots · ${members.filter((member) => member.role === "chief").length} chief`}>
                <div className="flex flex-col gap-[2px]">
                  {members.map((member) => (
                    <BotListRow
                      key={member.botId}
                      bot={botOf(member.botId)}
                      onClick={() => onOpenBot(project.id, member.botId)}
                    />
                  ))}
                </div>
              </Section>

              <div className="grid gap-4 md:grid-cols-2">
                <Section title="Pastas dos bots" hint="organização visual">
                  <div className={cn(CARD, "divide-y divide-hairline/30")}>
                    {members.map((member) => {
                      const bot = botOf(member.botId);
                      return (
                        <div key={bot.id} className="flex items-start gap-2.5 px-3.5 py-2.5">
                          <BotAvatar bot={bot} size={22} animated={false} />
                          <div className="min-w-0 flex-1">
                            <span className="block truncate text-[12px] font-medium text-ink">{bot.name}</span>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {member.folders.length > 0 ? member.folders.map((folder) => (
                                <Tag key={folder} tone="muted"><Folder size={10} />{folder}</Tag>
                              )) : <span className="text-[11px] text-ink-tertiary">Sem pastas visuais ainda</span>}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Section>
                <Section
                  title="Salas"
                  hint={`${project.rooms.length} salas do projeto`}
                  action={<button type="button" className="text-[11.5px] text-ink-secondary hover:text-ink" onClick={() => onOpenSection("rooms")}>Ver todas</button>}
                >
                  <div className={cn(CARD, "divide-y divide-hairline/30")}>
                    {project.rooms.map((room) => {
                      const roomMembers = room.memberBotIds.map(botOf);
                      return (
                        <button
                          key={room.id}
                          type="button"
                          onClick={() => onOpenRoom(project.id, room.id)}
                          className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-raised/40"
                        >
                          <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-hairline/40 bg-inset text-ink-secondary"><MessagesSquare size={15} /></span>
                          <div className="min-w-0 flex-1">
                            <span className="block truncate text-[12.5px] font-medium text-ink">{room.name}</span>
                            <span className="block truncate text-[11px] text-ink-secondary">{room.description}</span>
                          </div>
                          <div className="hidden items-center gap-1 sm:flex">
                            {roomMembers.slice(0, 3).map((member) => <BotAvatar key={member.id} bot={member} size={20} animated={false} />)}
                          </div>
                          <ChevronRight size={14} className="shrink-0 text-ink-tertiary" />
                        </button>
                      );
                    })}
                  </div>
                </Section>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <Section title="Workflows">
                  <div className={cn(CARD, "divide-y divide-hairline/30")}>
                    {project.workflows.map((workflow) => (
                      <div key={workflow.id} className="flex items-start gap-2.5 px-3.5 py-2.5">
                        <WorkflowIcon size={15} className="mt-0.5 shrink-0 text-ink-secondary" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[12.5px] font-medium text-ink">{workflow.name}</span>
                            <Tag tone="muted">{workflow.stepCount} passos</Tag>
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-ink-secondary">{workflow.description}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </Section>
                <Section title="Rotinas">
                  <div className={cn(CARD, "divide-y divide-hairline/30")}>
                    {project.routines.map((routine) => {
                      const owner = botOf(routine.ownerBotId);
                      return (
                        <div key={routine.id} className="flex items-center gap-2.5 px-3.5 py-2.5">
                          <Clock size={15} className="shrink-0 text-ink-secondary" />
                          <div className="min-w-0 flex-1">
                            <span className="block truncate text-[12.5px] font-medium text-ink">{routine.name}</span>
                            <span className="block truncate text-[11px] text-ink-secondary">{routine.schedule}</span>
                          </div>
                          <BotAvatar bot={owner} size={20} animated={false} />
                          <span className="hidden truncate text-[11px] text-ink-secondary sm:inline">{owner.name}</span>
                        </div>
                      );
                    })}
                  </div>
                </Section>
              </div>

              <Section
                title="Conversas do projeto"
                hint={`${projectConversations.length} conversas do projeto`}
                action={<button type="button" className="inline-flex items-center gap-1 text-[11.5px] text-ink-secondary hover:text-ink" onClick={() => onViewConversations(project)}>Ver em Conversas <ArrowUpRight size={11} /></button>}
              >
                <div className={cn(CARD, "divide-y divide-hairline/30")}>
                  {projectConversations.map((conversation) => {
                    const bot = botOf(conversation.botId);
                    return (
                      <button
                        key={conversation.id}
                        type="button"
                        onClick={() => onOpenConversation(conversation)}
                        className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-raised/40"
                      >
                        <BotAvatar bot={bot} size={24} animated={false} />
                        <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-ink">{conversation.title}</span>
                        <span className="hidden shrink-0 truncate text-[11px] text-ink-secondary sm:inline">{bot.name}</span>
                        {conversation.folder && <Tag tone="muted" className="hidden sm:inline-flex"><Folder size={10} />{conversation.folder}</Tag>}
                        <span className="shrink-0 text-[10.5px] tabular-nums text-ink-tertiary">{conversation.updatedAt}</span>
                        <ChevronRight size={14} className="shrink-0 text-ink-tertiary" />
                      </button>
                    );
                  })}
                </div>
              </Section>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

function ProjectBotsPage({
  project,
  rightPanelOpen,
  onToggleRightPanel,
  onOpenBot,
  onOpenAddBot,
}: {
  project: MockProject;
  rightPanelOpen: boolean;
  onToggleRightPanel: () => void;
  onOpenBot: (projectId: ProjectId, botId: string) => void;
  onOpenAddBot: () => void;
}) {
  const members = membersOf(project);
  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-app text-ink">
      <header className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-hairline/40 px-6 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11.5px] text-ink-secondary">
            <span aria-hidden>{project.emoji}</span>
            <span className="truncate">{project.name}</span>
            <ChevronRight size={11} />
            <span>Bots</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[17px] font-semibold leading-6 text-ink">{project.builtIn ? "Bots originais" : "Bots do projeto"}</h1>
            <Tag tone="neutral">{members.length} {project.builtIn ? "originais" : "bots"}</Tag>
            {project.archived && <Tag tone="warning"><Archive size={10} />Arquivado</Tag>}
          </div>
          <p className="mt-1 text-[12px] text-ink-secondary">
            {project.builtIn
              ? "Os bots originais vivem no Geral com conversas livres, pastas e estado próprio."
              : "Cada bot participa do projeto com estado próprio, isolado do original."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!project.builtIn && (
            <button type="button" className="ui-button ui-button-sm" onClick={onOpenAddBot}>
              <Plus size={13} />
              Adicionar bot
            </button>
          )}
          <PanelToggleButton open={rightPanelOpen} onToggle={onToggleRightPanel} />
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-[2px] px-6 py-5">
          {members.map((member) => (
            <BotListRow
              key={member.botId}
              bot={botOf(member.botId)}
              originalBadge={Boolean(project.builtIn)}
              onClick={() => onOpenBot(project.id, member.botId)}
            />
          ))}
        </div>
      </div>
    </main>
  );
}

function ProjectRoomsPage({
  project,
  rightPanelOpen,
  onToggleRightPanel,
  onOpenRoom,
}: {
  project: MockProject;
  rightPanelOpen: boolean;
  onToggleRightPanel: () => void;
  onOpenRoom: (projectId: ProjectId, roomId: string) => void;
}) {
  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-app text-ink">
      <header className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-hairline/40 px-6 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11.5px] text-ink-secondary">
            <span aria-hidden>{project.emoji}</span>
            <span className="truncate">{project.name}</span>
            <ChevronRight size={11} />
            <span>Chats em grupo</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[17px] font-semibold leading-6 text-ink">Chats em grupo</h1>
            <Tag tone="neutral">{project.rooms.length} salas</Tag>
            {project.archived && <Tag tone="warning"><Archive size={10} />Arquivado</Tag>}
          </div>
          <p className="mt-1 text-[12px] text-ink-secondary">
            {project.builtIn
              ? "Salas livres entre os bots originais no Projeto Geral."
              : `Salas em que os membros de ${project.name} conversam juntos no projeto.`}
          </p>
        </div>
        <PanelToggleButton open={rightPanelOpen} onToggle={onToggleRightPanel} />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-2.5 px-6 py-5">
          {project.rooms.map((room) => {
            const members = room.memberBotIds.map(botOf);
            const last = room.messages.at(-1);
            const lastAuthor = last?.from === "bot" && last.authorId ? botOf(last.authorId) : undefined;
            return (
              <button
                key={room.id}
                type="button"
                onClick={() => onOpenRoom(project.id, room.id)}
                className="flex w-full flex-col gap-3 rounded-xl border border-hairline/40 bg-card p-4 text-left transition-colors hover:border-hairline hover:bg-raised/40"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-hairline/40 bg-inset text-ink-secondary">
                      <MessagesSquare size={17} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-[13.5px] font-medium text-ink">{room.name}</span>
                        <Tag tone="muted">{members.length} membros</Tag>
                      </div>
                      <p className="mt-0.5 truncate text-[12px] text-ink-secondary">{room.description}</p>
                      {last && (
                        <p className="mt-1 truncate text-[11.5px] leading-4 text-ink-secondary">
                          {lastAuthor ? `${lastAuthor.name}: ` : "Você: "}{last.text}
                        </p>
                      )}
                    </div>
                  </div>
                  <ChevronRight size={15} className="mt-1 shrink-0 text-ink-tertiary" />
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-hairline/30 pt-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <div className="flex shrink-0 items-center gap-1">
                      {members.map((member) => <BotAvatar key={member.id} bot={member} size={20} animated={false} />)}
                    </div>
                    <span className="truncate text-[11.5px] text-ink-secondary">{members.map((member) => member.name).join(", ")}</span>
                  </div>
                  <span className="shrink-0 text-[10.5px] text-ink-tertiary">{room.updatedAt}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </main>
  );
}

function BotProfilePanel({ bot, projects, onOpenInstance, onClose }: { bot: MockBot; projects: MockProject[]; onOpenInstance: (projectId: ProjectId, botId: string) => void; onClose: () => void }) {
  const geral = projects.find((project) => project.id === "geral") ?? projects[0]!;
  const participations = projects
    .filter((project) => !project.builtIn && project.instances.some((instance) => instance.botId === bot.id))
    .map((project) => ({ project, instance: project.instances.find((instance) => instance.botId === bot.id)! }));
  return (
    <SidePanel title="Perfil do bot" onClose={onClose}>
      <div className="flex items-start gap-3">
        <BotAvatar bot={bot} size={46} animated={false} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[15px] font-semibold text-ink">{bot.name}</span>
            <OriginalTag />
            <ProjectTag project={geral} />
          </div>
          <p className="mt-0.5 text-[12px] leading-relaxed text-ink-secondary">{bot.title}</p>
        </div>
      </div>
      <section className="flex flex-col gap-2">
        <PanelLabel>Também participa de projetos</PanelLabel>
        <div className="flex flex-col gap-2">
          {participations.map(({ project, instance }) => (
            <button
              key={project.id}
              type="button"
              onClick={() => onOpenInstance(project.id, bot.id)}
              className="flex w-full items-center gap-2.5 rounded-xl border border-hairline/40 bg-card p-3 text-left transition-colors hover:bg-raised/40"
            >
              <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg border border-hairline/40 bg-inset text-[15px]">{project.emoji}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-[12.5px] font-medium text-ink">{project.name}</span>
                  {instance.role === "chief" ? <ChiefTag /> : <MemberTag />}
                </div>
                <span className="mt-1 block truncate text-[11px] text-ink-secondary">
                  {instance.folders.length > 0 ? `Pastas: ${instance.folders.join(", ")}` : "Sem pastas visuais"}
                </span>
              </div>
              <ChevronRight size={14} className="shrink-0 text-ink-tertiary" />
            </button>
          ))}
        </div>
        <p className="text-[11.5px] leading-relaxed text-ink-secondary">
          No Geral ele vive como bot original, com pastas e conversas livres próprias.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <PanelLabel>Pastas visuais</PanelLabel>
        <div className="flex flex-wrap gap-1.5">
          {bot.folders.map((folder) => (
            <Tag key={folder} tone="muted" className="px-2 py-1 text-[11px]"><Folder size={11} />{folder}</Tag>
          ))}
        </div>
        <p className="text-[11.5px] leading-relaxed text-ink-secondary">
          Organizam conversas livres dentro do original; não são contexto de projeto.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <PanelLabel>Herança e isolamento</PanelLabel>
        <div className={cn(CARD, "flex flex-col gap-3 p-3.5")}>
          <div className="flex items-start gap-2.5">
            <GitBranch size={14} className="mt-0.5 shrink-0 text-ink-secondary" />
            <p className="text-[12px] leading-relaxed text-ink-secondary">
              Em cada projeto, o bot herda ao vivo nome, avatar, título, descrição, SOUL e modelo padrão do original.
            </p>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck size={14} className="mt-0.5 shrink-0 text-ink-secondary" />
            <p className="text-[12px] leading-relaxed text-ink-secondary">
              Memória, skills, rotinas, permissões, workspace e histórico são próprios em cada projeto.
            </p>
          </div>
          <div className="flex items-start gap-2.5">
            <Layers size={14} className="mt-0.5 shrink-0 text-ink-secondary" />
            <p className="text-[12px] leading-relaxed text-ink-secondary">
              O original nunca lê a memória dos bots de projetos, e o chief do projeto só enxerga membros daquele projeto.
            </p>
          </div>
        </div>
      </section>
    </SidePanel>
  );
}

function ProjectPanel({
  project,
  onOpenSection,
  onViewConversations,
  onClose,
}: {
  project: MockProject;
  onOpenSection: (project: MockProject, section: Section) => void;
  onViewConversations: (project: MockProject) => void;
  onClose: () => void;
}) {
  const members = membersOf(project);
  const chief = project.chiefBotId ? botOf(project.chiefBotId) : undefined;
  const stats: Array<[string, string | number]> = [
    [project.builtIn ? "Originais" : "Bots", members.length],
    ["Salas", project.rooms.length],
    ["Workflows", project.workflows.length],
    ["Rotinas", project.routines.length],
  ];
  return (
    <SidePanel title="Sobre o projeto" onClose={onClose}>
      <div className="flex items-start gap-3">
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl border border-hairline/40 bg-card text-[20px]">{project.emoji}</span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[15px] font-semibold text-ink">{project.name}</span>
            {project.builtIn ? <Tag tone="neutral">Embutido</Tag> : <Tag tone="neutral">Projeto</Tag>}
            {project.archived && <Tag tone="warning"><Archive size={10} />Arquivado</Tag>}
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-ink-secondary">{project.description}</p>
        </div>
      </div>
      <section className="flex flex-col gap-2">
        <PanelLabel>Resumo</PanelLabel>
        <div className={cn(CARD, "p-3.5")}>
          <div className="grid grid-cols-2 gap-3">
            {stats.map(([label, value]) => (
              <div key={label}>
                <span className="block text-[10.5px] text-ink-tertiary">{label}</span>
                <span className="block text-[15px] font-semibold tabular-nums text-ink">{value}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="flex flex-col gap-2">
        <PanelLabel>Contexto</PanelLabel>
        <div className={cn(CARD, "flex flex-col gap-3 p-3.5")}>
          <DetailRow label="Diretório">
            {project.cwd ? <code className="break-all font-mono text-[11.5px] text-ink-secondary">{project.cwd}</code> : <span className="text-ink-secondary">Sem diretório (escopo embutido)</span>}
          </DetailRow>
          <DetailRow label="Chief">
            {chief ? (
              <span className="inline-flex items-center gap-1.5">
                <BotAvatar bot={chief} size={18} animated={false} />
                <span>{chief.name}</span>
              </span>
            ) : <span className="text-ink-secondary">Sem chief — você coordena os originais</span>}
          </DetailRow>
          <DetailRow label="Estado">
            <span className="text-[11.5px] leading-5 text-ink-secondary">
              {project.builtIn
                ? "Conversas livres, pastas e workflows livres."
                : "Cada bot do projeto tem estado próprio, isolado do bot original."}
            </span>
          </DetailRow>
        </div>
      </section>
      <section className="flex flex-col gap-2">
        <PanelLabel>Atalhos</PanelLabel>
        <div className={cn(CARD, "flex flex-col divide-y divide-hairline/30")}>
          <PanelLink icon={House} label="Home do projeto" onClick={() => onOpenSection(project, "home")} />
          <PanelLink icon={Bot} label={project.builtIn ? "Bots originais" : "Bots do projeto"} onClick={() => onOpenSection(project, "bots")} />
          <PanelLink icon={MessagesSquare} label="Chats em grupo" onClick={() => onOpenSection(project, "rooms")} />
          <PanelLink icon={MessageSquare} label="Ver conversas em Conversas" onClick={() => onViewConversations(project)} />
        </div>
      </section>
    </SidePanel>
  );
}

function PanelLink({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-[12px] text-ink-secondary transition-colors hover:bg-raised/40 hover:text-ink">
      <Icon size={14} className="shrink-0 text-ink-tertiary" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <ChevronRight size={13} className="shrink-0 text-ink-tertiary" />
    </button>
  );
}

function InstancePanel({
  bot,
  project,
  conversation,
  role,
  onOpenOriginal,
  onOpenConversation,
  onClose,
}: {
  bot: MockBot;
  project: MockProject;
  conversation: MockConversation;
  role?: "chief" | "member";
  onOpenOriginal: () => void;
  onOpenConversation: () => void;
  onClose: () => void;
}) {
  return (
    <SidePanel title="Bot no projeto" onClose={onClose}>
      <div className="flex items-start gap-3">
        <BotAvatar bot={bot} size={46} animated={false} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[15px] font-semibold text-ink">{bot.name}</span>
            {role === "chief" ? <ChiefTag /> : <MemberTag />}
          </div>
          <p className="mt-0.5 text-[12px] leading-relaxed text-ink-secondary">{bot.title}</p>
          <div className="mt-1.5"><ProjectTag project={project} /></div>
        </div>
      </div>
      <section className="flex flex-col gap-2">
        <PanelLabel>Contexto</PanelLabel>
        <div className={cn(CARD, "flex flex-col gap-3 p-3.5")}>
          <DetailRow label="Projeto">
            <span className="inline-flex items-center gap-1.5"><span aria-hidden>{project.emoji}</span>{project.name}</span>
          </DetailRow>
          <DetailRow label="Diretório">
            <code className="break-all font-mono text-[11.5px] text-ink-secondary">{project.cwd}</code>
          </DetailRow>
          <DetailRow label="Pasta">
            {conversation.folder ? (
              <span className="inline-flex items-center gap-1.5"><Folder size={12} className="text-ink-tertiary" />{conversation.folder}</span>
            ) : <span className="text-ink-secondary">Sem pasta</span>}
          </DetailRow>
          <DetailRow label="Modelo">
            <span>{conversation.model || bot.model}</span>
          </DetailRow>
          <DetailRow label="Estado">
            <span className="inline-flex items-center gap-1.5 text-[11.5px] leading-5 text-ink-secondary">
              <ShieldCheck size={12} className="shrink-0 text-ink-tertiary" />
              Próprio do bot no projeto · isolado do original
            </span>
          </DetailRow>
        </div>
      </section>
      <section className="flex flex-col gap-2">
        <PanelLabel>Herança ao vivo</PanelLabel>
        <div className={cn(CARD, "p-3.5")}>
          <p className="text-[12px] leading-relaxed text-ink-secondary">
            Nome, avatar, título, descrição, SOUL e modelo padrão de <span className="font-medium text-ink">{bot.name}</span> são herdados ao vivo do bot original. Memória, skills, rotinas, permissões e histórico são só deste bot em {project.name}.
          </p>
        </div>
      </section>
      <section className="flex flex-col gap-2">
        <PanelLabel>Onde aparece</PanelLabel>
        <div className={cn(CARD, "flex flex-col gap-2 p-3.5")}>
          <p className="text-[12px] leading-relaxed text-ink-secondary">
            Esta conversa é uma conversa do projeto. O mesmo registro aparece em Projetos › {project.name} › Bots e em Conversas.
          </p>
          <div className="flex flex-col gap-1.5">
            <button type="button" className="ui-button ui-button-sm w-full justify-start" onClick={onOpenOriginal}>
              <Bot size={13} />
              Ver bot original em Bots
            </button>
            <button type="button" className="ui-button ui-button-sm w-full justify-start" onClick={onOpenConversation}>
              <ArrowUpRight size={13} />
              Abrir em Conversas
            </button>
          </div>
        </div>
      </section>
    </SidePanel>
  );
}

function RoomPanel({ room, project, onClose }: { room: ProjectRoom; project: MockProject; onClose: () => void }) {
  const members = room.memberBotIds.map(botOf);
  return (
    <SidePanel title="Sala do projeto" onClose={onClose}>
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-hairline/40 bg-card text-ink-secondary">
          <MessagesSquare size={20} />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[15px] font-semibold text-ink">{room.name}</span>
            <ProjectTag project={project} />
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-ink-secondary">{room.description}</p>
        </div>
      </div>
      <section className="flex flex-col gap-2">
        <PanelLabel>Membros ({members.length})</PanelLabel>
        <div className={cn(CARD, "flex flex-col divide-y divide-hairline/30")}>
          {members.map((member) => {
            const instance = project.instances.find((candidate) => candidate.botId === member.id);
            return (
              <div key={member.id} className="flex items-center gap-2.5 px-3.5 py-2.5">
                <BotAvatar bot={member} size={26} animated={false} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-[12.5px] font-medium text-ink">{member.name}</span>
                    {project.builtIn && <OriginalTag />}
                    {instance?.role === "chief" && <ChiefTag />}
                  </div>
                  <p className="truncate text-[11px] text-ink-secondary">{member.title}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>
      <section className="flex flex-col gap-2">
        <PanelLabel>Contexto</PanelLabel>
        <div className={cn(CARD, "flex flex-col gap-3 p-3.5")}>
          <DetailRow label="Projeto">
            <span className="inline-flex items-center gap-1.5"><span aria-hidden>{project.emoji}</span>{project.name}</span>
          </DetailRow>
          <DetailRow label="Diretório">
            {project.cwd ? (
              <code className="break-all font-mono text-[11.5px] text-ink-secondary">{project.cwd}</code>
            ) : <span className="text-ink-secondary">Sem diretório (escopo embutido)</span>}
          </DetailRow>
          <DetailRow label="Mensagens">
            <span className="tabular-nums">{room.messages.length}</span>
          </DetailRow>
        </div>
        <p className="text-[11.5px] leading-relaxed text-ink-secondary">
          {project.builtIn
            ? "Sala livre do Projeto Geral: participam apenas os bots originais."
            : "Os membros respondem no contexto deste projeto e compartilham o diretório de trabalho."}
        </p>
      </section>
    </SidePanel>
  );
}

function ConversationContextPanel({
  conversation,
  project,
  bot,
  onOpenInProjects,
  onOpenInBots,
  onClose,
}: {
  conversation: MockConversation;
  project: MockProject;
  bot: MockBot;
  onOpenInProjects: () => void;
  onOpenInBots: () => void;
  onClose: () => void;
}) {
  const isOriginal = conversation.ownerKind === "original";
  const instance = !isOriginal ? project.instances.find((candidate) => candidate.botId === bot.id) : undefined;
  return (
    <SidePanel title="Contexto da conversa" onClose={onClose}>
      <div className="flex items-start gap-3">
        <BotAvatar bot={bot} size={44} animated={false} />
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold leading-5 text-ink">{conversation.title}</h3>
          <p className="mt-0.5 text-[12px] text-ink-secondary">{bot.name} · {bot.title}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {isOriginal && <OriginalTag />}
            {instance?.role === "chief" && <ChiefTag />}
            <ProjectTag project={project} />
            {conversation.folder && <Tag tone="muted"><Folder size={10} />{conversation.folder}</Tag>}
          </div>
        </div>
      </div>
      <section className="flex flex-col gap-2">
        <PanelLabel>Contexto</PanelLabel>
        <div className={cn(CARD, "flex flex-col gap-3 p-3.5")}>
          <DetailRow label="Projeto">
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <span aria-hidden>{project.emoji}</span>
              <span>{project.name}</span>
              {project.builtIn && <Tag tone="muted">Embutido</Tag>}
              {project.archived && <Tag tone="warning">Arquivado</Tag>}
            </span>
          </DetailRow>
          <DetailRow label="Dono">
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <span>{bot.name}</span>
              {isOriginal ? (
                <span className="text-ink-secondary">· Original no Geral</span>
              ) : (
                <span className="text-ink-secondary">· {project.name}</span>
              )}
            </span>
          </DetailRow>
          <DetailRow label="Pasta">
            {conversation.folder ? (
              <span className="inline-flex items-center gap-1.5"><Folder size={12} className="text-ink-tertiary" />{conversation.folder}</span>
            ) : <span className="text-ink-secondary">Sem pasta</span>}
          </DetailRow>
          <DetailRow label="Diretório">
            {project.cwd ? (
              <code className="break-all font-mono text-[11.5px] text-ink-secondary">{project.cwd}</code>
            ) : <span className="text-ink-secondary">Conversa livre · sem diretório de projeto</span>}
          </DetailRow>
          <DetailRow label="Memória">
            <span className="inline-flex items-start gap-1.5 text-[11.5px] leading-5 text-ink-secondary">
              <ShieldCheck size={12} className="mt-1 shrink-0 text-ink-tertiary" />
              {isOriginal
                ? "Do bot original · isolada dos bots de projetos"
                : `Própria de ${bot.name} em ${project.name} · isolada do original`}
            </span>
          </DetailRow>
          <DetailRow label="Modelo">
            <span>{conversation.model || bot.model}</span>
          </DetailRow>
          <DetailRow label="Atualizada">
            <span className="text-ink-secondary">{conversation.updatedAt}</span>
          </DetailRow>
        </div>
      </section>
      <section className="flex flex-col gap-2">
        <PanelLabel>Onde aparece</PanelLabel>
        <div className={cn(CARD, "flex flex-col gap-2.5 p-3.5")}>
          {isOriginal ? (
            <>
              <p className="text-[12px] leading-relaxed text-ink-secondary">
                Conversa livre do bot original no Projeto Geral. O mesmo registro aparece no Geral e em Bots › {bot.name}.
              </p>
              <button type="button" className="ui-button ui-button-sm w-full justify-start" onClick={onOpenInBots}>
                <ArrowUpRight size={13} />
                Abrir em Bots › {bot.name}
              </button>
            </>
          ) : (
            <>
              <p className="text-[12px] leading-relaxed text-ink-secondary">
                Esta conversa pertence a <span className="font-medium text-ink">{bot.name}</span> em <span className="font-medium text-ink">{project.name}</span>. O mesmo registro aparece aqui e na visão do projeto.
              </p>
              <button type="button" className="ui-button ui-button-sm w-full justify-start" onClick={onOpenInProjects}>
                <ArrowUpRight size={13} />
                Também em Projetos › {project.name}
              </button>
            </>
          )}
        </div>
      </section>
    </SidePanel>
  );
}

function AddBotDialog({ project, onAdd, onClose }: { project: MockProject; onAdd: (botId: string) => void; onClose: () => void }) {
  const memberIds = new Set(project.instances.map((instance) => instance.botId));
  return (
    <div
      role="presentation"
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
    >
      <div role="dialog" aria-modal="true" aria-label={`Adicionar bot a ${project.name}`} className="w-full max-w-[440px] rounded-2xl border border-hairline/50 bg-panel p-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">Adicionar bot a {project.name}</h2>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-secondary">
              Cada bot entra no projeto com memória, rotinas e histórico próprios — isolado do original.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" title="Fechar" className="rounded-md p-1.5 text-ink-secondary hover:bg-control hover:text-ink">
            <X size={16} />
          </button>
        </div>
        <div className="mt-4 flex flex-col gap-1.5">
          {BOTS.map((bot) => {
            const already = memberIds.has(bot.id);
            return (
              <div key={bot.id} className="flex items-center gap-3 rounded-xl border border-hairline/40 bg-card px-3 py-2.5">
                <BotAvatar bot={bot} size={30} animated={false} />
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-medium text-ink">{bot.name}</span>
                  <span className="block truncate text-[11px] text-ink-secondary">{bot.title}</span>
                </div>
                {already ? (
                  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-ink-tertiary"><Check size={12} />Já participa</span>
                ) : (
                  <button type="button" className="ui-button ui-button-sm shrink-0" onClick={() => onAdd(bot.id)}>
                    <Plus size={12} />
                    Adicionar
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex justify-end">
          <button type="button" className="ui-button ui-button-sm" onClick={onClose}>Fechar</button>
        </div>
      </div>
    </div>
  );
}

const URL_PARAMS = new URLSearchParams(window.location.search);
const REQUESTED_SKIN = URL_PARAMS.get("skin");
const PREVIEW_SKIN: SkinId = REQUESTED_SKIN && (SKIN_IDS as readonly string[]).includes(REQUESTED_SKIN) ? (REQUESTED_SKIN as SkinId) : readSkin();
applySkin(PREVIEW_SKIN);
applyFont(readFont());
const INITIAL_VIEW: View = (() => {
  const value = URL_PARAMS.get("view");
  return value === "bots" || value === "projects" || value === "conversations" ? value : "projects";
})();
const INITIAL_PROJECT: ProjectId = (() => {
  const value = URL_PARAMS.get("project");
  return value === "geral" || value === "mobiusbot" || value === "site-empresa" ? value : "mobiusbot";
})();
const INITIAL_SECTION: Section = (() => {
  const value = URL_PARAMS.get("section");
  return value === "home" || value === "bots" || value === "rooms" ? value : "home";
})();
const INITIAL_PROJECT_RECORD = PROJECTS_INITIAL.find((project) => project.id === INITIAL_PROJECT) ?? PROJECTS_INITIAL[0]!;
const INITIAL_PROJECT_BOT = (() => {
  if (INITIAL_VIEW !== "projects" || INITIAL_SECTION !== "bots") return null;
  const memberIds = new Set(membersOf(INITIAL_PROJECT_RECORD).map((member) => member.botId));
  const requested = URL_PARAMS.get("bot");
  if (requested && memberIds.has(requested)) return { projectId: INITIAL_PROJECT, botId: requested };
  const latest = latestProjectConversation(CONVERSATIONS_INITIAL, INITIAL_PROJECT_RECORD);
  return latest && memberIds.has(latest.botId) ? { projectId: INITIAL_PROJECT, botId: latest.botId } : null;
})();
const INITIAL_OPEN_ROOM = (() => {
  if (INITIAL_VIEW !== "projects" || INITIAL_SECTION !== "rooms") return null;
  const requested = URL_PARAMS.get("room");
  if (requested && INITIAL_PROJECT_RECORD.rooms.some((room) => room.id === requested)) {
    return { projectId: INITIAL_PROJECT, roomId: requested };
  }
  const latest = latestRoomFor(INITIAL_PROJECT_RECORD);
  return latest ? { projectId: INITIAL_PROJECT, roomId: latest.id } : null;
})();
const INITIAL_CONVERSATION_ID = (() => {
  const value = URL_PARAMS.get("thread");
  if (value && CONVERSATIONS_INITIAL.some((conversation) => conversation.id === value)) return value;
  if (INITIAL_VIEW === "projects" && INITIAL_SECTION === "bots") {
    const latest = INITIAL_PROJECT_BOT
      ? latestConversationFor(CONVERSATIONS_INITIAL, INITIAL_PROJECT_BOT.projectId, INITIAL_PROJECT_BOT.botId)
      : latestProjectConversation(CONVERSATIONS_INITIAL, INITIAL_PROJECT_RECORD);
    if (latest) return latest.id;
  }
  return "conv-mobius-mimir";
})();

function Preview() {
  const [view, setView] = useState<View>(INITIAL_VIEW);
  const [query, setQuery] = useState("");
  const [selectedBotId, setSelectedBotId] = useState("mimir");
  const [projects, setProjects] = useState<MockProject[]>(PROJECTS_INITIAL);
  const [conversations, setConversations] = useState<MockConversation[]>(CONVERSATIONS_INITIAL);
  const [activeProjectId, setActiveProjectId] = useState<ProjectId>(INITIAL_PROJECT);
  const [activeSection, setActiveSection] = useState<Section>(INITIAL_SECTION);
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({ geral: true, mobiusbot: true, "site-empresa": true });
  const [openProjectBot, setOpenProjectBot] = useState<{ projectId: ProjectId; botId: string } | null>(INITIAL_PROJECT_BOT);
  const [openRoom, setOpenRoom] = useState<{ projectId: ProjectId; roomId: string } | null>(INITIAL_OPEN_ROOM);
  const [selectedConversationId, setSelectedConversationId] = useState(INITIAL_CONVERSATION_ID);
  const [convFilter, setConvFilter] = useState<ConvFilter>("all");
  const [convProjectFilter, setConvProjectFilter] = useState<ProjectFilter>("all");
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [addBotProject, setAddBotProject] = useState<ProjectId | null>(null);

  const projectsById = (id: ProjectId) => projects.find((project) => project.id === id) ?? projects[0]!;
  const activeProject = projectsById(activeProjectId);
  const geralProject = projectsById("geral");
  const selectedBot = botOf(selectedBotId);
  const activeConversation = conversations.find((conversation) => conversation.id === selectedConversationId)
    ?? conversations.find((conversation) => conversation.id === "conv-mobius-mimir")
    ?? conversations[0]!;
  const activeConversationProject = projectsById(activeConversation.projectId);
  const activeConversationBot = botOf(activeConversation.botId);
  const toggleRightPanel = () => setRightPanelOpen((open) => !open);

  const changeView = (next: View) => {
    setView(next);
    setQuery("");
  };

  const selectOriginalBot = (botId: string) => {
    setSelectedBotId(botId);
    const latest = latestFreeConversation(conversations, botId);
    if (latest) setSelectedConversationId(latest.id);
  };

  const openProjectSection = (projectId: ProjectId, section: Section) => {
    const project = projectsById(projectId);
    setActiveProjectId(projectId);
    setActiveSection(section);
    setOpenProjectBot(null);
    setOpenRoom(null);
    setExpandedProjects((previous) => ({ ...previous, [projectId]: true }));
    if (section === "bots") {
      const latest = latestProjectConversation(conversations, project);
      if (latest) {
        setOpenProjectBot({ projectId, botId: latest.botId });
        setSelectedConversationId(latest.id);
      }
    } else if (section === "rooms") {
      const latest = latestRoomFor(project);
      if (latest) setOpenRoom({ projectId, roomId: latest.id });
    }
  };

  const openProjectBotFor = (projectId: ProjectId, botId: string) => {
    setView("projects");
    setQuery("");
    setActiveProjectId(projectId);
    setActiveSection("bots");
    setOpenProjectBot({ projectId, botId });
    setOpenRoom(null);
    setExpandedProjects((previous) => ({ ...previous, [projectId]: true }));
    const latest = latestConversationFor(conversations, projectId, botId);
    if (latest) setSelectedConversationId(latest.id);
  };

  const openRoomFor = (projectId: ProjectId, roomId: string) => {
    setView("projects");
    setQuery("");
    setActiveProjectId(projectId);
    setActiveSection("rooms");
    setOpenRoom({ projectId, roomId });
    setOpenProjectBot(null);
    setExpandedProjects((previous) => ({ ...previous, [projectId]: true }));
  };

  const openConversationInProjects = (conversation: MockConversation) => {
    if (conversation.projectId === "geral") {
      openOriginalInBots(conversation.botId);
      return;
    }
    openProjectBotFor(conversation.projectId, conversation.botId);
    setSelectedConversationId(conversation.id);
  };

  const openOriginalInBots = (botId: string) => {
    setView("bots");
    setQuery("");
    setSelectedBotId(botId);
    const latest = latestFreeConversation(conversations, botId);
    if (latest) setSelectedConversationId(latest.id);
  };

  const openConversationInConversations = (conversation: MockConversation) => {
    setView("conversations");
    setQuery("");
    setConvFilter("all");
    setConvProjectFilter("all");
    setSelectedConversationId(conversation.id);
  };

  const viewProjectConversations = (project: MockProject) => {
    setView("conversations");
    setQuery("");
    if (project.builtIn) {
      setConvFilter("free");
      setConvProjectFilter("all");
      const first = conversations.filter((conversation) => conversation.projectId === "geral").sort((a, b) => b.order - a.order)[0];
      if (first) setSelectedConversationId(first.id);
    } else {
      setConvFilter("project");
      setConvProjectFilter(project.id);
      const first = conversations.filter((conversation) => conversation.projectId === project.id).sort((a, b) => b.order - a.order)[0];
      if (first) setSelectedConversationId(first.id);
    }
  };

  const toggleArchive = (projectId: ProjectId) => {
    setProjects((previous) => previous.map((project) => project.id === projectId && !project.builtIn ? { ...project, archived: !project.archived } : project));
  };

  const addInstance = (projectId: ProjectId, botId: string) => {
    const project = projectsById(projectId);
    if (project.instances.some((instance) => instance.botId === botId)) return;
    const bot = botOf(botId);
    const threadId = `conv-${projectId}-${botId}-novo`;
    setProjects((previous) => previous.map((candidate) => candidate.id === projectId
      ? { ...candidate, instances: [...candidate.instances, { botId, role: "member", folders: [] }] }
      : candidate));
    setConversations((previous) => [...previous, {
      id: threadId,
      title: "Primeira conversa no projeto",
      botId,
      projectId,
      ownerKind: "instance",
      updatedAt: "Agora",
      order: 1000,
      model: bot.model,
      messages: [{
        id: `${threadId}-m1`,
        from: "bot",
        authorId: botId,
        text: `Olá! Sou ${bot.name} em ${project.name}. Meu estado começa vazio neste projeto: memória, skills, rotinas, permissões e histórico são só meus aqui, separados do bot original.`,
        at: "Agora",
      }],
    }]);
    setAddBotProject(null);
    setView("projects");
    setQuery("");
    setActiveProjectId(projectId);
    setActiveSection("bots");
    setOpenProjectBot({ projectId, botId });
    setOpenRoom(null);
    setExpandedProjects((previous) => ({ ...previous, [projectId]: true }));
    setSelectedConversationId(threadId);
  };

  const handleFilter = (filter: ConvFilter) => {
    setConvFilter(filter);
    setConvProjectFilter("all");
  };

  const handleProjectFilter = (value: ProjectFilter) => {
    setConvProjectFilter(value);
    if (value !== "all") setConvFilter("project");
  };

  const activeProjectMembers = membersOf(activeProject);
  const projectChatConversation = openProjectBot ? latestConversationFor(conversations, openProjectBot.projectId, openProjectBot.botId) : undefined;
  const projectChatFallback: MockConversation | null = openProjectBot && !projectChatConversation ? {
    id: `empty-${openProjectBot.projectId}-${openProjectBot.botId}`,
    title: "Nova conversa",
    botId: openProjectBot.botId,
    projectId: openProjectBot.projectId,
    ownerKind: openProjectBot.projectId === "geral" ? "original" : "instance",
    updatedAt: "Agora",
    order: 0,
    model: botOf(openProjectBot.botId).model,
    messages: [],
  } : null;
  const activeRoom = openRoom && openRoom.projectId === activeProject.id
    ? activeProject.rooms.find((room) => room.id === openRoom.roomId)
    : undefined;

  let main: ReactNode;
  if (view === "bots") {
    const conversation = latestFreeConversation(conversations, selectedBotId) ?? activeConversation;
    main = (
      <ChatShell
        key={`bots-${conversation.id}`}
        bot={selectedBot}
        conversation={conversation}
        project={geralProject}
        ownerKind="original"
        archivedNotice={null}
        rightPanelOpen={rightPanelOpen}
        onToggleRightPanel={toggleRightPanel}
      />
    );
  } else if (view === "conversations") {
    const role = activeConversation.ownerKind === "instance"
      ? activeConversationProject.instances.find((instance) => instance.botId === activeConversation.botId)?.role
      : undefined;
    main = (
      <ChatShell
        key={`conversations-${activeConversation.id}`}
        bot={activeConversationBot}
        conversation={activeConversation}
        project={activeConversationProject}
        ownerKind={activeConversation.ownerKind}
        role={role}
        contextLink={activeConversation.projectId !== "geral" ? {
          label: `Também em Projetos › ${activeConversationProject.name}`,
          onClick: () => openConversationInProjects(activeConversation),
        } : undefined}
        archivedNotice={activeConversationProject.archived ? "Projeto arquivado — histórico visível, execução pausada." : null}
        rightPanelOpen={rightPanelOpen}
        onToggleRightPanel={toggleRightPanel}
      />
    );
  } else if (activeSection === "home") {
    main = (
      <ProjectHome
        project={activeProject}
        projects={projects}
        conversations={conversations}
        rightPanelOpen={rightPanelOpen}
        onToggleRightPanel={toggleRightPanel}
        onOpenAddBot={() => setAddBotProject(activeProject.id)}
        onToggleArchive={() => toggleArchive(activeProject.id)}
        onOpenBot={openProjectBotFor}
        onOpenSection={(section) => openProjectSection(activeProject.id, section)}
        onOpenRoom={openRoomFor}
        onViewConversations={viewProjectConversations}
        onOpenConversation={(conversation) => {
          if (conversation.projectId === "geral") openConversationInConversations(conversation);
          else openConversationInProjects(conversation);
        }}
      />
    );
  } else if (activeSection === "rooms") {
    if (activeRoom) {
      main = (
        <GroupChatShell
          key={`room-${activeRoom.id}`}
          project={activeProject}
          room={activeRoom}
          back={{ label: "Salas", onClick: () => setOpenRoom(null) }}
          archivedNotice={activeProject.archived ? "Projeto arquivado — histórico visível, execução pausada." : null}
          rightPanelOpen={rightPanelOpen}
          onToggleRightPanel={toggleRightPanel}
        />
      );
    } else {
      main = (
        <ProjectRoomsPage
          project={activeProject}
          rightPanelOpen={rightPanelOpen}
          onToggleRightPanel={toggleRightPanel}
          onOpenRoom={openRoomFor}
        />
      );
    }
  } else if (openProjectBot && openProjectBot.projectId === activeProject.id) {
    const bot = botOf(openProjectBot.botId);
    const conversation = projectChatConversation ?? projectChatFallback!;
    const member = activeProjectMembers.find((candidate) => candidate.botId === bot.id);
    main = (
      <ChatShell
        key={`project-${activeProject.id}-${bot.id}-${conversation.id}`}
        bot={bot}
        conversation={conversation}
        project={activeProject}
        ownerKind={activeProject.builtIn ? "original" : "instance"}
        role={member?.role}
        back={{ label: activeProject.builtIn ? "Originais" : "Bots", onClick: () => setOpenProjectBot(null) }}
        contextLink={conversation.id.startsWith("empty-") ? undefined : {
          label: `Também em Conversas › ${conversation.title}`,
          onClick: () => openConversationInConversations(conversation),
        }}
        archivedNotice={activeProject.archived ? "Projeto arquivado — histórico visível, execução pausada." : null}
        rightPanelOpen={rightPanelOpen}
        onToggleRightPanel={toggleRightPanel}
      />
    );
  } else {
    main = (
      <ProjectBotsPage
        project={activeProject}
        rightPanelOpen={rightPanelOpen}
        onToggleRightPanel={toggleRightPanel}
        onOpenBot={openProjectBotFor}
        onOpenAddBot={() => setAddBotProject(activeProject.id)}
      />
    );
  }

  let panel: ReactNode;
  if (view === "bots") {
    panel = <BotProfilePanel bot={selectedBot} projects={projects} onOpenInstance={openProjectBotFor} onClose={() => setRightPanelOpen(false)} />;
  } else if (view === "conversations") {
    panel = (
      <ConversationContextPanel
        key={activeConversation.id}
        conversation={activeConversation}
        project={activeConversationProject}
        bot={activeConversationBot}
        onOpenInProjects={() => openConversationInProjects(activeConversation)}
        onOpenInBots={() => openOriginalInBots(activeConversationBot.id)}
        onClose={() => setRightPanelOpen(false)}
      />
    );
  } else if (activeSection === "rooms" && activeRoom) {
    panel = <RoomPanel room={activeRoom} project={activeProject} onClose={() => setRightPanelOpen(false)} />;
  } else if (activeSection === "bots" && openProjectBot && openProjectBot.projectId === activeProject.id) {
    const bot = botOf(openProjectBot.botId);
    const conversation = projectChatConversation ?? projectChatFallback!;
    const member = activeProjectMembers.find((candidate) => candidate.botId === bot.id);
    panel = activeProject.builtIn ? (
      <BotProfilePanel
        key={`original-${activeProject.id}-${bot.id}`}
        bot={bot}
        projects={projects}
        onOpenInstance={openProjectBotFor}
        onClose={() => setRightPanelOpen(false)}
      />
    ) : (
      <InstancePanel
        key={`instance-${activeProject.id}-${bot.id}`}
        bot={bot}
        project={activeProject}
        conversation={conversation}
        role={member?.role}
        onOpenOriginal={() => openOriginalInBots(bot.id)}
        onOpenConversation={() => openConversationInConversations(conversation)}
        onClose={() => setRightPanelOpen(false)}
      />
    );
  } else {
    panel = (
      <ProjectPanel
        key={activeProject.id}
        project={activeProject}
        onOpenSection={(project, section) => openProjectSection(project.id, section)}
        onViewConversations={viewProjectConversations}
        onClose={() => setRightPanelOpen(false)}
      />
    );
  }

  const addBotTarget = addBotProject ? projectsById(addBotProject) : undefined;

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-app text-ink">
      <Rail view={view} onNavigate={changeView} />
      <Sidebar
        view={view}
        onView={changeView}
        query={query}
        onQuery={setQuery}
        selectedBotId={selectedBotId}
        onSelectBot={selectOriginalBot}
        projects={projects}
        expandedProjects={expandedProjects}
        onToggleProject={(projectId) => setExpandedProjects((previous) => ({ ...previous, [projectId]: previous[projectId] === false }))}
        activeProjectId={activeProjectId}
        activeSection={activeSection}
        onOpenProjectSection={openProjectSection}
        openProjectBot={openProjectBot}
        openRoom={openRoom}
        onOpenProjectBot={openProjectBotFor}
        onOpenRoom={openRoomFor}
        conversations={conversations}
        convFilter={convFilter}
        onConvFilter={handleFilter}
        convProjectFilter={convProjectFilter}
        onProjectFilterChange={handleProjectFilter}
        selectedConversationId={selectedConversationId}
        onSelectConversation={(conversationId) => {
          setSelectedConversationId(conversationId);
          setView("conversations");
        }}
      />
      <div className="flex min-h-0 min-w-0 flex-1">
        {main}
        {rightPanelOpen && panel}
      </div>
      {addBotTarget && <AddBotDialog project={addBotTarget} onAdd={(botId) => addInstance(addBotTarget.id, botId)} onClose={() => setAddBotProject(null)} />}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Preview />
  </StrictMode>,
);
