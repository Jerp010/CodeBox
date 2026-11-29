const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
    createSession,
    beginSessionCooldown,
    startSessionCooldown,
    startSessionTimer,
    executeBossTurnAttack,
    handleSubmission,
    buildMatchResults,
    markPlayerDisconnected,
    rejoinSessionPlayer,
    findDisconnectedPlayerByName,
    getSession,
    clearSession,
} = require("../server/session");
const { GAME_STATUS, OUTCOME_REASON } = require("../server/outcome");
const { SUBMISSION_VERDICT } = require("../server/input");
const {
    BOSSES,
    BOSS_HEALTH_PER_PLAYER,
    PLAYER_MAX_HEALTH,
    BOSS_BASE_DAMAGE,
    MATCH_COOLDOWN_SECONDS,
    BOSS_ATTACK_INTERVAL_SECONDS,
    SCORE_BY_DIFFICULTY,
    SCORE_INCORRECT_INPUT_PENALTY,
    SCORE_SYNTAX_ERROR_PENALTY,
    SCORE_PER_REMAINING_HP,
    SCORE_VICTORY_BONUS,
} = require("../server/constants");
const { getReducedBossDamage } = require("../server/boss");

test("createSession picks a boss, assigns boss-specialty challenges, and starts in COOLDOWN", () => {
    const session = createSession(
        "TEST01",
        [
            { playerId: "p1", playerName: "Lars", role: "lobby_host", language: "cpp" },
            { playerId: "p2", playerName: "Jeff", role: "player", language: "java" },
        ],
        { bossIndex: 1 }
    );

    assert.equal(session.boss.id, BOSSES[1].id);
    assert.equal(session.boss.maxHealth, BOSS_HEALTH_PER_PLAYER * 2);
    assert.equal(session.boss.phase, 1);
    assert.equal(session.boss.difficulty, "EASY");
    assert.equal(session.phase, "COOLDOWN");
    assert.equal(session.cooldownRemainingSeconds, MATCH_COOLDOWN_SECONDS);
    assert.equal(session.timer.remainingSeconds, BOSS_ATTACK_INTERVAL_SECONDS.EASY);

    const p1 = session.players.get("p1");
    const p2 = session.players.get("p2");
    assert.equal(p1.language, "cpp");
    assert.equal(p1.health, PLAYER_MAX_HEALTH);
    assert.equal(p1.currentChallenge.language, "cpp");
    assert.equal(p1.currentChallenge.bossId, "bug-beast");
    assert.equal(p2.currentChallenge.language, "java");
    assert.equal(p2.currentChallenge.bossId, "bug-beast");

    // Input is locked during cooldown
    const blocked = handleSubmission("TEST01", "p1", p1.currentChallenge.syntax);
    assert.equal(blocked.kind, "ignored");
    assert.equal(blocked.reason, "COOLDOWN_ACTIVE");

    clearSession("TEST01");
    assert.equal(getSession("TEST01"), null);
});

test("startSessionCooldown counts down 3 -> 2 -> 1 -> 0 and transitions to PLAYING", async () => {
    const session = createSession(
        "TEST02",
        [{ playerId: "p1", playerName: "Lars", role: "lobby_host", language: "python" }],
        { bossIndex: 0, cooldownSeconds: 3 }
    );

    const ticks = [];
    const roundInfo = await new Promise((resolve) => {
        startSessionCooldown(
            "TEST02",
            {
                onCooldownTick(remaining) {
                    ticks.push(remaining);
                },
                onRoundStart(info) {
                    resolve(info);
                },
            },
            10
        );
    });

    assert.deepEqual(ticks, [2, 1, 0]);
    assert.equal(session.phase, "PLAYING");
    assert.equal(roundInfo.boss.id, "syntax-slime");
    assert.equal(roundInfo.timerRemainingSeconds, BOSS_ATTACK_INTERVAL_SECONDS.EASY);

    clearSession("TEST02");
});

