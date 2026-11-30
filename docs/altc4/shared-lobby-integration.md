# Alt+C4 shared lobby integration handoff

Reviewed November 30, 2026 on `ALTC4-jeff` for a PR into `dev`.

## Integrated state

The branch includes the gameplay UI/recovery commit `b6b034f` and audio commit
`679f3db`. Merge `8e93bb8` integrates `origin/dev` at
`9c9871d34b59147fa49e579a8a67904a39482401`.

The only merge conflict was in `server/networking/websocket.js`. Keep dev's
TypeByte WebSocket handlers and match lifecycle, CodeBlock handlers, and shared
room behavior. Alt+C4 uses `altc4Adapter` for server-authoritative settings and
round traffic; the superseded browser-host settings relay is removed.
CodeBlock and TypeByte game directories and the shared room manager match dev.

The PR contains the full Alt+C4 implementation accumulated on this branch,
including puzzle catalogs, server engine, UI, recovery, tests and audio. The
host lockfile deletion belongs to the root npm workspace/lockfile migration.
The audio additions are five WAV effects and `sneak-and-seek-monster.mp3` under
`games/altc4/ui/assets/audio/`; other modes' audio comes from dev.

## Verification

Passed locally with Node.js 24.19.0:

- `npm run altc4:build` (both typechecks, server compilation, host/player builds).
- Four explicit Vitest files: host entry, UI components, lobby refresh and
  round audio: 14 tests passed.
- `npm run altc4:server:test`: 96 tests passed.
- `node --test server/networking/websocket.test.js`: one test passed.
- `node --test games/typebyte/scripts/test-*.js`: all 10 script suites passed.
- CSS build smoke and CommonJS server-module smoke.
- `npm run altc4:shared:qa`, including separate audio-enabled win and loss runs.
  Real browser clients joined through the shared menu, configured the round,
  readied, started, submitted checks, reached results and returned to the same
  lobby code. Reconnect, readiness reset and CodeBlock/TypeByte lobby joins
  passed. Music was silent in the lobby, played only on the host during the
  round, and stopped at results. Private verdict effects and mute checks passed.

The bare `npx vitest run` command also picks up Node test-runner files and
reports "No test suite found" for those files. Run the Node and Vitest suites
with their respective runners as listed above.

The legacy `altc4:browser:qa` mockup script fails waiting for a `select` control
on the player entry page. That entry now mounts the shared lobby, not the old
mockup shell. This does not pass and is not covered by the live-round result.
The legacy `altc4:lobby:qa` script also fails waiting for the removed
"Open Alt+C4 host lobby" button. The shared menu path is exercised by
`altc4:shared:qa`. Both legacy browser scripts still need migration.

Native Tauri, separate physical devices and public tunnel playback were not
verified. Headless Chromium media playback was observed; physical audio output
was not assessed.

## PR and review status

[PR #22](https://github.com/Jerp010/CodeBox/pull/22) targets `dev`. The branch
was pushed at `4ba41ad`, and GitHub reported it mergeable. The PR remains open
and unmerged.

CodeRabbit CLI completed a review of that head against base
`9c9871d34b59147fa49e579a8a67904a39482401` and raised two major test-reliability
issues:

- `tests/altc4/backend.limits.test.cjs:84`: register a bounded WebSocket close
  wait before sending the oversized frame. Assert the error reply separately.
- `tests/altc4/lifecycle.network.test.cjs:484,533,572,699`: bound checker-admission
  waits and fail if the submission settles before the checker is entered.

Both issues were checked against the source and reported before edits.
GitHub has not posted a CodeRabbit review;
the results above came from the signed-in CLI. CodeRabbit reports that this
repository is not connected to an accessible CodeRabbit organization.

The subsequent documentation-only cleanup replaces the historical phase guide
with a current Alt+C4 README and removes the planning and draft documents.
After user authorization, both test issues were fixed:

- The oversized-frame test registers an abortable 1.5-second close wait before
  sending and separately asserts the error reply and close code 1009.
- All four lifecycle waits use a shared admission guard that rejects early
  request settlement or rejection and times out after four seconds.

Validation: server compilation passed; all 97 Alt+C4 server and shared
WebSocket tests passed. In-memory fault injection reproduced both original
hangs, then confirmed bounded failure with the fixes. Separate guard checks
covered successful admission, early resolution, rejection, and no admission.
Runtime code is unchanged. Next: review the pushed fixes; do not merge the PR.
