// @ts-check
const { getChallenge } = require("./challenges");
const {
    createBoss,
    damageBoss,
    bossAttack,
    getReducedBossDamage,
    pickRandomBossIndex,
} = require("./boss");
const { SUBMISSION_VERDICT, evaluateSubmission } = require("./input");
const { createTimer, resetTimer, runTimer } = require("./timer");
const { GAME_STATUS, checkGameOutcome, isRoundActive } = require("./outcome");
const {
    PLAYER_MAX_HEALTH,
    PLAYER_ATTACK_DAMAGE,
    MATCH_COOLDOWN_SECONDS,
    SCORE_BY_DIFFICULTY,
    SCORE_INCORRECT_INPUT_PENALTY,
    SCORE_SYNTAX_ERROR_PENALTY,
    SCORE_PER_REMAINING_HP,
    SCORE_VICTORY_BONUS,
    PLAYER_TO_HOST_HANDOFF_MS,
    HOST_BOSS_TRAVEL_MS,
} = require("./constants");

/**
 * @typedef {import("./challenges").Challenge} Challenge
 * @typedef {import("./boss").Boss} Boss
 * @typedef {import("./timer").Timer} Timer
 * @typedef {import("./outcome").Outcome} Outcome
 */

/**
 * @typedef {"INTRO" | "COOLDOWN" | "PLAYING" | "FINISHED"} SessionPhase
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
 * @property {boolean} disconnected
 * @property {boolean} waitingForNextTurn
 * @property {boolean} submittedThisTurn
 * @property {number}  score
 * @property {number}  correctCount
 * @property {number}  incorrectInputCount
 * @property {number}  syntaxErrorCount
 * @property {string[]} usedChallengeIds
 * @property {Challenge | null} currentChallenge
 */

/**
 * @typedef {Object}   PlayerMatchResult
 * @property {number}  rank
 * @property {string}  playerId
 * @property {string}  playerName
 * @property {string}  language
 * @property {number}  score
 * @property {number}  correctCount
 * @property {number}  incorrectInputCount
 * @property {number}  syntaxErrorCount
 * @property {number}  accuracy
 * @property {number}  health
 * @property {number}  maxHealth
 * @property {boolean} defeated
 * @property {boolean} disconnected
 */

/**
 * @typedef {Object}                       TypeByteSession
 * @property {string}                      roomCode
 * @property {Boss}                        boss
 * @property {Map<string, SessionPlayer>}  players
 * @property {SessionPhase}                phase
 * @property {number}                      cooldownRemainingSeconds
 * @property {{ stop: () => void } | null} cooldownHandle
 * @property {Timer}                       timer
 * @property {{ stop: () => void } | null} timerHandle
 * @property {number}                      attackSequence
 * @property {Outcome | null}              finalOutcome
 * @property {PlayerMatchResult[] | null}  finalResults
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
 * Returns only currently connected players.
 * Used for win/loss checks so a permanently disconnected player cannot
 * soft-lock a team wipe, while a solo player refreshing does not trigger
 * an immediate loss (allPlayersDefeated([]) is false).
 *
 * @param {TypeByteSession} session
 * @returns {SessionPlayer[]}
 */
function getConnectedPlayerList(session) {
    const list = [];
    for (const player of session.players.values()) {
        if (!player.disconnected) {
            list.push(player);
        }
    }
    return list;
}

/**
 * Returns a clean, serializable snapshot of the boss for Host/Player broadcasts.
 *
 * @param {Boss} boss
 */
function getPublicBoss(boss) {
    return {
        index:                 boss.index,
        id:                    boss.id,
        name:                  boss.name,
        specialty:             boss.specialty,
        phase:                 boss.phase,
        difficulty:            boss.difficulty,
        damage:                boss.damage,
        attackIntervalSeconds: boss.attackIntervalSeconds,
        maxHealth:             boss.maxHealth,
        health:                boss.health,
        defeated:              boss.defeated,
    };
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
            playerId:           player.id,
            playerName:         player.name,
            role:               player.role,
            language:           player.language,
            health:             player.health,
            maxHealth:          player.maxHealth,
            defeated:           player.defeated,
            disconnected:       player.disconnected,
            waitingForNextTurn: player.waitingForNextTurn,
            score:              player.score,
        });
    }
    return result;
}

