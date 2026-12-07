# TypeByte — Game Guide, Configuration & Roadmap

**TypeByte** is a fast-paced, cooperative multiplayer programming boss-fight mode for **CodeBox** (1–8 players). A desktop host displays the boss arena on a shared screen while players join from mobile or desktop browsers, pick their preferred programming language, and type code snippets to damage the boss before the whole team is defeated.

---

## 1. How TypeByte Works

### Roles
- **Desktop Host (`apps/host`):** Creates the room, shows the TypeByte loading screen (`>= 2200ms`), displays the VS Code–styled lobby with a scannable room QR code, runs the starting animation and instructions, renders the live boss battle arena and attack lanes, plays all TypeByte audio (Host-only), and controls post-game `PLAY AGAIN` / `MAIN MENU` actions (and the unified `Escape` exit confirmation modal).
- **Lobby Host (first player to join):** Picks a programming language and types `start` on their phone to launch the match once all players are ready. If the Lobby Host disconnects, host privilege transfers automatically to the next player. (The Desktop Host can also click `START GAME` in the lobby menu bar.)
- **Players (`apps/player`):** Join via QR code or the 6-character room code and nickname, pick a programming language (`Python`, `JavaScript`, `Java`, or `C++`), and type code prompts shown in their personal terminal to attack the boss. Player phones stay silent so all audio plays cleanly on the shared Host screen.

### End-to-End Match Flow

```mermaid
flowchart LR
    A[Lobby<br/>Pick Language] --> B[INTRO Phase<br/>Slide-Up + Instructions<br/>2s Black + 1s Fade-In]
    B --> C[COOLDOWN<br/>3-2-1 Countdown]
    C --> D[PLAYING<br/>4-Phase Boss Fight]
    D -->|Boss HP = 0| E[WIN<br/>Final Hit -> Results]
    D -->|All Players HP = 0| F[LOSS<br/>All Hits -> Results]
    E -->|PLAY AGAIN| C
    F -->|PLAY AGAIN| C
    E -->|MAIN MENU| G[End Room]
    F -->|MAIN MENU| G
```

1. **Loading Screen, Lobby & Language Selection:**
   - Opening TypeByte displays a loading screen for at least `2200 ms` (`TYPEBYTE_LOADING_MIN_DURATION_MS`), buffering early room/join/start events and allowing `Escape` cancellation before mounting the lobby, scannable room QR code (`shared/player-qr.js`), and lobby music.
   - Every player starts with no language selected (yellow dot on Host Lobby).
   - Players pick `Python` (`.py`), `JavaScript` (`.js`), `Java` (`.java`), or `C++` (`.cpp`); their dot turns green and their name updates to `<name><ext>`.
   - The server tracks readiness (`TYPEBYTE_READY_STATUS`) and rejects `START_GAME` with `PLAYERS_NOT_READY` until every connected player has chosen a language.

2. **Starting Sequence & Instructions (`INTRO` Phase):**
   - On the initial `START_GAME`, the server creates the session in `phase: "INTRO"` (locking player input and holding timers).
   - Host stops `lobby-loop-audio`, reveals `typebyte --start`, slides the lobby terminal up over the editor, displays `STARTING.` → `STARTING..` → `STARTING...` (1 second per dot) below the prompt while keeping the room code visible, and types out the **Mission Instructions** with a blinking terminal cursor.
   - Players see a locked `STARTING... — Watch the host screen for instructions` overlay.
   - After a brief reading hold, Host fades to pure black for **2 seconds**, mounts the Host Battle Screen, fades it in over **1 second**, and sends `TYPEBYTE_INTRO_COMPLETE` to the server.
   - *(On `PLAY AGAIN` rematches, the `INTRO` phase is skipped and the match jumps straight to the 3-2-1 cooldown.)*

3. **Pre-Match Countdown (`COOLDOWN` Phase):**
   - Server broadcasts `TYPEBYTE_COOLDOWN_START` and counts down `3 → 2 → 1` (`MATCH_COOLDOWN_SECONDS = 3`) on both Host and Player screens.
   - `countdown.mp3` plays on Host and `bg-audio.mp3` starts looping on Host (player phones remain silent).
   - On `TYPEBYTE_ROUND_START`, player inputs unlock and the boss turn timer starts.

