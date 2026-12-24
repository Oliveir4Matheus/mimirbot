// Cua Driver 0.86.0's native MCP registry: 40 tools on Windows, plus agent_display on macOS and parallel_mouse_drag on Linux.
// Stdio MCP servers also list synthetic tools by name, for turns shaped like a real one.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const CUA_DRIVER_WINDOWS_TOOLS: readonly string[] = [
  "bring_to_front", "browser_cdp", "browser_prepare", "check_for_update", "check_permissions", "click", "clipboard_read",
  "clipboard_write", "drag", "end_session", "get_agent_cursor_state", "get_browser_state", "get_config", "get_desktop_state",
  "get_guide", "get_recording_state", "get_session", "get_window_state", "health_report", "install_extension", "invoke_menu",
  "kill_app", "launch_app", "list_apps", "list_sessions", "list_windows", "parse_visual_regions", "press_key", "run_script",
  "run_steps", "scroll", "set_agent_cursor", "set_config", "set_value", "set_window_frame", "start_recording", "start_session",
  "stop_recording", "type_text", "verify_state",
];

export const CUA_DRIVER_MACOS_TOOLS: readonly string[] = [...CUA_DRIVER_WINDOWS_TOOLS, "agent_display"].sort();
export const CUA_DRIVER_LINUX_TOOLS: readonly string[] = [...CUA_DRIVER_WINDOWS_TOOLS, "parallel_mouse_drag"].sort();

/** `count` tool names that read as one server's own, `prefix_1` onwards. */
export function syntheticToolNames(prefix: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => `${prefix}_${index + 1}`);
}

const CATALOG_SERVER = `
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
const names = JSON.parse(process.env.CATALOG_TOOLS);
const after = JSON.parse(process.env.CATALOG_AFTER ?? "[]");
const reply = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\\n");
const started = (since = Date.now()) => new Promise((resolve) => {
  const check = () => {
    if (after.every((path) => existsSync(path))) setTimeout(resolve, Number(process.env.CATALOG_START_MS ?? 0));
    else if (Date.now() - since > 30_000) {
      process.stderr.write("catalog server: never saw " + after.filter((path) => !existsSync(path)).join(", ") + "\\n");
      process.exit(1);
    } else setTimeout(check, 10);
  };
  check();
});
createInterface({ input: process.stdin }).on("line", (line) => {
  const request = JSON.parse(line);
  if (request.method === "initialize") void started().then(() => reply(request.id, { protocolVersion: "2024-11-05", capabilities: { tools: {} } }));
  else if (request.method === "tools/list") reply(request.id, { tools: names.map((name) => ({ name, description: "Synthetic " + name, inputSchema: { type: "object" } })) });
  else if (request.id !== undefined) reply(request.id, { content: [{ type: "text", text: "ran " + request.params?.name }] });
});
`;

/** A stdio MCP server, as a turn's integrations take it, that lists exactly `names`. It answers `initialize` once every file
 * in `after` exists, then `startMs` later; if they are not all there within 30 s it exits with an error, so it never
 * starts out of order. Remove `dir` when done. */
export function catalogServer(names: readonly string[], { startMs = 0, after = [] }: { startMs?: number; after?: readonly string[] } = {}): { dir: string; server: { command: string; args: string[]; env: Record<string, string> } } {
  const dir = mkdtempSync(join(tmpdir(), "omb-catalog-mcp-"));
  const script = join(dir, "catalog.mjs");
  writeFileSync(script, CATALOG_SERVER);
  return { dir, server: { command: process.execPath, args: [script], env: { CATALOG_TOOLS: JSON.stringify(names), CATALOG_START_MS: String(startMs), CATALOG_AFTER: JSON.stringify(after) } } };
}
