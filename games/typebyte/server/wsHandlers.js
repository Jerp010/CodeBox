// @ts-check
const typebyteLobby = require("./lobby");
const typebyteSession = require("./session");
const {
    HOST_BOSS_HANDOFF_FALLBACK_MS,
    INTRO_FALLBACK_TIMEOUT_MS,
} = require("./constants");

/**
 * Pending Host -> Player boss attack handoffs keyed by unique attackId.
 * @type {Map<string, {
 *   roomCode: string,
 *   playerId: string,
 *   payload: Record<string, unknown>,
 *   fallbackTimer: ReturnType<typeof setTimeout>,
 * }>}
 */
const pendingBossAttacks = new Map();

/**
 * Safety fallback timers waiting for Host TYPEBYTE_INTRO_COMPLETE per room.
 * @type {Map<string, ReturnType<typeof setTimeout>>}
 */
const pendingIntroTimers = new Map();

/**
 * @param {any} conn
 * @param {Record<string, unknown>} payload
 */
function sendJson(conn, payload) {
    if (conn && conn.readyState === 1) {
        conn.send(JSON.stringify(payload));
    }
}

/**
 * @param {any} room
 * @param {string} playerId
 */
function findRoomPlayerById(room, playerId) {
    for (let i = 0; i < room.players.length; i++) {
        if (room.players[i].playerId === playerId) {
            return room.players[i];
        }
    }
    return null;
}

/**
 * @param {any} room
 * @param {any} ws
 */
function findRoomPlayerByConnection(room, ws) {
    for (let i = 0; i < room.players.length; i++) {
        if (room.players[i].connection === ws) {
            return room.players[i];
        }
    }
    return null;
}

/**
 * Broadcasts a TypeByte message to the Host and all connected players in the room.
 *
 * @param {any} room
 * @param {Record<string, unknown>} payload
 */
function broadcastAll(room, payload) {
    const serialized = JSON.stringify(payload);
    if (room.creatorConnection && room.creatorConnection.readyState === 1) {
        room.creatorConnection.send(serialized);
    }
    for (let i = 0; i < room.players.length; i++) {
        const p = room.players[i];
        if (p.disconnected) {
            continue;
        }
        const conn = p.connection;
        if (conn && conn.readyState === 1) {
            conn.send(serialized);
        }
    }
}

/**
 * Delivers a held Player TYPEBYTE_BOSS_ATTACK message once Host reports lane impact
 * (or when the fallback safety timeout elapses).
 *
 * @param {string} attackId
 * @param {(roomCode: string) => any} getRoom
 */
function deliverPendingBossAttack(attackId, getRoom) {
    const entry = pendingBossAttacks.get(attackId);
    if (!entry) {
        return;
    }

    clearTimeout(entry.fallbackTimer);
    pendingBossAttacks.delete(attackId);

    const room = getRoom(entry.roomCode);
    if (!room) {
        return;
    }

    const targetPlayer = findRoomPlayerById(room, entry.playerId);
    if (targetPlayer && !targetPlayer.disconnected) {
        sendJson(targetPlayer.connection, entry.payload);
    }
}

/**
 * Cancels all pending Host -> Player boss attack timers for a room.
 *
 * @param {string} roomCode
 */
function clearPendingBossAttacks(roomCode) {
    for (const [attackId, entry] of pendingBossAttacks.entries()) {
        if (entry.roomCode === roomCode) {
            clearTimeout(entry.fallbackTimer);
            pendingBossAttacks.delete(attackId);
        }
    }
}

/**
 * Cancels any pending Host intro fallback timer for a room.
 *
 * @param {string} roomCode
 */
function clearPendingIntroTimer(roomCode) {
    const timerId = pendingIntroTimers.get(roomCode);
    if (timerId) {
        clearTimeout(timerId);
        pendingIntroTimers.delete(roomCode);
    }
}

