"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LobbyRegistry = exports.LobbyError = void 0;
const puzzles_1 = require("./puzzles");
const round_1 = require("./round");
const DEFAULT_CONFIG = { durationSec: 300, panelCount: 3, language: 'java' };
const MAX_DISPLAY_NAME = 200;
const MIN_PANELS = 3;
const MAX_PANELS = 5;
// A lost rotation reply can be retried with the old credential inside the same
// window as an in-round disconnect, without extending either window.
const DEFAULT_RESUME_REPLAY_MS = 45_000;
// Disconnected seats outside a live round remain reserved for five minutes, so a
// reload or short outage cannot let a stranger take the seat or delete the room.
const DEFAULT_SEAT_RETENTION_MS = 300_000;
class LobbyError extends Error {
    code;
    retryable;
    // Carry a protocol error code and retry policy from the registry to the transport.
    constructor(code, message, retryable = false) {
        super(message);
        this.code = code;
        this.retryable = retryable;
        this.name = 'LobbyError';
    }
}
exports.LobbyError = LobbyError;
/** In-memory room, identity, permission, round and settlement state. */
class LobbyRegistry {
    rooms = new Map();
    roomByCode = new Map();
    tokens = new Map();
    tokenReplays = new Map();
    // At most one consumed credential per participant is retained, so rotation
    // cannot grow retry history without bound.
    replayByParticipant = new Map();
    sockets = new Map();
    absentSince = new Map();
    factories;
    clock;
    resumeReplayMs;
    seatRetentionMs;
    // Accept identity/randomness/time factories so room rules stay independent of
    // WebSockets and of the wall clock.
    constructor(factories) {
        this.factories = factories;
        this.clock = factories.clock ?? (() => performance.now());
        this.resumeReplayMs = factories.resumeReplayMs ?? DEFAULT_RESUME_REPLAY_MS;
        this.seatRetentionMs = factories.seatRetentionMs ?? DEFAULT_SEAT_RETENTION_MS;
    }
    // Use the actual listening address for links created after an ephemeral-port startup.
    setBaseUrl(baseUrl) {
        this.factories.baseUrl = baseUrl;
    }
    // Create a lobby and host identity, returning the host’s credential privately.
    createRoom(displayName) {
        const name = validateName(displayName);
        const maxRooms = this.factories.maxRooms ?? 500;
        if (this.rooms.size >= maxRooms)
            throw new LobbyError('not_joinable', 'room_capacity_reached');
        const roomId = this.uniqueRoomId();
        const joinCode = this.uniqueJoinCode();
        const joinUrl = `${this.factories.baseUrl.replace(/\/$/, '')}/?code=${joinCode}`;
        const host = this.newParticipant(name, 'host', 'host');
        const room = {
            roomId,
            joinCode,
            joinUrl,
            phase: 'lobby',
            roundNo: 0,
            participants: [host],
            config: { ...DEFAULT_CONFIG },
            round: null,
            roundPanels: null,
            rounds: new Map(),
            snapshotRevision: 0,
            publishedRoundKey: null,
            roundEndPublished: false,
        };
        this.rooms.set(roomId, room);
        this.roomByCode.set(joinCode, roomId);
        const resumeToken = this.issueToken(roomId, host.participantId);
        return { roomId, joinCode, joinUrl, participantId: host.participantId, resumeToken, role: 'host', lobbyState: this.state(room) };
    }
    // Fill a player seat and assign the role complementary to the first player.
    joinRoom(joinCode, displayName) {
        if (typeof joinCode !== 'string' || !/^[A-Z2-9]{6}$/.test(joinCode)) {
            throw new LobbyError('bad_request', 'invalid_join_code');
        }
        const roomId = this.roomByCode.get(joinCode);
        const room = roomId ? this.rooms.get(roomId) : undefined;
        if (!room)
            throw new LobbyError('not_joinable', 'room_not_found', true);
        if (room.phase !== 'lobby')
            throw new LobbyError('not_joinable', 'room_already_started', true);
        const playerCount = room.participants.filter((p) => p.slot === 'player').length;
        if (playerCount >= 2)
            throw new LobbyError('room_full', 'room_full');
        const player = this.newParticipant(validateName(displayName), 'player', null);
        room.participants.push(player);
        if (playerCount === 0) {
            player.role = this.factories.choosePlayerRoles()[0];
        }
        else {
            const first = room.participants.find((p) => p.slot === 'player');
            player.role = first?.role === 'specHolder' ? 'programmer' : 'specHolder';
        }
        const resumeToken = this.issueToken(room.roomId, player.participantId);
        return {
            roomId: room.roomId,
            joinCode: room.joinCode,
            joinUrl: room.joinUrl,
            participantId: player.participantId,
            resumeToken,
            role: player.role ?? 'specHolder',
            lobbyState: this.touch(room),
        };
    }
    // Rotate a valid credential and return the old socket for the transport to
    // displace. If the reply carrying the new credential is lost, the old
    // credential replays this same rotation once inside the bounded window; it
    // never rotates again or repeats gameplay effects.
    resume(token) {
        if (typeof token !== 'string' || token.length < 32 || token.length > 128) {
            throw new LobbyError('invalid_resume_token', 'invalid_resume_token');
        }
        const now = this.clock();
        const replay = this.tokenReplays.get(token);
        if (replay) {
            if (replay.expiresAt !== undefined && replay.expiresAt <= now) {
                this.dropReplay(token);
                throw new LobbyError('invalid_resume_token', 'invalid_resume_token');
            }
            const room = this.rooms.get(replay.roomId);
            const participant = room?.participants.find((p) => p.participantId === replay.participantId);
            const replacement = replay.replacement ? this.tokens.get(replay.replacement) : undefined;
            if (!room ||
                !participant ||
                !replacement ||
                replacement.roomId !== replay.roomId ||
                replacement.participantId !== replay.participantId) {
                this.dropReplay(token);
                throw new LobbyError('invalid_resume_token', 'invalid_resume_token');
            }
            return this.claimSeat(room, participant, replay.replacement);
        }
        const record = this.tokens.get(token);
        if (!record)
            throw new LobbyError('invalid_resume_token', 'invalid_resume_token');
        const room = this.rooms.get(record.roomId);
        const participant = room?.participants.find((p) => p.participantId === record.participantId);
        if (!room || !participant) {
            this.tokens.delete(token);
            throw new LobbyError('invalid_resume_token', 'invalid_resume_token');
        }
        const resumeToken = this.issueToken(room.roomId, participant.participantId);
        this.tokens.delete(token);
        // Retain only this participant's latest consumed credential. A later
        // rotation revokes the older replay instead of growing a token history.
        this.rememberReplay(token, {
            ...record,
            replacement: resumeToken,
            expiresAt: now + this.resumeReplayMs,
        });
        return this.claimSeat(room, participant, resumeToken);
    }
    // Take ownership for a successful resume, whether fresh or replayed. Removing
    // the previous owner before binding makes its delayed close harmless.
    claimSeat(room, participant, resumeToken) {
        const displacedSocket = this.sockets.get(participant.participantId);
        this.sockets.delete(participant.participantId);
        participant.connection = 'connected';
        this.absentSince.delete(participant.participantId);
        // A returning participant shrinks the recovery window before the snapshot
        // is built, so the resumed payload carries the post-resume time/chances.
        room.round?.noteConnected(participant.participantId);
        const privateParticipant = {
            roomId: room.roomId,
            joinCode: room.joinCode,
            joinUrl: room.joinUrl,
            participantId: participant.participantId,
            resumeToken,
            role: participant.role ?? 'host',
            lobbyState: this.touch(room),
        };
        return { participant: privateParticipant, displacedSocket };
    }
    // Associate a known participant with the socket that now owns that identity.
    bindSocket(participantId, socket) {
        if (!this.findParticipant(participantId))
            throw new LobbyError('unauthorized', 'session_not_found');
        this.sockets.set(participantId, socket);
    }
    // Check ownership so a superseded socket cannot act or receive room broadcasts.
    isCurrentSocket(participantId, socket) {
        return this.sockets.get(participantId) === socket;
    }
    // Mark the current socket’s participant offline without disconnecting its replacement.
    // During an active round this starts the 45-second recovery window.
    disconnect(participantId, socket) {
        if (this.sockets.get(participantId) !== socket)
            return null;
        this.sockets.delete(participantId);
        const found = this.findParticipant(participantId);
        if (!found)
            return null;
        found.participant.connection = 'disconnected';
        if (!this.absentSince.has(participantId))
            this.absentSince.set(participantId, this.clock());
        found.room.round?.noteDisconnected(participantId);
        return this.touch(found.room);
    }
    // Update the public connection indicator used by the transport’s heartbeat checks.
    setConnection(participantId, connection) {
        const found = this.findParticipant(participantId);
        if (!found)
            return null;
        found.participant.connection = connection;
        return this.touch(found.room);
    }
    // Heartbeat detection can mark a participant `reconnecting` before the socket
    // closes; only the real close/`disconnected` state arms the recovery window.
    noteConnection(participantId, connection) {
        const found = this.findParticipant(participantId);
        if (!found)
            return null;
        found.participant.connection = connection;
        if (connection === 'disconnected') {
            if (!this.absentSince.has(participantId))
                this.absentSince.set(participantId, this.clock());
            found.room.round?.noteDisconnected(participantId);
        }
        else if (connection === 'connected') {
            this.absentSince.delete(participantId);
            found.room.round?.noteConnected(participantId);
        }
        return this.touch(found.room);
    }
    // Validate host settings and clear player readiness only when settings change.
    setConfig(participantId, patch) {
        const { room, participant } = this.requireBoundParticipant(participantId);
        if (participant.slot !== 'host')
            throw new LobbyError('wrong_role', 'host_only_action');
        if (room.phase !== 'lobby')
            throw new LobbyError('not_joinable', 'room_not_in_lobby');
        if (!patch || typeof patch !== 'object' || Array.isArray(patch))
            throw new LobbyError('bad_request', 'invalid_config');
        const values = patch;
        const keys = Object.keys(values);
        if (!keys.length || keys.some((key) => !['durationSec', 'panelCount', 'language'].includes(key))) {
            throw new LobbyError('bad_request', 'invalid_config');
        }
        const next = { ...room.config };
        if ('durationSec' in values) {
            const value = values.durationSec;
            if (!Number.isInteger(value) || value < 120 || value > 900 || value % 30 !== 0) {
                throw new LobbyError('bad_request', 'invalid_config');
            }
            next.durationSec = value;
        }
        if ('panelCount' in values) {
            const value = values.panelCount;
            // Release configuration allows 3–5 panels; two-panel rounds are gone.
            if (!Number.isInteger(value) || value < MIN_PANELS || value > MAX_PANELS) {
                throw new LobbyError('bad_request', 'invalid_config');
            }
            next.panelCount = value;
        }
        if ('language' in values) {
            const value = values.language;
            if (value !== 'java' && value !== 'cpp' && value !== 'python')
                throw new LobbyError('bad_request', 'invalid_config');
            next.language = value;
        }
        if (next.durationSec !== room.config.durationSec || next.panelCount !== room.config.panelCount || next.language !== room.config.language) {
            room.config = next;
            for (const p of room.participants)
                if (p.slot === 'player')
                    p.ready = false;
        }
        return this.touch(room);
    }
    // Update one participant’s readiness while the room is still in the lobby.
    setReady(participantId, ready) {
        const { room, participant } = this.requireBoundParticipant(participantId);
        if (room.phase !== 'lobby')
            throw new LobbyError('not_joinable', 'room_not_in_lobby');
        if (typeof ready !== 'boolean')
            throw new LobbyError('bad_request', 'ready_must_be_boolean');
        participant.ready = ready;
        return this.touch(room);
    }
    // Apply the host start gate once, then choose this round's private panels and
    // create the server-owned round. Selection is prepared before any mutation so
    // a catalog failure leaves the lobby exactly as it was and can be retried.
    startRound(participantId) {
        const { room, participant } = this.requireBoundParticipant(participantId);
        if (participant.slot !== 'host')
            throw new LobbyError('wrong_role', 'host_only_action');
        const state = this.state(room);
        if (room.phase !== 'lobby' || !state.canStart)
            throw new LobbyError('not_joinable', state.startBlockedReason ?? 'room_not_in_lobby', true);
        let roundPanels;
        try {
            roundPanels = (0, puzzles_1.selectPanels)(room.config.language, room.config.panelCount, this.factories.random ?? Math.random, this.factories.catalog);
        }
        catch (error) {
            if (error instanceof puzzles_1.CatalogError)
                throw new LobbyError('not_joinable', 'catalog_unavailable', true);
            throw error;
        }
        const roundNo = room.roundNo + 1;
        const round = new round_1.AltRound({
            roundNo,
            durationMs: room.config.durationSec * 1000,
            clock: this.clock,
            recoveryMs: this.factories.recoveryMs,
            maxChecks: this.factories.maxChecksPerRound,
            panels: roundPanels.map((panel) => ({
                panelId: panel.panelId,
                manualId: (0, puzzles_1.manualIdFor)(panel),
                title: panel.title,
                language: panel.language,
                difficulty: panel.difficulty ?? 'easy',
            })),
        });
        // Retain the previous round's ledger (and this one) for later lookups, but
        // drop anything older so storage stays bounded. `returnToLobby()` clears the
        // live round while leaving `rounds` intact, so the previous ledger must come
        // from there rather than from `room.round`.
        const retained = new Map();
        const previous = room.rounds.get(room.roundNo) ?? room.round;
        if (previous)
            retained.set(previous.roundNo, previous);
        retained.set(roundNo, round);
        room.rounds = retained;
        room.round = round;
        room.roundPanels = roundPanels;
        room.roundNo = roundNo;
        room.publishedRoundKey = null;
        room.roundEndPublished = false;
        room.phase = 'inRound';
        return this.touch(room);
    }
    // Return the explicit panel projection for this participant's role. Only the
    // owning room's stored selection is used, so a resume or snapshot cannot
    // reroll panels. Hosts receive aggregate metadata, never either private view.
    panelContentFor(participantId) {
        const found = this.findParticipant(participantId);
        if (!found || !found.room.roundPanels)
            return null;
        if (found.room.phase !== 'inRound' && found.room.phase !== 'results')
            return null;
        const panels = found.room.roundPanels;
        if (found.participant.role === 'specHolder')
            return panels.map(puzzles_1.specHolderPanelView);
        if (found.participant.role === 'programmer')
            return panels.map(puzzles_1.programmerPanelView);
        return panels.map(puzzles_1.publicPanelView);
    }
    // The Spec Holder browses the whole manual for the round's language, not only
    // the selected panels. Content stays brief/checklist; code is never included.
    manualEntriesFor(participantId) {
        const found = this.findParticipant(participantId);
        if (!found || found.participant.role !== 'specHolder')
            return [];
        if (found.room.phase !== 'inRound' && found.room.phase !== 'results')
            return [];
        return (0, puzzles_1.manualEntries)(found.room.config.language, this.factories.catalog);
    }
    // Terminal aggregate result plus (for players only) the original-bug
    // explanations of the selected panels. The host gets aggregates alone.
    resultFor(participantId) {
        const found = this.findParticipant(participantId);
        if (!found || !found.room.round || !found.room.roundPanels)
            return null;
        if (found.room.phase !== 'results')
            return null;
        const aggregate = found.room.round.aggregate();
        if (!aggregate)
            return null;
        const explanations = found.participant.slot === 'host'
            ? []
            : found.room.roundPanels.map((panel) => ({
                panelId: panel.panelId,
                manualId: (0, puzzles_1.manualIdFor)(panel),
                title: panel.title,
                explanation: panel.originalBugExplanation,
            }));
        return { aggregate, explanations };
    }
    // Authorize a check against this room and round, returning the private panel.
    // Another room's panel ID is unknown here, so no cross-room existence leak.
    findRoundPanel(roomId, roundNo, panelId, checkId) {
        const room = this.rooms.get(roomId);
        if (!room)
            throw new LobbyError('bad_request', 'room_not_found');
        if (room.roundNo !== roundNo)
            throw new LobbyError('stale_round', 'stale_round');
        // An already accepted logical check keeps its panel reachable after the round
        // turns terminal, so its owner can replay the stored verdict instead of being
        // told the round ended. A new check ID still hits the phase rejection here.
        const accepted = checkId !== undefined && room.rounds.get(roundNo)?.hasAcceptedCheck(checkId) === true;
        if (room.phase === 'results' && !accepted)
            throw new LobbyError('round_terminal', 'round_has_ended');
        if (room.phase !== 'inRound' && !accepted)
            throw new LobbyError('bad_request', 'not_in_round');
        const panel = room.roundPanels?.find((candidate) => candidate.panelId === panelId);
        if (!panel)
            throw new LobbyError('bad_request', 'unknown_panel');
        return panel;
    }
    // Register an accepted check before asynchronous checking can yield. `panelId`
    // is resolved by the transport from this room's stored selection.
    admitCheck(participantId, roundNo, input) {
        const { room } = this.requireBoundParticipant(participantId);
        if (room.roundNo !== roundNo)
            throw new LobbyError('stale_round', 'stale_round');
        if (!room.round)
            throw new LobbyError('bad_request', 'not_in_round');
        return room.round.admitCheck(input);
    }
    // Apply a settled verdict. A paused round buffers the result instead of
    // applying it, so the caller sends no verdict until a valid resume.
    settleCheck(roomId, roundNo, checkId, verdict) {
        const room = this.rooms.get(roomId);
        const round = room?.rounds.get(roundNo);
        if (!room || !round)
            return { status: 'none' };
        const outcome = round.settleCheck(checkId, verdict);
        if (room.round === round && outcome.status === 'settled')
            this.touch(room);
        return outcome;
    }
    // Private reconciliation lookup. Authorization is per participant and per
    // retained round; a foreign participant's check reads as not_found so this can
    // never confirm that someone else submitted anything.
    lookupCheck(participantId, checkRoundNo, panelId, checkId) {
        const found = this.findParticipant(participantId);
        if (!found)
            throw new LobbyError('unauthorized', 'session_not_bound');
        if (!Number.isInteger(checkRoundNo) || checkRoundNo < 1)
            throw new LobbyError('bad_request', 'invalid_check_round');
        if (typeof panelId !== 'string' || !panelId)
            throw new LobbyError('bad_request', 'invalid_panel_id');
        if (typeof checkId !== 'string' || !checkId)
            throw new LobbyError('bad_request', 'invalid_check_id');
        const round = found.room.rounds.get(checkRoundNo);
        if (!round)
            return { status: 'unavailable' };
        const record = round.lookupCheck({ checkId, participantId, panelId });
        if (!record)
            return { status: 'not_found' };
        return {
            status: record.status,
            ...(record.verdict ? { verdict: record.verdict } : {}),
            ...(record.cancelReason ? { cancelReason: record.cancelReason } : {}),
        };
    }
    // Programmer-only panel zoom. Solved panels stay selectable for review.
    selectPanel(participantId, panelId) {
        const { room, participant } = this.requireBoundParticipant(participantId);
        if (participant.role !== 'programmer')
            throw new LobbyError('wrong_role', 'programmer_only_action');
        if (!room.round)
            throw new LobbyError('bad_request', 'not_in_round');
        if (panelId !== null && typeof panelId !== 'string')
            throw new LobbyError('bad_request', 'invalid_panel_id');
        room.round.selectPanel(panelId);
        return this.touch(room);
    }
    // Host manual pause. Takes precedence over the automatic recovery window.
    pauseRound(participantId) {
        const { room } = this.requireHost(participantId);
        if (!room.round)
            throw new LobbyError('bad_request', 'not_in_round');
        room.round.pauseManually();
        return this.touch(room);
    }
    // Clearing manual pause does not resume play while someone is still missing.
    resumeRound(participantId) {
        const { room } = this.requireHost(participantId);
        if (!room.round)
            throw new LobbyError('bad_request', 'not_in_round');
        room.round.resumeManually();
        return this.touch(room);
    }
    // Host returns the room to the lobby after a terminal round. The ledger of the
    // finished round is retained for lookups; play state is discarded.
    returnToLobby(participantId) {
        const { room } = this.requireHost(participantId);
        if (room.phase !== 'results' || !room.round?.terminal)
            throw new LobbyError('not_joinable', 'round_not_finished');
        room.phase = 'lobby';
        room.round = null;
        room.roundPanels = null;
        room.publishedRoundKey = null;
        room.roundEndPublished = false;
        for (const p of room.participants)
            if (p.slot === 'player')
                p.ready = false;
        return this.touch(room);
    }
    // Shared CodeBox may end the entire session, including an active round.
    // Individual leave_room still follows the round's departure rules.
    closeSession(participantId) {
        const { room } = this.requireHost(participantId);
        return this.deleteRoom(room);
    }
    // Explicit departure from a room that is not in a live round. Authorization
    // and phase eligibility are checked before the transport flushes terminal
    // delivery, so a destructive departure can never skip a pending settlement.
    // The caller's transport unbinds after acknowledging; a host departure closes
    // the room.
    leaveRoom(participantId, beforeRemove) {
        const { room, participant } = this.requireBoundParticipant(participantId);
        if (room.phase === 'inRound' || room.phase === 'starting') {
            throw new LobbyError('not_joinable', 'leave_during_round', true);
        }
        const roomId = room.roomId;
        if (participant.slot === 'host') {
            beforeRemove?.(roomId);
            return { roomId, roomDeleted: true, sockets: this.deleteRoom(room) };
        }
        beforeRemove?.(roomId);
        this.removeParticipant(room, participant);
        if (room.participants.length === 0) {
            return { roomId, roomDeleted: true, sockets: this.deleteRoom(room) };
        }
        this.touch(room);
        return { roomId, roomDeleted: false, sockets: [] };
    }
    // Retire disconnected seats and rooms outside a live round. A round in progress
    // owns the existing 45-second recovery window instead; terminal results and
    // retained ledgers stay readable until this bounded cleanup runs. `beforeDelete`
    // runs while the room still exists, so the transport can publish a terminal
    // transition (and private settlements) before credentials and sockets go away.
    sweepRetired(now = this.clock(), beforeDelete) {
        this.pruneExpiredReplays(now);
        const changedRoomIds = [];
        const sockets = new Set();
        for (const room of [...this.rooms.values()]) {
            const priorPhase = room.phase;
            this.state(room);
            if (room.phase === 'inRound' || room.phase === 'starting')
                continue;
            let changed = priorPhase !== room.phase;
            for (const participant of [...room.participants]) {
                if (participant.slot === 'host')
                    continue;
                const since = this.absentSince.get(participant.participantId);
                if (participant.connection === 'disconnected' && since !== undefined && now - since >= this.seatRetentionMs) {
                    this.removeParticipant(room, participant);
                    changed = true;
                }
            }
            const host = room.participants.find((p) => p.slot === 'host');
            const hostSince = host ? this.absentSince.get(host.participantId) : undefined;
            const hostExpired = !!host && host.connection === 'disconnected' && hostSince !== undefined && now - hostSince >= this.seatRetentionMs;
            if (!host || hostExpired) {
                beforeDelete?.(room.roomId);
                for (const socket of this.deleteRoom(room))
                    sockets.add(socket);
            }
            else if (changed) {
                changedRoomIds.push(room.roomId);
            }
        }
        return { changedRoomIds, sockets: [...sockets] };
    }
    // Host swaps the two players' roles between rounds. Readiness resets because a
    // swapped station has not confirmed the new role.
    swapRoles(participantId) {
        const { room } = this.requireHost(participantId);
        if (room.phase !== 'lobby')
            throw new LobbyError('not_joinable', 'room_not_in_lobby');
        const players = room.participants.filter((p) => p.slot === 'player');
        if (players.length !== 2)
            throw new LobbyError('not_joinable', 'two_players_required');
        for (const player of players) {
            player.role = player.role === 'programmer' ? 'specHolder' : 'programmer';
            player.ready = false;
        }
        return this.touch(room);
    }
    // Advance one room's clock for the tick loop. Returns null when there is
    // nothing new to publish (a paused or terminal round whose snapshot is
    // unchanged), so revisions only move when public state really changed.
    advanceRoom(roomId) {
        const room = this.rooms.get(roomId);
        if (!room?.round)
            return null;
        // Sample the round once. The published key, phase classification and terminal
        // event all come from this sample, including an expiry it just applied.
        const sampledRound = room.round.snapshot();
        const settled = room.round.takeUndelivered();
        const key = JSON.stringify(sampledRound);
        if (key === room.publishedRoundKey && settled.length === 0)
            return null;
        room.publishedRoundKey = key;
        // A settlement can finish the round between ticks, so the terminal outcome is
        // not always first noticed here. Publish `round_ended` exactly once.
        const justEnded = sampledRound.outcome !== null && !room.roundEndPublished;
        if (justEnded)
            room.roundEndPublished = true;
        room.snapshotRevision += 1;
        return { state: this.state(room, sampledRound), settled, justEnded };
    }
    // Room IDs that own a live round, for the transport's tick loop.
    activeRoomIds() {
        const ids = [];
        for (const room of this.rooms.values())
            if (room.round)
                ids.push(room.roomId);
        return ids;
    }
    // Return a copied public snapshot, excluding credentials and socket references.
    getState(roomId) {
        const room = this.rooms.get(roomId);
        return room ? this.state(room) : null;
    }
    // Resolve a join code to its public room snapshot.
    getRoomForCode(joinCode) {
        const roomId = this.roomByCode.get(joinCode);
        return roomId ? this.getState(roomId) : null;
    }
    // Require a known participant; the transport separately verifies socket ownership.
    requireBoundParticipant(participantId) {
        const found = this.findParticipant(participantId);
        if (!found)
            throw new LobbyError('unauthorized', 'session_not_bound');
        return found;
    }
    requireHost(participantId) {
        const found = this.requireBoundParticipant(participantId);
        if (found.participant.slot !== 'host')
            throw new LobbyError('wrong_role', 'host_only_action');
        return found;
    }
    // Find a participant and its owning room within this bounded in-memory registry.
    findParticipant(participantId) {
        for (const room of this.rooms.values()) {
            const participant = room.participants.find((p) => p.participantId === participantId);
            if (participant)
                return { room, participant };
        }
        return null;
    }
    // A public state mutation: bump the room's snapshot revision, then snapshot.
    touch(room) {
        room.snapshotRevision += 1;
        return this.state(room);
    }
    // Copy public room data and derive start eligibility from the first blocking rule.
    // `sampledRound` lets a caller that already advanced the round reuse that one
    // snapshot for both phase classification and publication.
    state(room, sampledRound = room.round ? room.round.snapshot() : null) {
        // A terminal round moves the room to `results` wherever it is first observed,
        // whether the transition came from a tick, a settlement or a disconnect. The
        // snapshot above already applied any expiry, so the derived phase agrees with
        // the published outcome.
        if (room.round?.terminal && room.phase === 'inRound')
            room.phase = 'results';
        // Callers receive copies so rendering or transport code cannot mutate registry state.
        const participants = room.participants.map((p) => ({ ...p }));
        const players = participants.filter((p) => p.slot === 'player');
        const host = participants.find((p) => p.slot === 'host');
        let startBlockedReason = null;
        if (room.phase !== 'lobby')
            startBlockedReason = 'round_already_started';
        else if (host?.connection !== 'connected')
            startBlockedReason = 'host_not_connected';
        else if (players.length !== 2)
            startBlockedReason = 'two_players_required';
        else if (players.some((p) => p.connection !== 'connected'))
            startBlockedReason = 'players_must_be_connected';
        else if (players.some((p) => !p.ready))
            startBlockedReason = 'players_must_be_ready';
        return {
            roomId: room.roomId,
            joinCode: room.joinCode,
            joinUrl: room.joinUrl,
            phase: room.phase,
            participants,
            config: { ...room.config },
            canStart: startBlockedReason === null,
            startBlockedReason,
            snapshotRevision: room.snapshotRevision,
            round: sampledRound,
        };
    }
    // Allocate a unique participant identity with connected, unready defaults.
    newParticipant(displayName, slot, role) {
        for (let i = 0; i < 10; i += 1) {
            const participantId = this.factories.participantId();
            if (participantId && !this.findParticipant(participantId)) {
                return { participantId, displayName, slot, role, connection: 'connected', ready: false };
            }
        }
        throw new LobbyError('not_joinable', 'participant_id_generation_failed', true);
    }
    // Store a unique private resume credential for a participant.
    issueToken(roomId, participantId) {
        for (let i = 0; i < 10; i += 1) {
            const token = this.factories.resumeToken();
            if (token && !this.tokens.has(token) && !this.tokenReplays.has(token)) {
                this.tokens.set(token, { roomId, participantId });
                return token;
            }
        }
        throw new LobbyError('not_joinable', 'token_generation_failed', true);
    }
    // Keep one consumed credential per participant so a lost rotation reply can be
    // retried without extending the retry window or retaining a token chain.
    rememberReplay(token, record) {
        const previous = this.replayByParticipant.get(record.participantId);
        if (previous)
            this.dropReplay(previous);
        this.replayByParticipant.set(record.participantId, token);
        this.tokenReplays.set(token, record);
    }
    dropReplay(token) {
        const record = this.tokenReplays.get(token);
        this.tokenReplays.delete(token);
        if (record && this.replayByParticipant.get(record.participantId) === token) {
            this.replayByParticipant.delete(record.participantId);
        }
    }
    pruneExpiredReplays(now) {
        for (const [token, record] of [...this.tokenReplays]) {
            if (record.expiresAt !== undefined && record.expiresAt <= now)
                this.dropReplay(token);
        }
    }
    removeParticipant(room, participant) {
        room.participants = room.participants.filter((p) => p.participantId !== participant.participantId);
        this.sockets.delete(participant.participantId);
        this.absentSince.delete(participant.participantId);
        this.revokeParticipant(participant.participantId);
    }
    deleteRoom(room) {
        const sockets = [];
        for (const participant of room.participants) {
            const socket = this.sockets.get(participant.participantId);
            if (socket !== undefined)
                sockets.push(socket);
            this.sockets.delete(participant.participantId);
            this.absentSince.delete(participant.participantId);
            this.revokeParticipant(participant.participantId);
        }
        this.rooms.delete(room.roomId);
        if (this.roomByCode.get(room.joinCode) === room.roomId)
            this.roomByCode.delete(room.joinCode);
        return sockets;
    }
    revokeParticipant(participantId) {
        for (const [token, record] of [...this.tokens]) {
            if (record.participantId === participantId)
                this.tokens.delete(token);
        }
        for (const [token, record] of [...this.tokenReplays]) {
            if (record.participantId === participantId)
                this.dropReplay(token);
        }
        this.replayByParticipant.delete(participantId);
    }
    // Allocate a room ID with bounded retries for collisions or invalid factory output.
    uniqueRoomId() {
        for (let i = 0; i < 10; i += 1) {
            const id = this.factories.roomId();
            if (id && !this.rooms.has(id))
                return id;
        }
        throw new LobbyError('not_joinable', 'room_id_generation_failed', true);
    }
    // Allocate a valid unused join code with bounded retries.
    uniqueJoinCode() {
        for (let i = 0; i < 20; i += 1) {
            const code = this.factories.joinCode();
            if (/^[A-Z2-9]{6}$/.test(code) && !this.roomByCode.has(code))
                return code;
        }
        throw new LobbyError('not_joinable', 'join_code_capacity_reached', true);
    }
}
exports.LobbyRegistry = LobbyRegistry;
// Trim a display name and reject empty, oversized, or control-character input.
function validateName(value) {
    if (typeof value !== 'string')
        throw new LobbyError('bad_request', 'display_name_required');
    const name = value.trim();
    if (!name || name.length > MAX_DISPLAY_NAME || /[\u0000-\u001f\u007f]/.test(name)) {
        throw new LobbyError('bad_request', 'invalid_display_name');
    }
    return name;
}
