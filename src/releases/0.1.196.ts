import type { Release } from "@/lib/release-notes";

const release: Release = {
  version: "0.1.196",
  date: "2026-12-12",
  notes: {
    en: {
      lead: "The bundled OpenCode runtime moves to 2.5.1.",
      features: [],
      fixes: [
        "OpenCode installs 2.5.1 — the current release — on every platform, with its archive and program hashes checked before and after unpacking. Copies installed by earlier pins keep working until they update.",
      ],
    },
    "pt-br": {
      lead: "O runtime OpenCode incluído passa para 2.5.1.",
      features: [],
      fixes: [
        "O OpenCode instala a 2.5.1 — a versão atual — em todas as plataformas, com os hashes do arquivo e do programa conferidos antes e depois de descompactar. Cópias instaladas por pins anteriores continuam funcionando até atualizarem.",
      ],
    },
  },
};

export default release;