/**
 * Dispatches one boss attack:
 * 1. Immediately advances the player's prompt (if wrong submission).
 * 2. Fires TYPEBYTE_BOSS_ATTACK on the Host Screen.
 * 3. Holds the Player's TYPEBYTE_BOSS_ATTACK until Host acks via TYPEBYTE_BOSS_ATTACK_HANDOFF.
 *
 * @param {any} room
 * @param {any} attack
 * @param {any} nextChallenge
 * @param {(roomCode: string) => any} getRoom
 */
function dispatchBossAttack(room, attack, nextChallenge, getRoom) {
    const targetPlayer = findRoomPlayerById(room, attack.playerId);

    if (nextChallenge && targetPlayer && !targetPlayer.disconnected) {
        sendJson(targetPlayer.connection, {
            type:      "TYPEBYTE_CHALLENGE_UPDATE",
            roomCode:  room.roomCode,
            challenge: nextChallenge,
        });
    }

    sendJson(room.creatorConnection, {
        type:       "TYPEBYTE_BOSS_ATTACK",
        roomCode:   room.roomCode,
        attackId:   attack.attackId,
        playerId:   attack.playerId,
        attackText: attack.attackText,
        damage:     attack.damage,
        health:     attack.health,
        maxHealth:  attack.maxHealth,
        defeated:   attack.defeated,
        players:    attack.players,
        gameOver:   Boolean(attack.gameOver),
        outcome:    attack.outcome || null,
    });

    const playerPayload = {
        type:       "TYPEBYTE_BOSS_ATTACK",
        roomCode:   room.roomCode,
        attackId:   attack.attackId,
        playerId:   attack.playerId,
        attackText: attack.attackText,
        damage:     attack.damage,
        health:     attack.health,
        maxHealth:  attack.maxHealth,
        defeated:   attack.defeated,
        gameOver:   Boolean(attack.gameOver),
        outcome:    attack.outcome || null,
    };

    const fallbackTimer = setTimeout(() => {
        deliverPendingBossAttack(attack.attackId, getRoom);
    }, HOST_BOSS_HANDOFF_FALLBACK_MS);

    pendingBossAttacks.set(attack.attackId, {
        roomCode: room.roomCode,
        playerId: attack.playerId,
        payload:  playerPayload,
        fallbackTimer,
    });
}

/**
 * Starts the repeating boss attack turn timer for a TypeByte room.
 *
 * @param {any} room
 * @param {(roomCode: string) => any} getRoom
 */
function startRoomTimer(room, getRoom) {
    typebyteSession.startSessionTimer(room.roomCode, {
        onTick(remainingSeconds) {
            broadcastAll(room, {
                type:             "TYPEBYTE_TIMER_TICK",
                roomCode:         room.roomCode,
                remainingSeconds: remainingSeconds,
            });
        },
        onTurnAttack(turnResult) {
            for (let i = 0; i < turnResult.attacks.length; i++) {
                const attack = turnResult.attacks[i];
                dispatchBossAttack(
                    room,
                    {
                        attackId:   attack.attackId,
                        playerId:   attack.playerId,
                        attackText: attack.attackText,
                        damage:     attack.damage,
                        health:     attack.health,
                        maxHealth:  attack.maxHealth,
                        defeated:   attack.defeated,
                        players:    turnResult.players,
                        gameOver:   turnResult.gameOver,
                        outcome:    turnResult.outcome,
                    },
                    null,
                    getRoom
                );
            }

            if (turnResult.gameOver) {
                broadcastAll(room, {
                    type:     "TYPEBYTE_GAME_OVER",
                    roomCode: room.roomCode,
                    outcome:  turnResult.outcome,
                    results:  turnResult.results,
                });
                return;
            }

            // Activate players who reconnected mid-turn now that the new turn timer starts
            for (let i = 0; i < turnResult.activatedPlayers.length; i++) {
                const activated = turnResult.activatedPlayers[i];
                const targetPlayer = findRoomPlayerById(room, activated.playerId);
                if (targetPlayer && !targetPlayer.disconnected) {
                    sendJson(targetPlayer.connection, {
                        type:                  "TYPEBYTE_TURN_ACTIVATED",
                        roomCode:              room.roomCode,
                        challenge:             activated.challenge,
                        timerRemainingSeconds: turnResult.nextIntervalSeconds,
                    });
                }
            }

            if (turnResult.activatedPlayers.length > 0) {
                sendJson(room.creatorConnection, {
                    type:     "TYPEBYTE_PLAYER_REJOINED",
                    roomCode: room.roomCode,
                    players:  turnResult.players,
                });
            }

            broadcastAll(room, {
                type:             "TYPEBYTE_TIMER_TICK",
                roomCode:         room.roomCode,
                remainingSeconds: turnResult.nextIntervalSeconds,
            });
        },
    });
}

