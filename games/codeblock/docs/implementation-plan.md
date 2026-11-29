# CodeBlock Implementation Plan

Competitive code-completion quiz mode of **CodeBox** — 2–8 players, 3 rounds × 5 questions, speed-based scoring, round twists, and podium finish.

- **Figma UI Reference:** [CodeBox-UI (`R5s7eoYa5vt81zBrvIM4vV`)](https://www.figma.com/design/R5s7eoYa5vt81zBrvIM4vV/CodeBox-UI?node-id=0-1)
- **Scope:** Strictly contained inside `games/codeblock/` with explicit plug-in contracts for `apps/host/`, `apps/player/`, and `server/`.
- **Build Strategy:** **UI-first** — build and polish all Host & Player screens against shared mock views before implementing the pure backend engine and session adapter.

---

## 1. Core Principles

1. **Self-contained inside `games/codeblock/`:** All UI screens, standalone preview pages, mock views, game logic, question packs, and automated tests live inside `games/codeblock/`. No edits to `apps/host/`, `apps/player/`, or `server/` are required until final plug-in handoff (Milestone 6).
2. **UI-first with shared data contracts:** Lock `LobbyState`, `HostView`, and `PlayerView` upfront in `data/mock-views.js`. Build and visually refine every Host and Player screen via standalone `preview.html` harnesses first, then build `server/game.js` to emit those exact shapes.
3. **Zero-coupling plug-in boundaries:**
   - `host/index.js` exports `mountHost(rootEl, handlers)` (browser ESM, no build step required).
   - `player/index.js` exports `mountPlayer(rootEl, session, handlers)` (zero-dependency browser ESM for unbundled serving in `apps/player`).
   - `server/session.js` exports `createCodeBlockSessionManager({ roomAdapter, pack, timings })` (pure CommonJS, receives room callbacks via `roomAdapter` instead of hard-importing `server/rooms/roomManager.js`).
4. **Server-authoritative & pure engine:** Core game logic (`server/game.js`, `scoring.js`, `questions.js`, `leaderboard.js`) has zero timers, sockets, or global state — timestamps enter via `at`, RNG enters via `rng`.

---

## 2. Locked Game Rules & Scoring

### Game Setup
- **Players:** 2–8
- **Rounds:** 3 rounds × 5 questions = 15 questions per game
- **Time per question:** `20` seconds (`QUESTION_TIME_SECONDS = 20`)
- **Options per question:** Exactly `4` (`A`, `B`, `C`, `D`)
- **Language pack:** Python first (`30` questions minimum: `10` easy, `10` medium, `10` hard); JavaScript & Java post-MVP
- **Answer locking:** First valid answer locks; `correctOptionId` and `explanation` never leave the server while `phase === "question_active"`
- **Early close:** Question closes immediately once all currently connected players have answered
- **Standings visibility:** Omitted from `PlayerView` during `question_active`; shown on Reveal, Round Tally, and Final Leaderboard

### Difficulty Presets
| Preset | Round 1 (Normal) | Round 2 (Double) | Round 3 (Steal) |
|---|---|---|---|
| `casual` | Easy | Easy | Medium |
| `normal` *(default)* | Easy | Medium | Hard |
| `expert` | Medium | Hard | Hard |

### Round Twists
| Round | Internal Value | Display Title (Figma) | Rule |
|---|---|---|---|
| 1 | `standard` | `ROUND 1: NORMAL` | Standard speed-based scoring |
| 2 | `double` | `ROUND 2: DOUBLE` | Correct answer points multiplied by `2×` |
| 3 | `steal` | `ROUND 3: STEAL` | Normal scoring first, then faster correct players steal from the pre-question leader |

### Scoring Formula
```text
points = BASE_POINTS + round(MAX_SPEED_BONUS × (1 − clamp(timeTaken, 0, QUESTION_TIME_SECONDS) / QUESTION_TIME_SECONDS))
```
- `BASE_POINTS = 100`, `MAX_SPEED_BONUS = 500`, `SCORE_FLOOR = 0`, `DOUBLE_POINTS_MULTIPLIER = 2`
- Wrong or unanswered: `0` points

### Steal Rules (Per Question in Round 3)
1. Capture the **leader** *before* awarding the question's points using the leaderboard tie-break chain.
2. Award normal time-based points first.
3. Each correct player strictly faster than the leader steals `STEAL_PENALTY` (`100`) points from the leader.
4. If the leader did not answer (timeout or disconnected), **every** correct player steals. If the leader answered wrong with a timestamp, faster correct players still steal.
5. Total stolen per question is capped at `MAX_STEAL_PER_QUESTION` (`300`).
6. If the leader cannot cover the total, split available points equally among stealers and award any remainder to the fastest stealers. Leader score never drops below `0`.
7. A disconnected leader remains on the leaderboard and remains stealable.

### Leaderboard Tie-Break Chain
1. `totalScore` descending
2. `correctCount` descending
3. `totalCorrectResponseMs` ascending
4. `joinOrder` ascending

### Phase State Machine & Pacing
```mermaid
stateDiagram-v2
    [*] --> lobby
    lobby --> instructions : CODEBLOCK_START (Room Leader, >= 2 players)
    instructions --> round_intro : 6s timer or CODEBLOCK_ADVANCE
    round_intro --> question_active : 5s timer or CODEBLOCK_ADVANCE
    question_active --> question_reveal : 20s timer or all connected answered
    question_reveal --> question_active : CODEBLOCK_ADVANCE (Q1..Q4)
    question_reveal --> round_summary : CODEBLOCK_ADVANCE (after Q5)
    round_summary --> round_intro : CODEBLOCK_ADVANCE (R1..R2)
    round_summary --> game_over : CODEBLOCK_ADVANCE (after R3)
    game_over --> lobby : CODEBLOCK_RETURN_TO_LOBBY (Host or Leader)
    question_reveal --> lobby : CODEBLOCK_ABORT (Room Leader)
```

- **Room Leader** (`role === "lobby_host"`, first browser player to join): selects difficulty preset, clicks `START` (≥ 2 players), advances Reveal / Round Tally, can skip `instructions` (6s) or `round_intro` (5s), and can `ABORT` or return to lobby.
- **Other Players:** toggle `READY` in the lobby as a visual status indicator, and submit answers during `question_active`.
- **Desktop Host (Main Screen):** display-only during gameplay; owns room-level `END SESSION` and the `Back to lobby` button on the Final Leaderboard.
- **Session Lifecycle (MVP):** `sessionStorage` player reconnect (`REJOIN_ROOM` + `CODEBLOCK_SNAPSHOT`), `Back to lobby` rematch, automatic Room Leader transfer if `lobby_host` disconnects mid-game, and immediate room closure (`ROOM_CLOSED`) if the desktop host disconnects. Pause and Kick are deferred post-MVP.

---

## 3. Folder Architecture (`games/codeblock/`)

```text
games/codeblock/
├── docs/
│   ├── implementation-plan.md   # Master roadmap (this file)
│   ├── game-rules.md            # Rules, scoring & Steal specification
│   └── integration-contract.md  # Plug-in contract for apps/host, apps/player, server/
├── data/
│   ├── mock-views.js            # Shared browser ESM mock states for UI-first dev
│   └── packs/
│       └── python.json          # 30 vetted Python questions (10/10/10)
├── host/                        # Main Screen UI (1440x1024 / 16:9 desktop ESM)
│   ├── preview.html             # Standalone browser preview + screen switcher
│   ├── index.js                 # mountHost(rootEl, handlers) + phase router + local timer
│   ├── styles.css               # Figma pink/mint diagonal theme, 3D blocks, A-D palette
│   ├── syntax.js                # Zero-dependency XSS-safe Python line highlighter
│   └── screens/
│       ├── lobby.js             # Figma 3:125 — tilted CODEBLOCK + room code, 2x4 isometric blocks
│       ├── instructions.js      # Figma 25:357 — 3 dark stacked rule bars + 6s timer
│       ├── round-intro.js       # Figma 25:429/444/456 — Normal/Double/Steal banners + 5s timer
│       ├── question.js          # Figma 25:2 — stacked 3D code-line blocks, dashed blank, 2x2 A-D + in-place reveal
│       ├── summary.js           # Figma 33:2 — Round Tally with gold #01 IN THE LEAD row
│       └── podium.js            # Figma 32:2 — Top 3 podium, rows 4-8, Back to lobby button
├── player/                      # Phone UI (412x917 / 360px+ unbundled browser ESM)
│   ├── preview.html             # Standalone mobile preview (Room Leader / Player toggle)
│   ├── index.js                 # mountPlayer(rootEl, session, handlers) + phase router
│   ├── styles.css               # Mobile pink/mint theme, vertical pillars, tilted A-D blocks
│   └── screens/
│       ├── lobby.js             # Figma 1:116 — 8 vertical pillars, READY toggle / Leader preset + START
│       ├── interstitial.js      # Instructions & Round Intro mobile card + Leader SKIP
│       ├── question.js          # Figma 4:59 — prompt, timer bar, 4 tilted A-D blocks + Answer Locked
│       ├── reveal.js            # Icon+text verdict, explanation, points/steal delta, Leader NEXT/ABORT
│       └── standings.js         # Round Tally & Final podium rank + Leader NEXT ROUND / BACK TO LOBBY
├── server/                      # Pure CommonJS engine + room-agnostic session adapter
│   ├── constants.js             # Rules, phases, timings, presets, twists, scoring constants
│   ├── pack.js                  # parsePack, validatePack (all errors in one pass), loadPack
│   ├── questions.js             # Seeded RNG, non-repeating selection, option shuffle, toPublicQuestion
│   ├── player.js                # Player creation & connection state
│   ├── leaderboard.js           # comparePlayers, computeStandings, computePodium
│   ├── scoring.js               # calculateQuestionPoints, applySteal
│   ├── game.js                  # Pure state machine, views (matching mock-views.js), snapshots
│   ├── protocol.js              # Uppercase CODEBLOCK_* validation & outgoing builders
│   └── session.js               # Timers, broadcasts, auth, disconnect/rejoin via roomAdapter
└── scripts/
    ├── demo.js                  # Headless 4-player CLI demo + mock-views schema parity check
    └── tests/
        ├── pack.test.js
        ├── questions.test.js
        ├── scoring.test.js
        ├── leaderboard.test.js
        ├── game.test.js
        ├── protocol.test.js
        └── session.test.js
```

---

## 4. Figma Screen Inventory & Design System

Source: [CodeBox-UI (`R5s7eoYa5vt81zBrvIM4vV`)](https://www.figma.com/design/R5s7eoYa5vt81zBrvIM4vV/CodeBox-UI?node-id=0-1)

### Screen Mapping
| Surface | Figma Frame | Node ID | Canvas | Phase | Module | Key Elements |
|---|---|---|---|---|---|---|
| Host | Host Lobby | `3:125` | 1440×1024 | `lobby` | `host/screens/lobby.js` | Tilted `CODEBLOCK`, `ROOM CODE` + live code plate + Copy button, 2×4 horizontal isometric blocks (`LEADER` / `READY` badges), preset/language pills, `END SESSION` |
| Host | Game Instructions | `25:357` | 1440×1024 | `instructions` | `host/screens/instructions.js` | `Instructions` badge, 3 dark 3D rule bars ("Read the Code…", "Pick Your Block…", "Score Fast…"), 6s progress bar |
| Host | Round: Normal / Double / Steal | `25:429`, `25:444`, `25:456` | 1440×1024 | `round_intro` | `host/screens/round-intro.js` | White title card (`ROUND 1: NORMAL` / `ROUND 2: DOUBLE` / `ROUND 3: STEAL`), difficulty pill, twist rule bars, 5s bar |
| Host | Game Questions | `25:2` | 1440×1024 | `question_active` & `question_reveal` | `host/screens/question.js` | `20 ⏱` timer box, `Question X / 5`, answered pill, prompt bar, stacked charcoal 3D code-line blocks with dashed white `{{blank}}` slot, blue progress bar, 2×2 colored A–D blocks. **In-place Reveal:** winning block slots into the blank, wrong choices dim, explanation + per-player points + Steal banners appear below |
| Host | Game Round Tally | `33:2` | 1440×1024 | `round_summary` | `host/screens/summary.js` | `ROUND X COMPLETE` pill, gold `#01` row (`IN THE LEAD`), dark rows `02–08`, `UP NEXT: ROUND Y — DOUBLE/STEAL` |
| Host | Game Leaderboard | `32:2` | 1440×1024 | `game_over` | `host/screens/podium.js` | Top 3 podium (`#2` silver-blue, `#1` gold + `WINNER`, `#3` bronze/peach), rows `4–8`, `Back to lobby` button |
| Player | Player Lobby | `1:116` | 412×917 | `lobby` | `player/screens/lobby.js` | `CODEBLOCK` logo, `Waiting for Host to start [X/8]`, 8 vertical colored isometric pillars; non-leaders get 3D `READY` toggle, Room Leader gets Preset selector + `START GAME` |
| Player | Player Answers | `4:59` | 412×917 | `question_active` | `player/screens/question.js` | `CODEBLOCK` logo, `"Choose your answer!"` + prompt banner, blue timer bar, 4 tilted 3D A–D choice blocks (horizontal scroll on long lines) + immediate **Answer Locked** state |
| Player | *(Derived)* | — | 412×917 | `instructions`, `round_intro` | `player/screens/interstitial.js` | `"Eyes on the Main Screen!"` + round/twist summary + countdown + Room Leader `SKIP` |
| Player | *(Derived)* | — | 412×917 | `question_reveal` | `player/screens/reveal.js` | Non-color-only verdict (`✓ CORRECT`, `✕ INCORRECT`, `⏱ TIME'S UP`), correct option + explanation, `+pts`, Steal alert, updated rank, Room Leader `NEXT` & `ABORT` |
| Player | *(Derived)* | — | 412×917 | `round_summary`, `game_over` | `player/screens/standings.js` | Highlighted player row/rank, next-round teaser or final podium callout, Room Leader `NEXT ROUND` / `BACK TO LOBBY` |

### Visual Tokens & Reconciliations
- **Canvas:** 3-band diagonal pastel pink (`#FFB5D8` highlight, `#FF8DC4` mid) + mint teal floor (`#89E8DC`), crisp black offset shadows (`4–8px`).
- **Typography:** `Game Paused` display font (shared with `apps/host/assets/fonts/Game Paused DEMO.otf`), `Onest` UI sans, monospace (`JetBrains Mono` / `Fira Code` / `Consolas`) for code blocks.
- **Unified A/B/C/D Option Palette** *(resolves the B/C swap between Figma Host `25:2` and Player `4:59`)*:
  - **A:** Coral Red (`#F2706B` / edge `#C94E4A`)
  - **B:** Orange (`#F08A33` / edge `#C7691B`)
  - **C:** Gold Yellow (`#E8CA3A` / edge `#BFA11E`)
  - **D:** Sky Blue (`#7DB1F5` / edge `#5384C8`)
- **8-Player Block Colors** *(deterministic by `joinOrder % 8`)*: Purple `#9333EA`, Cyan `#06B6D4`, Magenta `#D946EF`, Orange `#EA580C`, Green `#22C55E`, Red `#EF4444`, Blue `#2563EB`, Yellow `#EAB308`.
- **Accessibility:** Readable at `360px` width (horizontal scroll inside option code spans), icon + text alongside color for Correct/Wrong/Timeout, flash/motion rate ≤ 3 Hz + `prefers-reduced-motion` support.

---

## 5. UI-First Milestone Roadmap

```mermaid
flowchart LR
    M0["M0: Docs & Contracts"] --> M1["M1: Shared Mock Views"]
    M1 --> M2["M2: Host UI + Preview"]
    M1 --> M3["M3: Player UI + Preview"]
    M2 --> M4["M4: Pure Engine & Python Pack"]
    M3 --> M4
    M4 --> M5["M5: Protocol, Session & Tests"]
    M5 --> M6["M6: Shared Repo Plug-in"]
```

### Milestone 0 — Docs & View Contracts
- Create `docs/game-rules.md` and `docs/integration-contract.md`.
- Freeze exact JSON schemas for `LobbyState`, `HostView`, `PlayerView`, and `CODEBLOCK_*` messages.
- **Exit criteria:** Every field used by UI and server is documented in one place.

### Milestone 1 — Shared Mock Views (`data/mock-views.js`)
- Create `data/mock-views.js` (zero-dependency browser ESM) exporting realistic, rule-accurate mock states for all 10 moments (`lobby`, `instructions`, `roundIntroNormal`, `questionActive`, `questionRevealStandard`, `roundSummary`, `roundIntroDouble`, `roundIntroSteal`, `questionRevealSteal` with Steal transfers, `gameOver`) for `host`, `leader`, and `player` views.
- **Exit criteria:** Both `host/preview.html` and `player/preview.html` can import `data/mock-views.js` directly without any bundler or backend.

### Milestone 2 — Host Main Screen UI (`host/`)
- Build `styles.css`, `syntax.js`, `index.js`, all 6 screens under `host/screens/`, and `host/preview.html` (with a floating screen switcher bar and simulated timer tick).
- Polish spacing, isometric block alignment, stacked 3D code-line blocks, dashed blank / in-place filled blank reveal, and podium layout against Figma screenshots at `1440×1024` and `1280×720`.
- **Exit criteria:** Every Host screen renders cleanly and accurately in `host/preview.html` with interactive copy-code, local countdown, and in-place reveal transitions.

### Milestone 3 — Player Mobile UI (`player/`)
- Build `styles.css`, `index.js`, all 5 screens under `player/screens/`, and `player/preview.html` (with screen switcher + `Room Leader` / `Player` role toggle + interactive answer locking and `READY` toggling).
- Verify layout at `412×917` (Figma size) and `360×800` (narrow phone), ensuring zero horizontal page overflow and ≥ 56px touch targets.
- **Exit criteria:** Both Room Leader and regular Player journeys feel crisp and responsive in `player/preview.html`.

### Milestone 4 — Pure Game Engine & Python Question Pack (`server/` + `data/packs/python.json`)
- Build pure CommonJS modules in dependency order:
  1. `server/constants.js`
  2. `server/pack.js` (single-pass validator enforcing schema, single `{{blank}}`, unique IDs/texts, ≤ 60-char options, and ≥ 10 questions per difficulty)
  3. `data/packs/python.json` (30 distinct, reviewed, unambiguous Python questions: 10 easy, 10 medium, 10 hard)
  4. `server/questions.js` (seeded RNG, non-repeating selection, **option shuffling built into `selectGameQuestions`**, and `toPublicQuestion` stripping answers/explanations)
  5. `server/player.js` & `server/leaderboard.js`
  6. `server/scoring.js` (speed bonus, Double, full Steal resolution)
  7. `server/game.js` (full state machine emitting the exact `HostView` / `PlayerView` shapes from M0/M1, plus `remainingMs` for `instructions`, `round_intro`, and `question_active`)
- **Exit criteria:** All unit tests (`pack`, `questions`, `scoring`, `leaderboard`, `game`) pass and `scripts/demo.js` runs a full 3×5 game verifying output parity with `data/mock-views.js`.

### Milestone 5 — Protocol, Session Adapter & Automated Tests (`server/protocol.js`, `server/session.js`, `scripts/tests/`)
- Build `server/protocol.js` (`CODEBLOCK_*` + `REJOIN_ROOM` validation and outgoing builders).
- Build `server/session.js` accepting an injected `roomAdapter` (timers, tailored host/player broadcasts, Room Leader auth, early close, mid-game disconnect & leader promotion, reconnect snapshots, abort, rematch, host disconnect cleanup).
- Write `protocol.test.js` and `session.test.js` using in-process mock sockets (fast, deterministic, zero port/sandbox issues).
- **Exit criteria:** `node --test "games/codeblock/scripts/tests/*.test.js"` passes 100%.

### Milestone 6 — Plug-In Handoff to Shared Repo (`apps/host`, `apps/player`, `server/`)
- Follow `docs/integration-contract.md` with Amira (`apps/host`, `server/rooms`) and Nathan (`apps/player`, `server/networking`):
  1. `apps/host`: route `gameMode === "CodeBlock"` to `mountHost(...)` and forward `CODEBLOCK_*` messages.
  2. `apps/player`: mount `mountPlayer(...)` on `codebox:join-success`, add `sessionStorage` reconnect (`REJOIN_ROOM`), and serve `/games/codeblock/player` from Express.
  3. `server/`: wire `createCodeBlockSessionManager({ roomAdapter })` into `websocket.js` + `roomManager.js`, add configurable local/ngrok WS URLs, and run a live 8-client playtest.

---

## 6. Clean Plug-In Contracts

### Host UI (`games/codeblock/host/index.js`)
```js
const host = mountHost(rootEl, {
    onEndSession: (roomCode) => {},     // triggers shared END_ROOM
    onReturnToLobby: (roomCode) => {},  // sends CODEBLOCK_RETURN_TO_LOBBY
});
host.renderLobby(lobbyState);
host.renderView(hostView);
host.unmount();
```

### Player UI (`games/codeblock/player/index.js`)
```js
const player = mountPlayer(rootEl, session, {
    onSend: (message) => {},            // sends CODEBLOCK_READY / START / ANSWER / ADVANCE / ABORT / RETURN_TO_LOBBY
});
player.updateSession({ role });
player.renderLobby(lobbyState);
player.renderView(playerView);
player.unmount();
```

### Session Adapter (`games/codeblock/server/session.js`)
```js
const sessionManager = createCodeBlockSessionManager({
    roomAdapter: {
        getRoom,            // (roomCode) => room | null
        setPlayerReady,     // (roomCode, playerId, ready) => void
        removePlayer,       // (roomCode, playerId) => void
        transferLobbyHost,  // (room, isEligible) => nextLeader | null
        setRoomStatus,      // (roomCode, status) => void
        resetLobbyReady,    // (room) => void
        serializePlayers,   // (room) => [{ playerId, playerName, role, ready }]
        endRoom,            // (roomCode, hostWs) => void
    },
    pack,                   // optional override (defaults to data/packs/python.json)
    timings,                // optional override for fast tests
});
```

### View Shapes
```js
// HostView (getHostView)
{
    phase,             // "lobby" | "instructions" | "round_intro" | "question_active" | "question_reveal" | "round_summary" | "game_over"
    round,             // 1..3
    questionIndex,     // 1..5
    difficulty,        // "easy" | "medium" | "hard"
    twist,             // "standard" | "double" | "steal"
    question,          // { id, prompt, snippet, options: [{ id, text }] } | null
    remainingMs,       // active countdown for instructions (6000), round_intro (5000), question_active (20000)
    answeredCount,
    totalPlayers,
    standings,         // [{ id, name, rank, totalScore, correctCount, connected }]
    reveal?,           // only in question_reveal: { correctOptionId, explanation, results, transfers, standings }
    podium?,           // only in game_over: top 3 standings entries
}

// PlayerView (getPlayerView / getSnapshot)
{
    phase, round, questionIndex, difficulty, twist,
    question, remainingMs, ownAnswer, ownScore, connected,
    standings?,        // OMITTED while phase === "question_active"
    reveal?,           // only in question_reveal: { correctOptionId, explanation, ownResult, transfers }
    podium?,           // only in game_over
}
```

---

## 7. Verification & Quality Gates

- **Visual Check (M2 & M3):** Open `games/codeblock/host/preview.html` (`1440×1024`, `1280×720`) and `games/codeblock/player/preview.html` (`412×917`, `360×800`) side-by-side with the Figma frames; verify option color parity, code legibility, horizontal overflow, and both Room Leader / Player states.
- **Automated Engine & Session Suite (M4 & M5):**
  ```bash
  node --test "games/codeblock/scripts/tests/*.test.js"
  ```
- **Schema Parity Check (M4):** `node games/codeblock/scripts/demo.js` validates `python.json`, runs a full 3×5 game, and asserts live engine view keys match `data/mock-views.js`.
- **Integration Check (M6):** 8-player local playtest (< 200 ms latency), answer secrecy check on raw WS frames, mid-question disconnect + reconnect snapshot, leader disconnect transfer, and Back-to-Lobby rematch.

---

## 8. Risks & Guardrails

| Risk | Mitigation |
|---|---|
| UI built on mock data drifts from backend view shapes | Lock shapes in `docs/integration-contract.md` (M0) and assert key parity between `game.js` and `data/mock-views.js` in M4 tests |
| Option-position bias (all answers in slot A) | Wire `shuffleOptions(question, rng)` directly into `selectGameQuestions` in M4 + unit test |
| Host vs Player A–D color mismatch | Define one canonical A–D color palette in M2 & M3 CSS variables |
| `apps/player` cannot import bundled/npm modules | Keep `player/` 100% zero-dependency native browser ESM |
| Merge conflicts with teammates' shared files | Keep all M0–M5 work strictly inside `games/codeblock/` and hand off clean plug-in adapters in M6 |
| Schedule crunch before demo | Trim animations or secondary language packs first; **never cut** answer secrecy, server-authoritative timers/scoring, or the podium reveal |
