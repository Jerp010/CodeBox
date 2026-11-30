# Alt+C4 project guide and Phase 3 specification

Last reviewed: November 19, 2026. Branch: `ALTC4-jeff`.
This is the main technical ALTC4 document. It consolidates the former brief,
stack audit, contracts, phase plan, integration notes, reports and learning guide.
Earlier versions remain in Git history. Update this file as the project advances.

Latest local integration (November 29, 2026): [shared lobby integration handoff](shared-lobby-integration.md).
The phase-status table below is historical; the handoff records the current integrated engine/UI and verified shared entry path.

For an introduction with a worked template example, read
[Phase 3 in plain English](phase3-plain-english.md). That learning companion
explains this specification; keep detailed contracts and task status here.

- [Current status and task map](#current-status-and-task-map)
- [Phase 3 specification](#phase-3-specification)
- [Your first implementation exercise](#your-first-implementation-exercise)
- [Existing code and data flow](#existing-code-and-data-flow)
- [Current lobby and protocol contract](#current-lobby-and-protocol-contract)
- [Later phases and round contract](#later-phases-and-round-contract)
- [Run and verify](#run-and-verify)
- [Known limitations and evidence](#known-limitations-and-evidence)

## Current status and task map

Alt+C4 (Boom Banana) is a cooperative code-puzzle game for one Tauri desktop host
and two browser players: Spec Holder and Programmer. JEFF MARQUEZ owns T1–T8.
The target is December 1, 2026; November 29–30 is a proposed rehearsal buffer,
not a delivery guarantee. Available development hours have not been established.

| Task | Current state | Intended completion |
| --- | --- | --- |
| T1 Role Assignment | Implemented with automated room/role tests; native/physical sign-off open | Phase 2 implementation |
| T2 Bomb Timer & Lives | Not started | Phase 4 |
| T3 Spec Holder UI | Live role shell and static mockup; gameplay unfinished | Phase 5 |
| T4 Programmer UI | Live role shell and static mockup; editor/gameplay unfinished | Phase 5 |
| T5 In-Game Text Chat | Not implemented; optional pending a scope decision | Phase 8, if chosen |
| T6 Server-Side Checking | Implemented and verified: 20 concepts × A/B in Java, C++, Python; catalog validation, role projections, bounded checker and socket integration; on-screen gameplay remains Phase 5 | Phase 3 server component, integrated in Phase 4 |
| T7 Defuse & Detonate | Not started | Phase 4 |
| T8 Results & Replay | Not started; manual lobby reconfiguration supersedes automatic role swapping | Phase 6 |

Phase 1 (`7b298cf`) supplied contracts, static interface studies and build
integration. Phase 2 (`9f611dc`) supplied real rooms, settings, readiness, random
complementary roles and token-based identity resume. Cleanup (`c85358c`) simplified
lobby code, added comments and corrected the handoff. Phase 3 now supplies the
complete trilingual catalog, catalog validation, stable panel selection, private
role projections, the bounded checker and the `submit_check` socket action. It still
does not supply time, chances, panel progress, outcomes or gameplay screens.
Native Tauri, the physical three-device exit check, teammate lobby adoption and
approval of provisional artwork/defaults remain open. Automated checks do not
establish those external approvals or hardware checks.

Confirmed product requirements: Java/C++/Python puzzles, several panels per bomb,
locked surrounding code with constrained edits, host-configured duration, three
chances, time continuing during checking, all-panel success before expiry,
disconnect pause and progress restoration, original-bug explanations, and manual
return to the lobby for another round. Another programmer owns the finished lobby.
Keep the functional placeholder replaceable through plain state/actions.

## Phase 3 specification

### Purpose and task accomplished

Phase 3 accomplishes **T6: Server-Side Checking** as an independently verified
server component. A Programmer submits permitted edits for an assigned puzzle;
the server checks the edit grammar and authored behavior and returns a real result.
The Spec Holder receives the corresponding private instructions. The server keeps
answers, reference edits and test fixtures private.

Completing this phase does not complete a playable bomb round. Phase 4 connects
these results to time, chances, progress and outcomes; Phase 5 finishes T3/T4.
This specification is a guide for the user to implement manually. It contains no
checker implementation and does not authorize an agent to implement later phases.

### Scope and decisions

The original Phase 3 minimum was five distinct panels per language. The current
content goal is 20 concepts per language, each with two prewritten variants:
Python content is drafted, while Java and C++ remain for Jeff to write. Phase 3
also needs stable per-round selection, explicit role projections, bounded slot
checking, a real `submit_check` action, and meaningful automated checks.

Keep the adopted authored-puzzle approach: parse edits as data and evaluate a small,
trusted behavior model using private fixtures. Do not compile arbitrary player
programs, use `eval`/`Function`, or build a general Java/C++/Python interpreter.
CodeMirror, finished artwork, chat, countdown, chance consumption, solved-panel
progress, outcomes, replay and complete reconnection recovery are outside Phase 3.
A socket test client is sufficient to demonstrate the checking action.

Existing configuration defaults are 300 seconds (120–900 in 30-second steps),
three panels (2–5), and one host-chosen language per round. They are implemented
development defaults and remain changeable. The bounded grammar, starter quantity,
one check in flight per room, and 2-second soft/5-second hard check budgets were
provisional development rulings, not recorded user approvals. Review their fit
before implementing them. Grammar extensions must be explicit and tested.

The payload names and function boundaries below make the next implementation
concrete; they are **proposed Phase 3 interfaces**, not existing APIs. Additional
parser limits below are recommendations. No dependencies need to be added to
start the catalog, projections or Node rule tests.

### Phase 3 implementation status (November 19, 2026)

Implemented on `altc4-server-side-checking`; see the evidence section below for
commands and results.

- **Content.** `java-catalog.ts` and `cpp-catalog.ts` now contain the same 20 concepts as the
  Python catalog, each with A/B variants (15 easy, five moderate). Java templates
  are complete methods with Java declarations and `&&`; C++ templates use
  `std::vector<int>`, `bool`, and one explicit `size_t`→`int` conversion. Every
  variant has a stable panel ID, manual brief/examples, editable slot, starting
  edit, private reference edit, private fixtures and a bug explanation. The
  approved draft supplied the shared concept list and rules; the actual Java/C++
  code and fixtures were adapted and then executed through the checker tests.
- **Selection and projections.** `server/puzzles.ts` validates a language catalog,
  selects distinct concepts with at most one variant each, and returns explicit
  public/Spec-Holder/Programmer views. The room stores the selected private panel
  objects when a round starts; snapshots, broadcasts and resume reuse that stored
  selection. Selection is prepared before `startRound` mutates the room, so a
  broken catalog returns `not_joinable/catalog_unavailable` and leaves the lobby
  unstarted. Hosts receive public metadata only.
- **Checker.** `server/checker.ts` is a pure `checkPanel(panel, edits)` boundary.
  It validates the exact slot set, parses one slot grammar, and evaluates a trusted
  authored model against every private fixture. Verdict categories are `correct`,
  `incorrect`, `unsupported_edit` and `checker_failure`; an out-of-range indexed
  candidate is `incorrect`, a malformed fixture or unknown model is a failure.
  Nothing compiles or interprets the template, and no `eval`/`Function`/`vm` is used.
- **Grammar actually enabled.** Operator slots accept exactly one listed
  comparison (`== != < <= > >=`) or arithmetic (`+ - *`) token, ignoring
  surrounding spaces. Expression slots accept non-negative decimal integers,
  the atoms the slot lists (`n` or `i`), `+`, `-`, parentheses and whitespace.
  No multiplication, indexing, member access, call, sign, suffix, hex, newline or
  boolean spelling is enabled. **This is narrower than the illustrative grammar
  in the specification:** the `values[0|1]` index production and `a.length` atom
  are not needed by any authored panel, so they are not enabled and are tested as
  unsupported. Bounds: 1 KiB slot text at the transport, 1,024 characters in the
  pure checker, 128 tokens, 16 nested parentheses, literals and intermediate
  expression values within −10,000…10,000. This is a documented, tested extension
  decision rather than a second grammar.
- **Submission.** `submit_check {panelId, checkId, edits}` is routed through the
  existing bound envelope. It requires the authenticated Programmer, `inRound`, a
  panel from this room's selection and exact slot IDs with string edits. Rejections
  use `wrong_role`, `stale_round`, `bad_request`, `payload_too_large` or
  `check_busy`. One check per room is in flight; the guard is released in a
  `finally` block. An identical same-socket retry while pending is ignored until
  the original completes; changed content under a pending ID is rejected. Reply:
  `check_result {panelId, checkId, requestId, category, normalizedMessage,
  chanceConsumed:false}`. The identical-response cache still covers completed
  retries. There is no timer, chance or progress effect in Phase 3.
- **Delivery.** Each recipient's `roleView` carries its own `panels` projection on
  handshake, resume, start and room broadcast. The Spec Holder receives brief and
  checklist; the Programmer receives template and slots; the host receives public
  metadata. `lobbyClient.ts` retains the latest `check_result` and sends
  `submit_check` over the existing socket.

### Files and responsibilities

All paths here are relative to the repository root. Create files only as their
exercise begins; do not scaffold a second room system or a generic plugin framework.

| File | Work in Phase 3 | Why it belongs here |
| --- | --- | --- |
| `games/altc4/data/types.ts` — exists | Shared puzzle, slot and fixture interfaces | Describes the catalog data without mixing in puzzle content |
| `games/altc4/data/python-catalog.ts` — exists | Python concepts and the `pythonPuzzles` array | Keeps Python templates, briefs, reference edits and fixtures together |
| `games/altc4/data/puzzles.ts` — exists | Combines the language arrays into one private catalog | Gives the server one collection to select from; add Java/C++ arrays when authored |
| `games/altc4/server/puzzles.ts` — new | Catalog validation, selection and role projections | Gives each room stable panels and each viewer an explicit allowed payload |
| `games/altc4/server/checker.ts` — new | Slot grammar parser and bounded authored evaluation | Separates answer checking from sockets and React |
| `games/altc4/server/lobby.ts` — existing | Associate selected panels with a started room/round; expose permission-checked access | Reuses current identity, configuration and start rules |
| `server/index.js` — existing | Route `submit_check`, return private results/content, preserve validation and limits | Retains one authoritative connection boundary |
| `games/altc4/ui/lobbyProtocol.ts` — existing | Public Phase 3 message/view types only | Keeps answer definitions out of frontend imports |
| `games/altc4/ui/lobbyClient.ts` — existing | Submission action and reception/storage of private panel views | Extends the current client instead of adding another socket |
| `tests/altc4/puzzles.test.cjs` — new | Catalog, selection and projection checks | Proves content coverage and privacy |
| `tests/altc4/checker.test.cjs` — new | Supported, incorrect, equivalent, unsupported and internal-failure cases | Proves checking independently of the UI |
| `tests/altc4/checking.network.test.cjs` — new | Real socket authorization, private delivery and correlation checks | Proves the component is reachable through the existing backend |

The server TypeScript configuration currently includes `games/altc4/server/**/*.ts`.
Imported `data/puzzles.ts` will be compiled transitively under `dist-server`.
A standalone catalog with no server importer is not covered yet: check that first
exercise directly as described below. Node tests import emitted server modules
from `dist-server/games/altc4/server/`; build before running them.

### Puzzle data and ownership

Each `PuzzleDefinition` needs the following information. Choose clear TypeScript
types; begin with the first puzzle's actual needs and expand for the other models.

| Field | Requirement |
| --- | --- |
| `panelId`, `language`, `title` | Stable unique ID, `java`/`cpp`/`python`, readable title |
| `brief`, `checklist` | Instructions for the Spec Holder; do not include the answer |
| `template` | Trusted locked code with explicit `[[slotId]]` markers |
| `slots` | Unique IDs, grammar descriptions, allowed atoms and initial broken edits |
| `referenceEdits` | Known valid slot values; server-only |
| `fixtures` | Private inputs and expected behavior, including cases that expose the original bug |
| `validationKind` | Identifies a small trusted authored behavior model, never executable client input |
| `originalBugExplanation` | Explanation for later results; not an answer-key payload during play |

Validate the catalog before exposing a round: IDs are unique; template markers
and slots match; the broken edit exhibits the intended bug; references pass;
documented equivalents pass; each language has enough distinct content. Private
fixture sets define the supported authored behavior, not general language correctness.
If a constant such as Java `4` is only equivalent for fixed-size inputs, state that
restriction in the puzzle and do not claim it works for arbitrary array lengths.

Projections must select fields explicitly, not spread a private definition and
then delete a few secrets. Public state may contain panel ID/title/language;
the Spec Holder receives only its brief/checklist; the Programmer receives locked
context, slot IDs, grammar summaries and its initial edits. Neither player receives
references, accepted-answer sets or private fixtures. The host receives aggregate
metadata, not either private role's content. Keep bug explanations for results in
Phase 6. Never include tokens in any public or role-content broadcast.

Suggested small boundaries: `selectPanels(language, panelCount)` returns distinct
definitions; separate projection functions return the permitted fields for each
role. Keep the private selection in the owning room, keyed by its `roundNo`, and
reuse it on resume. A snapshot or heartbeat must not reroll panels. Prepare and
validate selection before committing `startRound` to `inRound`; a catalog failure
must leave the lobby unstarted. Do not add private definitions to public `getState`.

### Slot grammar and checker behavior

Use the existing bounded grammar as the starting contract. Individual puzzles
enable only the productions they need; showing a language name does not enable
its complete syntax.

```text
operator  := "==" | "!=" | "<" | "<=" | ">" | ">="
integer   := "0" | [1-9][0-9]*
boolean   := "true" | "false"
expr      := term (("+" | "-") term)*
term      := integer | atom | "(" expr ")" | index
index     := "values" "[" ("0" | "1") "]"   (Python example only)
atom      := an exact identifier explicitly allowed by this puzzle
bare-expr := an allowed atom; optional surrounding parentheses only if documented
```

Integer literals have no signs, leading zeros, decimal points, suffixes or hex.
Negative fixture input values are separate from editable literal syntax. Ignore
whitespace between tokens; reject newlines/indentation edits. `a.length` can be
one explicitly allowed Java atom; that does not permit arbitrary member access.
Python's example permits `values` only as the base of its index terms, not a bare
list expression. Boolean spelling is language-specific if a puzzle enables it
(Python uses `True`/`False`); the expression examples below do not require booleans.

| Language/example | Correct and equivalent | Supported but incorrect | Unsupported |
| --- | --- | --- | --- |
| Java: `i <= [[bound]]`, with comparison slot `[[cmp]]`; allow `a.length` | `bound=a.length - 1`, comparison `!=`; spacing variants. `bound=4` only for an explicitly fixed-size-5 panel | `bound=a.length`, `a.length + 0`, or comparison `==` | `a.size()`, `equals`, unlisted `arr.length` |
| C++: `i < [[limit]]`, comparison with `[[target]]`; each slot allows `integer` or one parenthesized integer | `limit=5`, `target=42`; `(5)`, `(42)`, surrounding spaces | `limit=6`, `target=43` | `0x2A`, `42u`, `42L`, `0b101010` |
| Python: `total = [[expr]]` | `values[0] + values[1]`, reversed addition, `(values[0]) + values[1]` | `values[0] - values[1]` | `sum(values)`, methods, f-strings, conditionals, newlines |

C++ fixtures use signed arithmetic; unsigned
comparisons and overflow behavior are outside these starter examples. Declare a
numeric domain per behavior model so JavaScript number behavior cannot silently
stand in for different Java/C++ semantics.

Recommended parser bounds for review: at most 128 tokens and 16 nested parentheses
per slot, in addition to the existing 1 KiB slot-text contract. Exceeding an edit
bound returns `unsupported_edit`. Bound trusted fixture loops as well; do not use
a submitted loop limit to run unchecked iterations. A timer or `Promise.race`
cannot interrupt a synchronous infinite loop, so elapsed-time checks alone are
insufficient. The 2-second soft threshold is feedback, not a wrong answer; crossing
the 5-second hard budget is `checker_failure`. A genuinely preemptive runner would
be a separate design change, not an implicit promise of this bounded model.

Suggested pure boundary: `checkPanel(panel, edits)` returns a `CheckerVerdict` with
`category` and a safe `normalizedMessage`. Its Phase 3 categories are `correct`,
`incorrect`, `unsupported_edit`, or `checker_failure`. Validate the complete slot
set, parse supported syntax, and evaluate trusted behavior against private fixtures.
Never decide correctness by comparison with just one reference string. An authored
candidate running outside the modeled array range is incorrect; a broken fixture
or unexpected internal exception is a checker failure. Do not expose stack traces,
references or private expected values in the player message.

### Submission and delivery contract

Retain the current version-1 envelope. Proposed client action:

```text
type: submit_check
roomId / roundNo: current bound room and round from the envelope
payload: { panelId: string, checkId: string, edits: Record<slotId, string> }
```

The envelope's `id` correlates this transport request; `checkId` identifies the
logical submission for later round deduplication. Recommend the same bounded ID
syntax as request IDs: 1–128 letters, digits, underscores, periods or hyphens.
Clients send neither participant IDs nor roles, full replacement source, reference
solutions or fixture data. Language comes from the selected server panel. Require
exact slot IDs and string edits, each at most 1 KiB in UTF-8; keep the existing
32 KiB frame limit and rate checks. Oversized text is `payload_too_large`.
Reject unexpected top-level payload fields.

Route through `boundState` first. Require the authenticated Programmer, phase
`inRound`, a panel selected for this room/round, and a well-shaped payload. Return
`wrong_role` for host/Spec Holder submissions, `stale_round` for old rounds, and
`bad_request` for invalid panel/slot identities or malformed payloads. Unsupported
syntax within a structurally valid edit produces an `unsupported_edit` check result.
No rejected request may alter another room or reveal whether its private panel exists.

Allow one check in flight per room; a different overlapping submission receives
`check_busy` and no chance cost. Release this guard after success, rejection,
timeout or internal failure. A same-socket identical retry within the existing
cache window receives its cached reply. Phase 3 has no chance/progress side effects;
round-wide deduplication must be added before Phase 4 introduces those effects.
If the identical same-socket request is repeated while still pending, let it use
the original completion; do not cache a `check_busy` error over that original
request ID. Changed content under a pending ID must be rejected without replacing
the original reply. Cover these pending-request cases in the socket tests.

Return a correlated private `check_result` to the Programmer:

```text
{ panelId, checkId, requestId, category, normalizedMessage, chanceConsumed: false }
```

`timeout_rejected` remains reserved for Phase 4's round deadline; do not invent a
countdown in Phase 3. All Phase 3 check results set `chanceConsumed: false`, including
incorrect answers. A checker failure must be visibly distinguishable from an
incorrect answer. Infrastructure failure never becomes a lost chance later.

Extend each recipient's existing `roleView` with its explicit panel projection on
start, in-round resume and relevant room snapshots. Preserve existing role/title/
instructions fields while the shells still use them. Do not broadcast the same
private content to everyone or put it in a general public lobby snapshot. Extend
`lobbyClient.ts` to retain that projection and send submissions using its current
connection. Existing lobby payloads and lifecycle checks must continue to work.

### Manual implementation order and completion checks

1. **Model one puzzle.** Start with the Python exercise below. No socket changes.
   Check its type, fixture expectations and intended field visibility before moving on.
2. **Project private data.** Write a failing test that proves the public/host view
   contains no secrets, Spec Holder sees only its instructions, and Programmer sees
   its code/slots. Implement the smallest explicit projections that pass it.
3. **Check one grammar/model.** Write correct, equivalent, incorrect and unsupported
   tests first. Implement the bounded parser and trusted fixture model. Include
   malformed values, unknown atoms, token/depth limits and internal model failure.
4. **Cover all content.** Expand to Java and C++ and at least five distinct panels
   each. Test every panel's broken edit, reference and documented equivalents.
   Verify selection for every count 2–5 in each language, with no duplicates.
5. **Bind real room content.** Add stable selection to the existing start boundary
   and deliver private projections. Test failed preparation leaves the lobby intact,
   repeated snapshots/resume preserve selection, and rooms remain isolated.
6. **Expose real submissions.** Add the action/client types and socket tests. Prove
   wrong-role, wrong-room, stale-round, malformed/oversized, concurrent and internal-
   failure paths, including busy-guard cleanup. No timer or chance logic yet.
7. **Verify and record.** Run the commands below, review the diff, update the status
   and evidence in this file, and make the phase commit only after its checks pass.
   Suggested subject: `feat(altc4): add multilingual puzzles and server checking`.

Before claiming Phase 3 complete, all catalog/projection/checker tests must pass;
real socket submissions must exercise all three languages; private sentinels in
fixtures/references must be absent from other-role messages and frontend bundles;
both Vite servers must deny the private data path; existing lobby/browser behavior
must still pass. Inspect both private message contents and public broadcasts.
Record failures or missing evidence; do not count a data file or static preview as T6.

## Your first implementation exercise

The shared interfaces live in `games/altc4/data/types.ts`. The current Python
concepts and their A/B variants live in `games/altc4/data/python-catalog.ts`,
which exports `pythonPuzzles`. `games/altc4/data/puzzles.ts` includes that array
in the combined `puzzles` catalog. The former `python.ts` starter file and its
two starter definitions have been removed.

Read `P01` from top to bottom: the variants' `brief` and `examples` provide the
Spec Holder's instructions; `template` and `slot` describe the Programmer's view;
`referenceEdit` and `fixtures` stay on the server. The `[[edit]]` marker names
the part the Programmer can change. The checker and role projections enforce
those boundaries; comments alone do not filter a network payload.

This exercise is complete: `java-catalog.ts` and `cpp-catalog.ts` now hold the full 20-concept
catalogs with both variants, language-specific templates, known correct edits
and private examples covering zero, negatives, empty arrays and boundaries. They
are included in the combined catalog. Treat `P01` as the smallest reading
reference; the checker tests execute every variant's starting and reference edit
for every language.

Check the standalone file using the already installed compiler:

```sh
./node_modules/.bin/tsc --noEmit --strict --skipLibCheck --target ES2022 --module Node16 games/altc4/data/puzzles.ts
```

This proves its types, not its puzzle behavior. Review your data/visibility choices
before continuing to the first failing projection test. The intended learning flow
is your attempt, focused review and hints, then the next small step; no complete
parser implementation is supplied here.

## Existing code and data flow

| Existing source | Responsibility |
| --- | --- |
| `apps/host/scripts/altc4-host-adapter.js`, `altc4-host-entry.tsx` | Mount/unmount one React root beside the existing Vite/Tauri menu; hide/restore menu |
| `apps/player/main.tsx` | Live join entry or explicit static mockup route |
| `games/altc4/ui/LobbyScreens.tsx` | Host/player connection ownership and replaceable lobby/role-shell presentation |
| `games/altc4/ui/lobbyClient.ts`, `lobbyProtocol.ts` | Correlation, heartbeat, per-tab session resume, rendering state and public types |
| `server/index.js` | HTTP `/health`, built player assets, `/ws`, input limits, identity binding, replies/broadcasts and shutdown |
| `games/altc4/server/lobby.ts` | In-memory room/participant/configuration/role/readiness/start rules |
| `games/altc4/ui/MockupApp.tsx`, `mockup.css` | Static host/manual/editor studies and shared visual styling |
| `tests/altc4/*.test.cjs`, `scripts/altc4-*.cjs` | Backend tests, smoke checks and browser QA |

Trace **Apply settings**: `HostRoom` calls `LobbyClient.setConfig`; `request` adds
an ID and current room/round. The server validates the envelope, rate and retry
cache; `boundState` verifies room/round/socket ownership. `LobbyRegistry.setConfig`
validates host permission and values, and clears readiness if settings change.
A correlated reply plus recipient-specific broadcasts update the client snapshot
and React screens. UI hiding is never authorization.

Currently `startRound` only enters `inRound` and increments `roundNo`; `RoleShell`
explicitly says gameplay is unavailable. `games/altc4/data` contains the unconnected
starter catalog; `host` and `player` remain placeholders. Actual views live in `ui`.
`shared` and `server/networking` are
also placeholders. The old `server/rooms/index.js` is not this registry, and
`games/altc4/scripts/index.js` merely logs a message. Do not create parallel rules
there. Keep unrelated CodeBlock/TypeByte code and the teammate's final lobby intact.

Adopted integration: root npm workspaces and one root lockfile, React/TypeScript
frontend through Vite, shared Tailwind source scanning, and separate CommonJS
server TypeScript compilation. Frontend checking emits nothing; server output is
generated in `dist-server`. Both Vite configs deduplicate React and allow only
their app directory, shared `ui` and dependencies for development file access.
Private puzzle files must never enter a frontend import graph or static directory.
CodeMirror 6 remains planned, not installed. Java/C++/Python are puzzle languages;
TypeScript is the implementation language.

## Current lobby and protocol contract

One room has one host slot and at most two player slots. Six-character join codes
are unique among live rooms and generated without ambiguous `0/O/1/I`. The server
assigns the first player's role randomly on join, and the second receives the
complement. Participants have stable server IDs; callers never authenticate by
supplying a participant ID. Configuration is host-only. Starting requires a
connected host and two connected, ready players; repeated start cannot increment
the same round twice. Changed configuration clears player readiness.

`LobbyState` contains room ID/code/join URL, phase, participants, config,
`canStart`, `startBlockedReason`, and nullable round number/outcome. Participants
include ID, display name, slot, role, connection and readiness. See the actual
types in [lobbyProtocol.ts](../../games/altc4/ui/lobbyProtocol.ts) and
[lobby.ts](../../games/altc4/server/lobby.ts) for current field shapes.
The final lobby should render this state and invoke actions without duplicating
roles, readiness, start eligibility or round rules. Public state/actions must remain
independent of React/DOM. `returnToLobby` and `leaveRoom` are future actions;
current `stop()` only closes the client and retains its resume credential.

Envelope: `{ v: 1, id, type, roomId, roundNo, payload }`. Current handshakes use
empty `roomId` and `roundNo: 0`; bound requests carry the actual room/current round.

| Current client message | Reply and effect |
| --- | --- |
| `create_room {displayName}` | `room_created`: new host identity, private credential, room state and role shell |
| `join {joinCode, displayName}` | `joined`: private player identity/credential and room state; no extra identity fields accepted |
| `resume {resumeToken}` | `resumed`: same participant, rotated credential, lobby state and role shell; invalid token returns `invalid_resume_token` |
| `set_config {durationSec?, panelCount?, language?}` | Correlated `lobby_state` plus broadcast; host-only validated partial patch |
| `set_ready {ready}` | Correlated `lobby_state` plus broadcast; own readiness in lobby |
| `start_round {}` | `round_started` with nested lobby state/own role view, then lobby broadcast |
| `heartbeat {}` | `heartbeat_ack` with server time |

Replies/errors echo `payload.requestId`; lobby broadcasts place state directly in
the payload, while handshake/start replies nest it in `payload.lobbyState`. Each
recipient additionally receives its own `roleView`. Resume currently restores
identity, not drafts/time/chances. A valid replacement supersedes the old socket;
the old socket receives `unauthorized/session_taken_over` and closes. Removing its
ownership first prevents its delayed close from disconnecting the replacement.

Credentials are 32-byte random secrets stored in this tab's `sessionStorage` and
rotated on every successful resume. Never broadcast/log them. Invalid-token errors
clear stale room/role/session state. The supplied client reconnects to obtain state;
it does not automatically replay mutations. Plain-HTTP request IDs work without
`crypto.randomUUID`; token generation remains cryptographically random on the server.

Operational defaults: 500 rooms, 200 active sockets, 32 KiB accepted frame size,
200-character display names, 10 messages/second/socket including retries, an
absolute 10-second unbound handshake deadline, and a 128-response cache per socket.
Cached identical requests return the same reply; changed content under a cached
ID is rejected. Old/other-socket IDs have no exactly-once guarantee. Heartbeats
run every 10 seconds; server inactivity handling marks reconnecting at 30 seconds
and disconnects at 45. Closing a bound socket updates connection state immediately.
These connection indicators currently do not pause a round.

Typed errors include `bad_request`, `unauthorized`, `wrong_role`, `room_full`,
`stale_round`, `not_joinable`, `rate_limited`, `invalid_resume_token` and
`payload_too_large`. Gameplay reserves `check_busy`, `round_terminal`, `round_paused`
and `unsupported_edit`. Error payloads contain code, message, retryable and optional
request ID. Do not expose internal exceptions.

## Later phases and round contract

These are future requirements and provisional ordering/default decisions, not
implemented functionality. Keep their updates in this document.

### Phase 4: timer, chances, panels and outcomes — T2/T7

Depends on Phase 3's genuine checker results. Add `games/altc4/server/round.ts`
and `tests/altc4/round.test.cjs`; extend the existing registry, transport, public
types/client and plain round views. The server owns one monotonic deadline, panel
state, the bomb's three-chance pool and terminal transition. The three chances
belong to the whole bomb and apply across its panels; the Spec Holder does not
interact with the bomb. Jeff confirmed this scope on November 25, 2026.
Public ticks carry remaining time at least four times/second; clients render it.

Preserve the recorded ordering rules:

- Time continues during checking. A result is authoritative only if it completes
  strictly before expiry; at/after expiry discard it as `timeout_rejected` without
  defuse or chance cost. Do not extend the deadline to wait for a checker.
- Implement round-scoped `checkId` deduplication before any chance/progress mutation.
  Only a checked `incorrect` result costs one chance. Malformed/unsupported input,
  internal failure, duplicate/late submission and timeout rejection cost none.
- Pause freezes remaining time and rejects new checks as `round_paused`. Buffer a
  pending result; on resume apply it only to the same round/panel revision if it
  has not been superseded, then apply deadline rules using the restored deadline.
  Discard buffered work when the round ends.
- Defuse only when every required panel is solved before expiry; detonate at zero
  time or zero chances. One terminal outcome per round; reject further mutations
  and stale-round actions. Solved-panel resubmission never spends another chance.

Planned public state adds remaining time, chances and panel summaries
`{panelId,title,language,state,solvedByRole?,lastResultCategory?}`, with panel state
`locked|active|solved|failed`. Private views retain role-only content and drafts.
Planned messages include `state_tick`, `panel_update`, `round_paused`,
`round_resumed`, `round_ended` and `results`; client actions include `pause`,
`resume_round` and `return_to_lobby`. Add explicit wire shapes when implemented.
Test controlled time, duplicate/solved/stale submissions, checks racing expiry,
pause ordering, consistent broadcasts and exactly-once outcomes, then a live round.

#### Phase 4 implementation plan (proposed, not implemented)

**Confirmed requirements this plan must satisfy.** The host's configured duration
drives one server deadline; time continues while a check is running; the bomb is
defused only when every selected panel is solved strictly before expiry; the bomb
detonates when time runs out or its three chances are exhausted; a disconnect
pauses the round and restored progress must be possible; there is exactly one
terminal outcome per round; and a round is followed by a manual return to the
lobby. The ordering rules already
recorded above—discard at/after expiry without cost, deduplicate before any
chance/progress mutation, solve-once, reject stale mutations—are also inputs.

**Phase 3 privacy verification still to repeat.** Check directly that both Vite
development servers deny the private data path and inspect current frontend
bundles for private fixture and reference data before final Phase 3 sign-off.

**Provisional choices for Jeff to decide (not approved).**

1. Which results cost a chance: proposed only a checked `incorrect`; unsupported,
   malformed, internal failure, duplicate, solved-panel resubmission and timeout
   rejection cost none.
2. Panel progression: proposed exactly one `active` panel at a time, remaining
   panels `locked`, a solved panel never reactivates. This is a design choice, not
   a confirmed requirement; “several panels per bomb” alone does not settle it.
3. Pause trigger and grace: proposed automatic pause when a bound participant
   disconnects, 45-second grace, then abandonment; the host may also pause/resume.
   Grace duration and host control are provisional.
4. Tick cadence: proposed a server broadcast at least four times per second with
   whole-second remaining time; clients render but never author time.
5. Whether an incorrect attempt removes the panel's draft or only the chance; the
   Phase 5 editor decision can follow, but the server must state what survives.

**Order of work.**

1. **Round state machine, no transport.** Add `games/altc4/server/round.ts` with an
   injected monotonic clock (`now()`), `RoundState` (round number, `deadlineAt`,
   `remainingMs` while paused, `chancesLeft`, per-panel `locked|active|solved|failed`,
   `outcome: 'defused'|'detonated'|null`, revision counter) and pure transitions:
   `start`, `tick`, `recordCheck`, `pause`, `resume`, `finish`. Return new state
   rather than mutating call sites. No checker or socket calls yet.
2. **Tests-first for lifecycle.** Add `tests/altc4/round.test.cjs` with a fake clock:
   defuse on the last panel before expiry, detonate at exactly the deadline, one
   outcome only, reject mutations after a terminal state, chance exhaustion, and
   locked-panel rejection. This is the first concrete Phase 4 task.
3. **Bind rounds to rooms.** Extend `LobbyRegistry` so `startRound` creates the
   round from the Phase 3 `roundPanels` selection and configured duration. Keep the
   private panel objects on the round/room; expose participant-checked round and
   panel views. A catalog or round-construction failure still leaves the lobby
   unstarted. Do not reroll panels on resume or tick.
4. **Submission ledger and checks.** Extend the `submit_check` path to consult a
   round-scoped `checkId` ledger before any mutation. Run `checkPanel`; apply the
   result only if it completes strictly before the deadline (using the round's
   clock). Map `correct` to panel progress, checked `incorrect` to one chance, and
   others to no cost. Return `chanceConsumed` truthfully and add
   `timeout_rejected` for late work. Solved-panel submissions are idempotent no-ops.
5. **Pause/resume and pending checks.** Pause freezes remaining time; reject new
   checks as `round_paused`; buffer a pending result with its panel revision and
   apply it on resume only if the same round/panel is still current. Discard buffers
   when the round ends. Reuse the existing heartbeat/disconnect path rather than
   adding a second presence system. Restoration of client drafts remains Phase 6;
   Phase 4 restores server time, chances and panel states.
6. **Public state and messages.** Extend the public `LobbyState`/role views with
   `remainingSec`, `chancesLeft`, and panel summaries
   `{panelId,title,language,state,solvedByRole?,lastResultCategory?}`. Add
   `state_tick`, `panel_update`, `round_paused`, `round_resumed`, `round_ended` and
   client actions `pause`/`resume_round`. Keep private briefs/code in the role
   projection; never put references or fixtures on a tick. `return_to_lobby` can
   wait for Phase 6 if its lifecycle rules are not settled.
7. **Client types and plain views.** Extend `lobbyProtocol.ts` and `lobbyClient.ts`
   for the new ticks/results and actions. Rendering the timer, chances and panel
   list belongs to Phase 5; Phase 4 needs correct state and a socket-level
   demonstration, not final artwork.
8. **Network coverage and documentation.** Extend socket tests for ticks, pause
   ordering, duplicate submissions, a check racing expiry, and broadcast
   consistency; run `altc4:verify`; update this file and the Phase 4 task status.

**Likely files.** New: `games/altc4/server/round.ts`, `tests/altc4/round.test.cjs`.
Changed: `games/altc4/server/lobby.ts`, `server/index.js`, `lobbyProtocol.ts`,
`lobbyClient.ts`, `tests/altc4/checking.network.test.cjs`, this guide. Phase 5 owns
`ui/HostRound.tsx`, `ui/SpecHolderRound.tsx`, `ui/ProgrammerRound.tsx`.

**Dependencies on Phase 3.** `checkPanel`'s four categories and safe messages;
`findRoundPanel`'s room/round authorization; the stored `roundPanels` selection;
the one-check-in-flight guard (must stay alongside the new round ledger); the
`check_result` correlation shape; and explicit role projections (restored private
views must reuse them). Phase 3 deliberately has no chance side effects, so the
ledger lands before chance mutation, not after.

**Tests to add.** Controlled clock: expiry boundary at exactly 0 ms, check racing
pause and expiry, one outcome under repeated calls, chance exhaustion, solved-panel
resubmission, locked panel, duplicate `checkId` across sockets, stale round, resume
after pause, and broadcast state agreeing across both players and the host. Then a
live socket round from start to one outcome.

**Unresolved before implementation.** Which results cost a chance, whether a pause
is automatic or host-triggered, pause grace, active-panel sequencing, tick payload
shape, and how `return_to_lobby` interacts with the still-teammate-owned lobby.

### Phase 5: complete gameplay screens — T3/T4

Depends on real content/round state and visual review. Suggested new modules under
`games/altc4/ui`: `HostRound.tsx`, `SpecHolderRound.tsx`, `ProgrammerRound.tsx` and
`CodeEditor.tsx`. Extend `LobbyScreens.tsx`, shared styles and browser checks.
Use the playful retro pixel-art workshop direction; exact palette/assets remain
provisional. Existing warm paper/green/orange mockups are studies, not final artwork.
Keep code and mobile paragraph text at least 14px with internal code scrolling.

Finish the host's shared bomb view, private brief/checklist, constrained editor,
panel navigation, real checking/error/paused feedback, time and chances. Introduce
CodeMirror only here when needed, with setup/update/cleanup. Ticks must retain draft,
focus, selection and undo. Check pasted locked-code edits, keyboard usability,
privacy, phone layouts and host viewing distance. Update `altc4:test` explicitly
when adding UI tests; it currently names only the host lifecycle file. Active-panel
highlighting is desired; a readable shared bomb view and multi-panel play are required.

### Phase 6: recovery, results and lobby replay — T8

Depends on Phases 2–5. Extend the registry, round rules, transport and client;
add a results view and recovery/replay tests as needed. Disconnect pauses the
round; proposed grace is 45 seconds, then abandonment. Restore identities, roles,
remaining time, chances, solved panels and editable work. Settle seat/room retirement,
lost token-rotation replies and explicit leave/new-invite precedence.

Results explain the actual original bugs. Target lifecycle is
`lobby → starting → inRound → results → lobby`; current code skips `starting`.
Keep room/participants across replay, allow manual role/configuration changes,
reset round drafts/chances/time/results, clear obsolete private client content,
and reject prior-round messages or delayed check results. No automatic role swap
or automatic next round. Test disconnecting every station, pending checks, grace
expiry, repeated resume and replay with changed roles/settings.

### Phase 7: integration and demonstration

Depends on Phases 1–6. Run full verification, review privacy/room isolation and all
languages, and rehearse the native host with two intended physical player devices
on the chosen LAN/HTTPS/WSS endpoint. Check timing, outcomes, recovery, replay and
readability; compare the teammate's final lobby to the boundary when available.
Record setup/recovery steps and actual evidence here. Browser contexts do not
substitute for hardware rehearsal. Regression reopens the affected task.

### Phase 8: optional chat — T5

Implement only after an explicit scope decision about audience and history.
Extend the existing room-scoped transport, types/client and UI with bounded safe
text rendering. Test isolation, reconnect/history, replay reset and gameplay impact.
Chat remains unimplemented and is not counted as a completed task.

## Run and verify

Use Node 24 and the root npm workspaces. Install with `npm ci` when needed; do not
overwrite someone else's pending dependency edits merely to restore an old baseline.
From the repository root:

```sh
npm run altc4:server:start
```

That builds server TypeScript and the player frontend, then starts the backend at
`http://localhost:3000`. In another terminal run `npm run host:dev`; open its printed
Vite URL, choose **Open Alt+C4 host lobby**, enter the backend address and create
a room. Two player browser contexts use the displayed join link/code, enter names
and mark ready. Configuration changes require renewed readiness before host start.

For LAN use, replace the example address with the host's reachable address:

```sh
PORT=3000 ALTC4_BACKEND_BASE_URL=http://192.168.1.20:3000 npm run altc4:server:start
```

Use that backend origin in the host form. HTTP maps to WS, HTTPS to WSS at `/ws`;
the player uses its serving origin unless explicitly configured or resuming a saved
endpoint. Localhost links are only suitable for the same machine. Native rehearsal
also needs the platform's Tauri/Rust prerequisites and `npx tauri dev` in `apps/host`
with the backend running separately. Native behavior remains unverified.

Static previews: add `?mockup=1` to the host URL, or use the player URL with
`?mockup=1&role=host`, `role=spec-holder` or `role=programmer`. Sample clocks,
checking/paused states and controls do not execute game rules.

Useful checks, from the repository root:

```sh
npm run altc4:server:build
npm run altc4:server:test
npm run altc4:verify
git diff --check
```

The first two compile server rules and collect `tests/altc4/*.test.cjs`. Full
verification runs frontend/server typechecks, server and host/player builds,
Tailwind/CSS smoke, host lifecycle, CommonJS smoke, backend tests, static viewport
QA and live multi-context lobby QA. Install Playwright Chromium if missing with
`npx playwright install chromium`; `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` can select
an existing executable. Network/browser checks require local connection access.
`artifacts/altc4`, app `dist` directories and `dist-server` are generated output,
not sources to commit. Future privacy tests must check both dev access and bundles.

After each implemented phase: review task/acceptance status and the full diff;
run its checks; update this file with evidence, limitations and the next action;
confirm `ALTC4-jeff`; stage only relevant files and inspect the staged diff;
commit locally only at a truthful checkpoint. Do not create another branch/worktree,
push, merge or deploy without a new instruction. Preserve unrelated working changes.
No parallel implementation agents are needed for the user's manual learning flow.

## Known limitations and evidence

Confirmed limits: all rooms/credentials disappear on backend restart; disconnected
seats and rooms do not retire automatically; the 500-room cap can eventually fill;
a lost successful token-rotation reply can strand an identity. A valid saved
session overrides a different invite in the same player tab, as reproduced during
the November 18 review. Use a browser context without a saved session to join a
different room for now; a new tab opened by another tab can inherit its session.

Possible concerns: the client only partially validates incoming JSON shape, and
frontend/server lobby types are maintained separately. Neither was reproduced as
a failure in the recorded supported flows. Dense JSX/transport logic can be hard
to follow; retain concise function comments and extract modules only for a clear
new responsibility. Do not treat frontend type assertions as runtime validation.

Historical verification on November 18, 2026 passed before and after cleanup:
both typechecks and production builds, shared CSS smoke, one host lifecycle test,
CommonJS smoke, 16 backend tests (8 acceptance, 4 adversarial, 4 limits), and static
and live browser flows. Viewports were 390×844 and 1280×720. Live checks covered
configuration, readiness/start, complementary roles, capacity/authorization,
reload resume, invalid-token clearing and the missing-`randomUUID` fallback.
Both Vite servers previously denied the private data path. An initial restricted
test invocation failed with loopback `listen EPERM`; the authorized rerun passed.
That evidence is historical, not a fresh claim about pending dependency changes.

The November 19 update only consolidates documentation and specifies Phase 3.
It does not implement Phase 3 or change any task status. Old agent-session/billing
logs, repeated planning audits and intermediate test counts were removed from the
maintained docs; Git history retains them. Credit savings were never established.
Record future results in this section instead of creating another status/report file.

Documentation checks on November 19 passed: maintained links/section anchors,
code-fence balance, removal of stale document references and `git diff --check`.
Pre-existing `.gitignore` and `package-lock.json` edits were preserved byte for byte.
Application tests were not rerun for these documentation/comment-only edits.

### Phase 3 implementation verification (November 19, 2026)

All commands ran from the repository root on Node 24.19.0.

- `npm run altc4:server:build` and `npm run altc4:typecheck` passed (frontend and
  server TypeScript, strict).
- The standalone catalog compile
  (`tsc --noEmit --strict … games/altc4/data/puzzles.ts`) passed.
- `node tests/altc4/python-puzzles.test.cjs` passed; its fixture script reported
  `106 reference fixtures passed; all 40 starting edits were caught`.
- `npm run altc4:server:test` passed all **36** tests: 8 acceptance, 4 adversarial,
  4 limit, 40-panel Python catalog checks, plus the new catalog/projection (5),
  checker (7) and socket-checking (6) tests. The new tests exercise every variant’s
  starting and reference edit in all three languages, documented equivalents,
  unsupported tokens, token/depth limits, out-of-range candidates, internal
  failures, selection counts 2–5, role privacy, failed catalog preparation, real
  Java/C++/Python socket submissions, wrong role, stale/malformed/oversized
  requests, `check_busy` and its release, pending retry handling, resume stability
  and room isolation.
- `npm run altc4:verify` exited 0. It covered both typechecks, server/player/host
  builds, CSS smoke, the host lifecycle Vitest, CommonJS server smoke, the 36
  backend tests, static viewport QA at 390×844 and 1280×720, and live multi-context
  lobby QA (configuration, readiness, roles, start, third-player rejection,
  unauthorized action, reload resume). Playwright Chromium was not installed at
  first; `npx playwright install chromium` fetched the headless shell for this
  run. That browser cache is generated tooling, not a repository change.
- Privacy spot checks: the frontend `dist` bundles contain none of
  `referenceEdits`, `originalBugExplanation`, `catalog_unavailable` or
  `sumTwoValues`, and neither Vite config allows `games/altc4/data`
  (`fs.allow` lists only each app directory, `games/altc4/ui` and `node_modules`).
  Socket tests inspect both role payloads and public broadcasts.
- `git diff --check` passed.

**Remaining limitations.** Phase 3 has no timer, chance cost, panel progress or
outcome logic, and no gameplay screens: players receive correct private content but
the existing role shells do not render the panels. The 2-second soft/5-second hard
budget is measured after a synchronous check; it cannot preempt a runaway loop. The
parser bounds and fixture models define this authored puzzle set, not general Java,
C++ or Python correctness. Native Tauri behavior, the three-device physical check,
teammate lobby adoption and artwork approval remain unverified. The untracked
learning guide `phase3-plain-english.md` was preserved; only this guide was updated.

### Phase 3 starter checkpoint (historical)

Added the typed Python panel in `games/altc4/data/puzzles.ts` on
`altc4-server-side-checking`. The standalone strict TypeScript check passed.
A temporary compiled-data check verified template/slot/reference consistency,
all three fixture totals, reversed-addition equivalence and that the original
subtraction fails the fixture set. This did not test a parser or checker, which
do not exist yet. The catalog is not imported by the running backend or frontend.
No full application suite was rerun for this isolated data addition. T6 remains
incomplete; the next action is the small fixture exercise above, then explicit
role projections and their tests. This starter is not a Phase 3 completion commit.

The catalog is now split into shared `types.ts`, Python definitions in `python.ts`
and the combined `puzzles.ts` entry. Both existing Python definitions and original
entry exports were preserved. Java/C++ modules can be added with their actual
content; no empty language catalogs were created.
Strict compilation and a before/after comparison passed: both puzzle definitions,
their catalog order and the original entry's runtime exports remain identical.

### Python puzzle catalog checkpoint

The Python catalog now has 20 concepts with two variants each in
`games/altc4/data/python-catalog.ts`. The two earlier starter panels were removed
when `python.ts` was deleted. Each draft variant has a stable panel ID, concept ID, difficulty,
Spec Holder text, a locked template, an initial edit, a reference edit, and
private fixtures. (Historical note: at this checkpoint Java and C++ contained only
imports; both catalogs were completed and verified in the Phase 3 implementation
above.)

The catalog is still content data, not a completed checker or playable manual.
Before using it in a round, implement and test the necessary grammar and trusted
behavior models, role-specific projections, and selection that chooses at most
one variant per concept. The on-screen manual, difficulty borders, and
communication playtests are still pending.

Check the catalog with:

```sh
node tests/altc4/python-puzzles.test.cjs
node tests/altc4/python-puzzles.test.cjs --json | python3 tests/altc4/python-puzzle-fixtures.py
./node_modules/.bin/tsc --noEmit --strict --skipLibCheck --target ES2022 --module Node16 games/altc4/data/puzzles.ts
```

The fixture script executes only trusted, locally authored examples; it is not
part of the game server and must never be used to run player submissions.

Verification for this checkpoint: strict catalog compilation and project
TypeScript checks passed. The catalog fixture check passed 106 reference cases
and detected the starting bug in each of the 40 variants. The server test suite
passed with local network access. These checks do not establish that the future
checker accepts the intended grammar or that the puzzles require communication.

### Checker review fixes (November 20, 2026)

The P15 fixtures now include `n = 1`, `2`, and `100` for both variants in all
three languages, catching edits that only match the previous examples. P08 models
Python's in-range negative indexes while retaining Java/C++ bounds. Comparison
and arithmetic-operator slots reject line breaks and other unsupported whitespace.
Regression tests cover all three cases. `npm run altc4:verify` passed, including
39 server tests and browser checks; the separate Python fixture check passed 112
cases. Phase 4 remains unimplemented.


### Phase 3 privacy / Phase 4 handoff attempt (November 25, 2026)

Work stopped at the requested Gemini workflow preflight; this is not Phase 3
privacy sign-off or Phase 4 completion. The existing uncommitted confirmation
that the whole bomb shares three chances across panels was preserved.

- `git status --short`: initially only this guide was modified. Inspected its
  diff, Phase 3 evidence, Phase 4 contract/plan, current registry and socket tests.
- `gemini --version`: `0.70.0`; `gemini --help` exposes the required headless,
  policy and extension controls. The handoff helper's read-only storage checks
  passed. Records use `/tmp/codebox-altc4-phase4-20261125`, outside the repository,
  with private directory/file permissions; temporary storage may be cleared.
- One synthetic probe ran from a fresh directory using `--output-format json
  --approval-mode default --policy <deny-tools.toml> --extensions none --prompt
  <synthetic canary request>`. It exited **41** after **1.82 seconds**: the
  configured Gemini API route requires `GEMINI_API_KEY`, unavailable to that
  process. No project material was transmitted. No retry, provider substitution,
  credential/configuration change or permission expansion was attempted.
- The read canary remained unchanged and no write target appeared. Startup failed
  before enforcement could be demonstrated, so these observations do **not**
  establish isolation or effective tool denial. Gemini reviewed neither design
  nor actual changes; no usable review exists. Model and usage are unknown.
- Following the explicitly requested handoff skill's stop-and-report rule, no
  application/test changes were made. Both direct Vite privacy requests, fresh
  bundle-content inspection, role/broadcast privacy checks, controlled-clock and
  socket lifecycle tests, and `npm run altc4:verify` remain **unperformed in this
  attempt**. Historical results above do not replace these checks.

Manual packet and diagnostic/conversation records: `brief.md`, `conversation.md`,
`changes.md`, `probe-result.json`, `probe-stdout.txt`, and `probe-stderr.txt` in the
private directory above. Next: restore the existing authorized Gemini route and
explicitly resume that record; establish tool denial/isolation, finish Phase 3
privacy checks, settle material provisional gameplay choices, then implement and
review Phase 4 with the required clock/socket verification. Phase 4 remains not
started; provisional choices have not been treated as approved.