/**
 * Runs the 3-second pre-match cooldown and starts the boss turn timer on completion.
 *
 * @param {any} room
 * @param {(roomCode: string) => any} getRoom
 */
function runMatchCooldown(room, getRoom) {
    typebyteSession.startSessionCooldown(room.roomCode, {
        onCooldownTick(remainingSeconds) {
            broadcastAll(room, {
                type:             "TYPEBYTE_COOLDOWN_TICK",
                roomCode:         room.roomCode,
                remainingSeconds: remainingSeconds,
            });
        },
        onRoundStart(info) {
            broadcastAll(room, {
                type:                  "TYPEBYTE_ROUND_START",
                roomCode:              room.roomCode,
                boss:                  info.boss,
                timerRemainingSeconds: info.timerRemainingSeconds,
            });
            startRoomTimer(room, getRoom);
        },
    });
}

/**
 * Transitions a room out of `"INTRO"` into `"COOLDOWN"` and broadcasts
 * `TYPEBYTE_COOLDOWN_START` to Host and all connected Players.
 *
 * @param {any} room
 * @param {(roomCode: string) => any} getRoom
 */
function triggerCooldownAfterIntro(room, getRoom) {
    if (!room) {
        return;
    }

    clearPendingIntroTimer(room.roomCode);

    const transitioned = typebyteSession.beginSessionCooldown(room.roomCode);
    if (!transitioned) {
        return;
    }

    const session = typebyteSession.getSession(room.roomCode);
    if (!session) {
        return;
    }

    broadcastAll(room, {
        type:                  "TYPEBYTE_COOLDOWN_START",
        roomCode:              room.roomCode,
        cooldownSeconds:       session.cooldownRemainingSeconds,
        boss:                  typebyteSession.getPublicBoss(session.boss),
        timerRemainingSeconds: session.timer.remainingSeconds,
    });

    runMatchCooldown(room, getRoom);
}

/**
 * Starts a new TypeByte match.
 * Initial starts enter `"INTRO"` until Host sends `TYPEBYTE_INTRO_COMPLETE`
 * (with a server fallback timer). Replays (`isReplay: true`) enter `"COOLDOWN"` immediately.
 *
 * @param {any} room
 * @param {boolean} isReplay
 * @param {(roomCode: string) => any} getRoom
 */
function startMatch(room, isReplay, getRoom) {
    clearPendingBossAttacks(room.roomCode);
    clearPendingIntroTimer(room.roomCode);

    const safePlayers = [];
    for (let i = 0; i < room.players.length; i++) {
        const p = room.players[i];
        safePlayers.push({
            playerId:   p.playerId,
            playerName: p.playerName,
            role:       p.role,
        });
    }

    const playersWithLang = typebyteLobby.attachLanguages(room.roomCode, safePlayers);
    const session = typebyteSession.createSession(room.roomCode, playersWithLang, {
        startInIntro: !isReplay,
    });
    const publicPlayers = typebyteSession.getPublicPlayers(session);
    const publicBoss = typebyteSession.getPublicBoss(session.boss);
    const timerRemainingSeconds = session.timer.remainingSeconds;
    const cooldownSeconds = session.phase === "COOLDOWN" ? session.cooldownRemainingSeconds : 0;

    sendJson(room.creatorConnection, {
        type:                  "GAME_STARTED",
        roomCode:              room.roomCode,
        gameMode:              room.gameMode,
        isReplay:              Boolean(isReplay),
        phase:                 session.phase,
        cooldownSeconds:       cooldownSeconds,
        players:               publicPlayers,
        boss:                  publicBoss,
        timerRemainingSeconds: timerRemainingSeconds,
    });

    for (let i = 0; i < room.players.length; i++) {
        const roomPlayer = room.players[i];
        if (roomPlayer.disconnected) {
            continue;
        }
        const sessionPlayer = session.players.get(roomPlayer.playerId);
        sendJson(roomPlayer.connection, {
            type:                  "GAME_STARTED",
            roomCode:              room.roomCode,
            gameMode:              room.gameMode,
            isReplay:              Boolean(isReplay),
            phase:                 session.phase,
            cooldownSeconds:       cooldownSeconds,
            players:               publicPlayers,
            boss:                  publicBoss,
            challenge:             sessionPlayer ? sessionPlayer.currentChallenge : null,
            timerRemainingSeconds: timerRemainingSeconds,
        });
    }

    if (session.phase === "INTRO") {
        const fallbackTimer = setTimeout(() => {
            pendingIntroTimers.delete(room.roomCode);
            const liveRoom = getRoom(room.roomCode);
            if (liveRoom) {
                triggerCooldownAfterIntro(liveRoom, getRoom);
            }
        }, INTRO_FALLBACK_TIMEOUT_MS);
        pendingIntroTimers.set(room.roomCode, fallbackTimer);
        return;
    }

    runMatchCooldown(room, getRoom);
}

