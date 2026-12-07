# Alt+C4

Alt+C4 is CodeBox’s cooperative code-puzzle game for one host and two players.
The Programmer edits incomplete code while the Spec Holder uses a separate
manual to explain the required behavior. The pair must solve every panel before
the timer expires or their three shared chances run out.

## How a round works

1. The host opens Alt+C4 from the shared CodeBox menu and shares the room code.
2. Two players join through the browser player page. The server assigns the
   Programmer and Spec Holder roles.
3. The host configures Java, C++, or Python, three to five panels, and a round
   duration of two to fifteen minutes. Both players must be ready to start.
4. The Programmer opens a panel, edits its allowed slots, and submits a check.
   The Spec Holder searches and filters the manual for the selected language.
5. The server checks submissions and publishes progress. A checked incorrect
   answer costs one shared chance; correct answers solve panels.
6. The round ends when all panels are solved, time expires, chances run out, or
   disconnect recovery expires. Results show the outcome, and the host can
   return everyone to the same lobby with readiness reset.

A disconnected participant has a 45-second recovery window during a round.
The timer pauses during recovery. Manual pause takes priority over automatic
recovery, so reconnecting does not clear a manual pause.

The host can end the session and return to the main menu after confirming.
Ending the session disconnects its players.

## Audio

The host plays the bundled music only during an active, unpaused round. Music
stops at results, disconnection, mute, or exit. The host also receives the
success or failure cue. The Programmer hears private correct/incorrect verdict
sounds; both players receive local button-click sounds.

Mute is saved in the current browser’s local storage. If autoplay is blocked,
the host can use **Enable music** during the round.

## Run locally

Use Node.js 24 and npm. Run these commands from the repository root:

```bash
npm ci
npm run altc4:build
node server/server.js --local
```

Keep the backend running, then open another terminal:

```bash
npm run host:dev
```

Open the host at `http://localhost:5173` and the player page at
`http://localhost:3000`. Use two separate browser profiles or isolated contexts
for the players so their saved participant identities stay separate.

The shared backend serves the built player app, so rebuild the player after
changing its source. `npm run altc4:server:start` rebuilds the server and player
before starting the local backend.

The default `npm start` (`node server/server.js`) command automatically tries
ngrok (if configured), then a free Cloudflare Quick Tunnel, and falls back to
Local Wi-Fi (LAN). See [How to Connect Devices](connecting-devices.md) for
tunnel and network options.

## Source map

| Location | Purpose |
| --- | --- |
| `games/altc4/data/` | Java, C++, and Python puzzle catalogs and definitions |
| `games/altc4/server/` | Room state, round rules, checking, and recovery |
| `games/altc4/ui/` | Role views, editor, manual, results, audio, and client protocol |
| `server/rooms/altc4Adapter.js` | Connects the Alt+C4 engine to shared CodeBox rooms |
| `server/networking/websocket.js` | Shared entry point for all three games |
| `apps/host/scripts/main-menu.js` | Shared host menu and socket integration |
| `apps/player/main.js` | Shared player join page and socket integration |
| `tests/altc4/` | Server, puzzle, and network tests |
| `scripts/altc4-shared-lobby-qa.cjs` | Live browser round and shared-entry checks |

The server owns checking, timer, chances, and outcomes. Clients receive views
appropriate to their roles. Puzzle source and reference answers must remain
outside public static routes. Rooms and resume tokens are stored in memory and
are lost when the backend restarts.

## Verification

Build and check the frontend/server types:

```bash
npm run altc4:build
npm run altc4:css:smoke
npm run altc4:server:smoke
```

Run server and UI/audio tests with their respective runners:

```bash
npm run altc4:server:test
node --test server/networking/websocket.test.js
npx vitest run apps/host/scripts/altc4-host-entry.test.tsx apps/host/scripts/altc4-ui-components.test.tsx apps/host/scripts/altc4-lobby-refresh.test.ts games/altc4/ui/roundAudio.test.ts
```

Run the live shared-lobby browser checks after building. Playwright Chromium
must be installed (`npx playwright install chromium`):

```bash
npm run altc4:shared:qa
ALTC4_QA_AUDIO=1 npm run altc4:shared:qa
ALTC4_QA_AUDIO=1 ALTC4_QA_OUTCOME=loss npm run altc4:shared:qa
```

These checks cover joining, readiness, configuration, reconnect, checks,
results, same-code lobby return, other-game lobby entries, and audio playback.
Screenshots and results are written to the ignored `artifacts/altc4/` directory.

## Known limits

- `altc4:browser:qa` and `altc4:lobby:qa` still target removed mockup controls.
  They fail on the shared entry pages; `altc4:verify` includes those scripts.
  Use the explicit checks above until those scripts are migrated.
- Bare `npx vitest run` also discovers Node test-runner files. Run the suites
  with the separate commands above.
- Native Tauri, multiple physical devices, and public-tunnel audio playback
  remain unverified. Headless media checks do not assess physical audio output.

See [CodeBox Architecture, Structure & Testing](codebox.md) and
[How to Connect Devices](connecting-devices.md) for overall repository layout,
shared test commands, and networking guides.
