// @ts-check
const { getChallenge } = require("./challenges");
const { createBoss, damageBoss, bossAttack } = require("./boss");
const { isCorrectSubmission } = require("./input");
const { createTimer, resetTimer, runTimer } = require("./timer");
const { GAME_STATUS, checkGameOutcome, isRoundActive } = require("./outcome");
const {
    PLAYER_MAX_HEALTH,
    PLAYER_ATTACK_DAMAGE,
    ROUND_DURATION_SECONDS,
    PLAYER_TO_HOST_HANDOFF_MS,
    HOST_BOSS_TRAVEL_MS,
    BOSS_ATTACK_MESSAGES,
} = require("./constants");

/**
 * @typedef {import("./challenges").Challenge} Challenge
 * @typedef {import("./boss").Boss} Boss
 * @typedef {import("./timer").Timer} Timer
 */

/**
 * @typedef {Object}   SessionPlayer
 * @property {string}  id
 * @property {string}  name
 * @property {string}  role
 * @property {string}  language
 * @property {number}  maxHealth
 * @property {number}  health
 * @property {boolean} defeated
 * @property {string[]} usedChallengeIds
 * @property {Challenge | null} currentChallenge
 */

/**
 * @typedef {Object}                       TypeByteSession
 * @property {string}                      roomCode
 * @property {Boss}                        boss
 * @property {Map<string, SessionPlayer>}  players
 * @property {Timer}                       timer
 * @property {{ stop: () => void } | null} timerHandle
 * @property {number}                      bossMessageCursor
 */

/** @type {Map<string, TypeByteSession>} */
const sessions = new Map();

/**
 * Returns an array of all SessionPlayer objects in insertion order.
 *
 * @param {TypeByteSession} session
 * @returns {SessionPlayer[]}
 */
function getPlayerList(session) {
    const list = [];
    for (const player of session.players.values()) {
        list.push(player);
    }
    return list;
}

/**
 * Returns a clean, serializable snapshot of all players for Host/Player broadcasts.
 *
 * @param {TypeByteSession} session
 */
function getPublicPlayers(session) {
    const result = [];
    for (const player of session.players.values()) {
        result.push({
            playerId:   player.id,
            playerName: player.name,
            role:       player.role,
            language:   player.language,
            health:     player.health,
            maxHealth:  player.maxHealth,
            defeated:   player.defeated,
        });
    }
    return result;
}

/**
 * Draws the next challenge for one player at the given difficulty
 * and records its id so repeats are avoided until the pool is exhausted.
 *
 * @param {SessionPlayer} player
 * @param {string} difficulty
 * @returns {Challenge}
 */
function assignNextChallenge(player, difficulty) {
    const challenge = getChallenge(player.language, difficulty, player.usedChallengeIds);
    player.usedChallengeIds.push(challenge.id);
    player.currentChallenge = challenge;
    return challenge;
}

/**
 * Picks the next themed boss error message for this session.
 *
 * @param {TypeByteSession} session
 * @returns {string}
 */
function nextBossMessage(session) {
    const index = session.bossMessageCursor % BOSS_ATTACK_MESSAGES.length;
    session.bossMessageCursor++;
    return BOSS_ATTACK_MESSAGES[index];
}

/**
 * Stops the session's running timer interval if active.
 *
 * @param {TypeByteSession} session
 */
function stopSessionTimer(session) {
    if (session.timerHandle) {
        session.timerHandle.stop();
        session.timerHandle = null;
    }
}

/**
 * Initializes a new isolated TypeByte gameplay session for a room.
 *
 * @param {string} roomCode
 * @param {Array<{ playerId: string, playerName: string, role?: string, language?: string | null }>} roomPlayers
 * @param {{ roundDurationSeconds?: number }} [options]
 * @returns {TypeByteSession}
 */
