'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const http = require('node:http');
const express = require('express');
const WebSocket = require('ws');
const { LobbyRegistry, LobbyError } = require('../dist-server/games/altc4/server/lobby.js');
const { RoundError } = require('../dist-server/games/altc4/server/round.js');
const { checkPanel } = require('../dist-server/games/altc4/server/checker.js');

const MAX_FRAME_BYTES = 32 * 1024;
const MAX_MESSAGES_PER_SECOND = 10;
const MAX_REQUEST_CACHE = 128;
const MAX_CONNECTIONS = 200;
const MAX_EDIT_BYTES = 1024;
const CHECK_ID_PATTERN = /^[\w.-]{1,128}$/;
const JOIN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// The server publishes authoritative time four times per second. Clients render
// `remainingMs`; they never count down on their own authority.
const TICK_MS = 250;

// Codex owns the canonical name of this private reply envelope. The approved
// contract fixes its payload but not the envelope type string, so the name lives
// in one constant and no other server code depends on the literal.
const CHECK_STATUS_REPLY_TYPE = 'check_status';

// Create the room registry with server-generated identities, secrets, and random roles.
function makeRegistry(baseUrl, maxRooms, clock, recoveryMs, resumeReplayMs, seatRetentionMs) {
  return new LobbyRegistry({
    roomId: () => crypto.randomUUID(),
    participantId: () => crypto.randomUUID(),
    joinCode: () => Array.from(crypto.randomBytes(6), (n) => JOIN_CODE_ALPHABET[n % JOIN_CODE_ALPHABET.length]).join(''),
    resumeToken: () => crypto.randomBytes(32).toString('base64url'),
    choosePlayerRoles: () => crypto.randomInt(0, 2) === 0 ? ['specHolder', 'programmer'] : ['programmer', 'specHolder'],
    baseUrl,
    maxRooms,
    // Monotonic time: wall-clock adjustments must never extend or shorten a round.
    clock,
    recoveryMs,
    resumeReplayMs,
    seatRetentionMs,
  });
}

// Describe the assigned station. `panels` is that role's explicit projection:
// the Spec Holder gets briefs, the Programmer gets code, the host gets metadata.
function roleView(role, panels, extras) {
  const views = {
    host: { title: 'Host', instructions: ['You control the lobby and start the round.', 'Panel titles are shared; each player receives their own private content.'] },
    specHolder: { title: 'Spec Holder', instructions: ['Read each private brief and explain the goal to the Programmer.', 'Your brief, examples and checklist are hidden from the Programmer.'] },
    programmer: { title: 'Programmer', instructions: ['Edit only the marked slot in each panel.', 'The code is hidden from the Spec Holder; ask for the rule in chat or aloud.'] },
  };
  return { role, ...views[role], panels: panels || [], ...(extras || {}) };
}

