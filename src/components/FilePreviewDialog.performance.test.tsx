// @vitest-environment happy-dom
// Rendering a Markdown file must not parse it again on every update of the dialog or the store.
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale, t } from "@/lib/i18n";
import { HTML_RENDER_MAX_BYTES } from "@/lib/file-preview";
import { StoreContext } from "@/state/store";
import { FilePreviewDialog, MARKDOWN_RENDER_MAX_CHARS } from "./FilePreviewDialog";

const counters = vi.hoisted(() => ({ parses: 0 }));
const workers = vi.hoisted(() => ({ pages: vi.fn(async () => 7) }));

vi.mock("react-markdown", () => ({
  default: ({ children }: { children: string }) => {
    counters.parses += 1;
    return <div data-markdown>{children}</div>;
  },
}));

vi.mock("@/lib/preview-workers", () => ({
  countPdfPagesInWorker: workers.pages,
  parseTableInWorker: vi.fn(),
  parseWorkbookInWorker: vi.fn(),
}));

let host: HTMLDivElement;
let root: Root;

const render = (element: ReactElement): void => {
  flushSync(() => root.render(element));
};

const markdown = (): HTMLElement | null => document.querySelector<HTMLElement>("[data-markdown]");
const tab = (label: string): HTMLButtonElement | null =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === label) ?? null;
const readingTab = (): HTMLButtonElement | null => tab(t("preview.reading"));

beforeEach(() => {
  counters.parses = 0;
  workers.pages.mockClear();
  if (typeof URL.createObjectURL !== "function") {
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: () => "blob:preview" });
  }
  if (typeof URL.revokeObjectURL !== "function") {
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: () => {} });
  }
  setLocale("en");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  setLocale("en");
});

const open = (overrides: { position?: "center" | "right"; text?: string; downloadName?: string } = {}): ReactElement => (
  <FilePreviewDialog
    path="notas.md"
    name="notas.md"
    format="md"
    position={overrides.position ?? "center"}
    downloadName={overrides.downloadName}
    load={async () => new Blob([overrides.text ?? "# Título\n\nTexto"], { type: "text/markdown" })}
    onClose={() => {}}
  />
);

describe("FilePreviewDialog Markdown rendering", () => {
  it("parses the file once, no matter how often the dialog re-renders", async () => {
    render(open());
    await vi.waitFor(() => expect(markdown()).not.toBeNull());
    expect(counters.parses).toBe(1);

    render(open({ downloadName: "outro.md" }));
    render(open({ downloadName: "mais-um.md" }));
    expect(counters.parses).toBe(1);
  });

  it("does not parse again when the store updates", async () => {
    const value = {
      state: { bots: [], groups: [] } as never,
      dispatch: vi.fn(),
      flushBotPatches: vi.fn(),
      refreshInstances: vi.fn(),
      refreshModels: vi.fn(),
    };
    const tree = (state: object): ReactElement => (
      <StoreContext.Provider value={{ ...value, state: state as never }}>
        {open()}
      </StoreContext.Provider>
    );

    render(tree({ bots: [], groups: [] }));
    await vi.waitFor(() => expect(markdown()).not.toBeNull());
    expect(counters.parses).toBe(1);

    render(tree({ bots: [{ id: "b" }], groups: [] }));
    render(tree({ bots: [{ id: "b" }], groups: [{ id: "g" }] }));
    expect(counters.parses).toBe(1);
  });

  it("opens a large Markdown file as source and cannot be switched to reading", async () => {
    render(open({ text: `# Título\n\n${"x".repeat(MARKDOWN_RENDER_MAX_CHARS)}` }));
    await vi.waitFor(() => expect(document.querySelector("pre")?.textContent).toContain("Título"));
    expect(markdown()).toBeNull();
    expect(readingTab()?.disabled).toBe(true);
  });

  it("opens a small Markdown file as reading", async () => {
    render(open());
    await vi.waitFor(() => expect(markdown()).not.toBeNull());
    expect(document.querySelector("pre")).toBeNull();
    expect(readingTab()?.disabled).toBe(false);
  });
});

const previewFile = (format: "html" | "pdf", text: string, name: string): ReactElement => (
  <FilePreviewDialog
    path={name}
    name={name}
    format={format}
    load={async () => new Blob([text], { type: format === "html" ? "text/html" : "application/pdf" })}
    onClose={() => {}}
  />
);

describe("FilePreviewDialog HTML rendering", () => {
  it("opens a large HTML file as source and cannot be switched to preview", async () => {
    render(previewFile("html", `<p>${"x".repeat(HTML_RENDER_MAX_BYTES)}</p>`, "pagina.html"));
    await vi.waitFor(() => expect(document.querySelector("pre")?.textContent).toContain("x"));
    expect(document.querySelector("iframe")).toBeNull();
    expect(tab(t("preview.html.preview"))?.disabled).toBe(true);
  });

  it("opens a small HTML file in the frame", async () => {
    render(previewFile("html", "<h1>Olá</h1>", "pagina.html"));
    await vi.waitFor(() => expect(document.querySelector("iframe")).not.toBeNull());
    expect(document.querySelector("pre")).toBeNull();
    expect(tab(t("preview.html.preview"))?.disabled).toBe(false);
  });
});

describe("FilePreviewDialog PDF rendering", () => {
  it("counts pages off the main thread through the preview worker", async () => {
    render(previewFile("pdf", "%PDF-1.7\n/Type /Page\n", "paper.pdf"));
    await vi.waitFor(() => expect(document.body.textContent).toContain("1 / 7"));
    expect(workers.pages).toHaveBeenCalledTimes(1);
    expect(document.querySelector("iframe")?.getAttribute("src")).toContain("#page=1");
  });
});
