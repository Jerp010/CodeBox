# CodeBlock — Game Guide, Configuration & Architecture

**CodeBlock** is a fast-paced, Jackbox-style competitive programming quiz mode for **CodeBox** (2–8 players). A shared desktop host displays 5-line syntax-highlighted code snippets with a missing line (`?`) while players join from mobile or desktop browsers and race to tap the matching code block (`A` / `B` / `C` / `D`) before the timer runs out across 3 escalating rounds.

---

## 1. How CodeBlock Works

### Roles
- **Desktop Host (`apps/host`):** Owns the shared TV/projector display — renders the Loading Screen, isometric 3D Lobby, **Game Settings Modal**, Instructions, Round Type Intros, 5-line Syntax-Highlighted Questions & In-Place Reveal, Round Tally, and Final Leaderboard Podium. Plays all host music and SFX, and exclusively controls `SETTINGS`, `BACK TO LOBBY`, and `END SESSION`.
- **Room Leader / Lobby Host (first player to join):** Plays alongside everyone else and owns the **START** plunger button in the Lobby (unlocked once at least 2 players are in the room and every non-leader player has tapped **READY**).
- **Players (`apps/player`):** Join with the 6-character room code and nickname. Follows Jackbox's **TV-first controller design** — phones show only the player's controls and personal verdict (`READY`, A/B/C/D answer blocks, instant private `✓ CORRECT` / `✕ INCORRECT` feedback, and personal round/final results) without duplicating the shared Host screen chrome.

### End-to-End Match Flow

```mermaid
flowchart LR
    A[Loading Screen<br/>~2.2s] --> B[Lobby<br/>2-8 Players + Ready Gate]
    B -->|Leader taps START| C[Instructions<br/>12s]
    C --> D[Round Intro<br/>8s<br/>Normal / 2x Double / Steal]
    D --> E[Question Active<br/>15s / 20s / 30s<br/>Early-Close if All Answer]
    E --> F[In-Place Reveal<br/>5s<br/>Fill Blank + Pick Counts]
    F -->|More Qs in Round| E
    F -->|End of Round 1 or 2| G[Round Tally<br/>6s]
    G --> D
    F -->|End of Round 3| H[Final Leaderboard<br/>Top-3 Podium + Rows 4-8]
    H -->|Host: BACK TO LOBBY| B
    H -->|Host: END SESSION| I[End Room]
```

1. **Loading Screen (`games/codeblock/host/screens/loading.js`):**
   - Clicking the **CodeBlock** folder on the Main Menu opens the `#FFB6D6` Loading Screen immediately while `CREATE_ROOM` runs in the background.
   - Displays lineless 3D isometric `C O D E` blocks bouncing over dark floor pads, a 3D charcoal status bar, and a `#0092ed` blue progress bar for at least `2200 ms`, buffering any early room/player events until the transition fades smoothly into the Lobby.

2. **Lobby & Strict Ready Gate:**
   - **Host Lobby (`Figma 3:125`, `1440×1024`):** Displays the 6-character Room Code (click to copy), a scannable room QR code (`shared/player-qr.js`), `Players Ready [X/Y]` counter (counts the Room Leader as ready so a full room totals `[8/8]`), `SETTINGS` modal trigger, `END SESSION` button (wired to the unified exit modal), and 8 staggered isometric player slots (`P1`–`P8`) with dashed empty floor sockets.
   - **Player Lobby (`Figma 1:116`, `412×917`):** Displays staggered vertical 3D isometric player pillars with name-driven heights, top-cap initials, green ready checkmarks, `YOU` badge, and a 3-tone isometric plunger button (**START** for the Room Leader, **READY / READY!** for other players).
   - **Ready Gate:** Both the Player Lobby UI and `startCodeBlockGame` on the server require `players.length >= 2` **and** every non-leader player to be ready (otherwise the server rejects `CODEBLOCK_START` with `PLAYERS_NOT_READY`).

3. **Game Instructions (`12s`) & Round Intros (`8s`):**
   - **Host:** Displays borderless white plates and dark 3D charcoal rule bars with a bottom `#0092ed` countdown bar (`Figma 25:357`, `25:429`, `25:444`, `25:456`).
   - **Players:** Clean eyes-up screen (`INSTRUCTIONS` / `ROUND X` + `Look at the Host Screen!`).

