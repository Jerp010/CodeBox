const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createBoss, damageBoss } = require("../server/boss");
const { createPlayer } = require("../server/languages");
const { damagePlayer } = require("../server/player");
const { createTimer, startTimer, tickTimer } = require("../server/timer");
const {
    GAME_STATUS,
    OUTCOME_REASON,
    checkGameOutcome,
    isRoundActive,
} = require("../server/outcome");

test("returns PLAYING while boss and at least one player are alive", () => {
    const boss = createBoss(0, 2);
    const players = [createPlayer("p1", "Anson"), createPlayer("p2", "Jeff")];
    const timer = createTimer(10);
    startTimer(timer);

    assert.deepEqual(checkGameOutcome(boss, players, timer), {
        status:   GAME_STATUS.PLAYING,
        reason:   null,
        gameOver: false,
    });
});

test("stays PLAYING when only some players are defeated", () => {
    const boss = createBoss(0, 2);
    const p1 = createPlayer("p1", "Anson");
    const p2 = createPlayer("p2", "Jeff");
    const timer = createTimer(10);
    startTimer(timer);

    damagePlayer(p1, 999);

    assert.deepEqual(checkGameOutcome(boss, [p1, p2], timer), {
        status:   GAME_STATUS.PLAYING,
        reason:   null,
        gameOver: false,
    });
});

test("stays PLAYING when turn timer expires (timer triggers boss turn attack, not instant loss)", () => {
    const boss = createBoss(0, 2);
    const players = [createPlayer("p1", "Anson"), createPlayer("p2", "Jeff")];
    const timer = createTimer(10);
    startTimer(timer);
    tickTimer(timer, 10);

    assert.deepEqual(checkGameOutcome(boss, players, timer), {
        status:   GAME_STATUS.PLAYING,
        reason:   null,
        gameOver: false,
    });
});

test("returns WIN when the randomized single boss is defeated", () => {
    const boss = createBoss(0, 2);
    const players = [createPlayer("p1", "Anson"), createPlayer("p2", "Jeff")];
    const timer = createTimer(10);
    startTimer(timer);

    damageBoss(boss, 999);

    assert.deepEqual(checkGameOutcome(boss, players, timer), {
        status:   GAME_STATUS.WIN,
        reason:   OUTCOME_REASON.BOSS_DEFEATED,
        gameOver: true,
    });
});

test("returns LOSS with ALL_PLAYERS_DEFEATED when every player is defeated", () => {
    const boss = createBoss(0, 2);
    const p1 = createPlayer("p1", "Anson");
    const p2 = createPlayer("p2", "Jeff");
    const timer = createTimer(10);
    startTimer(timer);

    damagePlayer(p1, 999);
    damagePlayer(p2, 999);

    assert.deepEqual(checkGameOutcome(boss, [p1, p2], timer), {
        status:   GAME_STATUS.LOSS,
        reason:   OUTCOME_REASON.ALL_PLAYERS_DEFEATED,
        gameOver: true,
    });
});

test("ALL_PLAYERS_DEFEATED takes priority over boss.defeated", () => {
    const boss = createBoss(0, 1);
    const p1 = createPlayer("p1", "Anson");

    damagePlayer(p1, 999);
    damageBoss(boss, 999);

    assert.deepEqual(checkGameOutcome(boss, [p1]), {
        status:   GAME_STATUS.LOSS,
        reason:   OUTCOME_REASON.ALL_PLAYERS_DEFEATED,
        gameOver: true,
    });
});

test("isRoundActive is true only while PLAYING", () => {
    const players = [createPlayer("p1", "Anson")];
    const boss = createBoss(0, 1);
    const timer = createTimer(10);
    startTimer(timer);

    assert.equal(isRoundActive(boss, players, timer), true);

    // boss defeated -> round no longer active
    damageBoss(boss, 999);
    assert.equal(isRoundActive(boss, players, timer), false);

    // fresh boss, all players defeated -> round no longer active
    const boss2 = createBoss(0, 1);
    damagePlayer(players[0], 999);
    assert.equal(isRoundActive(boss2, players, timer), false);
});

test("rejects invalid inputs", () => {
    const boss = createBoss(0, 1);
    const players = [createPlayer("p1", "Anson")];
    const timer = createTimer(10);

    assert.throws(() => checkGameOutcome(null, players, timer), /Invalid boss state/);
    assert.throws(() => checkGameOutcome(boss, null, timer), /Invalid players list/);
    assert.throws(() => checkGameOutcome(boss, players, null), /Invalid timer state/);
});
