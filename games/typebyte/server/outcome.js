// @ts-check
const { allPlayersDefeated } = require("./player");

/** @typedef {import("./boss").Boss} Boss */
/** @typedef {import("./player").Player} Player */
/** @typedef {import("./timer").Timer} Timer */

const GAME_STATUS = {
    PLAYING:   "PLAYING",
    NEXT_BOSS: "NEXT_BOSS",
    WIN:       "WIN",
    LOSS:      "LOSS",
};

const OUTCOME_REASON = {
    BOSS_DEFEATED:        "BOSS_DEFEATED",
    ALL_BOSSES_DEFEATED:  "ALL_BOSSES_DEFEATED",
    ALL_PLAYERS_DEFEATED: "ALL_PLAYERS_DEFEATED",
    TIMER_EXPIRED:        "TIMER_EXPIRED",
};

/**
 * @typedef {Object} Outcome
 * @property {string} status
 * @property {string | null} reason
 * @property {boolean} gameOver
 */

/**
 * Evaluates the current single-boss match state to decide whether the round
 * continues, the team won, or the team lost.
 *
 * Timer expiry triggers a boss turn attack (handled by session.js) rather than
 * ending the match immediately, so only ALL_PLAYERS_DEFEATED and boss.defeated
 * end the game. Does not mutate any inputs.
 *
 * @param {Boss} boss
 * @param {Player[]} players
 * @param {Timer} [timer]
 * @returns {Outcome}
 */
function checkGameOutcome(boss, players, timer) {
    if (!boss || typeof boss !== "object") {
        throw new Error("Invalid boss state");
    }
    if (!Array.isArray(players)) {
        throw new Error("Invalid players list");
    }
    if (timer !== undefined && (!timer || typeof timer !== "object")) {
        throw new Error("Invalid timer state");
    }

    if (allPlayersDefeated(players)) {
        return {
            status:   GAME_STATUS.LOSS,
            reason:   OUTCOME_REASON.ALL_PLAYERS_DEFEATED,
            gameOver: true,
        };
    }

    if (boss.defeated) {
        return {
            status:   GAME_STATUS.WIN,
            reason:   OUTCOME_REASON.BOSS_DEFEATED,
            gameOver: true,
        };
    }

    return {
        status:   GAME_STATUS.PLAYING,
        reason:   null,
        gameOver: false,
    };
}

/**
 * True only while the current boss fight is still in progress.
 *
 * @param {Boss} boss
 * @param {Player[]} players
 * @param {Timer} [timer]
 * @returns {boolean}
 */
function isRoundActive(boss, players, timer) {
    return checkGameOutcome(boss, players, timer).status === GAME_STATUS.PLAYING;
}

module.exports = {
    GAME_STATUS,
    OUTCOME_REASON,
    checkGameOutcome,
    isRoundActive,
};