4. **Questions, Instant Feedback & In-Place Reveal:**
   - **Active Question (`15s` / `20s` / `30s`):**
     - Host (`Figma 25:2`) displays 5 stacked 3D charcoal code lines with syntax highlighting and a `?` blank block, top stopwatch, `Question X / Y` plate, top-left language badge (`PYTHON` / `JAVASCRIPT` / `JAVA`), round/twist pill (showing `LEADER: <name>` during Round 3 Steal), live answered counter (`X / Y Answered`), blue timer bar, and 4 `A/B/C/D` choice blocks.
     - Players (`Figma 4:59` streamlined controller) see only `CODEBLOCK`, `"Choose your answer!"`, the slim blue timer bar, and 4 spacious straight 3D `A/B/C/D` choice buttons.
     - **Instant Private Feedback:** The first tap locks the player's choice on the server; `CODEBLOCK_ANSWER_LOCKED` returns a private `isCorrect` boolean only to that player so their tapped block immediately highlights **`✓ CORRECT`** (green glow) or **`✕ INCORRECT`** (red outline + shake) without revealing the winning letter to other players.
     - **Early Close:** If all connected players lock in before the timer hits `0`, the server transitions immediately to Reveal.
   - **In-Place Reveal (`5s`):**
     - Host timer displays `0`, the missing `?` blank fills in with the syntax-highlighted winning line, the winning choice glows green while others dim, and every choice block displays a player-count pill showing how many players picked `A`, `B`, `C`, or `D`.
     - Players see only their personal verdict (`✓ CORRECT!`, `✕ INCORRECT`, or `⏱ TIME'S UP!`), `+X PTS` delta, any Round 3 Steal banner, and `TOTAL: X PTS`.

5. **3-Round Scoring & Twists (`games/codeblock/server/engine.js`):**
   - Every correct answer earns speed-weighted points:
     - `speedBonus = Math.round(MAX_SPEED_BONUS * remainingRatio)` (where `BASE_POINTS = 100`, `MAX_SPEED_BONUS = 500`, so `100`–`600` pts per normal question).
   - When **Round Twists** are enabled (default `ON`):

   | Round | Mode | Twist Rules |
   | :---: | :--- | :--- |
   | **1** | **Normal** | Standard speed-based scoring (`100`–`600` pts per correct answer). |
   | **2** | **2× Double** | All points earned this round are doubled (`200`–`1200` pts per correct answer). |
   | **3** | **Steal** | Any player who answers correctly **faster than the pre-question leader** (or when the leader answers wrong / times out) steals `100` pts from the leader (`MAX_STEAL_PER_QUESTION = 300`, split fairly if 4+ stealers qualify; leader score floored at `0`). |

   - **Tie-breaking:** `totalScore` (desc) → `correctCount` (desc) → `totalCorrectMs` (asc, faster cumulative correct time wins) → `joinOrder` (asc).

6. **Round Tally (`Figma 33:2`, `6s`) & Final Leaderboard (`Figma 32:2`):**
   - **Round Tally:** Shown automatically after **Round 1** and **Round 2** only (`ROUND TALLY`, gold Rank `01` with `IN THE LEAD`, dark rows `02`–`08`, and `UP NEXT` preview). Phones display `ROUND X TALLY` + `Look at the Host Screen!`.
   - **Final Leaderboard:** Shown directly after **Round 3** — Top-3 Podium (`#2` silver-blue, `#1` gold with `WINNER` badge, `#3` bronze/peach), dark rows `04`–`08`, and Host-only **`BACK TO LOBBY`**. Phones show the player's personal `#X PLACE` / `WINNER` plate + `Waiting for Host...`.

7. **Hybrid Disconnect & Refresh Sync:**
   - **In Lobby (Clean Leave):** Refreshing or closing a player browser immediately removes them from `room.players`, promotes `room.players[0]` to `lobby_host` (clearing `ready`) if the Room Leader left, and broadcasts `PLAYER_LEFT` to Host and all remaining players.
   - **Mid-Game (Auto-Rejoin):** Active match identity (`roomCode`, `playerId`, `playerName`) is saved to `sessionStorage` only while a match is running (cleared on Lobby return, `ROOM_CLOSED`, or `REJOIN_ERROR`). Refreshing mid-game automatically sends `CODEBLOCK_REJOIN`, re-attaches the socket, and restores the exact live phase, synced timer, score, and locked answer state. Unanswered disconnected players never stall `allAnswered` early-close, and still-disconnected players are pruned when returning to Lobby.
   - **Desktop Host Disconnect:** Immediately closes the room, cleans up active timers, and notifies connected players with `ROOM_CLOSED`.

---

## 2. Question Packs, Syntax Highlighting & Unified Palettes

