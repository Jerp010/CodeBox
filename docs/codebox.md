# CodeBox Architecture, Structure & Testing

Internal developer reference for the CodeBox repository layout, architecture, test suites, and known limits.

---

## Architecture

```mermaid
flowchart LR
    Host["Desktop Host<br/>(Tauri App or Browser)"] <-->|WebSocket| Server["Self-Hosted Server<br/>(Node.js :3000)"]
    Server <-->|"1. ngrok (optional)<br/>2. Free Cloudflare Tunnel"| PlayersOnline["Player Devices<br/>(Any Network / Discord + QR)"]
    Server <-->|"3. Local Wi-Fi Fallback"| PlayersLan["Player Devices<br/>(Same Wi-Fi Browser)"]
```

- **Server-authoritative:** All game logic, scoring, timers, and private puzzle answers live on the Node.js server (`server/` + `games/*/server/`). Rooms and reconnect tokens are held in memory and clear when the server stops.
- **Bundled Tauri Desktop App:** `apps/host/src-tauri/src/lib.rs` spawns the staged `server-bundle/runtime/node` process on startup, saves per-user `.env` settings in the OS config directory, and closes the child `stdin` pipe on exit so both Node and `cloudflared` shut down with zero orphan processes.

---

## Project Structure

```text
CodeBox/
├── apps/
│   ├── host/           # Desktop Host UI (Vite + Tailwind + Tauri 2)
│   └── player/         # Browser/Phone Player Portal (Vite, served by backend)
├── server/
│   ├── server.js       # Entry point (HTTP + WebSocket + ngrok/Cloudflare/LAN fallback)
│   ├── networking/     # Shared WebSocket router, /api/server-info & static file serving
│   └── rooms/          # Game-agnostic room manager & Alt+C4 adapter
├── games/
│   ├── codeblock/      # CodeBlock packs, host/player UI, and server engine
│   ├── typebyte/       # TypeByte challenges, assets, host/player UI, server rules, tests
│   └── altc4/          # Alt+C4 TypeScript catalogs, server engine, and React UI
├── shared/             # Shared QR code helper
├── docs/               # Game mode guides, connection/build guides, QA reports
└── scripts/            # Server bundle staging, QA, smoke, latency, and stability scripts
```

---

## Running Tests

Run automated tests from the repository root:

```bash
# Typecheck and build server, host, and player
npm run altc4:build

# TypeByte unit tests (96 tests, including test-audio.mjs)
node --test games/typebyte/scripts

# Shared WebSocket & room networking tests
node --test server/networking/websocket.test.js

# Alt+C4 server tests
npm run altc4:server:test

# Host & shared Vitest unit tests
npx vitest run shared/player-qr.test.js apps/host/scripts/folderSoundGate.test.js apps/host/scripts/loading-recovery.test.js apps/host/scripts/altc4-host-entry.test.tsx

# Verify server bundle staging
npm run stage:server -- --skip-builds
```

Per-mode documentation and QA guides:
- [CodeBlock Guide](codeblock.md)
- [TypeByte Guide](typebyte.md)
- [Alt+C4 Guide](altc4.md)
- [How to Connect Devices](connecting-devices.md)
- [Running & Building from Source](build-from-source.md)
- [QA Testing Report (Latency & Stability)](qa-testing-report.md)

---

## Troubleshooting & Known Limits

- **Player page returns `Cannot GET /`:** Run `npm run player:build` before starting `server/server.js`.
- **Server fails to boot looking for `dist-server/`:** Run `npm run altc4:server:build` first.
- **Host background music doesn't play immediately:** Browsers require a user click/keypress to unlock audio — click anywhere on the Host window (or click **Enable music** in Alt+C4).
- **Linux audio delay/missing audio in Tauri:** Install `gst-plugins-base`, `gst-plugins-good`, and `gst-plugin-pipewire` (or your distro's PipeWire GStreamer plugin).
- **Rooms reset on restart:** Rooms, scores, and reconnect tokens are stored in memory only.
