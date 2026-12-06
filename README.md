<div align="center">

<img src="docs/screenshots/codebox-logo.png" alt="CodeBox — Coding Party Game" width="380" />

<p>
  <a href="https://github.com/Jerp010/CodeBox/actions/workflows/ci.yml"><img src="https://github.com/Jerp010/CodeBox/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/Jerp010/CodeBox/releases"><img src="https://img.shields.io/github/v/release/Jerp010/CodeBox?include_prereleases&label=release&color=blue" alt="Release" /></a>
  <a href="https://github.com/Jerp010/CodeBox/issues"><img src="https://img.shields.io/github/issues/Jerp010/CodeBox" alt="Issues" /></a>
  <a href="https://github.com/Jerp010/CodeBox/pulls"><img src="https://img.shields.io/github/issues-pr/Jerp010/CodeBox" alt="Pull Requests" /></a>
  <img src="https://img.shields.io/github/languages/top/Jerp010/CodeBox" alt="Top Language" />
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Jerp010/CodeBox" alt="License" /></a>
  <br />
  <img src="https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=nodedotjs&logoColor=white" alt="Node.js >= 20" />
  <img src="https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20Linux-lightgrey" alt="Windows | Linux" />
  <img src="https://img.shields.io/badge/players-1--8-ff69b4" alt="1-8 Players" />
</p>

</div>

<br />

**CodeBox** is an open-source, Jackbox-style multiplayer programming party game by **Group Ng Masasarap**. One **Desktop Host** runs the shared game screen while **Players** join from any phone or browser using a QR code or 6-character room code — no accounts or player app installs required.

---

## Key Features

- **Zero-Install Browser Join:** Players connect from any phone, tablet, or browser via QR code or a 6-character room code — no sign-ups or app downloads required.
- **Online & LAN Out of the Box:** Desktop installers bundle Node.js and a free **Cloudflare Quick Tunnel** for instant remote play (e.g., over Discord), with optional **ngrok** custom domain support and automatic **Local Wi-Fi (LAN)** fallback.
- **3 Playable Programming Game Modes:** Play competitive code trivia (**CodeBlock**), real-time cooperative boss battles (**TypeByte**), or two-player asymmetric bomb defusal (**Alt+C4**).
- **Multi-Language Coding Challenges:** Supports **Python**, **JavaScript**, **Java**, and **C++**, including per-player language selection in supported modes.
- **Real-Time Server-Authoritative Multiplayer:** Self-hosted Node.js + WebSocket backend with isolated rooms, live timers, scoring, and mid-game reconnection support.
- **Cross-Platform Desktop Host:** Packaged as a standalone **Tauri** app for **Windows** and **Linux** with an in-app server settings panel, sound effects, and background music.

---

## Game Modes

- **CodeBlock (2–8 players):** Competitive 3-round code quiz (Python, JavaScript, Java) with **Normal**, **2× Double**, and **Steal** twists. ([Guide](docs/codeblock.md))
- **TypeByte (1–8 players):** Cooperative real-time boss battle (Python, JavaScript, Java, C++) against 3 escalating bosses. ([Guide](docs/typebyte.md))
- **Alt+C4 (2 players):** Cooperative bomb-defusal code puzzle (C++, Java, Python) pairing a **Programmer** and a **Spec Holder**. ([Guide](docs/altc4.md))
- **Coming Soon:** *Trivia*, *Impostor*, and *SQL Detective* (preview folders on the main menu).

| CodeBlock | TypeByte | Alt+C4 |
| :---: | :---: | :---: |
| ![CodeBlock gameplay](docs/screenshots/codeblock.png) | ![TypeByte boss battle](docs/screenshots/typebyte.png) | ![Alt+C4 bomb-defusal lobby](docs/screenshots/altc4.png) |
| 2–8 Players · Competitive Quiz | 1–8 Players · Co-op Boss Fight | 2 Players · Co-op Bomb Defusal |

---

## How to Play

1. Launch **CodeBox** on the host computer (the bundled server & free online tunnel start automatically).
2. Click **CodeBlock**, **TypeByte**, or **Alt+C4** to open a room and generate a QR code + 6-character Room Code.
3. Players scan the QR code (or open the join URL in any browser), enter a nickname, and tap **JOIN ROOM**.
4. Ready up and play!

Need help connecting phones across houses, school Wi-Fi, or local LAN? See **[How to Connect Devices](docs/connecting-devices.md)**.

---

## How to Download

Download the latest installer from the [GitHub Releases](https://github.com/Jerp010/CodeBox/releases) page:

- **Windows:** `CodeBox_*_x64-setup.exe` (or `.msi`)
- **Linux:** `CodeBox_*_amd64.AppImage` (`chmod +x CodeBox*.AppImage && ./CodeBox*.AppImage`) or `.deb`

**Runtime & Plugins Needed:**
- **Windows:** Node.js and [Cloudflare Tunnel (`cloudflared`)](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) are already bundled in the installer — just download and run! *(Requires Microsoft [WebView2](https://developer.microsoft.com/en-us/microsoft-edge/webview2/), pre-installed on Windows 10/11.)*
- **Linux:** Node.js and [`cloudflared`](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) are bundled in the installer. Make sure WebKitGTK & GStreamer audio plugins are installed:
  - **Arch:** `sudo pacman -S webkit2gtk-4.1 gst-plugins-base gst-plugins-good gst-plugin-pipewire`
  - **Ubuntu / Debian:** `sudo apt install libwebkit2gtk-4.1-0 gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-pipewire`

If you want to build or run from source: **[Click Me](docs/build-from-source.md)**.

---

## To Configure Your Own Domain Using ngrok

CodeBox works online out of the box using a free Cloudflare Quick Tunnel (random URL per session). If you prefer your own custom static domain via ngrok:

1. Create a free account at [ngrok.com](https://ngrok.com/) and copy your authtoken from the [ngrok dashboard](https://dashboard.ngrok.com/get-started/your-authtoken).
2. Click the **Server** button in the top-right corner of the Main Menu (or copy [.env.example](.env.example) to `.env` if running from source), paste your `NGROK_AUTHTOKEN` + optional `NGROK_DOMAIN`, and click **Save & Restart Server**.

| Variable | Required? | Description |
| :--- | :---: | :--- |
| `TUNNEL_MODE` | Optional | `auto` (default: ngrok → free Cloudflare → LAN) or `local` (Local Wi-Fi only). |
| `NGROK_AUTHTOKEN` | Optional | Your personal ngrok authtoken if you prefer ngrok over the free Cloudflare tunnel. |
| `NGROK_DOMAIN` | Optional | Your own static ngrok domain (omit for a random ngrok URL). |
| `PORT` | Optional | Port the server listens on (default: `3000`). |
| `NGROK_ENABLED` | Optional | Set to `false` to skip ngrok even when `NGROK_AUTHTOKEN` is set. |

> Never commit `.env` or share your personal `NGROK_AUTHTOKEN`. Desktop settings are stored locally on your own computer.

---

## Contributing

Contributions, bug fixes, and new question/challenge packs are welcome!

- Branch off `dev` for feature work and open Pull Requests against `dev`.
- Pull Requests into `main` are reserved for releases from `dev`.
- Please use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `test:`, `chore:`) and avoid committing `.env` or generated build artifacts.

## License

Released under the [MIT License](LICENSE) — Copyright (c) 2026 **Group Ng Masasarap**.