### Language Packs (`games/codeblock/data/packs/`)
All 3 packs share the exact same validated JSON schema (**30 questions each / 90 total**: 10 `easy`, 10 `medium`, 10 `hard`; exactly **5 lines**, **1 `{{blank}}`**, **4 unique options**, `correctIndex`, and `explanation`):

| Pack ID | File | Questions | Key Topics |
| :--- | :--- | :---: | :--- |
| `python` | [`python.json`](../games/codeblock/data/packs/python.json) | `30` (10E / 10M / 10H) | Functions, loops, slicing, lists/dicts/sets, comprehensions, `enumerate`/`zip`, sorting, `all()` |
| `javascript` | [`javascript.json`](../games/codeblock/data/packs/javascript.json) | `30` (10E / 10M / 10H) | `const`/`let`, `===`, `map`/`filter`/`reduce`/`every`/`find`, destructuring, spread, `Set`, `??`, `JSON.parse`, recursion |
| `java` | [`java.json`](../games/codeblock/data/packs/java.json) | `30` (10E / 10M / 10H) | Primitives, `String`/`.equals()`, enhanced `for`, `ArrayList`, `StringBuilder`, `Map`/`.getOrDefault()`, `Arrays.sort()`, casting, recursion |

### Difficulty Presets
| Preset | Round 1 | Round 2 | Round 3 |
| :--- | :---: | :---: | :---: |
| **Casual** (`casual`) | `easy` | `easy` | `medium` |
| **Normal** (`normal`, default) | `easy` | `medium` | `hard` |
| **Expert** (`expert`) | `medium` | `hard` | `hard` |

### Multi-Language Syntax Highlighter (`games/codeblock/host/syntax.js`)
Zero-dependency, XSS-safe tokenizer (`highlightCodeLine(line, language)`) matching Figma `25:2` colors:
- **Keywords (`.cb-tok-kw`):** `#fd3fab`
- **Functions, Types & Builtins (`.cb-tok-fn`):** `#96e890`
- **Numbers (`.cb-tok-num`):** `#f8923f`
- **Strings, Template & Char Literals (`.cb-tok-str`):** `#ffde20`

### Unified Choice & Player Block Palettes
- **Choices (`A/B/C/D`, unified across Host `25:2` & Player `4:59`):**
  - `A`: Coral Red `#F87477` · `B`: Orange `#EB883B` · `C`: Yellow `#EBD13B` · `D`: Sky Blue `#82BAFA`
- **Player Lobby Blocks (`P1`–`P8`, matched 1-to-1 across Host `3:125` & Player `1:116`):**

| Slot | Color | Bright Face | Shade Face | Initial Color |
| :---: | :--- | :---: | :---: | :---: |
| **P1** | Purple | `#C338F2` | `#9920C2` | `#c338f1` |
| **P2** | Cyan | `#37E4DB` | `#32B7B0` | `#37e4db` |
| **P3** | Pink | `#E328C1` | `#BD199F` | `#e328c1` |
| **P4** | Orange | `#EE7E1D` | `#BF5900` | `#ee7e1d` |
| **P5** | Green | `#68D43D` | `#57BD2F` | `#68d43d` |
| **P6** | Red | `#E44025` | `#C23B24` | `#e44025` |
| **P7** | Blue | `#2949C7` | `#1B36A3` | `#2949c7` |
| **P8** | Yellow | `#FFDE20` | `#D2B40A` | `#ffde20` |

---

## 3. Audio System Reference

Managed by [`games/codeblock/host/audio.js`](../games/codeblock/host/audio.js) on the **Host screen only** (Player phones stay silent in Jackbox style to avoid audio echo and answer spoilers). Both **MUSIC** and **SFX** toggle live from the Host Lobby Settings Modal.

### Background Music (`games/codeblock/host/assets/audio/codeblock_bgm.mp3`)
- Loops continuously (`loop = true`) with smooth `requestAnimationFrame` fade-in/fade-out transitions and automatic autoplay unlock on the Main Menu click.
- **Phase-aware volume levels:** `loading` (`0.28`), `lobby` / `instructions` (`0.32`), `round_intro` / `victory` (`0.36`), `question` (`0.42`).
- **Soft ducking:** Temporarily dips to ~36% volume during big stings (`roundIntro`, `revealCorrect`, `stealZing`, `roundTally`, `winnerFanfare`), then fades smoothly back up.

