/**
 * Alt+C4 round engine tests: monotonic deadline, shared chances, panel progress,
 * pause/recovery ordering and accepted-check settlement. Every case uses an
 * injected clock so boundary behaviour is exact rather than timing-dependent.
 *
 * Build first: npm run altc4:server:build
 * Run: node --test tests/altc4/round.test.cjs
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AltRound, RoundError, fingerprintEdits } = require('../../dist-server/games/altc4/server/round.js');

const PANELS = [
  { panelId: 'java-p01-a', manualId: 'P01-A', title: 'Sum', language: 'java', difficulty: 'easy' },
  { panelId: 'java-p02-a', manualId: 'P02-A', title: 'Zero', language: 'java', difficulty: 'easy' },
  { panelId: 'java-p03-a', manualId: 'P03-A', title: 'Ten', language: 'java', difficulty: 'easy' },
];

// Controllable monotonic clock. `advance` moves time forward only.
function makeClock(start = 1000) {
  let value = start;
  return {
    now: () => value,
    advance(ms) { value += ms; },
    set(ms) { value = ms; },
  };
}

function makeRound(clock, overrides = {}) {
  return new AltRound({
    roundNo: 1,
    durationMs: 60_000,
    panels: PANELS,
    clock: clock.now,
    recoveryMs: 45_000,
    ...overrides,
  });
}

const PROGRAMMER = 'participant-programmer';
let sequence = 0;

// Admit one logical check and return its identity plus the admission result.
function admit(round, panelId, edits) {
  sequence += 1;
  const checkId = `check-${sequence}`;
  const result = round.admitCheck({ checkId, participantId: PROGRAMMER, panelId, requestId: `req-${sequence}`, edits });
  return { checkId, result };
}

// Settle and assert the verdict took effect now (rather than buffering).
function settle(round, checkId, category = 'correct', normalizedMessage = category) {
  const outcome = round.settleCheck(checkId, { category, normalizedMessage });
  assert.equal(outcome.status, 'settled', `expected a settlement, got ${outcome.status}`);
  return outcome.event;
}

function settleRaw(round, checkId, category = 'correct') {
  return round.settleCheck(checkId, { category, normalizedMessage: category });
}

test('defuses only when every panel is solved strictly before expiry', () => {
  const clock = makeClock();
  const round = makeRound(clock);

  for (const panel of PANELS.slice(0, 2)) {
    const { checkId } = admit(round, panel.panelId, { edit: 'correct' });
    settle(round, checkId);
  }
  assert.equal(round.outcome, null, 'two of three solved is not a defuse');

  const { checkId } = admit(round, PANELS[2].panelId, { edit: 'correct' });
  clock.advance(59_999); // still strictly before the 60 s deadline
  const event = settle(round, checkId);
  assert.equal(event.verdict.category, 'correct');
  const snapshot = round.snapshot();
  assert.equal(snapshot.outcome, 'defused');
  assert.equal(snapshot.outcomeReason, 'all_solved');
  assert.ok(snapshot.remainingMs > 0, 'a defused round keeps its positive remaining time');
  assert.deepEqual(snapshot.panels.map((panel) => panel.state), ['solved', 'solved', 'solved']);
});

test('detonates at exactly the deadline and keeps one terminal outcome', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  clock.advance(60_000);
  const first = round.snapshot();
  assert.equal(first.outcome, 'detonated');
  assert.equal(first.outcomeReason, 'time_expired');
  assert.equal(first.remainingMs, 0);
  clock.advance(5_000);
  assert.equal(round.snapshot().outcome, 'detonated');
  assert.throws(() => round.selectPanel(PANELS[0].panelId), (error) => error instanceof RoundError && error.code === 'round_terminal');
  assert.throws(() => admit(round, PANELS[0].panelId, { edit: 'correct' }), (error) => error.code === 'round_terminal');
  assert.throws(() => round.pauseManually(), (error) => error.code === 'round_terminal');
});

test('only a checked incorrect result spends one shared chance', () => {
  const clock = makeClock();
  const round = makeRound(clock);

  const unsupported = admit(round, PANELS[0].panelId, { edit: '1' });
  assert.equal(settle(round, unsupported.checkId, 'unsupported_edit').verdict.chanceConsumed, false);
  const failure = admit(round, PANELS[0].panelId, { edit: '2' });
  assert.equal(settle(round, failure.checkId, 'checker_failure').verdict.chanceConsumed, false);
  assert.equal(round.snapshot().chancesLeft, 3);

  const wrong = admit(round, PANELS[0].panelId, { edit: '3' });
  const wrongEvent = settle(round, wrong.checkId, 'incorrect');
  assert.equal(wrongEvent.verdict.chanceConsumed, true);
  assert.equal(round.snapshot().chancesLeft, 2);

  // The same logical check cannot spend a second chance when settled again.
  const replayed = settle(round, wrong.checkId, 'incorrect');
  assert.equal(replayed.verdict.chanceConsumed, true);
  assert.equal(round.snapshot().chancesLeft, 2, 'one logical check settles at most once');
});

test('duplicate and solved-panel submissions never spend a chance', () => {
  const clock = makeClock();
  const round = makeRound(clock);

  const first = admit(round, PANELS[0].panelId, { edit: 'wrong' });
  settle(round, first.checkId, 'incorrect');
  assert.equal(round.snapshot().chancesLeft, 2);

  // Identical retry while pending is silent; after settlement it replays.
  const pending = admit(round, PANELS[1].panelId, { edit: 'wrong' });
  const waiting = round.admitCheck({
    checkId: pending.checkId,
    participantId: PROGRAMMER,
    panelId: PANELS[1].panelId,
    requestId: 'req-retry',
    edits: { edit: 'wrong' },
  });
  assert.equal(waiting.kind, 'waiting');
  settle(round, pending.checkId, 'incorrect');
  assert.equal(round.snapshot().chancesLeft, 1);
  const replay = round.admitCheck({
    checkId: pending.checkId,
    participantId: PROGRAMMER,
    panelId: PANELS[1].panelId,
    requestId: 'req-retry-2',
    edits: { edit: 'wrong' },
  });
  assert.equal(replay.kind, 'replay');
  assert.equal(replay.event.verdict.chanceConsumed, true, 'the replay describes the original effect');
  assert.equal(round.snapshot().chancesLeft, 1, 'and spends nothing further');

  // Solving panel 2 then resubmitting it is a free no-op.
  const solved = admit(round, PANELS[1].panelId, { edit: 'correct' });
  settle(round, solved.checkId, 'correct');
  const again = admit(round, PANELS[1].panelId, { edit: 'correct' });
  assert.equal(again.result.kind, 'solved');
  assert.equal(again.result.event.verdict.chanceConsumed, false);
});

test('chance exhaustion detonates immediately after the third checked wrong answer', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  for (let i = 0; i < 3; i += 1) {
    const { checkId } = admit(round, PANELS[0].panelId, { edit: `wrong-${i}` });
    settle(round, checkId, 'incorrect');
  }
  const snapshot = round.snapshot();
  assert.equal(snapshot.chancesLeft, 0);
  assert.equal(snapshot.outcome, 'detonated');
  assert.equal(snapshot.outcomeReason, 'chances_exhausted');
  assert.ok(snapshot.remainingMs > 0, 'chance detonation does not zero the clock');
});

test('a verdict that lands at or after expiry is timeout_rejected and free', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  const { checkId } = admit(round, PANELS[0].panelId, { edit: 'correct' });
  clock.advance(60_001);
  // Expiry already queued this verdict, so the direct caller must not reply too.
  assert.equal(settleRaw(round, checkId, 'correct').status, 'queued');
  const delivered = round.takeUndelivered();
  assert.deepEqual(delivered.map((queued) => queued.checkId), [checkId]);
  assert.equal(delivered[0].verdict.category, 'timeout_rejected');
  assert.equal(delivered[0].verdict.chanceConsumed, false);
  assert.equal(round.snapshot().outcome, 'detonated');
  assert.equal(round.snapshot().chancesLeft, 3);
  assert.equal(round.takeUndelivered().length, 0, 'a settled check is delivered once');
});

test('a result completed during pause is buffered until a valid resume', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  const { checkId } = admit(round, PANELS[0].panelId, { edit: 'correct' });
  round.pauseManually();
  // Manual pause freezes the clock, so the round cannot expire while paused.
  clock.advance(120_000);
  assert.equal(round.snapshot().outcome, null);
  assert.equal(settleRaw(round, checkId).status, 'buffered');
  assert.equal(round.snapshot().panels[0].state, 'active', 'paused rounds apply no progress');
  assert.equal(round.takeUndelivered().length, 0, 'nothing is delivered while buffered');

  round.resumeManually();
  assert.equal(round.snapshot().outcome, null);
  assert.equal(round.snapshot().panels[0].state, 'solved', 'the held result settles once on resume');
  const delivered = round.takeUndelivered();
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].verdict.category, 'correct');
  assert.equal(round.takeUndelivered().length, 0, 'and exactly once');
});

test('expiry settles a still-pending check as timeout_rejected with no chance cost', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  const { checkId } = admit(round, PANELS[0].panelId, { edit: 'incorrect' });
  clock.advance(60_000);
  const snapshot = round.snapshot(); // the tick loop's sampled transition
  assert.equal(snapshot.outcome, 'detonated');
  const delivered = round.takeUndelivered();
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].checkId, checkId);
  assert.equal(delivered[0].verdict.category, 'timeout_rejected');
  assert.equal(delivered[0].verdict.chanceConsumed, false);
  assert.equal(snapshot.chancesLeft, 3, 'timeout rejection spends nothing');
  // A checker that finishes after the sweep must not produce a second path for
  // the same expiry settlement; the stored verdict stays timeout_rejected.
  assert.equal(settleRaw(round, checkId, 'correct').status, 'queued');
  assert.equal(round.takeUndelivered().length, 0, 'nothing is queued twice');
  const lookup = round.lookupCheck({ checkId, participantId: PROGRAMMER, panelId: PANELS[0].panelId });
  assert.equal(lookup.status, 'completed');
  assert.equal(lookup.verdict.category, 'timeout_rejected');
});

test('changed content or panel under an accepted check ID is rejected', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  const { checkId } = admit(round, PANELS[0].panelId, { edit: 'first' });
  assert.throws(
    () => round.admitCheck({ checkId, participantId: PROGRAMMER, panelId: PANELS[0].panelId, requestId: 'r2', edits: { edit: 'different' } }),
    (error) => error instanceof RoundError && error.code === 'bad_request' && error.message === 'check_id_conflict',
  );
  assert.throws(
    () => round.admitCheck({ checkId, participantId: PROGRAMMER, panelId: PANELS[1].panelId, requestId: 'r3', edits: { edit: 'first' } }),
    (error) => error.message === 'check_id_conflict',
  );
  assert.throws(
    () => round.admitCheck({ checkId, participantId: 'someone-else', panelId: PANELS[0].panelId, requestId: 'r4', edits: { edit: 'first' } }),
    (error) => error.message === 'check_id_conflict',
  );
  assert.equal(round.snapshot().chancesLeft, 3, 'rejected duplicates have no effect');
});

test('the immutable submitted payload survives later changes and fingerprints are order independent', () => {
  assert.equal(fingerprintEdits({ a: '1', b: '2' }), fingerprintEdits({ b: '2', a: '1' }));
  const clock = makeClock();
  const round = makeRound(clock);
  const edits = { edit: 'kept' };
  const admitted = round.admitCheck({ checkId: 'stable', participantId: PROGRAMMER, panelId: PANELS[0].panelId, requestId: 'r1', edits });
  assert.equal(admitted.kind, 'accepted');
  edits.edit = 'mutated after submission';
  const lookup = round.lookupCheck({ checkId: 'stable', participantId: PROGRAMMER, panelId: PANELS[0].panelId });
  assert.equal(lookup.status, 'pending');
  // The fingerprint still matches the original payload, not the mutated object.
  assert.equal(
    round.admitCheck({ checkId: 'stable', participantId: PROGRAMMER, panelId: PANELS[0].panelId, requestId: 'r2', edits: { edit: 'kept' } }).kind,
    'waiting',
  );
});

test('a disconnect before expiry freezes positive time and starts one recovery window', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  clock.advance(10_000);
  round.noteDisconnected('participant-spec');
  const paused = round.snapshot();
  assert.equal(paused.paused, true);
  assert.equal(paused.remainingMs, 50_000);
  assert.equal(paused.recoveryRemainingMs, 45_000);

  clock.advance(30_000);
  assert.equal(round.snapshot().remainingMs, 50_000, 'the clock is frozen while paused');
  assert.equal(round.snapshot().recoveryRemainingMs, 15_000);

  round.noteConnected('participant-spec');
  const resumed = round.snapshot();
  assert.equal(resumed.paused, false);
  assert.equal(resumed.recoveryRemainingMs, null);
  assert.equal(resumed.remainingMs, 50_000, 'resume restores the exact frozen remainder');
  clock.advance(50_000);
  assert.equal(round.snapshot().outcome, 'detonated');
});

test('an old deadline cannot detonate a paused round', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  round.pauseManually();
  clock.advance(300_000); // far beyond the original deadline
  const snapshot = round.snapshot();
  assert.equal(snapshot.outcome, null);
  assert.equal(snapshot.manualPaused, true);
  assert.equal(snapshot.remainingMs, 60_000);
  round.resumeManually();
  assert.equal(round.snapshot().outcome, null);
  clock.advance(60_000);
  assert.equal(round.snapshot().outcome, 'detonated', 'the restored deadline still applies once running');
});

test('a disconnect processed at or after expiry cannot rescue the round or open recovery', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  clock.advance(60_000);
  round.noteDisconnected('participant-spec');
  const snapshot = round.snapshot();
  assert.equal(snapshot.outcome, 'detonated');
  assert.equal(snapshot.outcomeReason, 'time_expired');
  assert.equal(snapshot.remainingMs, 0);
  assert.equal(snapshot.recoveryRemainingMs, null, 'expiry grants no recovery window');
  assert.equal(snapshot.paused, false);
});

test('disconnect handling reuses the sample that judged the deadline', () => {
  // The constructor reads once for the deadline; the next read is just before
  // the deadline and every later read is exactly at it. Only the sampled instant
  // may decide whether the round freezes or expires.
  const readings = [0, 59_999, 60_000];
  let index = 0;
  const clock = { now: () => readings[Math.min(index++, readings.length - 1)] };
  const round = new AltRound({ roundNo: 1, durationMs: 60_000, panels: PANELS, clock: clock.now, recoveryMs: 45_000 });

  round.noteDisconnected('participant-spec');
  const snapshot = round.snapshot();
  assert.equal(snapshot.outcome, null, 'a later read cannot expire the round the sample judged alive');
  assert.equal(snapshot.paused, true);
  assert.equal(snapshot.remainingMs, 1, 'a pre-deadline sample freezes positive time');
  assert.equal(snapshot.recoveryRemainingMs, 44_999, 'the recovery window is armed from the same sample');

  // The other side of the boundary: a sample at the deadline ends the round and
  // never leaves it paused at zero time with a recovery window.
  const boundary = makeClock();
  const expiring = makeRound(boundary);
  boundary.advance(60_000);
  expiring.noteDisconnected('participant-spec');
  const ended = expiring.snapshot();
  assert.equal(ended.outcome, 'detonated');
  assert.equal(ended.outcomeReason, 'time_expired');
  assert.equal(ended.paused, false);
  assert.equal(ended.recoveryRemainingMs, null, 'expiry opens no recovery window');
  assert.equal(ended.remainingMs, 0);
});

test('manual pause takes precedence over reconnection', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  round.pauseManually();
  round.noteDisconnected('participant-spec');
  round.noteConnected('participant-spec');
  clock.advance(30_000);
  const snapshot = round.snapshot();
  assert.equal(snapshot.paused, true, 'manual pause survives reconnection until the host resumes');
  assert.equal(snapshot.manualPaused, true);
  assert.equal(snapshot.recoveryRemainingMs, null, 'no recovery countdown runs under manual pause');

  round.resumeManually();
  assert.equal(round.snapshot().paused, false);
});

test('resume with a missing participant keeps the round paused', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  round.pauseManually();
  round.noteDisconnected('participant-spec');
  round.resumeManually();
  const snapshot = round.snapshot();
  assert.equal(snapshot.paused, true);
  assert.equal(snapshot.manualPaused, false);
  assert.equal(snapshot.recoveryRemainingMs, 45_000, 'the recovery window starts when manual pause clears');
  round.noteConnected('participant-spec');
  assert.equal(round.snapshot().paused, false);
});

test('manual pause during recovery keeps the original disconnect deadline', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  // Disconnect at t=0: frozen 60 s and one 45 s window.
  round.noteDisconnected('participant-spec');
  clock.advance(40_000);
  round.pauseManually();
  let snapshot = round.snapshot();
  assert.equal(snapshot.paused, true);
  assert.equal(snapshot.manualPaused, true);
  assert.equal(snapshot.recoveryRemainingMs, 5_000, 'manual pause neither clears nor extends the window');
  assert.equal(snapshot.remainingMs, 60_000, 'play stays frozen at the remainder');

  // Resuming while the participant is still missing must not restart the window.
  round.resumeManually();
  snapshot = round.snapshot();
  assert.equal(snapshot.paused, true);
  assert.equal(snapshot.manualPaused, false);
  assert.equal(snapshot.recoveryRemainingMs, 5_000, 'manual resume grants no fresh 45 s');

  // The single window still expires while play is paused.
  clock.advance(5_000);
  snapshot = round.snapshot();
  assert.equal(snapshot.outcome, 'abandoned');
  assert.equal(snapshot.outcomeReason, 'disconnect_timeout');
  assert.equal(snapshot.manualPaused, false);
});

test('reconnecting before expiry leaves a manually paused round paused', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  clock.advance(10_000);
  round.noteDisconnected('participant-spec');
  clock.advance(5_000);
  round.pauseManually();
  clock.advance(5_000);
  round.noteConnected('participant-spec');

  let snapshot = round.snapshot();
  assert.equal(snapshot.paused, true, 'manual pause survives the reconnection');
  assert.equal(snapshot.manualPaused, true);
  assert.equal(snapshot.recoveryRemainingMs, null, 'the window ends when everyone is back');
  assert.equal(snapshot.remainingMs, 50_000, 'and the clock stays frozen');

  // Time jumping past the old deadline while manually paused cannot detonate it.
  clock.advance(120_000);
  assert.equal(round.snapshot().outcome, null);

  round.resumeManually();
  snapshot = round.snapshot();
  assert.equal(snapshot.paused, false, 'only the host resume starts play');
  assert.equal(snapshot.remainingMs, 50_000, 'from the exact frozen remainder');
  assert.equal(snapshot.recoveryRemainingMs, null);
});

test('recovery expiry abandons once and cancels unapplied work', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  const pending = admit(round, PANELS[0].panelId, { edit: 'correct' });
  round.noteDisconnected('participant-spec');
  clock.advance(45_000);
  const snapshot = round.snapshot();
  assert.equal(snapshot.outcome, 'abandoned');
  assert.equal(snapshot.outcomeReason, 'disconnect_timeout');
  assert.equal(snapshot.chancesLeft, 3);
  const lookup = round.lookupCheck({ checkId: pending.checkId, participantId: PROGRAMMER, panelId: PANELS[0].panelId });
  assert.equal(lookup.status, 'cancelled');
  assert.equal(lookup.cancelReason, 'disconnect_timeout');
  assert.equal('verdict' in lookup, false, 'cancellation never fabricates a verdict');
  // A late checker result cannot revive the round.
  assert.equal(settleRaw(round, pending.checkId, 'correct').status, 'none');
  assert.equal(round.snapshot().outcome, 'abandoned');
  clock.advance(120_000);
  assert.equal(round.snapshot().outcome, 'abandoned');
});

test('lookup is owner-scoped and reports pending, completed and cancelled states', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  const { checkId } = admit(round, PANELS[0].panelId, { edit: 'correct' });
  const owner = round.lookupCheck({ checkId, participantId: PROGRAMMER, panelId: PANELS[0].panelId });
  assert.equal(owner.status, 'pending');
  assert.equal(round.lookupCheck({ checkId, participantId: 'other-participant', panelId: PANELS[0].panelId }), null);
  assert.equal(round.lookupCheck({ checkId, participantId: PROGRAMMER, panelId: PANELS[1].panelId }), null);
  assert.equal(round.lookupCheck({ checkId: 'never-accepted', participantId: PROGRAMMER, panelId: PANELS[0].panelId }), null);

  const settled = settle(round, checkId, 'correct');
  const completed = round.lookupCheck({ checkId, participantId: PROGRAMMER, panelId: PANELS[0].panelId });
  assert.equal(completed.status, 'completed');
  assert.deepEqual(completed.verdict, settled.verdict);
  // A repeated lookup never re-runs or mutates anything.
  assert.deepEqual(round.lookupCheck({ checkId, participantId: PROGRAMMER, panelId: PANELS[0].panelId }).verdict, settled.verdict);
  assert.equal(round.snapshot().chancesLeft, 3);
});

test('selection is a zoom state and only round panels are selectable', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  assert.equal(round.snapshot().selectedPanelId, null);
  round.selectPanel(PANELS[1].panelId);
  assert.equal(round.snapshot().selectedPanelId, PANELS[1].panelId);
  round.selectPanel(null);
  assert.equal(round.snapshot().selectedPanelId, null);
  assert.throws(() => round.selectPanel('java-p20-a'), (error) => error.message === 'unknown_panel');
});

test('aggregate results exist only after a terminal round', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  assert.equal(round.aggregate(), null);
  clock.advance(60_000);
  const aggregate = round.snapshot();
  assert.equal(aggregate.outcome, 'detonated');
  const result = round.aggregate();
  assert.equal(result.outcome, 'detonated');
  assert.equal(result.outcomeReason, 'time_expired');
  assert.deepEqual(result.panels.map((panel) => panel.manualId), ['P01-A', 'P02-A', 'P03-A']);
  assert.equal(JSON.stringify(result).includes('referenceEdits'), false);
});

test('an exhausted ledger rejects new admissions before any effect', () => {
  const clock = makeClock();
  const round = makeRound(clock, { maxChecks: 1 });
  const first = admit(round, PANELS[0].panelId, { edit: 'first' });
  settle(round, first.checkId, 'unsupported_edit');
  assert.throws(
    () => admit(round, PANELS[1].panelId, { edit: 'second' }),
    (error) => error instanceof RoundError && error.message === 'check_ledger_full',
  );
  assert.equal(round.snapshot().chancesLeft, 3);
  assert.equal(round.snapshot().panels[1].state, 'active');
});

test('only one check runs per round and a paused round rejects new checks', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  const running = admit(round, PANELS[0].panelId, { edit: 'first' });
  assert.throws(() => admit(round, PANELS[1].panelId, { edit: 'second' }), (error) => error.code === 'check_busy');
  settle(round, running.checkId, 'incorrect');
  round.pauseManually();
  assert.throws(() => admit(round, PANELS[2].panelId, { edit: 'third' }), (error) => error.code === 'round_paused');
  round.resumeManually();
  assert.equal(admit(round, PANELS[2].panelId, { edit: 'third' }).result.kind, 'accepted');
});

test('an unpaused round only advances through sampled time', () => {
  const clock = makeClock();
  const round = makeRound(clock);
  assert.equal(round.snapshot().remainingMs, 60_000);
  clock.advance(250);
  assert.equal(round.snapshot().remainingMs, 59_750, 'remaining time is milliseconds, not a client countdown');
});
