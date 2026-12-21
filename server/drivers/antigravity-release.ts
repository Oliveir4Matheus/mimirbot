// URLs, sizes and hashes come from Google's official ACP registry entry for the native Antigravity CLI.
// Registry: agentclientprotocol/registry@e4ac9cc3 antigravity-acp/agent.json (1.5.32)
// 1.5.0+ serves ACP itself through `antigravity acp`; the older pinned ACP server is retired.
export const ANTIGRAVITY_RELEASE_VERSION = "1.5.32";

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
      url: "https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.32-6473668667244544/darwin-arm/cli_mac_arm64.tar.gz",
      sha256: "635d63a0ef40890a9f5ed2079278925e3de568ae543e777309ead23b33699c82",
      archiveBytes: 102_872_311,
      format: "tar.gz",
      executable: { name: "antigravity" },
    },
  ],
  [
    "darwin-x64",
    {
      version: ANTIGRAVITY_RELEASE_VERSION,
      url: "https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.32-6473668667244544/darwin-x64/cli_mac_x64.tar.gz",
      sha256: "788ffe1d0044d2b927a3764d51abbc60d2a03cb45882489d4f149dfd473db992",
      archiveBytes: 110_043_302,
      format: "tar.gz",
      executable: { name: "antigravity" },
    },
  ],
  [
    "linux-x64",
    {
      version: ANTIGRAVITY_RELEASE_VERSION,
      url: "https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.32-6473668667244544/linux-x64/cli_linux_x64.tar.gz",
      sha256: "e27ebe5049e0dd31d5d7340ac02375e15cacc892e879050343ad2446ffb35a5b",
      archiveBytes: 126_349_382,
      format: "tar.gz",
      executable: { name: "antigravity" },
    },
  ],
  [
    "linux-arm64",
    {
      version: ANTIGRAVITY_RELEASE_VERSION,
      url: "https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.32-6473668667244544/linux-arm/cli_linux_arm64.tar.gz",
      sha256: "81645d3773b58e47a172b714110cc86ac98ff3533d60bd6169b736234817fa32",
      archiveBytes: 115_834_273,
      format: "tar.gz",
      executable: { name: "antigravity" },
    },
  ],
  [
    "win32-x64",
    {
      version: ANTIGRAVITY_RELEASE_VERSION,
      url: "https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.32-6473668667244544/windows-x64/cli_windows_x64.exe",
      sha256: "bf14c83056131bbb96e0c33ce2596483664cfe94cd3702744f1644f41280902a",
      archiveBytes: 310_732_544,
      format: "executable",
      executable: { name: "antigravity.exe" },
    },
  ],
  [
    "win32-arm64",
    {
      version: ANTIGRAVITY_RELEASE_VERSION,
      url: "https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.32-6473668667244544/windows-arm/cli_windows_arm64.exe",
      sha256: "04dcd41f2356e2ce9f63b1735ea1f2c325dace717b5c1bbaa5666030db88baa0",
      archiveBytes: 291_925_352,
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
