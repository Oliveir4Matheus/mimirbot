// Pages published on this computer, with no MimirBot account: the files under dataDir/published-pages/<pageId>/,
// served by their own loopback listener at http://127.0.0.1:<port>/<pageId>/.
//
// The listener is separate from the app's server so a page keeps an origin of its own: its scripts cannot read the
// app's cookies or call its API, and the Published apps preview can frame it. It answers nothing else, binds 127.0.0.1
// only, and serves only files stored for that page id, by their exact path. Nothing outside this computer can reach it.
import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { dirname, join, resolve, sep } from "node:path";
import { PAGE_ID, PAGE_MAX_BYTES, PAGE_MAX_FILES } from "../../shared/published-page.ts";
import { pageFileType, pageFilePath } from "../page-files.ts";
import { isLoopbackHost, isProxied } from "../request-auth.ts";
import type { PageFile } from "./bundle.ts";
import type { PagesCall, PagesFailure, Published, Unpublished } from "./client.ts";

const LOCAL_UNAVAILABLE = "Publishing on this computer isn't available right now. Try again in a minute.";
const NOTHING_THERE = "That page is no longer on this computer.";
const PAGE_ROUTE = /^\/([a-z0-9]{20,63})(?:\/(.*))?$/;

const fail = (reason: PagesFailure["reason"], message: string): PagesFailure => ({ ok: false, reason, message });
const answer = (res: ServerResponse, status: number, text: string) => {
  res.writeHead(status, { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff", "cache-control": "no-store" });
  res.end(text);
};

export function createLocalPages(options: { dir: string; baseUrl?: string | null }) {
  let base = options.baseUrl ?? null;

  const pageFiles = (files: readonly PageFile[]): { path: string; data: Buffer }[] | null => {
    const stored: { path: string; data: Buffer }[] = [];
    let bytes = 0;
    for (const file of files) {
      const path = pageFilePath(file.path);
      if (path === null || path !== file.path) return null;
      bytes += file.data.byteLength;
      stored.push({ path, data: file.data });
    }
    return stored.length && stored.length <= PAGE_MAX_FILES && bytes <= PAGE_MAX_BYTES ? stored : null;
  };

  const serve = (req: IncomingMessage, res: ServerResponse, path: string, method: string): boolean => {
    if (isProxied(req) || !isLoopbackHost(req.headers.host)) {
      answer(res, 403, "This page is only on the computer that published it.");
      return true;
    }
    if (method !== "GET" && method !== "HEAD") {
      answer(res, 405, "Read only.");
      return true;
    }
    const route = PAGE_ROUTE.exec(path);
    if (!route) {
      answer(res, 404, "Not found.");
      return true;
    }
    const [, pageId, rest] = route as unknown as [string, string, string | undefined];
    if (rest === undefined) {
      res.writeHead(301, { location: `/${pageId}/`, "cache-control": "no-store" });
      res.end();
      return true;
    }
    const file = pageFilePath(rest.endsWith("/") ? `${rest}index.html` : rest);
    if (file === null) {
      answer(res, 400, "Not a file of this page.");
      return true;
    }
    const pageDir = resolve(options.dir, pageId), target = resolve(pageDir, file);
    if (!target.startsWith(`${pageDir}${sep}`)) {
      answer(res, 400, "Not a file of this page.");
      return true;
    }
    void (async () => {
      let size: number;
      try {
        const info = await lstat(target);
        if (!info.isFile()) throw new Error("not a file");
        size = info.size;
      } catch {
        answer(res, 404, "Not found.");
        return;
      }
      res.writeHead(200, { "content-type": pageFileType(file), "content-length": String(size), "cache-control": "no-cache",
        "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" });
      if (method === "HEAD") {
        res.end();
        return;
      }
      createReadStream(target).on("error", () => res.destroy()).pipe(res);
    })();
    return true;
  };

  return {
    /** The link prefix this listener answers on; null until it is listening. */
    baseUrl: (): string | null => base,

    setBaseUrl(url: string | null): void {
      base = url;
    },

    /** A page this computer has on disk, whether or not its record survived. */
    async has(pageId: string): Promise<boolean> {
      if (!PAGE_ID.test(pageId)) return false;
      try {
        return (await lstat(join(options.dir, pageId))).isDirectory();
      } catch {
        return false;
      }
    },

    /** Writes a page's files under its id, keeping the same link when `pageId` is one it already has. */
    async publish(input: { title: string; files: readonly PageFile[]; pageId?: string }, call: PagesCall = {}): Promise<Published | PagesFailure> {
      if (!base) return fail("unavailable", LOCAL_UNAVAILABLE);
      const files = pageFiles(input.files);
      if (!files) return fail("refused", "That page's files can't be published on this computer.");
      const pageId = input.pageId ?? randomBytes(16).toString("hex");
      if (!PAGE_ID.test(pageId)) return fail("refused", "page_id must be the id of a page you published, from its link.");
      call.assertActive?.();
      const target = join(options.dir, pageId), temporary = join(options.dir, `.${pageId}-${randomBytes(6).toString("hex")}`);
      try {
        await mkdir(dirname(target), { recursive: true, mode: 0o700 });
        for (const file of files) {
          const path = join(temporary, file.path);
          if (!path.startsWith(`${temporary}${sep}`)) return fail("refused", "That page's files can't be published on this computer.");
          await mkdir(dirname(path), { recursive: true, mode: 0o700 });
          await writeFile(path, file.data, { mode: 0o600 });
        }
        await rm(target, { recursive: true, force: true });
        await rename(temporary, target);
      } catch {
        await rm(temporary, { recursive: true, force: true }).catch(() => undefined);
        return fail("unavailable", LOCAL_UNAVAILABLE);
      }
      return { ok: true, pageId, url: `${base}/${pageId}/`, badge: false, local: true };
    },

    async unpublish(pageId: string, call: PagesCall = {}): Promise<Unpublished | PagesFailure> {
      if (!PAGE_ID.test(pageId)) return fail("refused", "page_id must be the id of a page you published, from its link.");
      call.assertActive?.();
      const target = join(options.dir, pageId);
      const exists = await lstat(target).then((info) => info.isDirectory()).catch(() => false);
      if (!exists) return fail("gone", NOTHING_THERE);
      try {
        await rm(target, { recursive: true, force: true });
      } catch {
        return fail("unavailable", LOCAL_UNAVAILABLE);
      }
      return { ok: true, pageId, usage: null };
    },

    serve,

    /** The listener for these pages: every request is a page file, nothing else. */
    server(): Server {
      return createServer((req, res) => {
        try {
          serve(req, res, new URL(req.url ?? "/", "http://127.0.0.1").pathname, req.method ?? "GET");
        } catch {
          answer(res, 400, "Bad request.");
        }
      });
    },
  };
}
export type LocalPages = ReturnType<typeof createLocalPages>;

/** Binds the pages listener to 127.0.0.1 from `preferred` upward; its URL, or null when no nearby port is free. */
export async function listenLocalPages(server: Server, preferred: number): Promise<string | null> {
  for (let port = preferred; port < preferred + 10; port += 1) {
    try {
      await new Promise<void>((done, fail) => {
        const onError = (error: Error) => { server.off("listening", onListening); fail(error); };
        const onListening = () => { server.off("error", onError); done(); };
        server.once("error", onError);
        server.once("listening", onListening);
        server.listen(port, "127.0.0.1");
      });
      const address = server.address();
      return `http://127.0.0.1:${typeof address === "object" && address ? address.port : port}`;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
    }
  }
  return null;
}
