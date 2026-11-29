// @ts-check
const { hasNextBoss } = require("./boss");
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
 * Evaluates the current boss, players, and timer to decide
 * whether the round continues, advances to the next boss, or ends.
 * Does not mutate any of the inputs.
 *
 * @param {Boss} boss
 * @param {Player[]} players
 * @param {Timer} timer
 * @returns {Outcome}
 */
function checkGameOutcome(boss, players, timer) {
    if (!boss || typeof boss !== "object") {
        throw new Error("Invalid boss state");
    }
    if (!Array.isArray(players)) {
        throw new Error("Invalid players list");
    }
    if (!timer || typeof timer !== "object") {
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
        if (hasNextBoss(boss.index)) {
            return {
                status:   GAME_STATUS.NEXT_BOSS,
                reason:   OUTCOME_REASON.BOSS_DEFEATED,
                gameOver: false,
            };
        }

        return {
            status:   GAME_STATUS.WIN,
            reason:   OUTCOME_REASON.ALL_BOSSES_DEFEATED,
            gameOver: true,
        };
    }

    if (timer.expired) {
        return {
            status:   GAME_STATUS.LOSS,
            reason:   OUTCOME_REASON.TIMER_EXPIRED,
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
 * True only while the current boss round is still in progress.
 * Use this to block late typing submissions or boss attacks after
 * the boss falls, the timer expires, or all players are defeated.
 *
 * @param {Boss} boss
 * @param {Player[]} players
 * @param {Timer} timer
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
