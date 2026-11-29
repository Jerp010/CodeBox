# TypeByte Implementation Plan — Polish, Audio, Intro Sequence & Results Overhaul

- **Figma UI Reference:** [TYPEBYTE (`YzSitE130eIE54LEsPSfvt`)](https://www.figma.com/design/YzSitE130eIE54LEsPSfvt/TYPEBYTE) — `Typebyte Lobby` (`68:2`), `Typebyte Starting` (`179:150`), Boss Screens (`157:1298`, `166:151`, `167:215`), `Result UI` (`179:361`, `183:697`, `183:792`)
- **Branch:** `typebyte/final-polish` (or follow-up feature branch)
- **Scope:** `games/typebyte/`, `apps/host/scripts/typebyte-lobby.js`, `apps/host/scripts/main-menu.js`, `apps/player/scripts/typebyte-waiting.js`, `apps/player/main.js`, `server/networking/websocket.js`

---

## 1. Locked Design Decisions

| Area | Decision |
| :--- | :--- |
| **Boss Theme Colors** (Result text & `room-code-badge` ASCII code) | Bug Beast (purple): `#4E1A6D` · Syntax Slime (green): `#14480D` · Runtime Reaper (red): `#772529` |
| **`room-code-badge` Styling** | Outer SVG stroke: `#000000` (black) · `"ROOM CODE"` label: `#000000` (black) · ASCII room code: boss theme color |
| **Host Layered Boss Background** | Stacked `Rectangle 79` base color + translucent `-bg.png` on both Host Battle Screen and Host Results Screen (replacing the old `#303030` + black gradient scrim):<br>- **Bug Beast:** `#3A2E46` + image `70%` opacity (`0.7`)<br>- **Syntax Slime:** `#052C05` + image `30%` opacity (`0.3`)<br>- **Runtime Reaper:** `#0A0101` + image `30%` opacity (`0.3`) |
| **Lobby `MAIN MENU` Button** | Positioned directly left of `START GAME`, same design/height/shadow/font, **warm gold** (`#c99a2e`), opens the same `"Leave TypeByte?"` exit confirmation modal as pressing `Escape` |
| **Lobby Line Numbers** | Monospace (`tb-font-code` / `Cascadia Code`, `tabular-nums`, `w-[2.2rem]`, `leading-[var(--line)]`) so lines `1–60` align 1:1 with the logo and briefing lines |
| **Host Screen Sizing** | Full-bleed `100vw × 100vh` flexing (zero letterboxing) with `min-w-[1024px] min-h-[640px]` floor and `ResizeObserver`-driven dynamic SVG attack lanes |
| **Result Page Action Buttons** | Keep **`PLAY AGAIN`** + **`MAIN MENU`** styled in Figma's bottom-left layout (`left-[1.8rem] bottom-[1.3rem]`) |
| **Player Result Screen** | No score, rank, or leaderboard — show only `VICTORY` / `DEFEAT` and `Waiting for host...` |
| **`attack.mp3` Trigger** | Plays on **every** player submission (`onSubmit`) on Player Screen only |
| **Preserve Uncommitted User Edits** | Keep all current edits in `games/typebyte/host/lobby.js` (icon sizes `2rem`/`2.2rem`, `pl-[1.56rem]`, sidebar `w-[30.36rem]`, activity bar `w-[5rem]`, bullet `w-[0.52rem]`, room code `text-[4.5rem]`, no empty-players placeholder) and `games/typebyte/host/host-screen.js` (`"Leave TypeByte?"`) |

---

## 2. Audio Routing & Lifecycle Matrix

All 10 audio assets live in `games/typebyte/assets/` and are managed by a shared browser ESM module `games/typebyte/shared/audio.js` using `new URL("../assets/<file>.mp3", import.meta.url).href`.

| Track Key | Asset File | Duration | Mode | Audience | Starts When | Stops When |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- |
| `lobbyLoop` | `lobby-loop-audio.mp3` | 6.01s | Loop | **Host only** | TypeByte Lobby mounts (`codebox:room-created`) | Immediately when `START_GAME` begins (`codebox:game-started`) or room ends |
| `countdown` | `countdown.mp3` | 3.55s | One-shot | **Host + All Players** | 3-2-1 countdown starts (`typebyte:cooldown-start` or replay `codebox:game-started`) | Finishes naturally / room ends |
| `bgAudio` | `bg-audio.mp3` | 155.50s | Loop | **Host only** | Game shifts to Host Battle Screen / countdown starts (and on `PLAY AGAIN`) | Immediately on `typebyte:game-over` or room ends |
| `playerLoop` | `player-loop-audio.mp3` | 5.51s | Loop | **Living Players only** | Active play begins (`typebyte:round-start`, or alive mid-game rejoin) | Immediately when player HP hits `0`, on `typebyte:game-over`, or room closed |
| `attack` | `attack.mp3` | 0.41s | One-shot | **Submitting Player only** | Every non-empty input submission (`onSubmit`) | Finishes naturally |
| `hpLoss` | `hp-loss.mp3` | 1.15s | One-shot | **Hit Player only** | Boss counterattack arrives at HP bar & triggers shake (`triggerBossAttack` `onArrive`) | Finishes naturally |
| `defeat` | `defeat.mp3` | 1.85s | One-shot | **Defeated Player only** | Player transitions alive → defeated (`health <= 0`) | Finishes naturally |
| `gameOver` | `game-over.mp3` | 1.73s | One-shot | **Host only** | `typebyte:game-over` with `LOSS` (after `bgAudio` & `playerLoop` stop) | Finishes naturally / replay / exit |
| `winner` | `winner.mp3` | 3.84s | One-shot | **Host only** | `typebyte:game-over` with `WIN` (after `bgAudio` & `playerLoop` stop) | Finishes naturally / replay / exit |
| `resultAudio` | `result-audio.mp3` | 50.59s | Loop | **Host only** | Host Result page opens (after `winner` / `gameOver` stinger finishes) | Immediately on `PLAY AGAIN` or `MAIN MENU` / room ends |

---

## 3. Match Start, Intro & Transition Flow

Initial `START_GAME` runs the Lobby starting animation and instructions before the 3-2-1 countdown begins (`phase: "INTRO"`). `PLAY AGAIN` (`isReplay: true`) skips the intro and goes straight into `phase: "COOLDOWN"`.

1. **Trigger**: Player `lobby_host` types `start` (or Host clicks `START GAME`).
2. **Server (`session.js` + `wsHandlers.js`)**:
   - Creates session with `{ startInIntro: !isReplay }` → `phase: "INTRO"`.
   - Sends `GAME_STARTED` (`phase: "INTRO"`) to Host and Players; schedules fallback timer (`INTRO_FALLBACK_TIMEOUT_MS = 28000`) so a disconnected Host cannot soft-lock players.
   - Rejects any submissions during `"INTRO"` with `INTRO_ACTIVE`.
3. **Host Lobby (`lobby.js` + `lobby.css` + `typebyte-lobby.js`)**:
   - Immediately stops `lobby-loop-audio.mp3`.
   - Reveals `typebyte --start` on the second prompt line (Figma `179:302`) and slides `#tb-lobby-terminal` up smoothly to cover the editor body below the `TypeByte.md` tab strip (Figma `179:150`).
   - Keeps the `"ROOM CODE"` heading intact and changes only `#room-code` text: `STARTING.` (0s) → `STARTING..` (1s) → `STARTING...` (2s).
   - At `3s`, runs a typewriter animation (~32ms/char + blinking terminal cursor) displaying the Mission Instructions:
     ```text
     > MISSION INSTRUCTIONS:
     > 1. A virus boss has breached the system. Work together to bring its HP to 0!
     > 2. Look at your phone terminal and type the exact code syntax shown, then press ENTER to attack.
     > 3. Typos, syntax errors, or letting the boss timer hit 0 will trigger a boss counterattack!
     > 4. Watch out — as the boss loses HP, challenges get harder and attacks deal more damage.
     > 5. Defeat the boss before your whole team's HP runs out. Good luck, devs!
     ```
   - After a ~2.5s reading pause, fades to a **pure black curtain for 2 seconds**.
   - During the black hold, unmounts Lobby and mounts Host Screen underneath at `opacity: 0`.
   - Slowly fades the Host Screen in over **1 second** (`opacity: 0 → 1`).
   - Sends `TYPEBYTE_INTRO_COMPLETE` to the server.
4. **Players (`typebyte-waiting.js` + `player-screen.js`)**:
   - While `phase === "INTRO"`, displays a locked overlay (`STARTING...` / `Watch the host screen`).
5. **Countdown & Round Start**:
   - Server receives `TYPEBYTE_INTRO_COMPLETE`, transitions `"INTRO"` → `"COOLDOWN"`, broadcasts `TYPEBYTE_COOLDOWN_START` (`cooldownSeconds: 3`), and runs `startSessionCooldown`.
   - Host plays `countdown.mp3` + loops `bg-audio.mp3`; Players play `countdown.mp3`.
   - On `TYPEBYTE_ROUND_START`, input unlocks, turn timer begins, and living Players start looping `player-loop-audio.mp3`.

---

## 4. File-by-File Implementation Checklist

### Shared (`games/typebyte/shared/`)
- **[NEW] `games/typebyte/shared/audio.js`** — `createTypeByteAudio()` with `playLoop`, `stop`, `stopAll`, `playSfx`, `unlock`, and URL map for all 10 `.mp3` assets.
- **[MODIFY] `games/typebyte/shared/bosses.js`** — Add per-boss `theme: { color, bgBaseColor, bgImageOpacity }`:
  - `bug-beast`: `{ color: "#4E1A6D", bgBaseColor: "#3A2E46", bgImageOpacity: 0.7 }`
  - `syntax-slime`: `{ color: "#14480D", bgBaseColor: "#052C05", bgImageOpacity: 0.3 }`
  - `runtime-reaper`: `{ color: "#772529", bgBaseColor: "#0A0101", bgImageOpacity: 0.3 }`

### Assets (`games/typebyte/assets/`)
- **[MODIFY] `games/typebyte/assets/room-code-badge.svg`** — Update border stroke from `#231F5B` to `#000000`.

### Server (`games/typebyte/server/` & `server/networking/`)
- **[MODIFY] `games/typebyte/server/constants.js`** — Add `INTRO_FALLBACK_TIMEOUT_MS = 28000`.
- **[MODIFY] `games/typebyte/server/session.js`** — Add `"INTRO"` phase, `options.startInIntro`, `beginSessionCooldown(roomCode)`, and `INTRO_ACTIVE` guard in `handleSubmission`.
- **[MODIFY] `games/typebyte/server/wsHandlers.js`** — Start initial matches in `"INTRO"`, manage `pendingIntroTimers`, add `handleIntroComplete(room, ws, getRoom)` broadcasting `TYPEBYTE_COOLDOWN_START`.
- **[MODIFY] `server/networking/websocket.js`** — Delegate `TYPEBYTE_INTRO_COMPLETE` to `typebyteWs.handleIntroComplete`.

### Host UI (`games/typebyte/host/` & `apps/host/scripts/`)
- **[MODIFY] `games/typebyte/host/lobby.css`** — Add terminal slide-up transition (`.is-starting`), blinking cursor animation, and `#tb-intro-curtain` black transition styles.
- **[MODIFY] `games/typebyte/host/lobby.js`** — Preserve uncommitted edits; switch line numbers to `tb-font-code` (`w-[2.2rem] tabular-nums leading-[var(--line)]`); add warm gold `#main-menu-btn` (`bg-[#c99a2e]`) left of `#start-game-btn`; export `playStartingSequence(container, options)`.
- **[MODIFY] `games/typebyte/host/host-screen.css`** — Full-bleed `100vw × 100vh` flexing; layered boss base color + translucent `#tb-boss-bg`; unified `.tb-boss-hud-slanted` (`rotate(-6deg)`) fixing Boss Name + HP bar overlap for all 3 bosses; 1s fade-in transition classes; Figma Result UI styles using `--tb-boss-color`.
- **[MODIFY] `games/typebyte/host/host-screen.js`** — Preserve `"Leave TypeByte?"` edit; convert stage to full-viewport flex layout with `ResizeObserver` + `syncAttackLaneGeometry`; apply boss theme color to `#tb-room-code-ascii` (keeping `"ROOM CODE"` black) and layered boss background; rebuild `showResults` to match Figma `Result UI` (layered boss BG, top-right badge, ASCII `WINNER`/`DEFEAT`, 5-column `RANK`/`PLAYER`/`HITS`/`ACCURACY`/`POINTS` table with boss-colored text, bottom-left `PLAY AGAIN` + `MAIN MENU` buttons).
- **[MODIFY] `apps/host/scripts/main-menu.js`** — Bridge `TYPEBYTE_COOLDOWN_START` ↔ `typebyte:cooldown-start` and `typebyte:intro-complete` ↔ `TYPEBYTE_INTRO_COMPLETE`.
- **[MODIFY] `apps/host/scripts/typebyte-lobby.js`** — Wire Host `MAIN MENU` button to Escape exit modal; orchestrate `playStartingSequence` → 2s black curtain → 1s Host fade-in → `typebyte:intro-complete`; wire all Host-only audio tracks (`lobbyLoop`, `countdown`, `bgAudio`, `winner`, `gameOver`, `resultAudio`).

### Player UI (`games/typebyte/player/` & `apps/player/`)
- **[MODIFY] `apps/player/main.js`** — Forward `TYPEBYTE_COOLDOWN_START` as `typebyte:cooldown-start`.
- **[MODIFY] `games/typebyte/player/player-screen.js` & `player-screen.css`** — Simplify `showResults` to display only centered `VICTORY`/`DEFEAT` + `Waiting for host...`; add `setIntroWaiting(waiting)` overlay; expose `onHpLoss` and `onDefeated` callbacks.
- **[MODIFY] `apps/player/scripts/typebyte-waiting.js`** — Handle `phase === "INTRO"` + `typebyte:cooldown-start`; wire all Player-only audio tracks (`countdown`, `playerLoop`, `attack` on every submit, `hpLoss` on HP shake, `defeat` on death).

### Tests & Previews
- **[MODIFY] `games/typebyte/scripts/test-session.js`** — Add unit tests for `INTRO` phase guard and `beginSessionCooldown` transition.
- **[MODIFY] `apps/host/typebyte-test.js`, `apps/host/typebyte-host-test.js`, `games/typebyte/player/player-screen-test.js`** — Add preview controls for `TypeByte Starting`, layered boss backgrounds, Boss Name/HP alignment, and simplified Player Results.

---

## 5. Verification Plan

1. **Unit Tests**: `node --test scripts` from `games/typebyte/` (all tests green, including new `INTRO` phase tests).
2. **Host Build**: `npm --prefix apps/host run build` (clean Vite + Tailwind + asset build).
3. **End-to-End Manual Check**:
   - Lobby visuals (uncommitted edits intact, mono line numbers aligned, warm gold `MAIN MENU` modal, `lobby-loop-audio.mp3`).
   - Start intro (`lobby-loop-audio.mp3` stops immediately, terminal slides up, `STARTING.` → `..` → `...`, typewriter instructions, 2s black, 1s fade-in, synchronized 3-2-1 countdown).
   - Host battle screen (resizes cleanly without letterboxing, SVG lanes connected, layered boss BG + opacity, Boss Name/HP parallel & centered across all 3 bosses, black-bordered badge with black `ROOM CODE` and boss-colored ASCII code).
   - Player audio (`countdown`, `player-loop-audio` while alive, `attack` on every submit, `hp-loss` on HP shake, `defeat` + stop loop on death).
   - Results & replay (`bg-audio`/`player-loop-audio` stop, `winner`/`game-over` stinger then `result-audio` on Host, Figma boss-themed Host Results with live boss BG, minimal Player Results with only `VICTORY`/`DEFEAT` + `Waiting for host...`, `PLAY AGAIN` loops countdown & bg audio cleanly).
