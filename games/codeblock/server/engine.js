// CodeBlock Server-Authoritative 3-Round Game Engine (CommonJS)
// Manages Instructions -> Round Intro -> Questions -> In-Place Reveal -> Next Round -> Game Over.

const PACKS = {
    python: require("../data/packs/python.json"),
    javascript: require("../data/packs/javascript.json"),
    java: require("../data/packs/java.json"),
};
const SUPPORTED_LANGUAGES = Object.keys(PACKS);

const INSTRUCTIONS_MS = 12000;
const ROUND_INTRO_MS = 8000;
const REVEAL_MS = 5000;
const TALLY_MS = 6000;
const BASE_POINTS = 100;
const MAX_SPEED_BONUS = 500;
const STEAL_PENALTY = 100;
const MAX_STEAL_PER_QUESTION = 300;
const OPTION_IDS = ["A", "B", "C", "D"];

const DEFAULT_SETTINGS = Object.freeze({
    difficulty: "normal",
    language: "python",
    timePerQuestion: 20,
    questionsPerRound: 5,
    roundTwists: true,
    sfxEnabled: true,
    musicEnabled: true,
});

const PRESET_TIERS = {
    casual: ["easy", "easy", "medium"],
    normal: ["easy", "medium", "hard"],
    expert: ["medium", "hard", "hard"],
};

const activeGames = new Map();

function normalizeSettings(raw = {}) {
    return {
        difficulty: ["casual", "normal", "expert"].includes(raw.difficulty)
            ? raw.difficulty
            : DEFAULT_SETTINGS.difficulty,
        language: SUPPORTED_LANGUAGES.includes(raw.language)
            ? raw.language
            : DEFAULT_SETTINGS.language,
        timePerQuestion: [15, 20, 30].includes(Number(raw.timePerQuestion))
            ? Number(raw.timePerQuestion)
            : DEFAULT_SETTINGS.timePerQuestion,
        questionsPerRound: [3, 5].includes(Number(raw.questionsPerRound))
            ? Number(raw.questionsPerRound)
            : DEFAULT_SETTINGS.questionsPerRound,
        roundTwists:
            typeof raw.roundTwists === "boolean"
                ? raw.roundTwists
                : DEFAULT_SETTINGS.roundTwists,
        sfxEnabled:
            typeof raw.sfxEnabled === "boolean"
                ? raw.sfxEnabled
                : DEFAULT_SETTINGS.sfxEnabled,
        musicEnabled:
            typeof raw.musicEnabled === "boolean"
                ? raw.musicEnabled
                : DEFAULT_SETTINGS.musicEnabled,
    };
}

