const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
    createTimer,
    startTimer,
    stopTimer,
    tickTimer,
    resetTimer,
    runTimer,
} = require("../server/timer");
const { ROUND_DURATION_SECONDS } = require("../server/constants");

test("createTimer starts paused at ROUND_DURATION_SECONDS", () => {
    const timer = createTimer();
    assert.equal(timer.durationSeconds, ROUND_DURATION_SECONDS);
    assert.equal(timer.remainingSeconds, ROUND_DURATION_SECONDS);
    assert.equal(timer.running, false);
    assert.equal(timer.expired, false);
});

test("createTimer accepts a custom duration and rejects bad values", () => {
    const timer = createTimer(30);
    assert.equal(timer.durationSeconds, 30);
    assert.equal(timer.remainingSeconds, 30);

    assert.throws(() => createTimer(0), /Invalid timer duration/);
    assert.throws(() => createTimer(-5), /Invalid timer duration/);
    assert.throws(() => createTimer(NaN), /Invalid timer duration/);
    assert.throws(() => createTimer(Infinity), /Invalid timer duration/);
});

test("tickTimer does nothing while the timer is not running", () => {
    const timer = createTimer(10);
    const result = tickTimer(timer, 1);

    assert.deepEqual(result, {
        ticked: false,
        remainingSeconds: 10,
        expired: false,
    });
    assert.equal(timer.remainingSeconds, 10);
});

test("startTimer and tickTimer count down remainingSeconds", () => {
    const timer = createTimer(10);
    startTimer(timer);
    const result = tickTimer(timer, 3);

    assert.deepEqual(result, {
        ticked: true,
        remainingSeconds: 7,
        expired: false,
    });
    assert.equal(timer.remainingSeconds, 7);
    assert.equal(timer.running, true);
});

test("tickTimer floors at 0, marks expired, and ignores later ticks", () => {
    const timer = createTimer(5);
    startTimer(timer);

    const expireResult = tickTimer(timer, 10);
    assert.deepEqual(expireResult, {
        ticked: true,
        remainingSeconds: 0,
        expired: true,
    });
    assert.equal(timer.remainingSeconds, 0);
    assert.equal(timer.expired, true);
    assert.equal(timer.running, false);

    const afterResult = tickTimer(timer, 1);
    assert.deepEqual(afterResult, {
        ticked: false,
        remainingSeconds: 0,
        expired: true,
    });
});

test("tickTimer rejects invalid tick amounts", () => {
    const timer = createTimer(10);
    startTimer(timer);

    assert.throws(() => tickTimer(timer, -1), /Invalid tick amount/);
    assert.throws(() => tickTimer(timer, NaN), /Invalid tick amount/);
    assert.equal(timer.remainingSeconds, 10);
});

test("startTimer does not restart an expired timer", () => {
    const timer = createTimer(1);
    startTimer(timer);
    tickTimer(timer, 1);

    startTimer(timer);
    assert.equal(timer.running, false);
    assert.equal(timer.expired, true);
});

test("stopTimer pauses countdown without resetting remainingSeconds", () => {
    const timer = createTimer(10);
    startTimer(timer);
    tickTimer(timer, 4);
    stopTimer(timer);

    const result = tickTimer(timer, 2);
    assert.equal(result.ticked, false);
    assert.equal(timer.remainingSeconds, 6);
    assert.equal(timer.running, false);
    assert.equal(timer.expired, false);
});

test("resetTimer restores duration for the next boss and rejects bad durations", () => {
    const timer = createTimer(10);
    startTimer(timer);
    tickTimer(timer, 10);

    resetTimer(timer);
    assert.equal(timer.durationSeconds, 10);
    assert.equal(timer.remainingSeconds, 10);
    assert.equal(timer.running, false);
    assert.equal(timer.expired, false);

    resetTimer(timer, 45);
    assert.equal(timer.durationSeconds, 45);
    assert.equal(timer.remainingSeconds, 45);

    assert.throws(() => resetTimer(timer, 0), /Invalid timer duration/);
    assert.throws(() => resetTimer(timer, -10), /Invalid timer duration/);
});

test("two timers run independently (room isolation)", () => {
    const roomA = createTimer(20);
    const roomB = createTimer(20);
    startTimer(roomA);
    tickTimer(roomA, 5);

    assert.equal(roomA.remainingSeconds, 15);
    assert.equal(roomB.remainingSeconds, 20);
    assert.equal(roomB.running, false);
});

test("runTimer ticks down and fires onExpire once at 0", async () => {
    const timer = createTimer(3);
    const seenRemaining = [];
    let expireCount = 0;

    await new Promise((resolve) => {
        runTimer(timer, {
            onTick(result) {
                seenRemaining.push(result.remainingSeconds);
            },
            onExpire(result) {
                expireCount++;
                assert.equal(result.remainingSeconds, 0);
                assert.equal(result.expired, true);
                resolve();
            },
        }, 10);
    });

    // wait briefly to verify no extra ticks or expire events fire
    await new Promise((resolve) => setTimeout(resolve, 30));

    assert.deepEqual(seenRemaining, [2, 1, 0]);
    assert.equal(expireCount, 1);
    assert.equal(timer.running, false);
    assert.equal(timer.expired, true);
});

test("runTimer stop cancels early and does not call onExpire", async () => {
    const timer = createTimer(3);
    let expireCount = 0;

    const handle = runTimer(timer, {
        onTick(result) {
            if (result.remainingSeconds === 2) {
                handle.stop();
            }
        },
        onExpire() {
            expireCount++;
        },
    }, 10);

    // wait long enough that the timer would have expired if not stopped
    await new Promise((resolve) => setTimeout(resolve, 60));

    assert.equal(timer.running, false);
    assert.equal(timer.expired, false);
    assert.equal(timer.remainingSeconds, 2);
    assert.equal(expireCount, 0);
});

test("runTimer rejects bad interval and skips an already expired timer", () => {
    const freshTimer = createTimer(5);
    assert.throws(() => runTimer(freshTimer, {}, 0), /Invalid interval/);
    assert.throws(() => runTimer(freshTimer, {}, -100), /Invalid interval/);
    assert.throws(() => runTimer(freshTimer, {}, NaN), /Invalid interval/);

    const expiredTimer = createTimer(1);
    startTimer(expiredTimer);
    tickTimer(expiredTimer, 1);

    let called = false;
    const handle = runTimer(expiredTimer, {
        onTick() { called = true; },
        onExpire() { called = true; },
    }, 10);
    handle.stop();

    assert.equal(expiredTimer.running, false);
    assert.equal(called, false);
});
