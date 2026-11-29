const DESKTOP_PLATFORMS = new Set(["darwin", "linux", "win32"]);
const UNAVAILABLE_LOCAL_STATUSES = new Set(["disabled", "checking", "starting", "error", "stopped", "unavailable"]);

function normalizedPlatform(platform) {
  return DESKTOP_PLATFORMS.has(platform) ? platform : "other";
}

function nativeDesktopActions(platform) {
  const appleNative = normalizedPlatform(platform) === "darwin";
  return Object.freeze({
    appleMediaPermissions: appleNative,
    applePrivacySettings: appleNative,
    appleSpeech: appleNative,
  });
}

function linuxSession(platform, env) {
  if (platform !== "linux") return "unknown";
  const declared = String(env.XDG_SESSION_TYPE ?? "").toLowerCase();
  // A Wayland session may also expose DISPLAY for XWayland: prefer Wayland so the UI never bypasses portals.
  if (declared === "wayland" || env.WAYLAND_DISPLAY) return "wayland";
  if (declared === "x11" || declared === "xorg") return "x11";
  if (env.DISPLAY) return "x11";
  return "headless";
}


/**
 * The HUD's own session guess. Electron has no reliable "backend" API here, so
 * --ozone-platform / ELECTRON_OZONE_PLATFORM_HINT win when present. Without
 * them, XWayland (DISPLAY plus WAYLAND_DISPLAY) is treated as X11: the HUD can
 * position itself there, while a compositor may ignore the same call on Wayland.
 */
function hudSession(platform, env, ozonePlatform = "") {
  if (platform !== "linux") return "unknown";
  const hinted = String(ozonePlatform || env.ELECTRON_OZONE_PLATFORM_HINT || "").toLowerCase();
  if (hinted === "x11") return "x11";
  if (hinted === "wayland") return "wayland";
  const declared = String(env.XDG_SESSION_TYPE ?? "").toLowerCase();
  if (declared === "wayland") return "wayland";
  if (declared === "x11" || declared === "xorg") return "x11";
  // XWayland exposes both; without an explicit backend, prefer the one that can place the window.
  if (env.WAYLAND_DISPLAY && env.DISPLAY) return "x11";
  if (env.DISPLAY) return "x11";
  if (env.WAYLAND_DISPLAY) return "wayland";
  return "headless";
}

/**
 * Wayland compositors may ignore a top-level window's position, so the HUD
 * cannot pin itself to the screen edge there. When XWayland is available, run
 * the app as an X11 client so setBounds applies; an explicit Wayland backend is
 * left alone.
 */
function forceX11ForHud(platform, env, argv = process.argv) {
  if (platform !== "linux") return false;
  if (String(env.XDG_SESSION_TYPE ?? "").toLowerCase() !== "wayland") return false;
  if (!env.DISPLAY) return false;
  if (String(env.ELECTRON_OZONE_PLATFORM_HINT ?? "").toLowerCase() === "wayland") return false;
  return !argv.some((arg) => {
    const value = String(arg);
    return value.startsWith("--ozone-platform=") || value === "--ozone-platform-hint=wayland";
  });
}

function linuxLocalControlSupport(platform, env) {
  if (platform !== "linux") {
    return Object.freeze({
      available: false,
      session: "unknown",
      reasonCode: "unsupported-platform",
      message: "Local control is not available on this platform.",
    });
  }
  const session = linuxSession(platform, env);
  if (session === "x11") return Object.freeze({ available: true, session });
  if (session === "wayland") {
    return Object.freeze({
      available: false,
      session,
      reasonCode: "linux-wayland-seat-safety-blocked",
      message:
        "Local control is not available on Wayland yet. Sign out and choose Ubuntu on Xorg to use This computer.",
    });
  }
  return Object.freeze({
    available: false,
    session,
    reasonCode: "headless-session",
    message: "Local control needs an active Ubuntu Xorg desktop session.",
  });
}

function localComputerReady(platform, connection) {
  const validLegacyConnection = connection &&
    (!Object.hasOwn(connection, "status") || connection.status === "ready") &&
    typeof connection.socketPath === "string" && connection.socketPath.length > 0 &&
    typeof connection.mcpCommand === "string" && connection.mcpCommand.trim().length > 0 &&
    Array.isArray(connection.mcpArgs) && connection.mcpArgs[0] === "mcp" &&
    connection.mcpArgs.every((arg) => typeof arg === "string") &&
    connection.mcpEnv && typeof connection.mcpEnv === "object" && !Array.isArray(connection.mcpEnv) &&
    Object.values(connection.mcpEnv).every((value) => typeof value === "string");
  if (platform === "darwin") {
    return Boolean(validLegacyConnection && (connection.mode === "embedded" || connection.mode === "standalone"));
  }
  if (platform === "win32") {
    return Boolean(validLegacyConnection && connection.mode === "embedded");
  }
  if (
    platform !== "linux" ||
    connection?.schemaVersion !== 1 ||
    connection?.platform !== "linux" ||
    connection?.enabled !== true ||
    connection?.status !== "ready"
  ) {
    return false;
  }
  if (connection.mode === "linux-x11-supervised") {
    return connection.session === "x11";
  }
  return false;
}

