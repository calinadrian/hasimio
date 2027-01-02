# Hasimio

Download installers from [Releases](https://github.com/calinadrian/hasimio/releases).

## Windows

1. Open the newest **Hasimio** release.
2. Download **Hasimio-Setup-<version>.exe** and run it.
3. Follow the installer, then open Hasimio.

## Android

Requires Android 9 or newer on 64-bit ARM or 32-bit ARM.

1. Open the newest **Hasimio Android** release and download the **arm64** APK for 64-bit ARM or **armeabi-v7a** for 32-bit ARM.
2. Open the downloaded file. If prompted, allow installation from that source.
3. Install, then open Hasimio.

## LG TV

1. Open the newest **Hasimio TV** release and download the **.ipk**.
2. Connect the TV and computer to the same network.
3. Install **Developer Mode** from LG Apps. Sign in, enable **Dev Mode Status**, restart the TV, and enable **Key Server**.
4. Install Node.js on the computer, then run:

```sh
npm install -g @webos-tools/cli
ares-setup-device
```

Add the TV using its IP address, port **9922**, and user **prisoner**. Replace **YOUR_TV** below with the device name you chose:

```sh
ares-novacom --device YOUR_TV --getkey
ares-install --device YOUR_TV PATH_TO_DOWNLOADED_IPK
ares-launch --device YOUR_TV app.hasimio.tv
```

Enter the passphrase displayed by Developer Mode when requested. Keep the Developer Mode session renewed.

## macOS (Apple Silicon)

Download the **.dmg** for Apple Silicon, open it, and drag Hasimio into **Applications**.

Installers labeled **ad-hoc** are manual downloads without Apple notarization. macOS may display a warning. See the [Mac installation guide](docs/MACOS.md) for signing and update details.

## Samsung TV development targets

- [Samsung Tizen 4.0 companion-computer edition (1.0.10)](README-SAMSUNG.md): `npm run build:tizen`.
- [Samsung Tizen 5.5 standalone compatibility edition (1.0.59)](README-TIZEN55.md): `npm run build:tizen55`, with matching native player 1.0.21. The separately maintained source is under `targets/tizen55/`.