### Built-In Web Audio API SFX Cues (`playSfx`)
| Cue | Trigger |
| :--- | :--- |
| `loadingStart` | CodeBlock Loading Screen opens |
| `uiClick` | Settings open/close/change, Room Code copy, Instructions enter |
| `playerJoin` / `playerLeave` | Player joins or leaves the Host Lobby |
| `playerReady` | Player toggles Ready in Lobby |
| `roundIntro` | Round 1 / 2 / 3 Intro screen appears (ducks BGM) |
| `countdownTick` | Final 5 seconds (`5, 4, 3, 2, 1`) of `question_active` (higher accent on `1`) |
| `answerPop` | Live answered counter increments on Host Question screen |
| `revealCorrect` | In-Place Reveal (standard/double questions, ducks BGM) |
| `stealZing` | In-Place Reveal when points are stolen in Round 3 (ducks BGM) |
| `roundTally` | Round 1 / 2 Tally screen appears (ducks BGM) |
| `winnerFanfare` | Final Leaderboard Podium appears (ducks BGM) |

---

## 4. Settings & Configuration Knobs

### Host Lobby Settings Modal (`games/codeblock/host/components/settings-modal.js`)
Synced live to the server room via `UPDATE_SETTINGS` and normalized identically by `engine.normalizeSettings`:

| Setting Key | Default | Options |
| :--- | :---: | :--- |
| `difficulty` | `"normal"` | `"casual"`, `"normal"`, `"expert"` |
| `language` | `"python"` | `"python"`, `"javascript"`, `"java"` |
| `timePerQuestion` | `20` | `15`, `20`, `30` (seconds) |
| `questionsPerRound` | `5` | `3` (9 total), `5` (15 total) |
| `roundTwists` | `true` | `true` (Normal · 2× · Steal) / `false` (All Normal) |
| `sfxEnabled` | `true` | `true` / `false` (Host SFX) |
| `musicEnabled` | `true` | `true` / `false` (Host BGM) |

### Server Engine Constants (`games/codeblock/server/engine.js`)
| Constant | Default | Purpose |
| :--- | :---: | :--- |
| `INSTRUCTIONS_MS` | `12000` | Game Instructions screen duration (`12s`) |
| `ROUND_INTRO_MS` | `8000` | Round Type Intro duration (`8s`) |
| `REVEAL_MS` | `5000` | In-Place Answer Reveal hold duration (`5s`) |
| `TALLY_MS` | `6000` | Round 1 & Round 2 Tally hold duration (`6s`) |
| `BASE_POINTS` | `100` | Base points per correct answer |
| `MAX_SPEED_BONUS` | `500` | Maximum speed bonus per correct answer (`100`–`600` normal, `200`–`1200` double) |
| `STEAL_PENALTY` | `100` | Points stolen per qualifying faster player in Round 3 |
| `MAX_STEAL_PER_QUESTION` | `300` | Cap on total points stolen from the leader on a single question |

---

## 5. Architecture & WebSocket Protocol

### Directory Layout
```text
games/codeblock/
├── data/packs/          # python.json, javascript.json, java.json (30 questions each)
├── host/                # Vite ESM Host UI (1440x1024 scaled stage)
│   ├── assets/          # Local Figma SVGs/PNGs (blocks/, bars/, question/) + audio/codeblock_bgm.mp3
│   ├── components/      # settings-modal.js
│   ├── screens/         # loading.js, lobby.js, instructions.js, round-intro.js,
│   │                    # question.js, round-tally.js, leaderboard.js
│   ├── audio.js         # Looping BGM + Web Audio API SFX engine
│   ├── index.js         # Host controller (mountCodeBlockHost)
│   ├── styles.css       # Scoped .cb-* Host styles
│   └── syntax.js        # Multi-language XSS-safe syntax highlighter
├── player/              # Zero-dependency native browser ESM Player UI (412x917 scaled stage)
│   ├── assets/          # pad.svg
│   ├── screens/         # lobby.js, interstitial.js, question.js
│   ├── index.js         # Player controller (mountCodeBlockPlayer)
│   └── styles.css       # Scoped .cb-p-* / .cb-pa-* Player styles
└── server/
    └── engine.js        # CommonJS server-authoritative 3-round game engine
```

Shared bridge hooks (all tagged with `// [CodeBlock]` or `<!-- [CodeBlock] -->`):
- `apps/host/index.html`, `apps/host/scripts/main-menu.js`, `apps/host/scripts/codeblock-lobby.js`
- `apps/player/index.html`, `apps/player/main.js`
- `server/networking/websocket.js`, `server/rooms/roomManager.js`

> **Module Boundary Rule:** `games/codeblock/player/` is served directly by Express with no bundler and must remain 100% zero-dependency native browser ESM. Browser modules under `host/` and `player/` must never import CommonJS modules from `games/codeblock/server/`.

