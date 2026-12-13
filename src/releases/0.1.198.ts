import type { Release } from "@/lib/release-notes";

const release: Release = {
  version: "0.1.198",
  date: "2026-12-13",
  notes: {
    en: {
      lead: "Image previews can zoom, with buttons, a modifier wheel and a double click.",
      features: [
        {
          title: "Zoom in image previews",
          body: "The image preview modal now has zoom controls from 25% to 400%. Ctrl+wheel or Cmd+wheel also zooms, and a double click toggles between fit and 200%. PDF previews keep their own 50–200% zoom.",
        },
      ],
      fixes: [],
    },
    "pt-br": {
      lead: "As prévias de imagem agora têm zoom, com botões, roda com modificador e duplo clique.",
      features: [
        {
          title: "Zoom nas prévias de imagem",
          body: "O modal de prévia de imagem agora tem controles de zoom de 25% a 400%. Ctrl+roda ou Cmd+roda também dá zoom, e um duplo clique alterna entre ajustar à tela e 200%. As prévias de PDF mantêm o zoom próprio de 50–200%.",
        },
      ],
      fixes: [],
    },
  },
};

export default release;
