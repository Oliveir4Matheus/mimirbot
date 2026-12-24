// URLs, sizes and hashes come from Google's official ACP registry entry for the native Antigravity CLI.
// Registry: agentclientprotocol/registry@606de07c antigravity-acp/agent.json (1.6.2)
// The registry's macOS x64 URL ends in `/cli` and returns 404; the canonical archive name below has the registry's exact SHA-256.
// 1.5.0+ serves ACP itself through `antigravity acp`; the older pinned ACP server is retired.
export const ANTIGRAVITY_RELEASE_VERSION = "1.6.2";

export interface AntigravityReleaseAsset {
  version: string;
  url: string;
  sha256: string;
  archiveBytes: number;
  format: "tar.gz" | "executable";
  executable: { name: string };
}

const RELEASES = new Map<string, AntigravityReleaseAsset>([
  [
    "darwin-arm64",
    {
      version: ANTIGRAVITY_RELEASE_VERSION,
      url: "https://storage.googleapis.com/antigravity-public/antigravity-cli/1.6.2-5702762789470208/darwin-arm/cli_mac_arm64.tar.gz",
      sha256: "4efcdc73c64d8b4021f0eab2b448da902fad8d7398c632fc32de66964e82e59a",
      archiveBytes: 112_908_520,
      format: "tar.gz",
      executable: { name: "antigravity" },
    },
  ],
  [
    "darwin-x64",
    {
      version: ANTIGRAVITY_RELEASE_VERSION,
      url: "https://storage.googleapis.com/antigravity-public/antigravity-cli/1.6.2-5702762789470208/darwin-x64/cli_mac_x64.tar.gz",
      sha256: "a721cb3281d1e503a5e176f2ad6747f163e4a9c89b2293fcc5b2105f1967c2e3",
      archiveBytes: 121_280_334,
      format: "tar.gz",
      executable: { name: "antigravity" },
    },
  ],
  [
    "linux-x64",
    {
      version: ANTIGRAVITY_RELEASE_VERSION,
      url: "https://storage.googleapis.com/antigravity-public/antigravity-cli/1.6.2-5702762789470208/linux-x64/cli_linux_x64.tar.gz",
      sha256: "5d27b2b25f8a142815bf412d9a0bbde5e0cba4839f04616e6032f142b190736a",
      archiveBytes: 132_330_982,
      format: "tar.gz",
      executable: { name: "antigravity" },
    },
  ],
  [
    "linux-arm64",
    {
      version: ANTIGRAVITY_RELEASE_VERSION,
      url: "https://storage.googleapis.com/antigravity-public/antigravity-cli/1.6.2-5702762789470208/linux-arm/cli_linux_arm64.tar.gz",
      sha256: "857296f25ea145a2f435690a67bb9b5ffabcf1d6d9841be3d03a3a0cd0b25a69",
      archiveBytes: 121_331_161,
      format: "tar.gz",
      executable: { name: "antigravity" },
    },
  ],
  [
    "win32-x64",
    {
      version: ANTIGRAVITY_RELEASE_VERSION,
      url: "https://storage.googleapis.com/antigravity-public/antigravity-cli/1.6.2-5702762789470208/windows-x64/cli_windows_x64.exe",
      sha256: "3f01a04dff7563f0d88090016de55a3efcbc30fce91b129b0e74565474eb1054",
      archiveBytes: 332_987_400,
      format: "executable",
      executable: { name: "antigravity.exe" },
    },
  ],
  [
    "win32-arm64",
    {
      version: ANTIGRAVITY_RELEASE_VERSION,
      url: "https://storage.googleapis.com/antigravity-public/antigravity-cli/1.6.2-5702762789470208/windows-arm/cli_windows_arm64.exe",
      sha256: "ca742caff430143c711c7d8742351ec5a40683a6160f6b9649d47fb36ccc8e3e",
      archiveBytes: 309_258_528,
      format: "executable",
      executable: { name: "antigravity.exe" },
    },
  ],
]);

export function resolveAntigravityReleaseAsset(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
): AntigravityReleaseAsset | null {
  return RELEASES.get(`${platform}-${arch}`) ?? null;
}