/**
 * Draws the next boss-specialty challenge for one player at the given difficulty
 * and records its id so repeats are avoided until the pool is exhausted.
 *
 * @param {SessionPlayer} player
 * @param {string} difficulty
 * @param {string} bossId
 * @returns {Challenge}
 */
function assignNextChallenge(player, difficulty, bossId) {
    const challenge = getChallenge(player.language, difficulty, player.usedChallengeIds, bossId);
    player.usedChallengeIds.push(challenge.id);
    player.currentChallenge = challenge;
    return challenge;
}

/**
 * Generates a unique attack ID for Host -> Player boss attack handoff sync.
 *
 * @param {TypeByteSession} session
 * @returns {string}
 */
function nextAttackId(session) {
    session.attackSequence += 1;
    return `${session.roomCode}-atk-${session.attackSequence}`;
}

/**
 * Stops both the cooldown interval and the boss turn timer if active.
 *
 * @param {TypeByteSession} session
 */
function stopSessionTimers(session) {
    if (session.cooldownHandle) {
        session.cooldownHandle.stop();
        session.cooldownHandle = null;
    }
    if (session.timerHandle) {
        session.timerHandle.stop();
        session.timerHandle = null;
    }
}

/**
 * Computes final performance scores and rankings for every player in the match.
 *
 * @param {TypeByteSession} session
 * @param {Outcome} outcome
 * @returns {PlayerMatchResult[]}
 */
function buildMatchResults(session, outcome) {
    const results = [];
    const victoryBonus = outcome && outcome.status === GAME_STATUS.WIN 
                       ? SCORE_VICTORY_BONUS : 0;

    for(const player of session.players.values()) {
        const totalAttempt  = player.correctCount + player.incorrectInputCount 
                                                  + player.syntaxErrorCount;
        const accuracy      = totalAttempt > 0 
                            ? Math.round((player.correctCount / totalAttempt) * 100)
                            : 0;

        const survivalBonus = player.health * SCORE_PER_REMAINING_HP;
        const finalScore    = Math.max(0, player.score + survivalBonus + victoryBonus);

        results.push({
            rank:                0,
            playerId:            player.id,
            playerName:          player.name,
            language:            player.language,
            score:               finalScore,
            correctCount:        player.correctCount,
            incorrectInputCount: player.incorrectInputCount, 
            syntaxErrorCount:    player.syntaxErrorCount,
            accuracy:            accuracy,
            health:              player.health,
            maxHealth:           player.maxHealth, 
            defeated:            player.defeated,
            disconnected:        player.disconnected,
        });
    }

    results.sort((a, b) => {
        if(b.score !== a.score) 
            return b.score - a.score;
 
        // first tie break
        if(b.correctCount !== a.correctCount)
            return b.correctCount - a.correctCount;

        // second tie break
        return b.health - a.health;
    });

    for(let i = 0; i < results.length; i++) {
        results[i].rank = i + 1;
    }

    return results;
}

/**
 * Initializes a new isolated TypeByte gameplay session for a room.
 * Picks 1 randomized boss (unless `options.bossIndex` is provided for tests)
 * and starts in `phase: "INTRO"` when `options.startInIntro` is true, or
 * `phase: "COOLDOWN"` (unless `options.cooldownSeconds === 0`).
 *
 * @param {string} roomCode
 * @param {Array<{ playerId: string, playerName: string, role?: string, language?: string | null }>} roomPlayers
 * @param {{ bossIndex?: number, cooldownSeconds?: number, roundDurationSeconds?: number, startInIntro?: boolean }} [options]
 * @returns {TypeByteSession}
 */