4. **Randomized Single Boss & 4-Phase HP Escalation:**
   - Each match randomly selects **1 boss** from `BOSSES`, and every player receives single-line prompts in their chosen language scoped to that boss's coding specialty (without repeating prompts until the pool is exhausted).
   - Total boss HP scales with team size: `BOSS_HEALTH_PER_PLAYER (8) × playerCount`. Every correct submission deals `1` damage, averaging **8 correct prompts per player** (2 per phase).
   - As boss HP crosses **75%**, **50%**, and **25%**, the boss automatically escalates:

   | Phase | Boss HP Range | Difficulty | Turn Timer | Full Boss Damage | Reduced Boss Damage |
   | :---: | :---: | :---: | :---: | :---: | :---: |
   | **1** | `> 75%` | `EASY` | `30s` | `3` | `1` |
   | **2** | `<= 75%` and `> 50%` | `EASY` | `30s` | `4` (`+1`) | `2` |
   | **3** | `<= 50%` and `> 25%` | `MEDIUM` | `45s` | `5` (`+1`) | `2` |
   | **4** | `<= 25%` | `HARD` | `60s` | `6` (`+1`) | `3` |

   *(Reduced damage formula: `Math.max(1, Math.floor(boss.damage / 2))`.)*

5. **3-Tier Real-Time Input Evaluation (`games/typebyte/server/input.js`):**
   - Submissions are evaluated server-side in pure JS (no `eval`/external compiler) with **blind typing** on phones (the terminal displays a dimmed startup instruction `"Type the code below and press Enter"` above the first prompt, with no live typo hints before pressing Enter):
     1. **`MATCH` (0 player damage → player attacks boss):** Exact match or spacing-only difference (forgives leading/trailing spaces and extra/missing spaces around punctuation/operators while preserving whitespace/escaped quotes inside string literals, rejecting split multi-character operators, and requiring spaces between adjacent identifier/keyword words like `for i` or `int x`).
     2. **`INCORRECT_INPUT` (reduced boss counterattack, `"INCORRECT_INPUT!"`):** Valid syntax structure matching the prompt, but wrong literal/case/variable content (e.g., `print("hello")` vs. `print("Hello")`).
     3. **`SYNTAX_ERROR` (full boss counterattack, `"SYNTAX_ERROR!"` or `"MISSING_SEMICOLON!"`):** Broken quotes/brackets, misspelled keywords/functions, or a missing trailing `;` in Java or C++.
   - Each submission includes the active `challengeId`; stale or missing `challengeId` submissions are ignored on the server without damaging the player.
   - Missed prompts are retired into dimmed terminal history and replaced with a fresh prompt immediately.

6. **Two Boss Attack Sources & Synchronized Cross-Screen Handoff:**
   - **Immediate counterattack:** Triggered on wrong submission (`INCORRECT_INPUT` or `SYNTAX_ERROR`).
   - **Repeating turn-end AoE attack:** When the boss turn timer hits `0`, the boss attacks all living, connected, active players—players who submitted at least once during the turn take **reduced** damage (`"BOSS_STRIKE!"`), while idle players take **full** damage (`"IDLE_PENALTY!"`). `submittedThisTurn` then resets and the timer restarts at the current phase's interval.
   - **Visual sync:**
     - *Player → Boss:* White code slides up the phone rail (`1150ms`), then chips letter-by-letter up the Host lane (`900ms`) into the boss (triggering `-damaged.gif` flash + shake + HP drop).
     - *Boss → Player:* Red error text flies down the Host lane (`950ms`). When it hits the player's icon on Host, Host sends `TYPEBYTE_BOSS_ATTACK_HANDOFF` to the server (with a fallback timer), releasing the red text onto that player's phone rail (`155 px/s`), which shakes their HP bar and deducts HP only once the final character enters the gauge (with an out-of-order guard so delayed impacts never overwrite newer explicit HP).

