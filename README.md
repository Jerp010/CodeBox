# CodeBox

**CodeBox** is an open-source, Jackbox-style multiplayer programming party game built by **Group Ng Masasarap**.

One **Desktop Host** displays the shared game screen on a laptop, TV, or projector while **Players** join from any phone or browser using a QR code or 6-character room code — no accounts and no player app installs required.

> **Self-Hosted by Design:** CodeBox does not rely on a paid 24/7 central server. Anyone who hosts a game runs the lightweight Node.js server on their own computer (Windows or Linux), and rooms live in memory for the duration of the session.

```mermaid
flowchart LR
    Host["Desktop Host<br/>(Tauri App or Browser)"] <-->|WebSocket| Server["Self-Hosted Server<br/>(Node.js :3000)"]
    Server <-->|Option A: ngrok HTTPS/WSS| PlayersOnline["Player Devices<br/>(Any Network + QR Code)"]
    Server <-->|Option B: Same Wi-Fi LAN| PlayersLan["Player Devices<br/>(Same Wi-Fi Browser)"]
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

Because CodeBox is self-hosted, pick whichever connection method fits your setup:

### Option A: Online / Different Networks via ngrok (Primary — Includes QR Code)

Best for classrooms, school Wi-Fi (which often blocks direct device-to-device LAN connections), or playing remotely with friends.

1. Create a free account at [ngrok.com](https://ngrok.com/) and copy your personal authtoken from the [ngrok dashboard](https://dashboard.ngrok.com/get-started/your-authtoken).
2. Copy `.env.example` to `.env` in the repository root and paste your token:
   ```env
   NGROK_AUTHTOKEN=your_ngrok_authtoken_here
   # Optional: set NGROK_DOMAIN=your-static-domain.ngrok-free.dev if you claimed one
   ```
3. Start the server:
   ```bash
   node server/server.js
   ```
4. Look for the public URL printed in your terminal:
   ```text
   CodeBox server is running on port 3000
   Live at: https://<your-subdomain>.ngrok-free.dev
   ```
5. When you create a room on the Host app, lobbies automatically display a **SCAN TO JOIN** QR code pointing to your live URL with the room code pre-filled.

> **Security & Free-Tier Note:** Never commit your `.env` file or share your `NGROK_AUTHTOKEN`. Each person hosting CodeBox should use their own free ngrok token (free ngrok accounts allow 1 active tunnel at a time).

### Option B: Same Wi-Fi / Local Network (LAN — No ngrok Account Needed)

Best for home Wi-Fi or a phone mobile hotspot where all devices can reach each other directly.

1. Start the server in local mode:
   ```bash
   node server/server.js --local
   ```
2. Find the Host computer's local IPv4 address:
   - **Linux:** `hostname -I` or `ip -4 addr` (look for an address like `192.168.1.42`)
   - **Windows:** `ipconfig` (look for **IPv4 Address** under your Wi-Fi adapter)
3. On each player's phone/laptop (connected to the **same Wi-Fi**), open:
   ```text
   http://<HOST_IP>:3000
   ```
   Then enter a nickname and the 6-character Room Code shown on the Host screen.
4. **Firewall tip:** If phones cannot load the page, allow inbound TCP traffic on port `3000` in your OS firewall (`ufw allow 3000/tcp` on Ubuntu, `firewall-cmd --add-port=3000/tcp` on Fedora/Arch, or Windows Defender Firewall).

### Option C: Single-Machine Testing

For solo testing on one PC, run the server with `--local` and open:
- **Host:** `http://localhost:5173`
- **Players:** `http://localhost:3000` *(for Alt+C4, open the two players in separate browser profiles or an incognito window so their saved sessions stay separate)*

---

## Getting Started (Windows & Linux)

> **Upcoming v1.0.0 Desktop Release:** One-click packaged desktop apps (Windows `.exe`/`.msi` and Linux `.AppImage`/`.deb`) that bundle and auto-start the server automatically are planned for the next release step. Until then, follow the source setup below.

### Prerequisites

- **Node.js 24 LTS** and **npm** (works on both Windows and Linux)
- **Optional — only if running/building the native Tauri desktop app** (you can skip this if you run the Host in a browser via `npm run host:dev`):
  - **Rust** (`1.90+`, via [rustup.rs](https://rustup.rs/))
  - **Windows:** Microsoft Edge WebView2 (pre-installed on Windows 10/11) and C++ Build Tools
  - **Linux:** GTK 3 and WebKitGTK 4.1 development libraries:
    - **Arch / Manjaro:** `sudo pacman -S webkit2gtk-4.1 base-devel curl wget file openssl appmenu-gtk-module libappindicator-gtk3 librsvg`
    - **Ubuntu / Debian:** `sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev`
    - **Fedora:** `sudo dnf install webkit2gtk4.1-devel openssl-devel curl wget file libappindicator-gtk3-devel librsvg2-devel`

### 1. Clone and Install Dependencies

Install from the **repository root** so the root lockfile installs both the `apps/host` and `apps/player` workspaces:

```bash
git clone https://github.com/Jerp010/CodeBox.git
cd CodeBox
npm ci
```

### 2. Build the Server Modules and Player Web App

The backend serves the compiled Alt+C4 engine (`dist-server/`) and the built Player portal (`apps/player/dist/`):

```bash
npm run altc4:server:build
npm run player:build
```

*(Re-run `npm run player:build` if you modify files under `apps/player/`, and `npm run altc4:server:build` if you modify TypeScript files under `games/altc4/`.)*

### 3. Start the Backend Server (Terminal 1)

- **With ngrok (online + QR code join):**
  ```bash
  cp .env.example .env
  # Add your NGROK_AUTHTOKEN inside .env, then run:
  node server/server.js
  ```
- **Local / LAN only (no ngrok):**
  ```bash
  node server/server.js --local
  ```
  *(Shortcut that rebuilds Alt+C4 server + player app and starts locally in one command: `npm run altc4:server:start`)*

### 4. Start the Host Screen (Terminal 2)

Choose either the browser Host or the native Tauri desktop window:

- **Browser Host (Windows & Linux, fastest):**
  ```bash
  npm run host:dev
  ```
  Open `http://localhost:5173` in Chrome, Edge, or Firefox (press `F11` for fullscreen).

- **Native Desktop App (Tauri):**
  ```bash
  cd apps/host
  npx tauri dev
  ```

---

## Configuration (`.env`)

See [.env.example](.env.example) for a ready-to-copy template:

| Variable | Required? | Description |
| :--- | :---: | :--- |
| `NGROK_AUTHTOKEN` | Only for ngrok | Your personal ngrok authtoken for public HTTPS/WSS multiplayer and QR code generation. |
| `NGROK_DOMAIN` | Optional | Your own static ngrok domain (if you claimed one). Omit to use a random ngrok URL. |
| `PORT` | Optional | Reserved for server port configuration (currently defaults to `3000`). |
| `NGROK_ENABLED` | Optional | Reserved flag; to skip ngrok today, start the server with `--local`. |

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