function createSession(roomCode, roomPlayers, options = {}) {
    clearSession(roomCode);

    if (!Array.isArray(roomPlayers) || roomPlayers.length === 0) {
        throw new Error("Cannot create session without players");
    }

    const bossIndex = typeof options.bossIndex === "number"
        ? options.bossIndex
        : pickRandomBossIndex();

    const boss = createBoss(bossIndex, roomPlayers.length);

    const cooldownSeconds = typeof options.cooldownSeconds === "number"
        ? Math.max(0, Math.floor(options.cooldownSeconds))
        : MATCH_COOLDOWN_SECONDS;

    const duration = typeof options.roundDurationSeconds === "number"
        ? options.roundDurationSeconds
        : boss.attackIntervalSeconds;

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
            id:                  raw.playerId,
            name:                raw.playerName,
            role:                raw.role || "player",
            language,
            maxHealth:           PLAYER_MAX_HEALTH,
            health:              PLAYER_MAX_HEALTH,
            defeated:            false,
            disconnected:        false,
            waitingForNextTurn:  false,
            submittedThisTurn:   false,
            score:               0,
            correctCount:        0,
            incorrectInputCount: 0,
            syntaxErrorCount:    0,
            usedChallengeIds:    [],
            currentChallenge:    null,
        };

        assignNextChallenge(player, boss.difficulty, boss.id);
        players.set(player.id, player);
    }

    const initialPhase = options.startInIntro
        ? "INTRO"
        : (cooldownSeconds > 0 ? "COOLDOWN" : "PLAYING");

    /** @type {TypeByteSession} */
    const session = {
        roomCode,
        boss,
        players,
        phase: initialPhase,
        cooldownRemainingSeconds: cooldownSeconds,
        cooldownHandle: null,
        timer,
        timerHandle: null,
        attackSequence: 0,
        finalOutcome: null,
        finalResults: null,
    };

    sessions.set(roomCode, session);
    return session;
}

/**
 * Transitions a session from `"INTRO"` into `"COOLDOWN"` (or `"PLAYING"` if cooldown is 0).
 * Returns true if the transition occurred, false if the session was not in `"INTRO"`.
 *
 * @param {string} roomCode
 * @returns {boolean}
 */
function beginSessionCooldown(roomCode) {
    const session = sessions.get(roomCode);
    if (!session || session.phase !== "INTRO") {
        return false;
    }

    session.phase = session.cooldownRemainingSeconds > 0 ? "COOLDOWN" : "PLAYING";
    return true;
}

/**
 * Counts down the pre-match cooldown (`3 -> 2 -> 1 -> 0`), then flips
 * `session.phase` to `"PLAYING"` and calls `onRoundStart`.
 *
 * @param {string} roomCode
 * @param {{
 *   onCooldownTick?: (remainingSeconds: number) => void,
 *   onRoundStart?: (info: { boss: ReturnType<typeof getPublicBoss>, timerRemainingSeconds: number }) => void,
 * }} [callbacks]
 * @param {number} [intervalMs]
 */
function startSessionCooldown(roomCode, callbacks = {}, intervalMs = 1000) {
    const session = sessions.get(roomCode);
    if (!session) {
        return null;
    }

    stopSessionTimers(session);

    if (session.phase !== "COOLDOWN" || session.cooldownRemainingSeconds <= 0) {
        session.phase = "PLAYING";
        session.cooldownRemainingSeconds = 0;
        if (typeof callbacks.onRoundStart === "function") {
            callbacks.onRoundStart({
                boss: getPublicBoss(session.boss),
                timerRemainingSeconds: session.timer.remainingSeconds,
            });
        }
        return { stop() {} };
    }

    let stopped = false;

    const id = setInterval(() => {
        if (stopped || sessions.get(roomCode) !== session) {
            return;
        }

        session.cooldownRemainingSeconds = Math.max(0, session.cooldownRemainingSeconds - 1);

        if (typeof callbacks.onCooldownTick === "function") {
            callbacks.onCooldownTick(session.cooldownRemainingSeconds);
        }

        if (session.cooldownRemainingSeconds === 0) {
            handle.stop();
            session.phase = "PLAYING";
            if (typeof callbacks.onRoundStart === "function") {
                callbacks.onRoundStart({
                    boss: getPublicBoss(session.boss),
                    timerRemainingSeconds: session.timer.remainingSeconds,
                });
            }
        }
    }, intervalMs);

    const handle = {
        stop() {
            if (stopped) {
                return;
            }
            stopped = true;
            clearInterval(id);
            if (session.cooldownHandle === handle) {
                session.cooldownHandle = null;
            }
        },
    };

    session.cooldownHandle = handle;
    return handle;
}