7. **Mid-Game Join, Disconnect/Rejoin & Host Transfer:**
   - **Disconnect & Rejoin:** Players who refresh or disconnect mid-match stay in the room/session marked `disconnected: true` with their HP and score preserved (offline players do not take turn damage and show an `OFFLINE` badge on Host). Reconnecting via `sessionStorage` (`TYPEBYTE_REJOIN`) or re-entering their nickname via `JOIN_ROOM` restores their session; if rejoining mid-turn while alive, they enter `waitingForNextTurn: true` and automatically re-enter with a fresh challenge when the next turn starts (`TYPEBYTE_TURN_ACTIVATED`).
   - **Mid-Game New Joins:** Brand-new players can join an active match (up to the 8-player cap), choose their programming language, and enter the battle (`TYPEBYTE_PLAYER_JOINED`). Once the match has finished (`phase: "FINISHED"`), new joins are rejected with `JOIN_ERROR` (`code: "SESSION_FINISHED"`).
   - **Lobby Host Transfer:** If the `lobby_host` disconnects, host control transfers automatically to the next connected player (`codebox:host-privilege-transferred`).

8. **Impact-Synced Win/Loss, Scoring & Results:**
   - Match ends **only** when `boss.defeated` (**`WIN`**) or all connected players reach `0` HP (**`LOSS`**).
   - **Deferred finale:** Game-over audio and the Result overlay wait until the winning syntax actually collides with the boss (on `WIN`) or all fatal boss attacks hit the players (on `LOSS`).
   - **Performance scoring** (floored at `0`, tie-broken by `score` → `correctCount` → `health`):
     - Correct hit: `+100` (`EASY`), `+150` (`MEDIUM`), `+200` (`HARD`)
     - Penalties: `-15` per `INCORRECT_INPUT`, `-30` per `SYNTAX_ERROR` / `MISSING_SEMICOLON`
     - Survival bonus: `+10 × remainingHealth`
     - Team victory bonus (`WIN`): `+200`
   - **Host Result UI:** Displays the live layered boss background, top-right room-code badge, ASCII `WINNER`/`DEFEAT` banner, 5-column leaderboard (`RANK`, `PLAYER`, `HITS`, `ACCURACY`, `POINTS`) in boss theme colors, and bottom-left `PLAY AGAIN` / `MAIN MENU` buttons.
   - **Player Result UI:** Displays only `VICTORY` / `DEFEAT` and `Waiting for host...` (no personal score or leaderboard on phones).

---

## 2. Bosses & Visual Theme Configuration

Defined in [`games/typebyte/server/constants.js`](../games/typebyte/server/constants.js) (gameplay metadata) and [`games/typebyte/shared/bosses.js`](../games/typebyte/shared/bosses.js) (assets, scaling, and Figma theme colors):

| Boss ID | Display Name | Challenge Specialty | Sprite Scale | Text & Badge Color | Layered BG Base | BG Image Opacity |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| `syntax-slime` | **Syntax Slime** | Loops & Iteration | `1.45` | `#14480D` (green) | `#052C05` | `30%` (`0.3`) |
| `bug-beast` | **Bug Beast** | Functions & Lambdas | `1.25` | `#4E1A6D` (purple) | `#3A2E46` | `70%` (`0.7`) |
| `runtime-reaper` | **Runtime Reaper** | Data & Runtime Ops | `1.0` | `#772529` (red) | `#0A0101` | `30%` (`0.3`) |

- **Room Code Badge:** Black outer border (`#000000` in `games/typebyte/assets/room-code-badge.svg`), black `"ROOM CODE"` label, and boss-colored ASCII room code.
- **Boss Assets (`games/typebyte/assets/`):** `<id>.gif`, `<id>-damaged.gif`, and `<id>-bg.png`.

---

## 3. Audio System Reference

Managed by [`games/typebyte/shared/audio.js`](../games/typebyte/shared/audio.js) (`createTypeByteAudio()`), which handles browser autoplay unlocking, `onBlocked` (`NotAllowedError`) stinger retries, idempotent SFX completion, and `loopGenerations` cancellation guards.

