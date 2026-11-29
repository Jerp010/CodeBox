# Shared lobby integration handoff

November 29, 2026. Local branch: `integrate/altc4-lobby`.

Baseline: local `ALTC4-jeff` and `altc4-ui` both point to `fe5ad5c`. Fetched `origin/dev` is `fc7b155` (PR #18 merged). The integration merges those tips without moving the original local branches or pushing. The pre-existing untracked `docs/altc4/assets/` directory is preserved.

## Current behavior

Dev owns the shared menu, room code/admission, lobby layout and browser join form. `server/rooms/altc4Adapter.js` admits those same sockets and shared room identity into the existing Alt+C4 registry/dispatcher. There is one player-facing code and one engine round, with no second join or lobby launcher. CodeBlock and TypeByte retain their shared paths.

The desktop Host configures the round; the adapter maps minutes to seconds and panels to panelCount. Apply stays in the lobby. The server assigns complementary roles, both players Ready independently, and only the desktop Host can start. Existing role-specific round screens, checker, private verdicts, timer, hearts and Results are reused. Host return resets Ready in the same shared room/code. Standalone join/leave controls cannot bypass shared room lifecycle. Alt+C4 source/catalog files are excluded from the shared static-file route.

Active-round resume reuses engine credentials and the same round. Replacement sockets update the shared Host/Player controllers. Lobby departure publishes immediately; retired engine seats/rooms are removed from shared admission. Explicit desktop session termination cleans up an active session without changing individual player departure rules.

## Run locally

- `npm run altc4:server:start` builds the engine/player and starts the shared server on port 3000 with `--local`, which skips dev's tunnel startup.
- `npm run host:dev` opens the real shared CodeBox menu.
- `npm run altc4:shared:qa` runs the focused browser check against built Host/Player artifacts; port 3000 must be free.

Keep the root workspace lockfile; the obsolete nested Host lockfile is removed. Dependency records were refreshed without install scripts or a native build.

## Verification

- `npm run altc4:build`: frontend/server typechecks, server compile and Host/Player builds passed.
- 31 targeted network/round/lobby tests passed, including the shared Java round, authorization, private projections/verdicts, minute conversion, alternate Start/leave rejection, resume, departure, active session termination and Host socket reuse.
- Existing engine lifecycle checks passed. Existing Host/UI tests: 4 passed.
- `node scripts/altc4-shared-lobby-qa.cjs`: passed with one Host and two isolated browser contexts. Real menu -> join by code -> Java / 3 panels / five minutes -> server config 300 seconds -> one Ready keeps Start disabled -> both Ready -> desktop Start -> three successful real puzzle checks -> Results on all screens -> same lobby/code with Ready reset. Also checked Host reconnect during that round, subsequent session termination, and shared Host/Player entries for CodeBlock and TypeByte (including the recovered Host connection).
- Browser run: zero page errors. Screenshots and run result are under ignored `artifacts/altc4/shared-lobby/`.
- Integration edits passed `git diff --check` before staging. Whole-merge whitespace checks also report inherited whitespace in dev files and an existing Alt+C4 catalog type file; those unrelated lines were preserved.

## Limits and next action

Review the local merge and adapter. No push or deployment was performed. Native packaging, physical devices, public HTTPS/WSS, browser reload recovery, and the nine-configuration browser matrix were not validated. The dependency inventory still reports the pre-existing installed native toolchain mismatch: missing `@tauri-apps/api` and installed CLI 2.12.5 versus dev's `^2.12.6` requirement; native packages were not installed because packaging is outside this task. Web builds and the focused browser run passed with the existing web dependencies.