/**
 * Executes the repeating turn-end boss AoE attack when the boss timer hits 0:
 * - Hits all living, connected, active players (reduced damage if they
 *   submitted at least once this turn, full damage if idle).
 * - Resets `submittedThisTurn` for everyone.
 * - If the match continues, activates any living players who reconnected
 *   mid-turn (`waitingForNextTurn -> false`) with a fresh challenge and
 *   resets the timer to the boss's current phase interval (10s / 15s / 20s).
 *
 * @param {string} roomCode
 */
function executeBossTurnAttack(roomCode) {
    const session = sessions.get(roomCode);
    if (!session || session.phase !== "PLAYING") {
        return null;
    }

    /** @type {Array<{
     *   attackId: string,
     *   playerId: string,
     *   attackText: string,
     *   damage: number,
     *   health: number,
     *   maxHealth: number,
     *   defeated: boolean,
     *   wasActive: boolean,
     * }>} */
    const attacks = [];

    for (const player of session.players.values()) {
        if (player.defeated || player.disconnected || player.waitingForNextTurn) {
            player.submittedThisTurn = false;
            continue;
        }

        const wasActive = player.submittedThisTurn;
        const damageAmount = wasActive
            ? getReducedBossDamage(session.boss.damage)
            : session.boss.damage;
        const attackText = wasActive ? "BOSS_STRIKE!" : "IDLE_PENALTY!";

        const attack = bossAttack(session.boss, player, damageAmount);
        player.submittedThisTurn = false;

        if (attack.attacked) {
            attacks.push({
                attackId:   nextAttackId(session),
                playerId:   player.id,
                attackText,
                damage:     attack.damage,
                health:     attack.health,
                maxHealth:  player.maxHealth,
                defeated:   attack.defeated,
                wasActive,
            });
        }
    }

    const connectedPlayers = getConnectedPlayerList(session);
    const outcome = checkGameOutcome(session.boss, connectedPlayers, session.timer);

    if (outcome.gameOver) {
        session.phase = "FINISHED";
        stopSessionTimers(session);
        const results = buildMatchResults(session, outcome);
        session.finalOutcome = outcome;
        session.finalResults = results;

        return {
            attacks,
            activatedPlayers: [],
            players: getPublicPlayers(session),
            nextIntervalSeconds: 0,
            hostTravelMs: HOST_BOSS_TRAVEL_MS,
            gameOver: true,
            outcome,
            results,
        };
    }

    /** @type {Array<{ playerId: string, challenge: Challenge }>} */
    const activatedPlayers = [];
    for (const player of session.players.values()) {
        if (!player.disconnected && !player.defeated && player.waitingForNextTurn) {
            player.waitingForNextTurn = false;
            const challenge = assignNextChallenge(player, session.boss.difficulty, session.boss.id);
            activatedPlayers.push({
                playerId: player.id,
                challenge,
            });
        }
    }

    const nextIntervalSeconds = session.boss.attackIntervalSeconds;
    resetTimer(session.timer, nextIntervalSeconds);

    return {
        attacks,
        activatedPlayers,
        players: getPublicPlayers(session),
        nextIntervalSeconds,
        hostTravelMs: HOST_BOSS_TRAVEL_MS,
        gameOver: false,
        outcome,
        results: null,
    };
}

/**
 * Starts (or restarts) the room's repeating boss attack countdown timer.
 * Each time the timer reaches 0, runs `executeBossTurnAttack`, fires
 * `callbacks.onTurnAttack`, and automatically starts the next turn timer
 * until the match ends.
 *
 * @param {string} roomCode
 * @param {{
 *   onTick?: (remainingSeconds: number) => void,
 *   onTurnAttack?: (turnResult: NonNullable<ReturnType<typeof executeBossTurnAttack>>) => void,
 * }} [callbacks]
 * @param {number} [intervalMs]
 */
