(() => {
  const ALARM_MAX_MS = 10_000;
  const HALF_MIN_DURATION_MS = 2 * 60 * 1000;
  const SOON_FIVE_MIN_MS = 5 * 60 * 1000;
  const SOON_ONE_MIN_MS = 60 * 1000;
  const STOPWATCH_CHEER_MS = 30 * 60 * 1000;
  const DEFAULT_DURATION_MS = 25 * 60 * 1000;

  const DEFAULT_TIMER = Object.freeze({
    mode: "countdown", // "countdown" | "stopwatch"
    status: "idle",    // "idle" | "running" | "paused" | "alarm"
    startTime: null,
    endTime: null,
    durationMs: DEFAULT_DURATION_MS,
    pausedMs: 0,
    alarmStartedAt: null,
    triggeredMilestones: [],
  });

  function normalizeTimer(raw) {
    if (!raw || typeof raw !== "object") {
      return { ...DEFAULT_TIMER, triggeredMilestones: [] };
    }
    const mode = raw.mode === "stopwatch" ? "stopwatch" : "countdown";
    const status = ["idle", "running", "paused", "alarm"].includes(raw.status) ? raw.status : "idle";
    const durationMs = Number.isFinite(raw.durationMs) && raw.durationMs >= 0 ? raw.durationMs : DEFAULT_DURATION_MS;
    const pausedMs = Number.isFinite(raw.pausedMs) && raw.pausedMs >= 0 ? raw.pausedMs : 0;
    const startTime = Number.isFinite(raw.startTime) ? raw.startTime : null;
    const endTime = Number.isFinite(raw.endTime) ? raw.endTime : null;
    const alarmStartedAt = Number.isFinite(raw.alarmStartedAt) ? raw.alarmStartedAt : null;
    const triggeredMilestones = Array.isArray(raw.triggeredMilestones)
      ? raw.triggeredMilestones.filter((m) => typeof m === "string")
      : [];
    return { mode, status, startTime, endTime, durationMs, pausedMs, alarmStartedAt, triggeredMilestones };
  }

  function startCountdown(durationMs, now = Date.now()) {
    const safeMs = Math.max(1000, Math.min(24 * 60 * 60 * 1000, Math.round(durationMs)));
    return {
      mode: "countdown",
      status: "running",
      startTime: now,
      endTime: now + safeMs,
      durationMs: safeMs,
      pausedMs: 0,
      alarmStartedAt: null,
      triggeredMilestones: [],
    };
  }

  function startStopwatch(now = Date.now()) {
    return {
      mode: "stopwatch",
      status: "running",
      startTime: now,
      endTime: null,
      durationMs: 0,
      pausedMs: 0,
      alarmStartedAt: null,
      triggeredMilestones: [],
    };
  }

  function pauseTimer(timer, now = Date.now()) {
    const t = normalizeTimer(timer);
    if (t.status !== "running") return t;
    if (t.mode === "countdown") {
      const rem = t.endTime != null ? Math.max(0, t.endTime - now) : t.pausedMs;
      return { ...t, status: "paused", endTime: null, pausedMs: rem };
    }
    const elapsed = t.startTime != null ? Math.max(0, now - t.startTime) : t.pausedMs;
    return { ...t, status: "paused", startTime: null, pausedMs: elapsed, durationMs: elapsed };
  }

  function resumeTimer(timer, now = Date.now()) {
    const t = normalizeTimer(timer);
    if (t.status !== "paused") return t;
    if (t.mode === "countdown") {
      const rem = Math.max(0, t.pausedMs);
      if (rem <= 0) {
        return {
          ...t,
          status: "alarm",
          endTime: now,
          pausedMs: 0,
          alarmStartedAt: now,
          triggeredMilestones: [...new Set([...t.triggeredMilestones, "half", "soon", "done"])],
        };
      }
      return {
        ...t,
        status: "running",
        startTime: now - Math.max(0, t.durationMs - rem),
        endTime: now + rem,
        pausedMs: 0,
      };
    }
    return {
      ...t,
      status: "running",
      startTime: now - t.pausedMs,
      endTime: null,
      pausedMs: 0,
    };
  }

  function stopTimer(timer) {
    const t = normalizeTimer(timer);
    return {
      mode: t.mode,
      status: "idle",
      startTime: null,
      endTime: null,
      durationMs: t.mode === "countdown" ? (t.durationMs > 0 ? t.durationMs : DEFAULT_DURATION_MS) : 0,
      pausedMs: 0,
      alarmStartedAt: null,
      triggeredMilestones: [],
    };
  }

  function getDisplayMs(timer, now = Date.now()) {
    const t = normalizeTimer(timer);
    if (t.mode === "countdown") {
      if (t.status === "running" && t.endTime != null) return Math.max(0, t.endTime - now);
      if (t.status === "paused") return Math.max(0, t.pausedMs);
      if (t.status === "alarm") return 0;
      return Math.max(0, t.durationMs);
    }
    if (t.status === "running" && t.startTime != null) return Math.max(0, now - t.startTime);
    if (t.status === "paused") return Math.max(0, t.pausedMs);
    return 0;
  }

  function formatTime(ms, isCountdown = false) {
    const safe = Math.max(0, ms);
    const totalSec = isCountdown ? Math.ceil(safe / 1000) : Math.floor(safe / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  function getSoonThresholdMs(durationMs) {
    if (durationMs >= SOON_FIVE_MIN_MS) return SOON_ONE_MIN_MS;
    return Math.round(durationMs * 0.1);
  }

  // Pure evaluation called on active/visible tab tick; returns { nextTimer, event, minutes }
  function evaluateTimerTick(timer, now = Date.now()) {
    const t = normalizeTimer(timer);
    if (t.status === "alarm") {
      const started = t.alarmStartedAt ?? now;
      if (now - started >= ALARM_MAX_MS) {
        return { nextTimer: stopTimer(t), event: "alarm_timeout", minutes: 0 };
      }
      return { nextTimer: null, event: null, minutes: 0 };
    }

    if (t.status !== "running") return { nextTimer: null, event: null, minutes: 0 };

    const seen = new Set(t.triggeredMilestones);

    if (t.mode === "countdown") {
      const rem = t.endTime != null ? Math.max(0, t.endTime - now) : 0;

      if (rem <= 0) {
        if (seen.has("done")) return { nextTimer: null, event: null, minutes: 0 };
        seen.add("half");
        seen.add("soon");
        seen.add("done");
        return {
          nextTimer: {
            ...t,
            status: "alarm",
            alarmStartedAt: now,
            triggeredMilestones: [...seen],
          },
          event: "done",
          minutes: 0,
        };
      }

      const soonThreshold = getSoonThresholdMs(t.durationMs);
      if (soonThreshold > 0 && rem <= soonThreshold && !seen.has("soon")) {
        // Also mark 'half' so returning late from a hidden tab does not double-fire
        if (t.durationMs >= HALF_MIN_DURATION_MS && rem <= t.durationMs / 2) seen.add("half");
        seen.add("soon");
        return {
          nextTimer: { ...t, triggeredMilestones: [...seen] },
          event: "soon",
          minutes: 0,
        };
      }

      if (t.durationMs >= HALF_MIN_DURATION_MS && rem <= t.durationMs / 2 && !seen.has("half")) {
        seen.add("half");
        return {
          nextTimer: { ...t, triggeredMilestones: [...seen] },
          event: "half",
          minutes: 0,
        };
      }

      return { nextTimer: null, event: null, minutes: 0 };
    }

    // Stopwatch: cheer every 30 minutes without interrupting timer
    const elapsed = t.startTime != null ? Math.max(0, now - t.startTime) : 0;
    const block = Math.floor(elapsed / STOPWATCH_CHEER_MS);
    if (block >= 1) {
      const key = `sw_${block * 30}`;
      if (!seen.has(key)) {
        // Mark all missed 30m blocks so returning after 90m only cheers once
        for (let i = 1; i <= block; i++) seen.add(`sw_${i * 30}`);
        return {
          nextTimer: { ...t, triggeredMilestones: [...seen] },
          event: "stopwatch_30m",
          minutes: block * 30,
        };
      }
    }

    return { nextTimer: null, event: null, minutes: 0 };
  }

  const api = {
    ALARM_MAX_MS,
    DEFAULT_TIMER,
    normalizeTimer,
    startCountdown,
    startStopwatch,
    pauseTimer,
    resumeTimer,
    stopTimer,
    getDisplayMs,
    formatTime,
    evaluateTimerTick,
  };

  globalThis.__GWEN_TIMER = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