// Build the HTTP/WebSocket backend without listening until the caller starts it.
function createServer(options = {}) {
  const app = express();
  const playerDist = options.playerDist || path.resolve(__dirname, '..', 'apps', 'player', 'dist');
  const configuredBaseUrl = options.backendBaseUrl || process.env.ALTC4_BACKEND_BASE_URL || null;
  const backendBaseUrl = configuredBaseUrl || `http://localhost:${process.env.PORT || 3000}`;
  const maxRooms = Number.isInteger(options.maxRooms) && options.maxRooms > 0 ? options.maxRooms : 500;
  const handshakeTimeoutMs = options.handshakeTimeoutMs ?? 10000;
  const maxConnections = options.maxConnections ?? MAX_CONNECTIONS;
  if (!Number.isInteger(handshakeTimeoutMs) || handshakeTimeoutMs < 1 || handshakeTimeoutMs > 120000) {
    throw new RangeError('handshakeTimeoutMs must be an integer from 1 to 120000');
  }
  if (!Number.isInteger(maxConnections) || maxConnections < 1 || maxConnections > 10000) {
    throw new RangeError('maxConnections must be an integer from 1 to 10000');
  }
  // Tests inject a controllable monotonic clock and recovery window so deadline
  // and disconnect ordering is exact; production uses performance.now().
  const clock = typeof options.clock === 'function' ? options.clock : () => performance.now();
  const recoveryMs = Number.isInteger(options.recoveryMs) && options.recoveryMs > 0 ? options.recoveryMs : undefined;
  const resumeReplayMs = Number.isInteger(options.resumeReplayMs) && options.resumeReplayMs > 0 ? options.resumeReplayMs : undefined;
  const seatRetentionMs = Number.isInteger(options.seatRetentionMs) && options.seatRetentionMs > 0 ? options.seatRetentionMs : undefined;
  const tickMs = Number.isInteger(options.tickMs) && options.tickMs > 0 ? options.tickMs : TICK_MS;
  // Test-only gate at the checker continuation; production leaves it unset.
  const checkGate = typeof options.checkGate === 'function' ? options.checkGate : null;
  const registry = options.registry || makeRegistry(backendBaseUrl, maxRooms, clock, recoveryMs, resumeReplayMs, seatRetentionMs);
  const httpServer = http.createServer(app);
  const wss = new WebSocket.Server({ noServer: true, maxPayload: MAX_FRAME_BYTES * 2 });
  const connections = new Set();
  let heartbeatTimer;
  let tickTimer;
  let closing = false;

  app.get('/health', (_req, res) => res.status(200).json({ ok: true }));
  app.use(express.static(playerDist, { index: 'index.html', fallthrough: false, dotfiles: 'ignore' }));
  app.use((err, _req, res, _next) => {
    if (err && err.status === 404) return res.status(404).send('Not found');
    return res.status(500).send('Server error');
  });

  httpServer.on('listening', () => {
    if (configuredBaseUrl) return;
    const address = httpServer.address();
    if (address && typeof address === 'object') {
      const host = address.address === '0.0.0.0' || address.address === '::' ? 'localhost' : address.address;
      registry.setBaseUrl(`http://${host}:${address.port}`);
    }
  });

  httpServer.on('upgrade', (request, socket, head) => {
    let pathname;
    try { pathname = new URL(request.url, 'http://localhost').pathname; } catch { socket.destroy(); return; }
    if (pathname !== '/ws') { socket.destroy(); return; }
    wss.handleUpgrade(request, socket, head, (ws) => wss.emit('connection', ws, request));
  });

  // Send only to an open socket; a concurrent close needs no further reply.
  function safeSend(ws, message) {
    if (ws.readyState !== WebSocket.OPEN) return;
    try { ws.send(JSON.stringify(message)); } catch { /* socket may close between the state check and send */ }
  }

  // Wrap replies and broadcasts in the shared versioned room/round envelope.
  function responseEnvelope(type, payload, state, id) {
    return { v: 1, id, type, roomId: state?.roomId || '', roundNo: state?.round?.roundNo || 0, payload };
  }

  // Find the socket that currently owns a participant identity.
  function connectionFor(participantId) {
    for (const connection of connections) {
      if (connection.bound?.participantId !== participantId) continue;
      if (!registry.isCurrentSocket(participantId, connection.ws)) continue;
      return connection;
    }
    return null;
  }

  // One check result shape for direct replies and for server-initiated
  // settlements (deadline expiry). The verdict is always the stored original.
  function checkResultPayload(event, requestId) {
    return {
      panelId: event.panelId,
      checkId: event.checkId,
      checkRoundNo: event.checkRoundNo,
      requestId,
      category: event.verdict.category,
      normalizedMessage: event.verdict.normalizedMessage,
      chanceConsumed: event.verdict.chanceConsumed,
    };
  }

  // Deliver a private check result. `requestId` correlates the reply with the
  // transport request that caused it; logical identity stays `checkId`. Returns
  // the envelope so a request-driven reply can join the socket's request cache.
  function sendCheckResult(connection, event, requestId) {
    const state = connection.bound ? registry.getState(connection.bound.roomId) : null;
    const response = responseEnvelope('check_result', checkResultPayload(event, requestId), state, requestId);
    safeSend(connection.ws, response);
    return response;
  }

  // Deliver a settlement the server produced itself (expiry). If the Programmer
  // is offline the record stays in the ledger for get_check_status instead.
  function deliverSettled(events) {
    for (const event of events) {
      const connection = connectionFor(event.participantId);
      if (connection) sendCheckResult(connection, event, event.requestId);
    }
  }

  // Advance one room through the same publication path the tick loop uses. The
  // return-to-lobby handler calls this first so pending private settlements and
  // `round_ended` are delivered before the live round is cleared.
  function flushRound(roomId) {
    const advance = registry.advanceRoom(roomId);
    if (!advance) return;
    deliverSettled(advance.settled);
    broadcastRoom(roomId, advance.justEnded ? 'round_ended' : 'state_tick', advance.state);
  }

  // Retire disconnected seats and abandoned rooms. Deleted rooms close every
  // remaining owner; a remaining room only needs a fresh public snapshot. The
  // sweep may itself advance a round to terminal, so publish through the normal
  // path while the room still exists and before its credentials are revoked.
  function sweepRetired() {
    const sweep = registry.sweepRetired(undefined, (roomId) => {
      flushRound(roomId);
      options.onRoomRetired?.(roomId);
    });
    for (const roomId of sweep.changedRoomIds) broadcastRoom(roomId);
    for (const ws of sweep.sockets) {
      for (const connection of connections) {
        if (connection.ws === ws) connection.bound = null;
      }
      safeSend(ws, responseEnvelope('error', { code: 'unauthorized', message: 'session_expired', retryable: false }, null, crypto.randomUUID()));
      ws.close(4002, 'session expired');
    }
  }

  // Send one public room snapshot with a separate role view for each current socket.
  function broadcastRoom(roomId, type = 'lobby_state', givenState) {
    const state = givenState || registry.getState(roomId);
    if (!state) return;
    options.onState?.(state);
    for (const connection of connections) {
      if (connection.bound?.roomId !== roomId || !registry.isCurrentSocket(connection.bound.participantId, connection.ws)) continue;
      const roleView = roleViewFor(state, connection.bound.participantId);
      // The legacy lobby broadcast places state directly in the payload; the new
      // gameplay messages carry it as `lobbyState`, as the contract specifies.
      const payload = type === 'lobby_state' ? { ...state, roleView } : { lobbyState: state, roleView };
      safeSend(connection.ws, responseEnvelope(type, payload, state, crypto.randomUUID()));
    }
  }

  // Broadcast a presence change, choosing the gameplay message that describes it.
  function publishPresence(roomId, priorPaused) {
    const state = registry.getState(roomId);
    if (!state) return;
    const paused = !!state.round?.paused;
    // A terminal round never pauses or resumes; the tick loop owns `round_ended`.
    const type = !state.round
      ? 'lobby_state'
      : state.round.outcome !== null
        ? 'state_tick'
        : paused && !priorPaused
          ? 'round_paused'
          : !paused && priorPaused
            ? 'round_resumed'
            : 'state_tick';
    broadcastRoom(roomId, type, state);
  }

  // Send a correlated action reply and remember it for same-socket retries.
  function sendReply(connection, envelope, type, payload, state) {
    const response = responseEnvelope(type, { ...payload, requestId: envelope.id }, state, envelope.id);
    safeSend(connection.ws, response);
    cacheResponse(connection, envelope, response);
  }

  // Send a typed rejection, caching it when a request ID is available.
  function sendError(connection, envelope, code, message, retryable = false) {
    const state = connection.bound ? registry.getState(connection.bound.roomId) : null;
    const response = responseEnvelope('error', { code, message, retryable, requestId: envelope?.id || undefined }, state, envelope?.id || crypto.randomUUID());
    safeSend(connection.ws, response);
    if (envelope?.id) cacheResponse(connection, envelope, response);
  }

  // Keep the last 128 request fingerprints and replies on this socket only.
  function cacheResponse(connection, envelope, response) {
    if (!envelope?.id || connection.cache.has(envelope.id)) return;
    // A duplicate-ID rejection belongs to a different request that happens to
    // reuse this ID. It must not reserve or replace the entry owned by the
    // original request still in flight, or that request's real reply could no
    // longer be replayed for an exact retransmission.
    if (connection.inflight.has(envelope.id) && connection.inflight.get(envelope.id) !== JSON.stringify(envelope)) return;
    connection.cache.set(envelope.id, { fingerprint: JSON.stringify(envelope), response });
    // shortcut: retries cover this socket’s last 128 IDs; the round ledger covers logical checks.
    while (connection.cache.size > MAX_REQUEST_CACHE) connection.cache.delete(connection.cache.keys().next().value);
  }

  // Translate registry/round errors into protocol errors without exposing internals.
  function fail(connection, envelope, error) {
    if (error instanceof LobbyError) return sendError(connection, envelope, error.code, error.message, error.retryable);
    if (error instanceof RoundError) return sendError(connection, envelope, error.code, error.message, error.retryable);
    return sendError(connection, envelope, 'bad_request', 'invalid_request');
  }

  // Reject extra action fields before they reach the room registry.
  function assertPayloadKeys(payload, allowed) {
    if (Object.keys(payload).some((key) => !allowed.includes(key))) throw new LobbyError('bad_request', 'unexpected_payload_field');
  }

  // Require exact slot identities and bounded string edits. The panel comes from
  // the room's private selection, so language and grammar cannot be supplied by
  // the client.
  function validateCheckPayload(panel, payload) {
    if (typeof payload.panelId !== 'string' || !payload.panelId) throw new LobbyError('bad_request', 'invalid_panel_id');
    if (typeof payload.checkId !== 'string' || !CHECK_ID_PATTERN.test(payload.checkId)) throw new LobbyError('bad_request', 'invalid_check_id');
    const edits = payload.edits;
    if (!edits || typeof edits !== 'object' || Array.isArray(edits)) throw new LobbyError('bad_request', 'invalid_edits');
    const slotIds = panel.slots.map((slot) => slot.slotId);
    const keys = Object.keys(edits);
    if (keys.length !== slotIds.length || keys.some((key) => !slotIds.includes(key))) {
      throw new LobbyError('bad_request', 'invalid_edits');
    }
    const clean = {};
    for (const slotId of slotIds) {
      const text = edits[slotId];
      if (typeof text !== 'string') throw new LobbyError('bad_request', 'invalid_edits');
      if (Buffer.byteLength(text, 'utf8') > MAX_EDIT_BYTES) throw new LobbyError('payload_too_large', 'edit_exceeds_1_kib');
      clean[slotId] = text;
    }
    return clean;
  }

  // Verify socket ownership, room identity, and round freshness before an action.
  function boundState(connection, envelope) {
    const bound = connection.bound;
    if (!bound) throw new LobbyError('unauthorized', 'handshake_required');
    if (envelope.roomId !== bound.roomId) throw new LobbyError('unauthorized', 'room_mismatch');
    const state = registry.getState(bound.roomId);
    if (!state) throw new LobbyError('unauthorized', 'room_not_found');
    if (envelope.roundNo !== (state.round?.roundNo || 0)) throw new LobbyError('stale_round', 'stale_round');
    if (!registry.isCurrentSocket(bound.participantId, connection.ws)) throw new LobbyError('unauthorized', 'session_superseded');
    return state;
  }

  // Count every incoming frame, including retries, against the rolling rate limit.
  function takeRateSlot(connection) {
    const now = Date.now();
    connection.messageTimes = connection.messageTimes.filter((timestamp) => now - timestamp < 1000);
    if (connection.messageTimes.length >= MAX_MESSAGES_PER_SECOND) return false;
    connection.messageTimes.push(now);
    return true;
  }

  // Bind the authenticated socket and privately return its credential and room state.
  function sendHandshake(connection, envelope, kind, participant) {
    const state = participant.lobbyState;
    const payload = {
      roomId: participant.roomId,
      joinCode: participant.joinCode,
      joinUrl: participant.joinUrl,
      participantId: participant.participantId,
      resumeToken: participant.resumeToken,
      lobbyState: state,
      // Resume reuses the room's stored panels; it never selects new ones.
      roleView: roleViewFor(state, participant.participantId),
    };
    clearTimeout(connection.handshakeTimer);
    connection.handshakeTimer = null;
    connection.bound = { roomId: participant.roomId, participantId: participant.participantId };
    registry.bindSocket(participant.participantId, connection.ws);
    options.onBound?.(participant, connection.ws);
    sendReply(connection, envelope, kind, payload, state);
  }

  // Validate a frame, handle cached retries, then dispatch the permitted action.
  async function handleMessage(connection, data, isBinary) {
    const withinRate = takeRateSlot(connection);
    if (data.length > MAX_FRAME_BYTES) {
      sendError(connection, null, withinRate ? 'payload_too_large' : 'rate_limited', withinRate ? 'frame_exceeds_32_kib' : 'message_rate_exceeded', !withinRate);
      connection.ws.close(1009, 'payload too large');
      return;
    }
    let envelope;
    try {
      if (isBinary) throw new LobbyError('bad_request', 'text_frames_required');
      envelope = JSON.parse(data.toString('utf8'));
      if (
        !envelope || typeof envelope !== 'object' || Array.isArray(envelope) ||
        Object.keys(envelope).some((key) => !['v', 'id', 'type', 'roomId', 'roundNo', 'payload'].includes(key)) ||
        envelope.v !== 1 ||
        typeof envelope.id !== 'string' || !/^[\w.-]{1,128}$/.test(envelope.id) ||
        typeof envelope.type !== 'string' || typeof envelope.roomId !== 'string' ||
        !Number.isInteger(envelope.roundNo) || envelope.roundNo < 0 ||
        !Object.hasOwn(envelope, 'payload') || !envelope.payload ||
        typeof envelope.payload !== 'object' || Array.isArray(envelope.payload)
      ) {
        throw new LobbyError('bad_request', 'invalid_envelope');
      }
      if (options.sharedTransport && ['create_room', 'join'].includes(envelope.type)) {
        throw new LobbyError('bad_request', 'use_shared_room_lifecycle');
      }
    } catch (error) {
      sendError(connection, envelope, withinRate ? (error instanceof LobbyError ? error.code : 'bad_request') : 'rate_limited', withinRate ? (error instanceof LobbyError ? error.message : 'invalid_json') : 'message_rate_exceeded', !withinRate);
      return;
    }

    const fingerprint = JSON.stringify(envelope);
    const cached = connection.cache.get(envelope.id);
    if (!withinRate) {
      sendError(connection, envelope, 'rate_limited', 'message_rate_exceeded', true);
      return;
    }
    if (cached) {
      if (cached.fingerprint === fingerprint) safeSend(connection.ws, cached.response);
      else sendError(connection, envelope, 'bad_request', 'duplicate_request_id');
      return;
    }
    connection.lastMessageAt = Date.now();
    if (connection.bound) {
      const prior = registry.getState(connection.bound.roomId);
      const participant = prior?.participants.find((p) => p.participantId === connection.bound.participantId);
      if (participant?.connection !== 'connected' && registry.isCurrentSocket(connection.bound.participantId, connection.ws)) {
        // Traffic proves the socket is alive again; noteConnection shrinks the
        // recovery window before the state is rebuilt.
        const state = registry.noteConnection(connection.bound.participantId, 'connected');
        if (state) publishPresence(state.roomId, !!prior?.round?.paused);
      }
    }

    try {
      if (['create_room', 'join', 'resume'].includes(envelope.type)) {
        if (connection.bound) throw new LobbyError('bad_request', 'socket_already_authenticated');
        if (envelope.roomId !== '' || envelope.roundNo !== 0) throw new LobbyError('bad_request', 'handshake_room_must_be_empty');
        if (envelope.type === 'create_room') {
          assertPayloadKeys(envelope.payload, ['displayName']);
          const participant = registry.createRoom(envelope.payload.displayName);
          sendHandshake(connection, envelope, 'room_created', participant);
          broadcastRoom(participant.roomId);
          return;
        }
        if (envelope.type === 'join') {
          assertPayloadKeys(envelope.payload, ['joinCode', 'displayName']);
          const participant = registry.joinRoom(envelope.payload.joinCode, envelope.payload.displayName);
          sendHandshake(connection, envelope, 'joined', participant);
          broadcastRoom(participant.roomId);
          return;
        }
        assertPayloadKeys(envelope.payload, ['resumeToken']);
        const resumed = registry.resume(envelope.payload.resumeToken);
        // The registry has revoked old ownership, so a delayed close cannot disconnect the replacement.
        if (resumed.displacedSocket && resumed.displacedSocket !== connection.ws) {
          safeSend(resumed.displacedSocket, responseEnvelope('error', { code: 'unauthorized', message: 'session_taken_over', retryable: false }, null, crypto.randomUUID()));
          resumed.displacedSocket.close(4001, 'session taken over');
        }
        sendHandshake(connection, envelope, 'resumed', resumed.participant);
        broadcastRoom(resumed.participant.roomId);
        return;
      }

      const before = boundState(connection, envelope);
      switch (envelope.type) {
        case 'set_config': {
          const state = registry.setConfig(connection.bound.participantId, envelope.payload);
          sendReply(connection, envelope, 'lobby_state', { ...state, roleView: roleViewFor(state, connection.bound.participantId) }, state);
          broadcastRoom(state.roomId);
          return;
        }
        case 'set_ready': {
          assertPayloadKeys(envelope.payload, ['ready']);
          const state = registry.setReady(connection.bound.participantId, envelope.payload.ready);
          sendReply(connection, envelope, 'lobby_state', { ...state, roleView: roleViewFor(state, connection.bound.participantId) }, state);
          broadcastRoom(state.roomId);
          return;
        }
        case 'start_round': {
          assertPayloadKeys(envelope.payload, []);
          const state = registry.startRound(connection.bound.participantId);
          sendReply(connection, envelope, 'round_started', { lobbyState: state, roleView: roleViewFor(state, connection.bound.participantId) }, state);
          broadcastRoom(state.roomId);
          return;
        }
        case 'heartbeat': {
          assertPayloadKeys(envelope.payload, []);
          sendReply(connection, envelope, 'heartbeat_ack', { serverTime: Date.now() }, before);
          return;
        }
        case 'select_panel': {
          assertPayloadKeys(envelope.payload, ['panelId']);
          const state = registry.selectPanel(connection.bound.participantId, envelope.payload.panelId);
          sendReply(connection, envelope, 'lobby_state', { ...state, roleView: roleViewFor(state, connection.bound.participantId) }, state);
          broadcastRoom(state.roomId, 'panel_update', state);
          return;
        }
        case 'pause': {
          assertPayloadKeys(envelope.payload, []);
          const state = registry.pauseRound(connection.bound.participantId);
          sendReply(connection, envelope, 'lobby_state', { ...state, roleView: roleViewFor(state, connection.bound.participantId) }, state);
          broadcastRoom(state.roomId, 'round_paused', state);
          return;
        }
        case 'resume_round': {
          assertPayloadKeys(envelope.payload, []);
          const state = registry.resumeRound(connection.bound.participantId);
          sendReply(connection, envelope, 'lobby_state', { ...state, roleView: roleViewFor(state, connection.bound.participantId) }, state);
          // A still-missing participant keeps play paused, and a terminal round
          // cannot resume, so report updated state rather than a false resume.
          // Only a paused-to-running change is a real transition; resuming an
          // already running round (or repeating a resume) emits no extra event.
          const wasPaused = !!before.round?.paused;
          const resumed = wasPaused && !!state.round && !state.round.paused && state.round.outcome === null;
          broadcastRoom(state.roomId, resumed ? 'round_resumed' : 'state_tick', state);
          return;
        }
        case 'return_to_lobby': {
          assertPayloadKeys(envelope.payload, []);
          // Deliver the round's private settlements and terminal event before the
          // lobby discards the live round. The publication guard still makes
          // `round_ended` exactly once per round.
          flushRound(connection.bound.roomId);
          const state = registry.returnToLobby(connection.bound.participantId);
          sendReply(connection, envelope, 'lobby_state', { ...state, roleView: roleViewFor(state, connection.bound.participantId) }, state);
          broadcastRoom(state.roomId);
          return;
        }
        case 'leave_room': {
          // Shared admission stays with CodeBox; only players may explicitly
          // release their seat here. Hosts still use the shared END_ROOM action.
          if (options.sharedTransport && registry.getState(connection.bound.roomId)?.participants.find(p => p.participantId === connection.bound.participantId)?.slot !== 'player') {
            throw new LobbyError('bad_request', 'use_shared_room_lifecycle');
          }

          // Proposed protocol addition: explicit departure from the lobby/results.
          // The old credential and seat are revoked before this socket can join
          // or resume elsewhere.
          assertPayloadKeys(envelope.payload, []);
          // Eligibility is checked by the registry first. The callback then
          // drains pending settlements and publishes `round_ended` exactly once
          // before a host departure deletes the room or closes its recipients.
          const leaving = registry.leaveRoom(
            connection.bound.participantId,
            (roomId) => flushRound(roomId),
          );
          safeSend(connection.ws, responseEnvelope('left_room', { roomId: leaving.roomId, requestId: envelope.id }, null, envelope.id));
          connection.bound = null;
          connection.cache.clear();
          connection.inflight.clear();
          // The departed socket may now join elsewhere, but an idle unbound socket
          // must not hold a connection slot indefinitely.
          connection.handshakeTimer = setTimeout(() => {
            if (!connection.bound && connection.ws.readyState !== WebSocket.CLOSED) connection.ws.terminate();
          }, handshakeTimeoutMs);
          connection.handshakeTimer.unref?.();
          for (const ws of leaving.sockets) {
            if (ws === connection.ws) continue;
            for (const other of connections) if (other.ws === ws) other.bound = null;
            safeSend(ws, responseEnvelope('error', { code: 'unauthorized', message: 'room_closed', retryable: false }, null, crypto.randomUUID()));
            ws.close(4002, 'room closed');
          }
          if (!leaving.roomDeleted) broadcastRoom(leaving.roomId);
          return;
        }
        case 'swap_roles': {
          assertPayloadKeys(envelope.payload, []);
          const state = registry.swapRoles(connection.bound.participantId);
          sendReply(connection, envelope, 'lobby_state', { ...state, roleView: roleViewFor(state, connection.bound.participantId) }, state);
          broadcastRoom(state.roomId);
          return;
        }
        case 'get_check_status': {
          // Private reconciliation only: never submits, never re-evaluates edits,
          // and exposes nothing about another participant's checks.
          assertPayloadKeys(envelope.payload, ['checkRoundNo', 'panelId', 'checkId']);
          const { checkRoundNo, panelId, checkId } = envelope.payload;
          const reply = registry.lookupCheck(connection.bound.participantId, checkRoundNo, panelId, checkId);
          sendReply(connection, envelope, CHECK_STATUS_REPLY_TYPE, {
            checkRoundNo,
            panelId,
            checkId,
            ...reply,
            lobbyState: before,
          }, before);
          return;
        }
        case 'submit_check': {
          assertPayloadKeys(envelope.payload, ['panelId', 'checkId', 'edits']);
          const participant = before.participants.find((p) => p.participantId === connection.bound.participantId);
          // Only the Programmer may submit; the host and Spec Holder never own edits.
          if (!participant || participant.role !== 'programmer') throw new LobbyError('wrong_role', 'programmer_only_action');
          // Resolve the panel from this room's stored selection before trusting any ID.
          // Passing the logical check ID lets an already accepted check replay
          // after the round turns terminal; new IDs are still rejected by phase.
          const panel = registry.findRoundPanel(connection.bound.roomId, envelope.roundNo, envelope.payload.panelId, envelope.payload.checkId);
          const edits = validateCheckPayload(panel, envelope.payload);
          const roomId = connection.bound.roomId;
          // An identical retry of a still-pending request waits for the original
          // completion instead of receiving check_busy or overwriting its reply.
          if (connection.inflight.has(envelope.id)) {
            if (connection.inflight.get(envelope.id) === fingerprint) return;
            throw new LobbyError('bad_request', 'duplicate_request_id');
          }
          connection.inflight.set(envelope.id, fingerprint);
          let admitted;
          try {
            // Admission is synchronous and writes the pending ledger entry before
            // any yield, so ticks, snapshots and reconnects cannot lose it. The
            // round itself enforces one in-flight check per room.
            admitted = registry.admitCheck(connection.bound.participantId, envelope.roundNo, {
              checkId: envelope.payload.checkId,
              panelId: panel.panelId,
              participantId: connection.bound.participantId,
              requestId: envelope.id,
              edits,
            });
          } catch (error) {
            connection.inflight.delete(envelope.id);
            throw error;
          }

          if (admitted.kind === 'waiting') {
            connection.inflight.delete(envelope.id);
            return;
          }
          if (admitted.kind === 'replay' || admitted.kind === 'solved') {
            // Stored verdict replayed; no checker run and no chance cost.
            connection.inflight.delete(envelope.id);
            const response = sendCheckResult(connection, admitted.event, envelope.id);
            // Cache the correlated reply with this request's fingerprint so a
            // changed payload under the same transport ID cannot execute a check.
            cacheResponse(connection, envelope, response);
            return;
          }

          try {
            // Yield once so a genuinely overlapping submission observes the guard.
            await new Promise((resolve) => setImmediate(resolve));
            // Test-only gate at the same continuation; production has no gate.
            if (checkGate) await checkGate({ roomId, checkId: envelope.payload.checkId, requestId: envelope.id });
            const verdict = checkPanel(panel, edits);
            // The round decides whether this verdict may still apply; at/after
            // expiry it is stored as timeout_rejected with no chance cost, and a
            // paused round holds it until the host resumes.
            const settlement = registry.settleCheck(roomId, envelope.roundNo, envelope.payload.checkId, verdict);
            if (settlement.status === 'none') throw new LobbyError('bad_request', 'check_not_found');
            // A buffered result keeps the check pending; it is delivered once the
            // round resumes, or settled as timeout_rejected at expiry. A queued
            // verdict is delivered by the tick loop and must not also be sent here.
            if (settlement.status === 'settled') {
              // The socket that sent the request may have been superseded while the
              // checker ran, so resolve the participant's current connection.
              const target = connectionFor(settlement.event.participantId);
              if (target) {
                const response = sendCheckResult(target, settlement.event, envelope.id);
                cacheResponse(connection, envelope, response);
              }
            }
          } finally {
            connection.inflight.delete(envelope.id);
          }
          broadcastRoom(roomId, 'panel_update');
          return;
        }
        default:
          throw new LobbyError('bad_request', 'unsupported_message_type');
      }
    } catch (error) {
      fail(connection, envelope, error);
    }
  }

  // Select the recipient’s own station description, private panel projection,
  // full Spec Holder manual and (after a terminal round) results.
  function roleViewFor(state, participantId) {
    const participant = state.participants.find((p) => p.participantId === participantId);
    const role = participant?.role || 'host';
    const extras = {};
    if (role === 'specHolder') extras.manualEntries = registry.manualEntriesFor(participantId);
    const result = registry.resultFor(participantId);
    if (result) {
      // Hosts receive the aggregate alone; players also receive the original-bug
      // explanation of each selected panel.
      extras.results = result.explanations.length
        ? { ...result.aggregate, explanations: result.explanations }
        : result.aggregate;
    }
    return roleView(role, registry.panelContentFor(participantId), extras);
  }

  // Unauthenticated sockets have one absolute deadline, even after rejected requests.
  function attachConnection(ws, participant) {
    const connection = { ws, bound: null, cache: new Map(), inflight: new Map(), messageTimes: [], lastMessageAt: Date.now(), lastPingAt: 0 };
    if (connections.size >= maxConnections) {
      ws.close(1013, 'server busy');
      return;
    }
    connections.add(connection);
    connection.handshakeTimer = setTimeout(() => {
      if (!connection.bound && ws.readyState !== WebSocket.CLOSED) ws.terminate();
    }, handshakeTimeoutMs);
    connection.handshakeTimer.unref?.();
    connection.onMessage = (data, isBinary) => {
      if (options.sharedTransport) {
        try { if (JSON.parse(data.toString()).v !== 1) return; } catch { return; }
      }
      void handleMessage(connection, data, isBinary);
    };
    ws.on('message', connection.onMessage);
    connection.onClose = () => {
      clearTimeout(connection.handshakeTimer);
      connection.handshakeTimer = null;
      connections.delete(connection);
      if (!connection.bound) return;
      const roomId = connection.bound.roomId;
      const prior = registry.getState(roomId);
      // A close during an active round freezes the positive remaining time and
      // opens the recovery window — unless the deadline already passed.
      const state = registry.disconnect(connection.bound.participantId, ws);
      if (state) publishPresence(roomId, !!prior?.round?.paused);
    };
    ws.on('close', connection.onClose);
    ws.on('error', () => {});
    if (participant) {
      sendHandshake(connection, { id: crypto.randomUUID() }, 'joined', participant);
      broadcastRoom(participant.roomId);
    }
    return (data) => handleMessage(connection, data, false);
  }
  wss.on('connection', (ws) => attachConnection(ws));
  // Shared CodeBox has already admitted this socket; keep the same identity and transport.
  httpServer.attachParticipant = attachConnection;
  httpServer.publishRoom = broadcastRoom;
  httpServer.detachParticipant = (ws) => {
    for (const connection of connections) {
      if (connection.ws !== ws) continue;
      clearTimeout(connection.handshakeTimer);
      connection.bound = null;
      ws.off('message', connection.onMessage);
      ws.off('close', connection.onClose);
      connections.delete(connection);
    }
  };

  // Presence monitoring only. Round deadlines are owned by the tick loop below.
  heartbeatTimer = setInterval(() => {
    const now = Date.now();
    for (const connection of connections) {
      if (!connection.bound || connection.ws.readyState !== WebSocket.OPEN) continue;
      const elapsed = now - connection.lastMessageAt;
      const roomId = connection.bound.roomId;
      if (elapsed >= 45000) {
        const prior = registry.getState(roomId);
        const state = registry.disconnect(connection.bound.participantId, connection.ws);
        if (state) publishPresence(roomId, !!prior?.round?.paused);
        connection.ws.close(4000, 'heartbeat timeout');
      } else if (elapsed >= 30000) {
        const state = registry.noteConnection(connection.bound.participantId, 'reconnecting');
        if (state) broadcastRoom(roomId, 'lobby_state', state);
      } else if (elapsed >= 10000 && now - connection.lastPingAt >= 10000) {
        safeSend(connection.ws, responseEnvelope('heartbeat', { serverTime: now }, registry.getState(roomId), crypto.randomUUID()));
        connection.lastPingAt = now;
      }
    }
    sweepRetired();
  }, 1000);
  heartbeatTimer.unref?.();

  // Authoritative round clock. Four publishes per second; expiry, chance
  // exhaustion and defusal all happen through this single sampled transition, so
  // there is exactly one terminal outcome per round.
  tickTimer = setInterval(() => {
    if (closing) return;
    for (const roomId of registry.activeRoomIds()) flushRound(roomId);
  }, tickMs);
  tickTimer.unref?.();

  const originalClose = httpServer.close.bind(httpServer);
  // Stop timers and terminate WebSockets before closing the HTTP listener.
  httpServer.close = function close(callback) {
    if (!closing) {
      closing = true;
      clearInterval(heartbeatTimer);
      clearInterval(tickTimer);
      for (const connection of connections) {
        clearTimeout(connection.handshakeTimer);
        connection.handshakeTimer = null;
        connection.ws.terminate();
      }
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    }
    return originalClose(callback);
  };

  return httpServer;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const server = createServer();
  server.listen(port, '0.0.0.0', () => process.stdout.write(`Alt+C4 backend listening on ${port}\n`));
}

module.exports = { createServer, CHECK_STATUS_REPLY_TYPE };
