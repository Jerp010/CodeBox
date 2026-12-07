// @ts-check
const {
    BOSSES,
    BOSS_HEALTH_PER_PLAYER,
    MIN_PLAYER_COUNT,
    MAX_PLAYER_COUNT,
    BOSS_BASE_DAMAGE,
    BOSS_ATTACK_INTERVAL_SECONDS,
} = require("./constants");
const { damagePlayer } = require("./player");

/** @typedef {import('./player').Player} Player */

/**
 * @typedef {Object}   BossPhaseState
 * @property {number}  phase
 * @property {string}  difficulty
 * @property {number}  damage
 * @property {number}  attackIntervalSeconds
 */

/**
 * @typedef {Object}   Boss
 * @property {number}  index
 * @property {string}  id
 * @property {string}  name
 * @property {string}  specialty
 * @property {number}  phase
 * @property {string}  difficulty
 * @property {number}  damage
 * @property {number}  attackIntervalSeconds
 * @property {number}  maxHealth
 * @property {number}  health
 * @property {boolean} defeated
 */

/**
 * Computes the boss's current phase, difficulty, damage, and turn timer
 * from its remaining HP percentage:
 * - > 75% HP: Phase 1 (EASY,   10s, base damage)
 * - <= 75% HP: Phase 2 (EASY,   10s, base + 1)
 * - <= 50% HP: Phase 3 (MEDIUM, 15s, base + 2)
 * - <= 25% HP: Phase 4 (HARD,   20s, base + 3)
 *
 * @param {{ health: number, maxHealth: number }} boss
 * @returns {BossPhaseState}
 */
function getBossPhaseState(boss) {
    const ratio = boss.maxHealth > 0 ? boss.health / boss.maxHealth : 0;

    if (ratio <= 0.25) {
        return {
            phase: 4,
            difficulty: "HARD",
            damage: BOSS_BASE_DAMAGE + 3,
            attackIntervalSeconds: BOSS_ATTACK_INTERVAL_SECONDS.HARD,
        };
    }

    if (ratio <= 0.50) {
        return {
            phase: 3,
            difficulty: "MEDIUM",
            damage: BOSS_BASE_DAMAGE + 2,
            attackIntervalSeconds: BOSS_ATTACK_INTERVAL_SECONDS.MEDIUM,
        };
    }

    if (ratio <= 0.75) {
        return {
            phase: 2,
            difficulty: "EASY",
            damage: BOSS_BASE_DAMAGE + 1,
            attackIntervalSeconds: BOSS_ATTACK_INTERVAL_SECONDS.EASY,
        };
    }

    return {
        phase: 1,
        difficulty: "EASY",
        damage: BOSS_BASE_DAMAGE,
        attackIntervalSeconds: BOSS_ATTACK_INTERVAL_SECONDS.EASY,
    };
}

/**
 * Computes the reduced boss damage used for INCORRECT_INPUT counterattacks
 * and turn-end attacks against players who submitted during the turn.
 *
 * @param {number} fullDamage
 * @returns {number}
 */
function getReducedBossDamage(fullDamage) {
    if (!Number.isFinite(fullDamage) || fullDamage <= 0) {
        return 1;
    }
    return Math.max(1, Math.floor(fullDamage / 2));
}

/**
 * Returns a random valid index into BOSSES.
 *
 * @returns {number}
 */
function pickRandomBossIndex() {
    return Math.floor(Math.random() * BOSSES.length);
}

/**
 * Creates the state for one boss.
 * Every boss starts in Phase 1 (EASY, 10s timer, base damage) and escalates
 * as its HP drops through 75%, 50% (MEDIUM), and 25% (HARD).
 *
 * @param {number} bossIndex - zero-based position of boss in BOSSES
 * @param {number} playerCount - players in the room
 * @returns {Boss} initialized boss object
 */
function createBoss(bossIndex, playerCount) {
    if (bossIndex < 0 || bossIndex >= BOSSES.length) {
        throw new Error(`Invalid boss index: ${bossIndex}`);
    }
    if (playerCount < MIN_PLAYER_COUNT) {
        throw new Error(`Need at least ${MIN_PLAYER_COUNT} players, got: ${playerCount}`);
    }
    if (playerCount > MAX_PLAYER_COUNT) {
        throw new Error(`Player count (${playerCount}) exceeds the maximum allowed.`);
    }

    const maxHealth = BOSS_HEALTH_PER_PLAYER * playerCount;
    const phaseState = getBossPhaseState({ health: maxHealth, maxHealth });

    return {
        index: bossIndex,
        id: BOSSES[bossIndex].id,
        name: BOSSES[bossIndex].name,
        specialty: BOSSES[bossIndex].specialty,
        phase: phaseState.phase,
        difficulty: phaseState.difficulty,
        damage: phaseState.damage,
        attackIntervalSeconds: phaseState.attackIntervalSeconds,
        maxHealth,
        health: maxHealth,
        defeated: false,
    };
}

/**
 * Removes health from the boss, updates phase/difficulty/damage escalation,
 * and marks defeated at 0.
 *
 * @param {Boss} boss
 * @param {number} amount - damage dealt
 * @returns {Boss} same boss object, mutated
 */
function damageBoss(boss, amount) {
    if (boss.health <= 0) {
        return boss;
    }

    boss.health = Math.max(0, boss.health - amount);

    if (boss.health === 0) {
        boss.defeated = true;
    } else {
        const nextPhase = getBossPhaseState(boss);
        boss.phase = nextPhase.phase;
        boss.difficulty = nextPhase.difficulty;
        boss.damage = nextPhase.damage;
        boss.attackIntervalSeconds = nextPhase.attackIntervalSeconds;
    }

    return boss;
}

/**
 * True when there is another boss after the current boss index.
 *
 * @param {number} bossIndex - index of current boss
 * @returns {boolean}
 */
function hasNextBoss(bossIndex) {
    return bossIndex + 1 < BOSSES.length;
}

/**
 * @typedef {Object}   AttackResult
 * @property {boolean} attacked - false if the attack was skipped
 * @property {string}  playerId - the player the attack was aimed at
 * @property {number}  damage   - health the player actually lost (0 if skipped)
 * @property {number}  health   - player's health after attack
 * @property {boolean} defeated - true if player is defeated after attack
 */

/**
 * The boss attacks a player (either on wrong submission or turn timer = 0).
 * Accepts an optional damageAmount override (defaults to boss.damage).
 *
 * @param {Boss} boss
 * @param {Player} player - player being targeted
 * @param {number} [damageAmount] - optional override (e.g. reduced damage)
 * @returns {AttackResult}
 */
function bossAttack(boss, player, damageAmount) {
    if (boss.defeated || player.defeated) {
        return {
            attacked: false,
            playerId: player.id,
            damage: 0,
            health: player.health,
            defeated: player.defeated,
        };
    }

    const amount = typeof damageAmount === "number"
        ? damageAmount
        : (typeof boss.damage === "number" ? boss.damage : BOSS_BASE_DAMAGE);

    const healthBefore = player.health;
    damagePlayer(player, amount);

    return {
        attacked: true,
        playerId: player.id,
        damage: healthBefore - player.health,
        health: player.health,
        defeated: player.defeated,
    };
}

module.exports = {
    createBoss,
    damageBoss,
    hasNextBoss,
    bossAttack,
    getBossPhaseState,
    getReducedBossDamage,
    pickRandomBossIndex,
    MIN_PLAYER_COUNT,
};
