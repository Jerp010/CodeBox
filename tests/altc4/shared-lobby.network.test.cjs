const { test } = require('node:test');
const assert = require('node:assert/strict');
const WebSocket = require('ws');
const { server, wss } = require('../../server/networking/websocket');
const { puzzles } = require('../../dist-server/games/altc4/data/puzzles');

function client(url) {
  const ws = new WebSocket(url);
  const messages = [];
  ws.on('message', data => { try { messages.push(JSON.parse(data)); } catch {} });
  return new Promise(resolve => ws.once('open', () => resolve({ ws, messages })));
}
async function wait(c, predicate) {
  const end = Date.now() + 4000;
  while (Date.now() < end) {
    const index = c.messages.findIndex(predicate);
    if (index !== -1) return c.messages.splice(index, 1)[0];
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error(`Missing response: ${predicate}; received ${c.messages.map(m => m.type)}`);
}
async function request(c, data, type) {
  c.ws.send(JSON.stringify(data));
  return wait(c, m => m.type === type);
}
let seq = 0;
async function action(c, state, type, payload = {}) {
  const id = `shared-${++seq}`;
  c.ws.send(JSON.stringify({ v: 1, id, type, roomId: state.roomId, roundNo: state.round?.roundNo || 0, payload }));
  return wait(c, m => m.id === id);
}

test('shared room runs one private Java round and returns everyone to the same code', async t => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    for (const ws of wss.clients) ws.terminate();
    await new Promise(resolve => server.close(resolve));
  });
  const url = `ws://127.0.0.1:${server.address().port}`;
  const privateSource = await fetch(`http://127.0.0.1:${server.address().port}/games/altc4/data/java-catalog.ts`);
  assert.equal(privateSource.status, 404, 'puzzle answers must not be served as static source');
  const host = await client(url);
  const room = await request(host, { type: 'CREATE_ROOM', gameMode: 'AltC4' }, 'ROOM_CREATED');
  let a = await client(url), b = await client(url);
  const ja = await request(a, { type: 'JOIN_ROOM', roomCode: room.roomCode, playerName: 'Alpha' }, 'JOIN_SUCCESS');
  const jb = await request(b, { type: 'JOIN_ROOM', roomCode: room.roomCode, playerName: 'Beta' }, 'JOIN_SUCCESS');
  assert.deepEqual([ja.role, jb.role].sort(), ['programmer', 'specHolder']);
  const handshake = await wait(host, m => m.type === 'joined');
  let state = handshake.payload.lobbyState;
  assert.equal(state.roomId, room.roomId);
  assert.equal(state.joinCode, room.roomCode);
  // A refresh in the waiting lobby must retain the same authenticated seat.
  const savedA = await wait(a, m => m.type === 'joined');
  const oldA = a;
  oldA.ws.close();
  await new Promise(resolve => oldA.ws.once('close', resolve));
  await new Promise(resolve => setTimeout(resolve, 30));
  a = await client(url);
  const restoredA = await action(a, { roomId: '', round: null }, 'resume', { resumeToken: savedA.payload.resumeToken });
  assert.equal(restoredA.type, 'resumed', 'lobby reload must restore the saved participant');
  assert.equal(restoredA.payload.participantId, savedA.payload.participantId);
  assert.equal(restoredA.payload.roleView.role, ja.role);
  assert.equal(restoredA.payload.lobbyState.joinCode, room.roomCode);
  assert.equal(restoredA.payload.lobbyState.participants.length, 3);
  // Retain the rotated credential for the later mid-round resume check.
  a.messages.push({ ...restoredA, type: 'joined' });

  const settings = { language: 'java', durationMinutes: 5, panels: 3 };
  const applied = await request(host, { type: 'APPLY_ALT_C4_SETTINGS', roomCode: room.roomCode, settings }, 'ALT_C4_SETTINGS_SHARED');
  assert.equal(applied.config.durationSec, 300);
  assert.equal(applied.config.panelCount, 3);
  assert.equal(applied.phase, 'lobby');
  assert.equal((await action(a, state, 'set_config', { durationSec: 120 })).type, 'error');
  assert.equal((await action(host, state, 'leave_room')).type, 'error');
  assert.equal((await action(a, state, 'set_ready', { ready: true })).type, 'lobby_state');
  assert.equal((await action(host, state, 'start_round')).type, 'error');
  const bypass = await request(host, { type: 'START_GAME', roomCode: room.roomCode }, 'START_GAME_ERROR');
  assert.equal(bypass.code, 'ALTC4_USE_ROUND_START');
  assert.equal((await action(b, state, 'set_ready', { ready: true })).type, 'lobby_state');
  assert.equal((await action(a, state, 'start_round')).type, 'error');
  const started = await action(host, state, 'start_round');
  assert.equal(started.type, 'round_started');
  state = started.payload.lobbyState;
  assert.equal(state.round.panels.length, 3);
  let programmer = ja.role === 'programmer' ? a : b;
  const spec = programmer === a ? b : a;
  const own = await wait(programmer, m => m.payload?.lobbyState?.phase === 'inRound');
  const other = await wait(spec, m => m.payload?.lobbyState?.phase === 'inRound');
  assert.ok(own.payload.roleView.panels.every(p => p.template && !p.referenceEdits && !p.brief));
  assert.ok(other.payload.roleView.panels.every(p => !p.template && !p.slots));
  assert.ok(started.payload.roleView.panels.every(p => !p.template && !p.brief));
  const credential = await wait(programmer, m => m.type === 'joined');
  const previousProgrammer = programmer;
  previousProgrammer.ws.close();
  await new Promise(resolve => previousProgrammer.ws.once('close', resolve));
  programmer = await client(url);
  const resumed = await action(programmer, { roomId: '', round: null }, 'resume', { resumeToken: credential.payload.resumeToken });
  assert.equal(resumed.type, 'resumed');
  assert.equal(resumed.payload.joinCode, room.roomCode);
  assert.equal(resumed.payload.lobbyState.round.roundNo, state.round.roundNo);
  if (a === previousProgrammer) a = programmer; else b = programmer;
  for (const panel of own.payload.roleView.panels) {
    const definition = puzzles.find(p => p.panelId === panel.panelId);
    const result = await action(programmer, state, 'submit_check', { panelId: panel.panelId, checkId: `check-${panel.panelId}`, edits: definition.referenceEdits });
    assert.equal(result.type, 'check_result');
    assert.equal(result.payload.category, 'correct');
  }
  const ended = await wait(host, m => m.payload?.lobbyState?.phase === 'results');
  state = ended.payload.lobbyState;
  assert.equal(state.round.outcome, 'defused');
  assert.equal(host.messages.some(m => m.type === 'check_result'), false);
  assert.equal(spec.messages.some(m => m.type === 'check_result'), false);
  const back = await action(host, state, 'return_to_lobby');
  assert.equal(back.payload.phase, 'lobby');
  assert.equal(back.payload.joinCode, room.roomCode);
  assert.equal(back.payload.participants.filter(p => p.slot === 'player').every(p => !p.ready), true);
  for (const c of [a, b]) {
    const lobby = await wait(c, m => m.type === 'lobby_state' && m.payload.phase === 'lobby' && m.payload.snapshotRevision >= back.payload.snapshotRevision);
    assert.equal(lobby.payload.joinCode, room.roomCode);
  }
  await new Promise(resolve => setTimeout(resolve, 1100));
  const departure = await action(b, back.payload, 'leave_room');
  assert.equal(departure.type, 'left_room', JSON.stringify(departure));
  const left = await wait(host, m => m.type === 'lobby_state' && m.payload.phase === 'lobby' && m.payload.snapshotRevision > back.payload.snapshotRevision && m.payload.participants.length === 2);
  assert.equal(left.payload.participants.some(p => p.displayName === 'Beta'), false);
  const replacement = await client(url);
  await request(replacement, { type: 'JOIN_ROOM', roomCode: room.roomCode, playerName: 'Replacement' }, 'JOIN_SUCCESS');
  await action(a, left.payload, 'set_ready', { ready: true });
  await action(replacement, left.payload, 'set_ready', { ready: true });
  const next = await action(host, left.payload, 'start_round');
  assert.equal(next.type, 'round_started');
  const endedSession = await request(host, { type: 'END_ROOM', roomCode: room.roomCode }, 'ROOM_ENDED');
  assert.equal(endedSession.roomCode, room.roomCode);
  await wait(a, m => m.type === 'ROOM_CLOSED');
  const recreated = await request(host, { type: 'CREATE_ROOM', gameMode: 'AltC4' }, 'ROOM_CREATED');
  assert.notEqual(recreated.roomCode, room.roomCode);
  const rebound = await wait(host, m => m.type === 'joined' && m.payload.joinCode === recreated.roomCode);
  assert.equal((await action(host, rebound.payload.lobbyState, 'heartbeat')).type, 'heartbeat_ack');
  for (const gameMode of ['CodeBlock', 'TypeByte']) {
    const otherHost = await client(url);
    const r = await request(otherHost, { type: 'CREATE_ROOM', gameMode }, 'ROOM_CREATED');
    const p = await client(url);
    const joined = await request(p, { type: 'JOIN_ROOM', roomCode: r.roomCode, playerName: gameMode }, 'JOIN_SUCCESS');
    assert.equal(joined.gameMode, gameMode);
    assert.equal(joined.role, 'lobby_host');
  }
});