function desktopCapabilities({
  platform = process.platform,
  env = process.env,
  packaged = false,
  localConnection = null,
  homeDir = require("node:os").homedir(),
  // A remote server's page: this computer's screen, voice and local control are never on offer.
  remote = false,
  ozonePlatform = process.argv.find((arg) => arg.startsWith("--ozone-platform="))?.slice("--ozone-platform=".length) ?? "",
} = {}) {
  const hostPlatform = normalizedPlatform(platform);
  const isMac = hostPlatform === "darwin";
  const hostSession = linuxSession(hostPlatform, env);
  const hudHostSession = hudSession(hostPlatform, env, ozonePlatform);
  const linuxPreview = hostPlatform === "linux" && hostSession !== "headless";
  const localAvailable = localComputerReady(hostPlatform, localConnection);
  const localStatus = localAvailable ? "ready" :
    UNAVAILABLE_LOCAL_STATUSES.has(localConnection?.status) ? localConnection.status : "unavailable";
  const screenPreview = {
    available: isMac || linuxPreview,
    interaction:
      isMac || hostSession === "x11"
        ? "direct"
        : hostSession === "wayland"
          ? "portal-picker"
          : "none",
  };
  if (!(isMac || linuxPreview)) {
    screenPreview.reasonCode =
      hostPlatform === "linux" ? "headless-session" : "unsupported-platform";
  }
  const botHud = {
    available: !remote && hostPlatform !== "darwin" && hudHostSession !== "headless",
    session: hudHostSession,
    edgePinned: hostPlatform === "win32" || hudHostSession === "x11",
    capture:
      hostPlatform === "win32" || hudHostSession === "x11"
        ? "direct"
        : hudHostSession === "wayland"
          ? "portal"
          : "none",
  };
  const dictation = {
    available: isMac,
    engine: isMac ? "apple-speech" : "none",
    onDevice: isMac,
  };
  if (!isMac) dictation.reasonCode = "unsupported-platform";
  const localComputer = {
    available: localAvailable,
    support:
      localAvailable && hostPlatform === "linux"
        ? "limited"
        : localAvailable
          ? "supported"
          : "unsupported",
    enabled: connectionEnabled(hostPlatform, localConnection),
    status: localStatus,
  };
  // Local-machine detail (driver, seat, diagnostics): a remote page must never receive these.
  if (!remote) {
    if (localConnection?.mode === "unavailable" && typeof localConnection.reason === "string" &&
        localConnection.reason.trim() && localConnection.reason.length <= 2_000) {
      localComputer.message = localConnection.reason.trim();
    }
    if (typeof localConnection?.message === "string") {
      localComputer.message = localConnection.message;
    }
    if (typeof localConnection?.driver?.path === "string") {
      localComputer.driverPath = localConnection.driver.path;
    }
    if (typeof localConnection?.driver?.version === "string") {
      localComputer.driverVersion = localConnection.driver.version;
    }
    if (typeof localConnection?.driver?.source === "string") {
      localComputer.driverSource = localConnection.driver.source;
    }
    if (typeof localConnection?.session === "string") {
      localComputer.session = localConnection.session;
    }
    if (typeof localConnection?.compositor === "string") {
      localComputer.compositor = localConnection.compositor;
    }
  }
  if (!localAvailable) {
    localComputer.reasonCode =
      localConnection?.reasonCode ??
      (hostPlatform === "darwin" ? "cua-driver-unavailable" : "unsupported-platform");
  }

  if (remote) {
    const unavailable = { reasonCode: "remote-server" };
    Object.assign(screenPreview, { available: false, interaction: "none" }, unavailable);
    Object.assign(botHud, { available: false, edgePinned: false, capture: "none" }, unavailable);
    Object.assign(dictation, { available: false, engine: "none", onDevice: false }, unavailable);
    Object.assign(localComputer, {
      available: false,
      support: "unsupported",
      enabled: false,
      status: "unavailable",
      driverPath: "",
      driverVersion: "",
      driverSource: "",
      session: "",
      compositor: "",
      message: "",
    }, unavailable);
  }

  return {
    remote: Boolean(remote),
    host: {
      platform: hostPlatform,
      label:
        hostPlatform === "darwin"
          ? "macOS"
          : hostPlatform === "linux"
            ? "Linux"
            : hostPlatform === "win32"
              ? "Windows"
              : "Desktop",
      session: hostSession,
      packaged: Boolean(packaged),
      // The sandboxed preload has no Node builtins; a remote page learns nothing about this computer's users.
      homeDir: remote ? "" : homeDir,
    },
    windowChrome:
      isMac ? "mac-inset" : hostPlatform === "win32" ? "win-caption" : "native",
    screenPreview,
    botHud,
    dictation,
    localComputer,
  };
}

function connectionEnabled(platform, connection) {
  if (platform === "darwin" || platform === "win32") {
    return localComputerReady(platform, connection);
  }
  return platform === "linux" && connection?.enabled === true;
}

module.exports = {
  connectionEnabled,
  desktopCapabilities,
  forceX11ForHud,
  hudSession,
  linuxLocalControlSupport,
  linuxSession,
  localComputerReady,
  nativeDesktopActions,
};
