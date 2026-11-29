const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
    createSession,
    startSessionTimer,
    handleSubmission,
    getSession,
    clearSession,
} = require("../server/session");
const { GAME_STATUS, OUTCOME_REASON } = require("../server/outcome");
const { BOSS_HEALTH_PER_PLAYER, PLAYER_MAX_HEALTH } = require("../server/constants");

test("createSession assigns per-language challenges including cpp and initializes boss + HP", () => {
    const session = createSession("TEST01", [
        { playerId: "p1", playerName: "Lars", role: "lobby_host", language: "cpp" },
        { playerId: "p2", playerName: "Jeff", role: "player", language: "java" },
    ]);

    assert.equal(session.boss.id, "syntax-slime");
    assert.equal(session.boss.maxHealth, BOSS_HEALTH_PER_PLAYER * 2);

    const p1 = session.players.get("p1");
    const p2 = session.players.get("p2");
    assert.equal(p1.language, "cpp");
    assert.equal(p1.health, PLAYER_MAX_HEALTH);
    assert.equal(p1.currentChallenge.language, "cpp");
    assert.equal(p1.currentChallenge.difficulty, "EASY");
    assert.equal(p2.currentChallenge.language, "java");

    clearSession("TEST01");
    assert.equal(getSession("TEST01"), null);
});

test("correct submission damages boss and assigns a new challenge", () => {
    const session = createSession("TEST02", [
        { playerId: "p1", playerName: "Lars", role: "lobby_host", language: "python" },
    ]);

    const firstPrompt = session.players.get("p1").currentChallenge;
    const result = handleSubmission("TEST02", "p1", firstPrompt.syntax);

    assert.equal(result.kind, "player_attack");
    assert.equal(result.syntax, firstPrompt.syntax);
    assert.equal(result.boss.health, BOSS_HEALTH_PER_PLAYER - 1);
    assert.equal(result.gameOver, false);
    assert.ok(result.nextChallenge);
    assert.notEqual(result.nextChallenge.id, firstPrompt.id);

    clearSession("TEST02");
});

test("wrong submission triggers boss counterattack, reduces HP, and moves past the missed prompt", () => {
    const session = createSession("TEST03", [
        { playerId: "p1", playerName: "Lars", role: "lobby_host", language: "javascript" },
    ]);

    const firstPrompt = session.players.get("p1").currentChallenge;
    const result = handleSubmission("TEST03", "p1", "totally_wrong()");

    assert.equal(result.kind, "boss_attack");
    assert.equal(result.damage, 1);
    assert.equal(result.health, PLAYER_MAX_HEALTH - 1);
    assert.equal(result.defeated, false);
    assert.ok(result.nextChallenge);
    assert.notEqual(result.nextChallenge.id, firstPrompt.id);
    assert.equal(result.gameOver, false);

    clearSession("TEST03");
});

test("defeating all 3 bosses progresses difficulties and ends in WIN", () => {
    const session = createSession("TEST04", [
        { playerId: "p1", playerName: "Lars", role: "lobby_host", language: "python" },
    ]);

    let lastResult = null;

    // Boss 1 -> Boss 2
    for (let i = 0; i < BOSS_HEALTH_PER_PLAYER; i++) {
        const prompt = session.players.get("p1").currentChallenge.syntax;
        lastResult = handleSubmission("TEST04", "p1", prompt);
    }
    assert.equal(lastResult.outcome.status, GAME_STATUS.NEXT_BOSS);
    assert.equal(lastResult.nextBoss.id, "bug-beast");
    assert.equal(session.players.get("p1").currentChallenge.difficulty, "MEDIUM");

    // Boss 2 -> Boss 3
    for (let i = 0; i < BOSS_HEALTH_PER_PLAYER; i++) {
        const prompt = session.players.get("p1").currentChallenge.syntax;
        lastResult = handleSubmission("TEST04", "p1", prompt);
    }
    assert.equal(lastResult.outcome.status, GAME_STATUS.NEXT_BOSS);
    assert.equal(lastResult.nextBoss.id, "runtime-reaper");
    assert.equal(session.players.get("p1").currentChallenge.difficulty, "HARD");

    // Boss 3 -> WIN
    for (let i = 0; i < BOSS_HEALTH_PER_PLAYER; i++) {
        const prompt = session.players.get("p1").currentChallenge.syntax;
        lastResult = handleSubmission("TEST04", "p1", prompt);
    }
    assert.equal(lastResult.gameOver, true);
    assert.equal(lastResult.outcome.status, GAME_STATUS.WIN);
    assert.equal(lastResult.outcome.reason, OUTCOME_REASON.ALL_BOSSES_DEFEATED);

    // Late submission after win is ignored
    const late = handleSubmission("TEST04", "p1", "x = 10");
    assert.equal(late.kind, "ignored");

    clearSession("TEST04");
});

test("losing all player HP ends the game in LOSS and ignores further input", () => {
    createSession("TEST05", [
        { playerId: "p1", playerName: "Lars", role: "lobby_host", language: "cpp" },
    ]);

    let result = null;
    for (let i = 0; i < PLAYER_MAX_HEALTH; i++) {
        result = handleSubmission("TEST05", "p1", "bad syntax");
    }

    assert.equal(result.kind, "boss_attack");
    assert.equal(result.defeated, true);
    assert.equal(result.health, 0);
    assert.equal(result.nextChallenge, null);
    assert.equal(result.gameOver, true);
    assert.equal(result.outcome.status, GAME_STATUS.LOSS);
    assert.equal(result.outcome.reason, OUTCOME_REASON.ALL_PLAYERS_DEFEATED);

    const afterDefeat = handleSubmission("TEST05", "p1", "anything");
    assert.equal(afterDefeat.kind, "ignored");

    clearSession("TEST05");
});

test("startSessionTimer ticks down and triggers TIMER_EXPIRED loss", async () => {
    createSession(
        "TEST06",
        [{ playerId: "p1", playerName: "Lars", role: "lobby_host", language: "python" }],
        { roundDurationSeconds: 2 }
    );

    const ticks = [];
    const expiredOutcome = await new Promise((resolve) => {
        startSessionTimer(
            "TEST06",
            {
                onTick(remaining) {
                    ticks.push(remaining);
                },
                onExpire(outcome) {
                    resolve(outcome);
                },
            },
            10
        );
    });

    assert.deepEqual(ticks, [1, 0]);
    assert.equal(expiredOutcome.status, GAME_STATUS.LOSS);
    assert.equal(expiredOutcome.reason, OUTCOME_REASON.TIMER_EXPIRED);
    assert.equal(expiredOutcome.gameOver, true);

    clearSession("TEST06");
});
