import type { Release } from "@/lib/release-notes";

const release: Release = {
  version: "0.1.207",
  date: "2026-12-21",
  notes: {
    en: {
      lead: "The Live call key prompt now opens Settings from the composer and the bot panel alike.",
      features: [],
      fixes: [
        "Clicking Open API keys in a Live call's key prompt now opens Settings on API keys even when the bot panel is open; the other call button no longer dismisses the prompt before the click lands.",
      ],
    },
    "pt-br": {
      lead: "O aviso de chave das chamadas ao vivo agora abre Configurações tanto pelo compositor quanto pelo painel do bot.",
      features: [],
      fixes: [
        "Clicar em Abrir Chaves de API no aviso de chave de uma chamada ao vivo agora abre Configurações em Chaves de API mesmo com o painel do bot aberto; o outro botão de chamada não fecha mais o aviso antes do clique chegar.",
      ],
    },
  },
};

export default release;
