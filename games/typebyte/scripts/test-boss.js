const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
    createBoss,
    damageBoss,
    hasNextBoss,
    bossAttack,
    getBossPhaseState,
    getReducedBossDamage,
    pickRandomBossIndex,
} = require("../server/boss");
const { createPlayer } = require("../server/languages");
const { damagePlayer } = require("../server/player");
const {
    BOSSES,
    BOSS_HEALTH_PER_PLAYER,
    MIN_PLAYER_COUNT,
    BOSS_BASE_DAMAGE,
    PLAYER_MAX_HEALTH,
} = require("../server/constants");

test("createBoss scales health with player count and starts in Phase 1 EASY", () => {
    const boss = createBoss(0, 4);
    assert.equal(boss.maxHealth, BOSS_HEALTH_PER_PLAYER * 4);
    assert.equal(boss.health, boss.maxHealth);
    assert.equal(boss.phase, 1);
    assert.equal(boss.difficulty, "EASY");
    assert.equal(boss.damage, BOSS_BASE_DAMAGE);
    assert.equal(boss.attackIntervalSeconds, 10);
    assert.equal(boss.specialty, BOSSES[0].specialty);
    assert.equal(boss.defeated, false);
});

test("createBoss rejects bad input", () => {
    assert.throws(() => createBoss(-1, 2), /Invalid boss index/);
    assert.throws(() => createBoss(99, 2), /Invalid boss index/);
    assert.throws(
        () => createBoss(0, 0),
        new RegExp(`at least ${MIN_PLAYER_COUNT} player`)
    );
    assert.throws(() => createBoss(0, 9), /exceeds the maximum allowed/);
});

test("damageBoss escalates phase, difficulty, damage, and timer at 75%, 50%, and 25% HP", () => {
    // 1 player => maxHealth = 12 (exact quarters: 9 = 75%, 6 = 50%, 3 = 25%)
    const boss = createBoss(1, 1);
    assert.equal(boss.phase, 1);
    assert.equal(boss.damage, BOSS_BASE_DAMAGE);
    assert.equal(boss.difficulty, "EASY");
    assert.equal(boss.attackIntervalSeconds, 10);

    // 10/12 (> 75%) -> still Phase 1
    damageBoss(boss, 2);
    assert.equal(boss.phase, 1);
    assert.equal(boss.damage, BOSS_BASE_DAMAGE);

    // 9/12 (75%) -> Phase 2 (+1 damage, EASY, 10s)
    damageBoss(boss, 1);
    assert.equal(boss.phase, 2);
    assert.equal(boss.damage, BOSS_BASE_DAMAGE + 1);
    assert.equal(boss.difficulty, "EASY");
    assert.equal(boss.attackIntervalSeconds, 10);

    // 6/12 (50%) -> Phase 3 (+2 damage, MEDIUM, 15s)
    damageBoss(boss, 3);
    assert.equal(boss.phase, 3);
    assert.equal(boss.damage, BOSS_BASE_DAMAGE + 2);
    assert.equal(boss.difficulty, "MEDIUM");
    assert.equal(boss.attackIntervalSeconds, 15);

    // 3/12 (25%) -> Phase 4 (+3 damage, HARD, 20s)
    damageBoss(boss, 3);
    assert.equal(boss.phase, 4);
    assert.equal(boss.damage, BOSS_BASE_DAMAGE + 3);
    assert.equal(boss.difficulty, "HARD");
    assert.equal(boss.attackIntervalSeconds, 20);
});

test("getReducedBossDamage returns half floored with a minimum of 1", () => {
    assert.equal(getReducedBossDamage(3), 1);
    assert.equal(getReducedBossDamage(4), 2);
    assert.equal(getReducedBossDamage(5), 2);
    assert.equal(getReducedBossDamage(6), 3);
    assert.equal(getReducedBossDamage(1), 1);
});

test("pickRandomBossIndex always returns a valid BOSSES index", () => {
    for (let i = 0; i < 30; i++) {
        const idx = pickRandomBossIndex();
        assert.ok(idx >= 0 && idx < BOSSES.length);
    }
});

test("damageBoss defeats the boss and health never goes below 0", () => {
    const boss = createBoss(2, 8);
    damageBoss(boss, 999);
    assert.equal(boss.health, 0);
    assert.equal(boss.defeated, true);
});

test("damageBoss does nothing to an already defeated boss", () => {
    const boss = createBoss(0, 3);
    damageBoss(boss, 999);
    damageBoss(boss, 5);
    assert.equal(boss.health, 0);
    assert.equal(boss.defeated, true);
});

test("hasNextBoss is false only after the last boss", () => {
    assert.equal(hasNextBoss(0), true);
    assert.equal(hasNextBoss(1), true);
    assert.equal(hasNextBoss(2), false);
});

test("bossAttack hurts the player by boss.damage by default and supports custom damage override", () => {
    const boss = createBoss(0, 2);
    const p1 = createPlayer("p1", "Anson");
    const fullHit = bossAttack(boss, p1);
    assert.deepEqual(fullHit, {
        attacked: true,
        playerId: "p1",
        damage:   BOSS_BASE_DAMAGE,
        health:   PLAYER_MAX_HEALTH - BOSS_BASE_DAMAGE,
        defeated: false,
    });

    const reducedAmount = getReducedBossDamage(boss.damage);
    const reducedHit = bossAttack(boss, p1, reducedAmount);
    assert.equal(reducedHit.damage, reducedAmount);
    assert.equal(p1.health, PLAYER_MAX_HEALTH - BOSS_BASE_DAMAGE - reducedAmount);
});

test("bossAttack defeats a player after enough hits", () => {
    const boss = createBoss(0, 2);
    const player = createPlayer("p1", "Jeff");
    let result;
    for (let i = 0; i < PLAYER_MAX_HEALTH; i++) {
        result = bossAttack(boss, player);
    }
    assert.equal(result.defeated, true);
    assert.equal(player.health, 0);
    assert.equal(player.defeated, true);
});

test("bossAttack only affects the targeted player", () => {
    const boss = createBoss(0, 2);
    const p1 = createPlayer("p1", "Anson");
    const p2 = createPlayer("p2", "Ansel");
    bossAttack(boss, p1);
    assert.equal(p2.health, PLAYER_MAX_HEALTH);
});

test("bossAttack does nothing to an already defeated player", () => {
    const boss = createBoss(0, 2);
    const player = createPlayer("p1", "Anson");
    damagePlayer(player, 999);
    const result = bossAttack(boss, player);
    assert.equal(result.attacked, false);
    assert.equal(result.damage, 0);
    assert.equal(result.health, 0);
});

test("bossAttack does nothing once the boss is defeated", () => {
    const boss = createBoss(1, 3);
    const player = createPlayer("p2", "Marquez");
    damageBoss(boss, 999);
    const result = bossAttack(boss, player);
    assert.equal(result.attacked, false);
    assert.equal(result.damage, 0);
    assert.equal(result.health, PLAYER_MAX_HEALTH);
});

test("getBossPhaseState handles edge ratios cleanly", () => {
    assert.equal(getBossPhaseState({ health: 12, maxHealth: 12 }).phase, 1);
    assert.equal(getBossPhaseState({ health: 9, maxHealth: 12 }).phase, 2);
    assert.equal(getBossPhaseState({ health: 6, maxHealth: 12 }).phase, 3);
    assert.equal(getBossPhaseState({ health: 3, maxHealth: 12 }).phase, 4);
});
