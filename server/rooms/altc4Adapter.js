const crypto = require('node:crypto');
const { LobbyRegistry } = require('../../dist-server/games/altc4/server/lobby');
const { createServer } = require('../index');

// Optional seat-retention override, used by the shared WebSocket regressions so
// they do not have to wait out the production five-minute recovery window.
const seatRetentionOverride = Number(process.env.CODEBOX_ALTC4_SEAT_RETENTION_MS);
const seatRetentionMs = Number.isInteger(seatRetentionOverride) && seatRetentionOverride > 0
    ? seatRetentionOverride
    : undefined;

// The shared room owns admission/code; Alt+C4 alone owns readiness, roles and rounds.
function createAltC4Adapter(getRoom, removeRoomByCreator, retireRoom) {
    let creating;
    const rooms = new Map();
    const identities = new WeakMap();
    const attached = new WeakSet();
    const registry = new LobbyRegistry({
        roomId: () => creating.roomId,
        joinCode: () => creating.roomCode,
        participantId: () => crypto.randomUUID(),
        resumeToken: () => crypto.randomBytes(32).toString('base64url'),
        choosePlayerRoles: () => crypto.randomInt(2) ? ['specHolder', 'programmer'] : ['programmer', 'specHolder'],
        baseUrl: '',
        ...(seatRetentionMs ? { seatRetentionMs } : {}),
    });
    const engine = createServer({ registry, sharedTransport: true,
        onBound(participant, ws) {
            const room = rooms.get(participant.roomId);
            if (!room) return;
            identities.set(ws, { room, participantId: participant.participantId });
            if (participant.role === 'host') room.creatorConnection = ws;
            else {
                const player = room.players.find(p => p.altc4ParticipantId === participant.participantId);
                if (player) player.connection = ws;
            }
        },
        onRoomRetired(roomId) {
            const room = rooms.get(roomId);
            // Expiry retires the shared room/code outright, even if a browser
            // player is still connected. Do not promote that player to host.
            if (room) retireRoom(room.roomCode);
            rooms.delete(roomId);
        },
        onState(state) {
            const room = getRoom(state.joinCode);
            if (!room) return;
            room.status = state.phase === 'lobby' ? 'waiting' : 'playing';
            const previousCount = room.players.length;
            room.players = room.players.filter(player => state.participants.some(p => p.participantId === player.altc4ParticipantId));
            for (const player of room.players) {
                const participant = state.participants.find(p => p.participantId === player.altc4ParticipantId);
                if (participant) {
                    player.role = participant.role;
                    player.ready = participant.ready;
                }
            }
            if (room.players.length !== previousCount) {
                const players = room.players.map(p => ({ playerId: p.playerId, playerName: p.playerName, role: p.role, ready: p.ready }));
                const payload = JSON.stringify({ type: 'PLAYER_LEFT', roomCode: room.roomCode, maxPlayers: 2, players });
                for (const socket of [room.creatorConnection, ...room.players.map(p => p.connection)]) {
                    if (socket.readyState === 1) socket.send(payload);
                }
            }
        },
    });

    function bind(room, ws, participant) {
        identities.set(ws, { room, participantId: participant.participantId });
        attached.add(ws);
        engine.attachParticipant(ws, participant);
    }
    return {
        create(room, ws) {
            rooms.set(room.roomId, room);
            creating = room;
            try { bind(room, ws, registry.createRoom('Host')); }
            finally { creating = null; }
        },
        join(room, player) {
            const participant = registry.joinRoom(room.roomCode, player.playerName);
            player.altc4ParticipantId = participant.participantId;
            player.role = participant.role;
            player.ready = false;
            bind(room, player.connection, participant);
        },
        handle(ws, request) {
            // Versioned gameplay traffic is handled only by the existing engine listener.
            if (request.v === 1) {
                if (!attached.has(ws) && request.type === 'resume') {
                    attached.add(ws);
                    void engine.attachParticipant(ws)(Buffer.from(JSON.stringify(request)));
                }
                return true;
            }
            const identity = identities.get(ws);
            const room = getRoom(request.roomCode);
            if (room?.gameMode !== 'AltC4') return false;
            if (['CREATE_ROOM', 'JOIN_ROOM', 'END_ROOM'].includes(request.type)) return false;
            if (!identity || identity.room !== room) throw new Error('UNAUTHORIZED');
            if (request.type === 'START_GAME') throw new Error('ALTC4_USE_ROUND_START');
            if (request.type === 'OPEN_ALT_C4_CONFIG') throw new Error('UNAUTHORIZED');
            if (request.type === 'PLAYER_READY') {
                throw new Error('ALTC4_USE_SET_READY');
            }
            if (request.type !== 'APPLY_ALT_C4_SETTINGS') throw new Error('INVALID_GAME_MODE');
            if (room.creatorConnection !== ws) throw new Error('UNAUTHORIZED');
            const settings = request.settings;
            if (!settings || !Number.isInteger(settings.durationMinutes) ||
                settings.durationMinutes < 2 || settings.durationMinutes > 15 ||
                !Number.isInteger(settings.panels) || settings.panels < 3 || settings.panels > 5 ||
                !['java', 'cpp', 'python'].includes(settings.language)) throw new Error('INVALID_SETTINGS');
            const state = registry.setConfig(identity.participantId, {
                durationSec: settings.durationMinutes * 60,
                panelCount: settings.panels,
                language: settings.language,
            });
            room.settings = settings;
            // Publish via the existing engine transport (including each role's private projection).
            engine.publishRoom(state.roomId);
            ws.send(JSON.stringify({ type: 'ALT_C4_SETTINGS_SHARED', roomCode: room.roomCode, config: state.config, phase: state.phase }));
            return true;
        },
        disconnect(ws) {
            const identity = identities.get(ws);
            if (!identity) return false;
            // Every Alt+C4 seat, including the host, keeps its recovery window and
            // resume flow. The engine's own close handler marks the seat disconnected
            // and its retirement sweep calls onRoomRetired on expiry. The shared layer
            // must not hand an Alt+C4 host seat to a browser player.
            return true;
        },
        end(room, ws) {
            const identity = identities.get(ws);
            if (room.gameMode !== 'AltC4' || identity?.room !== room) return;
            for (const socket of registry.closeSession(identity.participantId)) {
                engine.detachParticipant(socket);
                identities.delete(socket);
                attached.delete(socket);
            }
            rooms.delete(room.roomId);
        },
        close() { engine.close(); },
    };
}
module.exports = { createAltC4Adapter };
