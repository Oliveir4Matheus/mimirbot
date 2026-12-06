import type { Release } from "@/lib/release-notes";

const release: Release = {
  version: "0.1.194-beta.1",
  date: "2026-12-06",
  notes: {
    en: {
      lead: "A lateral HUD keeps the bots you follow at the edge of the screen: see who is working, read what landed, answer and switch models without changing windows.",
      features: [
        {
          title: "OpenCode 2.4.5",
          body: "The standalone build (used when the app installs OpenCode without Node.js) moves from 2.4.1 to 2.4.5 on all eight targets, with archive and executable hashes taken from the release's own SHA256SUMS and re-measured here. Copies installed by earlier pins stay usable.",
        },
        {
          title: "Publish an app without an account",
          body: "A page a bot builds can now be published on this computer with no MimirBot account. The link is served from a private loopback address and opens in Published apps; the card still has Share, Copy link and Unpublish. With a Cloud account, the shareable Cloud link remains.",
        },
        {
          title: "Start a chat from the HUD",
          body: "The bot dock now has a New chat button. It asks the app for a fresh thread and opens it in the compact conversation, so a new chat starts from the edge without switching windows.",
        },
        {
          title: "Pick an existing conversation",
          body: "The bot dock now has a Conversations button that lists the threads that already exist for that bot. Choosing one opens it in the compact conversation; New chat remains the only action that creates a thread.",
        },
        {
          title: "A calmer notification list",
          body: "The bell and the bot dock show at most ten notification rows and scroll for the rest, keeping the oldest-to-newest order.",
        },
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
        "The reconnecting badge no longer shows up with the app minimized: while the HUD is visible the main process pushes a 10 s heartbeat, the badge only appears after 25 s of silence, and the app window no longer throttles its timers while minimized.",
        "The model selector sits in the conversation header again, on the line under the name, where the app keeps it.",
        "In the 424 px conversation the model selector moved just above the composer, so the header keeps the bot name and the thread title readable.",
        "The HUD rail has a button under All bots that maximizes the app, with the same glyph the app uses to show the HUD.",
        "The HUD shown from the rail button belongs to the minimized app: bringing the app back hides the HUD again.",
        "The compact conversation is the same width as the dock and the other HUD panels, and its composer uses the app's pill: plus menu (attach image, capture), the input, stop and the round send button.",
        "The compact conversation opens centered on the right edge instead of pinned to the bottom corner.",
        "The compact conversation header shows the bot name on its own line, with the thread title and status under it, instead of cutting both to three characters.",
        "The capture selector keeps the whole display while it is open: a surface update no longer shrinks the HUD back to the rail with Attach/Cancel hidden.",
        "The HUD no longer shows its reconnecting badge on an idle app (a 12 s keepalive), and on the narrow rail it is a dot with the full text on hover.",
        "A notice toast widens the HUD so the message is readable instead of clipped to the rail.",
        "The model picker no longer truncates the effort labels, and the conversation header keeps the bot name instead of cutting it to 'Agente ...'.",
        "The hover preview stays open while the pointer is over the rail or the preview.",
        "Changing the theme still reaches the HUD immediately: one publish per skin change, no polling.",
        "The HUD no longer receives a snapshot on every render: the publisher keeps one identity and ignores prefs objects that did not change. Idle CPU for the HUD window drops from about a full core to nearly nothing, and the HUD keeps updating on real changes.",
        "An image attached to a message now renders in the compact conversation, with the app's own gallery, instead of showing the raw attached-image tag.",
        "The area capture accepts two clicks (first and second corner) as well as a drag, and the second click no longer drops the first corner.",
        "The HUD's conversation list now has the app's search, new-chat and pagination controls, ten conversations per page.",
        "The HUD capture menu opens inside the window, so Select an area and Full screen can be reached from the collapsed rail.",
        "The compact conversation no longer shows the internal digest or compaction lines: the HUD now draws only the rows and tool cards the app shows.",
        "On KDE Wayland the HUD is pinned to the right edge through a KWin script: rail, dock and conversation stay on the edge, above normal windows, while clicks outside still reach the desktop. Other Wayland compositors remain best effort.",
        "The compact conversation now draws the app's own transcript rows, tool cards and thinking/working presence instead of a simplified text line.",
        "The bot dock now opens with running work, up to 10 recent conversations and only unread notifications; the bell also shows only unread.",
        "On Wayland, the area capture selection opens full screen so dragging a region works.",
        "The main window now renders natively on Wayland again; the app no longer starts itself as an X11 client. The HUD remains available, but its edge pin on Wayland is best effort.",
        "Published apps and Skill Burgers are back in the Mimir rail, beside Apps.",
        "The page card's Share button is now Publicar in Portuguese.",
        "The HUD uses the same notification emitter as the app: a notification appears in the HUD when it is visible and as a system banner when it is not, never both.",
        "On Wayland sessions with XWayland, the app starts as an X11 client so the Bot HUD docks to the right edge; pure Wayland keeps the floating fallback.",
      ],
    },
    "pt-br": {
      lead: "Um HUD lateral mantém os bots que você acompanha na borda da tela: veja quem está trabalhando, leia o que chegou, responda e troque de modelo sem mudar de janela.",
      features: [
        {
          title: "OpenCode 2.4.5",
          body: "O build standalone (usado quando o app instala o OpenCode sem Node.js) sai de 2.4.1 para 2.4.5 nos oito alvos, com hashes do arquivo e do executável tirados do SHA256SUMS do próprio release e medidos aqui. Cópias instaladas por pins anteriores continuam utilizáveis.",
        },
        {
          title: "Publique um app sem conta",
          body: "Uma página criada por um bot agora pode ser publicada neste computador sem conta MimirBot. O link sai de um endereço loopback privado e abre em Apps publicados; o card continua com Compartilhar, Copiar link e Despublicar. Com conta Cloud, o link compartilhável da Cloud continua.",
        },
        {
          title: "Comece um chat pelo HUD",
          body: "O painel do bot agora tem um botão Novo chat. Ele pede uma thread nova ao app e abre a conversa compacta, para começar sem trocar de janela.",
        },
        {
          title: "Escolha uma conversa existente",
          body: "O painel do bot agora tem um botão Conversas que lista as threads que já existem para aquele bot. Escolher uma abre na conversa compacta; Novo chat continua sendo a única ação que cria thread.",
        },
        {
          title: "Lista de notificações mais calma",
          body: "O sino e o painel do bot mostram no máximo dez linhas de notificação e rolam para o restante, mantendo a ordem da mais antiga para a mais recente.",
        },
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
        "O aviso de reconexão não aparece mais com o app minimizado: com o HUD visível o processo principal envia um heartbeat a cada 10 s, o aviso só aparece após 25 s de silêncio e a janela do app não estrangula mais os timers enquanto está minimizada.",
        "O seletor de modelo voltou para o cabeçalho da conversa, na linha abaixo do nome, onde o app mantém.",
        "Na conversa de 424 px o seletor de modelo passou para cima do composer, e o cabeçalho mantém o nome do bot e o título da thread legíveis.",
        "O rail do HUD ganhou um botão abaixo de Todos os bots que maximiza o app, com o mesmo glifo que o app usa para mostrar o HUD.",
        "O HUD mostrado pelo botão do rail pertence ao app minimizado: ao voltar para o app, o HUD some de novo.",
        "A conversa compacta tem a mesma largura do dock e dos outros painéis do HUD, e o composer usa a pílula do app: menu de + (anexar imagem, capturar), o campo, parar e o botão redondo de enviar.",
        "A conversa compacta abre centralizada na lateral direita, em vez de encostada no canto inferior.",
        "O cabeçalho da conversa compacta mostra o nome do bot em uma linha, com o título da thread e o status embaixo, em vez de cortar os dois em três caracteres.",
        "O seletor de captura mantém a tela inteira enquanto está aberto: uma atualização de superfície não encolhe mais o HUD para o rail com Anexar/Cancelar escondidos.",
        "O HUD não mostra mais o aviso de reconexão com o app ocioso (um keepalive de 12 s), e no rail estreito ele vira um ponto com o texto completo no hover.",
        "Um aviso alarga o HUD para a mensagem ficar legível em vez de cortada no rail.",
        "O seletor de modelo não trunca mais os rótulos de esforço, e o cabeçalho da conversa mantém o nome do bot em vez de cortar para 'Agente ...'.",
        "O preview de hover fica aberto enquanto o ponteiro está sobre o rail ou sobre o preview.",
        "Trocar o tema continua chegando na hora no HUD: um publish por troca de skin, sem polling.",
        "O HUD não recebe mais um snapshot a cada render: o publisher mantém a mesma identidade e ignora objetos de prefs que não mudaram. A CPU ociosa da janela do HUD cai de quase um núcleo para praticamente nada, e o HUD continua atualizando quando algo muda.",
        "Uma imagem anexada a uma mensagem agora aparece na conversa compacta, com a mesma galeria do app, em vez de mostrar a tag attached-image crua.",
        "A seleção de área da captura aceita dois cliques (primeiro e segundo canto) além de arrastar, e o segundo clique não desfaz mais o primeiro canto.",
        "A lista de conversas do HUD agora tem os mesmos controles de pesquisa, novo chat e paginação do app, dez conversas por página.",
        "O menu de captura do HUD abre dentro da janela, então Selecionar uma área e Tela inteira ficam acessíveis com o rail recolhido.",
        "A conversa compacta não mostra mais as linhas internas de digest ou compactação: o HUD agora desenha só as linhas e cartões de tool que o app mostra.",
        "No KDE Wayland o HUD fica preso na borda direita por um script do KWin: rail, dock e conversa na borda, acima das janelas normais, e cliques fora continuam chegando ao desktop. Outros compositores Wayland seguem best-effort.",
        "A conversa compacta agora desenha as mesmas linhas do app, com cartões de tool e presença de pensando/trabalhando, em vez de uma linha de texto simplificada.",
        "O dock do bot agora abre com em execução, até 10 conversas recentes e somente notificações não vistas; o sino também mostra só não vistas.",
        "No Wayland, a seleção de área da captura abre em tela cheia para o arrasto funcionar.",
        "A janela principal volta a renderizar nativamente no Wayland; o app não inicia mais como cliente X11. O HUD continua disponível, mas o encaixe na borda no Wayland é best-effort.",
        "Apps publicados e Skill Burgers voltaram para a rail do Mimir, ao lado de Apps.",
        "O botão Compartilhar do card da página agora é Publicar.",
        "O HUD usa o mesmo emissor de notificações do app: a notificação aparece no HUD quando ele está visível e como banner do sistema quando não está, nunca nas duas.",
        "Em sessões Wayland com XWayland, o app inicia como cliente X11 para o HUD encostar na borda direita; Wayland puro mantém o painel flutuante.",
      ],
    },
  },
};

export default release;
