# CodeBox

**CodeBox** is an open-source, Jackbox-style multiplayer programming party game built by **Group Ng Masasarap**.

One **Desktop Host** displays the shared game screen on a laptop, TV, or projector while **Players** join from any phone or browser using a QR code or 6-character room code — no accounts and no player app installs required.

> **Self-Hosted by Design:** CodeBox does not rely on a paid 24/7 central server. Anyone who hosts a game runs the lightweight Node.js server on their own computer (Windows or Linux), and rooms live in memory for the duration of the session.

```mermaid
flowchart LR
    Host["Desktop Host<br/>(Tauri App or Browser)"] <-->|WebSocket| Server["Self-Hosted Server<br/>(Node.js :3000)"]
    Server <-->|"1. ngrok (optional)<br/>2. Free Cloudflare Tunnel"| PlayersOnline["Player Devices<br/>(Any Network / Discord + QR)"]
    Server <-->|"3. Local Wi-Fi Fallback"| PlayersLan["Player Devices<br/>(Same Wi-Fi Browser)"]
```

---

## Game Modes

CodeBox currently ships with **3 playable programming party games**:

| Mode | Players | Style | Languages | Full Guide |
| :--- | :---: | :--- | :--- | :--- |
| **CodeBlock** | 2–8 | Competitive 3-round code quiz | Python, JavaScript, Java | [docs/codeblock.md](docs/codeblock.md) |
| **TypeByte** | 1–8 | Cooperative real-time boss battle | Python, JavaScript, Java, C++ | [docs/typebyte.md](docs/typebyte.md) |
| **Alt+C4** | 2 | Cooperative bomb-defusal puzzle | C++, Java, Python | [docs/altc4.md](docs/altc4.md) |

### CodeBlock
A fast-paced competitive quiz where the Host displays 5-line syntax-highlighted code snippets with one missing line (`?`). Players race on their phones to tap `A`, `B`, `C`, or `D` across 3 escalating rounds (**Normal**, **2× Double**, and **Steal** from the leader), with speed-based scoring and a final top-3 podium.

### TypeByte
A cooperative boss fight against **Syntax Slime**, **Bug Beast**, or **Runtime Reaper**. Each player picks their preferred programming language and types single-line code prompts on their phone to deal damage. Wrong syntax triggers boss counterattacks, the boss escalates through 4 HP phases, and everyone wins or loses as a team.

### Alt+C4
A two-player asymmetric cooperative code-defusal game inspired by *Keep Talking and Nobody Explodes*. The server assigns one player as the **Programmer** (edits incomplete code panels) and the other as the **Spec Holder** (reads the searchable language manual). Communicate to solve every panel before the timer or your 3 shared chances run out.

### Coming Soon
You may also notice three placeholder folders on the main menu (**Trivia**, **Impostor**, and **SQL Detective**). These are teaser slots for planned future game modes and are not playable yet.

---

## How to Play

1. **Start the server and Host screen** on the main computer (projected or shared so everyone can see it).
2. **Choose a game mode** by clicking the **CodeBlock**, **TypeByte**, or **Alt+C4** folder on the main menu.
3. **Share the room** — the Host lobby displays a **6-character Room Code** (and a **SCAN TO JOIN** QR code when running with ngrok).
4. **Join from player devices** — players scan the QR code or open the server URL in any mobile/desktop browser, enter a **Nickname** and the **Room Code**, and tap **JOIN ROOM**.
5. **Ready up & play:**
   - **CodeBlock:** Non-leader players tap **READY**, then the first player (Room Leader) taps **START**.
   - **TypeByte:** Every player picks a programming language, then the Lobby Host types `start` (or the Desktop Host clicks **START GAME**).
   - **Alt+C4:** The Host configures language, panel count, and timer; both players tap **Ready**, then the Host starts the round.
