# Hasimio for Samsung Tizen 5.5

This **standalone compatibility target** preserves the tested Samsung Tizen 5.5 (Chromium 69) edition: **widget 1.0.59** and its matching **Hasimio Player 1.0.21** native .NET application. Its source is pinned to the published `samsung-tizen-5.5` commit `2e2409e29f373d729b40c7f9abb6d9874fdc5e07`, originally based on Hasimio 1.0.8 (`4cc655b3a8b154c2d5dcb251fced3c5300e9d913`), and lives under `targets/tizen55/`.

The existing Samsung Tizen 4.0 companion-computer target (`npm run build:tizen`, 1.0.10), desktop, LG webOS, Android and newer-device release streams continue to use the main source tree. The 5.5 snapshot intentionally has its own frontend, shared compatibility code, and the small server-module dependency closure required to build and test it, so changes for another platform cannot silently change the tested older-TV application. Maintain 5.5-specific changes in that namespace; forward-port shared improvements deliberately. The top-level `package.json` and dependency lock retain the main version; the snapshot's package metadata retains the tested 1.0.8 application version. Do not install packages signed by an unrelated author over an existing installation.

## Build the unsigned widget

Use a supported Node.js/npm installation and the checked-in dependency lock. From the repository root:

```sh
npm ci --ignore-scripts
npm run build:tizen55
```

This materializes the pinned source in a temporary directory under the ignored `release/` folder, type-checks it and produces `release/tizen55/Hasimio-Tizen-5.5/`, using a classic bundled script and Chrome 69-compatible CSS. The scratch source is removed after the build. Shared reference PNGs and favicon are copied from their canonical paths after exact SHA-256 checks; the widget icon comes from the matching native player icon. No duplicate binary files are stored in the repository. The widget manifest targets Tizen 5.5 and uses its dedicated application ID `HasimioTV1.Hasimio`. The script validates both immutable offline fixtures and refuses to overwrite an existing output directory. It does not sign, install, connect to a TV, publish a release or download any media. A normal platform-specific dependency installation may be required for other, non-TV targets.

## Build and test the native player

The matching native project is `tv-player/native/StreamPreview.csproj` (`tizen55`, application ID `org.hasimio.player`, 1.0.21). Build with the Tizen .NET SDK and TV-compatible .NET tooling. For a compile-only check without generating or signing a TPK, run `dotnet build tv-player/native/StreamPreview.csproj -c Release -p:TizenCreateTpkOnBuild=false`. The native project includes the existing bounded range/cache, playback/seek lifecycle, remote-control and subtitle handling. The widget bridge hands the selected movie or episode to this app; it must stay version-compatible with the widget.

Host-side tests use synthetic files, loopback and fake provider responses, not a physical TV or real media/provider downloads:

```sh
npm run test:tizen55 -- src/webos/spatial.test.ts src/webos/tv-buffer.test.ts src/webos/samsung-edition.test.ts src/webos/native-subtitle-video.test.ts src/profile-storage.test.ts
cd tv-player
dotnet run --project tests/PeerTests.csproj -c Release
dotnet run --project host-tests/IntegrationReview.csproj -c Release -- "$(pwd)/native/res"
```

For PowerShell, pass `(Resolve-Path native/res).Path` as the final host-test argument instead of the shell substitution above. The separate `test:tizen55` command materializes the same isolated source; the normal `npm test` command continues to test the main platform source. The native host-integration test uses stubs for Tizen APIs. A build or host test is not a guarantee of decoder behavior, remote focus, source availability or subtitle rendering on every device. Test those on your own supported television using media you are authorized to access.

## Offline playback fixtures

Only the two original generated playback diagnostic clips are bundled. These are synthetic test-pattern color bars, not film or television content. The widget fixture has no audio track; the native fixture has a silent stereo track (decoded peak and RMS zero). Both are retained byte-for-byte from the locally tested build because native `FixtureConsumption` pins its file hash, size and sample-watermark mapping.

| Fixture | Duration / resolution | SHA-256 |
| --- | --- | --- |
| `tizen55/tizen-standalone-test.mp4` | 8 s, 640×360, video only | `c146ec22502f8b09ea1314076c09b71e5ab49522ced75a3688eafc48bb5401bc` |
| `tv-player/native/res/engine-preview.mp4` | 12 s, 640×360, silent stereo | `7804e56a1e32e016fac991b2bd51aa79b86edd6f0b0e58fff0d37b587a2a3157` |

The patterns are consistent with FFmpeg's generated `testsrc` diagnostic input; an equivalent new diagnostic clip can be generated with `testsrc` and, for the native version, `anullsrc`. Encoder options or timestamps may change the output hash. Do not replace these files without deliberately regenerating and revalidating the native consumption mapping. The build copies the pinned resources, rather than silently generating different bytes.

## Development installation (separate from building)

Use the official Tizen Studio/Samsung TV Extension and Certificate Manager. Enable Developer Mode on your own supported device and create the appropriate Samsung TV signing profile. Keep the author/distributor certificate, device identifiers, pairing or network settings and credentials private. Sign and install the matching widget/native packages with the supported SDK tools; the source tree contains no signed packages or private certificates. On actual hardware, validate launch, focus, Play/loading, pause/seek, subtitle selection, and the offline diagnostic test before relying on streaming. Use only content you have permission to access.

The optional remote Big Buck Bunny demo is not bundled or fetched by these tests. Big Buck Bunny copyright 2008 Blender Foundation, licensed CC BY 3.0; see https://peach.blender.org/about/.