test("correct submission (including extra spaces) damages boss, escalates phases, and ends in WIN", () => {
    const session = createSession(
        "TEST03",
        [{ playerId: "p1", playerName: "Lars", role: "lobby_host", language: "python" }],
        { bossIndex: 0, cooldownSeconds: 0 }
    );

    const phaseTransitions = [];
    let lastResult = null;

    // 1 player -> 12 HP -> thresholds at 9 (75%, P2), 6 (50%, P3 MEDIUM), 3 (25%, P4 HARD), 0 (WIN)
    for (let i = 0; i < BOSS_HEALTH_PER_PLAYER; i++) {
        const prompt = session.players.get("p1").currentChallenge.syntax;
        const typed = i === 0 ? `  ${prompt}  ` : prompt;
        lastResult = handleSubmission("TEST03", "p1", typed);
        assert.equal(lastResult.kind, "player_attack");
        assert.equal(lastResult.verdict, SUBMISSION_VERDICT.MATCH);
        if (lastResult.phaseChanged) {
            phaseTransitions.push({
                health: lastResult.boss.health,
                phase: lastResult.boss.phase,
                difficulty: lastResult.boss.difficulty,
                damage: lastResult.boss.damage,
                interval: lastResult.boss.attackIntervalSeconds,
            });
        }
    }

    assert.deepEqual(phaseTransitions, [
        { health: 9, phase: 2, difficulty: "EASY",   damage: BOSS_BASE_DAMAGE + 1, interval: 10 },
        { health: 6, phase: 3, difficulty: "MEDIUM", damage: BOSS_BASE_DAMAGE + 2, interval: 15 },
        { health: 3, phase: 4, difficulty: "HARD",   damage: BOSS_BASE_DAMAGE + 3, interval: 20 },
    ]);

    assert.equal(lastResult.gameOver, true);
    assert.equal(lastResult.outcome.status, GAME_STATUS.WIN);
    assert.equal(lastResult.outcome.reason, OUTCOME_REASON.BOSS_DEFEATED);
    assert.equal(session.phase, "FINISHED");

    // Late submission after win is ignored
    const late = handleSubmission("TEST03", "p1", "for i in range(5): print(i)");
    assert.equal(late.kind, "ignored");

    clearSession("TEST03");
});

test("3-tier submission: INCORRECT_INPUT deals reduced damage and SYNTAX_ERROR / MISSING_SEMICOLON deals full damage", () => {
    const session = createSession(
        "TEST04",
        [{ playerId: "p1", playerName: "Lars", role: "lobby_host", language: "java" }],
        { bossIndex: 0, cooldownSeconds: 0 }
    );

    const player = session.players.get("p1");

    // Force a deterministic Java prompt with trailing semicolon to test all 3 wrong cases
    player.currentChallenge = {
        id: "syntax-slime:java:EASY:test",
        language: "java",
        difficulty: "EASY",
        syntax: "for (int i = 0; i < 5; i++) System.out.println(i);",
        bossId: "syntax-slime",
    };

    // 1. INCORRECT_INPUT (valid structure, wrong number literal 9 instead of 5)
    const wrongVal = handleSubmission("TEST04", "p1", "for (int i = 0; i < 9; i++) System.out.println(i);");
    assert.equal(wrongVal.kind, "boss_attack");
    assert.equal(wrongVal.verdict, SUBMISSION_VERDICT.INCORRECT_INPUT);
    assert.equal(wrongVal.attackText, "INCORRECT_INPUT!");
    assert.equal(wrongVal.damage, getReducedBossDamage(BOSS_BASE_DAMAGE));
    assert.equal(wrongVal.health, PLAYER_MAX_HEALTH - getReducedBossDamage(BOSS_BASE_DAMAGE));
    assert.ok(wrongVal.attackId);
    assert.ok(wrongVal.nextChallenge);
    assert.equal(player.score, -SCORE_INCORRECT_INPUT_PENALTY);

    // 2. MISSING_SEMICOLON in Java -> SYNTAX_ERROR with full damage
    player.currentChallenge = {
        id: "syntax-slime:java:EASY:test2",
        language: "java",
        difficulty: "EASY",
        syntax: "for (int i = 0; i < 5; i++) System.out.println(i);",
        bossId: "syntax-slime",
    };
    const hpBeforeSemi = player.health;
    const noSemi = handleSubmission("TEST04", "p1", "for (int i = 0; i < 5; i++) System.out.println(i)");
    assert.equal(noSemi.kind, "boss_attack");
    assert.equal(noSemi.verdict, SUBMISSION_VERDICT.SYNTAX_ERROR);
    assert.equal(noSemi.attackText, "MISSING_SEMICOLON!");
    assert.equal(noSemi.damage, BOSS_BASE_DAMAGE);
    assert.equal(noSemi.health, hpBeforeSemi - BOSS_BASE_DAMAGE);
    assert.notEqual(noSemi.attackId, wrongVal.attackId);
    assert.equal(player.score, -(SCORE_INCORRECT_INPUT_PENALTY + SCORE_SYNTAX_ERROR_PENALTY));

    clearSession("TEST04");
});