function shuffle(items) {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function buildRounds(settings) {
    const pack = PACKS[settings.language] || PACKS.python;
    const packQuestions = Array.isArray(pack.questions) ? pack.questions : [];
    const tiers = PRESET_TIERS[settings.difficulty] || PRESET_TIERS.normal;
    const perRound = settings.questionsPerRound;
    const usedIds = new Set();

    const pools = {
        easy: shuffle(packQuestions.filter((q) => q.difficulty === "easy")),
        medium: shuffle(packQuestions.filter((q) => q.difficulty === "medium")),
        hard: shuffle(packQuestions.filter((q) => q.difficulty === "hard")),
    };

    const allShuffled = shuffle(packQuestions);

    return tiers.map((tier, roundIdx) => {
        const roundNumber = roundIdx + 1;
        const twist = !settings.roundTwists
            ? "standard"
            : roundNumber === 2
              ? "double"
              : roundNumber === 3
                ? "steal"
                : "standard";

        const picked = [];
        const pool = pools[tier] || [];
        while (picked.length < perRound && pool.length > 0) {
            const candidate = pool.pop();
            if (!usedIds.has(candidate.id)) {
                usedIds.add(candidate.id);
                picked.push(candidate);
            }
        }
        for (const fallback of allShuffled) {
            if (picked.length >= perRound) break;
            if (!usedIds.has(fallback.id)) {
                usedIds.add(fallback.id);
                picked.push(fallback);
            }
        }

        const questions = picked.map((q) => {
            const indexed = q.options.map((text, idx) => ({
                text,
                isCorrect: idx === q.correctIndex,
            }));
            const shuffledOpts = shuffle(indexed);
            let correctOptionId = "A";
            const options = shuffledOpts.map((opt, idx) => {
                const id = OPTION_IDS[idx];
                if (opt.isCorrect) correctOptionId = id;
                return { id, text: opt.text };
            });

            return {
                id: q.id,
                language: q.language || pack.language || settings.language,
                difficulty: q.difficulty,
                lines: q.lines,
                options,
                correctOptionId,
                correctText: options.find((o) => o.id === correctOptionId)?.text || "",
                explanation: q.explanation,
            };
        });

        return {
            round: roundNumber,
            difficulty: tier,
            twist,
            questions,
        };
    });
}

function serializePlayers(room, game) {
    return room.players.map((p) => {
        const stats = game?.scores.get(p.playerId);
        return {
            playerId: p.playerId,
            playerName: p.playerName,
            role: p.role,
            ready: Boolean(p.ready),
            score: stats ? stats.totalScore : 0,
        };
    });
}

function computeStandings(room, game) {
    const list = room.players.map((p, idx) => {
        const stats = game.scores.get(p.playerId) || {
            totalScore: 0,
            correctCount: 0,
            totalCorrectMs: 0,
            joinOrder: idx,
        };
        return {
            playerId: p.playerId,
            playerName: p.playerName,
            role: p.role,
            totalScore: stats.totalScore,
            correctCount: stats.correctCount,
            totalCorrectMs: stats.totalCorrectMs,
            joinOrder: stats.joinOrder,
            connected: Boolean(p.connection && p.connection.readyState === 1),
        };
    });

    list.sort((a, b) => {
        if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
        if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
        if (a.totalCorrectMs !== b.totalCorrectMs) return a.totalCorrectMs - b.totalCorrectMs;
        return a.joinOrder - b.joinOrder;
    });

    return list.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
}

function clearGameTimer(game) {
    if (game && game.timer) {
        clearTimeout(game.timer);
        game.timer = null;
    }
}

function sendJson(ws, payload) {
    if (ws && ws.readyState === 1) {
        ws.send(JSON.stringify(payload));
    }
}

function buildBasePhasePayload(room, game) {
    return {
        type: "CODEBLOCK_PHASE",
        roomCode: room.roomCode,
        maxPlayers: room.maxPlayers,
        players: serializePlayers(room, game),
        settings: game.settings,
        phase: game.phase,
        round: game.roundIndex + 1,
        totalRounds: game.rounds.length,
        questionIndex: game.questionIndex + 1,
        questionsPerRound: game.settings.questionsPerRound,
    };
}

function broadcastViews(room, game, buildHostExtra, buildPlayerExtra) {
    game.lastBuildPlayerExtra = buildPlayerExtra || null;
    const base = buildBasePhasePayload(room, game);

    sendJson(room.creatorConnection, {
        ...base,
        ...(buildHostExtra ? buildHostExtra() : {}),
    });

    for (const player of room.players) {
        const stats = game.scores.get(player.playerId);
        sendJson(player.connection, {
            ...base,
            ownScore: stats ? stats.totalScore : 0,
            ...(buildPlayerExtra ? buildPlayerExtra(player) : {}),
        });
    }
}

function enterRoundIntro(room, game, getRoom) {
    clearGameTimer(game);
    const currentRound = game.rounds[game.roundIndex];
    game.phase = "round_intro";
    room.codeblockPhase = "round_intro";

    const startedAt = Date.now();
    const extra = () => ({
        twist: currentRound.twist,
        difficulty: currentRound.difficulty,
        durationMs: ROUND_INTRO_MS,
        startedAt,
        held: false,
    });

    broadcastViews(room, game, extra, extra);

    game.timer = setTimeout(() => {
        if (getRoom(room.roomCode) !== room || activeGames.get(room.roomCode) !== game) return;
        game.questionIndex = 0;
        enterQuestionActive(room, game, getRoom);
    }, ROUND_INTRO_MS);
}

function enterQuestionActive(room, game, getRoom) {
    clearGameTimer(game);
    const currentRound = game.rounds[game.roundIndex];
    const currentQ = currentRound.questions[game.questionIndex];

    game.phase = "question_active";
    room.codeblockPhase = "question_active";
    game.answers = new Map();
    game.questionStartedAt = Date.now();
    game.questionDurationMs = game.settings.timePerQuestion * 1000;

    // Capture pre-question leader for Round 3 Steal rules
    const preStandings = computeStandings(room, game);
    game.preQuestionLeaderId = preStandings[0]?.playerId || null;
    const preLeaderName =
        currentRound.twist === "steal" && preStandings[0]?.totalScore > 0
            ? preStandings[0].playerName
            : null;

    const publicQuestion = {
        id: currentQ.id,
        language: currentQ.language || game.settings.language || "python",
        difficulty: currentQ.difficulty,
        lines: currentQ.lines,
        options: currentQ.options,
    };

    const totalConnected = room.players.filter(
        (p) => p.connection && p.connection.readyState === 1
    ).length;

    broadcastViews(
        room,
        game,
        () => ({
            twist: currentRound.twist,
            difficulty: currentRound.difficulty,
            leaderName: preLeaderName,
            durationMs: game.questionDurationMs,
            startedAt: game.questionStartedAt,
            answeredCount: 0,
            totalConnected: Math.max(1, totalConnected),
            question: publicQuestion,
        }),
        () => ({
            twist: currentRound.twist,
            difficulty: currentRound.difficulty,
            leaderName: preLeaderName,
            durationMs: game.questionDurationMs,
            startedAt: game.questionStartedAt,
            answeredCount: 0,
            totalConnected: Math.max(1, totalConnected),
            ownAnswer: null,
            question: publicQuestion,
        })
    );

    game.timer = setTimeout(() => {
        if (getRoom(room.roomCode) !== room || activeGames.get(room.roomCode) !== game) return;
        finishQuestion(room, game, getRoom);
    }, game.questionDurationMs);
}

function finishQuestion(room, game, getRoom) {
    clearGameTimer(game);
    const currentRound = game.rounds[game.roundIndex];
    const currentQ = currentRound.questions[game.questionIndex];

    game.phase = "question_reveal";
    room.codeblockPhase = "question_reveal";

    const durationMs = game.questionDurationMs;
    const multiplier = currentRound.twist === "double" ? 2 : 1;
    const perPlayerResults = new Map();

    // Step 1: Normal / Double speed-based points
    for (const player of room.players) {
        const stats = game.scores.get(player.playerId);
        const ans = game.answers.get(player.playerId);
        const correct = Boolean(ans && ans.optionId === currentQ.correctOptionId);
        let basePoints = 0;
        let roundPoints = 0;

        if (correct) {
            const clampedMs = Math.max(0, Math.min(durationMs, ans.timeMs));
            const remainingRatio = 1 - clampedMs / durationMs;
            basePoints = BASE_POINTS + Math.round(MAX_SPEED_BONUS * remainingRatio);
            roundPoints = basePoints * multiplier;
            stats.totalScore += roundPoints;
            stats.correctCount += 1;
            stats.totalCorrectMs += clampedMs;
        }

        perPlayerResults.set(player.playerId, {
            playerId: player.playerId,
            playerName: player.playerName,
            optionId: ans ? ans.optionId : null,
            timeMs: ans ? ans.timeMs : null,
            correct,
            basePoints,
            roundPoints,
            stealDelta: 0,
            totalDelta: roundPoints,
        });
    }

    // Step 2: Round 3 Steal resolution
    const transfers = [];
    if (currentRound.twist === "steal" && game.preQuestionLeaderId) {
        const leaderId = game.preQuestionLeaderId;
        const leaderStats = game.scores.get(leaderId);
        const leaderAns = game.answers.get(leaderId);
        const leaderName =
            room.players.find((p) => p.playerId === leaderId)?.playerName || "Leader";

        if (leaderStats && leaderStats.totalScore > 0) {
            const stealers = room.players
                .filter((p) => p.playerId !== leaderId)
                .map((p) => perPlayerResults.get(p.playerId))
                .filter((r) => {
                    if (!r || !r.correct) return false;
                    if (!leaderAns) return true;
                    return r.timeMs < leaderAns.timeMs;
                })
                .sort((a, b) => a.timeMs - b.timeMs);

            if (stealers.length > 0) {
                const desiredTotal = Math.min(
                    MAX_STEAL_PER_QUESTION,
                    stealers.length * STEAL_PENALTY
                );
                const actualTotal = Math.min(leaderStats.totalScore, desiredTotal);
                if (actualTotal > 0) {
                    const baseShare = Math.floor(actualTotal / stealers.length);
                    let remainder = actualTotal - baseShare * stealers.length;

                    leaderStats.totalScore = Math.max(0, leaderStats.totalScore - actualTotal);
                    const leaderRes = perPlayerResults.get(leaderId);
                    if (leaderRes) {
                        leaderRes.stealDelta -= actualTotal;
                        leaderRes.totalDelta -= actualTotal;
                    }

                    for (const stealer of stealers) {
                        const share = baseShare + (remainder > 0 ? 1 : 0);
                        if (remainder > 0) remainder -= 1;
                        if (share <= 0) continue;

                        const sStats = game.scores.get(stealer.playerId);
                        if (sStats) sStats.totalScore += share;
                        stealer.stealDelta += share;
                        stealer.totalDelta += share;
                        transfers.push({
                            fromId: leaderId,
                            fromName: leaderName,
                            toId: stealer.playerId,
                            toName: stealer.playerName,
                            amount: share,
                        });
                    }
                }
            }
        }
    }

    const standings = computeStandings(room, game);
    const resultsList = Array.from(perPlayerResults.values()).map((r) => ({
        ...r,
        totalScore: game.scores.get(r.playerId)?.totalScore || 0,
    }));
    const topScorer =
        resultsList
            .filter((r) => r.correct)
            .sort((a, b) => b.totalDelta - a.totalDelta || a.timeMs - b.timeMs)[0] || null;

    const revealStartedAt = Date.now();
    const publicQuestion = {
        id: currentQ.id,
        language: currentQ.language || game.settings.language || "python",
        difficulty: currentQ.difficulty,
        lines: currentQ.lines,
        options: currentQ.options,
    };

    const choiceCounts = { A: 0, B: 0, C: 0, D: 0 };
    for (const ans of game.answers.values()) {
        if (ans?.optionId && Object.hasOwn(choiceCounts, ans.optionId)) {
            choiceCounts[ans.optionId] += 1;
        }
    }

    const revealPayload = {
        correctOptionId: currentQ.correctOptionId,
        correctText: currentQ.correctText,
        explanation: currentQ.explanation,
        choiceCounts,
        results: resultsList,
        transfers,
        topScorer,
    };

    broadcastViews(
        room,
        game,
        () => ({
            twist: currentRound.twist,
            difficulty: currentRound.difficulty,
            durationMs: REVEAL_MS,
            startedAt: revealStartedAt,
            question: publicQuestion,
            reveal: revealPayload,
            standings,
        }),
        (player) => ({
            twist: currentRound.twist,
            difficulty: currentRound.difficulty,
            durationMs: REVEAL_MS,
            startedAt: revealStartedAt,
            question: publicQuestion,
            reveal: {
                correctOptionId: currentQ.correctOptionId,
                correctText: currentQ.correctText,
                explanation: currentQ.explanation,
                choiceCounts,
                transfers,
            },
            ownResult: resultsList.find((r) => r.playerId === player.playerId) || null,
            standings,
        })
    );

    game.timer = setTimeout(() => {
        if (getRoom(room.roomCode) !== room || activeGames.get(room.roomCode) !== game) return;
        advanceAfterReveal(room, game, getRoom);
    }, REVEAL_MS);
}

function advanceAfterReveal(room, game, getRoom) {
    const currentRound = game.rounds[game.roundIndex];

    // More questions left in this round -> go straight to next question
    if (game.questionIndex + 1 < currentRound.questions.length) {
        game.questionIndex += 1;
        enterQuestionActive(room, game, getRoom);
        return;
    }

    // End of Round 1 or Round 2 -> show Figma 33:2 Round Tally before next round
    if (game.roundIndex + 1 < game.rounds.length) {
        enterRoundTally(room, game, getRoom);
        return;
    }

    // End of Final Round -> go straight to Figma 32:2 Final Leaderboard (no early spoiler!)
    clearGameTimer(game);
    game.phase = "game_over";
    room.codeblockPhase = "game_over";
    const standings = computeStandings(room, game);

    broadcastViews(
        room,
        game,
        () => ({ standings }),
        () => ({ standings })
    );
}

function enterRoundTally(room, game, getRoom) {
    clearGameTimer(game);
    const currentRound = game.rounds[game.roundIndex];
    const nextRound = game.rounds[game.roundIndex + 1];
    const twistLabel =
        nextRound?.twist === "double"
            ? "DOUBLE"
            : nextRound?.twist === "steal"
              ? "STEAL"
              : "NORMAL";

    const badgeLabel = `ROUND ${currentRound.round} COMPLETE`;
    const upNextText = nextRound
        ? `UP NEXT: ROUND ${nextRound.round} — ${twistLabel}`
        : "UP NEXT: FINAL LEADERBOARD";

    game.phase = "round_tally";
    room.codeblockPhase = "round_tally";

    const standings = computeStandings(room, game);
    const startedAt = Date.now();
    const extra = () => ({
        twist: currentRound.twist,
        durationMs: TALLY_MS,
        startedAt,
        badgeLabel,
        upNextText,
        isRoundEnd: true,
        standings,
    });

    broadcastViews(room, game, extra, extra);

    game.timer = setTimeout(() => {
        if (getRoom(room.roomCode) !== room || activeGames.get(room.roomCode) !== game) return;
        game.roundIndex += 1;
        game.questionIndex = 0;
        enterRoundIntro(room, game, getRoom);
    }, TALLY_MS);
}

function startCodeBlockGame(room, ws, getRoom) {
    const sender = room.players.find((p) => p.connection === ws);
    if (!sender || sender.role !== "lobby_host") {
        throw new Error("UNAUTHORIZED");
    }
    if (room.players.length < 2) {
        throw new Error("NOT_ENOUGH_PLAYERS");
    }
    const nonLeaderPlayers = room.players.filter((p) => p.role !== "lobby_host");
    if (
        nonLeaderPlayers.length === 0 ||
        !nonLeaderPlayers.every((p) => Boolean(p.ready))
    ) {
        throw new Error("PLAYERS_NOT_READY");
    }

    cleanupRoomGame(room.roomCode);

    const settings = normalizeSettings(room.settings || DEFAULT_SETTINGS);
    const rounds = buildRounds(settings);
    const scores = new Map();
    room.players.forEach((p, idx) => {
        scores.set(p.playerId, {
            totalScore: 0,
            correctCount: 0,
            totalCorrectMs: 0,
            joinOrder: idx,
        });
    });

    const game = {
        roomCode: room.roomCode,
        settings,
        rounds,
        roundIndex: 0,
        questionIndex: 0,
        phase: "instructions",
        scores,
        answers: new Map(),
        questionStartedAt: 0,
        questionDurationMs: settings.timePerQuestion * 1000,
        preQuestionLeaderId: null,
        timer: null,
    };

    activeGames.set(room.roomCode, game);
    room.codeblockPhase = "instructions";

    const startedAt = Date.now();
    broadcastViews(
        room,
        game,
        () => ({ durationMs: INSTRUCTIONS_MS, startedAt }),
        () => ({ durationMs: INSTRUCTIONS_MS, startedAt })
    );

    game.timer = setTimeout(() => {
        if (getRoom(room.roomCode) !== room || activeGames.get(room.roomCode) !== game) return;
        enterRoundIntro(room, game, getRoom);
    }, INSTRUCTIONS_MS);

    return game;
}

function submitCodeBlockAnswer(room, ws, optionId, getRoom) {
    const game = activeGames.get(room.roomCode);
    if (!game || game.phase !== "question_active") return;

    const player = room.players.find((p) => p.connection === ws);
    if (!player) throw new Error("PLAYER_NOT_FOUND");
    if (!OPTION_IDS.includes(optionId)) throw new Error("INVALID_OPTION");
    if (game.answers.has(player.playerId)) return; // First valid answer locks

    const timeMs = Math.max(0, Date.now() - game.questionStartedAt);
    game.answers.set(player.playerId, { optionId, timeMs });

    const currentRound = game.rounds[game.roundIndex];
    const currentQ = currentRound?.questions[game.questionIndex];
    const isCorrect = Boolean(currentQ && optionId === currentQ.correctOptionId);

    const connectedPlayers = room.players.filter(
        (p) => p.connection && p.connection.readyState === 1
    );
    const answeredCount = game.answers.size;
    const allAnswered =
        connectedPlayers.length > 0 &&
        connectedPlayers.every((p) => game.answers.has(p.playerId));

    // Confirm lock + immediate correctness to sender (without revealing winning letter if wrong)
    sendJson(ws, {
        type: "CODEBLOCK_ANSWER_LOCKED",
        roomCode: room.roomCode,
        optionId,
        isCorrect,
        answeredCount,
        totalConnected: Math.max(1, connectedPlayers.length),
    });
    sendJson(room.creatorConnection, {
        type: "CODEBLOCK_ANSWER_COUNT",
        roomCode: room.roomCode,
        answeredCount,
        totalConnected: Math.max(1, connectedPlayers.length),
    });

    if (allAnswered) {
        finishQuestion(room, game, getRoom);
    }
}

function handlePlayerDisconnect(room, ws, getRoom) {
    const game = activeGames.get(room.roomCode);
    if (!game || game.phase !== "question_active") return;

    const connectedPlayers = room.players.filter(
        (p) => !p.disconnected && p.connection && p.connection.readyState === 1
    );
    const answeredCount = game.answers.size;
    const allAnswered =
        connectedPlayers.length > 0 &&
        connectedPlayers.every((p) => game.answers.has(p.playerId));

    sendJson(room.creatorConnection, {
        type: "CODEBLOCK_ANSWER_COUNT",
        roomCode: room.roomCode,
        answeredCount,
        totalConnected: Math.max(1, connectedPlayers.length),
    });

    if (allAnswered) {
        finishQuestion(room, game, getRoom);
    }
}

function rejoinCodeBlockPlayer(room, ws, playerId) {
    const game = activeGames.get(room.roomCode);
    if (!game) {
        throw new Error("GAME_NOT_ACTIVE");
    }

    const player = room.players.find((p) => p.playerId === playerId);
    if (!player) {
        throw new Error("PLAYER_NOT_FOUND");
    }

    if (
        player.connection &&
        player.connection !== ws &&
        player.connection.readyState === 1
    ) {
        try {
            player.connection.close(1000, "Rejoined from new connection");
        } catch {
            // Ignore close errors on stale sockets
        }
    }

    player.connection = ws;
    player.disconnected = false;

    const players = serializePlayers(room, game);
    sendJson(ws, {
        type: "JOIN_SUCCESS",
        roomCode: room.roomCode,
        gameMode: room.gameMode,
        maxPlayers: room.maxPlayers,
        playerId: player.playerId,
        playerName: player.playerName,
        role: player.role,
        players,
        rejoined: true,
    });

    const stats = game.scores.get(player.playerId);
    const extra = game.lastBuildPlayerExtra ? game.lastBuildPlayerExtra(player) : {};
    const livePatch = {};

    if (game.phase === "question_active") {
        const currentRound = game.rounds[game.roundIndex];
        const currentQ = currentRound?.questions[game.questionIndex];
        const existingAns = game.answers.get(player.playerId);
        const connectedPlayers = room.players.filter(
            (p) => !p.disconnected && p.connection && p.connection.readyState === 1
        );

        livePatch.answeredCount = game.answers.size;
        livePatch.totalConnected = Math.max(1, connectedPlayers.length);
        livePatch.ownAnswer = existingAns ? existingAns.optionId : null;
        if (existingAns && currentQ) {
            livePatch.ownAnswerCorrect = existingAns.optionId === currentQ.correctOptionId;
        }

        sendJson(room.creatorConnection, {
            type: "CODEBLOCK_ANSWER_COUNT",
            roomCode: room.roomCode,
            answeredCount: game.answers.size,
            totalConnected: Math.max(1, connectedPlayers.length),
        });
    }

    sendJson(ws, {
        ...buildBasePhasePayload(room, game),
        ownScore: stats ? stats.totalScore : 0,
        ...extra,
        ...livePatch,
    });

    return player;
}

function returnCodeBlockToLobby(room, ws) {
    if (room.creatorConnection !== ws) {
        throw new Error("UNAUTHORIZED");
    }

    cleanupRoomGame(room.roomCode);
    room.codeblockPhase = "lobby";

    // Prune players who disconnected during the match and ensure a valid Room Leader exists
    room.players = room.players.filter(
        (p) => !p.disconnected && p.connection && p.connection.readyState === 1
    );
    if (room.players.length > 0) {
        const hasLeader = room.players.some((p) => p.role === "lobby_host");
        if (!hasLeader) {
            room.players[0].role = "lobby_host";
            room.lobbyHost = room.players[0].playerId;
        }
    } else {
        room.lobbyHost = null;
    }

    for (const p of room.players) {
        p.ready = false;
    }

    const payload = {
        type: "CODEBLOCK_PHASE",
        roomCode: room.roomCode,
        maxPlayers: room.maxPlayers,
        players: serializePlayers(room, null),
        settings: normalizeSettings(room.settings || DEFAULT_SETTINGS),
        phase: "lobby",
    };

    sendJson(room.creatorConnection, payload);
    for (const p of room.players) {
        sendJson(p.connection, payload);
    }
}

function cleanupRoomGame(roomCode) {
    const game = activeGames.get(roomCode);
    if (game) {
        clearGameTimer(game);
        activeGames.delete(roomCode);
    }
}

module.exports = {
    DEFAULT_SETTINGS,
    SUPPORTED_LANGUAGES,
    normalizeSettings,
    startCodeBlockGame,
    submitCodeBlockAnswer,
    handlePlayerDisconnect,
    rejoinCodeBlockPlayer,
    returnCodeBlockToLobby,
    cleanupRoomGame,
};