6. **End a session:** Press `Escape` (or click the mode's exit/menu button) on the Host screen to confirm and return everyone cleanly to the main menu.

---

## How to Connect Devices

Because CodeBox is self-hosted, the server automatically picks the best available connection in this order:

```text
1. ngrok (if you configured your own NGROK_AUTHTOKEN)
     ↓ (if not configured or unavailable)
2. Free Cloudflare Quick Tunnel (built into desktop releases — zero accounts, works across houses / Discord!)
     ↓ (if offline or cloudflared unavailable)
3. Same Wi-Fi / Local Network (LAN IP — works on home Wi-Fi or mobile hotspot)
```

### Option A: Zero-Setup Online Play (Default in Desktop Releases — Works Anywhere!)

Perfect for playing with friends over Discord from different houses, or on school Wi-Fi where direct LAN connections are blocked.

- **Desktop App (One-Click):** Just open **CodeBox**! The release installer bundles `cloudflared` automatically — with **no account, no API token, and no `.env`**, CodeBox starts a free Cloudflare Quick Tunnel (`https://...trycloudflare.com`) and displays a **SCAN TO JOIN** QR code in every lobby.
- **From Source:** Install `cloudflared` on your machine (`sudo pacman -S cloudflared` on Arch, `winget install Cloudflare.cloudflared` on Windows, or download from [Cloudflare](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/)) and run `npm start`.

### Option B: Custom ngrok Tunnel (Optional — For a Static Domain)

If you want to use your own ngrok account or static domain instead of a random Cloudflare URL:

1. Create a free account at [ngrok.com](https://ngrok.com/) and copy your personal authtoken from the [ngrok dashboard](https://dashboard.ngrok.com/get-started/your-authtoken).
2. Configure your token:
   - **Desktop App (One-Click):** Click the **Server** button in the top-right corner of the Main Menu, keep **Auto Online**, paste your `NGROK_AUTHTOKEN` (and optional static domain), and click **Save & Restart Server**.
   - **From Source:** Copy `.env.example` to `.env`, set `NGROK_AUTHTOKEN=your_token_here`, and run `npm start`.
3. If ngrok fails or hits a free-tier limit, CodeBox automatically falls back to the free Cloudflare Quick Tunnel, and then to Local Wi-Fi.

> **Security Note:** Never commit your `.env` file or share your `NGROK_AUTHTOKEN`. In the desktop app, your settings are saved only on your own computer (`~/.config/com.codebox.host/.env` on Linux or `%APPDATA%\com.codebox.host\.env` on Windows).

### Option C: Same Wi-Fi / Local Network Only (LAN)

Best when playing offline or strictly on home Wi-Fi / mobile hotspot with no external tunnel.

- **Desktop App:** Click the **Server** button → select **Local Wi-Fi Only (LAN)** → **Save & Restart Server**. CodeBox auto-detects your computer's local Wi-Fi IP (`http://<HOST_IP>:3000`) and displays a **SCAN TO JOIN** QR code.
- **From Source:** Run `npm run start:local` (or `node server/server.js --local`). Players on the same Wi-Fi can scan the lobby QR code or open the `Local Wi-Fi URL` printed in your terminal.
- **Firewall tip:** If phones cannot load the page on LAN, allow inbound TCP traffic on port `3000` in your OS firewall (`ufw allow 3000/tcp` on Ubuntu, `firewall-cmd --add-port=3000/tcp` on Fedora/Arch, or Windows Defender Firewall).

### Option D: Single-Machine Testing

For solo testing on one PC, start the server locally (`npm run start:local`) and open:
- **Host:** `http://localhost:5173` (via `npm run host:dev`)
- **Players:** `http://localhost:3000` *(for Alt+C4, open the two players in separate browser profiles or an incognito window so their saved sessions stay separate)*

---

## Download & Play (One-Click Desktop App — Windows & Linux)

The easiest way to host CodeBox — **no Node.js, no ngrok account, and no terminal required**. Opening the desktop app automatically starts the bundled server + free Cloudflare online tunnel in the background and stops them cleanly when you close the window.

1. Download the latest installer from the [GitHub Releases](https://github.com/Jerp010/CodeBox/releases) page:
   - **Windows:** `CodeBox_*_x64-setup.exe` (or `.msi`)
   - **Linux:** `CodeBox_*_amd64.AppImage` (`chmod +x CodeBox*.AppImage && ./CodeBox*.AppImage`) or `.deb`
2. Launch **CodeBox** and wait ~2–4 seconds for the top-right badge to switch to **Server: Online (Free)** (or **Server: Local Wi-Fi** if offline).
3. Pick a game folder (**CodeBlock**, **TypeByte**, or **Alt+C4**) and let friends scan the QR code or open the shareable join URL from the **Server** button!
4. *(Optional)* Click **Server** at the top-right of the Main Menu if you want to add your own ngrok static domain or switch to **Local Wi-Fi Only**.

---

## Running from Source (Developers — Windows & Linux)

### Prerequisites

- **Node.js 20+** (**Node.js 24 LTS** recommended) and **npm**
- **Optional — only if running or packaging the native Tauri desktop app** (skip this if you run the Host in a browser via `npm run host:dev`):
  - **Rust** (`1.90+`, via [rustup.rs](https://rustup.rs/))
  - **Windows:** Microsoft Edge WebView2 (pre-installed on Windows 10/11) and C++ Build Tools
  - **Linux:** GTK 3, WebKitGTK 4.1, and GStreamer audio plugins:
    - **Arch / Manjaro:** `sudo pacman -S webkit2gtk-4.1 gst-plugins-base gst-plugins-good gst-plugin-pipewire base-devel curl wget file openssl appmenu-gtk-module libappindicator-gtk3 librsvg`
    - **Ubuntu / Debian:** `sudo apt install libwebkit2gtk-4.1-dev gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-pipewire build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf`
    - **Fedora:** `sudo dnf install webkit2gtk4.1-devel gstreamer1-plugins-base gstreamer1-plugins-good pipewire-gstreamer openssl-devel curl wget file libappindicator-gtk3-devel librsvg2-devel`

### 1. Clone, Install & Build

Install from the **repository root** so the root lockfile installs both the `apps/host` and `apps/player` workspaces:

```bash
git clone https://github.com/Jerp010/CodeBox.git
cd CodeBox
npm ci
npm run build
```

*(If you edit files under `apps/player/`, re-run `npm run player:build`. If you edit TypeScript files under `games/altc4/`, re-run `npm run altc4:server:build`.)*

### 2. Start the Backend Server (Terminal 1)

- **With ngrok (online + QR code join):**
  ```bash
  cp .env.example .env
  # Add your NGROK_AUTHTOKEN inside .env, then run:
  npm start
  ```
- **Local / same Wi-Fi only (no ngrok):**
  ```bash
  npm run start:local
  ```

### 3. Start the Host Screen (Terminal 2)

- **Browser Host (Windows & Linux, fastest):**
  ```bash
  npm run host:dev
  ```
  Open `http://localhost:5173` in Chrome, Edge, or Firefox (press `F11` for fullscreen).

- **Native Desktop App (Tauri dev):**
  ```bash
  cd apps/host
  npx tauri dev
  ```

- **Build One-Click Desktop Installers Locally:**
  ```bash
  npm run tauri:build
  ```
  *(Stages the runtime server bundle into `apps/host/src-tauri/server-bundle/` and builds native installers under `apps/host/src-tauri/target/release/bundle/`. For portable cross-distro Linux releases, use the automated GitHub Actions release workflow.)*

---

## Configuration (`.env`)

See [.env.example](.env.example) for a ready-to-copy template (or edit these directly from the desktop app's **Server** modal):

| Variable | Required? | Description |
| :--- | :---: | :--- |
| `TUNNEL_MODE` | Optional | `auto` (default: ngrok → free Cloudflare → LAN) or `local` (Local Wi-Fi only). |
| `NGROK_AUTHTOKEN` | Optional | Your personal ngrok authtoken if you prefer ngrok over the free Cloudflare Quick Tunnel. |
| `NGROK_DOMAIN` | Optional | Your own static ngrok domain (if you claimed one). Omit to use a random ngrok URL. |
| `PORT` | Optional | Port the server listens on (default: `3000`). |
| `NGROK_ENABLED` | Optional | Set to `false` to skip ngrok even when `NGROK_AUTHTOKEN` is set. |

---

## Project Structure

```text
CodeBox/
├── apps/
│   ├── host/           # Desktop Host UI (Vite + Tailwind + Tauri 2)
│   └── player/         # Browser/Phone Player Portal (Vite, served by backend)
├── server/
│   ├── server.js       # Entry point (HTTP + WebSocket + optional ngrok tunnel)
│   ├── networking/     # Shared WebSocket router & static file serving
│   └── rooms/          # Game-agnostic room manager & Alt+C4 adapter
├── games/
│   ├── codeblock/      # CodeBlock packs, host/player UI, and server engine
│   ├── typebyte/       # TypeByte challenges, assets, host/player UI, server rules, tests
│   └── altc4/          # Alt+C4 TypeScript catalogs, server engine, and React UI
├── shared/             # Shared QR code helper
├── docs/               # Per-mode architecture & QA documentation
└── scripts/            # QA, smoke, latency, and stability scripts
```

---

## Running Tests

Run the automated test suites from the repository root:

```bash
# TypeByte unit tests
node --test games/typebyte/scripts/test-*.js

# Shared WebSocket & room networking tests
node --test server/networking/websocket.test.js

# Alt+C4 typecheck, builds, and server tests
npm run altc4:build
npm run altc4:server:test
```

For full per-mode QA and preview instructions, see [docs/codeblock.md](docs/codeblock.md), [docs/typebyte.md](docs/typebyte.md), and [docs/altc4.md](docs/altc4.md).

---

## Troubleshooting & Known Limits

- **Player page fails to load or returns `Cannot GET /`:** Run `npm run player:build` before starting `server/server.js`.
- **Server crashes on startup looking for `dist-server/`:** Run `npm run altc4:server:build` first.
- **Phones on school/public Wi-Fi cannot connect via LAN IP:** Many campus networks enable client isolation (blocking device-to-device traffic). Use **Option A (ngrok)** instead.
- **Host background music doesn't play immediately:** Browsers require a user click/keypress to unlock audio — click anywhere on the Host window (or click **Enable music** in Alt+C4).
- **Rooms disappear after restarting the server:** Rooms, scores, and reconnect tokens are stored in memory only.

---

## Contributing

Contributions, bug fixes, and new question/challenge packs are welcome!

- Branch off `dev` for feature work and open Pull Requests against `dev`.
- Pull Requests into `main` are reserved for releases from `dev`.
- Please use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `test:`, `chore:`) and avoid committing `.env` or generated build artifacts.

## License

Released under the [MIT License](LICENSE) — Copyright (c) 2026 **Group Ng Masasarap**.
