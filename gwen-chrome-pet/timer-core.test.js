const assert = require("assert");
const T = require("./timer-core.js");

const MIN = 60 * 1000;

// 1. Format MM:SS and HH:MM:SS
assert.strictEqual(T.formatTime(0, true), "00:00");
assert.strictEqual(T.formatTime(500, true), "00:01");
assert.strictEqual(T.formatTime(500, false), "00:00");
assert.strictEqual(T.formatTime(25 * MIN, true), "25:00");
assert.strictEqual(T.formatTime(3661 * 1000, false), "01:01:01");

// 2. Countdown >= 5 min: 50% milestone, 1-min soon milestone, 00:00 alarm, 10s auto-stop
let t = T.startCountdown(10 * MIN, 1000);
assert.strictEqual(T.evaluateTimerTick(t, 1000 + 4 * MIN).event, null);

let r = T.evaluateTimerTick(t, 1000 + 5 * MIN);
assert.strictEqual(r.event, "half");
t = r.nextTimer;
// Non-repeating milestone
assert.strictEqual(T.evaluateTimerTick(t, 1000 + 5 * MIN + 500).event, null);

// Soon at 1 min left (since duration >= 5 min)
r = T.evaluateTimerTick(t, 1000 + 9 * MIN);
assert.strictEqual(r.event, "soon");
t = r.nextTimer;
assert.strictEqual(T.evaluateTimerTick(t, 1000 + 9 * MIN + 1000).event, null);

// Alarm at 00:00
r = T.evaluateTimerTick(t, 1000 + 10 * MIN);
assert.strictEqual(r.event, "done");
assert.strictEqual(r.nextTimer.status, "alarm");
t = r.nextTimer;

// Alarm auto-stops after 10s
assert.strictEqual(T.evaluateTimerTick(t, t.alarmStartedAt + 9999).event, null);
r = T.evaluateTimerTick(t, t.alarmStartedAt + 10000);
assert.strictEqual(r.event, "alarm_timeout");
assert.strictEqual(r.nextTimer.status, "idle");

// 3. Countdown < 2 min: NO 50% milestone, soon at 10% (6s for 1 min)
t = T.startCountdown(1 * MIN, 0);
assert.strictEqual(T.evaluateTimerTick(t, 30_000).event, null);
assert.strictEqual(T.evaluateTimerTick(t, 53_000).event, null);
r = T.evaluateTimerTick(t, 54_000);
assert.strictEqual(r.event, "soon");

// 4. Late tab return: jumping straight past end only triggers "done" and marks all milestones
t = T.startCountdown(5 * MIN, 0);
r = T.evaluateTimerTick(t, 6 * MIN);
assert.strictEqual(r.event, "done");
assert.deepStrictEqual(r.nextTimer.triggeredMilestones.sort(), ["done", "half", "soon"]);

// 5. Pause & resume preserves remaining time
t = T.startCountdown(5 * MIN, 0);
t = T.pauseTimer(t, 2 * MIN);
assert.strictEqual(t.status, "paused");
assert.strictEqual(T.getDisplayMs(t, 99 * MIN), 3 * MIN);
t = T.resumeTimer(t, 10 * MIN);
assert.strictEqual(t.status, "running");
assert.strictEqual(T.getDisplayMs(t, 11 * MIN), 2 * MIN);

// 6. Stopwatch: counts up, pauses/resumes, cheers every 30 min without interrupting
let sw = T.startStopwatch(1000);
assert.strictEqual(T.evaluateTimerTick(sw, 1000 + 29 * MIN).event, null);
r = T.evaluateTimerTick(sw, 1000 + 30 * MIN);
assert.strictEqual(r.event, "stopwatch_30m");
assert.strictEqual(r.minutes, 30);
assert.strictEqual(r.nextTimer.status, "running");
sw = r.nextTimer;
assert.strictEqual(T.evaluateTimerTick(sw, 1000 + 31 * MIN).event, null);
r = T.evaluateTimerTick(sw, 1000 + 60 * MIN);
assert.strictEqual(r.event, "stopwatch_30m");
assert.strictEqual(r.minutes, 60);

sw = T.pauseTimer(sw, 1000 + 61 * MIN);
assert.strictEqual(T.getDisplayMs(sw, 1000 + 99 * MIN), 61 * MIN);
sw = T.resumeTimer(sw, 1000 + 100 * MIN);
assert.strictEqual(T.getDisplayMs(sw, 1000 + 101 * MIN), 62 * MIN);

console.log("timer-core.test.js: all assertions passed");