### WebSocket Messages
| Direction | Message Type | Purpose |
| :--- | :--- | :--- |
| Host → Server | `CREATE_ROOM` (`gameMode: "CodeBlock"`) | Create a CodeBlock room (max 8 players) |
| Server → Host | `ROOM_CREATED` | Returns `roomCode`, `roomId`, `gameMode`, `maxPlayers` |
| Player → Server | `JOIN_ROOM` | Join room by 6-character code & nickname (first player becomes `lobby_host`) |
| Server → All | `JOIN_SUCCESS`, `PLAYER_JOINED` | Confirms join & updates Host/Player lobby snapshots |
| Player → Server | `PLAYER_READY` | Toggle player ready state in Lobby |
| Server → All | `PLAYER_READY_UPDATED` | Broadcasts updated `players`, `readyCount`, `readyTotal` |
| Host → Server | `UPDATE_SETTINGS` | Validates & persists room settings via `engine.normalizeSettings` |
| Server → All | `SETTINGS_UPDATED` | Broadcasts normalized room settings |
| Leader → Server | `CODEBLOCK_START` | Starts match (server enforces `>= 2` players and all non-leaders ready) |
| Server → All | `CODEBLOCK_PHASE` | Authoritative phase transitions (`instructions`, `round_intro`, `question_active`, `question_reveal`, `round_tally`, `game_over`, `lobby`) |
| Player → Server | `CODEBLOCK_ANSWER` | Locks player's first valid `A` / `B` / `C` / `D` choice |
| Server → Player | `CODEBLOCK_ANSWER_LOCKED` | Private confirmation with immediate `isCorrect` boolean |
| Server → Host | `CODEBLOCK_ANSWER_COUNT` | Updates live `answeredCount / totalConnected` pill |
| Player → Server | `CODEBLOCK_REJOIN` | Mid-game auto-rejoin via `sessionStorage` (restores `JOIN_SUCCESS` + live `CODEBLOCK_PHASE`, or returns `REJOIN_ERROR`) |
| Server → All | `PLAYER_LEFT` | Broadcasts Lobby disconnect + `newLobbyHostId` if Room Leader changed |
| Host → Server | `CODEBLOCK_RETURN_TO_LOBBY` | Host-only reset back to Lobby (prunes offline players, resets ready states) |
| Host → Server | `END_ROOM` → `ROOM_ENDED` / `ROOM_CLOSED` | Ends session, stops server timers, and disconnects players |

---

## 6. Running Locally & Offline UI Previews

### Local Development
1. **Build server & player bundle (once, or after edits):**
   ```bash
   npm run build
   ```
2. **Start backend server (Terminal 1):**
   ```bash
   npm start          # Auto Online: ngrok → Free Cloudflare → Local Wi-Fi
   # or:
   npm run start:local
   ```
3. **Start Host dev server (Terminal 2):**
   ```bash
   npm run host:dev
   ```
   *(Or desktop app via Tauri: `cd apps/host && npx tauri dev`.)*
4. **Open in browser:**
   - **Host:** `http://localhost:5173`
   - **Players:** `http://localhost:3000/` (or `http://<your-PC-LAN-IP>:3000/` on phones over the same Wi-Fi)

### Offline Visual Preview URLs (No Server Needed)
| Screen | Preview URL |
| :--- | :--- |
| Host Loading Screen | `http://localhost:5173/?preview=codeblock-loading` |
| Host Lobby (`0..8` players, `0..7` ready) | `http://localhost:5173/?preview=codeblock-lobby&players=8&ready=4` |
| Host Instructions | `http://localhost:5173/?preview=codeblock-instructions` |
| Host Round Intro (`1`, `2`, `3`) | `http://localhost:5173/?preview=codeblock-round&round=2` |
| Host Question (`python`, `javascript`, `java`) | `http://localhost:5173/?preview=codeblock-question&lang=javascript` |
| Host Answer Reveal | `http://localhost:5173/?preview=codeblock-reveal&lang=java` |
| Host Round Tally (`33:2`) | `http://localhost:5173/?preview=codeblock-tally` |
| Host Final Leaderboard (`32:2`) | `http://localhost:5173/?preview=codeblock-leaderboard` |
| Player Lobby (`player` / `leader`) | `http://localhost:3000/?preview=codeblock-lobby&players=8&role=leader` |
| Player Interstitial (`instructions` / `round`) | `http://localhost:3000/?preview=codeblock-interstitial&phase=round&round=2` |
| Player Active Question | `http://localhost:3000/?preview=codeblock-answer` |
| Player Reveal Verdict | `http://localhost:3000/?preview=codeblock-reveal` |
| Player Round Tally | `http://localhost:3000/?preview=codeblock-tally` |