test("repeating turn-end boss attack hits active players for reduced damage, idle players for full damage, and resets timer", async () => {
    const session = createSession(
        "TEST05",
        [
            { playerId: "p1", playerName: "ActiveLars", role: "lobby_host", language: "python" },
            { playerId: "p2", playerName: "IdleJeff",   role: "player",     language: "javascript" },
        ],
        { bossIndex: 0, cooldownSeconds: 0, roundDurationSeconds: 1 }
    );

    // p1 submits once this turn; p2 stays idle
    const p1Prompt = session.players.get("p1").currentChallenge.syntax;
    handleSubmission("TEST05", "p1", p1Prompt);

    const turnResult = await new Promise((resolve) => {
        startSessionTimer(
            "TEST05",
            {
                onTurnAttack(result) {
                    clearSession("TEST05");
                    resolve(result);
                },
            },
            10
        );
    });

    assert.equal(turnResult.gameOver, false);
    assert.equal(turnResult.attacks.length, 2);
    assert.equal(turnResult.nextIntervalSeconds, BOSS_ATTACK_INTERVAL_SECONDS.EASY);

    let p1Attack = null;
    let p2Attack = null;
    for (let i = 0; i < turnResult.attacks.length; i++) {
        if (turnResult.attacks[i].playerId === "p1") p1Attack = turnResult.attacks[i];
        if (turnResult.attacks[i].playerId === "p2") p2Attack = turnResult.attacks[i];
    }

    assert.equal(p1Attack.wasActive, true);
    assert.equal(p1Attack.damage, getReducedBossDamage(BOSS_BASE_DAMAGE));
    assert.equal(p2Attack.wasActive, false);
    assert.equal(p2Attack.damage, BOSS_BASE_DAMAGE);
    assert.equal(session.players.get("p1").submittedThisTurn, false);
});

test("disconnected player waits until next turn starts on rejoin and preserves HP/score", () => {
    const session = createSession(
        "TEST06",
        [
            { playerId: "p1", playerName: "Lars", role: "lobby_host", language: "python" },
            { playerId: "p2", playerName: "Jeff", role: "player",     language: "javascript" },
        ],
        { bossIndex: 2, cooldownSeconds: 0 }
    );

    // p2 scores once, then disconnects
    const p2Prompt = session.players.get("p2").currentChallenge.syntax;
    handleSubmission("TEST06", "p2", p2Prompt);
    const savedScore = session.players.get("p2").score;

    const dc = markPlayerDisconnected("TEST06", "p2");
    assert.ok(dc);
    assert.equal(session.players.get("p2").disconnected, true);
    assert.equal(findDisconnectedPlayerByName("TEST06", "  jeff ").id, "p2");

    // Rejoins mid-turn -> cannot play until next turn starts
    const rejoined = rejoinSessionPlayer("TEST06", "p2");
    assert.equal(rejoined.disconnected, undefined);
    assert.equal(rejoined.waitingForNextTurn, true);
    assert.equal(rejoined.challenge, null);
    assert.equal(session.players.get("p2").score, savedScore);

    const blockedSubmit = handleSubmission("TEST06", "p2", "anything");
    assert.equal(blockedSubmit.kind, "ignored");
    assert.equal(blockedSubmit.reason, "WAITING_FOR_NEXT_TURN");

    // Turn ends: boss only hits p1 (skips waiting p2), then activates p2 for the next turn
    const turn = executeBossTurnAttack("TEST06");
    assert.equal(turn.attacks.length, 1);
    assert.equal(turn.attacks[0].playerId, "p1");
    assert.equal(turn.activatedPlayers.length, 1);
    assert.equal(turn.activatedPlayers[0].playerId, "p2");
    assert.ok(turn.activatedPlayers[0].challenge);
    assert.equal(session.players.get("p2").waitingForNextTurn, false);
    assert.equal(session.players.get("p2").health, PLAYER_MAX_HEALTH);

    clearSession("TEST06");
});

test("losing all connected player HP ends the match in LOSS", () => {
    createSession(
        "TEST07",
        [{ playerId: "p1", playerName: "Lars", role: "lobby_host", language: "cpp" }],
        { bossIndex: 0, cooldownSeconds: 0 }
    );

    let result = null;
    for (let i = 0; i < 20; i++) {
        result = handleSubmission("TEST07", "p1", "bad syntax");
        if (result.gameOver) {
            break;
        }
    }

    assert.equal(result.kind, "boss_attack");
    assert.equal(result.defeated, true);
    assert.equal(result.health, 0);
    assert.equal(result.gameOver, true);
    assert.equal(result.outcome.status, GAME_STATUS.LOSS);
    assert.equal(result.outcome.reason, OUTCOME_REASON.ALL_PLAYERS_DEFEATED);

    clearSession("TEST07");
});

