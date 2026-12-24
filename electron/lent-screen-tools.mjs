// From cua-driver 0.86.0 MCP schemas, keeping only arguments that observe or operate the screen: nothing that names
// a path, command line, port or system prompt. Unlisted tools and arguments are refused, so a newer driver lends nothing new.
const ID = { type: "string", max: 200 };
const LABEL = { type: "string", max: 1000 };
const TEXT = { type: "string", max: 20_000 };
const INTEGER = { type: "integer" };
const NUMBER = { type: "number" };
const BOOLEAN = { type: "boolean" };
const KEYS = { type: "strings", max: 20 };
const oneOf = (...values) => ({ type: "enum", values });
const DELIVERY = oneOf("background", "foreground");
const SCOPE = oneOf("window", "desktop");
const BUTTON = oneOf("left", "right", "middle");
/** Web addresses only: never a file path or a custom scheme that starts a program. */
const WEB_URLS = { type: "urls", max: 10, schemes: ["http:", "https:"] };

const at = { x: NUMBER, y: NUMBER };
const target = { pid: INTEGER, window_id: INTEGER, session: ID };
const element = { element_token: ID };
const CURSOR_MOTION = { type: "record", fields: {
  arc_flow: NUMBER, arc_size: NUMBER, dwell_after_click_ms: NUMBER, end_handle: NUMBER,
  glide_duration_ms: NUMBER, idle_hide_ms: NUMBER, spring: NUMBER, start_handle: NUMBER, turn_radius: NUMBER,
} };

export const LENT_SCREEN_ARGUMENTS = Object.freeze({
  bring_to_front: { pid: INTEGER, window_id: INTEGER },
  click: { ...target, ...element, ...at, button: BUTTON, count: INTEGER, delivery_mode: DELIVERY, modifier: KEYS, scope: SCOPE },
  drag: { ...target, button: BUTTON, delivery_mode: DELIVERY, duration_ms: INTEGER, from_x: NUMBER, from_y: NUMBER, modifier: KEYS, scope: SCOPE, steps: INTEGER, to_x: NUMBER, to_y: NUMBER },
  scroll: { ...target, ...element, ...at, amount: INTEGER, by: oneOf("line", "page"), delivery_mode: DELIVERY, direction: oneOf("up", "down", "left", "right"), scope: SCOPE },
  press_key: { ...target, ...element, ...at, delivery_mode: DELIVERY, key: ID, modifiers: KEYS, scope: SCOPE },
  type_text: { ...target, ...element, ...at, delay_ms: INTEGER, delivery_mode: DELIVERY, scope: SCOPE, text: TEXT },
  set_value: { ...target, ...element, value: TEXT },
  launch_app: { bundle_id: ID, name: ID, urls: WEB_URLS },
  list_apps: {},
  list_windows: { on_screen_only: BOOLEAN, pid: INTEGER },
  get_window_state: { ...target, include_screenshot: BOOLEAN, max_depth: INTEGER, max_elements: INTEGER, query: LABEL },
  get_desktop_state: { session: ID },
  start_session: { session: ID },
  end_session: { session: ID },
  get_agent_cursor_state: { session: ID },
  set_agent_cursor: { session: ID, enabled: BOOLEAN, motion: CURSOR_MOTION },
  get_browser_state: { ...target },
});

export const LENT_SCREEN_TOOLS = Object.freeze(new Set(Object.keys(LENT_SCREEN_ARGUMENTS)));

const webAddress = (value, schemes) => {
  if (typeof value !== "string" || value.length > 2048) return false;
  try { return schemes.includes(new URL(value).protocol); } catch { return false; }
};

const plainRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

function acceptable(spec, value) {
  switch (spec.type) {
    case "string": return typeof value === "string" && value.length <= spec.max;
    case "integer": return Number.isSafeInteger(value);
    case "number": return typeof value === "number" && Number.isFinite(value);
    case "boolean": return typeof value === "boolean";
    case "enum": return spec.values.includes(value);
    case "strings": return Array.isArray(value) && value.length <= spec.max && value.every(entry => typeof entry === "string" && entry.length <= 100);
    case "url": return webAddress(value, spec.schemes);
    case "urls": return Array.isArray(value) && value.length <= spec.max && value.every(entry => webAddress(entry, spec.schemes));
    case "record": return plainRecord(value) && Object.entries(value).every(([key, entry]) => Object.hasOwn(spec.fields, key) && acceptable(spec.fields[key], entry));
    default: return false;
  }
}

/** A fresh plain object: nothing outside the allow-list, nothing inherited through a prototype. */
export function lentScreenArguments(name, input) {
  const allowed = Object.hasOwn(LENT_SCREEN_ARGUMENTS, name) ? LENT_SCREEN_ARGUMENTS[name] : null;
  if (!allowed) return { error: `${String(name).slice(0, 100)} is not part of lent apps and screen` };
  const given = input ?? {};
  if (!plainRecord(given)) return { error: "Tool arguments must be an object" };
  const forwarded = {};
  for (const key of Object.keys(given)) {
    if (!Object.hasOwn(allowed, key)) return { error: `${name}: ${key.slice(0, 100)} is not allowed on a lent screen` };
    if (!acceptable(allowed[key], given[key])) return { error: `${name}: ${key} has a value a lent screen does not accept` };
    forwarded[key] = allowed[key].type === "record"
      ? Object.fromEntries(Object.entries(given[key]).map(([field, value]) => [field, value]))
      : given[key];
  }
  return { arguments: forwarded };
}

export function lentScreenToolListing(tools) {
  if (!Array.isArray(tools)) return [];
  return tools.filter(tool => typeof tool?.name === "string" && LENT_SCREEN_TOOLS.has(tool.name)).map(tool => {
    const allowed = LENT_SCREEN_ARGUMENTS[tool.name];
    const schema = tool.inputSchema && typeof tool.inputSchema === "object" ? tool.inputSchema : {};
    const properties = schema.properties && typeof schema.properties === "object" ? schema.properties : {};
    const kept = Object.fromEntries(Object.entries(properties).filter(([key]) => Object.hasOwn(allowed, key)));
    const required = Array.isArray(schema.required) ? schema.required.filter(key => Object.hasOwn(allowed, key)) : undefined;
    return { ...tool, inputSchema: { ...schema, type: "object", properties: kept, ...(required ? { required } : {}), additionalProperties: false } };
  });
}
