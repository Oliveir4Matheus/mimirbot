import type { Release } from "@/lib/release-notes";

const release: Release = {
  version: "0.1.208",
  date: "2026-12-24",
  notes: {
    en: {
      lead: "The bundled AI and computer-use runtimes move to their current releases.",
      features: [
        {
          title: "AI provider runtimes",
          body: "OpenCode moves to 2.6.7 and Google Antigravity moves to the native CLI 1.6.2, with reviewed downloads and checksums on every supported platform.",
        },
        {
          title: "Computer use",
          body: "Cua Driver moves to 0.86.0 on desktop and in the Local VM and VPS images, including its consolidated desktop tools and CDP-based browser control.",
        },
      ],
      fixes: [],
    },
    "pt-br": {
      lead: "Os runtimes incluídos de IA e de uso do computador passam para as versões atuais.",
      features: [
        {
          title: "Runtimes dos providers de IA",
          body: "O OpenCode passa para 2.6.7 e o Google Antigravity passa para a CLI nativa 1.6.2, com downloads e checksums revisados em todas as plataformas suportadas.",
        },
        {
          title: "Uso do computador",
          body: "O Cua Driver passa para 0.86.0 no desktop e nas imagens da VM Local e da VPS, incluindo suas ferramentas de desktop consolidadas e o controle de navegador por CDP.",
        },
      ],
      fixes: [],
    },
  },
};

export default release;