function startSessionTimer(roomCode, callbacks = {}, intervalMs = 1000) {
    const session = sessions.get(roomCode);
    if (!session) {
        return null;
    }

    if (session.timerHandle) {
        session.timerHandle.stop();
        session.timerHandle = null;
    }

    function runNextTurn() {
        if (!session || session.phase !== "PLAYING" || sessions.get(roomCode) !== session) {
            return;
        }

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
                    const turnResult = executeBossTurnAttack(roomCode);
                    if (!turnResult) {
                        return;
                    }

                    if (typeof callbacks.onTurnAttack === "function") {
                        callbacks.onTurnAttack(turnResult);
                    }

                    if (!turnResult.gameOver && session.phase === "PLAYING" && sessions.get(roomCode) === session) {
                        runNextTurn();
                    }
                },
            },
            intervalMs
        );
    }

    runNextTurn();
    return session.timerHandle;
}

/**
 * Evaluates a player's submitted code string against their active challenge
 * using 3-tier evaluation:
 * - Stale/mismatched challengeId: ignored without damaging the player or counting as a turn submission.
 * - `MATCH`: damages boss (-1 HP), escalates phase at 75%/50%/25%, awards score.
 * - `INCORRECT_INPUT`: reduced boss counterattack ("INCORRECT_INPUT!"), -15 pts, retires prompt.
 * - `SYNTAX_ERROR`: full boss counterattack ("SYNTAX_ERROR!" / "MISSING_SEMICOLON!"), -30 pts, retires prompt.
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

    if (session.phase === "INTRO") {
        return { kind: "ignored", reason: "INTRO_ACTIVE" };
    }

    if (session.phase === "COOLDOWN") {
        return { kind: "ignored", reason: "COOLDOWN_ACTIVE" };
    }

    if (session.phase !== "PLAYING") {
        return { kind: "ignored", reason: "ROUND_NOT_ACTIVE" };
    }

    const connectedPlayers = getConnectedPlayerList(session);
    if (!isRoundActive(session.boss, connectedPlayers, session.timer)) {
        return { kind: "ignored", reason: "ROUND_NOT_ACTIVE" };
    }

    if (player.disconnected) {
        return { kind: "ignored", reason: "PLAYER_DISCONNECTED" };
    }

    if (player.waitingForNextTurn) {
        return { kind: "ignored", reason: "WAITING_FOR_NEXT_TURN" };
    }

    if (player.defeated || !player.currentChallenge) {
        return { kind: "ignored", reason: "PLAYER_DEFEATED" };
    }

    const submittedChallenge = player.currentChallenge;
    if (typeof challengeId !== "string" || challengeId !== submittedChallenge.id) {
        return { kind: "ignored", reason: "STALE_CHALLENGE" };
    }

    player.submittedThisTurn = true;
    const evaluation = evaluateSubmission(submittedChallenge, typed);

    if (evaluation.verdict === SUBMISSION_VERDICT.MATCH) {
        const previousPhase = session.boss.phase;
        damageBoss(session.boss, PLAYER_ATTACK_DAMAGE);

        const phaseChanged = !session.boss.defeated && session.boss.phase !== previousPhase;
        const difficultyPoints = SCORE_BY_DIFFICULTY[submittedChallenge.difficulty] || SCORE_BY_DIFFICULTY.EASY;
        player.correctCount += 1;
        player.score += difficultyPoints;

        const bossAfterHit = getPublicBoss(session.boss);
        const outcome = checkGameOutcome(session.boss, connectedPlayers, session.timer);

        if (outcome.status === GAME_STATUS.WIN) {
            session.phase = "FINISHED";
            stopSessionTimers(session);
            player.currentChallenge = null;
            const results = buildMatchResults(session, outcome);
            session.finalOutcome = outcome;
            session.finalResults = results;

            return {
                kind: "player_attack",
                verdict: evaluation.verdict,
                playerId: player.id,
                syntax: submittedChallenge.syntax,
                boss: bossAfterHit,
                phaseChanged: false,
                nextChallenge: null,
                players: getPublicPlayers(session),
                handoffDelayMs: PLAYER_TO_HOST_HANDOFF_MS,
                gameOver: true,
                outcome,
                results,
            };
        }

        const nextChallenge = assignNextChallenge(player, session.boss.difficulty, session.boss.id);
        return {
            kind: "player_attack",
            verdict: evaluation.verdict,
            playerId: player.id,
            syntax: submittedChallenge.syntax,
            boss: bossAfterHit,
            phaseChanged,
            nextChallenge,
            players: getPublicPlayers(session),
            handoffDelayMs: PLAYER_TO_HOST_HANDOFF_MS,
            gameOver: false,
            outcome,
            results: null,
        };
    }

    // Wrong submission -> 3-tier counterattack + move past the missed prompt
    const isIncorrectInput = evaluation.verdict === SUBMISSION_VERDICT.INCORRECT_INPUT;
    const damageAmount = isIncorrectInput
        ? getReducedBossDamage(session.boss.damage)
        : session.boss.damage;
    const attackText = evaluation.errorCode
        || (isIncorrectInput ? "INCORRECT_INPUT!" : "SYNTAX_ERROR!");

    if (isIncorrectInput) {
        player.incorrectInputCount += 1;
        player.score -= SCORE_INCORRECT_INPUT_PENALTY;
    } else {
        player.syntaxErrorCount += 1;
        player.score -= SCORE_SYNTAX_ERROR_PENALTY;
    }

    const attack = bossAttack(session.boss, player, damageAmount);
    const attackId = nextAttackId(session);
    const outcome = checkGameOutcome(session.boss, connectedPlayers, session.timer);
    /** @type {PlayerMatchResult[] | null} */
    let results = null;

    if (outcome.gameOver) {
        session.phase = "FINISHED";
        stopSessionTimers(session);
        player.currentChallenge = null;
        results = buildMatchResults(session, outcome);
        session.finalOutcome = outcome;
        session.finalResults = results;
    }

    const nextChallenge = (!outcome.gameOver && !player.defeated)
        ? assignNextChallenge(player, session.boss.difficulty, session.boss.id)
        : null;

    return {
        kind: "boss_attack",
        attackId,
        verdict: evaluation.verdict,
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
        results,
    };
}

