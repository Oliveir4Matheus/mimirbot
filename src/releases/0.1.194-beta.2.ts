import type { Release } from "@/lib/release-notes";

const release: Release = {
  version: "0.1.194-beta.2",
  date: "2026-12-06",
  notes: {
    en: {
      lead: "Markdown previews are fast again: the file is parsed once, and large tables no longer hold up the window.",
      features: [
        {
          title: "Markdown previews without the stall",
          body: "Opening a .md file no longer re-parses it on every update of the app. A Markdown file over 128 KB opens as source, since drawing it as Markdown could hold up the window; the Reading tab says why.",
        },
        {
          title: "Large tables render again",
          body: "GFM tables now parse in linear time: a 64 KB table drops from about 5 s to under 1 s, and a 256 KB table from about 76 s to under 3 s.",
        },
      ],
      fixes: [],
    },
    "pt-br": {
      lead: "As prévias de Markdown voltaram a ser rápidas: o arquivo é interpretado uma vez só, e tabelas grandes não travam mais a janela.",
      features: [
        {
          title: "Prévia de Markdown sem travar",
          body: "Abrir um arquivo .md não o interpreta de novo a cada atualização do app. Um Markdown acima de 128 KB abre como texto, porque desenhá-lo como Markdown poderia travar a janela; a aba Leitura explica o motivo.",
        },
        {
          title: "Tabelas grandes voltam a renderizar",
          body: "Tabelas GFM agora são interpretadas em tempo linear: uma tabela de 64 KB cai de cerca de 5 s para menos de 1 s, e uma de 256 KB de cerca de 76 s para menos de 3 s.",
        },
      ],
      fixes: [],
    },
  },
};

export default release;
