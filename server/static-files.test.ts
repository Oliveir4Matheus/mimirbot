import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { HUD_CSP, serveStatic } from "./static-files.ts";

const dirs: string[] = [];
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "omb-static-"));
  dirs.push(dir);
  writeFileSync(join(dir, "index.html"), "<!doctype html><title>app</title>");
  writeFileSync(join(dir, "hud.html"), "<!doctype html><title>hud</title>");
  return dir;
}

function response() {
  return {
    status: 0,
    headers: {} as Record<string, string>,
    body: "",
    writeHead(status: number, headers: Record<string, string>) {
      this.status = status;
      this.headers = headers;
    },
    end(body: string) { this.body = body; },
  };
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("static HUD page headers", () => {
  it("gives hud.html its own CSP without restricting the app page", () => {
    const dir = fixture();
    const hud = response();
    expect(serveStatic(hud as never, "/hud.html", dir)).toBe(true);
    expect(hud.headers["content-security-policy"]).toBe(HUD_CSP);
    expect(HUD_CSP).toContain("default-src 'self'");
    expect(HUD_CSP).toContain("script-src 'self'");
    expect(HUD_CSP).not.toContain("unsafe-eval");
    expect(HUD_CSP).toContain("frame-ancestors 'none'");
    expect(HUD_CSP).toContain("img-src 'self' data: blob: https:");

    const app = response();
    expect(serveStatic(app as never, "/", dir)).toBe(true);
    expect(app.headers["content-security-policy"]).toBe("frame-ancestors 'none'");
  });
});
