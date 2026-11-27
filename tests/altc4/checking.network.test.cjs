/**
 * Alt+C4 Phase 3 socket tests: real room selection, role-private panel
 * projections, submissions in all three languages, authorization, malformed
 * input, the one-check-in-flight guard, stale requests, resume stability and
 * room isolation.
 *
 * Build first: npm run altc4:server:build
 * Run: node --test tests/altc4/checking.network.test.cjs
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const WebSocket = require('ws');

const REQUEST_TIMEOUT_MS = 3000;
const { puzzles } = require('../../dist-server/games/altc4/data/puzzles.js');
const { checkPanel } = require('../../dist-server/games/altc4/server/checker.js');

async function startBackend(t) {
  const { createServer } = require('../../server/index.js');
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  const ctx = {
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
      roundNo: options.roundNo !== undefined ? options.roundNo : 0,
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

function assertNoPrivateFields(view, label) {
  const wire = JSON.stringify(view);
  for (const field of ['referenceEdits', 'fixtures', 'originalBugExplanation', 'resumeToken']) {
    assert.equal(wire.includes(field), false, `${label} must not contain ${field}`);
  }
}

async function prepareRoom(ctx, language, panelCount = 3) {
  const host = ctx.connect();
  const created = await host.request('create_room', { displayName: 'Host' });
  assert.equal(created.type, 'room_created', JSON.stringify(created.payload));
  host.roomId = created.payload.roomId;

  const players = [];
  for (const name of ['Spec or Programmer One', 'Spec or Programmer Two']) {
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
  for (const player of players) {
    const ready = await player.request('set_ready', { ready: true });
    assert.ok(ready.type !== 'error', `ready failed: ${JSON.stringify(ready.payload)}`);
  }
  const started = await host.request('start_round', {});
  assert.equal(started.type, 'round_started', JSON.stringify(started.payload));
  const roundNo = started.roundNo;

  // Role views arrive on the start broadcast; each recipient gets its own panels.
  const views = [];
  for (const player of players) {
    const message = await player.waitBroadcast(
      (m) => m.type === 'lobby_state' && m.payload?.roleView?.panels?.length > 0,
    );
    views.push(message.payload.roleView);
  }
  const spec = views.find((view) => view.role === 'specHolder');
  const programmer = views.find((view) => view.role === 'programmer');
  assert.ok(spec && programmer, 'both private roles must receive a projection');
  const specClient = players[views.indexOf(spec)];
  const programmerClient = players[views.indexOf(programmer)];
  return { host, specClient, programmerClient, spec, programmer, roundNo };
}

function panelById(panelId) {
  return puzzles.find((panel) => panel.panelId === panelId);
}

// Pick a supported edit that the authored model rejects, proving the socket
// returns a real verdict rather than reusing the reference text.
function supportedAlternative(panel) {
  const reference = panel.referenceEdits.edit;
  const grammar = panel.slots[0].grammar;
  const choices =
    grammar === 'expression'
      ? ['10000', '0', 'n + 1', 'i + 1']
      : (grammar === 'arithmeticOperator' ? ['+', '-', '*'] : ['==', '!=', '<', '<=', '>', '>=']).filter(
          (choice) => choice !== reference,
        );
  const wrong = choices.find((choice) => checkPanel(panel, { edit: choice }).category === 'incorrect');
  assert.ok(wrong, `no supported wrong edit for ${panel.panelId}`);
  return wrong;
}

test('each language delivers private views and checks correct and incorrect edits', async (t) => {
  const ctx = await startBackend(t);
  for (const language of ['java', 'cpp', 'python']) {
    const room = await prepareRoom(ctx, language);
    const specIds = room.spec.panels.map((panel) => panel.panelId);
    const programmerIds = room.programmer.panels.map((panel) => panel.panelId);
    assert.deepEqual(specIds, programmerIds, 'both roles see the same selected panels');
    assert.ok(room.spec.panels.every((panel) => panel.brief && panel.checklist.length));
    assert.ok(room.programmer.panels.every((panel) => panel.template && panel.slots.length));
    assert.ok(room.spec.panels.every((panel) => panel.language === language));
    assertNoPrivateFields(room.spec.panels, 'Spec Holder panels');
    assertNoPrivateFields(room.programmer.panels, 'Programmer panels');

    // Host metadata is aggregate only.
    const hostBroadcast = await room.host.waitBroadcast(
      (m) => m.type === 'lobby_state' && m.payload?.roleView?.panels?.length > 0,
    );
    for (const panel of hostBroadcast.payload.roleView.panels) {
      assert.equal('brief' in panel, false);
      assert.equal('template' in panel, false);
      assert.equal('slots' in panel, false);
    }

    const panel = panelById(room.programmer.panels[0].panelId);
    // A checked incorrect answer now spends one of the bomb's shared chances.
    const wrong = await room.programmerClient.request(
      'submit_check',
      { panelId: panel.panelId, checkId: crypto.randomUUID(), edits: { edit: supportedAlternative(panel) } },
      { roundNo: room.roundNo },
    );
    assert.equal(wrong.type, 'check_result');
    assert.equal(wrong.payload.category, 'incorrect', `${language} wrong edit`);
    assert.equal(wrong.payload.chanceConsumed, true);
    assert.equal(wrong.payload.checkRoundNo, room.roundNo);
    assertNoPrivateFields(wrong.payload, 'check_result');

    const correct = await room.programmerClient.request(
      'submit_check',
      { panelId: panel.panelId, checkId: crypto.randomUUID(), edits: { edit: panel.referenceEdits.edit } },
      { roundNo: room.roundNo },
    );
    assert.equal(correct.type, 'check_result', `${language} correct: ${JSON.stringify(correct.payload)}`);
    assert.equal(correct.payload.category, 'correct');
    assert.equal(correct.payload.chanceConsumed, false);
    assert.equal(correct.payload.panelId, panel.panelId);

    // A solved panel is read-only: resubmitting it is an idempotent free no-op.
    const solvedAgain = await room.programmerClient.request(
      'submit_check',
      { panelId: panel.panelId, checkId: crypto.randomUUID(), edits: { edit: panel.referenceEdits.edit } },
      { roundNo: room.roundNo },
    );
    assert.equal(solvedAgain.type, 'check_result');
    assert.equal(solvedAgain.payload.category, 'correct');
    assert.equal(solvedAgain.payload.chanceConsumed, false);
    assert.equal(solvedAgain.payload.normalizedMessage, 'correct:already_solved');
  }
});

test('the Spec Holder and host cannot submit, and stale or malformed requests are rejected', async (t) => {
  const ctx = await startBackend(t);
  const room = await prepareRoom(ctx, 'java');
  const panel = panelById(room.programmer.panels[0].panelId);
  const validEdits = { edit: panel.referenceEdits.edit };

  const asSpec = await room.specClient.request(
    'submit_check',
    { panelId: panel.panelId, checkId: crypto.randomUUID(), edits: validEdits },
    { roundNo: room.roundNo },
  );
  assert.equal(asSpec.type, 'error');
  assert.equal(asSpec.payload.code, 'wrong_role');

  const asHost = await room.host.request(
    'submit_check',
    { panelId: panel.panelId, checkId: crypto.randomUUID(), edits: validEdits },
    { roundNo: room.roundNo },
  );
  assert.equal(asHost.type, 'error');
  assert.equal(asHost.payload.code, 'wrong_role');

  const stale = await room.programmerClient.request(
    'submit_check',
    { panelId: panel.panelId, checkId: crypto.randomUUID(), edits: validEdits },
    { roundNo: room.roundNo - 1 },
  );
  assert.equal(stale.type, 'error');
  assert.equal(stale.payload.code, 'stale_round');

  const badCases = [
    [{ panelId: panel.panelId, checkId: crypto.randomUUID(), edits: {} }, 'bad_request'],
    [{ panelId: panel.panelId, checkId: crypto.randomUUID(), edits: { edit: 5 } }, 'bad_request'],
    [{ panelId: panel.panelId, checkId: crypto.randomUUID(), edits: { edit: 'x', extra: 'y' } }, 'bad_request'],
    [{ panelId: 'java-p99-a', checkId: crypto.randomUUID(), edits: validEdits }, 'bad_request'],
    [{ panelId: panel.panelId, checkId: 'bad id!', edits: validEdits }, 'bad_request'],
    [{ panelId: panel.panelId, checkId: crypto.randomUUID(), edits: validEdits, extra: true }, 'bad_request'],
    [{ panelId: panel.panelId, checkId: crypto.randomUUID(), edits: { edit: 'x'.repeat(2000) } }, 'payload_too_large'],
  ];
  for (const [payload, code] of badCases) {
    const response = await room.programmerClient.request('submit_check', payload, { roundNo: room.roundNo });
    assert.equal(response.type, 'error', `${code} case returned a check result`);
    assert.equal(response.payload.code, code, JSON.stringify(response.payload));
  }

  // The socket rate limit counts every rejected frame too; wait for its window
  // so this final assertion tests the busy guard, not the rate limiter.
  await new Promise((resolve) => setTimeout(resolve, 1100));
  // A rejected request must not poison later valid submissions.
  const retry = await room.programmerClient.request(
    'submit_check',
    { panelId: panel.panelId, checkId: crypto.randomUUID(), edits: validEdits },
    { roundNo: room.roundNo },
  );
  assert.equal(retry.type, 'check_result');
  assert.equal(retry.payload.category, 'correct');
});

test('one check in flight per room returns check_busy, then the guard clears', async (t) => {
  const ctx = await startBackend(t);
  const room = await prepareRoom(ctx, 'cpp');
  const panel = panelById(room.programmer.panels[0].panelId);
  const edits = { edit: panel.referenceEdits.edit };

  const first = room.programmerClient.request(
    'submit_check',
    { panelId: panel.panelId, checkId: crypto.randomUUID(), edits },
    { roundNo: room.roundNo, id: 'busy-1' },
  );
  const second = room.programmerClient.request(
    'submit_check',
    { panelId: panel.panelId, checkId: crypto.randomUUID(), edits },
    { roundNo: room.roundNo, id: 'busy-2' },
  );
  const [one, two] = await Promise.all([first, second]);
  assert.equal(one.type, 'check_result');
  assert.equal(two.type, 'error');
  assert.equal(two.payload.code, 'check_busy');

  const after = await room.programmerClient.request(
    'submit_check',
    { panelId: panel.panelId, checkId: crypto.randomUUID(), edits },
    { roundNo: room.roundNo },
  );
  assert.equal(after.type, 'check_result', 'the busy guard must be released');
  assert.equal(after.payload.category, 'correct');
});

test('an identical retry while pending receives one reply, not check_busy', async (t) => {
  const ctx = await startBackend(t);
  const room = await prepareRoom(ctx, 'python');
  const panel = panelById(room.programmer.panels[0].panelId);
  const id = `retry-${crypto.randomUUID()}`;
  const envelope = {
    v: 1,
    id,
    type: 'submit_check',
    roomId: room.host.roomId,
    roundNo: room.roundNo,
    payload: { panelId: panel.panelId, checkId: crypto.randomUUID(), edits: { edit: panel.referenceEdits.edit } },
  };
  // Send twice with the same request ID before either reply can arrive.
  room.programmerClient.ws.send(JSON.stringify(envelope));
  room.programmerClient.ws.send(JSON.stringify(envelope));
  await new Promise((resolve) => setTimeout(resolve, 300));

  const replies = room.programmerClient.broadcasts.filter((m) => m.payload?.requestId === id);
  assert.equal(replies.length, 1, 'the pending retry must not receive a second cached reply');
  assert.equal(replies[0].type, 'check_result');
  assert.equal(replies[0].payload.category, 'correct');
  assert.equal(replies.some((m) => m.type === 'error'), false);
});

test('direct check replies are cached by transport ID and request fingerprint', async (t) => {
  const ctx = await startBackend(t);
  const room = await prepareRoom(ctx, 'java');
  const firstPanel = panelById(room.programmer.panels[0].panelId);
  const secondPanel = panelById(room.programmer.panels[1].panelId);
  const id = `cached-${crypto.randomUUID()}`;
  const checkId = crypto.randomUUID();
  const envelope = {
    v: 1,
    id,
    type: 'submit_check',
    roomId: room.host.roomId,
    roundNo: room.roundNo,
    payload: { panelId: firstPanel.panelId, checkId, edits: { edit: firstPanel.referenceEdits.edit } },
  };

  room.programmerClient.ws.send(JSON.stringify(envelope));
  const first = await room.programmerClient.waitBroadcast((m) => m.type === 'check_result' && m.payload?.requestId === id);
  assert.equal(first.payload.category, 'correct');

  // An exact retransmission replays the cached correlated reply rather than
  // running the checker again (which would report `correct:already_solved`).
  room.programmerClient.ws.send(JSON.stringify(envelope));
  await new Promise((resolve) => setTimeout(resolve, 200));
  const replies = room.programmerClient.broadcasts.filter((m) => m.type === 'check_result' && m.payload?.requestId === id);
  assert.equal(replies.length, 2);
  assert.equal(replies[1].payload.normalizedMessage, first.payload.normalizedMessage);
  assert.notEqual(replies[1].payload.normalizedMessage, 'correct:already_solved');

  // A changed payload under the same transport ID is rejected before admission:
  // no checker run, no chance spent, no new ledger entry.
  const conflictingCheckId = crypto.randomUUID();
  const conflicting = {
    ...envelope,
    payload: { panelId: secondPanel.panelId, checkId: conflictingCheckId, edits: { edit: supportedAlternative(secondPanel) } },
  };
  room.programmerClient.ws.send(JSON.stringify(conflicting));
  const error = await room.programmerClient.waitBroadcast((m) => m.type === 'error' && m.payload?.requestId === id);
  assert.equal(error.payload.code, 'bad_request');
  assert.equal(error.payload.message, 'duplicate_request_id');

  const untouched = await room.programmerClient.request(
    'get_check_status',
    { checkRoundNo: room.roundNo, panelId: secondPanel.panelId, checkId: conflictingCheckId },
    { roundNo: room.roundNo },
  );
  assert.equal(untouched.payload.status, 'not_found', 'the conflicting request was never admitted');
  assert.equal(untouched.payload.lobbyState.round.chancesLeft, 3, 'no checker verdict was applied');
  assert.equal(
    untouched.payload.lobbyState.round.panels.find((panel) => panel.panelId === secondPanel.panelId).state,
    'active',
  );
});

test('a duplicate-ID rejection does not replace the pending request’s cached reply', async (t) => {
  const ctx = await startBackend(t);
  const room = await prepareRoom(ctx, 'java');
  const firstPanel = panelById(room.programmer.panels[0].panelId);
  const secondPanel = panelById(room.programmer.panels[1].panelId);
  const id = `pending-${crypto.randomUUID()}`;
  const original = {
    v: 1,
    id,
    type: 'submit_check',
    roomId: room.host.roomId,
    roundNo: room.roundNo,
    payload: { panelId: firstPanel.panelId, checkId: crypto.randomUUID(), edits: { edit: supportedAlternative(firstPanel) } },
  };
  const conflicting = {
    ...original,
    payload: { panelId: secondPanel.panelId, checkId: crypto.randomUUID(), edits: { edit: supportedAlternative(secondPanel) } },
  };

  // Both frames arrive before the first check finishes yielding to its checker,
  // so the original request is genuinely in flight when the duplicate is rejected.
  room.programmerClient.ws.send(JSON.stringify(original));
  room.programmerClient.ws.send(JSON.stringify(conflicting));

  const rejection = await room.programmerClient.waitBroadcast((m) => m.type === 'error' && m.payload?.requestId === id);
  assert.equal(rejection.payload.code, 'bad_request');
  assert.equal(rejection.payload.message, 'duplicate_request_id');

  const firstReply = await room.programmerClient.waitBroadcast((m) => m.type === 'check_result' && m.payload?.requestId === id);
  assert.equal(firstReply.payload.category, 'incorrect');
  assert.equal(firstReply.payload.chanceConsumed, true);

  // An exact retransmission still replays the original reply: the rejection did
  // not reserve the transport ID or displace the completion.
  room.programmerClient.ws.send(JSON.stringify(original));
  await new Promise((resolve) => setTimeout(resolve, 200));
  const replies = room.programmerClient.broadcasts.filter((m) => m.type === 'check_result' && m.payload?.requestId === id);
  assert.equal(replies.length, 2, 'the original reply is replayed exactly once');
  assert.deepEqual(replies[1].payload, replies[0].payload);
  const errors = room.programmerClient.broadcasts.filter((m) => m.type === 'error' && m.payload?.requestId === id);
  assert.equal(errors.length, 1, 'the retransmission is not rejected as a duplicate');

  // The rejected request never touched the round: one chance spent, its panel
  // still active and its logical check ID unknown.
  const status = await room.programmerClient.request(
    'get_check_status',
    { checkRoundNo: room.roundNo, panelId: secondPanel.panelId, checkId: conflicting.payload.checkId },
    { roundNo: room.roundNo },
  );
  assert.equal(status.payload.status, 'not_found');
  assert.equal(status.payload.lobbyState.round.chancesLeft, 2);
  assert.equal(
    status.payload.lobbyState.round.panels.find((panel) => panel.panelId === secondPanel.panelId).state,
    'active',
  );
});

test('resume restores the same selected panels without rerolling', async (t) => {
  const ctx = await startBackend(t);
  const room = await prepareRoom(ctx, 'java');
  const originalIds = room.programmer.panels.map((panel) => panel.panelId);

  const replacement = ctx.connect();
  const resumed = await replacement.request('resume', { resumeToken: room.programmerClient.resumeToken });
  assert.equal(resumed.type, 'resumed', JSON.stringify(resumed.payload));
  const panels = resumed.payload.roleView.panels;
  assert.deepEqual(panels.map((panel) => panel.panelId), originalIds, 'resume must reuse the stored selection');
  assert.equal(panels.every((panel) => panel.template && panel.slots.length), true, 'resume restores private code');

  // A snapshot (heartbeat reply) must not change selection either.
  replacement.roomId = resumed.payload.roomId;
  const heartbeat = await replacement.request('heartbeat', {}, { roundNo: room.roundNo });
  assert.equal(heartbeat.type, 'heartbeat_ack');
  assert.deepEqual(panels.map((panel) => panel.panelId), originalIds);
});

test('another room cannot check this room’s panels', async (t) => {
  const ctx = await startBackend(t);
  const roomA = await prepareRoom(ctx, 'java');
  const roomB = await prepareRoom(ctx, 'java');
  const bIds = new Set(roomB.programmer.panels.map((panel) => panel.panelId));
  const foreign = puzzles.find((panel) => panel.language === 'java' && !bIds.has(panel.panelId));

  const response = await roomB.programmerClient.request(
    'submit_check',
    { panelId: foreign.panelId, checkId: crypto.randomUUID(), edits: { edit: foreign.referenceEdits.edit } },
    { roundNo: roomB.roundNo },
  );
  assert.equal(response.type, 'error');
  assert.equal(response.payload.code, 'bad_request');
  assert.equal(response.payload.message, 'unknown_panel');
  assert.equal(JSON.stringify(response.payload).includes(foreign.brief), false);

  // Room A is unaffected and still checks its own panel.
  const panelA = panelById(roomA.programmer.panels[0].panelId);
  const stillWorks = await roomA.programmerClient.request(
    'submit_check',
    { panelId: panelA.panelId, checkId: crypto.randomUUID(), edits: { edit: panelA.referenceEdits.edit } },
    { roundNo: roomA.roundNo },
  );
  assert.equal(stillWorks.type, 'check_result');
  assert.equal(stillWorks.payload.category, 'correct');
});