/**
 * Marks a player as disconnected mid-match while preserving their HP, score, and prompt.
 *
 * @param {string} roomCode
 * @param {string} playerId
 */
function markPlayerDisconnected(roomCode, playerId) {
    const session = sessions.get(roomCode);
    if (!session) {
        return null;
    }

    const player = session.players.get(playerId);
    if (!player) {
        return null;
    }

    player.disconnected = true;
    player.waitingForNextTurn = false;

    return {
        roomCode: session.roomCode,
        playerId: player.id,
        players: getPublicPlayers(session),
    };
}

/**
 * Reconnects a disconnected player into an active match.
 * If the match is mid-turn (`phase === "PLAYING"`) and the player is alive,
 * they wait (`waitingForNextTurn: true`) until the next turn timer starts.
 *
 * @param {string} roomCode
 * @param {string} playerId
 */
function rejoinSessionPlayer(roomCode, playerId) {
    const session = sessions.get(roomCode);
    if (!session) {
        return null;
    }

    const player = session.players.get(playerId);
    if (!player) {
        return null;
    }

    player.disconnected = false;
    player.waitingForNextTurn = session.phase === "PLAYING" && !player.defeated;

    return {
        roomCode:                 session.roomCode,
        playerId:                 player.id,
        playerName:               player.name,
        role:                     player.role,
        language:                 player.language,
        health:                   player.health,
        maxHealth:                player.maxHealth,
        defeated:                 player.defeated,
        waitingForNextTurn:       player.waitingForNextTurn,
        boss:                     getPublicBoss(session.boss),
        players:                  getPublicPlayers(session),
        phase:                    session.phase,
        cooldownRemainingSeconds: session.cooldownRemainingSeconds,
        timerRemainingSeconds:    session.timer.remainingSeconds,
        challenge:                player.waitingForNextTurn ? null : player.currentChallenge,
        outcome:                  session.finalOutcome,
        results:                  session.finalResults,
    };
}