function createSession(roomCode, roomPlayers, options = {}) {
    clearSession(roomCode);

    if (!Array.isArray(roomPlayers) || roomPlayers.length === 0) {
        throw new Error("Cannot create session without players");
    }

    const duration = typeof options.roundDurationSeconds === "number"
        ? options.roundDurationSeconds
        : ROUND_DURATION_SECONDS;

    const boss = createBoss(0, roomPlayers.length);
    const timer = createTimer(duration);
    /** @type {Map<string, SessionPlayer>} */
    const players = new Map();

    for (let i = 0; i < roomPlayers.length; i++) {
        const raw = roomPlayers[i];
        const language = typeof raw.language === "string" && raw.language.trim()
            ? raw.language.trim().toLowerCase()
            : "python";

        /** @type {SessionPlayer} */
        const player = {
            id:               raw.playerId,
            name:             raw.playerName,
            role:             raw.role || "player",
            language,
            maxHealth:        PLAYER_MAX_HEALTH,
            health:           PLAYER_MAX_HEALTH,
            defeated:         false,
            usedChallengeIds: [],
            currentChallenge: null,
        };

        assignNextChallenge(player, boss.difficulty);
        players.set(player.id, player);
    }

    /** @type {TypeByteSession} */
    const session = {
        roomCode,
        boss,
        players,
        timer,
        timerHandle: null,
        bossMessageCursor: 0,
    };

    sessions.set(roomCode, session);
    return session;
}

/**
 * Starts (or restarts) the room's shared countdown timer.
 *
 * @param {string} roomCode
 * @param {{
 *   onTick?: (remainingSeconds: number) => void,
 *   onExpire?: (outcome: ReturnType<typeof checkGameOutcome>) => void,
 * }} [callbacks]
 * @param {number} [intervalMs]
 */
function startSessionTimer(roomCode, callbacks = {}, intervalMs = 1000) {
    const session = sessions.get(roomCode);
    if (!session) {
        return null;
    }

    stopSessionTimer(session);

    session.timerHandle = runTimer(
        session.timer,
        {
            onTick(tick) {
                if (typeof callbacks.onTick === "function") {
                    callbacks.onTick(tick.remainingSeconds);
                }
            },
            onExpire() {
                session.timerHandle = null;
                const outcome = checkGameOutcome(session.boss, getPlayerList(session), session.timer);
                if (typeof callbacks.onExpire === "function") {
                    callbacks.onExpire(outcome);
                }
            },
        },
        intervalMs
    );

    return session.timerHandle;
}

/**
 * Evaluates a player's submitted code string against their active challenge.
 *
 * - Stale/mismatched challengeId: ignored without damaging the player.
 * - Correct: damages boss, advances boss / checks win, assigns next challenge.
 * - Wrong:   boss counterattacks player, checks team loss, and moves the player
 *            onto a fresh challenge (so missed prompts become greyed-out past history).
 *
 * @param {string} roomCode
 * @param {string} playerId
 * @param {string} typed
 * @param {string | null | undefined} challengeId
 */
