import type { Release } from "@/lib/release-notes";

const release: Release = {
  version: "0.1.201",
  date: "2026-12-20",
  notes: {
    en: {
      lead: "The bundled runtimes move to their current releases across models, browser and computer use.",
      features: [
        {
          title: "Model and browser runtimes",
          body: "OpenCode moves to 2.6.6 and Google Antigravity moves to the native CLI 1.5.32, using the same Google sign-in with a pasted code or final page URL. Chrome for Testing moves to 159.0.8154.112 in the desktop bundle and server download, and agent-browser moves to 0.45.1 on every platform including Windows.",
        },
        {
          title: "Computer use and supporting runtimes",
          body: "Cua Driver moves to 0.81.1 on desktop and in the Local VM and VPS images. DuckDB moves to 2.0.1-r.1, cloudflared to 2026.12.2, and Caddy to 2.11.9 in both the server runtime and the edge image.",
        },
      ],
      fixes: [],
    },
    "pt-br": {
      lead: "Os runtimes incluídos passam para as versões atuais em modelos, navegador e uso do computador.",
      features: [
        {
          title: "Runtimes de modelo e navegador",
          body: "O OpenCode passa para 2.6.6 e o Google Antigravity passa para a CLI nativa 1.5.32, mantendo o login do Google com código colado ou URL final da página. O Chrome for Testing passa para 159.0.8154.112 no pacote desktop e no download do servidor, e o agent-browser passa para 0.45.1 em todas as plataformas, incluindo Windows.",
        },
        {
          title: "Uso do computador e runtimes de apoio",
          body: "O Cua Driver passa para 0.81.1 no desktop e nas imagens da VM Local e da VPS. O DuckDB passa para 2.0.1-r.1, o cloudflared para 2026.12.2 e o Caddy para 2.11.9 tanto no runtime do servidor quanto na imagem de borda.",
        },
      ],
      fixes: [],
    },
  },
};

export default release;
