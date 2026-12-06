// @vitest-environment happy-dom
// Rendering a Markdown file must not parse it again on every update of the dialog or the store.
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale, t } from "@/lib/i18n";
import { StoreContext } from "@/state/store";
import { FilePreviewDialog, MARKDOWN_RENDER_MAX_CHARS } from "./FilePreviewDialog";

const counters = vi.hoisted(() => ({ parses: 0 }));

vi.mock("react-markdown", () => ({
  default: ({ children }: { children: string }) => {
    counters.parses += 1;
    return <div data-markdown>{children}</div>;
  },
}));

let host: HTMLDivElement;
let root: Root;

const render = (element: ReactElement): void => {
  flushSync(() => root.render(element));
};

const markdown = (): HTMLElement | null => document.querySelector<HTMLElement>("[data-markdown]");
const readingTab = (): HTMLButtonElement | null =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === t("preview.reading")) ?? null;

beforeEach(() => {
  counters.parses = 0;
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
