// The HUD gets only its projection and intents: no Node, no files, no clipboard, no credentials.
const { contextBridge, ipcRenderer } = require("electron");

function subscribe(channel, callback) {
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld("ogbHud", {
  softwareRendering: process.argv.includes("--omb-software-rendering=1"),
  state: () => ipcRenderer.invoke("hud:state"),
  onState: (callback) => subscribe("hud:state", callback),
  onAlive: (callback) => subscribe("hud:alive", callback),
  onVisibility: (callback) => subscribe("hud:visibility", callback),
  onThread: (callback) => subscribe("hud:thread", callback),
  onCaptureRequest: (callback) => subscribe("hud:capture-request", callback),
  onShortcut: (callback) => subscribe("hud:shortcut", callback),
  onWarning: (callback) => subscribe("hud:warning", callback),
  onNotice: (callback) => subscribe("hud:notice", callback),
  intent: (intent) => ipcRenderer.send("hud:intent", intent),
  setSurfaces: (surfaces) => ipcRenderer.send("hud:surfaces", surfaces),
  setInteractive: (interactive) => ipcRenderer.send("hud:interactive", interactive === true),
  setOverlay: (open) => ipcRenderer.send("hud:overlay", open === true),
  capture: (mode) => ipcRenderer.invoke("hud:capture", mode),
});