/**
 * Handles Host's `TYPEBYTE_INTRO_COMPLETE` signal once the Lobby starting animation,
 * typewriter instructions, 2s black hold, and 1s Host fade-in have finished.
 *
 * @param {any} room
 * @param {any} ws
 * @param {(roomCode: string) => any} getRoom
 */
function handleIntroComplete(room, ws, getRoom) {
    if (!room)                         throw new Error("ROOM_NOT_FOUND");
    if (room.gameMode !== "TypeByte")  throw new Error("INVALID_GAME_MODE");
    if (room.creatorConnection !== ws) throw new Error("UNAUTHORIZED");

    triggerCooldownAfterIntro(room, getRoom);
}

/**
 * Handles a player's TYPEBYTE_SUBMIT_CODE message.
 *
 * @param {any} room
 * @param {any} ws
 * @param {string} typed
 * @param {string | null | undefined} challengeId
 * @param {(roomCode: string) => any} getRoom
 */
function handleSubmitCode(room, ws, typed, challengeId, getRoom) {
    if (!room)                        throw new Error("ROOM_NOT_FOUND");
    if (room.gameMode !== "TypeByte") throw new Error("INVALID_GAME_MODE");

    const player = findRoomPlayerByConnection(room, ws);
    if (!player) throw new Error("PLAYER_NOT_FOUND");

    const result = typebyteSession.handleSubmission(
        room.roomCode,
        player.playerId,
        typed,
        challengeId
    );

    if (result.kind === "player_attack") {
        sendJson(room.creatorConnection, {
            type:           "TYPEBYTE_PLAYER_ATTACK",
            roomCode:       room.roomCode,
            playerId:       result.playerId,
            syntax:         result.syntax,
            boss:           result.boss,
            phaseChanged:   result.phaseChanged,
            players:        result.players,
            handoffDelayMs: result.handoffDelayMs,
            gameOver:       result.gameOver,
            outcome:        result.outcome,
        });

        sendJson(player.connection, {
            type:           "TYPEBYTE_PLAYER_ATTACK",
            roomCode:       room.roomCode,
            playerId:       result.playerId,
            syntax:         result.syntax,
            nextChallenge:  result.nextChallenge,
            handoffDelayMs: result.handoffDelayMs,
            gameOver:       result.gameOver,
            outcome:        result.outcome,
        });

        if (result.gameOver) {
            broadcastAll(room, {
                type:     "TYPEBYTE_GAME_OVER",
                roomCode: room.roomCode,
                outcome:  result.outcome,
                results:  result.results,
            });
        }
    } else if (result.kind === "boss_attack") {
        dispatchBossAttack(room, result, result.nextChallenge, getRoom);

        if (result.gameOver) {
            broadcastAll(room, {
                type:     "TYPEBYTE_GAME_OVER",
                roomCode: room.roomCode,
                outcome:  result.outcome,
                results:  result.results,
            });
        }
    }
}

