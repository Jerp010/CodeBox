/**
 * Alt+C4 Phase 4 socket tests: three-panel rounds, server-owned time and chances,
 * panel progress, accepted-check deduplication, private status reconciliation,
 * pause/recovery ordering, terminal results and manual replay.
 *
 * A controllable monotonic clock is injected into the backend so deadline and
 * disconnect ordering is exact instead of timing-dependent.
 *
 * Build first: npm run altc4:server:build
 * Run: node --test tests/altc4/round.network.test.cjs
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const WebSocket = require('ws');

const REQUEST_TIMEOUT_MS = 4000;
const { puzzles } = require('../../dist-server/games/altc4/data/puzzles.js');

// Fake monotonic clock shared by the registry and the tests.
function makeClock(start = 5000) {
  let value = start;
  return {
    now: () => value,
    advance(ms) { value += ms; },
  };
}

async function startBackend(t, options = {}) {
  const { createServer } = require('../../server/index.js');
  const clock = options.clock || makeClock();
  const server = createServer({ clock: clock.now, tickMs: options.tickMs || 50, recoveryMs: options.recoveryMs });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  const ctx = {
    clock,
    url: `ws://127.0.0.1:${port}/ws`,
    clients: new Set(),
    connect() {
      const client = new Client(this.url);
      this.clients.add(client);
      return client;
    },
    async close() {
      await Promise.all([...this.clients].map((client) => client.close()));
      await new Promise((resolve) => server.close(resolve));
    },
  };
  t.after(() => ctx.close());
  return ctx;
}

class Client {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.pending = new Map();
    this.broadcasts = [];
    this.roomId = '';
    this.roundNo = 0;
    this.opened = new Promise((resolve, reject) => {
      this.ws.once('open', resolve);
      this.ws.once('error', reject);
    });
    this.ws.on('message', (data) => this._onMessage(data));
  }

  _onMessage(data) {
    let message;
    try { message = JSON.parse(String(data)); } catch { return; }
    const requestId = message?.payload?.requestId;
    if (requestId && this.pending.has(requestId)) {
      const entry = this.pending.get(requestId);
      this.pending.delete(requestId);
      clearTimeout(entry.timer);
      entry.resolve(message);
      return;
    }
    this.broadcasts.push(message);
  }

  async send(type, payload = {}, options = {}) {
    await this.opened;
    const id = options.id || crypto.randomUUID();
    const envelope = {
      v: 1,
      id,
      type,
      roomId: options.roomId !== undefined ? options.roomId : this.roomId,
      roundNo: options.roundNo !== undefined ? options.roundNo : this.roundNo,
      payload,
    };
    const response = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`timed out waiting for ${type} (${id})`));
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(id, { resolve, reject, timer });
    });
    this.ws.send(JSON.stringify(envelope));
    return response;
  }

  request(type, payload, options) {
    return this.send(type, payload, options);
  }

  // Wait for a broadcast matching `match`. An already-received match counts, so a
  // reply that races its own broadcast cannot lose the event; the predicates in
  // these tests match unique state, so an older message never satisfies them.
  waitBroadcast(match, timeoutMs = REQUEST_TIMEOUT_MS) {
    const existing = this.broadcasts.findLast(match);
    if (existing) return Promise.resolve(existing);
    const start = this.broadcasts.length;
    return new Promise((resolve, reject) => {
      const timer = setInterval(() => {
        const found = this.broadcasts.slice(start).find(match);
        if (found) {
          clearInterval(timer);
          clearTimeout(timeout);
          resolve(found);
        }
      }, 10);
      const timeout = setTimeout(() => {
        clearInterval(timer);
        reject(new Error('timed out waiting for broadcast'));
      }, timeoutMs);
    });
  }

  latest(match) {
    return this.broadcasts.findLast(match) || null;
  }

  async close() {
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error('socket closed'));
    }
    this.pending.clear();
    if (this.ws.readyState === WebSocket.CLOSED) return;
    await new Promise((resolve) => {
      this.ws.once('close', resolve);
      this.ws.close();
    });
  }
}

function panelById(panelId) {
  const panel = puzzles.find((candidate) => candidate.panelId === panelId);
  assert.ok(panel, `unknown panel ${panelId}`);
  return panel;
}

function supportedAlternative(panel) {
  const reference = panel.referenceEdits.edit;
  const grammar = panel.slots[0].grammar;
  const choices = grammar === 'expression'
    ? ['10000', '0', 'n + 1', 'i + 1']
    : (grammar === 'arithmeticOperator' ? ['+', '-', '*'] : ['==', '!=', '<', '<=', '>', '>=']).filter((choice) => choice !== reference);
  // Any supported edit that is not the reference text is enough to spend one chance;
  // the checker's verdict itself is covered by the checker and round unit tests.
  return choices[0];
}

async function prepareRoom(ctx, language = 'java', panelCount = 3) {
  const host = ctx.connect();
  const created = await host.request('create_room', { displayName: 'Host' });
  assert.equal(created.type, 'room_created', JSON.stringify(created.payload));
  host.roomId = created.payload.roomId;

  const players = [];
  for (const name of ['Player One', 'Player Two']) {
    const player = ctx.connect();
    const joined = await player.request('join', { joinCode: created.payload.joinCode, displayName: name });
    assert.equal(joined.type, 'joined', JSON.stringify(joined.payload));
    player.roomId = created.payload.roomId;
    player.participantId = joined.payload.participantId;
    player.resumeToken = joined.payload.resumeToken;
    players.push(player);
  }

  const configured = await host.request('set_config', { language, panelCount });
  assert.ok(configured.type !== 'error', `config failed: ${JSON.stringify(configured.payload)}`);
  for (const player of players) await player.request('set_ready', { ready: true });
  const started = await host.request('start_round', {});
  assert.equal(started.type, 'round_started', JSON.stringify(started.payload));
  const roundNo = started.roundNo;
  for (const client of [host, ...players]) client.roundNo = roundNo;

  const views = [];
  for (const player of players) {
    const message = await player.waitBroadcast((m) => m.type === 'lobby_state' && m.payload?.roleView?.panels?.length > 0);
    views.push(message.payload.roleView);
  }
  const spec = views.find((view) => view.role === 'specHolder');
  const programmer = views.find((view) => view.role === 'programmer');
  assert.ok(spec && programmer, 'both private roles must receive a projection');
  const specClient = players[views.indexOf(spec)];
  const programmerClient = players[views.indexOf(programmer)];
  return { host, specClient, programmerClient, spec, programmer, roundNo, started };
}

function submitCorrect(client, panel, checkId = crypto.randomUUID(), roundNo = client.roundNo) {
  return client.request(
    'submit_check',
    { panelId: panel.panelId, checkId, edits: { edit: panel.referenceEdits.edit } },
    { roundNo },
  );
}

test('release settings accept 3–5 panels and reject 2', async (t) => {
  const ctx = await startBackend(t);
  const host = ctx.connect();
  const created = await host.request('create_room', { displayName: 'Host' });
  host.roomId = created.payload.roomId;
  for (const count of [3, 4, 5]) {
    const ok = await host.request('set_config', { panelCount: count });
    assert.notEqual(ok.type, 'error', `panelCount ${count} should be accepted`);
    assert.equal(ok.payload.config.panelCount, count);
  }
  const rejected = await host.request('set_config', { panelCount: 2 });
  assert.equal(rejected.type, 'error');
  assert.equal(rejected.payload.code, 'bad_request');
});

test('a three-panel round exposes manual IDs, the whole manual and server time', async (t) => {
  const ctx = await startBackend(t);
  const room = await prepareRoom(ctx, 'java', 3);
  const state = room.started.payload.lobbyState.round;
  assert.equal(state.roundNo, room.roundNo);
  assert.equal(state.chancesLeft, 3);
  assert.equal(state.panels.length, 3);
  assert.ok(state.remainingMs > 0 && state.remainingMs <= 300_000, `unexpected remainingMs ${state.remainingMs}`);
  assert.ok(state.panels.every((panel) => panel.state === 'active'));
  // Manual IDs are short and derived; full panel IDs are preserved.
  for (const panel of state.panels) {
    assert.match(panel.manualId, /^P\d{2}-[AB]$/);
    assert.match(panel.panelId, /^java-p\d{2}-[ab]$/);
  }
  assert.ok(Number.isInteger(room.started.payload.lobbyState.snapshotRevision));

  // The Spec Holder can browse all 40 safe manual entries for the language.
  assert.equal(room.spec.manualEntries.length, 40);
  for (const entry of room.spec.manualEntries) {
    assert.ok(entry.brief && entry.checklist.length);
    assert.equal('template' in entry, false);
    assert.equal('referenceEdits' in entry, false);
  }
  assert.equal(JSON.stringify(room.spec).includes('referenceEdits'), false);

  // The host gets public metadata only.
  const hostView = room.started.payload.roleView;
  assert.deepEqual(hostView.panels.map((panel) => panel.panelId), state.panels.map((panel) => panel.panelId));
  for (const panel of hostView.panels) {
    assert.equal('brief' in panel, false);
    assert.equal('template' in panel, false);
  }
  assert.equal('manualEntries' in hostView, false);
});

test('solving all three panels defuses once, shows results and replays to the lobby', async (t) => {
  const ctx = await startBackend(t);
  const room = await prepareRoom(ctx, 'java', 3);
  const panels = room.spec.panels.map((panel) => panelById(panel.panelId));

  const ended = room.host.waitBroadcast((m) => m.type === 'round_ended' && m.payload?.lobbyState?.round?.outcome);
  let progressBroadcasts = 0;
  for (const panel of panels) {
    const reply = await submitCorrect(room.programmerClient, panel);
    assert.equal(reply.type, 'check_result', JSON.stringify(reply.payload));
    assert.equal(reply.payload.category, 'correct');
    assert.equal(reply.payload.chanceConsumed, false);
    const update = await room.host.waitBroadcast(
      (m) => m.type === 'panel_update' && m.payload?.lobbyState?.round?.panels.some((p) => p.panelId === panel.panelId && p.state === 'solved'),
    );
    progressBroadcasts += 1;
    assert.ok(update.payload.lobbyState.round.snapshotRevision === undefined);
  }
  assert.equal(progressBroadcasts, 3);

  const terminal = await ended;
  const round = terminal.payload.lobbyState.round;
  assert.equal(round.outcome, 'defused');
  assert.equal(round.outcomeReason, 'all_solved');
  assert.ok(round.remainingMs > 0, 'defusal happens before expiry');
  assert.ok(round.panels.every((panel) => panel.state === 'solved'));

  // Await each recipient's terminal broadcast before reading its contents.
  const programmerTerminal = await room.programmerClient.waitBroadcast((m) => m.type === 'round_ended');
  assert.equal(room.programmerClient.broadcasts.filter((m) => m.type === 'round_ended').length, 1);
  assert.equal(terminal.payload.lobbyState.phase, 'results');

  // Player role views explain the original bugs; the host receives aggregates only.
  const programmerView = programmerTerminal.payload.roleView;
  assert.equal(programmerView.results.outcome, 'defused');
  assert.equal(programmerView.results.explanations.length, 3);
  assert.ok(programmerView.results.explanations.every((entry) => entry.explanation.length > 0));
  const hostView = terminal.payload.roleView;
  assert.equal(hostView.results.outcome, 'defused');
  assert.equal('explanations' in hostView.results, false);
  assert.equal(JSON.stringify(hostView.results).includes('referenceEdits'), false);

  // Manual return to the lobby resets readiness but keeps the room and history.
  const lobby = await room.host.request('return_to_lobby', {}, { roundNo: room.roundNo });
  assert.notEqual(lobby.type, 'error', JSON.stringify(lobby.payload));
  assert.equal(lobby.payload.phase, 'lobby');
  assert.equal(lobby.payload.round, null);
  assert.equal(lobby.payload.canStart, false, 'players must mark ready again');
  for (const client of [room.host, room.specClient, room.programmerClient]) client.roundNo = 0;

  // A round that has already ended cannot accept mutations.
  const late = await submitCorrect(room.programmerClient, panels[0], crypto.randomUUID(), room.roundNo);
  assert.equal(late.type, 'error');
  assert.ok(['round_terminal', 'stale_round', 'bad_request'].includes(late.payload.code), JSON.stringify(late.payload));

  // A new round starts from the lobby with the next round number.
  for (const player of [room.specClient, room.programmerClient]) {
    await player.request('set_ready', { ready: true }, { roundNo: 0 });
  }
  const next = await room.host.request('start_round', {}, { roundNo: 0 });
  assert.equal(next.type, 'round_started', JSON.stringify(next.payload));
  assert.equal(next.roundNo, room.roundNo + 1);
});

test('one shared chance is spent per checked wrong answer and exhaustion detonates', async (t) => {
  const ctx = await startBackend(t);
  const room = await prepareRoom(ctx, 'java', 3);
  const panel = panelById(room.spec.panels[0].panelId);
  const ends = room.host.waitBroadcast((m) => m.type === 'round_ended' && m.payload?.lobbyState?.round?.outcome);

  const wrongEdit = supportedAlternative(panel);
  const first = await room.programmerClient.request(
    'submit_check',
    { panelId: panel.panelId, checkId: crypto.randomUUID(), edits: { edit: wrongEdit } },
    { roundNo: room.roundNo },
  );
  assert.equal(first.payload.category, 'incorrect');
  assert.equal(first.payload.chanceConsumed, true);
  const afterOne = await room.host.waitBroadcast((m) => m.type === 'panel_update' && m.payload?.lobbyState?.round?.chancesLeft === 2);
  assert.equal(afterOne.payload.lobbyState.round.chancesLeft, 2);

  // Unsupported edits cost nothing even when they are checked.
  const unsupported = await room.programmerClient.request(
    'submit_check',
    { panelId: panel.panelId, checkId: crypto.randomUUID(), edits: { edit: 'values[0]' } },
    { roundNo: room.roundNo },
  );
  assert.equal(unsupported.payload.category, 'unsupported_edit');
  assert.equal(unsupported.payload.chanceConsumed, false);

  for (let i = 0; i < 2; i += 1) {
    await room.programmerClient.request(
      'submit_check',
      { panelId: panel.panelId, checkId: crypto.randomUUID(), edits: { edit: wrongEdit } },
      { roundNo: room.roundNo },
    );
  }
  const terminal = await ends;
  assert.equal(terminal.payload.lobbyState.round.outcome, 'detonated');
  assert.equal(terminal.payload.lobbyState.round.outcomeReason, 'chances_exhausted');
  assert.equal(terminal.payload.lobbyState.round.chancesLeft, 0);
});

test('an accepted check survives snapshot revisions and panel selection', async (t) => {
  const ctx = await startBackend(t);
  const room = await prepareRoom(ctx, 'java', 3);
  const panel = panelById(room.spec.panels[0].panelId);
  const checkId = crypto.randomUUID();

  // Selection is a zoom only; it must not invalidate an accepted check.
  const selected = await room.programmerClient.request('select_panel', { panelId: panel.panelId }, { roundNo: room.roundNo });
  assert.notEqual(selected.type, 'error', JSON.stringify(selected.payload));
  assert.equal(selected.payload.round.selectedPanelId, panel.panelId);
  const closed = await room.programmerClient.request('select_panel', { panelId: null }, { roundNo: room.roundNo });
  assert.equal(closed.payload.round.selectedPanelId, null);

  const reply = await submitCorrect(room.programmerClient, panel, checkId);
  assert.equal(reply.type, 'check_result');

  // Public revisions keep moving; the stored verdict still answers a same-ID retry.
  const revisionBefore = closed.payload.snapshotRevision;
  await room.host.waitBroadcast((m) => m.type === 'panel_update' && m.payload?.lobbyState?.snapshotRevision > revisionBefore);
  const replay = await submitCorrect(room.programmerClient, panel, checkId);
  assert.equal(replay.type, 'check_result');
  assert.equal(replay.payload.category, 'correct');
  assert.equal(replay.payload.chanceConsumed, false);
});

test('get_check_status reconciles privately and never re-evaluates or re-spends', async (t) => {
  const ctx = await startBackend(t);
  const room = await prepareRoom(ctx, 'java', 3);
  const panel = panelById(room.spec.panels[0].panelId);
  const checkId = crypto.randomUUID();
  const wrong = await room.programmerClient.request(
    'submit_check',
    { panelId: panel.panelId, checkId, edits: { edit: supportedAlternative(panel) } },
    { roundNo: room.roundNo },
  );
  assert.equal(wrong.payload.chanceConsumed, true);

  const status = await room.programmerClient.request(
    'get_check_status',
    { checkRoundNo: room.roundNo, panelId: panel.panelId, checkId },
    { roundNo: room.roundNo },
  );
  assert.notEqual(status.type, 'error', JSON.stringify(status.payload));
  assert.equal(status.payload.status, 'completed');
  assert.equal(status.payload.verdict.category, 'incorrect');
  assert.equal(status.payload.verdict.chanceConsumed, true);
  assert.equal(status.payload.checkRoundNo, room.roundNo);
  assert.ok(status.payload.lobbyState, 'the reply carries the authoritative lobby state');
  assert.equal('referenceEdits' in status.payload, false);

  // A repeated lookup never applies a second effect.
  const again = await room.programmerClient.request(
    'get_check_status',
    { checkRoundNo: room.roundNo, panelId: panel.panelId, checkId },
    { roundNo: room.roundNo },
  );
  assert.deepEqual(again.payload.verdict, status.payload.verdict);
  const state = await room.programmerClient.request('heartbeat', {}, { roundNo: room.roundNo });
  assert.equal(state.type, 'heartbeat_ack');

  // Privacy: another participant's lookup reads as not_found, not a verdict.
  const foreign = await room.specClient.request(
    'get_check_status',
    { checkRoundNo: room.roundNo, panelId: panel.panelId, checkId },
    { roundNo: room.roundNo },
  );
  assert.equal(foreign.payload.status, 'not_found');
  assert.equal('verdict' in foreign.payload, false);

  // Unknown checks and unretained rounds are distinct answers.
  const missing = await room.programmerClient.request(
    'get_check_status',
    { checkRoundNo: room.roundNo, panelId: panel.panelId, checkId: crypto.randomUUID() },
    { roundNo: room.roundNo },
  );
  assert.equal(missing.payload.status, 'not_found');
  const unavailable = await room.programmerClient.request(
    'get_check_status',
    { checkRoundNo: 99, panelId: panel.panelId, checkId },
    { roundNo: room.roundNo },
  );
  assert.equal(unavailable.payload.status, 'unavailable');

  // Changed content under an accepted ID is rejected, not re-checked.
  const conflict = await room.programmerClient.request(
    'submit_check',
    { panelId: panel.panelId, checkId, edits: { edit: '0' } },
    { roundNo: room.roundNo },
  );
  assert.equal(conflict.type, 'error');
  assert.equal(conflict.payload.code, 'bad_request');
  assert.equal(conflict.payload.message, 'check_id_conflict');

  // The lookup still answers after the round ends and the room returns to the lobby.
  // This test has already used most of the per-socket rate window.
  await new Promise((resolve) => setTimeout(resolve, 1100));
  const outcome = room.host.waitBroadcast((m) => m.type === 'round_ended');
  ctx.clock.advance(300_000);
  await outcome;
  for (const client of [room.host, room.specClient, room.programmerClient]) client.roundNo = room.roundNo;
  const afterTerminal = await room.programmerClient.request(
    'get_check_status',
    { checkRoundNo: room.roundNo, panelId: panel.panelId, checkId },
    { roundNo: room.roundNo },
  );
  assert.equal(afterTerminal.payload.status, 'completed');
  const backToLobby = await room.host.request('return_to_lobby', {}, { roundNo: room.roundNo });
  assert.notEqual(backToLobby.type, 'error', JSON.stringify(backToLobby.payload));
  const afterReplay = await room.programmerClient.request(
    'get_check_status',
    { checkRoundNo: room.roundNo, panelId: panel.panelId, checkId },
    { roundNo: 0 },
  );
  assert.equal(afterReplay.payload.status, 'completed', `the retained ledger answers back in the lobby: ${JSON.stringify(afterReplay.payload)}`);
});

test('a disconnect freezes positive time and recovery expiry abandons once', async (t) => {
  const ctx = await startBackend(t, { recoveryMs: 45_000 });
  const room = await prepareRoom(ctx, 'java', 3);
  const panel = panelById(room.spec.panels[0].panelId);

  const paused = room.host.waitBroadcast((m) => m.type === 'round_paused' && m.payload?.lobbyState?.round?.paused);
  await room.programmerClient.close();
  const pausedMessage = await paused;
  const frozen = pausedMessage.payload.lobbyState.round;
  assert.equal(frozen.paused, true);
  assert.equal(frozen.manualPaused, false);
  assert.ok(frozen.remainingMs > 0, 'the positive remaining time is frozen');
  assert.equal(frozen.recoveryRemainingMs, 45_000);
  assert.equal(frozen.disconnectedParticipantIds.length, 1);

  // Time does not move while the round is frozen.
  ctx.clock.advance(10_000);
  const revisionBefore = pausedMessage.payload.lobbyState.snapshotRevision;
  const resumedClient = ctx.connect();
  const resumed = await resumedClient.request('resume', { resumeToken: room.programmerClient.resumeToken });
  assert.equal(resumed.type, 'resumed', JSON.stringify(resumed.payload));
  assert.equal(resumed.payload.lobbyState.round.remainingMs, frozen.remainingMs);
  assert.equal(resumed.payload.lobbyState.snapshotRevision > revisionBefore, true);
  resumedClient.roomId = room.host.roomId;
  resumedClient.roundNo = room.roundNo;
  assert.equal(resumed.payload.lobbyState.round.paused, false, 'everyone is back, so play resumes');

  // A check accepted after resume still works.
  const check = await submitCorrect(resumedClient, panel);
  assert.equal(check.payload.category, 'correct');
});

test('recovery expiry abandons the round and late results cannot revive it', async (t) => {
  const ctx = await startBackend(t, { recoveryMs: 5_000 });
  const room = await prepareRoom(ctx, 'java', 3);
  const panel = panelById(room.spec.panels[0].panelId);
  const ended = room.host.waitBroadcast((m) => m.type === 'round_ended' && m.payload?.lobbyState?.round?.outcome);
  await room.specClient.close();
  await room.host.waitBroadcast((m) => m.type === 'round_paused');
  ctx.clock.advance(5_000);
  const terminal = await ended;
  assert.equal(terminal.payload.lobbyState.round.outcome, 'abandoned');
  assert.equal(terminal.payload.lobbyState.round.outcomeReason, 'disconnect_timeout');
  assert.equal(terminal.payload.lobbyState.round.chancesLeft, 3, 'abandonment costs no chance');

  const late = await submitCorrect(room.programmerClient, panel);
  assert.equal(late.type, 'error');
  assert.equal(late.payload.code, 'round_terminal');
  assert.equal(room.programmerClient.latest((m) => m.type === 'round_ended').payload.lobbyState.round.outcome, 'abandoned');
});

test('manual pause takes precedence and survives a reconnection', async (t) => {
  const ctx = await startBackend(t);
  const room = await prepareRoom(ctx, 'java', 3);
  const panel = panelById(room.spec.panels[0].panelId);

  const paused = room.host.waitBroadcast((m) => m.type === 'round_paused' && m.payload?.lobbyState?.round?.manualPaused);
  const pauseReply = await room.host.request('pause', {}, { roundNo: room.roundNo });
  assert.notEqual(pauseReply.type, 'error', JSON.stringify(pauseReply.payload));
  const pausedState = (await paused).payload.lobbyState.round;
  assert.equal(pausedState.manualPaused, true);
  assert.ok(pausedState.remainingMs > 0);
  assert.equal(pausedState.recoveryRemainingMs, null);

  // New checks are rejected while paused.
  const blocked = await submitCorrect(room.programmerClient, panel);
  assert.equal(blocked.type, 'error');
  assert.equal(blocked.payload.code, 'round_paused');

  // Manual pause survives the programmer's reconnection.
  await room.programmerClient.close();
  const replacement = ctx.connect();
  const resumed = await replacement.request('resume', { resumeToken: room.programmerClient.resumeToken });
  assert.equal(resumed.payload.lobbyState.round.paused, true);
  assert.equal(resumed.payload.lobbyState.round.manualPaused, true);
  replacement.roomId = room.host.roomId;
  replacement.roundNo = room.roundNo;

  const resumedBroadcast = room.host.waitBroadcast((m) => m.type === 'round_resumed');
  const resumeReply = await room.host.request('resume_round', {}, { roundNo: room.roundNo });
  assert.notEqual(resumeReply.type, 'error', JSON.stringify(resumeReply.payload));
  assert.equal((await resumedBroadcast).payload.lobbyState.round.paused, false);

  const check = await submitCorrect(replacement, panel);
  assert.equal(check.payload.category, 'correct');
});

test('round_resumed is published only on a real pause-to-running transition', async (t) => {
  const ctx = await startBackend(t);
  const room = await prepareRoom(ctx, 'java', 3);
  const resumedCount = () => room.host.broadcasts.filter((m) => m.type === 'round_resumed').length;

  // Resuming a round that is already running is a no-op transition.
  const whileRunning = await room.host.request('resume_round', {}, { roundNo: room.roundNo });
  assert.notEqual(whileRunning.type, 'error', JSON.stringify(whileRunning.payload));
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(resumedCount(), 0, 'resuming a running round emits no round_resumed');

  const paused = room.host.waitBroadcast((m) => m.type === 'round_paused');
  await room.host.request('pause', {}, { roundNo: room.roundNo });
  await paused;

  const resumedBroadcast = room.host.waitBroadcast((m) => m.type === 'round_resumed');
  await room.host.request('resume_round', {}, { roundNo: room.roundNo });
  await resumedBroadcast;
  assert.equal(resumedCount(), 1);

  // Repeating the resume after the genuine restart must not publish again.
  const repeated = await room.host.request('resume_round', {}, { roundNo: room.roundNo });
  assert.notEqual(repeated.type, 'error', JSON.stringify(repeated.payload));
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(resumedCount(), 1, 'a repeated resume emits no extra round_resumed');
  assert.equal(room.host.latest((m) => m.type === 'round_resumed').payload.lobbyState.round.paused, false);
});

test('an immediate return to the lobby still delivers the terminal events', async (t) => {
  // The tick loop never fires during this test, so only the return path can
  // publish `round_ended` and drain private settlements.
  const ctx = await startBackend(t, { tickMs: 60_000 });
  const room = await prepareRoom(ctx, 'java', 3);
  for (const panel of room.spec.panels.map((entry) => panelById(entry.panelId))) {
    const reply = await submitCorrect(room.programmerClient, panel);
    assert.equal(reply.type, 'check_result', JSON.stringify(reply.payload));
  }

  const hostEnded = room.host.waitBroadcast((m) => m.type === 'round_ended');
  const programmerEnded = room.programmerClient.waitBroadcast((m) => m.type === 'round_ended');
  const specEnded = room.specClient.waitBroadcast((m) => m.type === 'round_ended');
  const lobby = await room.host.request('return_to_lobby', {}, { roundNo: room.roundNo });
  assert.equal(lobby.type, 'lobby_state', JSON.stringify(lobby.payload));
  assert.equal(lobby.payload.phase, 'lobby');

  const [host, programmer, spec] = await Promise.all([hostEnded, programmerEnded, specEnded]);
  for (const message of [host, programmer, spec]) {
    assert.equal(message.payload.lobbyState.round.outcome, 'defused');
    assert.equal(message.payload.lobbyState.phase, 'results');
  }
  // Exactly one terminal event reached the host, and role privacy still holds.
  assert.equal(room.host.broadcasts.filter((m) => m.type === 'round_ended').length, 1);
  assert.equal('explanations' in host.payload.roleView.results, false);
  assert.equal(programmer.payload.roleView.results.explanations.length, 3);
  assert.equal(spec.payload.roleView.results.explanations.length, 3);
});

test('a settled verdict survives replay into the next round', async (t) => {
  const ctx = await startBackend(t);
  const room = await prepareRoom(ctx, 'java', 3);
  const panel = panelById(room.spec.panels[0].panelId);
  const checkId = crypto.randomUUID();
  const wrongEdit = supportedAlternative(panel);

  const wrong = await room.programmerClient.request(
    'submit_check',
    { panelId: panel.panelId, checkId, edits: { edit: wrongEdit } },
    { roundNo: room.roundNo },
  );
  assert.equal(wrong.payload.category, 'incorrect');
  assert.equal(wrong.payload.chanceConsumed, true);

  // End round 1 by expiry so the ledger moves to the results phase.
  const ended = room.host.waitBroadcast((m) => m.type === 'round_ended' && m.payload?.lobbyState?.round?.roundNo === room.roundNo);
  ctx.clock.advance(300_000);
  await ended;

  // A replay of the accepted logical ID still answers after the round ended and
  // must not alter progress or chances.
  const replay = await room.programmerClient.request(
    'submit_check',
    { panelId: panel.panelId, checkId, edits: { edit: wrongEdit } },
    { roundNo: room.roundNo },
  );
  assert.equal(replay.type, 'check_result', JSON.stringify(replay.payload));
  assert.equal(replay.payload.category, 'incorrect');
  assert.equal(replay.payload.chanceConsumed, true, 'the replay describes the original effect');

  const status = await room.programmerClient.request(
    'get_check_status',
    { checkRoundNo: room.roundNo, panelId: panel.panelId, checkId },
    { roundNo: room.roundNo },
  );
  assert.equal(status.payload.status, 'completed');
  assert.equal(status.payload.lobbyState.round.chancesLeft, 2, 'a replay spends nothing further');
  assert.equal(status.payload.lobbyState.phase, 'results');

  // Changed content under the same logical ID is still a conflict in results.
  const conflict = await room.programmerClient.request(
    'submit_check',
    { panelId: panel.panelId, checkId, edits: { edit: '0' } },
    { roundNo: room.roundNo },
  );
  assert.equal(conflict.type, 'error');
  assert.equal(conflict.payload.message, 'check_id_conflict');

  // Return to the lobby and start round 2; the round-1 ledger must survive the
  // replay even though the live round was cleared.
  await room.host.request('return_to_lobby', {}, { roundNo: room.roundNo });
  for (const client of [room.host, room.specClient, room.programmerClient]) client.roundNo = 0;
  for (const client of [room.specClient, room.programmerClient]) {
    await client.request('set_ready', { ready: true }, { roundNo: 0 });
  }
  const second = await room.host.request('start_round', {}, { roundNo: 0 });
  assert.equal(second.type, 'round_started', JSON.stringify(second.payload));
  assert.equal(second.roundNo, room.roundNo + 1);
  for (const client of [room.host, room.specClient, room.programmerClient]) client.roundNo = second.roundNo;

  const previous = await room.programmerClient.request(
    'get_check_status',
    { checkRoundNo: room.roundNo, panelId: panel.panelId, checkId },
    { roundNo: second.roundNo },
  );
  assert.equal(previous.payload.status, 'completed', `round 1 ledger lost: ${JSON.stringify(previous.payload)}`);
  assert.equal(previous.payload.verdict.category, 'incorrect');
  assert.equal(previous.payload.verdict.chanceConsumed, true);

  // Only the current and immediately previous round are retained.
  await new Promise((resolve) => setTimeout(resolve, 1100));
  const secondEnded = room.host.waitBroadcast((m) => m.type === 'round_ended' && m.payload?.lobbyState?.round?.roundNo === second.roundNo);
  ctx.clock.advance(300_000);
  await secondEnded;
  await room.host.request('return_to_lobby', {}, { roundNo: second.roundNo });
  for (const client of [room.host, room.specClient, room.programmerClient]) client.roundNo = 0;
  for (const client of [room.specClient, room.programmerClient]) {
    await client.request('set_ready', { ready: true }, { roundNo: 0 });
  }
  const third = await room.host.request('start_round', {}, { roundNo: 0 });
  assert.equal(third.type, 'round_started', JSON.stringify(third.payload));
  room.programmerClient.roundNo = third.roundNo;
  const dropped = await room.programmerClient.request(
    'get_check_status',
    { checkRoundNo: room.roundNo, panelId: panel.panelId, checkId },
    { roundNo: third.roundNo },
  );
  assert.equal(dropped.payload.status, 'unavailable', 'storage stays bounded to two rounds');
});

test('the first read at the deadline reports the results phase', async (t) => {
  // Slow ticks so the first observation of expiry is this request.
  const ctx = await startBackend(t, { tickMs: 60_000 });
  const room = await prepareRoom(ctx, 'java', 3);
  ctx.clock.advance(300_000);
  const status = await room.programmerClient.request(
    'get_check_status',
    { checkRoundNo: room.roundNo, panelId: room.spec.panels[0].panelId, checkId: crypto.randomUUID() },
    { roundNo: room.roundNo },
  );
  assert.equal(status.type, 'check_status', JSON.stringify(status.payload));
  // The one sampled snapshot drives both the phase and the published outcome.
  assert.equal(status.payload.lobbyState.phase, 'results');
  assert.equal(status.payload.lobbyState.round.outcome, 'detonated');
  assert.equal(status.payload.lobbyState.round.outcomeReason, 'time_expired');
  assert.equal(status.payload.lobbyState.round.remainingMs, 0);
});

test('swap_roles is host-only in the lobby and resets readiness', async (t) => {
  const ctx = await startBackend(t);
  const host = ctx.connect();
  const created = await host.request('create_room', { displayName: 'Host' });
  host.roomId = created.payload.roomId;
  const players = [];
  for (const name of ['One', 'Two']) {
    const player = ctx.connect();
    const joined = await player.request('join', { joinCode: created.payload.joinCode, displayName: name });
    player.roomId = created.payload.roomId;
    players.push(player);
    await player.request('set_ready', { ready: true });
  }
  const before = (await host.request('heartbeat', {})).payload;
  assert.ok(before);

  const nonHost = await players[0].request('swap_roles', {});
  assert.equal(nonHost.type, 'error');
  assert.equal(nonHost.payload.code, 'wrong_role');

  const swapped = await host.request('swap_roles', {});
  assert.notEqual(swapped.type, 'error', JSON.stringify(swapped.payload));
  const roles = swapped.payload.participants.filter((p) => p.slot === 'player').map((p) => p.role).sort();
  assert.deepEqual(roles, ['programmer', 'specHolder']);
  assert.equal(swapped.payload.participants.filter((p) => p.slot === 'player').every((p) => !p.ready), true);
  assert.equal(swapped.payload.canStart, false);
});
