# Bot HUD verification

The Bot HUD is a second Electron `BrowserWindow`, so `control-omb ui` (a headless
Chrome on the main page) cannot drive it. This recipe runs the real HUD window,
preload, IPC relay and built `dist/hud.html` with a fixed snapshot, its own
loopback static server and a temporary `userData` folder. It never starts the
app's server, reads the person's data or opens a visible window.

## Build and run

```sh
pnpm install
pnpm build
xvfb-run -a node_modules/.bin/electron --no-sandbox scripts/hud-e2e.mjs
```

On a machine with a display, `pnpm test:hud-e2e` runs the same script with
hidden `BrowserWindow`s (`show: false`). The script exits non-zero on the first
failed assertion and prints `{ ok, checks, intents, consoleErrors }` as JSON.

The static server sends the HUD's production CSP:

```
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self';
object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'
```

`style-src 'unsafe-inline'` is required because React and the app's skin tokens
write inline styles; scripts remain `'self'` and there is no `unsafe-eval`.

## What it proves

- the HUD loads from the built bundle with its CSP header and no CSP console
  violation;
- the rail shows the bot order and text status;
- a bot's dock shows its running turn and only its own notifications;
- the bell lists every bot oldest first;
- opening a notification sends the exact `{ botId, threadId }` navigation
  intent;
- the compact conversation renders, the composer sends one `reply` intent, and
  the model picker is disabled while that thread is running (the 409 case);
- the intents came through `electron/preload-hud.cjs` and
  `electron/bot-hud-ipc.mjs`, not a mock bridge.

## Isolated app fixture

For server-side checks (notifications, threads, read state), start the normal
fixture first:

```sh
node --experimental-strip-types scripts/control-omb.ts launch
pnpm control:omb doctor --url http://127.0.0.1:PORT
```

Run the HUD recipe separately: it uses its own loopback port and temporary
`userData`. Do not point the HUD recipe at the fixture's port or at a running
desktop app.