TypeByte audio is **Host-only** — player phones remain completely silent (player-side audio was removed in PR #28 and PR #30 to prevent multi-phone echo during group play):

| Key | File | Mode | Volume | Plays When (Host Only) | Stops When |
| :--- | :--- | :---: | :---: | :--- | :--- |
| `lobbyLoop` | `lobby-loop-audio.mp3` | Loop | `0.20` | Lobby mounts (after loading completes) | Immediately on `START_GAME`, `codebox:audio-suspend`, or room end |
| `countdown` | `countdown.mp3` | SFX | `0.85` | 3-2-1 countdown starts (initial & replay) | Natural end / room end |
| `bgAudio` | `bg-audio.mp3` | Loop | `0.22` | Countdown / battle begins (initial & replay) | Final game-over collision / room end |
| `gameOver` | `game-over.mp3` | SFX | `0.90` | After all fatal boss attacks collide (`LOSS`) | Natural end / replay / exit |
| `winner` | `winner.mp3` | SFX | `0.90` | After winning code collides with boss (`WIN`) | Natural end / replay / exit |
| `resultAudio` | `result-audio.mp3` | Loop | `0.25` | After `winner`/`gameOver` stinger on Results | `PLAY AGAIN` / `MAIN MENU` / room end |

> **Note:** `games/typebyte/assets/` and `TYPEBYTE_AUDIO_URLS` still contain the 4 legacy player-side tracks (`player-loop-audio.mp3`, `attack.mp3`, `hp-loss.mp3`, `defeat.mp3`), but `apps/player/scripts/typebyte-waiting.js` does not import or play audio.

---

## 4. Settings & Configuration Knobs

### Server Gameplay & Timing (`games/typebyte/server/constants.js`)
| Constant | Default | Purpose |
| :--- | :---: | :--- |
| `BOSS_HEALTH_PER_PLAYER` | `8` | Boss HP multiplier per player (keep divisible by `4` for clean 75%/50%/25% quarters) |
| `MIN_PLAYER_COUNT` / `MAX_PLAYER_COUNT` | `1` / `8` | Allowed team size per room |
| `PLAYER_MAX_HEALTH` | `20` | Starting HP for every player |
| `PLAYER_ATTACK_DAMAGE` | `1` | Boss HP removed per `MATCH` submission |
| `BOSS_BASE_DAMAGE` | `3` | Phase 1 full boss damage (`+1` each phase → `3 / 4 / 5 / 6`) |
| `MATCH_COOLDOWN_SECONDS` | `3` | Pre-match `3-2-1` countdown duration |
| `BOSS_ATTACK_INTERVAL_SECONDS` | `{ EASY: 30, MEDIUM: 45, HARD: 60 }` | Repeating turn-end AoE countdown per difficulty |
| `SCORE_BY_DIFFICULTY` | `{ EASY: 100, MEDIUM: 150, HARD: 200 }` | Points awarded per correct submission |
| `SCORE_INCORRECT_INPUT_PENALTY` / `SCORE_SYNTAX_ERROR_PENALTY` | `15` / `30` | Score deduction per wrong submission tier |
| `SCORE_PER_REMAINING_HP` / `SCORE_VICTORY_BONUS` | `10` / `200` | End-of-match survival & team victory bonuses |
| `PLAYER_TO_HOST_HANDOFF_MS` | `1150` | Delay before Host starts chipping player attack up the lane |
| `HOST_BOSS_TRAVEL_MS` | `950` | Expected Host lane travel duration for boss attacks |
| `HOST_BOSS_HANDOFF_FALLBACK_MS` | `1750` | Safety timeout releasing Player boss attack if Host ack fails |
| `INTRO_FALLBACK_TIMEOUT_MS` | `28000` | Safety timeout starting countdown if Host never sends `TYPEBYTE_INTRO_COMPLETE` |

### UI Animation & Transition Knobs
| File | Constant | Default | Purpose |
| :--- | :--- | :---: | :--- |
| `games/typebyte/host/lobby.js` | `TYPEWRITER_CHAR_DELAY_MS` | `35` | Milliseconds per character for Mission Instructions typewriter |
| `games/typebyte/host/lobby.js` | `TYPEWRITER_LINE_PAUSE_MS` | `220` | Pause between instruction lines |
| `games/typebyte/host/lobby.js` | `TYPEWRITER_END_HOLD_MS` | `2500` | Reading hold after instructions finish *(bump `INTRO_FALLBACK_TIMEOUT_MS` if total intro exceeds `28s`)* |
| `apps/host/scripts/typebyte-lobby.js` | `TYPEBYTE_LOADING_MIN_DURATION_MS` | `2200` | Minimum TypeByte Host loading screen duration before mounting lobby/QR/audio |
| `apps/host/scripts/typebyte-lobby.js` | `BLACK_HOLD_MS` / `HOST_FADE_IN_MS` | `2000` / `1000` | Black curtain hold & Host Screen fade-in durations |
| `apps/host/scripts/typebyte-lobby.js` | `FINAL_IMPACT_BEAT_MS` / `GAME_OVER_IMPACT_FALLBACK_MS` | `450` / `4500` | Post-collision dramatic beat & fallback safety timeout |
| `apps/host/scripts/typebyte-lobby.js` | `HOST_LOBBY_MUSIC_VOLUME` / `HOST_BATTLE_MUSIC_VOLUME` / `HOST_RESULT_MUSIC_VOLUME` | `0.20` / `0.22` / `0.25` | Tuned Host background music volumes |
| `games/typebyte/host/host-screen.js` | `HOST_PLAYER_ATTACK_TRAVEL_MS` / `HOST_BOSS_ATTACK_TRAVEL_MS` | `900` / `950` | Diagonal SVG lane travel times on Host Screen |
| `games/typebyte/host/host-screen.js` | `BOSS_DAMAGED_FLASH_MS` | `320` | Duration of `-damaged.gif` flash on boss hit |
| `games/typebyte/player/player-screen.js` | `PLAYER_ATTACK_SPEED_PX_PER_SEC` / `BOSS_ATTACK_SPEED_PX_PER_SEC` | `445` / `155` | Character travel speed along phone circuit rails |

---

## 5. Architecture & WebSocket Protocol

### Directory Layout
```text
games/typebyte/
├── assets/          # Language SVGs, room-code-badge.svg, boss .gif/-bg.png, 10 .mp3 audio files
├── data/            # challenges.js (BOSS_CHALLENGES per boss/language/difficulty + CHALLENGES)
├── host/            # lobby.js/.css, host-screen.js/.css (Tailwind + Vite ESM)
├── player/          # waiting.js/.css, player-screen.js/.css + standalone test harnesses (plain ESM)
├── scripts/         # Node unit tests (test-*.js & test-audio.mjs)
├── server/          # CommonJS authoritative rules (constants, challenges, languages, lobby, boss,
│                    # player, input, timer, outcome, session, wsHandlers)
└── shared/          # Browser ESM helpers (languages.js, bosses.js, ascii-font.js, audio.js)
```

> **Module Boundary Rule:** Browser UI modules (`apps/host/`, `apps/player/`, `games/typebyte/host/`, `games/typebyte/player/`, `games/typebyte/shared/`) must **never** import CommonJS files from `games/typebyte/server/` — it breaks Vite ESM linking and browser ES modules. Keep shared UI metadata in `games/typebyte/shared/`.

### WebSocket Messages
| Direction | Message Type | Purpose |
| :--- | :--- | :--- |
| Player → Server | `SELECT_LANGUAGE` | Pick language in lobby (`python` / `javascript` / `java` / `cpp`) |
| Server → Player/Host | `LANGUAGE_SELECTED`, `PLAYER_LANGUAGE_UPDATED`, `TYPEBYTE_READY_STATUS` | Confirm selection & broadcast whether all players are ready |
| Host/Lobby Host → Server | `START_GAME` | Start TypeByte match (server validates all players picked a language) |
| Server → All | `GAME_STARTED` | Payload with `phase` (`"INTRO"` or `"COOLDOWN"`), `boss`, `players`, `challenge` (per player), `isReplay` |
| Host → Server | `TYPEBYTE_INTRO_COMPLETE` | Signals Host finished Starting animation + instructions + fade-in |
| Server → All | `TYPEBYTE_COOLDOWN_START`, `TYPEBYTE_COOLDOWN_TICK`, `TYPEBYTE_ROUND_START` | Synchronized 3-2-1 countdown & active round start |
| Server → All | `TYPEBYTE_TIMER_TICK` | Repeating boss turn countdown tick |
| Player → Server | `TYPEBYTE_SUBMIT_CODE` | Submit typed code + `challengeId` for 3-tier server evaluation |
| Server → Host/Player | `TYPEBYTE_PLAYER_ATTACK`, `TYPEBYTE_BOSS_ATTACK`, `TYPEBYTE_CHALLENGE_UPDATE` | Combat animations, HP updates, phase transitions, next prompt |
| Host → Server | `TYPEBYTE_BOSS_ATTACK_HANDOFF` | Ack when boss projectile hits player icon on Host to release phone attack |
| Player ↔ Server | `TYPEBYTE_REJOIN`, `TYPEBYTE_REJOIN_SUCCESS`, `TYPEBYTE_TURN_ACTIVATED`, `TYPEBYTE_PLAYER_JOINED`, `TYPEBYTE_PLAYER_DISCONNECTED`, `TYPEBYTE_PLAYER_REJOINED` | Mid-game joins, disconnect preservation & next-turn reactivation (finished-match joins return `JOIN_ERROR` `SESSION_FINISHED`) |
| Server → All | `TYPEBYTE_GAME_OVER` | Match `outcome` (`WIN`/`LOSS`) and ranked `results` |
| Host → Server | `TYPEBYTE_PLAY_AGAIN` | Prunes offline players, heals to 20 HP, rolls a new random boss, starts immediate cooldown |

---

## 6. Running Tests & Standalone Previews

- **Unit test suite (96 tests):**
  ```bash
  node --test games/typebyte/scripts
  ```
- **Host Vite dev server & production build:**
  ```bash
  npm run host:dev
  npm run host:build
  ```
- **Standalone UI test harnesses (no backend needed):**
  - Host Lobby (`Starting` sequence & `MAIN MENU` modal): `apps/host/typebyte-test.html`
  - Host Battle Screen (all 3 bosses, HP slider, lanes, Results): `apps/host/typebyte-host-test.html`
  - Player Waiting Screen: `games/typebyte/player/waiting-test.html`
  - Player Gameplay Screen: `games/typebyte/player/player-screen-test.html`

---

## 7. Suggested Future Additions (Post-v1.0 Roadmap)

High-impact improvements worth considering for future releases after **`v1.0.0`**:

### Gameplay & Mechanics
1. **Dodge Turn-End Boss Attack on Correct Submit (Optional Mode/Setting):** Right now active players still take reduced `"BOSS_STRIKE!"` damage when the turn timer hits `0`. Making players who landed at least one `MATCH` during the turn dodge the AoE (so only idle players get hit) can make long matches feel fairer and reward fast typists.
2. **Streak / Combo Multiplier & Critical Hits:** Track consecutive `MATCH` submissions per player (`3+` streak → `1.5×` score or `2` boss damage with a glowing `CRIT!` projectile on the Host lane).
3. **Boss-Specific Mechanics / Status Effects:** Give each boss a signature twist beyond challenge topics—for example, *Syntax Slime* occasionally coats a hint line briefly, *Bug Beast* sends faster counterattacks in Phase 4, or *Runtime Reaper* shortens the turn timer by 5s during Phase 4.
4. **Return to Lobby Button on Results:** Add a `LOBBY` option (in addition to `PLAY AGAIN` and `MAIN MENU`) so players can switch programming languages or let latecomers join between matches without recreating the room code.

### Host & Player UX
5. **Host Mute / Volume Controls:** Add a compact mute/volume toggle icon in the Host Lobby & Host Screen corner for quiet classroom testing or projector audio balancing.
6. **Skip Instructions Shortcut:** Allow the Desktop Host to press `Space` or click a subtle `Skip >>` button during the typewriter instructions when replaying with a group that already knows the rules.
7. **Per-Player HP Indicator on Host Screen:** Show a mini HP bar or heart/HP number under each player's icon on the Host Screen so everyone watching the big screen can cheer on low-HP teammates.
8. **Boss Defeat / Team Wipe Visual Polish:** Add a short boss dissolve/explosion animation on `WIN` and a screen-tint flash on `LOSS` during the impact beat before the Result overlay appears.

### Content & Engineering
9. **Multi-Line / Fill-in-the-Blank Prompts:** Build on the expanded challenge pools in `games/typebyte/data/challenges.js` with optional multi-line or "fix the bug" prompts for *Bug Beast*.
10. **Expanded Backend Integration Tests:** Build on the shared WebSocket tests in `server/networking/websocket.test.js` with a dedicated full-match TypeByte integration test covering `INTRO` → `COOLDOWN` → `PLAYING` → `REJOIN` → `GAME_OVER` → `PLAY_AGAIN`.
