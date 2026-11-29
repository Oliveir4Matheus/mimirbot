# Bot HUD verification

The Bot HUD is a second Electron `BrowserWindow`, so `control-omb ui` (a headless
Chrome on the main page) cannot drive it. This recipe runs the real HUD window,
preload, IPC relay and built `dist/hud.html` with a fixed snapshot, its own
loopback static server and a temporary `userData` folder. It never starts the
app's server, reads the person's data or opens a window: the HUD is created with
`show: false` and driven through `webContents`; the script never calls
`show()`/`showInactive()`.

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
img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self';
object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'
```

`style-src 'unsafe-inline'` is required because React and the app's skin tokens
write inline styles; scripts remain `'self'` and there is no `unsafe-eval`.
`img-src` allows `https:` so markdown and remote avatars render in the HUD as
they do in the app. Trade-off: a remote image can reveal the computer's IP and a
Referer to that host; the HUD has no proxy and `referrer-policy: no-referrer`
still applies.

## What it proves

- the HUD window stays hidden while it loads from the built bundle with its CSP
  header and no CSP console violation;
- the rail shows the bot order and text status;
- a bot's dock shows its running turn and only its own notifications;
- the bell lists every bot oldest first;
- opening a notification sends the exact `{ botId, threadId }` navigation
  intent;
- the compact conversation renders the app's own transcript row: the user text,
  the bot text, the tool activity card with its input and output, and the
  working line with the mascot, timer and phrase;
- the composer sends one `reply` intent, and the model picker is disabled while
  that thread is running (the 409 case);
- the intents came through `electron/preload-hud.cjs` and
  `electron/bot-hud-ipc.mjs`, not a mock bridge;
- `tmp/hud-chat-e2e.png` is the screenshot of that compact conversation.

## KDE Wayland edge pinning

A Wayland compositor owns every top-level position. Electron also exposes no
usable click-through or global cursor point on Wayland: `setIgnoreMouseEvents`
is a no-op outside X11/Windows and `screen.getCursorScreenPoint()` returns an
empty point. A full-screen transparent overlay would therefore swallow every
desktop click. Instead, on KDE Wayland the HUD stays a tight window and
`electron/bot-hud-position.mjs` asks KWin's scripting service
(`org.kde.KWin`, `/Scripting`) to place it.

The positioner writes `bot-hud-kwin.js` into `userData`, matches the HUD by its
title and the app's PID, pins the window to the right edge of the selected
display, keeps it above other windows, skips the taskbar/switcher and reloads
the script when the monitor, work area or conversation anchor changes. The KWin
script owns the capture overlay's full screen as well, so the selector covers
the display the HUD is on. `edgePinned` is true for KDE Wayland, so the renderer
does not show the "compositor decides" notice; if KWin refuses the script the
HUD shows the positioning error instead.

On a live KDE Wayland session, with a throwaway `HOME`/`userData`:

- the rail hugs the right edge, stays above a maximized window and keeps a
  64/424/484-wide surface;
- a click outside the rail reaches the window below, while a click on a bot
  opens its dock and the composer accepts typing;
- the conversation is 484 wide, 60% tall and anchored to the bottom;
- the capture selector covers the whole display, and hiding the HUD mid-capture
  releases the screen so the next click reaches the desktop;
- X11 and Windows keep the old `setBounds` path; other Wayland compositors keep
  the best-effort tight window and the renderer notice.

Limits: KWin's scripting API is KDE-specific, so GNOME and wlroots compositors
still let their compositor place the HUD. The script is a per-user D-Bus call,
so a session without `busctl`, `gdbus` or `qdbus6` falls back to the same
best-effort path. Multi-monitor placement uses DIP coordinates; it was verified
at 100% scaling.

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
