# Cua Driver redistribution records

These files accompany the exact Cua Driver `0.81.1` Linux x64 runtime bundled by OpenMausBot. The upstream release archive omits its own license, the embedded Inter font license, a dependency notice, an SBOM, and artifact provenance, so they are preserved here and verified during packaging.

Trust anchor:

- upstream commit: `feb50f0db82006a4253d083696acafbe4ed3af5b`;
- archive: `cua-driver-rs-0.81.1-linux-x86_64-binary.tar.gz`;
- archive SHA-256: `8df5b60b3f552e0f9800d606a029deb08e33cd2ac6d5e05b39f6cc791fd38707`;
- driver SHA-256: `583e9f3eb54a9b8bb583fbfab919dd27fb008dff38aa2e6529479fef2c6fc6ce`;
- cursor-theme SHA-256: `a4d5425d10372cda5dce60faf283a03392fccb831bf2546e7b9a358d5fe1148d`;
- upstream `Cargo.lock` SHA-256: `c41e5b789a9c525b4fc1ccb1e1a5ac9bbf259e96952e423a04445a3ee9e3f0f0`;
- embedded Inter `4.001` SHA-256: `29160a80ff49ddcab2c97711247e08b1fab27a484a329ce8b813d820dc559031`.

`THIRD_PARTY_NOTICES.md`, `THIRD_PARTY_LICENSES.html`, and `SBOM.cdx.json` are generated from two root-scoped `cargo-about 0.8.4` JSON reports. Do not feed the virtual workspace's raw `cargo metadata` graph to the generator: Cargo unifies features enabled by unrelated workspace members, which overstates the two release binaries.

The records are generated with the official [`cargo-about-0.8.4-aarch64-apple-darwin.tar.gz`](https://github.com/EmbarkStudios/cargo-about/releases/download/0.8.4/cargo-about-0.8.4-aarch64-apple-darwin.tar.gz) archive (SHA-256 `d5255ead3ac861a11c785bf19d4f70f16e59ac8b9519c312da61213d3d57351d`); the `--target` filter keeps the graph identical on any host. The upstream checkout must include the whole `libs/cua` workspace: the driver depends on its `cua-agent-setup`, `cua-home` and `cua-telemetry` crates, and Cargo reads every member manifest of that workspace. From the exact upstream checkout's `libs/cua-driver/rust` directory, run:

```bash
cargo-about generate \
  --locked \
  --target x86_64-unknown-linux-gnu \
  --manifest-path crates/cua-driver/Cargo.toml \
  --features portal-input \
  --config /path/to/OpenMausBot/third_party/cua-driver/about.toml \
  --format json \
  > cua-driver.cargo-about.json

cargo-about generate \
  --locked \
  --target x86_64-unknown-linux-gnu \
  --manifest-path crates/cursor-theme-cli/Cargo.toml \
  --config /path/to/OpenMausBot/third_party/cua-driver/about.toml \
  --format json \
  > cursor-theme.cargo-about.json

node /path/to/OpenMausBot/scripts/generate-cua-sbom.mjs \
  cua-driver.cargo-about.json \
  cursor-theme.cargo-about.json \
  Cargo.lock \
  /path/to/OpenMausBot/third_party/cua-driver
```

The generator fails unless the reports contain the reviewed root-scoped sets: 383 registry packages for the driver, 239 for the cursor-theme sidecar, and a 388-package union. The final CycloneDX inventory contains those 388 packages, eleven Cua packages (eight driver workspace crates plus `cua-agent-setup`, `cua-home` and `cua-telemetry` 0.32.0 from `libs/cua`), and the embedded Inter font. The MPL-2.0 set is exactly seven packages, and the LGPL set is exactly one: `wayland-protocols-plasma` 0.3.12. Regeneration is expected to produce a reviewed diff; no release process accepts new native inputs automatically.

OpenMausBot ships only the CLI and cursor-theme sidecar. The Linux SDK `.so`, Node `.node`, ABI header, and GNOME helper are not included in Phase 5 because the current runtime does not load them and must not silently install a Shell extension.
The app's npm Cua SDK is used by the separate macOS integration and may have a different version; it is not loaded by this Linux CLI-spawn runtime.

`wayland-protocols-plasma` 0.3.12 carries an extra notice. The crate declares MIT, but it compiles Rust bindings from the KDE Plasma Wayland protocol definitions it bundles, and 17 of those 29 files are LGPL-2.1-or-later, including `plasma_window_management`, the one the driver uses. `about.toml` accepts LGPL-2.1-or-later for that crate alone and clarifies it as `MIT AND LGPL-2.1-or-later` from the crate's `LICENSE.txt` and `plasma-wayland-protocols/COPYING.LIB` (both checksum-pinned), so regeneration reproduces the notice; the generator and the package verifier require it.
