# Hasimio 1.0.10 for Samsung Smart TV

The Samsung widget targets 2018 Samsung 7 Series TVs running Tizen 4.0 (Chromium 56). Its version is independent of the desktop release. Building it does not sign it, connect to a TV, or install anything.

## Package

- Run `npm ci` and `npm run build:tizen` at the repository root.
- `release/tizen/Hasimio-1.0.10-Samsung-Tizen4-UNSIGNED.wgt` is the unsigned development widget.
- `release/tizen/Hasimio-Tizen-4/` contains the compiled manifest, HTML, classic JavaScript bundle, CSS and icon. Use this directory when signing; an unsigned archive is not an installable Samsung release.

The UI reuses the LG remote-friendly layout but does not pretend the TV is webOS or call LG Luna services. It builds a classic single script for Chrome 56, includes compatibility fallbacks and supports Samsung's remote Back and registered media keys. Streaming support depends on the TV's native video codecs and browser/HLS runtime. Do not assume 4K, advanced audio tracks, DRM, or every source will play before a device test.

## Sign using the official Samsung tools

1. Install Tizen Studio (Web CLI), Samsung TV Extension and the current Samsung Certificate Extension using the official SDK installer and Package Manager. See [SDK installation](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/installing-tv-sdk.html).
2. Enable Developer Mode in the TV and connect on the same trusted local network. Use Device Manager, or the official `tools/sdb connect TV_IP:26101` command, and verify `tools/sdb devices`.
3. In Certificate Manager, create a **Samsung TV** certificate profile using the Samsung Developer account and the TV's actual DUID. Use an author certificate and a distributor certificate with the TV registered; retain the certificates privately. See [certificate instructions](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/creating-certificates.html).
4. Samsung specifies that devices with Tizen 4.0 or lower may require **Permit to install applications** in Device Manager. Use the supported permit flow; do not bypass certificate checks. See [Samsung Certificate Manager notice](https://forum.developer.samsung.com/t/detail?id=9137-Samsung-Certificate-Manager-Update).
5. Import the development project in Tizen Studio with the `tv-samsung` profile, keeping the manifest's `required_version=4.0`, then build/sign. Alternatively use the official CLI on the built widget directory (or its Tizen build result):

   ```bash
   /path/to/tizen-studio/tools/ide/bin/tizen package -t wgt -s YOUR_CERTIFICATE_PROFILE -- release/tizen/Hasimio-Tizen-4
   ```

6. Verify that the signed WGT contains the author and distributor signatures and uses the expected app ID `HsmiTV2018.Hasimio`. Install or launch it on your own test device using the official [Samsung CLI commands](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/command-line-interface.html). Preserve the author certificate if later testing an update.

## Companion computer

The Samsung public Tizen Web App SDK does not expose a general-purpose locally bundled Node.js background service comparable to LG's. This port uses a separate, local Hasimio Engine for server-assisted catalogs and playback. The computer must remain on. No cloud hosting, paid APIs, account scraping, or paid credits are required by the build. Use only media sources you are authorized to access.

The source contains a personal LAN wrapper. It binds **only the supplied private local computer IP** rather than all interfaces, checks the exact TV IP and a generated 32-character connection key, then passes the authenticated API requests to a loopback-only Hasimio Engine. The key is created at first start and stored in the separate companion state directory; do not expose it or port-forward this service on a router. The companion uses HTTP, not transport encryption: the connection key and traffic must stay on a trusted LAN.

You need Node.js 24 (or the supported Node.js 22+ runtime), npm, enough disk space for the dependencies, and a working FFmpeg/native WebTorrent dependency installation for your Mac architecture. From the repository root:

```bash
npm ci
npm run build:tizen
node scripts/tizen-companion.mjs --host YOUR_COMPUTER_LAN_IP --tv YOUR_TV_LAN_IP
```

The standard npm install must complete the native dependency setup for `node-datachannel` and `ffmpeg-static`; a successful widget build alone does not validate native streaming. On startup the companion prints its local address and private connection key. In Hasimio on your TV, go to **Settings → Streaming service → Samsung TV companion** and enter both values. Select **Save and reconnect**. A successful engine health check must be observed before relying on server-assisted playback.

Keep the command open while watching. Ctrl+C closes the companion engine and temporary sessions. Do not run it on a public/shared Wi-Fi network or expose its port to the internet.

## Low-memory behavior

Adapted from the LG implementation and [Samsung's HTML5 memory optimization guide](https://developer.samsung.com/smarttv/develop/guides/web-app-memory-optimization-guide.html):

- Samsung HLS.js **target**: 12 MiB, 12 seconds forward buffering, 18 seconds maximum forward setting, no retained historical back buffer. Worker disabled; adaptive video quality constrained by rendering size and decoder frame-drop feedback.
- Native HTML media playback is preferred for HLS when the browser reports support. Native decoder memory is controlled by firmware, not a hard JavaScript memory ceiling. AVPlay-specific 4K, subtitle and lifecycle integration requires a separate device-tested implementation.
- Existing playback and live video reuse one video element per active player. An idempotent media teardown stops HLS loading, destroys the HLS instance, pauses and resets media, detaches source and calls load. Applied on source change, stop/navigation, terminal errors and app background/page exit. Normal pause/seek uses the active buffer; clearing it indiscriminately would cause rebuffering and break seek/replay.
- Companion session stop is sent for exit and terminal failure; when a disconnect prevents that request, stale sessions expire after 45 seconds with a 10-second cleanup sweep.
- Computer-side rolling torrent cache target is 64 MiB (matching LG's larger option). Pinned active windows and large torrent pieces can temporarily exceed that target; no entire video is retained in TV RAM by this companion. Old pieces are evicted and the store clears when playback stops.
- TV catalog rows are paged and posters are loaded near the viewport. Disposable persisted metadata is bounded to 2 MiB aggregate and each record to 1 MiB; in-memory stream lookup cache keeps six entries for ten minutes. Library, history, progress, preferences and account/pairing data are not sacrificed to clear a playback buffer.
- No total TV-process RAM cap or device stability guarantee is implied by these targets. Actual firmware, media segments and codecs need a physical-device test.

See [2018 Samsung web engine specifications](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html) and [HTML5 vs AVPlay](https://developer.samsung.com/smarttv/develop/guides/multimedia/media-playback/using-avplay.html).

## Before installing

1. Run `npm test -- src/tizen scripts/tizen-companion.test.js` to check address validation, companion authorization, HLS resource paths, playback buffer limits, and media teardown.
2. Run `npm run build:tizen` and inspect the unsigned widget. The frontend is a classic browser script; it must not depend on the Node.js `process` global at startup.
3. Sign with your own Samsung TV profile, as described above. Keep signing keys, certificates, pairing keys and generated packages out of source control.
4. Verify startup, remote navigation, companion health and playback on the target firmware. A successful build or an accepted launch command does not prove that the interface rendered or that the TV can decode a particular source.
