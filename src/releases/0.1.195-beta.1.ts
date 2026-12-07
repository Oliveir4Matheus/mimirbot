import type { Release } from "@/lib/release-notes";

const release: Release = {
  version: "0.1.195-beta.1",
  date: "2026-12-06",
  notes: {
    en: {
      lead: "PDF and HTML previews no longer hold up the window.",
      features: [
        {
          title: "PDF page counts off the main thread",
          body: "The page scan that blocked for about 2 s on a 25 MB PDF now runs in a worker, so the window stays responsive while the file opens.",
        },
        {
          title: "Large HTML opens as source",
          body: "An HTML file over 512 KB opens as source, and the Preview tab says why. The rendered frame is no longer rebuilt on every update of the app.",
        },
      ],
      fixes: [],
    },
    "pt-br": {
      lead: "As prévias de PDF e HTML não travam mais a janela.",
      features: [
        {
          title: "Contagem de páginas do PDF fora da thread principal",
          body: "A varredura de páginas que bloqueava por cerca de 2 s num PDF de 25 MB agora roda num worker, então a janela continua respondendo enquanto o arquivo abre.",
        },
        {
          title: "HTML grande abre como texto",
          body: "Um arquivo HTML acima de 512 KB abre como texto, e a aba Preview explica o motivo. O frame renderizado não é mais recriado a cada atualização do app.",
        },
      ],
      fixes: [],
    },
  },
};

export default release;