/**
 * Handles Host's TYPEBYTE_BOSS_ATTACK_HANDOFF ack when lane animation hits the player icon.
 *
 * @param {any} room
 * @param {any} ws
 * @param {string} attackId
 * @param {(roomCode: string) => any} getRoom
 */
function handleBossAttackHandoff(room, ws, attackId, getRoom) {
    if (!room)                         throw new Error("ROOM_NOT_FOUND");
    if (room.gameMode !== "TypeByte")  throw new Error("INVALID_GAME_MODE");
    if (room.creatorConnection !== ws) throw new Error("UNAUTHORIZED");

    if (typeof attackId === "string" && attackId) {
        deliverPendingBossAttack(attackId, getRoom);
    }
}

/**
 * Handles Host's TYPEBYTE_PLAY_AGAIN request: prunes disconnected players,
 * resets HP + picks a new random boss, and starts a fresh 3-second cooldown.
 *
 * @param {any} room
 * @param {any} ws
 * @param {(roomCode: string) => any} getRoom
 */
function handlePlayAgain(room, ws, getRoom) {
    if (!room)                         throw new Error("ROOM_NOT_FOUND");
    if (room.gameMode !== "TypeByte")  throw new Error("INVALID_GAME_MODE");
    if (room.creatorConnection !== ws) throw new Error("UNAUTHORIZED");

    clearPendingBossAttacks(room.roomCode);

    const remainingPlayers = [];
    let hasLobbyHost = false;
    for (let i = 0; i < room.players.length; i++) {
        const p = room.players[i];
        if (!p.disconnected && p.connection && p.connection.readyState === 1) {
            remainingPlayers.push(p);
            if (p.role === "lobby_host") {
                hasLobbyHost = true;
            }
        } else {
            typebyteLobby.removeRoomPlayerLanguage(room.roomCode, p.playerId);
        }
    }

    if (remainingPlayers.length === 0) {
        throw new Error("NO_PLAYERS");
    }

    if (!hasLobbyHost) {
        remainingPlayers[0].role = "lobby_host";
        room.lobbyHost = remainingPlayers[0].playerId;
    }

    room.players = remainingPlayers;
    room.status = "playing";

    startMatch(room, true, getRoom);
}

/**
 * Rebinds a reconnecting player's socket and sends their preserved TypeByte match snapshot.
 *
 * @param {any} room
 * @param {any} roomPlayer
 * @param {any} ws
 */
function completeRejoin(room, roomPlayer, ws) {
    roomPlayer.connection = ws;
    roomPlayer.disconnected = false;

    const snapshot = typebyteSession.rejoinSessionPlayer(room.roomCode, roomPlayer.playerId);
    if (!snapshot) {
        throw new Error("SESSION_NOT_FOUND");
    }

    sendJson(ws, {
        type:                     "TYPEBYTE_REJOIN_SUCCESS",
        roomCode:                 snapshot.roomCode,
        gameMode:                 room.gameMode,
        maxPlayers:               room.maxPlayers,
        playerId:                 snapshot.playerId,
        playerName:               snapshot.playerName,
        role:                     snapshot.role,
        language:                 snapshot.language,
        health:                   snapshot.health,
        maxHealth:                snapshot.maxHealth,
        defeated:                 snapshot.defeated,
        waitingForNextTurn:       snapshot.waitingForNextTurn,
        boss:                     snapshot.boss,
        players:                  snapshot.players,
        phase:                    snapshot.phase,
        cooldownRemainingSeconds: snapshot.cooldownRemainingSeconds,
        timerRemainingSeconds:    snapshot.timerRemainingSeconds,
        challenge:                snapshot.challenge,
        outcome:                  snapshot.outcome,
        results:                  snapshot.results,
    });

    sendJson(room.creatorConnection, {
        type:               "TYPEBYTE_PLAYER_REJOINED",
        roomCode:           room.roomCode,
        playerId:           snapshot.playerId,
        waitingForNextTurn: snapshot.waitingForNextTurn,
        players:            snapshot.players,
    });
}

