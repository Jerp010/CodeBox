/**
 * Alt+C4 lifecycle socket tests: lost resume replies, bounded credential
 * replay, seat/room retirement, explicit departure, host/Spec recovery,
 * buffered checks across pause, cleanup racing a late checker callback, and
 * real rounds in every language at 3, 4 and 5 panels.
 *
 * Build first: npm run altc4:server:build
 * Run: node --test tests/altc4/lifecycle.network.test.cjs
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const WebSocket = require('ws');

const REQUEST_TIMEOUT_MS = 4000;
const { puzzles } = require('../../dist-server/games/altc4/data/puzzles.js');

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
  const server = createServer({
    clock: clock.now,
    tickMs: options.tickMs || 50,
    recoveryMs: options.recoveryMs,
    resumeReplayMs: options.resumeReplayMs,
    seatRetentionMs: options.seatRetentionMs,
    checkGate: options.checkGate,
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  const ctx = {
    clock,
    url: `ws://127.0.0.1:${port}/ws`,
    httpUrl: `http://127.0.0.1:${port}`,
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

  waitBroadcast(match, timeoutMs = REQUEST_TIMEOUT_MS) {
    const existing = this.broadcasts.findLast(match);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const start = this.broadcasts.length;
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

  waitClose(timeoutMs = REQUEST_TIMEOUT_MS) {
    if (this.ws.readyState === WebSocket.CLOSED) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timed out waiting for close')), timeoutMs);
      this.ws.once('close', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  async close() {
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error('socket closed'));
    }
    this.pending.clear();
    if (this.ws.readyState === WebSocket.CLOSED) return;
    const closed = this.waitClose().catch(() => {});
    this.ws.close();
    await closed;
  }
}

async function waitForCheckerAdmission(entered, pending, timeoutMs = REQUEST_TIMEOUT_MS) {
  let timer;
  try {
    await Promise.race([
      entered,
      pending.then(
        () => { throw new Error('submission settled before checker admission'); },
        (error) => { throw new Error('submission failed before checker admission', { cause: error }); },
      ),
      new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('timed out waiting for checker admission')), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function panelById(panelId) {
  return puzzles.find((panel) => panel.panelId === panelId);
}

function assertNoCredential(value, tokens, where) {
  const wire = JSON.stringify(value);
  for (const token of tokens) {
    assert.equal(wire.includes(token), false, `${where} must not expose a resume credential`);
  }
  assert.equal(wire.includes('resumeToken'), false, `${where} must not expose resumeToken`);
}

async function prepareLobby(ctx) {
  const host = ctx.connect();
  const created = await host.request('create_room', { displayName: 'Host' });
  assert.equal(created.type, 'room_created', JSON.stringify(created.payload));
  Object.assign(host, {
    roomId: created.payload.roomId,
    joinCode: created.payload.joinCode,
    participantId: created.payload.participantId,
    resumeToken: created.payload.resumeToken,
  });
  const players = [];
  for (const name of ['Player One', 'Player Two']) {
    const player = ctx.connect();
    const joined = await player.request('join', { joinCode: host.joinCode, displayName: name });
    assert.equal(joined.type, 'joined', JSON.stringify(joined.payload));
    Object.assign(player, {
      roomId: created.payload.roomId,
      participantId: joined.payload.participantId,
      resumeToken: joined.payload.resumeToken,
    });
    players.push(player);
  }
  return { host, players };
}

async function prepareRoom(ctx, language = 'java', panelCount = 3) {
  const host = ctx.connect();
  const created = await host.request('create_room', { displayName: 'Host' });
  assert.equal(created.type, 'room_created', JSON.stringify(created.payload));
  Object.assign(host, {
    roomId: created.payload.roomId,
    joinCode: created.payload.joinCode,
    participantId: created.payload.participantId,
    resumeToken: created.payload.resumeToken,
  });

  const players = [];
  for (const name of ['Player One', 'Player Two']) {
    const player = ctx.connect();
    const joined = await player.request('join', { joinCode: host.joinCode, displayName: name });
    assert.equal(joined.type, 'joined', JSON.stringify(joined.payload));
    Object.assign(player, {
      roomId: created.payload.roomId,
      participantId: joined.payload.participantId,
      resumeToken: joined.payload.resumeToken,
    });
    players.push(player);
  }

  const configured = await host.request('set_config', { language, panelCount });
  assert.notEqual(configured.type, 'error', JSON.stringify(configured.payload));
  for (const player of players) await player.request('set_ready', { ready: true });
  const started = await host.request('start_round', {});
  assert.equal(started.type, 'round_started', JSON.stringify(started.payload));
  const roundNo = started.roundNo;
  for (const client of [host, ...players]) client.roundNo = roundNo;

  const views = [];
  for (const player of players) {
    const message = await player.waitBroadcast(
      (m) => m.type === 'lobby_state' && m.payload?.roleView?.panels?.length > 0,
    );
    views.push(message.payload.roleView);
  }
  const spec = views.find((view) => view.role === 'specHolder');
  const programmer = views.find((view) => view.role === 'programmer');
  assert.ok(spec && programmer, 'both private roles receive a projection');
  const specClient = players[views.indexOf(spec)];
  const programmerClient = players[views.indexOf(programmer)];
  return { host, players, specClient, programmerClient, spec, programmer, roundNo };
}

function submitCorrect(client, panel, checkId = crypto.randomUUID()) {
  return client.request(
    'submit_check',
    { panelId: panel.panelId, checkId, edits: { edit: panel.referenceEdits.edit } },
    { roundNo: client.roundNo },
  );
}

test('a lost resume reply is replayable, bounded, and cannot revoke the newest socket', async (t) => {
  const ctx = await startBackend(t, { resumeReplayMs: 1_000 });
  const host = ctx.connect();
  const created = await host.request('create_room', { displayName: 'Host' });
  assert.equal(created.type, 'room_created', JSON.stringify(created.payload));
  const firstToken = created.payload.resumeToken;
  const participantId = created.payload.participantId;
  const tokens = [firstToken];

  // Replace the original socket, then simulate the reply being lost by never
  // storing the rotated credential.
  const firstReplacement = ctx.connect();
  const rotated = await firstReplacement.request('resume', { resumeToken: firstToken });
  assert.equal(rotated.type, 'resumed', JSON.stringify(rotated.payload));
  assert.equal(rotated.payload.participantId, participantId);
  assert.notEqual(rotated.payload.resumeToken, firstToken);
  const secondToken = rotated.payload.resumeToken;
  tokens.push(secondToken);

  // Retrying the old credential replays the same replacement on another socket
  // instead of rotating again, adding a participant, or losing the seat.
  const secondReplacement = ctx.connect();
  const replayed = await secondReplacement.request('resume', { resumeToken: firstToken });
  assert.equal(replayed.type, 'resumed', JSON.stringify(replayed.payload));
  assert.equal(replayed.payload.participantId, participantId);
  assert.equal(replayed.payload.resumeToken, secondToken);
  assert.equal(replayed.payload.lobbyState.participants.length, 1);
  await firstReplacement.waitClose();

  const thirdReplacement = ctx.connect();
  const repeated = await thirdReplacement.request('resume', { resumeToken: firstToken });
  assert.equal(repeated.type, 'resumed', JSON.stringify(repeated.payload));
  assert.equal(repeated.payload.resumeToken, secondToken);
  await secondReplacement.waitClose();

  // Using the current credential rotates once more and revokes the older alias.
  const current = ctx.connect();
  const newer = await current.request('resume', { resumeToken: secondToken });
  assert.equal(newer.type, 'resumed', JSON.stringify(newer.payload));
  assert.notEqual(newer.payload.resumeToken, secondToken);
  const thirdToken = newer.payload.resumeToken;
  tokens.push(thirdToken);
  await thirdReplacement.waitClose();

  Object.assign(current, {
    roomId: created.payload.roomId,
    participantId,
    resumeToken: thirdToken,
  });
  const stale = await ctx.connect().request('resume', { resumeToken: firstToken });
  assert.equal(stale.type, 'error');
  assert.equal(stale.payload.code, 'invalid_resume_token');

  // The replay alias expires even while the newest credential stays valid.
  ctx.clock.advance(1_001);
  const expired = await ctx.connect().request('resume', { resumeToken: secondToken });
  assert.equal(expired.type, 'error');
  assert.equal(expired.payload.code, 'invalid_resume_token');
  const state = await current.request('set_config', { durationSec: 240 });
  assert.equal(state.type, 'lobby_state', JSON.stringify(state.payload));

  // Delayed closes from every superseded socket must not take the newest seat.
  for (const client of [host, firstReplacement, secondReplacement]) await client.close();
  const afterCloses = await current.request('set_ready', { ready: false });
  assert.equal(afterCloses.type, 'lobby_state');
  assert.equal(afterCloses.payload.participants.length, 1);
  assertNoCredential(current.broadcasts, tokens, 'resume broadcasts');
  assertNoCredential(afterCloses.payload, tokens, 'resume reply');
  assertNoCredential(stale.payload, tokens, 'resume error');
});

test('a disconnected lobby seat stays reserved, then retires and releases its credential', async (t) => {
  const ctx = await startBackend(t, { seatRetentionMs: 1_000 });
  const room = await prepareLobby(ctx);
  const leaving = room.players[0];
  const leavingToken = leaving.resumeToken;

  await leaving.close();
  const stillReserved = await room.host.waitBroadcast(
    (m) => m.type === 'lobby_state' && m.payload?.participants?.some((p) => p.connection === 'disconnected'),
  );
  assert.equal(stillReserved.payload.participants.length, 3);
  const full = await ctx.connect().request('join', { joinCode: room.host.joinCode, displayName: 'Too Soon' });
  assert.equal(full.type, 'error');
  assert.equal(full.payload.code, 'room_full', 'a reconnecting seat must not be silently joinable');

  ctx.clock.advance(1_000);
  const retired = await room.host.waitBroadcast(
    (m) => m.type === 'lobby_state' &&
      m.payload?.participants?.length === 2 &&
      !m.payload.participants.some((p) => p.participantId === leaving.participantId),
  );
  assert.equal(retired.payload.participants.length, 2);

  const replacement = await ctx.connect().request('join', { joinCode: room.host.joinCode, displayName: 'Replacement' });
  assert.equal(replacement.type, 'joined', JSON.stringify(replacement.payload));
  const oldCredential = await ctx.connect().request('resume', { resumeToken: leavingToken });
  assert.equal(oldCredential.type, 'error');
  assert.equal(oldCredential.payload.code, 'invalid_resume_token');
});

test('an absent host retires the room and releases every credential', async (t) => {
  const ctx = await startBackend(t, { seatRetentionMs: 1_000 });
  const room = await prepareLobby(ctx);
  const joinCode = room.host.joinCode;
  const hostToken = room.host.resumeToken;
  const playerToken = room.players[0].resumeToken;

  await room.host.close();
  ctx.clock.advance(1_000);
  const expired = await room.players[0].waitBroadcast(
    (m) => m.type === 'error' && m.payload?.message === 'session_expired',
  );
  assert.equal(expired.payload.code, 'unauthorized');
  await room.players[0].waitClose();

  const missing = await ctx.connect().request('join', { joinCode, displayName: 'Nobody' });
  assert.equal(missing.type, 'error');
  assert.equal(missing.payload.code, 'not_joinable');
  for (const token of [hostToken, playerToken]) {
    const revoked = await ctx.connect().request('resume', { resumeToken: token });
    assert.equal(revoked.type, 'error');
    assert.equal(revoked.payload.code, 'invalid_resume_token');
  }
});

test('explicit leave frees a player seat and a host departure closes the room', async (t) => {
  const ctx = await startBackend(t);
  const room = await prepareLobby(ctx);
  const leaver = room.players[0];
  const leaverToken = leaver.resumeToken;

  const left = await leaver.request('leave_room', {});
  assert.equal(left.type, 'left_room', JSON.stringify(left.payload));
  assert.equal(left.payload.roomId, room.host.roomId);
  const revoked = await ctx.connect().request('resume', { resumeToken: leaverToken });
  assert.equal(revoked.type, 'error');
  assert.equal(revoked.payload.code, 'invalid_resume_token');
  // The same socket is unbound, so choosing a different room cannot restore the
  // old seat or credential.
  const moved = await leaver.request('create_room', { displayName: 'Moved On' }, { roomId: '', roundNo: 0 });
  assert.equal(moved.type, 'room_created', JSON.stringify(moved.payload));

  const replacement = await ctx.connect().request('join', { joinCode: room.host.joinCode, displayName: 'New Player' });
  assert.equal(replacement.type, 'joined', JSON.stringify(replacement.payload));
  await room.host.waitBroadcast((m) => m.type === 'lobby_state' && m.payload?.participants?.length === 3);

  const remaining = room.players[1];
  const hostToken = room.host.resumeToken;
  const hostLeft = await room.host.request('leave_room', {});
  assert.equal(hostLeft.type, 'left_room', JSON.stringify(hostLeft.payload));
  const closed = await remaining.waitBroadcast(
    (m) => m.type === 'error' && m.payload?.message === 'room_closed',
  );
  assert.equal(closed.payload.code, 'unauthorized');
  await remaining.waitClose();

  const hostRevoked = await ctx.connect().request('resume', { resumeToken: hostToken });
  assert.equal(hostRevoked.type, 'error');
  assert.equal(hostRevoked.payload.code, 'invalid_resume_token');
  assertNoCredential([left.payload, closed.payload], [leaverToken, hostToken], 'leave messages');
});

test('host and Spec Holder disconnects freeze and recover the same round', async (t) => {
  const ctx = await startBackend(t, { recoveryMs: 45_000 });
  const room = await prepareRoom(ctx, 'java', 3);
  const deniedLeave = await room.programmerClient.request('leave_room', {});
  assert.equal(deniedLeave.type, 'error');
  assert.equal(deniedLeave.payload.code, 'not_joinable');
  assert.equal(deniedLeave.payload.message, 'leave_during_round');

  const hostPaused = room.programmerClient.waitBroadcast((m) => m.type === 'round_paused');
  await room.host.close();
  const paused = await hostPaused;
  const frozenRemaining = paused.payload.lobbyState.round.remainingMs;
  assert.ok(frozenRemaining > 0);
  ctx.clock.advance(10_000);

  const hostReplacement = ctx.connect();
  const hostResumed = await hostReplacement.request('resume', { resumeToken: room.host.resumeToken });
  assert.equal(hostResumed.type, 'resumed', JSON.stringify(hostResumed.payload));
  assert.equal(hostResumed.payload.roleView.role, 'host');
  assert.equal(hostResumed.payload.lobbyState.round.remainingMs, frozenRemaining);
  assert.equal(hostResumed.payload.lobbyState.round.paused, false);
  Object.assign(hostReplacement, {
    roomId: room.host.roomId,
    roundNo: room.roundNo,
    participantId: hostResumed.payload.participantId,
    resumeToken: hostResumed.payload.resumeToken,
  });
  assert.equal((await hostReplacement.request('pause', {}, { roundNo: room.roundNo })).type, 'lobby_state');

  const specPaused = room.programmerClient.waitBroadcast(
    (m) => ['round_paused', 'state_tick'].includes(m.type) &&
      m.payload?.lobbyState?.round?.disconnectedParticipantIds?.includes(room.specClient.participantId),
  );
  await room.specClient.close();
  const specFrozen = (await specPaused).payload.lobbyState.round.remainingMs;
  ctx.clock.advance(5_000);

  const specReplacement = ctx.connect();
  const specResumed = await specReplacement.request('resume', { resumeToken: room.specClient.resumeToken });
  assert.equal(specResumed.type, 'resumed', JSON.stringify(specResumed.payload));
  assert.equal(specResumed.payload.roleView.role, 'specHolder');
  assert.equal(specResumed.payload.roleView.panels.length, 3);
  assert.equal(specResumed.payload.lobbyState.round.remainingMs, specFrozen);
  Object.assign(specReplacement, { roomId: room.host.roomId, roundNo: room.roundNo });

  const resumed = await hostReplacement.request('resume_round', {}, { roundNo: room.roundNo });
  assert.equal(resumed.type, 'lobby_state', JSON.stringify(resumed.payload));
  assert.equal(resumed.payload.round.paused, false);
});

test('a checker result that lands during pause waits for resume and is delivered once', async (t) => {
  let release;
  let enteredResolve;
  const entered = new Promise((resolve) => { enteredResolve = resolve; });
  const ctx = await startBackend(t, {
    checkGate: async () => {
      enteredResolve();
      await new Promise((resolve) => { release = resolve; });
    },
  });
  const room = await prepareRoom(ctx, 'java', 3);
  const panel = panelById(room.programmer.panels[0].panelId);
  const pending = submitCorrect(room.programmerClient, panel);

  await waitForCheckerAdmission(entered, pending);
  const paused = room.host.waitBroadcast((m) => m.type === 'round_paused' && m.payload?.lobbyState?.round?.paused);
  await room.host.request('pause', {}, { roundNo: room.roundNo });
  await paused;
  release();

  // The checker completes while paused, so no direct reply is sent; the result
  // is private and pending until the host resumes.
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(room.programmerClient.latest((m) => m.type === 'check_result' && m.payload?.panelId === panel.panelId), null);
  const resume = await room.host.request('resume_round', {}, { roundNo: room.roundNo });
  assert.equal(resume.type, 'lobby_state');
  const result = await pending;
  assert.equal(result.type, 'check_result', JSON.stringify(result.payload));
  assert.equal(result.payload.category, 'correct');
  assert.equal(result.payload.chanceConsumed, false);
  assert.equal(result.payload.panelId, panel.panelId);

  // A second delivery would repeat the settlement.
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(
    room.programmerClient.broadcasts.filter((m) => m.type === 'check_result' && m.payload?.checkId === result.payload.checkId).length,
    0,
    'server-initiated buffered results reach the pending request exactly once',
  );
  const state = await room.programmerClient.request('get_check_status', {
    checkRoundNo: room.roundNo,
    panelId: panel.panelId,
    checkId: result.payload.checkId,
  }, { roundNo: room.roundNo });
  assert.equal(state.payload.status, 'completed');
  assert.equal(state.payload.verdict.category, 'correct');
});

test('room cleanup racing a late checker callback cannot revive or deliver into the room', async (t) => {
  let release;
  let enteredResolve;
  const entered = new Promise((resolve) => { enteredResolve = resolve; });
  const ctx = await startBackend(t, {
    recoveryMs: 1_000,
    seatRetentionMs: 1_000,
    checkGate: async () => {
      enteredResolve();
      await new Promise((resolve) => { release = resolve; });
    },
  });
  const room = await prepareRoom(ctx, 'java', 3);
  const panel = panelById(room.programmer.panels[0].panelId);
  const pending = submitCorrect(room.programmerClient, panel).catch((error) => error);
  await waitForCheckerAdmission(entered, pending);

  const ended = room.specClient.waitBroadcast((m) => m.type === 'round_ended');
  const roomClosed = room.specClient.waitBroadcast(
    (m) => m.type === 'error' && m.payload?.message === 'session_expired',
  );
  await room.host.close();
  await room.programmerClient.close();
  ctx.clock.advance(1_000);
  const terminal = await ended;
  assert.equal(terminal.payload.lobbyState.round.outcome, 'abandoned');
  ctx.clock.advance(1_000);
  await roomClosed;
  release();
  await pending;

  const health = await fetch(`${ctx.httpUrl}/health`);
  assert.equal(health.status, 200, 'a late checker callback must not crash the backend');
  const joinCode = room.host.joinCode;
  const missing = await ctx.connect().request('join', { joinCode, displayName: 'Late' });
  assert.equal(missing.type, 'error');
  assert.equal(missing.payload.code, 'not_joinable');
});

test('host departure at expiry flushes one private timeout verdict and one terminal event', async (t) => {
  let release;
  let enteredResolve;
  const entered = new Promise((resolve) => { enteredResolve = resolve; });
  const ctx = await startBackend(t, {
    tickMs: 60_000,
    checkGate: async () => {
      enteredResolve();
      await new Promise((resolve) => { release = resolve; });
    },
  });
  const room = await prepareRoom(ctx, 'java', 3);
  const panel = panelById(room.programmer.panels[0].panelId);
  const checkId = crypto.randomUUID();
  const pending = submitCorrect(room.programmerClient, panel, checkId).catch(() => null);
  await waitForCheckerAdmission(entered, pending);

  // Expiry is observed through the private lookup before any tick publishes it.
  ctx.clock.advance(300_000);
  const stored = await room.programmerClient.request('get_check_status', {
    checkRoundNo: room.roundNo,
    panelId: panel.panelId,
    checkId,
  }, { roundNo: room.roundNo }).catch(() => null);
  assert.ok(stored, 'the pending check is still queryable at expiry');
  assert.equal(stored.payload.status, 'completed');
  assert.equal(stored.payload.verdict.category, 'timeout_rejected');
  assert.equal(stored.payload.verdict.chanceConsumed, false);

  const hostTerminal = room.host.waitBroadcast((m) => m.type === 'round_ended');
  const programmerTerminal = room.programmerClient.waitBroadcast((m) => m.type === 'round_ended');
  const specTerminal = room.specClient.waitBroadcast((m) => m.type === 'round_ended');
  const programmerClosed = room.programmerClient.waitClose();
  const specClosed = room.specClient.waitClose();
  const left = await room.host.request('leave_room', {});
  assert.equal(left.type, 'left_room', JSON.stringify(left.payload));

  // The terminal event and private settlement must be on the wire before the
  // other recipients are closed.
  const [terminalHost, terminalProgrammer, terminalSpec, timeoutResult] = await Promise.all([
    hostTerminal,
    programmerTerminal,
    specTerminal,
    Promise.race([pending, new Promise((resolve) => setTimeout(() => resolve(null), 250))]),
  ]);
  await Promise.all([programmerClosed, specClosed]);
  assert.ok(timeoutResult, 'the pending accepted check receives one private timeout verdict');
  assert.equal(timeoutResult.type, 'check_result');
  assert.equal(timeoutResult.payload.checkId, checkId);
  assert.equal(timeoutResult.payload.category, 'timeout_rejected');
  assert.equal(timeoutResult.payload.chanceConsumed, false);

  for (const terminal of [terminalHost, terminalProgrammer, terminalSpec]) {
    assert.equal(terminal.payload.lobbyState.phase, 'results');
    assert.equal(terminal.payload.lobbyState.round.outcome, 'detonated');
    assert.equal(terminal.payload.lobbyState.round.chancesLeft, 3);
  }
  assert.equal(terminalHost.payload.roleView.results?.explanations, undefined, 'the host receives aggregate results only');
  assert.ok(Array.isArray(terminalProgrammer.payload.roleView.results?.explanations));
  assert.equal(
    room.programmerClient.broadcasts.filter((m) => m.type === 'check_result').length,
    0,
    'the private timeout verdict is correlated to the pending request, not duplicated as a broadcast',
  );
  for (const client of [room.host, room.programmerClient, room.specClient]) {
    assert.equal(client.broadcasts.filter((m) => m.type === 'round_ended').length, 1, 'round_ended is exactly once');
  }
  const programmerWire = room.programmerClient.broadcasts;
  const terminalIndex = programmerWire.findIndex((m) => m.type === 'round_ended');
  const closedIndex = programmerWire.findIndex((m) => m.type === 'error' && m.payload?.message === 'room_closed');
  assert.ok(terminalIndex >= 0 && closedIndex > terminalIndex, 'terminal delivery precedes closure');
  assert.equal(room.specClient.broadcasts.filter((m) => m.type === 'check_result').length, 0);
  assert.equal(room.host.broadcasts.filter((m) => m.type === 'check_result').length, 0);

  release();
  const health = await fetch(`${ctx.httpUrl}/health`);
  assert.equal(health.status, 200, 'a late checker callback cannot revive the deleted room');
});

test('host departure immediately after defusal publishes terminal results before closure', async (t) => {
  const ctx = await startBackend(t, { tickMs: 60_000 });
  const room = await prepareRoom(ctx, 'java', 3);
  for (const panel of room.programmer.panels) {
    const reply = await submitCorrect(room.programmerClient, panelById(panel.panelId));
    assert.equal(reply.payload.category, 'correct');
  }
  assert.equal(room.host.latest((m) => m.type === 'round_ended'), null, 'the slow tick has not published yet');

  const programmerClosed = room.programmerClient.waitClose();
  const specClosed = room.specClient.waitClose();
  const left = await room.host.request('leave_room', {});
  assert.equal(left.type, 'left_room', JSON.stringify(left.payload));
  await Promise.all([programmerClosed, specClosed]);

  const terminal = room.host.latest((m) => m.type === 'round_ended');
  assert.ok(terminal, 'terminal publication survives immediate host departure');
  assert.equal(terminal.payload.lobbyState.round.outcome, 'defused');
  assert.equal(terminal.payload.lobbyState.phase, 'results');
  assert.equal(terminal.payload.roleView.results?.outcome, 'defused');
  assert.equal(terminal.payload.roleView.results?.explanations, undefined, 'host results stay aggregate-only');
  const programmerTerminal = room.programmerClient.latest((m) => m.type === 'round_ended');
  assert.ok(programmerTerminal);
  assert.ok(Array.isArray(programmerTerminal.payload.roleView.results?.explanations));
  assert.equal(room.programmerClient.broadcasts.filter((m) => m.type === 'round_ended').length, 1);
  assert.equal(room.specClient.broadcasts.filter((m) => m.type === 'round_ended').length, 1);
});

test('host departure after terminal publication does not duplicate delivery', async (t) => {
  const ctx = await startBackend(t, { tickMs: 50 });
  const room = await prepareRoom(ctx, 'java', 3);
  for (const panel of room.programmer.panels) {
    await submitCorrect(room.programmerClient, panelById(panel.panelId));
  }
  await room.host.waitBroadcast((m) => m.type === 'round_ended');
  const before = room.host.broadcasts.filter((m) => m.type === 'round_ended').length;
  assert.equal(before, 1);

  const left = await room.host.request('leave_room', {});
  assert.equal(left.type, 'left_room', JSON.stringify(left.payload));
  await Promise.all([room.programmerClient.waitClose(), room.specClient.waitClose()]);
  assert.equal(room.host.broadcasts.filter((m) => m.type === 'round_ended').length, before);
  assert.equal(room.programmerClient.broadcasts.filter((m) => m.type === 'round_ended').length, 1);
  assert.equal(room.specClient.broadcasts.filter((m) => m.type === 'round_ended').length, 1);
  assert.equal(room.programmerClient.broadcasts.filter((m) => m.type === 'check_result').length, 0);
});

test('automatic retirement flushes terminal delivery before deleting the room', async (t) => {
  let release;
  let enteredResolve;
  const entered = new Promise((resolve) => { enteredResolve = resolve; });
  const ctx = await startBackend(t, {
    tickMs: 60_000,
    recoveryMs: 1_000,
    seatRetentionMs: 1_000,
    checkGate: async () => {
      enteredResolve();
      await new Promise((resolve) => { release = resolve; });
    },
  });
  const room = await prepareRoom(ctx, 'java', 3);
  const panel = panelById(room.programmer.panels[0].panelId);
  const pending = submitCorrect(room.programmerClient, panel).catch(() => null);
  await waitForCheckerAdmission(entered, pending);

  const programmerTerminal = room.programmerClient.waitBroadcast((m) => m.type === 'round_ended');
  const specTerminal = room.specClient.waitBroadcast((m) => m.type === 'round_ended');
  const programmerClosed = room.programmerClient.waitClose(5000);
  const specClosed = room.specClient.waitClose(5000);
  await room.host.close();
  ctx.clock.advance(1_000);
  await Promise.all([programmerClosed, specClosed]);

  const [terminalProgrammer, terminalSpec] = await Promise.all([programmerTerminal, specTerminal]);
  assert.equal(terminalProgrammer.payload.lobbyState.round.outcome, 'abandoned');
  assert.equal(terminalSpec.payload.lobbyState.round.outcome, 'abandoned');
  assert.equal(terminalProgrammer.payload.lobbyState.round.outcomeReason, 'disconnect_timeout');
  assert.equal(room.programmerClient.broadcasts.filter((m) => m.type === 'check_result').length, 0);
  const terminalIndex = room.programmerClient.broadcasts.findIndex((m) => m.type === 'round_ended');
  const closedIndex = room.programmerClient.broadcasts.findIndex((m) => m.type === 'error' && m.payload?.message === 'session_expired');
  assert.ok(terminalIndex >= 0 && closedIndex > terminalIndex, 'retirement publishes before session closure');

  release();
  await Promise.race([pending, new Promise((resolve) => setTimeout(resolve, 100))]);
  const health = await fetch(`${ctx.httpUrl}/health`);
  assert.equal(health.status, 200, 'a late checker callback cannot revive a retired room');
});

test('active-round leave stays rejected and unrelated rooms keep running', async (t) => {
  const ctx = await startBackend(t, { tickMs: 60_000 });
  const active = await prepareRoom(ctx, 'java', 3);
  const denied = await active.host.request('leave_room', {});
  assert.equal(denied.type, 'error');
  assert.equal(denied.payload.code, 'not_joinable');
  assert.equal(denied.payload.message, 'leave_during_round');

  const unrelatedHost = ctx.connect();
  const unrelated = await unrelatedHost.request('create_room', { displayName: 'Other Host' });
  assert.equal(unrelated.type, 'room_created');
  Object.assign(unrelatedHost, {
    roomId: unrelated.payload.roomId,
    participantId: unrelated.payload.participantId,
  });
  const otherPlayer = ctx.connect();
  const otherJoined = await otherPlayer.request('join', { joinCode: unrelated.payload.joinCode, displayName: 'Other Player' });
  assert.equal(otherJoined.type, 'joined');
  const otherClosed = otherPlayer.waitClose();
  const left = await unrelatedHost.request('leave_room', {});
  assert.equal(left.type, 'left_room');
  await otherClosed;

  const stillRunning = await active.host.request('pause', {}, { roundNo: active.roundNo });
  assert.equal(stillRunning.type, 'lobby_state', JSON.stringify(stillRunning.payload));
  assert.equal(stillRunning.payload.round.roundNo, active.roundNo);
});

test('replay with changed roles and settings keeps the previous ledger readable', async (t) => {
  const ctx = await startBackend(t, { tickMs: 50 });
  const room = await prepareRoom(ctx, 'java', 3);
  const firstPanel = panelById(room.programmer.panels[0].panelId);
  const firstCheck = await submitCorrect(room.programmerClient, firstPanel);
  assert.equal(firstCheck.payload.category, 'correct');
  assert.equal(firstCheck.payload.chanceConsumed, false);

  const ended = room.host.waitBroadcast((m) => m.type === 'round_ended');
  ctx.clock.advance(300_000);
  const terminal = await ended;
  assert.equal(terminal.payload.lobbyState.round.outcome, 'detonated');
  const returned = await room.host.request('return_to_lobby', {}, { roundNo: room.roundNo });
  assert.equal(returned.type, 'lobby_state');
  for (const client of [room.host, ...room.players]) client.roundNo = 0;

  const configured = await room.host.request('set_config', { language: 'cpp', panelCount: 5 }, { roundNo: 0 });
  assert.equal(configured.type, 'lobby_state');
  const swapped = await room.host.request('swap_roles', {}, { roundNo: 0 });
  assert.equal(swapped.type, 'lobby_state');
  for (const player of room.players) await player.request('set_ready', { ready: true }, { roundNo: 0 });
  const started = await room.host.request('start_round', {}, { roundNo: 0 });
  assert.equal(started.type, 'round_started', JSON.stringify(started.payload));
  const secondRound = started.roundNo;
  assert.equal(secondRound, room.roundNo + 1);
  for (const client of [room.host, ...room.players]) client.roundNo = secondRound;

  const roleViews = [];
  for (const player of room.players) {
    const message = await player.waitBroadcast(
      (m) => m.type === 'lobby_state' && m.roundNo === secondRound && m.payload?.roleView?.panels?.length === 5,
    );
    roleViews.push({ client: player, view: message.payload.roleView });
  }
  for (const entry of roleViews) {
    assert.equal(entry.view.panels.length, 5);
    assert.ok(entry.view.panels.every((panel) => panel.language === 'cpp'));
  }
  const oldProgrammer = roleViews.find((entry) => entry.client === room.programmerClient);
  const oldSpec = roleViews.find((entry) => entry.client === room.specClient);
  assert.equal(oldProgrammer.view.role, 'specHolder', 'the old Programmer is now the Spec Holder');
  assert.equal(oldSpec.view.role, 'programmer', 'the old Spec Holder is now the Programmer');

  // The retained previous-round ledger remains participant-scoped and readable
  // after the role swap and settings change.
  const prior = await room.programmerClient.request('get_check_status', {
    checkRoundNo: room.roundNo,
    panelId: firstPanel.panelId,
    checkId: firstCheck.payload.checkId,
  }, { roundNo: secondRound });
  assert.equal(prior.type, 'check_status', JSON.stringify(prior.payload));
  assert.equal(prior.payload.status, 'completed');
  assert.equal(prior.payload.verdict.category, 'correct');
});

test('every language runs a real 3, 4 and 5 panel round to defuse', async (t) => {
  const ctx = await startBackend(t, { tickMs: 50 });
  for (const language of ['java', 'cpp', 'python']) {
    for (const panelCount of [3, 4, 5]) {
      const room = await prepareRoom(ctx, language, panelCount);
      assert.equal(room.programmer.panels.length, panelCount);
      assert.ok(room.programmer.panels.every((panel) => panel.language === language));
      const ended = room.host.waitBroadcast((m) => m.type === 'round_ended');
      for (const panel of room.programmer.panels) {
        const reply = await submitCorrect(room.programmerClient, panelById(panel.panelId));
        assert.equal(reply.type, 'check_result', JSON.stringify(reply.payload));
        assert.equal(reply.payload.category, 'correct');
      }
      const terminal = await ended;
      const round = terminal.payload.lobbyState.round;
      assert.equal(round.outcome, 'defused', `${language} ${panelCount}`);
      assert.equal(round.outcomeReason, 'all_solved');
      assert.equal(round.panels.length, panelCount);
      assert.ok(round.panels.every((panel) => panel.state === 'solved'));
      assert.equal(terminal.payload.lobbyState.phase, 'results');
      await room.host.request('return_to_lobby', {}, { roundNo: room.roundNo });
    }
  }
});
