import { countPdfPages } from "./file-preview";

self.onmessage = async (event: MessageEvent<{ blob: Blob }>) => {
  try {
    const bytes = new Uint8Array(await event.data.blob.arrayBuffer());
    self.postMessage({ pages: countPdfPages(bytes) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "format" });
  }
};
