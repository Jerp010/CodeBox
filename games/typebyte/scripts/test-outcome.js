const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createBoss, damageBoss } = require("../server/boss");
const { createPlayer } = require("../server/languages");
const { damagePlayer } = require("../server/player");
const { createTimer, startTimer, tickTimer } = require("../server/timer");
const { BOSSES } = require("../server/constants");
const {
    GAME_STATUS,
    OUTCOME_REASON,
    checkGameOutcome,
    isRoundActive,
} = require("../server/outcome");

test("returns PLAYING while boss is alive, players are alive, and timer has time", () => {
    const boss = createBoss(0, 2);
    const players = [createPlayer("p1", "Anson"), createPlayer("p2", "Jeff")];
    const timer = createTimer(60);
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
    const timer = createTimer(60);
    startTimer(timer);

    damagePlayer(p1, 999);

    assert.deepEqual(checkGameOutcome(boss, [p1, p2], timer), {
        status:   GAME_STATUS.PLAYING,
        reason:   null,
        gameOver: false,
    });
});

test("returns NEXT_BOSS when an early boss is defeated", () => {
    const boss = createBoss(0, 2);
    const players = [createPlayer("p1", "Anson"), createPlayer("p2", "Jeff")];
    const timer = createTimer(60);
    startTimer(timer);

    damageBoss(boss, 999);

    assert.deepEqual(checkGameOutcome(boss, players, timer), {
        status:   GAME_STATUS.NEXT_BOSS,
        reason:   OUTCOME_REASON.BOSS_DEFEATED,
        gameOver: false,
    });
});

test("returns WIN when the final boss is defeated", () => {
    const lastBossIndex = BOSSES.length - 1;
    const boss = createBoss(lastBossIndex, 2);
    const players = [createPlayer("p1", "Anson"), createPlayer("p2", "Jeff")];
    const timer = createTimer(60);
    startTimer(timer);

    damageBoss(boss, 999);

    assert.deepEqual(checkGameOutcome(boss, players, timer), {
        status:   GAME_STATUS.WIN,
        reason:   OUTCOME_REASON.ALL_BOSSES_DEFEATED,
        gameOver: true,
    });
});

test("returns LOSS with TIMER_EXPIRED when time runs out", () => {
    const boss = createBoss(0, 2);
    const players = [createPlayer("p1", "Anson"), createPlayer("p2", "Jeff")];
    const timer = createTimer(10);
    startTimer(timer);
    tickTimer(timer, 10);

    assert.deepEqual(checkGameOutcome(boss, players, timer), {
        status:   GAME_STATUS.LOSS,
        reason:   OUTCOME_REASON.TIMER_EXPIRED,
        gameOver: true,
    });
});

test("returns LOSS with ALL_PLAYERS_DEFEATED when every player is defeated", () => {
    const boss = createBoss(0, 2);
    const p1 = createPlayer("p1", "Anson");
    const p2 = createPlayer("p2", "Jeff");
    const timer = createTimer(60);
    startTimer(timer);

    damagePlayer(p1, 999);
    damagePlayer(p2, 999);

    assert.deepEqual(checkGameOutcome(boss, [p1, p2], timer), {
        status:   GAME_STATUS.LOSS,
        reason:   OUTCOME_REASON.ALL_PLAYERS_DEFEATED,
        gameOver: true,
    });
});

test("ALL_PLAYERS_DEFEATED takes priority over TIMER_EXPIRED", () => {
    const boss = createBoss(0, 1);
    const p1 = createPlayer("p1", "Anson");
    const timer = createTimer(5);
    startTimer(timer);

    damagePlayer(p1, 999);
    tickTimer(timer, 5);

    assert.deepEqual(checkGameOutcome(boss, [p1], timer), {
        status:   GAME_STATUS.LOSS,
        reason:   OUTCOME_REASON.ALL_PLAYERS_DEFEATED,
        gameOver: true,
    });
});

test("defeating the boss beats TIMER_EXPIRED on the buzzer", () => {
    const firstBoss = createBoss(0, 1);
    const finalBoss = createBoss(BOSSES.length - 1, 1);
    const players = [createPlayer("p1", "Anson")];
    const timer = createTimer(5);
    startTimer(timer);

    damageBoss(firstBoss, 999);
    damageBoss(finalBoss, 999);
    tickTimer(timer, 5);

    assert.equal(checkGameOutcome(firstBoss, players, timer).status, GAME_STATUS.NEXT_BOSS);
    assert.equal(checkGameOutcome(finalBoss, players, timer).status, GAME_STATUS.WIN);
});

test("isRoundActive is true only while PLAYING", () => {
    const players = [createPlayer("p1", "Anson")];
    const boss = createBoss(0, 1);
    const timer = createTimer(10);
    startTimer(timer);

    assert.equal(isRoundActive(boss, players, timer), true);

    // timer expires -> round no longer active
    tickTimer(timer, 10);
    assert.equal(isRoundActive(boss, players, timer), false);

    // fresh timer, boss defeated -> round no longer active
    const timer2 = createTimer(10);
    startTimer(timer2);
    damageBoss(boss, 999);
    assert.equal(isRoundActive(boss, players, timer2), false);

    // fresh boss & timer, all players defeated -> round no longer active
    const boss2 = createBoss(0, 1);
    damagePlayer(players[0], 999);
    assert.equal(isRoundActive(boss2, players, timer2), false);
});

test("rejects invalid inputs", () => {
    const boss = createBoss(0, 1);
    const players = [createPlayer("p1", "Anson")];
    const timer = createTimer(10);

    assert.throws(() => checkGameOutcome(null, players, timer), /Invalid boss state/);
    assert.throws(() => checkGameOutcome(boss, null, timer), /Invalid players list/);
    assert.throws(() => checkGameOutcome(boss, players, null), /Invalid timer state/);
});
