// @ts-check 
const { ROUND_DURATION_SECONDS } = require("./constants");

/**
 * @typedef {Object}   Timer
 * @property {number}  durationSeconds  - starting length of the round in seconds
 * @property {number}  remainingSeconds - seconds left (floors at 0)
 * @property {boolean} running          - true while actively counting down
 * @property {boolean} expired          - true once remainingSeconds reaches 0
 */

/**
 * @typedef {Object}   TickResult
 * @property {boolean} ticked           - false if the timer was stopped or already expired
 * @property {number}  remainingSeconds - seconds left after this tick
 * @property {boolean} expired          - true when the timer has reached 0
 */

/**
 * @typedef {Object} TimerCallbacks
 * @property {(result: TickResult) => void} [onTick]
 * @property {(result: TickResult) => void} [onExpire]
 */

/**
 * Creates a new round timer. Starts paused until startTimer or runTimer is called.
 *
 * @param {number} [durationSeconds] - length of the round in seconds
 * @returns {Timer}
 */
function createTimer(durationSeconds = ROUND_DURATION_SECONDS) {
    if(!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
        throw new Error(`Invalid timer duration: ${durationSeconds}`);
    }

    return {
        durationSeconds,
        remainingSeconds: durationSeconds,
        running: false,
        expired: false,
    };
}

/**
 * Starts the timer so ticks reduce remainingSeconds.
 * Does nothing if the timer has already expired (reset it first).
 *
 * @param {Timer} timer
 * @returns {Timer} same timer object, mutated
 */
function startTimer(timer) {
    if(timer.expired) {
        return timer;
    }
    timer.running = true;
    return timer;
}

/**
 * Pauses/stops the timer without resetting remainingSeconds.
 *
 * @param {Timer} timer
 * @returns {Timer} same timer object, mutated
 */
function stopTimer(timer) {
    timer.running = false;
    return timer;
}

/**
 * Moves the timer forward by the given number of seconds.
 * Does nothing if the timer is not running or already expired.
 *
 * @param {Timer} timer
 * @param {number} [seconds] - how many seconds passed (default 1)
 * @returns {TickResult}
 */
function tickTimer(timer, seconds = 1) { 
    if(!Number.isFinite(seconds) || seconds < 0) {
        throw new Error(`Invalid tick amount: ${seconds}`);
    }

    if(!timer.running || timer.expired) {
        return {
            ticked: false,
            remainingSeconds: timer.remainingSeconds,
            expired: timer.expired,
        };
    }

    timer.remainingSeconds = Math.max(0, timer.remainingSeconds - seconds);

    if(timer.remainingSeconds === 0) {
        timer.expired = true;
        timer.running = false;
    }

    return {
        ticked: true,
        remainingSeconds: timer.remainingSeconds,
        expired: timer.expired,
    };
}

/**
 * Resets a timer back to full time for the next boss round.
 *
 * @param {Timer} timer
 * @param {number} [durationSeconds] - optional new duration
 * @returns {Timer} same timer object, mutated
 */
function resetTimer(timer, durationSeconds = timer.durationSeconds) {
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
        throw new Error(`Invalid timer duration: ${durationSeconds}`);
    }

    timer.durationSeconds  = durationSeconds;
    timer.remainingSeconds = durationSeconds;
    timer.running          = false;
    timer.expired          = false;
    return timer;
}

/**
 * Runs the timer on a real interval, calling onTick each second 
 * and onExpire once when remainingSeconds reaches 0.
 *
 * @param {Timer} timer
 * @param {TimerCallbacks} [callbacks]
 * @param {number} [intervalMs] - milliseconds per tick (default 1000)
 * @returns {{ stop: () => void }} handle to stop and clen up the interval
 */
function runTimer(timer, callbacks = {}, intervalMs = 1000) {
    if(!Number.isFinite(intervalMs) || intervalMs <= 0) {
        throw new Error(`Invalid interval: ${intervalMs}`);
    }

    startTimer(timer);

    // If the timer was already expired, startTimer left running as false.
    // Don't start an interval or fire onExpire a second time.
    if(!timer.running) {
        return { stop() {}, };
    }

    /** @type {ReturnType<typeof setInterval> | null}*/
    let intervalId = null;

    function stop() {
        if(intervalId !== null) {
            clearInterval(intervalId);
            intervalId = null;
        }
        stopTimer(timer);
    } 

    intervalId = setInterval(() => {
        const result = tickTimer(timer, 1);

        // If something called stopTimer(timer) externally, clean up the interval.
        if (!result.ticked) {
            stop();
            return;
        }

        if (typeof callbacks.onTick === "function") {
            callbacks.onTick(result);
        }

        if (result.expired) {
            stop();
            if (typeof callbacks.onExpire === "function") {
                callbacks.onExpire(result);
            }
        }
    }, intervalMs); 
    
    return { stop };
}

module.exports = {
    createTimer,
    startTimer,
    stopTimer,
    tickTimer,
    resetTimer,
    runTimer,
};
