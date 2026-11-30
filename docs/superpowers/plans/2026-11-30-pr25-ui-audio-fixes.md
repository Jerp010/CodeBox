# PR #25 UI and audio fixes implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Remove PR #25's loading traps and exit/audio lifecycle defects while preserving all three game flows and room QR codes.

**Architecture:** Extend existing menu and mode controllers, using their shared WebSocket and current exit modal. Keep loading cancellation separate from ending an active room. Carry QR mounting and cleanup through the deferred TypeByte mount.

**Tech Stack:** Node 24, JavaScript/TypeScript, React, Vite, Vitest/jsdom, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-30-pr25-ui-audio-fixes.md`.

## Global constraints

- Implementation authorized; local commits allowed. Push is on hold at the user’s request.
- Preserve QR mounting, room-specific join URLs, and cleanup from PR #26.
- Preserve TypeByte, CodeBlock, and Alt+C4 controllers, gameplay transitions, and reconnect behavior.
- Successful loading remains visible for at least 2,200 ms.
- Proposed failure timeout: 10,000 ms; immediate recovery for a socket already closed.
- No new dependencies or backend protocol changes.
- Commit focused changes on an isolated branch based on the latest UI-Fixes; push to UI-Fixes only when authorized. Never merge into dev as part of this plan.

## Review focus

- Cancel before socket open must never send CREATE_ROOM later.
- Cancel after send must consume and close a late-created room without reopening its lobby.
- Player updates during deferred mounting must appear when TypeByte becomes visible.
- Escape during loading must cancel; Escape during active gameplay must open/close one modal without ending the room.
- Audio must not restart after terminal exit or multiply after remounting.

## Task 1: Recover and cancel room creation

**Files:** modify `apps/host/scripts/main-menu.js`, `apps/host/scripts/altc4-lobby.js`, `apps/host/scripts/typebyte-lobby.js`; minimally modify each mode's loading stylesheet. Create `apps/host/scripts/loading-recovery.test.js`.

**Interfaces:** menu owns the one pending creation attempt. Add `codebox:loading-cancel-request` with `{ gameMode }` from loading buttons/Escape; menu emits `codebox:loading-cancelled` with `{ gameMode, reason }` for mode cleanup. Existing room-created/end-room events keep their meaning. Use named queued socket handlers that can be detached.

- [x] Write failing fake-socket/fake-timer tests for CLOSED, CONNECTING -> error/close, CREATE_ROOM_ERROR, the 10,000 ms deadline, cancel before open, cancel after send, late ROOM_CREATED, and rapid repeated activation. Assert no hidden-menu trap, duplicate request, wrong-mode request, or late lobby reopening.
- [x] Run the new tests and confirm the expected failures.
- [x] Capture `const mode` inside each click handler. Guard against concurrent creation. Add visible Back to menu controls and failure status, with immediate menu recovery for an unavailable connection.
- [x] Implement cancellation and late-response handling per the design. Clear timers/listeners on every settle/cancel/close path. End late-created rooms through the existing socket; do not broadcast them to lobby consumers. Consume cancellation cleanup acknowledgements without disturbing an active later room.
- [x] Make Escape during either loading overlay use the same cancellation path, without opening the exit modal.
- [x] Run the tests, then make a focused commit.

## Task 2: Defer TypeByte lobby mounting

**Files:** modify `apps/host/scripts/typebyte-lobby.js`; create `apps/host/scripts/typebyte-loading.test.js`.

**Interfaces:** retain ROOM_CREATED's roomCode, maxPlayers, and playerUrl. Keep pending room/player snapshots private to the bridge; retain the existing mountLobby/renderPlayers/mountPlayerQr APIs.

- [x] Write failing tests showing no mountLobby/root-rem activation, QR mount, or lobby audio before 2,200 ms; one mount after both the timer and ROOM_CREATED; current player/language data after buffered updates; and no mount after cancellation or room end.
- [x] Confirm failures, then move the actual lobby/QR/audio work into the guarded loading completion path. Preserve the immediate path when no loading sequence exists.
- [x] Check existing QR cleanup before remount and room end. Clear the delayed callback on all exit paths.
- [x] Run the tests and commit.

## Task 3: Unify Alt+C4 host exit behavior

**Files:** modify `apps/host/scripts/altc4-lobby.js` and `games/altc4/ui/SharedRound.tsx`; create `apps/host/scripts/altc4-exit-modal.test.tsx`.

**Interfaces:** add `codebox:altc4-exit-modal-request` with `{ roomCode }` from React to the existing host lobby/modal owner. The owner handles host-only Escape for lobby, inRound, and results, and sends existing codebox:end-room-request only after confirmation. No second modal/controller.

- [x] Write failing tests for the in-round/results button, Escape, repeated activation, Resume, confirm, end-room error, loading cancellation, and an open settings dialog. Assert no window.confirm call and one end-room request per confirmed exit.
- [x] Confirm failures, then route button and Escape through the shared modal. Preserve focus and the existing audio suspend/resume events. Do not add game pause/resume semantics.
- [x] Run tests and commit.

## Task 4: Repair audio teardown and lobby restoration

**Files:** modify `games/altc4/ui/SharedRound.tsx`, `games/altc4/ui/roundAudio.ts`, and `games/altc4/ui/roundAudio.test.ts`; create `games/altc4/ui/SharedRound-audio.test.tsx`.

**Interfaces:** keep RoundAudio's existing methods and the actual audio-suspend/room-ended event names. Do not invent an audio-resume listener that is absent from the current code.

- [x] Write failing tests for results -> host lobby music restoration, muted restoration, suspend/unlock, terminal exit followed by a late state update, and teardown/remount without duplicate callbacks.
- [x] Confirm failures, then use named listener references and a matching teardown path. Derive lobby playback from current state and preserve the terminal-exit guard.
- [x] Run tests and commit.

## Task 5: Handle expected folder sound interruption

**Files:** modify `apps/host/scripts/main-menu.js`; extend `apps/host/scripts/folderSoundGate.test.js` and the menu/audio harness from Task 1.

- [x] Add failing tests that AbortError neither logs an error nor schedules a retry; NotAllowedError still retries on the same folder; and a gesture on a folder child resolves to its parent button.
- [x] Ignore only the expected AbortError in playFolderSound. Keep other unexpected errors visible and retain the existing closest() matching and deduplication behavior.
- [x] Run tests and commit.

## Task 6: Integrated verification and handback

**Files:** create `scripts/pr25-ui-audio-qa.cjs` only if a saved browser regression is useful; otherwise run the same scenarios in the existing browser harness without adding another script.

- [x] Run Vitest with jsdom for the new tests plus `shared/player-qr.test.js`, `apps/host/scripts/folderSoundGate.test.js`, `apps/host/scripts/altc4-lobby-refresh.test.ts`, and `games/altc4/ui/roundAudio.test.ts`.
- [x] Run `npm run host:build`, `npm run player:build`, `npm run altc4:typecheck`, `npm run altc4:server:build`, and `node --test server/networking/websocket.test.js`.
- [x] Run the existing TypeByte suites with Node's test runner; use Vitest for tests that import Vitest APIs. Run `npm run altc4:test` and `npm run altc4:server:test`.
- [x] Browser-test unavailable server, deliberately delayed connection/room response, cancel/retry, late room creation, and successful loading. Verify TypeByte dimensions remain stable at two viewport sizes.
- [x] Verify Alt+C4 button/Escape exit from lobby, live round, and results; cancellation keeps the room alive; confirmation closes it once. Check QR rendering/joining in all three modes.
- [x] Exercise actual music in a visible browser: loading -> lobby -> round -> results -> lobby, muted/unmuted, cancel/resume, rapid folder gestures, and final exit. Note any platform/autoplay limits.
- [x] Confirm no conflict markers, run `git diff --check`, review the focused diff, and report passed/failed/unverified checks. Leave dev unchanged.

## Combined upstream work

Merged UI-Fixes commit e42b0bb579a6829ff6c183534bca3746f195691b. Retained its standalone exit modal, lowercase audio asset, CodeBlock loading guard, and audio enable flag. Kept one menu-owned creation lifecycle. Review follow-up clears cancelled Alt+C4 identity without closing the shared transport and buffers TypeByte starts during loading.

## Verification

Passed: 58 focused Vitest tests; 94 TypeByte tests; 96 Alt+C4 server tests; six shared WebSocket tests; host-entry test; host/player builds; frontend/server typechecks and server build. Final browser run passed offline/connecting/cancel/late-response/timeout recovery, two TypeByte loading viewport sizes, QR content and joining in all three modes, real Alt+C4 defuse, modal behavior through lobby/round/results, mute/unmute, Results silence, lobby music restoration, and exit cleanup. No browser page errors. Audio checks observed actual media playback state; subjective sound quality was not assessed.

Browser evidence: artifacts/pr25-ui-audio/result.json and screenshots (kept local). Execution logs: /tmp/pr25-execution/. No push or dev merge performed.
