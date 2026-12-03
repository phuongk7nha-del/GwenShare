(() => {
  if (globalThis.__GWEN_CHROME_PET_LOADED) return;
  if (document.contentType && !document.contentType.includes("html")) return;
  globalThis.__GWEN_CHROME_PET_LOADED = true;

  const THREE = globalThis.__GWEN_THREE;
  const GLTFLoader = globalThis.__GWEN_GLTF?.GLTFLoader;
  const T = globalThis.__GWEN_TIMER;
  if (!THREE || !GLTFLoader || !T) return;

  const PET_SIZE = 220;
  const FPS_INTERVAL = 1000 / 30;
  const MAX_TILT_RAD = (25 * Math.PI) / 180;

  // 6 facial expressions sliced from assets/reference/gwen_expressions.jpg
  // shortcut: chibi_gwen.glb has 0 morph targets and non-grid eye/mouth UVs, upgrade to 3D UV offset if re-exported with uniform atlas
  const EXPR_INDEX = {
    normal: 0,
    happy_closed: 1,
    surprised: 2,
    derp: 3,
    wink_tongue: 4,
    excited: 5,
  };

  const CLIP_EXPR = {
    Idle_Base: "normal",
    Celebrate: "happy_closed",
    "PetChibiGwen_Base_tuant.anm": "wink_tongue",
    "PetChibiGwen_Base_joke.anm": "wink_tongue",
    Interact: "wink_tongue",
    Cast_Animation: "wink_tongue",
    Dance_Loop: "excited",
    Laugh01: "excited",
    Laugh02: "excited",
    Greeting: "excited",
  };

  // 10 TFT-style actions mapped directly to chibi_gwen.glb clips
  const TFT_ACTIONS = [
    { id: "idle", label: "Đứng nghỉ", icon: "🌙", clips: ["Idle_Base"], mode: "idle" },
    { id: "run", label: "Chạy tung tăng", icon: "💨", clips: ["Run_Haste", "Run", "Run01"], mode: "trot" },
    { id: "dance", label: "Nhảy múa", icon: "🎵", clips: ["Dance_Loop"], mode: "loop", duration: 5200 },
    { id: "laugh", label: "Cười khúc khích", icon: "🤭", clips: ["Laugh01", "Laugh02"], mode: "once" },
    { id: "celebrate", label: "Ăn mừng", icon: "✨", clips: ["Celebrate"], mode: "once" },
    { id: "greet", label: "Chào hỏi", icon: "👋", clips: ["Greeting"], mode: "once" },
    { id: "snip", label: "Xoẹt kéo", icon: "✂️", clips: ["Interact", "Cast_Animation"], mode: "once", snip: true },
    { id: "taunt", label: "Trêu chọc", icon: "😼", clips: ["PetChibiGwen_Base_tuant.anm"], mode: "once" },
    { id: "joke", label: "Đùa giỡn", icon: "🎭", clips: ["PetChibiGwen_Base_joke.anm"], mode: "once" },
    { id: "doll", label: "Hóa Búp Bê", icon: "🧵", clips: ["PetChibiGwen_Base_Doll_IdleIn.anm"], mode: "hold", duration: 5000 },
  ];

  const QUICK_LEFT_CLIPS = [
    "Interact", "Greeting", "Laugh01", "Laugh02",
    "Celebrate", "Dance_Loop", "PetChibiGwen_Base_joke.anm", "PetChibiGwen_Base_tuant.anm",
  ];

  let settings = { enabled: true, muted: false };
  let timerState = T.normalizeTimer(null);
  let hostEl = null;
  let shadow = null;
  let menuEl = null;
  let timerBarEl = null;
  let timerPillEl = null;
  let timerPillIconEl = null;
  let timerPillTextEl = null;
  let timerPillPauseBtn = null;
  let timerPillStopBtn = null;
  let timerPillExpanded = false;
  let lastPillText = "";
  let lastBarStatus = "";
  const TAB_ID = Math.random().toString(36).slice(2, 10);
  let alarmOwner = null;
  let exprEl = null;
  let speechEl = null;
  let mountAbort = null;
  let cancelDragFn = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let mixer = null;
  let modelRoot = null;
  let actions = {};
  let currentAction = null;
  let rafId = 0;
  let mounting = false;

  let posX = Math.max(16, window.innerWidth - PET_SIZE - 28);
  let posY = Math.max(16, window.innerHeight - PET_SIZE + 6);
  let state = "idle"; // idle | walk | emote | drag | alarm
  let walkTargetX = null;
  let walkSpeed = 95;
  let targetYaw = 0;
  let dragTiltTarget = 0;
  let lastMoveAt = 0;
  let currentExpr = "normal";
  let exprHideAt = Infinity;
  let speechHideAt = Infinity;
  let lastScrollY = window.scrollY || 0;
  let lastScrollAt = 0;
  let lastScrollReactAt = 0;
  let stateEndAt = 0;
  let nextAutoAt = performance.now() + 9000;
  let lastTabReactAt = 0;
  let cycleCounter = 0;
  let audioCtx = null;
  let snipBuffer = null;
  let snipLoading = false;
  let lastTimerCheckAt = 0;
  let nextAlarmSnipAt = 0;
  let soonSecondSnipAt = 0;

  function ensureAudioCtx() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function loadSnipWav() {
    if (snipBuffer || snipLoading) return;
    const ctx = ensureAudioCtx();
    if (!ctx) return;
    snipLoading = true;
    fetch(chrome.runtime.getURL("assets/snip.wav"))
      .then((r) => r.arrayBuffer())
      .then((buf) => ctx.decodeAudioData(buf))
      .then((decoded) => { snipBuffer = decoded; })
      .catch(() => {})
      .finally(() => { snipLoading = false; });
  }

  // Play assets/snip.wav via Web Audio API (falls back to synthesized snip while decoding)
  function playSnip() {
    if (settings.muted || document.visibilityState === "hidden") return;
    try {
      const ctx = ensureAudioCtx();
      if (!ctx) return;
      if (snipBuffer) {
        const src = ctx.createBufferSource();
        const gain = ctx.createGain();
        gain.gain.value = 0.45;
        src.buffer = snipBuffer;
        src.connect(gain);
        gain.connect(ctx.destination);
        src.start(ctx.currentTime);
        return;
      }
      loadSnipWav();

      const now = ctx.currentTime;
      const dur = 0.085;
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let prev = 0;
      for (let i = 0; i < len; i++) {
        const t = i / ctx.sampleRate;
        const env = Math.min(1, t / 0.004) * Math.exp(-t * 48);
        const raw = Math.random() * 2 - 1;
        const hp = raw - 0.85 * prev;
        prev = raw;
        const chime = (0.34 * Math.sin(2 * Math.PI * (3200 + 900 * t) * t) +
                       0.18 * Math.sin(2 * Math.PI * 5100 * t)) * Math.exp(-t * 65);
        data[i] = (0.52 * hp + chime) * env * 0.18;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(now);
    } catch {}
  }

  function clampToViewport(x, y) {
    const maxX = Math.max(8, window.innerWidth - PET_SIZE - 8);
    const maxY = Math.max(8, window.innerHeight - PET_SIZE + 8);
    return {
      x: Math.max(-16, Math.min(maxX, x)),
      y: Math.max(8, Math.min(maxY, y)),
    };
  }

  function applyHostPos() {
    if (!hostEl) return;
    hostEl.style.transform = `translate3d(${Math.round(posX)}px, ${Math.round(posY)}px, 0)`;
  }

  function pickExistingClip(candidates) {
    const avail = candidates.filter((c) => actions[c]);
    if (!avail.length) return actions["Idle_Base"] ? "Idle_Base" : Object.keys(actions)[0];
    const picked = avail[cycleCounter % avail.length];
    cycleCounter++;
    return picked;
  }

  function setExpression(name, holdMs = 2200, forceShow = false) {
    const idx = EXPR_INDEX[name];
    if (idx === undefined) return;
    const changed = currentExpr !== name;
    currentExpr = name;
    if (!exprEl) return;
    exprEl.dataset.expr = name;
    exprEl.style.backgroundPosition = `${idx * 20}% 0%`;
    if (changed || forceShow || !exprEl.classList.contains("show")) {
      exprEl.classList.add("show");
    }
    exprHideAt = holdMs > 0 ? performance.now() + holdMs : Infinity;
  }

  function showSpeech(text, holdMs = 2200) {
    if (!speechEl) return;
    speechEl.textContent = text;
    speechEl.classList.add("show");
    speechHideAt = performance.now() + holdMs;
  }

  function playClip(name, loop = THREE.LoopRepeat, fade = 0.2) {
    const clipName = actions[name] ? name : (actions["Idle_Base"] ? "Idle_Base" : Object.keys(actions)[0]);
    const next = actions[clipName];
    if (!next) return null;
    if (next === currentAction && loop === THREE.LoopRepeat) {
      next.timeScale = 1;
      return next;
    }
    next.reset();
    next.timeScale = 1;
    next.setLoop(loop, loop === THREE.LoopOnce ? 1 : Infinity);
    next.clampWhenFinished = loop === THREE.LoopOnce;
    next.fadeIn(fade).play();
    if (currentAction && currentAction !== next) currentAction.fadeOut(fade);
    currentAction = next;
    return next;
  }

  function goIdle(delayMin = 9000, delaySpread = 9000, showNormal = false) {
    state = "idle";
    walkTargetX = null;
    targetYaw = 0;
    dragTiltTarget = 0;
    playClip("Idle_Base", THREE.LoopRepeat, 0.24);
    if (showNormal || currentExpr !== "normal") {
      setExpression("normal", 1600, showNormal);
    }
    nextAutoAt = performance.now() + delayMin + Math.random() * delaySpread;
  }

  function startWalk(destX, fast = false) {
    const minX = 16;
    const maxX = Math.max(minX + 40, window.innerWidth - PET_SIZE - 16);
    const tx = Math.max(minX, Math.min(maxX, destX));
    if (Math.abs(tx - posX) < 30) {
      goIdle();
      return;
    }
    walkTargetX = tx;
    walkSpeed = fast ? 155 : 88;
    state = "walk";
    targetYaw = tx > posX ? 1.15 : -1.15;
    const runClip = fast && actions["Run_Haste"] ? "Run_Haste" : (actions["Run"] ? "Run" : "Run01");
    playClip(runClip, THREE.LoopRepeat, 0.18);
  }

  function runTftAction(item) {
    if (!mixer) return;
    if (item.snip) playSnip();
    if (item.mode === "idle") {
      goIdle(12000, 8000, true);
      return;
    }
    if (item.mode === "trot") {
      const span = Math.min(320, Math.max(140, window.innerWidth * 0.24));
      const goRight = posX < window.innerWidth * 0.5;
      startWalk(posX + (goRight ? span : -span), true);
      setExpression("excited", 1800, true);
      return;
    }
    const clipName = pickExistingClip(item.clips);
    state = "emote";
    walkTargetX = null;
    targetYaw = 0;
    const isLoop = item.mode === "loop";
    const act = playClip(clipName, isLoop ? THREE.LoopRepeat : THREE.LoopOnce, 0.18);
    const clipDur = act ? Math.min(4500, Math.max(1100, act.getClip().duration * 1000)) : 2200;
    const hold = item.duration || clipDur;
    stateEndAt = performance.now() + hold;
    const expr = CLIP_EXPR[clipName];
    if (expr) setExpression(expr, hold, true);
  }

  function triggerQuickEmote() {
    if (!mixer) return;
    const clipName = pickExistingClip(QUICK_LEFT_CLIPS);
    state = "emote";
    walkTargetX = null;
    targetYaw = 0;
    const isLoop = clipName === "Dance_Loop";
    const act = playClip(clipName, isLoop ? THREE.LoopRepeat : THREE.LoopOnce, 0.16);
    const dur = act ? Math.min(3800, Math.max(1200, act.getClip().duration * 1000)) : 2000;
    const hold = isLoop ? 3200 : dur;
    stateEndAt = performance.now() + hold;
    setExpression("happy_closed", hold, true);
    playSnip();
  }

  function persistTimer(next) {
    timerState = T.normalizeTimer(next);
    chrome.storage.local.set({ timer: timerState });
    syncTimerUi(Date.now());
  }

  function playEmoteClip(candidates, holdMs, exprName) {
    if (!mixer || state === "drag" || state === "alarm") return;
    const clipName = pickExistingClip(candidates);
    state = "emote";
    walkTargetX = null;
    targetYaw = 0;
    const act = playClip(clipName, THREE.LoopOnce, 0.14);
    const clipDur = act ? Math.min(3600, Math.max(1100, act.getClip().duration * 1000)) : 2000;
    const hold = holdMs || clipDur;
    stateEndAt = performance.now() + hold;
    if (exprName) setExpression(exprName, hold, true);
  }

  function startAlarmVisuals(nowPerf) {
    state = "alarm";
    walkTargetX = null;
    targetYaw = 0;
    soonSecondSnipAt = 0;
    if (mixer) {
      const alarmClip = actions["Cast_Cycle"]
        ? "Cast_Cycle"
        : (actions["Cast_Animation"] ? "Cast_Animation" : "Interact");
      playClip(alarmClip, THREE.LoopRepeat, 0.12);
    }
    setExpression("excited", 0, true);
    showSpeech("Xoẹt! Xoẹt! Hết giờ rồi bạn ơi!", T.ALARM_MAX_MS);
    if (!alarmOwner) {
      alarmOwner = TAB_ID;
      chrome.storage.local.set({ alarmOwner: TAB_ID });
    }
    if (alarmOwner === TAB_ID) {
      playSnip();
      nextAlarmSnipAt = nowPerf + 400;
    } else {
      nextAlarmSnipAt = 0;
    }
    timerPillExpanded = true;
    syncTimerUi(Date.now());
  }

  function stopAlarmVisuals() {
    nextAlarmSnipAt = 0;
    soonSecondSnipAt = 0;
    timerPillExpanded = false;
    if (alarmOwner === TAB_ID) {
      alarmOwner = null;
      chrome.storage.local.set({ alarmOwner: null });
    }
    if (speechEl) {
      speechEl.classList.remove("show");
      speechHideAt = Infinity;
    }
    if (state === "alarm") {
      if (mixer) goIdle(9000, 9000, true);
      else state = "idle";
    }
    syncTimerUi(Date.now());
  }

  function handleTimerEvent(event, minutes, nowPerf) {
    if (event === "half") {
      playEmoteClip(["Interact", "Cast_Animation"], 2600, "wink_tongue");
      playSnip();
      showSpeech("Đã qua nửa thời gian rồi đó, cố lên nào!", 3600);
    } else if (event === "soon") {
      playEmoteClip(["Cast_Animation", "Interact"], 2600, "excited");
      playSnip();
      soonSecondSnipAt = nowPerf + 380;
      showSpeech("Sắp hết giờ rồi, tăng tốc thôi!", 3600);
    } else if (event === "done") {
      startAlarmVisuals(nowPerf);
    } else if (event === "alarm_timeout") {
      stopAlarmVisuals();
    } else if (event === "stopwatch_30m") {
      playEmoteClip(["Greeting"], 2600, "excited");
      showSpeech(`Đã qua ${minutes} phút rồi, cố lên nhé!`, 3600);
    }
  }

  function syncTimerUi(nowEpoch = Date.now()) {
    if (timerPillEl) {
      const visible = timerState.status !== "idle";
      timerPillEl.classList.toggle("show", visible);
      timerPillEl.classList.toggle("alarm", timerState.status === "alarm");
      timerPillEl.classList.toggle("paused", timerState.status === "paused");
      timerPillEl.classList.toggle("expanded", timerPillExpanded || timerState.status === "alarm");

      if (visible) {
        const isCd = timerState.mode === "countdown";
        const formatted = T.formatTime(T.getDisplayMs(timerState, nowEpoch), isCd);
        if (formatted !== lastPillText) {
          timerPillTextEl.textContent = formatted;
          lastPillText = formatted;
        }
        timerPillIconEl.textContent = timerState.status === "alarm" ? "✂️" : (isCd ? "⏳" : "⏱️");
        if (timerPillPauseBtn) {
          const isAlarm = timerState.status === "alarm";
          timerPillPauseBtn.style.display = isAlarm ? "none" : "inline-flex";
          timerPillPauseBtn.textContent = timerState.status === "paused" ? "▶" : "⏸";
          timerPillPauseBtn.title = timerState.status === "paused" ? "Tiếp tục" : "Tạm dừng";
        }
      } else {
        lastPillText = "";
        timerPillExpanded = false;
      }
    }
    if (timerBarEl && lastBarStatus !== timerState.status) {
      renderTftTimerBar();
    }
  }

  function renderTftTimerBar() {
    if (!timerBarEl) return;
    lastBarStatus = timerState.status;
    timerBarEl.replaceChildren();
    if (timerState.status === "idle") {
      for (const min of [5, 15, 25, 45]) {
        const b = document.createElement("button");
        b.className = "tft-chip";
        b.type = "button";
        b.textContent = `${min}p`;
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          closeMenu();
          persistTimer(T.startCountdown(min * 60 * 1000, Date.now()));
        });
        timerBarEl.appendChild(b);
      }

      const customRow = document.createElement("div");
      customRow.className = "tft-custom-row";
      const makeNumInput = (max, placeholder, label) => {
        const inp = document.createElement("input");
        inp.className = "tft-num";
        inp.type = "number";
        inp.min = "0";
        inp.max = String(max);
        inp.placeholder = placeholder;
        inp.setAttribute("aria-label", label);
        for (const ev of ["pointerdown", "mousedown", "click", "keyup", "keypress"]) {
          inp.addEventListener(ev, (e) => e.stopPropagation());
        }
        inp.addEventListener("keydown", (e) => {
          if (e.key === "Escape") return;
          e.stopPropagation();
          if (e.key === "Enter") {
            e.preventDefault();
            startCustom();
          }
        });
        return inp;
      };
      const minInp = makeNumInput(999, "Phút", "Phút");
      const sep = document.createElement("span");
      sep.className = "tft-sep";
      sep.textContent = ":";
      const secInp = makeNumInput(59, "Giây", "Giây");
      const startBtn = document.createElement("button");
      startBtn.className = "tft-chip tft-chip-go";
      startBtn.type = "button";
      startBtn.textContent = "▶ Hẹn giờ";
      const startCustom = () => {
        const m = Math.max(0, Math.min(999, parseInt(minInp.value, 10) || 0));
        const s = Math.max(0, Math.min(59, parseInt(secInp.value, 10) || 0));
        const ms = (m * 60 + s) * 1000;
        if (ms < 1000) {
          secInp.focus();
          return;
        }
        closeMenu();
        persistTimer(T.startCountdown(ms, Date.now()));
      };
      startBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        startCustom();
      });
      customRow.append(minInp, sep, secInp, startBtn);
      timerBarEl.appendChild(customRow);

      const swBtn = document.createElement("button");
      swBtn.className = "tft-chip tft-chip-full";
      swBtn.type = "button";
      swBtn.textContent = "⏱️ Bấm giờ";
      swBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeMenu();
        persistTimer(T.startStopwatch(Date.now()));
      });
      timerBarEl.appendChild(swBtn);
    } else {
      if (timerState.status !== "alarm") {
        const toggleBtn = document.createElement("button");
        toggleBtn.className = "tft-chip tft-chip-wide";
        toggleBtn.type = "button";
        toggleBtn.textContent = timerState.status === "paused" ? "▶ Tiếp tục" : "⏸ Tạm dừng";
        toggleBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          closeMenu();
          const now = Date.now();
          persistTimer(timerState.status === "paused" ? T.resumeTimer(timerState, now) : T.pauseTimer(timerState, now));
        });
        timerBarEl.appendChild(toggleBtn);
      }
      const stopBtn = document.createElement("button");
      stopBtn.className = "tft-chip tft-chip-wide tft-chip-stop";
      stopBtn.type = "button";
      stopBtn.textContent = timerState.status === "alarm" ? "✂️ Dừng báo thức" : "⏹ Dừng";
      stopBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeMenu();
        persistTimer(T.stopTimer(timerState));
        stopAlarmVisuals();
      });
      timerBarEl.appendChild(stopBtn);
    }
  }

  function runAutoBehavior(now) {
    const roll = Math.random();
    if (roll < 0.52 && window.innerWidth > 520) {
      const step = (Math.random() < 0.5 ? -1 : 1) * (120 + Math.random() * 220);
      let tx = posX + step;
      if (tx < 20 || tx > window.innerWidth - PET_SIZE - 20) tx = posX - step;
      startWalk(tx, false);
    } else if (roll < 0.76 && actions["PetChibiGwen_Base_Doll_IdleIn.anm"]) {
      state = "emote";
      targetYaw = 0;
      playClip("PetChibiGwen_Base_Doll_IdleIn.anm", THREE.LoopOnce, 0.24);
      stateEndAt = now + 4500;
    } else if (actions["Idle_In"]) {
      state = "emote";
      targetYaw = 0;
      const act = playClip("Idle_In", THREE.LoopOnce, 0.2);
      stateEndAt = now + (act ? act.getClip().duration * 1000 : 1800);
    } else {
      goIdle();
    }
  }

  function openMenu() {
    if (!menuEl) return;
    // Smartly anchor menu so it never overflows browser edges
    const placeLeft = posX + PET_SIZE + 286 > window.innerWidth;
    const placeAbove = posY + 370 > window.innerHeight;
    menuEl.style.left = placeLeft ? "-282px" : `${PET_SIZE - 14}px`;
    menuEl.style.right = "auto";
    menuEl.style.top = placeAbove ? "auto" : "12px";
    menuEl.style.bottom = placeAbove ? "24px" : "auto";
    menuEl.classList.add("open");
  }

  function closeMenu() {
    if (menuEl) menuEl.classList.remove("open");
  }

  function onDocPointerDown(e) {
    if (!menuEl || !menuEl.classList.contains("open")) return;
    const path = e.composedPath ? e.composedPath() : [];
    if (!path.includes(menuEl)) closeMenu();
  }

  function onDocKeyDown(e) {
    if (e.key === "Escape") closeMenu();
  }

  function onWindowResize() {
    const c = clampToViewport(posX, posY);
    posX = c.x;
    posY = c.y;
    applyHostPos();
  }

  function onWindowScroll() {
    const now = performance.now();
    const y = window.scrollY || 0;
    if (!lastScrollAt) {
      lastScrollY = y;
      lastScrollAt = now;
      return;
    }
    const dy = Math.abs(y - lastScrollY);
    const dt = now - lastScrollAt;
    if (dt >= 12 && dt < 220 && dy >= 80 && dy < 1800 && state !== "drag" && now - lastScrollReactAt > 2400) {
      if (dy / dt > 2.0) {
        lastScrollReactAt = now;
        setExpression("surprised", 1600, true);
      }
    }
    lastScrollY = y;
    lastScrollAt = now;
  }

  function startDragVisuals() {
    state = "drag";
    walkTargetX = null;
    targetYaw = 0;
    if (mixer) {
      const dragClip = actions["Damage_Hurt"]
        ? "Damage_Hurt"
        : (actions["Dive_In"] ? "Dive_In" : "Run_Haste");
      const act = playClip(dragClip, THREE.LoopRepeat, 0.12);
      if (act) act.timeScale = dragClip === "Run_Haste" ? 1.65 : 1.15;
    }
    setExpression("surprised", 0, true);
  }

  function buildShadowDom() {
    if (mountAbort) mountAbort.abort();
    mountAbort = new AbortController();
    const { signal } = mountAbort;
    const exprSpriteUrl = chrome.runtime.getURL("assets/expressions.png");

    hostEl = document.createElement("div");
    hostEl.id = "gwen-chrome-pet-host";
    hostEl.style.cssText = [
      "all: initial",
      "position: fixed",
      "left: 0",
      "top: 0",
      `width: ${PET_SIZE}px`,
      `height: ${PET_SIZE}px`,
      "z-index: 2147483646",
      "pointer-events: none",
      "will-change: transform",
    ].join(";");
    const clamped = clampToViewport(posX, posY);
    posX = clamped.x;
    posY = clamped.y;
    applyHostPos();

    shadow = hostEl.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = `
      :host { all: initial; }
      .stage {
        position: relative;
        width: ${PET_SIZE}px;
        height: ${PET_SIZE}px;
        pointer-events: none;
        user-select: none;
        font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
      }
      canvas {
        display: block;
        width: ${PET_SIZE}px;
        height: ${PET_SIZE}px;
        pointer-events: none;
      }
      .hit-zone {
        position: absolute;
        left: 38px;
        top: 26px;
        width: 144px;
        height: 182px;
        border-radius: 64px;
        pointer-events: auto;
        cursor: grab;
      }
      .hit-zone.dragging { cursor: grabbing; }

      .expr-badge {
        position: absolute;
        top: 14px;
        right: 10px;
        width: 48px;
        height: 48px;
        border-radius: 50%;
        background-color: #0f172a;
        background-image: url("${exprSpriteUrl}");
        background-size: 600% 100%;
        background-position: 0% 0%;
        background-repeat: no-repeat;
        border: 2px solid #7dd3fc;
        box-shadow: 0 6px 16px rgba(2, 6, 23, 0.6), 0 0 12px rgba(56, 189, 248, 0.45);
        pointer-events: none;
        opacity: 0;
        transform: scale(0.55) translateY(8px);
        transition: opacity 0.16s ease, transform 0.22s cubic-bezier(0.34, 1.56, 0.64, 1);
        z-index: 2;
      }
      .expr-badge.show {
        opacity: 1;
        transform: scale(1) translateY(0);
      }

      .speech-bubble {
        position: absolute;
        left: 50%;
        top: 2px;
        max-width: 240px;
        padding: 5px 11px;
        border-radius: 14px;
        background: rgba(15, 23, 42, 0.92);
        border: 1px solid rgba(125, 211, 252, 0.52);
        box-shadow: 0 8px 20px rgba(2, 6, 23, 0.58);
        color: #f8fafc;
        font-size: 11.5px;
        font-weight: 600;
        line-height: 1.3;
        text-align: center;
        white-space: normal;
        pointer-events: none;
        opacity: 0;
        transform: translate(-50%, 6px) scale(0.9);
        transition: opacity 0.15s ease, transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
        z-index: 3;
      }
      .speech-bubble.show {
        opacity: 1;
        transform: translate(-50%, 0) scale(1);
      }

      /* Compact frosted-glass cyan timer mini widget */
      .timer-pill {
        position: absolute;
        left: 50%;
        bottom: 2px;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 10px;
        border-radius: 999px;
        background: linear-gradient(145deg, rgba(11, 18, 34, 0.9), rgba(15, 23, 42, 0.84));
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        border: 1px solid rgba(56, 189, 248, 0.48);
        box-shadow: 0 6px 18px rgba(2, 6, 23, 0.58), 0 0 12px rgba(56, 189, 248, 0.22);
        color: #e0f2fe;
        font-size: 12px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        pointer-events: none;
        opacity: 0;
        transform: translate(-50%, 6px) scale(0.92);
        transition: opacity 0.16s ease, transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.16s ease;
        z-index: 4;
        cursor: pointer;
      }
      .timer-pill.show {
        pointer-events: auto;
        opacity: 1;
        transform: translate(-50%, 0) scale(1);
      }
      .timer-pill.paused {
        border-color: rgba(148, 163, 184, 0.45);
        color: #cbd5e1;
      }
      .timer-pill.alarm {
        border-color: #f472b6;
        color: #fdf2f8;
        box-shadow: 0 6px 20px rgba(236, 72, 153, 0.48), 0 0 14px rgba(56, 189, 248, 0.32);
        animation: gwenAlarmPulse 0.75s ease-in-out infinite;
      }
      @keyframes gwenAlarmPulse {
        0%, 100% { transform: translate(-50%, 0) scale(1); }
        50% { transform: translate(-50%, -2px) scale(1.04); }
      }
      .timer-pill-ctrls {
        display: none;
        align-items: center;
        gap: 4px;
        margin-left: 2px;
        padding-left: 6px;
        border-left: 1px solid rgba(56, 189, 248, 0.28);
      }
      .timer-pill.expanded .timer-pill-ctrls {
        display: inline-flex;
      }
      .timer-pill-btn {
        all: unset;
        width: 20px;
        height: 20px;
        border-radius: 50%;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 10px;
        background: rgba(56, 189, 248, 0.2);
        border: 1px solid rgba(56, 189, 248, 0.45);
        color: #f0f9ff;
        cursor: pointer;
        transition: background 0.14s ease, transform 0.1s ease;
      }
      .timer-pill-btn:hover { background: rgba(56, 189, 248, 0.38); }
      .timer-pill-btn:active { transform: scale(0.92); }
      .timer-pill-btn.stop {
        background: rgba(236, 72, 153, 0.24);
        border-color: rgba(244, 114, 182, 0.6);
        color: #fdf2f8;
      }
      .timer-pill-btn.stop:hover { background: rgba(236, 72, 153, 0.42); }

      /* TFT-inspired frosted glass emote panel */
      .tft-menu {
        position: absolute;
        width: 278px;
        padding: 10px;
        border-radius: 14px;
        background: linear-gradient(155deg, rgba(11, 18, 34, 0.92), rgba(15, 23, 42, 0.86));
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        border: 1px solid rgba(56, 189, 248, 0.38);
        box-shadow: 0 14px 34px rgba(2, 6, 23, 0.65), 0 0 18px rgba(56, 189, 248, 0.16);
        color: #f1f5f9;
        pointer-events: none;
        opacity: 0;
        transform: scale(0.92) translateY(6px);
        transition: opacity 0.16s cubic-bezier(0.22, 1, 0.36, 1), transform 0.16s cubic-bezier(0.22, 1, 0.36, 1);
        z-index: 4;
      }
      .tft-menu.open {
        pointer-events: auto;
        opacity: 1;
        transform: scale(1) translateY(0);
      }
      .tft-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 2px 4px 8px;
        margin-bottom: 8px;
        border-bottom: 1px solid rgba(56, 189, 248, 0.22);
      }
      .tft-title {
        font-size: 11.5px;
        font-weight: 700;
        letter-spacing: 0.6px;
        text-transform: uppercase;
        color: #7dd3fc;
      }
      .tft-close {
        all: unset;
        width: 20px;
        height: 20px;
        border-radius: 6px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 14px;
        color: #94a3b8;
        cursor: pointer;
        transition: background 0.14s ease, color 0.14s ease;
      }
      .tft-close:hover {
        background: rgba(56, 189, 248, 0.18);
        color: #f8fafc;
      }
      .tft-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 6px;
      }
      .tft-btn {
        all: unset;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        gap: 7px;
        padding: 7px 8px;
        border-radius: 9px;
        background: rgba(30, 41, 59, 0.62);
        border: 1px solid rgba(148, 163, 184, 0.16);
        color: #e2e8f0;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        transition: background 0.14s ease, border-color 0.14s ease, transform 0.1s ease;
      }
      .tft-btn:hover {
        background: rgba(56, 189, 248, 0.2);
        border-color: #38bdf8;
        color: #ffffff;
        box-shadow: 0 0 10px rgba(56, 189, 248, 0.24);
      }
      .tft-btn:active {
        transform: scale(0.96);
      }
      .tft-btn:focus-visible {
        outline: 2px solid #38bdf8;
      }
      .tft-ico {
        font-size: 14px;
        line-height: 1;
        flex-shrink: 0;
      }
      .tft-lbl {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .tft-timer-wrap {
        margin-top: 8px;
        padding-top: 8px;
        border-top: 1px solid rgba(56, 189, 248, 0.2);
      }
      .tft-timer-toggle {
        width: 100%;
        justify-content: space-between;
        border-color: rgba(56, 189, 248, 0.34);
        background: rgba(56, 189, 248, 0.12);
      }
      .tft-timer-bar {
        display: none;
        flex-wrap: wrap;
        gap: 5px;
        margin-top: 6px;
      }
      .tft-timer-bar.open { display: flex; }
      .tft-chip {
        all: unset;
        box-sizing: border-box;
        flex: 1 1 20%;
        text-align: center;
        padding: 5px 6px;
        border-radius: 7px;
        background: rgba(30, 41, 59, 0.72);
        border: 1px solid rgba(56, 189, 248, 0.28);
        color: #e0f2fe;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        transition: background 0.14s ease, border-color 0.14s ease;
      }
      .tft-chip:hover { background: rgba(56, 189, 248, 0.24); border-color: #38bdf8; }
      .tft-chip-wide { flex: 1 1 46%; }
      .tft-chip-full { flex: 1 1 100%; }
      .tft-custom-row {
        flex: 1 1 100%;
        display: flex;
        align-items: center;
        gap: 4px;
      }
      .tft-num {
        all: unset;
        box-sizing: border-box;
        width: 58px;
        padding: 4px 6px;
        border-radius: 7px;
        background: rgba(2, 6, 23, 0.65);
        border: 1px solid rgba(56, 189, 248, 0.3);
        color: #f8fafc;
        font-size: 11px;
        font-weight: 600;
        text-align: center;
        font-variant-numeric: tabular-nums;
      }
      .tft-num::placeholder { color: #64748b; font-weight: 500; }
      .tft-num:focus { border-color: #38bdf8; box-shadow: 0 0 8px rgba(56, 189, 248, 0.28); }
      .tft-sep { color: #94a3b8; font-size: 11px; font-weight: 700; }
      .tft-chip-go {
        flex: 1 1 auto;
        background: rgba(56, 189, 248, 0.22);
        border-color: rgba(56, 189, 248, 0.55);
        color: #ffffff;
      }
      .tft-chip-stop {
        background: rgba(236, 72, 153, 0.22);
        border-color: rgba(244, 114, 182, 0.55);
        color: #fdf2f8;
      }
      .tft-chip-stop:hover { background: rgba(236, 72, 153, 0.38); border-color: #f472b6; }
    `;

    const stage = document.createElement("div");
    stage.className = "stage";

    const hitZone = document.createElement("div");
    hitZone.className = "hit-zone";

    menuEl = document.createElement("div");
    menuEl.className = "tft-menu";
    menuEl.setAttribute("role", "menu");

    const head = document.createElement("div");
    head.className = "tft-head";
    const title = document.createElement("span");
    title.className = "tft-title";
    title.textContent = "✦ Hành động Gwen";
    const closeBtn = document.createElement("button");
    closeBtn.className = "tft-close";
    closeBtn.type = "button";
    closeBtn.textContent = "×";
    closeBtn.setAttribute("aria-label", "Đóng");
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeMenu();
    });
    head.append(title, closeBtn);

    const grid = document.createElement("div");
    grid.className = "tft-grid";
    for (const item of TFT_ACTIONS) {
      const btn = document.createElement("button");
      btn.className = "tft-btn";
      btn.type = "button";
      btn.setAttribute("role", "menuitem");
      const ico = document.createElement("span");
      ico.className = "tft-ico";
      ico.textContent = item.icon;
      const lbl = document.createElement("span");
      lbl.className = "tft-lbl";
      lbl.textContent = item.label;
      btn.append(ico, lbl);
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeMenu();
        runTftAction(item);
      });
      grid.appendChild(btn);
    }

    const timerWrap = document.createElement("div");
    timerWrap.className = "tft-timer-wrap";
    const timerToggle = document.createElement("button");
    timerToggle.className = "tft-btn tft-timer-toggle";
    timerToggle.type = "button";
    timerToggle.setAttribute("role", "menuitem");
    const timerToggleLeft = document.createElement("span");
    const timerToggleIco = document.createElement("span");
    timerToggleIco.className = "tft-ico";
    timerToggleIco.textContent = "⏱️ ";
    timerToggleLeft.append(timerToggleIco, document.createTextNode("Đồng hồ / Hẹn giờ"));
    const timerToggleCaret = document.createElement("span");
    timerToggleCaret.style.cssText = "font-size:10px;opacity:0.75";
    timerToggleCaret.textContent = "▾";
    timerToggle.append(timerToggleLeft, timerToggleCaret);
    timerBarEl = document.createElement("div");
    timerBarEl.className = "tft-timer-bar";
    timerToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      renderTftTimerBar();
      timerBarEl.classList.toggle("open");
    });
    timerWrap.append(timerToggle, timerBarEl);

    timerPillEl = document.createElement("div");
    timerPillEl.className = "timer-pill";
    timerPillEl.setAttribute("role", "status");
    timerPillIconEl = document.createElement("span");
    timerPillIconEl.textContent = "⏳";
    timerPillTextEl = document.createElement("span");
    timerPillTextEl.textContent = "00:00";

    const pillCtrls = document.createElement("span");
    pillCtrls.className = "timer-pill-ctrls";
    timerPillPauseBtn = document.createElement("button");
    timerPillPauseBtn.className = "timer-pill-btn";
    timerPillPauseBtn.type = "button";
    timerPillPauseBtn.setAttribute("aria-label", "Tạm dừng hoặc tiếp tục");
    timerPillPauseBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const now = Date.now();
      persistTimer(timerState.status === "paused" ? T.resumeTimer(timerState, now) : T.pauseTimer(timerState, now));
    });

    timerPillStopBtn = document.createElement("button");
    timerPillStopBtn.className = "timer-pill-btn stop";
    timerPillStopBtn.type = "button";
    timerPillStopBtn.textContent = "⏹";
    timerPillStopBtn.title = "Dừng";
    timerPillStopBtn.setAttribute("aria-label", "Dừng đồng hồ");
    timerPillStopBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      persistTimer(T.stopTimer(timerState));
      stopAlarmVisuals();
    });

    pillCtrls.append(timerPillPauseBtn, timerPillStopBtn);
    timerPillEl.append(timerPillIconEl, timerPillTextEl, pillCtrls);
    timerPillEl.addEventListener("pointerdown", (e) => e.stopPropagation());
    timerPillEl.addEventListener("click", (e) => {
      e.stopPropagation();
      if (timerState.status === "alarm") return;
      timerPillExpanded = !timerPillExpanded;
      timerPillEl.classList.toggle("expanded", timerPillExpanded);
    });

    exprEl = document.createElement("div");
    exprEl.className = "expr-badge";
    exprEl.dataset.expr = "normal";

    speechEl = document.createElement("div");
    speechEl.className = "speech-bubble";

    menuEl.append(head, grid, timerWrap);
    stage.append(hitZone, exprEl, speechEl, timerPillEl, menuEl);
    shadow.append(style, stage);
    (document.body || document.documentElement).appendChild(hostEl);
    syncTimerUi(Date.now());

    // Drag & Drop + Left-click + Right-click TFT menu on hitZone (zero global drag listeners)
    let dragging = false;
    let activePointerId = null;
    let moved = false;
    let lastDizzyAt = 0;
    let downX = 0, downY = 0;
    let origX = 0, origY = 0;
    let prevMoveX = 0, prevMoveAt = 0;
    let lastShakeDir = 0;
    const shakeFlips = [];

    hitZone.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      activePointerId = e.pointerId;
      moved = false;
      lastShakeDir = 0;
      shakeFlips.length = 0;
      downX = prevMoveX = e.clientX;
      downY = e.clientY;
      prevMoveAt = lastMoveAt = performance.now();
      origX = posX;
      origY = posY;
      try { hitZone.setPointerCapture(e.pointerId); } catch {}
      hitZone.classList.add("dragging");
    });

    hitZone.addEventListener("pointermove", (e) => {
      if (!dragging || e.pointerId !== activePointerId) return;
      if ((e.buttons & 1) === 0) {
        finishPointer(e, false);
        return;
      }
      const now = performance.now();
      const dx = e.clientX - downX;
      const dy = e.clientY - downY;
      if (!moved && Math.hypot(dx, dy) >= 4) {
        moved = true;
        closeMenu();
        startDragVisuals();
      }
      if (moved) {
        const c = clampToViewport(origX + dx, origY + dy);
        posX = c.x;
        posY = c.y;
        applyHostPos();

        const stepDx = e.clientX - prevMoveX;
        const moveDt = Math.max(8, now - prevMoveAt);
        const vx = stepDx / moveDt;
        dragTiltTarget = Math.max(-MAX_TILT_RAD, Math.min(MAX_TILT_RAD, -vx * 0.24));
        prevMoveX = e.clientX;
        prevMoveAt = lastMoveAt = now;

        if (Math.abs(stepDx) >= 7) {
          const dir = Math.sign(stepDx);
          if (dir !== lastShakeDir) {
            lastShakeDir = dir;
            shakeFlips.push(now);
            while (shakeFlips.length && now - shakeFlips[0] > 650) shakeFlips.shift();
            if (shakeFlips.length >= 4 && now - lastDizzyAt > 2200) {
              lastDizzyAt = now;
              shakeFlips.length = 0;
              setExpression("derp", 0, true);
              showSpeech("Chóng mặt quá đi mất!", 2500);
            }
          }
        }
      }
    });

    function finishPointer(e, cancelled = false) {
      if (!dragging) return;
      const pid = e && e.pointerId != null ? e.pointerId : activePointerId;
      dragging = false;
      activePointerId = null;
      dragTiltTarget = 0;
      hitZone.classList.remove("dragging");
      if (pid != null) {
        try {
          if (hitZone.hasPointerCapture(pid)) hitZone.releasePointerCapture(pid);
        } catch {}
      }
      if (cancelled) {
        if (moved) {
          if (mixer) goIdle();
          else state = "idle";
        }
        return;
      }
      if (!moved) {
        closeMenu();
        if (timerState.status === "alarm") {
          persistTimer(T.stopTimer(timerState));
          stopAlarmVisuals();
          return;
        }
        triggerQuickEmote();
      } else if (mixer) {
        const landClip = actions["Idle_In"] ? "Idle_In" : "Dive_Out";
        state = "emote";
        walkTargetX = null;
        targetYaw = 0;
        const act = playClip(landClip, THREE.LoopOnce, 0.14);
        const dur = act ? Math.min(2600, Math.max(950, act.getClip().duration * 1000)) : 1200;
        stateEndAt = performance.now() + dur;
        const dropExpr = posY < window.innerHeight - PET_SIZE - 40 ? "wink_tongue" : "happy_closed";
        setExpression(dropExpr, Math.max(2000, dur), true);
        showSpeech("Đáp đất an toàn!", 2200);
      } else {
        state = "idle";
        setExpression("normal", 1600);
      }
    }

    cancelDragFn = () => finishPointer(null, true);
    hitZone.addEventListener("pointerup", (e) => finishPointer(e, false));
    hitZone.addEventListener("pointercancel", (e) => finishPointer(e, true));
    hitZone.addEventListener("lostpointercapture", (e) => finishPointer(e, false));

    hitZone.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (menuEl.classList.contains("open")) closeMenu();
      else openMenu();
    });

    document.addEventListener("pointerdown", onDocPointerDown, { capture: true, signal });
    document.addEventListener("keydown", onDocKeyDown, { capture: true, signal });
    window.addEventListener("resize", onWindowResize, { signal });
    window.addEventListener("scroll", onWindowScroll, { passive: true, signal });
    window.addEventListener("blur", cancelDragFn, { signal });
    return stage;
  }

  async function mountPet() {
    if (renderer || mounting || !settings.enabled) return;
    if (document.hidden) return; // Lazy init: wait until tab is visible
    mounting = true;

    try {
      const stage = buildShadowDom();
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(PET_SIZE, PET_SIZE);
      renderer.setClearColor(0x000000, 0);
      renderer.shadowMap.enabled = false;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.domElement.addEventListener("webglcontextlost", (e) => {
        e.preventDefault();
        destroyPet();
      });
      stage.insertBefore(renderer.domElement, stage.firstChild);

      scene = new THREE.Scene();
      // TFT / Khada-style elevated camera (~25 deg downward pitch) aimed at chest/neck (~52% of 1.65 height)
      camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
      camera.position.set(0, 2.51, 3.54);
      camera.lookAt(0, 0.86, 0);

      scene.add(new THREE.AmbientLight(0xffffff, 0.95));
      scene.add(new THREE.HemisphereLight(0xf0f9ff, 0x3b4d71, 1.35));
      const dirLight = new THREE.DirectionalLight(0xffffff, 1.15);
      dirLight.position.set(2.5, 4.0, 3.5);
      scene.add(dirLight);

      const glbUrl = chrome.runtime.getURL("assets/chibi_gwen.glb");
      const res = await fetch(glbUrl);
      const buffer = await res.arrayBuffer();
      if (!settings.enabled || !renderer) {
        destroyPet();
        return;
      }

      const loader = new GLTFLoader();
      loader.parse(
        buffer,
        "",
        (gltf) => {
          if (!settings.enabled || !scene) return;
          modelRoot = gltf.scene;
          modelRoot.traverse((obj) => {
            if (obj.isMesh) {
              obj.castShadow = false;
              obj.receiveShadow = false;
            }
          });

          const box = new THREE.Box3().setFromObject(modelRoot);
          const sz = box.getSize(new THREE.Vector3());
          const scale = 1.65 / Math.max(sz.y, 0.001);
          modelRoot.scale.setScalar(scale);
          box.setFromObject(modelRoot);
          const center = box.getCenter(new THREE.Vector3());
          modelRoot.position.set(-center.x, -box.min.y, -center.z);
          scene.add(modelRoot);

          mixer = new THREE.AnimationMixer(modelRoot);
          actions = {};
          for (const clip of gltf.animations) {
            actions[clip.name] = mixer.clipAction(clip);
          }

          if (state === "drag") {
            startDragVisuals();
          } else if (actions["Idle_In"]) {
            state = "emote";
            const act = playClip("Idle_In", THREE.LoopOnce, 0.1);
            stateEndAt = performance.now() + (act ? act.getClip().duration * 1000 : 1400);
            setExpression("normal", 1800, true);
          } else {
            goIdle(7000, 6000, true);
          }
        },
        () => {},
      );

      let lastFrame = 0;
      const tick = (now) => {
        if (!renderer) return;
        rafId = requestAnimationFrame(tick);
        if (document.hidden || now - lastFrame < FPS_INTERVAL) return;
        const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.1) : 1 / 30;
        lastFrame = now;

        if (exprEl && exprHideAt < Infinity && now >= exprHideAt) {
          exprEl.classList.remove("show");
          exprHideAt = Infinity;
        }
        if (speechEl && speechHideAt < Infinity && now >= speechHideAt) {
          speechEl.classList.remove("show");
          speechHideAt = Infinity;
        }

        if (state === "drag" && now - lastMoveAt > 45) {
          dragTiltTarget *= Math.exp(-dt * 14);
        }

        if (mixer) mixer.update(dt);
        if (modelRoot) {
          modelRoot.rotation.y += (targetYaw - modelRoot.rotation.y) * Math.min(1, dt * 8);
          modelRoot.rotation.z += (dragTiltTarget - modelRoot.rotation.z) * Math.min(1, dt * 11);
        }

        if (mixer) {
          if (state === "walk" && walkTargetX !== null) {
            const diff = walkTargetX - posX;
            const step = Math.sign(diff) * Math.min(Math.abs(diff), walkSpeed * dt);
            posX += step;
            applyHostPos();
            if (Math.abs(walkTargetX - posX) <= 3) goIdle();
          } else if (state === "emote" && now >= stateEndAt) {
            goIdle();
          } else if (state === "idle" && now >= nextAutoAt) {
            runAutoBehavior(now);
          }
        }

        // Timer sync, milestones, and rhythmic alarm audio (active visible tab only; zero setInterval)
        if (document.visibilityState === "visible") {
          if (soonSecondSnipAt > 0 && now >= soonSecondSnipAt) {
            soonSecondSnipAt = 0;
            if (timerState.status === "running" && state !== "drag") {
              playEmoteClip(["Cast_Animation", "Interact"], 2200, "excited");
              playSnip();
            }
          }

          if (now - lastTimerCheckAt >= 200) {
            lastTimerCheckAt = now;
            const nowEpoch = Date.now();
            const res = T.evaluateTimerTick(timerState, nowEpoch);
            if (res.nextTimer) {
              persistTimer(res.nextTimer);
              if (res.event) handleTimerEvent(res.event, res.minutes, now);
            } else if (timerState.status !== "idle") {
              syncTimerUi(nowEpoch);
            }
          }

          if (timerState.status === "running" && !snipBuffer && !snipLoading && !settings.muted) {
            loadSnipWav();
          }

          if (timerState.status === "alarm") {
            if (state !== "alarm" && state !== "drag") {
              startAlarmVisuals(now);
            } else if (alarmOwner === TAB_ID && nextAlarmSnipAt > 0 && now >= nextAlarmSnipAt) {
              playSnip();
              nextAlarmSnipAt = now + 400;
            } else if (!alarmOwner && state === "alarm") {
              alarmOwner = TAB_ID;
              chrome.storage.local.set({ alarmOwner: TAB_ID });
              nextAlarmSnipAt = now + 400;
            }
          } else if (state === "alarm") {
            stopAlarmVisuals();
          }
        }

        renderer.render(scene, camera);
      };
      rafId = requestAnimationFrame(tick);
    } catch {
      destroyPet();
    } finally {
      mounting = false;
    }
  }

  function destroyPet() {
    if (cancelDragFn) {
      cancelDragFn();
      cancelDragFn = null;
    }
    if (mountAbort) {
      mountAbort.abort();
      mountAbort = null;
    }
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    snipBuffer = null;
    snipLoading = false;
    nextAlarmSnipAt = 0;
    soonSecondSnipAt = 0;
    lastTimerCheckAt = 0;

    if (scene) {
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            for (const val of Object.values(m)) {
              if (val && typeof val.dispose === "function") val.dispose();
            }
            m.dispose();
          }
        }
      });
    }
    if (renderer) {
      renderer.dispose();
      try { renderer.forceContextLoss(); } catch {}
    }
    if (hostEl) hostEl.remove();

    hostEl = null;
    shadow = null;
    menuEl = null;
    timerBarEl = null;
    timerPillEl = null;
    timerPillIconEl = null;
    timerPillTextEl = null;
    timerPillPauseBtn = null;
    timerPillStopBtn = null;
    timerPillExpanded = false;
    lastPillText = "";
    lastBarStatus = "";
    if (alarmOwner === TAB_ID) {
      alarmOwner = null;
      chrome.storage.local.set({ alarmOwner: null });
    }
    exprEl = null;
    speechEl = null;
    exprHideAt = Infinity;
    speechHideAt = Infinity;
    dragTiltTarget = 0;
    renderer = null;
    scene = null;
    camera = null;
    mixer = null;
    modelRoot = null;
    actions = {};
    currentAction = null;
  }

  function reactToTabEvent(eventKind) {
    if (!settings.enabled) return;
    if (!renderer) {
      mountPet();
      return;
    }
    if (!mixer || state === "drag" || state === "alarm") return;
    const now = performance.now();
    if (eventKind === "created") {
      runTftAction(TFT_ACTIONS[5]); // Greeting
      return;
    }
    // On tab switch: gentle cooldown + 45% chance to wave or trot
    if (now - lastTabReactAt < 12000 || Math.random() > 0.45) return;
    lastTabReactAt = now;
    if (Math.random() < 0.65) {
      runTftAction(TFT_ACTIONS[5]); // Greeting
    } else {
      runTftAction(TFT_ACTIONS[1]); // Short cheerful run
    }
  }

  // Sync initial & live settings + timer state
  chrome.storage.local.get({ enabled: true, muted: false, timer: T.DEFAULT_TIMER, alarmOwner: null }, (res) => {
    settings.enabled = res.enabled;
    settings.muted = res.muted;
    timerState = T.normalizeTimer(res.timer);
    alarmOwner = res.alarmOwner || null;
    if (settings.enabled) mountPet();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.muted) settings.muted = Boolean(changes.muted.newValue);
    if (changes.alarmOwner) {
      alarmOwner = changes.alarmOwner.newValue || null;
      if (alarmOwner !== TAB_ID) nextAlarmSnipAt = 0;
    }
    if (changes.timer) {
      const prevStatus = timerState.status;
      timerState = T.normalizeTimer(changes.timer.newValue);
      if (prevStatus === "alarm" && timerState.status !== "alarm") {
        stopAlarmVisuals();
      } else {
        syncTimerUi(Date.now());
      }
    }
    if (changes.enabled) {
      settings.enabled = Boolean(changes.enabled.newValue);
      if (settings.enabled) mountPet();
      else destroyPet();
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (cancelDragFn) cancelDragFn();
      nextAlarmSnipAt = 0;
      soonSecondSnipAt = 0;
      if (alarmOwner === TAB_ID) {
        alarmOwner = null;
        chrome.storage.local.set({ alarmOwner: null });
      }
      if (state === "alarm") state = "idle";
    } else if (settings.enabled) {
      lastTimerCheckAt = 0;
      if (!renderer) mountPet();
      else syncTimerUi(Date.now());
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || !settings.enabled) return;
    if (msg.type === "GWEN_TAB_EVENT") {
      reactToTabEvent(msg.event);
    } else if (msg.type === "GWEN_COMMAND" && msg.action === "wave") {
      if (!renderer) mountPet();
      else runTftAction(TFT_ACTIONS[5]);
    }
  });
})();