/**
 * Registers a brand-new player in an active TypeByte session.
 *
 * @param {any} room
 * @param {any} roomPlayer
 * @returns {object}
 */
function joinActiveMatch(room, roomPlayer) {
    const snapshot = typebyteSession.addSessionPlayer(room.roomCode, roomPlayer);
    if (!snapshot) {
        throw new Error("SESSION_NOT_FOUND");
    }

    sendJson(room.creatorConnection, {
        type: "TYPEBYTE_PLAYER_JOINED",
        roomCode: room.roomCode,
        playerId: snapshot.playerId,
        playerName: snapshot.playerName,
        players: snapshot.players,
    });

    return snapshot;
}

/**
 * Applies the selected language for a player who joined during an active match.
 *
 * @param {any} room
 * @param {any} roomPlayer
 * @param {string} language
 * @param {any} ws
 * @returns {object | null}
 */
function updateActiveMatchPlayerLanguage(room, roomPlayer, language, ws) {
    const snapshot = typebyteSession.updateSessionPlayerLanguage(
        room.roomCode,
        roomPlayer.playerId,
        language
    );
    if (!snapshot) {
        throw new Error("SESSION_NOT_FOUND");
    }

    completeRejoin(room, roomPlayer, ws);
    return snapshot;
}

/**
 * Handles TYPEBYTE_REJOIN (auto-reconnect on refresh via sessionStorage playerId).
 *
 * @param {any} room
 * @param {any} ws
 * @param {string} playerId
 */
function handleRejoin(room, ws, playerId) {
    if (!room)                        throw new Error("ROOM_NOT_FOUND");
    if (room.gameMode !== "TypeByte") throw new Error("INVALID_GAME_MODE");
    if (room.status !== "playing")    throw new Error("GAME_NOT_ACTIVE");

    const roomPlayer = findRoomPlayerById(room, playerId);
    if (!roomPlayer) throw new Error("PLAYER_NOT_FOUND");

    completeRejoin(room, roomPlayer, ws);
}

/**
 * Attempts a manual JOIN_ROOM nickname fallback reconnect into an active TypeByte match.
 * Returns true if the player was reconnected, false otherwise.
 *
 * @param {any} room
 * @param {any} ws
 * @param {string} playerName
 * @returns {boolean}
 */
function tryRejoinByName(room, ws, playerName) {
    if (!room || room.gameMode !== "TypeByte" || room.status !== "playing") {
        return false;
    }

    const disconnectedPlayer = typebyteSession.findDisconnectedPlayerByName(room.roomCode, playerName);
    if (!disconnectedPlayer) {
        return false;
    }

    const roomPlayer = findRoomPlayerById(room, disconnectedPlayer.id);
    if (!roomPlayer) {
        return false;
    }

    completeRejoin(room, roomPlayer, ws);
    return true;
}

/**
 * Marks a TypeByte player as disconnected mid-match and notifies the Host.
 *
 * @param {any} room
 * @param {string} playerId
 */
function handlePlayerDisconnect(room, playerId) {
    const dc = typebyteSession.markPlayerDisconnected(room.roomCode, playerId);
    if (dc) {
        sendJson(room.creatorConnection, {
            type:     "TYPEBYTE_PLAYER_DISCONNECTED",
            roomCode: room.roomCode,
            playerId: dc.playerId,
            players:  dc.players,
        });
    }
}

/**
 * Cleans up all TypeByte timers, pending handoffs, session state, and lobby languages for a room.
 *
 * @param {string} roomCode
 */
function cleanupRoom(roomCode) {
    clearPendingBossAttacks(roomCode);
    clearPendingIntroTimer(roomCode);
    typebyteSession.clearSession(roomCode);
    typebyteLobby.clearRoomLanguages(roomCode);
}

module.exports = {
    startMatch,
    handleIntroComplete,
    handleSubmitCode,
    handleBossAttackHandoff,
    handlePlayAgain,
    handleRejoin,
    joinActiveMatch,
    updateActiveMatchPlayerLanguage,
    tryRejoinByName,
    handlePlayerDisconnect,
    cleanupRoom,
};
