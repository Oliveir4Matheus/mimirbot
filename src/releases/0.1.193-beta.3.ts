import type { Release } from "@/lib/release-notes";

const release: Release = {
  version: "0.1.193-beta.3",
  date: "2026-11-28",
  notes: {
    en: {
      lead: "A lateral HUD keeps the bots you follow at the edge of the screen: see who is working, read what landed, answer and switch models without changing windows.",
      features: [
        {
          title: "Bots at the screen edge",
          body: "A narrow rail with each bot's shape, model badge and status. Hover shows only that bot's latest notifications; click opens its panel, and the bell shows everything. The HUD stays on top, lets clicks pass outside its surfaces, and hides for fullscreen, lock or screen sharing.",
        },
        {
          title: "Reply without leaving the screen",
          body: "The compact conversation opens at 60% of the work area with the app's own message actions, attachments and model picker. Drafts and attachments are shared with the main window, and \"Open in app\" lands on the exact bot and thread.",
        },
        {
          title: "Settings → HUD",
          body: "The rail button now minimizes the app and shows the HUD. Monitor, bots in the rail, limit, start with the app, auto-hide, shortcut and a HUD-only mute live in Settings → HUD, saved in bot-hud.json and applied without a restart.",
        },
        {
          title: "Share what is on screen",
          body: "Capture an area or the whole display and attach it to the conversation. The HUD and the main window stay out of the frame, and nothing is sent until you press Enter.",
        },
      ],
      fixes: [
        "The HUD uses the same notification emitter as the app: a notification appears in the HUD when it is visible and as a system banner when it is not, never both.",
        "On Wayland sessions with XWayland, the app starts as an X11 client so the Bot HUD docks to the right edge; pure Wayland keeps the floating fallback.",
      ],
    },
    "pt-br": {
      lead: "Um HUD lateral mantém os bots que você acompanha na borda da tela: veja quem está trabalhando, leia o que chegou, responda e troque de modelo sem mudar de janela.",
      features: [
        {
          title: "Bots na borda da tela",
          body: "Uma faixa estreita com o shape, o selo do modelo e o status de cada bot. O hover mostra só as últimas notificações daquele bot; o clique abre o painel dele, e o sino mostra tudo. O HUD fica sempre no topo, deixa os cliques passarem fora das superfícies e se esconde em fullscreen, bloqueio ou compartilhamento de tela.",
        },
        {
          title: "Responda sem sair da tela",
          body: "A conversa compacta abre com 60% da área útil e usa as mesmas ações de mensagem, anexos e seletor de modelo do app. Rascunhos e anexos são compartilhados com a janela principal, e “Abrir no app” cai no bot e na conversa exatos.",
        },
        {
          title: "Ajustes → HUD",
          body: "O botão da rail agora minimiza o app e mostra o HUD. Monitor, bots na rail, limite, iniciar com o app, auto-ocultar, atalho e um mudo só do HUD ficam em Ajustes → HUD, salvos em bot-hud.json e aplicados sem reiniciar.",
        },
        {
          title: "Compartilhe o que está na tela",
          body: "Capture uma área ou a tela inteira e anexe à conversa. O HUD e a janela principal ficam fora do frame, e nada é enviado até você pressionar Enter.",
        },
      ],
      fixes: [
        "O HUD usa o mesmo emissor de notificações do app: a notificação aparece no HUD quando ele está visível e como banner do sistema quando não está, nunca nas duas.",
        "Em sessões Wayland com XWayland, o app inicia como cliente X11 para o HUD encostar na borda direita; Wayland puro mantém o painel flutuante.",
      ],
    },
  },
};

export default release;