/**
 * Adds a newly joined room player to an already-running TypeByte session.
 *
 * @param {string} roomCode
 * @param {{ playerId: string, playerName: string, role?: string }} roomPlayer
 * @returns {object | null}
 */
function addSessionPlayer(roomCode, roomPlayer) {
    const session = sessions.get(roomCode);
    if (!session || session.phase === "FINISHED") {
        return null;
    }
    if (session.players.has(roomPlayer.playerId)) {
        return rejoinSessionPlayer(roomCode, roomPlayer.playerId);
    }

    /** @type {SessionPlayer} */
    const player = {
        id:                  roomPlayer.playerId,
        name:                roomPlayer.playerName,
        role:                roomPlayer.role || "player",
        language:            "python",
        maxHealth:           PLAYER_MAX_HEALTH,
        health:              PLAYER_MAX_HEALTH,
        defeated:            false,
        disconnected:        false,
        waitingForNextTurn:  session.phase === "PLAYING",
        submittedThisTurn:   false,
        score:               0,
        correctCount:        0,
        incorrectInputCount: 0,
        syntaxErrorCount:    0,
        usedChallengeIds:    [],
        currentChallenge:    null,
    };

    if (session.phase !== "PLAYING") {
        assignNextChallenge(player, session.boss.difficulty, session.boss.id);
    }

    session.players.set(player.id, player);
    return rejoinSessionPlayer(roomCode, player.id);
}

/**
 * Updates a mid-game player's selected language and assigns a matching challenge.
 *
 * @param {string} roomCode
 * @param {string} playerId
 * @param {string} language
 * @returns {object | null}
 */
function updateSessionPlayerLanguage(roomCode, playerId, language) {
    const session = sessions.get(roomCode);
    if (!session) {
        return null;
    }

    const player = session.players.get(playerId);
    if (!player) {
        return null;
    }

    const normalized = typeof language === "string" ? language.trim().toLowerCase() : "";
    player.language = normalized || "python";
    player.usedChallengeIds = [];
    player.currentChallenge = null;
    player.waitingForNextTurn = false;

    if (!player.defeated) {
        assignNextChallenge(player, session.boss.difficulty, session.boss.id);
    }

    return rejoinSessionPlayer(roomCode, playerId);
}

/**
 * Updates a player's lobby role in the active session.
 *
 * @param {string} roomCode
 * @param {string} playerId
 * @param {string} role
 * @returns {object | null}
 */
function updateSessionPlayerRole(roomCode, playerId, role) {
    const session = sessions.get(roomCode);
    if (!session) {
        return null;
    }

    const player = session.players.get(playerId);
    if (!player) {
        return null;
    }

    player.role = role;
    return rejoinSessionPlayer(roomCode, playerId);
}

/**
 * Finds a currently disconnected session player by nickname (case-insensitive)
 * for manual JOIN_ROOM reconnection fallback.
 *
 * @param {string} roomCode
 * @param {string} playerName
 * @returns {SessionPlayer | null}
 */
function findDisconnectedPlayerByName(roomCode, playerName) {
    const session = sessions.get(roomCode);
    if (!session || typeof playerName !== "string") {
        return null;
    }

    const normalized = playerName.trim().toLowerCase();
    if (!normalized) {
        return null;
    }

    for (const player of session.players.values()) {
        if (player.disconnected && player.name.trim().toLowerCase() === normalized) {
            return player;
        }
    }

    return null;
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
        stopSessionTimers(session);
        sessions.delete(roomCode);
    }
}

module.exports = {
    createSession,
    beginSessionCooldown,
    startSessionCooldown,
    startSessionTimer,
    executeBossTurnAttack,
    handleSubmission,
    buildMatchResults,
    markPlayerDisconnected,
    rejoinSessionPlayer,
    addSessionPlayer,
    updateSessionPlayerLanguage,
    updateSessionPlayerRole,
    findDisconnectedPlayerByName,
    getSession,
    getPublicBoss,
    getPublicPlayers,
    clearSession,
};
