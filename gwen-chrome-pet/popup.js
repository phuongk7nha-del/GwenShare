const T = globalThis.__GWEN_TIMER;

const btnEnabled = document.getElementById("toggleEnabled");
const btnMuted = document.getElementById("toggleMuted");
const btnSpeech = document.getElementById("toggleSpeech");
const btnWave = document.getElementById("btnWave");
const statusDot = document.getElementById("statusDot");
const statusText = document.getElementById("statusText");

const tabCountdown = document.getElementById("tabCountdown");
const tabStopwatch = document.getElementById("tabStopwatch");
const timerDisplay = document.getElementById("timerDisplay");
const countdownConfig = document.getElementById("countdownConfig");
const inputMin = document.getElementById("inputMin");
const inputSec = document.getElementById("inputSec");
const btnTimerMain = document.getElementById("btnTimerMain");
const btnTimerReset = document.getElementById("btnTimerReset");
const presetBtns = Array.from(document.querySelectorAll(".preset-btn"));
const skinBtns = Array.from(document.querySelectorAll(".skin-btn"));

let timerState = T.normalizeTimer(null);
let uiTickId = 0;

function renderSkin(skinId) {
  const active = skinId || "base";
  skinBtns.forEach((b) => {
    const isSel = b.dataset.skin === active;
    b.classList.toggle("active", isSel);
    b.setAttribute("aria-pressed", String(isSel));
  });
}

function renderSettings(enabled, muted, speechEnabled) {
  btnEnabled.setAttribute("aria-checked", String(enabled));
  btnMuted.setAttribute("aria-checked", String(muted));
  if (speechEnabled !== undefined) {
    btnSpeech.setAttribute("aria-checked", String(speechEnabled));
  }
  statusDot.classList.toggle("off", !enabled);
  statusText.textContent = enabled ? "Đang hoạt động (30 FPS)" : "Đã tắt (0 MB VRAM)";
  btnWave.disabled = !enabled;
  btnWave.style.opacity = enabled ? "1" : "0.45";
}

function getInputDurationMs() {
  const m = Math.max(0, Math.min(999, parseInt(inputMin.value, 10) || 0));
  const s = Math.max(0, Math.min(59, parseInt(inputSec.value, 10) || 0));
  return (m * 60 + s) * 1000;
}

function syncInputsFromDuration(ms) {
  const totalSec = Math.round(Math.max(0, ms) / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  inputMin.value = String(m);
  inputSec.value = String(s);
  presetBtns.forEach((b) => {
    const pm = Number(b.dataset.min);
    b.classList.toggle("active", s === 0 && m === pm);
  });
}

function syncUiTick() {
  const active = timerState.status === "running" || timerState.status === "alarm";
  if (active && !uiTickId) {
    uiTickId = setInterval(renderTimerReadout, 250);
  } else if (!active && uiTickId) {
    clearInterval(uiTickId);
    uiTickId = 0;
  }
}

function renderTimerReadout() {
  const isCd = timerState.mode === "countdown";
  const ms = timerState.status === "idle" && isCd
    ? getInputDurationMs()
    : T.getDisplayMs(timerState, Date.now());
  timerDisplay.textContent = T.formatTime(ms, isCd);
  timerDisplay.classList.toggle("alarm", timerState.status === "alarm");
}

function renderTimer() {
  const isCd = timerState.mode === "countdown";
  tabCountdown.classList.toggle("active", isCd);
  tabCountdown.setAttribute("aria-selected", String(isCd));
  tabStopwatch.classList.toggle("active", !isCd);
  tabStopwatch.setAttribute("aria-selected", String(!isCd));

  countdownConfig.classList.toggle("hidden", !isCd);
  const locked = timerState.status !== "idle";
  inputMin.disabled = locked;
  inputSec.disabled = locked;
  presetBtns.forEach((b) => { b.disabled = locked; });

  btnTimerMain.classList.remove("btn-primary", "btn-alarm");
  if (timerState.status === "alarm") {
    btnTimerMain.textContent = "✂️ Dừng báo thức";
    btnTimerMain.classList.add("btn-alarm");
  } else if (timerState.status === "running") {
    btnTimerMain.textContent = "Tạm dừng";
    btnTimerMain.classList.add("btn-primary");
  } else if (timerState.status === "paused") {
    btnTimerMain.textContent = "Tiếp tục";
    btnTimerMain.classList.add("btn-primary");
  } else {
    btnTimerMain.textContent = "Bắt đầu";
    btnTimerMain.classList.add("btn-primary");
  }

  renderTimerReadout();
  syncUiTick();
}

function saveTimer(next) {
  timerState = T.normalizeTimer(next);
  chrome.storage.local.set({ timer: timerState });
  renderTimer();
}

chrome.storage.local.get({ enabled: true, muted: false, speechEnabled: true, skin: "base", timer: T.DEFAULT_TIMER }, (res) => {
  renderSettings(res.enabled, res.muted, res.speechEnabled);
  renderSkin(res.skin);
  timerState = T.normalizeTimer(res.timer);
  if (timerState.mode === "countdown") syncInputsFromDuration(timerState.durationMs);
  renderTimer();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.skin) renderSkin(changes.skin.newValue);
  if (changes.speechEnabled) {
    btnSpeech.setAttribute("aria-checked", String(Boolean(changes.speechEnabled.newValue)));
  }
  if (changes.timer) {
    timerState = T.normalizeTimer(changes.timer.newValue);
    if (timerState.mode === "countdown" && timerState.status === "idle") {
      syncInputsFromDuration(timerState.durationMs);
    }
    renderTimer();
  }
});

skinBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    const next = btn.dataset.skin || "base";
    chrome.storage.local.set({ skin: next });
    renderSkin(next);
  });
});

btnEnabled.addEventListener("click", () => {
  const next = btnEnabled.getAttribute("aria-checked") !== "true";
  const muted = btnMuted.getAttribute("aria-checked") === "true";
  chrome.storage.local.set({ enabled: next });
  renderSettings(next, muted);
});

btnMuted.addEventListener("click", () => {
  const next = btnMuted.getAttribute("aria-checked") !== "true";
  const enabled = btnEnabled.getAttribute("aria-checked") === "true";
  chrome.storage.local.set({ muted: next });
  renderSettings(enabled, next);
});

btnSpeech.addEventListener("click", () => {
  const next = btnSpeech.getAttribute("aria-checked") !== "true";
  chrome.storage.local.set({ speechEnabled: next });
  btnSpeech.setAttribute("aria-checked", String(next));
});

function switchMode(mode) {
  if (timerState.mode === mode) return;
  const durationMs = mode === "countdown" ? Math.max(1000, getInputDurationMs() || 25 * 60 * 1000) : 0;
  saveTimer({ ...T.stopTimer({ mode, durationMs }), mode, durationMs });
}

tabCountdown.addEventListener("click", () => switchMode("countdown"));
tabStopwatch.addEventListener("click", () => switchMode("stopwatch"));

presetBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    if (timerState.status !== "idle") return;
    const ms = Number(btn.dataset.min) * 60 * 1000;
    syncInputsFromDuration(ms);
    saveTimer({ ...timerState, mode: "countdown", durationMs: ms });
  });
});

function onCustomInput() {
  if (timerState.status !== "idle") return;
  const ms = getInputDurationMs();
  presetBtns.forEach((b) => {
    const pm = Number(b.dataset.min);
    b.classList.toggle("active", ms === pm * 60 * 1000);
  });
  renderTimerReadout();
}
inputMin.addEventListener("input", onCustomInput);
inputSec.addEventListener("input", onCustomInput);

btnTimerMain.addEventListener("click", () => {
  const now = Date.now();
  if (timerState.status === "alarm") {
    saveTimer(T.stopTimer(timerState));
  } else if (timerState.status === "running") {
    saveTimer(T.pauseTimer(timerState, now));
  } else if (timerState.status === "paused") {
    saveTimer(T.resumeTimer(timerState, now));
  } else if (timerState.mode === "countdown") {
    const ms = getInputDurationMs();
    if (ms < 1000) {
      inputSec.focus();
      return;
    }
    saveTimer(T.startCountdown(ms, now));
  } else {
    saveTimer(T.startStopwatch(now));
  }
});

btnTimerReset.addEventListener("click", () => {
  saveTimer(T.stopTimer(timerState));
});

btnWave.addEventListener("click", () => {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tabId = tabs[0]?.id;
    if (tabId) {
      chrome.tabs.sendMessage(tabId, { type: "GWEN_COMMAND", action: "wave" }).catch(() => {});
    }
  });
});

window.addEventListener("unload", () => {
  if (uiTickId) clearInterval(uiTickId);
});
