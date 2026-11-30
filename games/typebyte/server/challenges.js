// @ts-check
const { BOSS_CHALLENGES, CHALLENGES, LANGUAGES, DIFFICULTY } = require('../data/challenges');

/**
 * @typedef {Object}   Challenge
 * @property {string}  id
 * @property {string}  language
 * @property {string}  difficulty
 * @property {string}  syntax
 * @property {string | null} [bossId]
 */

/** @param {string} language */
function isSupportedLanguage(language) {
    return LANGUAGES.includes(language);
}

/** @param {string} difficulty */
function isSupportedDifficulty(difficulty) {
    return DIFFICULTY.includes(difficulty);
}

/** @param {string} bossId */
function isSupportedBoss(bossId) {
    return Object.prototype.hasOwnProperty.call(BOSS_CHALLENGES, bossId);
}

/** @param {Challenge[]} list */
function pickRandom(list) {
    return list[Math.floor(Math.random() * list.length)];
}

/**
 * Maps a boss's position in the run to a challenge difficulty. Values outside
 * the range are clamped.
 *
 * @param {number} bossIndex - Zero-based index of the boss (0 = first boss)
 * @returns {string} One of the values in DIFFICULTY
 */
function difficultyForBoss(bossIndex) {
    const i = Math.min(Math.max(bossIndex, 0), DIFFICULTY.length - 1);
    return DIFFICULTY[i];
}

/**
 * Picks a random challenge, avoiding ones already used. If every challenge
 * has been used, resets the pool and challenges can be picked again.
 * When `bossId` is provided, draws from that boss's specialty challenge pool.
 *
 * @param {string} language
 * @param {string} difficulty
 * @param {string[]} [usedIds] - challenge ids already given
 * @param {string | null} [bossId] - optional boss id for specialty prompts
 * @returns {Challenge}
 */
function getChallenge(language, difficulty, usedIds = [], bossId = null) {
    const lang = String(language).toLowerCase();
    const diff = String(difficulty).toUpperCase();

    if (!isSupportedLanguage(lang)) {
        throw new Error(`Unsupported language: "${language}"`);
    }
    if (!isSupportedDifficulty(diff)) {
        throw new Error(`Unsupported difficulty: "${difficulty}"`);
    }

    /** @type {string[]} */
    let rawList;
    /** @type {string | null} */
    let resolvedBossId = null;

    if (bossId !== null && bossId !== undefined && String(bossId).trim() !== "") {
        const normalizedBoss = String(bossId).trim().toLowerCase();
        if (!isSupportedBoss(normalizedBoss)) {
            throw new Error(`Unsupported boss: "${bossId}"`);
        }
        resolvedBossId = normalizedBoss;
        rawList = BOSS_CHALLENGES[normalizedBoss][lang][diff];
    } else {
        rawList = CHALLENGES[lang][diff];
    }

    /** @type {Challenge[]} */
    const challenges = [];
    for (let index = 0; index < rawList.length; index++) {
        const idPrefix = resolvedBossId ? `${resolvedBossId}:${lang}:${diff}` : `${lang}:${diff}`;
        challenges.push({
            id: `${idPrefix}:${index}`,
            language: lang,
            difficulty: diff,
            syntax: rawList[index],
            bossId: resolvedBossId,
        });
    }

    /** @type {Challenge[]} */
    const available = [];
    for (let i = 0; i < challenges.length; i++) {
        if (!usedIds.includes(challenges[i].id)) {
            available.push(challenges[i]);
        }
    }

    const pool = available.length > 0 ? available : challenges;
    return pickRandom(pool);
}

module.exports = {
    difficultyForBoss,
    getChallenge,
    isSupportedLanguage,
    isSupportedBoss,
    LANGUAGES,
    DIFFICULTY,
};