test("buildMatchResults calculates accuracy, bonuses, floor at 0, and sorts rankings", () => {
    const session = createSession(
        "TEST08",
        [
            { playerId: "p1", playerName: "Lars", role: "lobby_host", language: "python" },
            { playerId: "p2", playerName: "Jeff", role: "player",     language: "javascript" },
            { playerId: "p3", playerName: "Kai",  role: "player",     language: "java" },
        ],
        { bossIndex: 0, cooldownSeconds: 0 }
    );

    // p1: 2 EASY hits (200), 1 syntax error (-30), 17 HP -> +170 survival + 200 WIN = 540, 67% acc
    const p1 = session.players.get("p1");
    p1.correctCount = 2;
    p1.syntaxErrorCount = 1;
    p1.score = SCORE_BY_DIFFICULTY.EASY * 2 - SCORE_SYNTAX_ERROR_PENALTY;
    p1.health = 17;

    // p2: 3 EASY hits (300), 0 mistakes, 20 HP -> +200 survival + 200 WIN = 700, 100% acc (Rank 1)
    const p2 = session.players.get("p2");
    p2.correctCount = 3;
    p2.score = SCORE_BY_DIFFICULTY.EASY * 3;
    p2.health = 20;

    // p3: 0 hits, 5 syntax errors (-150), 0 HP on LOSS -> floored at 0
    const p3 = session.players.get("p3");
    p3.syntaxErrorCount = 5;
    p3.score = -(SCORE_SYNTAX_ERROR_PENALTY * 5);
    p3.health = 0;
    p3.defeated = true;

    const winResults = buildMatchResults(session, {
        status: GAME_STATUS.WIN,
        reason: OUTCOME_REASON.BOSS_DEFEATED,
        gameOver: true,
    });

    assert.equal(winResults.length, 3);
    assert.equal(winResults[0].rank, 1);
    assert.equal(winResults[0].playerId, "p2");
    assert.equal(winResults[0].score, 300 + 20 * SCORE_PER_REMAINING_HP + SCORE_VICTORY_BONUS);
    assert.equal(winResults[0].accuracy, 100);

    assert.equal(winResults[1].rank, 2);
    assert.equal(winResults[1].playerId, "p1");
    assert.equal(winResults[1].score, 170 + 17 * SCORE_PER_REMAINING_HP + SCORE_VICTORY_BONUS);
    assert.equal(winResults[1].accuracy, 67);

    assert.equal(winResults[2].rank, 3);
    assert.equal(winResults[2].playerId, "p3");
    assert.equal(winResults[2].score, Math.max(0, -150 + SCORE_VICTORY_BONUS));
    assert.equal(winResults[2].accuracy, 0);

    // Check LOSS flooring at 0 (no victory bonus)
    const lossResults = buildMatchResults(session, {
        status: GAME_STATUS.LOSS,
        reason: OUTCOME_REASON.ALL_PLAYERS_DEFEATED,
        gameOver: true,
    });
    assert.equal(lossResults[2].playerId, "p3");
    assert.equal(lossResults[2].score, 0);

    clearSession("TEST08");
});

test("startInIntro locks input in INTRO phase until beginSessionCooldown transitions to COOLDOWN", async () => {
    const session = createSession(
        "TEST09",
        [{ playerId: "p1", playerName: "Lars", role: "lobby_host", language: "python" }],
        { bossIndex: 1, cooldownSeconds: 2, startInIntro: true }
    );

    assert.equal(session.phase, "INTRO");

    const prompt = session.players.get("p1").currentChallenge.syntax;
    const blocked = handleSubmission("TEST09", "p1", prompt);
    assert.equal(blocked.kind, "ignored");
    assert.equal(blocked.reason, "INTRO_ACTIVE");

    assert.equal(beginSessionCooldown("TEST09"), true);
    assert.equal(session.phase, "COOLDOWN");
    assert.equal(beginSessionCooldown("TEST09"), false);

    const ticks = [];
    await new Promise((resolve) => {
        startSessionCooldown(
            "TEST09",
            {
                onCooldownTick(remaining) {
                    ticks.push(remaining);
                },
                onRoundStart() {
                    resolve();
                },
            },
            10
        );
    });

    assert.deepEqual(ticks, [1, 0]);
    assert.equal(session.phase, "PLAYING");

    clearSession("TEST09");
});