function handleSubmission(roomCode, playerId, typed, challengeId) {
    const session = sessions.get(roomCode);
    if (!session) {
        return { kind: "ignored", reason: "SESSION_NOT_FOUND" };
    }

    const player = session.players.get(playerId);
    if (!player) {
        return { kind: "ignored", reason: "PLAYER_NOT_FOUND" };
    }

    const playersList = getPlayerList(session);
    if (!isRoundActive(session.boss, playersList, session.timer)) {
        return { kind: "ignored", reason: "ROUND_NOT_ACTIVE" };
    }

    if (player.defeated || !player.currentChallenge) {
        return { kind: "ignored", reason: "PLAYER_DEFEATED" };
    }

    const submittedChallenge = player.currentChallenge;
    if (typeof challengeId !== "string" || challengeId !== submittedChallenge.id) {
        return { kind: "ignored", reason: "STALE_CHALLENGE" };
    }

    const isCorrect = isCorrectSubmission(submittedChallenge, typed);

    if (isCorrect) {
        damageBoss(session.boss, PLAYER_ATTACK_DAMAGE);

        const bossAfterHit = {
            index:      session.boss.index,
            id:         session.boss.id,
            name:       session.boss.name,
            difficulty: session.boss.difficulty,
            maxHealth:  session.boss.maxHealth,
            health:     session.boss.health,
            defeated:   session.boss.defeated,
        };

        const outcome = checkGameOutcome(session.boss, playersList, session.timer);

        if (outcome.status === GAME_STATUS.WIN) {
            stopSessionTimer(session);
            player.currentChallenge = null;
            return {
                kind: "player_attack",
                playerId: player.id,
                syntax: submittedChallenge.syntax,
                boss: bossAfterHit,
                nextChallenge: null,
                nextBoss: null,
                playerChallengesById: null,
                handoffDelayMs: PLAYER_TO_HOST_HANDOFF_MS,
                gameOver: true,
                outcome,
            };
        }

        if (outcome.status === GAME_STATUS.NEXT_BOSS) {
            stopSessionTimer(session);
            const nextBoss = createBoss(session.boss.index + 1, playersList.length);
            session.boss = nextBoss;
            resetTimer(session.timer);

            /** @type {Record<string, Challenge>} */
            const playerChallengesById = {};
            for (let i = 0; i < playersList.length; i++) {
                const p = playersList[i];
                if (!p.defeated) {
                    playerChallengesById[p.id] = assignNextChallenge(p, nextBoss.difficulty);
                }
            }

            return {
                kind: "player_attack",
                playerId: player.id,
                syntax: submittedChallenge.syntax,
                boss: bossAfterHit,
                nextChallenge: null,
                nextBoss: {
                    index:      nextBoss.index,
                    id:         nextBoss.id,
                    name:       nextBoss.name,
                    difficulty: nextBoss.difficulty,
                    maxHealth:  nextBoss.maxHealth,
                    health:     nextBoss.health,
                    defeated:   nextBoss.defeated,
                },
                playerChallengesById,
                timerRemainingSeconds: session.timer.remainingSeconds,
                handoffDelayMs: PLAYER_TO_HOST_HANDOFF_MS,
                gameOver: false,
                outcome,
            };
        }

        const nextChallenge = assignNextChallenge(player, session.boss.difficulty);
        return {
            kind: "player_attack",
            playerId: player.id,
            syntax: submittedChallenge.syntax,
            boss: bossAfterHit,
            nextChallenge,
            nextBoss: null,
            playerChallengesById: null,
            handoffDelayMs: PLAYER_TO_HOST_HANDOFF_MS,
            gameOver: false,
            outcome,
        };
    }

    // Wrong submission -> boss counterattack + move past the missed prompt
    const attack = bossAttack(session.boss, player);
    const attackText = nextBossMessage(session);
    const outcome = checkGameOutcome(session.boss, playersList, session.timer);

    if (outcome.gameOver) {
        stopSessionTimer(session);
        player.currentChallenge = null;
    }

    const nextChallenge = (!outcome.gameOver && !player.defeated)
        ? assignNextChallenge(player, session.boss.difficulty)
        : null;

    return {
        kind: "boss_attack",
        playerId: player.id,
        attackText,
        damage: attack.damage,
        health: attack.health,
        maxHealth: player.maxHealth,
        defeated: attack.defeated,
        nextChallenge,
        players: getPublicPlayers(session),
        hostTravelMs: HOST_BOSS_TRAVEL_MS,
        gameOver: outcome.gameOver,
        outcome,
    };
}

/**
 * Returns the active session for a room, or null.
 *
 * @param {string} roomCode
 * @returns {TypeByteSession | null}
 */
function getSession(roomCode) {
    return sessions.get(roomCode) || null;
}

/**
 * Stops timers and removes all session state for a room.
 *
 * @param {string} roomCode
 */
function clearSession(roomCode) {
    const session = sessions.get(roomCode);
    if (session) {
        stopSessionTimer(session);
        sessions.delete(roomCode);
    }
}

module.exports = {
    createSession,
    startSessionTimer,
    handleSubmission,
    getSession,
    getPublicPlayers,
    clearSession,
};
