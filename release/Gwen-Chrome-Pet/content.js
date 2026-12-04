(() => {
  if (globalThis.__GWEN_CHROME_PET_LOADED) return;
  if (document.contentType && !document.contentType.includes("html")) return;
  globalThis.__GWEN_CHROME_PET_LOADED = true;

  const THREE = globalThis.__GWEN_THREE;
  const GLTFLoader = globalThis.__GWEN_GLTF?.GLTFLoader;
  const T = globalThis.__GWEN_TIMER;
  const S = globalThis.__GWEN_SPEECH;
  if (!THREE || !GLTFLoader || !T) return;
  const speechPicker = S ? S.createPicker() : null;

  const PET_SIZE = 288;
  const STAGE_PAD = 44;
  const FPS_INTERVAL = 1000 / 30;
  const MAX_TILT_RAD = (25 * Math.PI) / 180;

  // 3D facial expression presets mapped to native Eye_* & Mouth_* submeshes in all 4 GLBs
  const FACE_PRESETS = {
    normal: { eye: "base", mouth: "base" },
    happy_closed: { eye: "smile", mouth: "smile" },
    surprised: { eye: "surprise", mouth: "surprise" },
    derp: { eye: "derp", mouth: "smile" },
    wink_tongue: { eye: "tongue", mouth: "playful" },
    excited: { eye: "love", mouth: "smile" },
    playful: { eye: "playful", mouth: "playful" },
  };

  const SKINS = {
    base: {
      id: "base",
      glb: "assets/chibi_gwen.glb",
      derpTex: "assets/Texture_Base_chibi_Gwen.png",
      accent: "#38bdf8",
      accent2: "#818cf8",
      shock: "#facc15",
      accentSoft: "rgba(56, 189, 248, 0.24)",
      border: "rgba(125, 211, 252, 0.62)",
      glow: "rgba(56, 189, 248, 0.36)",
      bg: "rgba(11, 18, 34, 0.72)",
      ring: "rgba(56, 189, 248, 0.34)",
    },
    crystal_rose: {
      id: "crystal_rose",
      glb: "assets/chibi_crystal_rose_gwen.glb",
      derpTex: "assets/Texture_Chibi_Crystal_Rose_Gwen.png",
      accent: "#f472b6",
      accent2: "#fbbf24",
      shock: "#fb7185",
      accentSoft: "rgba(244, 114, 182, 0.25)",
      border: "rgba(251, 207, 232, 0.72)",
      glow: "rgba(244, 114, 182, 0.38)",
      bg: "rgba(26, 15, 32, 0.72)",
      ring: "rgba(244, 114, 182, 0.36)",
    },
    soul_fighter: {
      id: "soul_fighter",
      glb: "assets/chibi_soul_fighter_gwen.glb",
      derpTex: "assets/Texture_Chibi_soul_fighter_gwen.png",
      accent: "#c084fc",
      accent2: "#22d3ee",
      shock: "#a855f7",
      accentSoft: "rgba(168, 85, 247, 0.28)",
      border: "rgba(216, 180, 254, 0.68)",
      glow: "rgba(192, 132, 252, 0.42)",
      bg: "rgba(20, 12, 36, 0.76)",
      ring: "rgba(192, 132, 252, 0.38)",
    },
    cafe_cuties: {
      id: "cafe_cuties",
      glb: "assets/prestige_chibi_cafe_cuties_gwen.glb",
      derpTex: "assets/Texture_Prestige_Chibi_Cafe_Cuties_Gwen.png",
      accent: "#fbbf24",
      accent2: "#60a5fa",
      shock: "#fde047",
      accentSoft: "rgba(251, 191, 36, 0.25)",
      border: "rgba(253, 230, 138, 0.72)",
      glow: "rgba(251, 191, 36, 0.38)",
      bg: "rgba(30, 21, 14, 0.74)",
      ring: "rgba(251, 191, 36, 0.36)",
    },
  };

  // 6 selectable TFT radial menu actions with minimalist SVG paths (24x24 viewBox)
  const RADIAL_ACTIONS = [
    {
      id: "interact",
      label: "Chào vui nhộn",
      svg: '<path d="M12 3l1.8 4.4L18.2 9l-4.4 1.8L12 15.2l-1.8-4.4L5.8 9l4.4-1.6L12 3z"/><path d="M18.5 14.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z"/>',
    },
    {
      id: "taunt",
      label: "Cắt kéo xoẹt xoẹt",
      svg: '<circle cx="6.5" cy="6.5" r="2.5"/><circle cx="6.5" cy="17.5" r="2.5"/><path d="M8.6 8.6L19 19M8.6 15.4L19 5"/>',
    },
    {
      id: "run",
      label: "Chạy",
      svg: '<path d="M4 9h10a2.5 2.5 0 1 0-2.5-2.5"/><path d="M3 13h14a2.5 2.5 0 1 1-2.5 2.5"/><path d="M6 17h6"/>',
    },
    {
      id: "death",
      label: "Đứng yên hóa búp bê",
      svg: '<circle cx="12" cy="12" r="8"/><circle cx="9.2" cy="9.5" r="1" fill="currentColor" stroke="none"/><circle cx="14.8" cy="9.5" r="1" fill="currentColor" stroke="none"/><circle cx="9.2" cy="14.5" r="1" fill="currentColor" stroke="none"/><circle cx="14.8" cy="14.5" r="1" fill="currentColor" stroke="none"/><path d="M9.6 9.9l4.8 4.2M14.4 9.9l-4.8 4.2"/>',
    },
    {
      id: "dance",
      label: "Nhảy",
      svg: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    },
    {
      id: "derp",
      label: "Mặt ngố mắt lé",
      svg: '<circle cx="8.5" cy="9" r="3"/><circle cx="7.4" cy="9.8" r="1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="9" r="3"/><circle cx="16.6" cy="8.2" r="1" fill="currentColor" stroke="none"/><path d="M8.5 15.2c1.2 1.8 5.8 1.8 7 0"/>',
    },
    {
      id: "speech",
      label: "Bong bóng thoại",
      svg: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
    },
  ];

  let settings = { enabled: true, muted: false, speechEnabled: true, skin: "base" };
  let timerState = T.normalizeTimer(null);
  let hostEl = null;
  let stageEl = null;
  let shadow = null;
  let menuEl = null;
  let menuTooltipEl = null;
  let radialBtnById = {};
  let timerPillEl = null;
  let timerPillIconEl = null;
  let timerPillTextEl = null;
  let timerPillPauseBtn = null;
  let timerPillStopBtn = null;
  let timerPillExpanded = false;
  let lastPillText = "";
  const TAB_ID = Math.random().toString(36).slice(2, 10);
  let alarmOwner = null;
  let fxEl = null;
  let danceEnvEl = null;
  let danceShockEl = null;
  let danceMotesEl = null;
  let speechEl = null;
  let mountAbort = null;
  let cancelDragFn = null;
  let resetHitZoneFn = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let mixer = null;
  let petPivot = null;
  let modelRoot = null;
  let actions = {};
  let currentAction = null;
  let pendingFinishAction = null;
  let skinRig = {
    humanMeshes: [],
    dollMeshes: [],
    scissorsMeshes: [],
    armsMeshes: [],
    flowerMeshes: [],
    hitMeshes: [],
    eyeMeshes: {},
    mouthMeshes: {},
    hasDualMeshes: false,
  };
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const rayHits = [];
  let visualMode = "human"; // human | dance_in | dance_loop | doll_enter | doll_run | doll_wake | doll_wake_rose | doll_to_human
  let deathSwapBurstDone = false;
  let activeWalkClip = "";
  let skinLoadSeq = 0;
  let skinDirty = false;
  let rafId = 0;
  let mounting = false;

  let posX = Math.max(-STAGE_PAD, window.innerWidth - PET_SIZE + 6);
  let posY = Math.max(-12, window.innerHeight - PET_SIZE + 34);
  let state = "idle"; // idle | walk | emote | doll | drag | alarm
  let queuedStep = null;
  let walkTargetX = null;
  let walkSpeed = 95;
  let targetYaw = 0;
  let dragTiltTarget = 0;
  let lastMoveAt = 0;
  let currentExpr = "normal";
  let exprHideAt = Infinity;
  let speechHideAt = Infinity;
  let lastAutoSpeechAt = 0;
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

  function getSkin(id) {
    return SKINS[id] || SKINS.base;
  }

  function applySkinTheme(skinId) {
    if (!stageEl) return;
    const s = getSkin(skinId);
    stageEl.dataset.skin = s.id;
    stageEl.style.setProperty("--gwen-accent", s.accent);
    stageEl.style.setProperty("--gwen-accent2", s.accent2);
    stageEl.style.setProperty("--gwen-shock", s.shock);
    stageEl.style.setProperty("--gwen-accent-soft", s.accentSoft);
    stageEl.style.setProperty("--gwen-border", s.border);
    stageEl.style.setProperty("--gwen-glow", s.glow);
    stageEl.style.setProperty("--gwen-bg", s.bg);
    stageEl.style.setProperty("--gwen-ring", s.ring);
  }

  function triggerSkinFx() {
    if (!fxEl) return;
    fxEl.classList.remove("burst");
    void fxEl.offsetWidth;
    fxEl.classList.add("burst");
  }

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
    const minX = -STAGE_PAD;
    const maxX = Math.max(minX, window.innerWidth - PET_SIZE + STAGE_PAD);
    const minY = -12;
    const maxY = Math.max(minY, window.innerHeight - PET_SIZE + STAGE_PAD);
    return {
      x: Math.max(minX, Math.min(maxX, x)),
      y: Math.max(minY, Math.min(maxY, y)),
    };
  }

  function applyHostPos() {
    if (!hostEl) return;
    hostEl.style.transform = `translate3d(${Math.round(posX)}px, ${Math.round(posY)}px, 0)`;
  }

  function isInsideStage(clientX, clientY) {
    return (
      clientX >= posX &&
      clientX <= posX + PET_SIZE &&
      clientY >= posY &&
      clientY <= posY + PET_SIZE
    );
  }

  function hitTestModel(clientX, clientY) {
    if (!modelRoot || !camera || document.hidden || !isInsideStage(clientX, clientY)) {
      return false;
    }
    pointerNdc.set(
      ((clientX - posX) / PET_SIZE) * 2 - 1,
      -((clientY - posY) / PET_SIZE) * 2 + 1
    );
    raycaster.setFromCamera(pointerNdc, camera);
    for (const m of skinRig.hitMeshes) {
      if (!m.visible) continue;
      rayHits.length = 0;
      raycaster.intersectObject(m, false, rayHits);
      if (rayHits.length > 0) return true;
    }
    return false;
  }

  function pickExistingClip(candidates) {
    const avail = candidates.filter((c) => actions[c]);
    if (!avail.length) return actions["Idle_Base"] ? "Idle_Base" : Object.keys(actions)[0];
    const picked = avail[cycleCounter % avail.length];
    cycleCounter++;
    return picked;
  }

  function setExpression(name, holdMs = 2200) {
    currentExpr = FACE_PRESETS[name] ? name : "normal";
    exprHideAt = holdMs > 0 && currentExpr !== "normal" ? performance.now() + holdMs : Infinity;
    updateModelParts();
  }

  function hideSpeech() {
    if (speechEl) speechEl.classList.remove("show");
    speechHideAt = Infinity;
  }

  function showSpeech(text, holdMs = 2600) {
    if (!speechEl || !settings.speechEnabled || document.hidden || !text) {
      hideSpeech();
      return;
    }
    speechEl.textContent = text;
    speechEl.classList.add("show");
    speechHideAt = performance.now() + holdMs;
  }

  function speakAction(actionId, { holdMs = 2600, isAuto = false } = {}) {
    if (!speechPicker || !settings.speechEnabled || document.hidden) return;
    if (isAuto) {
      const now = performance.now();
      if (now - lastAutoSpeechAt < 12000) return;
      lastAutoSpeechAt = now;
    }
    const line = speechPicker.pickLine(actionId, settings.skin);
    if (line) showSpeech(line, holdMs);
  }

  function findClip(nameOrRegex, fallback = "Idle_Base") {
    const keys = Object.keys(actions);
    if (!keys.length) return null;
    if (typeof nameOrRegex === "string") {
      if (actions[nameOrRegex]) return nameOrRegex;
      const low = nameOrRegex.toLowerCase();
      const ci = keys.find((k) => k.toLowerCase() === low);
      if (ci) return ci;
    } else if (nameOrRegex instanceof RegExp) {
      const matched = keys.find((k) => nameOrRegex.test(k));
      if (matched) return matched;
    }
    return actions[fallback] ? fallback : keys[0];
  }

  function playClip(name, loop = THREE.LoopRepeat, fade = 0.2, hardStopPrev = false, timeScale = 1) {
    const clipName = findClip(name);
    const next = clipName ? actions[clipName] : null;
    if (!next) return null;
    if (next === currentAction && loop === THREE.LoopRepeat && next.isRunning()) {
      next.setEffectiveTimeScale(timeScale);
      return next;
    }

    const prev = currentAction;
    if (prev && prev !== next) {
      prev.clampWhenFinished = false;
      if (hardStopPrev || fade <= 0 || !prev.isRunning()) {
        prev.stop();
      } else {
        prev.fadeOut(fade);
      }
    }

    next.reset();
    next.enabled = true;
    next.setEffectiveTimeScale(timeScale);
    next.setEffectiveWeight(1);
    next.setLoop(loop, loop === THREE.LoopOnce ? 1 : Infinity);
    next.clampWhenFinished = loop === THREE.LoopOnce;
    if (fade > 0 && prev && prev !== next && !hardStopPrev) {
      next.fadeIn(fade);
    }
    next.play();
    currentAction = next;
    return next;
  }

  function pickRandomRunClip() {
    const primary = findClip(/^run(_base)?$/i, "");
    const dollRun = findClip(/^run0?1$/i, "");
    const pool = [primary, dollRun].filter((c, i, arr) => c && actions[c] && arr.indexOf(c) === i);
    if (!pool.length) return "Idle_Base";
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function syncDollButtonState() {
    const btn = radialBtnById.death;
    if (btn) btn.classList.toggle("active", state === "doll");
  }

  function syncSpeechButtonState() {
    const btn = radialBtnById.speech;
    if (!btn) return;
    btn.classList.toggle("active", settings.speechEnabled);
    const label = settings.speechEnabled ? "Tắt bong bóng thoại" : "Bật bong bóng thoại";
    btn.setAttribute("aria-label", label);
    btn.dataset.label = label;
  }

  function playTimedClip(clipName, opts = {}) {
    const {
      loop = THREE.LoopOnce,
      fade = 0.18,
      duration = 0,
      expr = "normal",
      next = null,
      vMode = "human",
      useFinished = false,
      hardStopPrev = false,
      timeScale = 1,
    } = opts;
    state = "emote";
    walkTargetX = null;
    activeWalkClip = "";
    targetYaw = 0;
    queuedStep = next;
    visualMode = vMode;
    pendingFinishAction = null;
    syncDollButtonState();
    const act = playClip(clipName, loop, fade, hardStopPrev, timeScale);
    if (useFinished && loop === THREE.LoopOnce && act) {
      pendingFinishAction = act;
    }
    const clipMs = act ? Math.min(5500, Math.max(500, (act.getClip().duration / Math.max(0.1, timeScale)) * 1000)) : 1800;
    const hold = duration || clipMs;
    stateEndAt = performance.now() + hold;
    setExpression(expr || "normal", hold);
    return act;
  }

  function enterDollRest(fade = 0.16, { silent = false } = {}) {
    if (!mixer) return;
    state = "doll";
    queuedStep = null;
    pendingFinishAction = null;
    walkTargetX = null;
    activeWalkClip = "";
    targetYaw = 0;
    dragTiltTarget = 0;
    visualMode = "doll_enter";
    deathSwapBurstDone = false;
    syncDollButtonState();
    playClip(findClip(/^death$/i), THREE.LoopOnce, fade);
    setExpression("normal", 0);
    if (!silent) speakAction("doll_rest");
  }

  function enterSpawnDoll() {
    if (!mixer) return;
    const idleIn = findClip(/^idle_in$/i, "");
    if (idleIn && actions[idleIn]) {
      playTimedClip(idleIn, {
        fade: 0.1,
        expr: "excited",
        vMode: "human",
        useFinished: true,
        next: () => enterDollRest(0.16, { silent: true }),
      });
    } else {
      enterDollRest(0.1, { silent: true });
    }
  }

  function goIdle(delayMin = 6500, delaySpread = 4500) {
    state = "idle";
    queuedStep = null;
    pendingFinishAction = null;
    visualMode = "human";
    walkTargetX = null;
    activeWalkClip = "";
    targetYaw = 0;
    dragTiltTarget = 0;
    syncDollButtonState();
    playClip("Idle_Base", THREE.LoopRepeat, 0.22);
    setExpression("normal", 0);
    nextAutoAt = performance.now() + delayMin + Math.random() * delaySpread;
  }

  function startWalk(destX, fast = false, forcedClip = "", isAuto = false) {
    const minX = -STAGE_PAD + 16;
    const maxX = Math.max(minX + 40, window.innerWidth - PET_SIZE + STAGE_PAD - 16);
    const tx = Math.max(minX, Math.min(maxX, destX));
    if (Math.abs(tx - posX) < 30) {
      goIdle();
      return;
    }
    const wasDoll = state === "doll";
    const runClip = forcedClip || pickRandomRunClip();
    const isDollRun = /^run0?1$/i.test(runClip);
    queuedStep = null;
    pendingFinishAction = null;
    activeWalkClip = runClip;
    visualMode = isDollRun ? "doll_run" : "human";
    walkTargetX = tx;
    walkSpeed = fast ? 145 : 92;
    state = "walk";
    syncDollButtonState();
    targetYaw = tx > posX ? 1.15 : -1.15;
    playClip(runClip, THREE.LoopRepeat, 0.16, wasDoll);
    setExpression(isDollRun ? "normal" : "playful", 0);
    speakAction("run", { isAuto });
  }

  function startDiveRelocate(isAuto = false) {
    if (!mixer || !actions["Dive_In"] || !actions["Dive_Out"]) {
      goIdle();
      return;
    }
    playTimedClip("Dive_In", {
      fade: 0.16,
      expr: "surprised",
      vMode: "human",
      useFinished: true,
      next: () => {
        const minX = -STAGE_PAD + 16;
        const maxX = Math.max(minX + 40, window.innerWidth - PET_SIZE + STAGE_PAD - 16);
        let nx = minX + Math.random() * (maxX - minX);
        if (maxX - minX > 260 && Math.abs(nx - posX) < 120) {
          nx = posX < (minX + maxX) * 0.5 ? maxX - Math.random() * 140 : minX + Math.random() * 140;
        }
        const baseBottomY = Math.max(-12, window.innerHeight - PET_SIZE + 34);
        const minY = Math.max(-12, baseBottomY - Math.min(110, window.innerHeight * 0.16));
        const ny = minY + Math.random() * Math.max(0, baseBottomY - minY);
        const c = clampToViewport(nx, ny);
        posX = c.x;
        posY = c.y;
        applyHostPos();
        triggerSkinFx();
        speakAction("dive", { isAuto });
        // After Dive_Out finishes, return to normal active idle (never auto-lock into Doll)
        playTimedClip("Dive_Out", {
          fade: 0.12,
          expr: "excited",
          vMode: "human",
          useFinished: true,
          next: () => goIdle(6500, 5500),
        });
      },
    });
  }

  // Skin-authentic TFT awakening sequence from resting Doll -> Human form
  function wakeFromDollThen(afterFn) {
    if (!mixer) return;
    const isCrystalRose = settings.skin === "crystal_rose";
    const roseClip = isCrystalRose ? findClip(/laughroseloop/i, "") : "";
    const laugh1 = roseClip || findClip(/^laugh0?1$/i, "");
    const laugh2 = findClip(/^laugh0?2$/i, "");
    speakAction("doll_wake");

    const popToHuman = () => {
      triggerSkinFx();
      playSnip();
      if (laugh2 && actions[laugh2]) {
        playTimedClip(laugh2, {
          fade: 0.08,
          expr: "excited",
          vMode: "doll_to_human",
          useFinished: true,
          hardStopPrev: true,
          next: afterFn,
        });
      } else {
        visualMode = "human";
        afterFn();
      }
    };

    if (laugh1 && actions[laugh1]) {
      triggerSkinFx();
      playTimedClip(laugh1, {
        fade: 0.1,
        expr: "happy_closed",
        vMode: roseClip ? "doll_wake_rose" : "doll_wake",
        useFinished: true,
        hardStopPrev: true,
        timeScale: roseClip ? 1.0 : 1.35,
        next: popToHuman,
      });
    } else {
      popToHuman();
    }
  }

  function executeRadialAction(actionId, fromDoll = false, isAuto = false) {
    if (!mixer) return;
    if (actionId === "interact") {
      playTimedClip(findClip(/^interact$/i), { expr: "playful", vMode: "human", useFinished: true });
      speakAction("interact", { isAuto });
      return;
    }
    if (actionId === "taunt") {
      playSnip();
      playTimedClip(findClip(/tuant/i, "Interact"), { expr: "wink_tongue", vMode: "human", useFinished: true });
      speakAction("interact");
      return;
    }
    if (actionId === "run") {
      const span = Math.min(320, Math.max(140, window.innerWidth * 0.26));
      const goRight = posX < window.innerWidth * 0.5;
      const chosen = pickRandomRunClip();
      if (fromDoll && !/^run0?1$/i.test(chosen)) {
        wakeFromDollThen(() => startWalk(posX + (goRight ? span : -span), true, chosen, isAuto));
      } else {
        if (fromDoll) triggerSkinFx();
        startWalk(posX + (goRight ? span : -span), true, chosen, isAuto);
      }
      return;
    }
    if (actionId === "death") {
      enterDollRest(0.16);
      return;
    }
    if (actionId === "derp") {
      playTimedClip("Idle_Base", {
        loop: THREE.LoopRepeat,
        fade: 0.16,
        duration: 2800,
        expr: "derp",
        vMode: "human",
      });
      speakAction("derp", { holdMs: 2800 });
      return;
    }
    if (actionId === "dance") {
      // Video-matched TFT dance sequence:
      // Dance_In (playful -> Eye_Scallion + shock burst -> happy laugh) -> Dance_Loop (releases Eye_Scallion into native Dance_Loop expressions + dance floor FX)
      speakAction("dance", { holdMs: 2800 });
      const danceIn = findClip(/^dance_in$/i, "");
      const danceLoop = findClip(/^dance_loop$/i);
      if (danceIn && actions[danceIn]) {
        playTimedClip(danceIn, {
          fade: 0.12,
          expr: "playful",
          vMode: "dance_in",
          useFinished: true,
          next: () => {
            playTimedClip(danceLoop, {
              loop: THREE.LoopRepeat,
              fade: 0.08,
              duration: 7540,
              expr: "normal",
              vMode: "dance_loop",
            });
          },
        });
      } else {
        playTimedClip(danceLoop, {
          loop: THREE.LoopRepeat,
          fade: 0.14,
          duration: 7540,
          expr: "normal",
          vMode: "dance_loop",
        });
      }
    }
  }

  function runRadialAction(actionId, isAuto = false) {
    if (actionId === "speech") {
      settings.speechEnabled = !settings.speechEnabled;
      chrome.storage.local.set({ speechEnabled: settings.speechEnabled });
      syncSpeechButtonState();
      if (!settings.speechEnabled) hideSpeech();
      return;
    }
    if (!mixer) return;
    if (state === "doll") {
      if (actionId === "death") return;
      if (actionId === "run") {
        executeRadialAction("run", true, isAuto);
        return;
      }
      wakeFromDollThen(() => executeRadialAction(actionId, false, isAuto));
      return;
    }
    executeRadialAction(actionId, false, isAuto);
  }

  function triggerQuickEmote() {
    if (!mixer) return;
    if (state === "doll") {
      wakeFromDollThen(() => goIdle(7500, 4500));
      return;
    }
    const hurtClip = findClip(/damage_?hurt/i, "Interact");
    playTimedClip(hurtClip, { fade: 0.12, expr: "surprised", vMode: "human", useFinished: true });
    playSnip();
    speakAction("interact");
  }

  function persistTimer(next) {
    timerState = T.normalizeTimer(next);
    chrome.storage.local.set({ timer: timerState });
    syncTimerUi(Date.now());
  }

  function playEmoteClip(candidates, holdMs, exprName) {
    if (!mixer || state === "drag" || state === "alarm" || state === "doll") return;
    const clipName = pickExistingClip(candidates);
    playTimedClip(clipName, { fade: 0.14, duration: holdMs || 0, expr: exprName });
  }

  function startAlarmVisuals(nowPerf) {
    state = "alarm";
    queuedStep = null;
    pendingFinishAction = null;
    visualMode = "human";
    walkTargetX = null;
    activeWalkClip = "";
    targetYaw = 0;
    soonSecondSnipAt = 0;
    syncDollButtonState();
    if (mixer) {
      const alarmClip = actions["Cast_Cycle"]
        ? "Cast_Cycle"
        : (actions["Cast_Animation"] ? "Cast_Animation" : "Interact");
      playClip(alarmClip, THREE.LoopRepeat, 0.12, true);
    }
    setExpression("excited", 0);
    if (speechPicker) speakAction("alarm", { holdMs: T.ALARM_MAX_MS });
    else showSpeech("Xoẹt! Hết giờ rồi, nghỉ tay thôi!", T.ALARM_MAX_MS);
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
    hideSpeech();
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
      playEmoteClip(["Greeting", "Interact", "Celebrate"], 2600, "excited");
      showSpeech(`Đã qua ${minutes} phút rồi, cố lên nhé!`, 3600);
    }
  }

  function syncTimerUi(nowEpoch = Date.now()) {
    if (!timerPillEl) return;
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

  function runAutoBehavior() {
    const roll = Math.random();
    if (roll < 0.40 && window.innerWidth > 480) {
      const step = (Math.random() < 0.5 ? -1 : 1) * (120 + Math.random() * 220);
      let tx = posX + step;
      if (tx < -STAGE_PAD + 20 || tx > window.innerWidth - PET_SIZE + STAGE_PAD - 20) tx = posX - step;
      startWalk(tx, false, "", true);
    } else if (roll < 0.68 && window.innerWidth > 360 && actions["Dive_In"] && actions["Dive_Out"]) {
      startDiveRelocate(true);
    } else if (roll < 0.84 && actions["Interact"]) {
      playTimedClip("Interact", { fade: 0.18, expr: "playful", vMode: "human", useFinished: true });
      speakAction("interact", { isAuto: true });
    } else {
      playTimedClip("Idle_Base", { loop: THREE.LoopRepeat, fade: 0.16, duration: 2800, expr: "derp", vMode: "human" });
      speakAction("derp", { holdMs: 2800, isAuto: true });
    }
  }

  function openMenu() {
    if (!menuEl) return;
    const half = PET_SIZE / 2;
    const padX = 114;
    const padTop = 136;
    const padBottom = 114;
    let dx = 0;
    let dy = 0;
    const cx = posX + half;
    const cy = posY + half;
    if (cx - padX < 8) dx = 8 - (cx - padX);
    else if (cx + padX > window.innerWidth - 8) dx = (window.innerWidth - 8) - (cx + padX);
    if (cy - padTop < 8) dy = 8 - (cy - padTop);
    else if (cy + padBottom > window.innerHeight - 8) dy = (window.innerHeight - 8) - (cy + padBottom);
    menuEl.style.setProperty("--radial-dx", `${Math.round(dx)}px`);
    menuEl.style.setProperty("--radial-dy", `${Math.round(dy)}px`);
    syncDollButtonState();
    syncSpeechButtonState();
    if (menuTooltipEl) menuTooltipEl.classList.remove("show");
    menuEl.classList.add("open");
  }

  function closeMenu() {
    if (!menuEl) return;
    menuEl.classList.remove("open");
    if (menuTooltipEl) menuTooltipEl.classList.remove("show");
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
    if (dt >= 12 && dt < 220 && dy >= 80 && dy < 1800 && state !== "drag" && state !== "doll" && now - lastScrollReactAt > 2400) {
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
    queuedStep = null;
    pendingFinishAction = null;
    visualMode = "human";
    walkTargetX = null;
    activeWalkClip = "";
    targetYaw = 0;
    if (mixer) {
      const dragClip = findClip(/damage_?hurt/i, "Dive_In");
      const act = playClip(dragClip, THREE.LoopRepeat, 0.12, false, 1.15);
      if (act) act.setEffectiveTimeScale(1.15);
    }
    setExpression("surprised", 0);
  }

  function buildShadowDom() {
    if (mountAbort) mountAbort.abort();
    mountAbort = new AbortController();
    const { signal } = mountAbort;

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
        position: relative;
        z-index: 1;
        display: block;
        width: ${PET_SIZE}px;
        height: ${PET_SIZE}px;
        pointer-events: none;
      }
      .stage.hibernated * {
        animation-play-state: paused !important;
      }
      .hit-zone {
        position: absolute;
        inset: 0;
        pointer-events: none;
        cursor: default;
        z-index: 3;
      }
      .hit-zone.hit-active {
        pointer-events: auto;
        cursor: grab;
      }
      .hit-zone.dragging {
        pointer-events: auto;
        cursor: grabbing;
      }

      /* Compact per-skin TFT dance environment (stays inside 288x288 stage, GPU compositor only) */
      .dance-env {
        position: absolute;
        left: 50%;
        bottom: 44px;
        width: 196px;
        height: 92px;
        transform: translateX(-50%) scale(0.55);
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.24s ease, transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
        z-index: 0;
      }
      .dance-env.show {
        opacity: 1;
        transform: translateX(-50%) scale(1);
      }
      .dance-floor-glow {
        position: absolute;
        inset: 10px 8px;
        border-radius: 50%;
        background: radial-gradient(ellipse at center, var(--gwen-accent-soft) 0%, transparent 72%);
        filter: blur(4px);
      }
      .stage[data-skin="crystal_rose"] .dance-floor-glow {
        background: radial-gradient(ellipse at center, rgba(251, 182, 206, 0.42) 0%, rgba(251, 191, 36, 0.22) 48%, transparent 74%);
      }
      .stage[data-skin="soul_fighter"] .dance-floor-glow {
        background: radial-gradient(ellipse at center, rgba(30, 27, 75, 0.56) 0%, rgba(168, 85, 247, 0.34) 50%, transparent 76%);
      }
      .stage[data-skin="cafe_cuties"] .dance-floor-glow {
        background: radial-gradient(ellipse at center, rgba(254, 240, 138, 0.35) 0%, rgba(96, 165, 250, 0.26) 45%, rgba(244, 114, 182, 0.18) 65%, transparent 78%);
      }
      .dance-swirl {
        position: absolute;
        inset: 0;
        transform: rotateX(62deg);
        transform-style: preserve-3d;
      }
      .dance-ring {
        position: absolute;
        inset: 4px;
        border-radius: 50%;
        border: 2.5px solid transparent;
        border-top-color: var(--gwen-accent);
        border-bottom-color: var(--gwen-accent2);
        filter: drop-shadow(0 0 8px var(--gwen-glow));
        animation: gwenDanceSpin 1.9s linear infinite;
      }
      .dance-ring.inner {
        inset: 22px;
        border-width: 2px;
        border-left-color: var(--gwen-accent2);
        border-right-color: var(--gwen-accent);
        opacity: 0.85;
        animation: gwenDanceSpinRev 1.45s linear infinite;
      }
      .stage[data-skin="soul_fighter"] .dance-ring {
        border-width: 3.5px;
        border-top-color: #1e1b4b;
        border-right-color: #22d3ee;
        border-bottom-color: #a855f7;
      }
      .stage[data-skin="cafe_cuties"] .dance-ring.inner {
        border-top-color: #fde047;
        border-bottom-color: #f472b6;
      }
      @keyframes gwenDanceSpin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }
      @keyframes gwenDanceSpinRev {
        from { transform: rotate(360deg); }
        to { transform: rotate(0deg); }
      }

      /* Comic 3-spike shock crown above head during Dance_In Eye_Scallion beat */
      .dance-shock {
        position: absolute;
        left: 52%;
        top: 32px;
        width: 58px;
        height: 44px;
        transform: translateX(-50%) scale(0.35) translateY(12px);
        opacity: 0;
        pointer-events: none;
        z-index: 2;
        transition: opacity 0.12s ease, transform 0.16s cubic-bezier(0.34, 1.56, 0.64, 1);
      }
      .dance-shock.show {
        opacity: 1;
        transform: translateX(-50%) scale(1) translateY(0);
        animation: gwenShockPop 0.34s ease-in-out infinite alternate;
      }
      .dance-shock svg {
        width: 100%;
        height: 100%;
        fill: var(--gwen-shock, #facc15);
        stroke: var(--gwen-accent, #38bdf8);
        stroke-width: 1.4;
        filter: drop-shadow(0 0 8px var(--gwen-glow));
      }
      @keyframes gwenShockPop {
        from { transform: translateX(-50%) scale(0.95) rotate(-4deg); }
        to { transform: translateX(-50%) scale(1.07) rotate(4deg); }
      }

      /* Floating dance particles (mist sparks / rose petals / comic slashes / cafe stars) */
      .dance-motes {
        position: absolute;
        inset: 0;
        pointer-events: none;
        opacity: 0;
        transition: opacity 0.22s ease;
        z-index: 2;
      }
      .dance-motes.show { opacity: 1; }
      .dance-mote {
        position: absolute;
        left: var(--mx);
        bottom: var(--my);
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--gwen-accent);
        box-shadow: 0 0 8px var(--gwen-glow);
        animation: gwenMoteFloat 1.65s ease-in-out infinite;
        animation-delay: var(--md);
      }
      .stage[data-skin="crystal_rose"] .dance-mote {
        width: 10px;
        height: 6px;
        border-radius: 70% 30% 70% 30%;
        background: linear-gradient(135deg, #fb7185, #fbcfe8);
      }
      .stage[data-skin="soul_fighter"] .dance-mote {
        width: 12px;
        height: 3px;
        border-radius: 999px;
        background: linear-gradient(90deg, #a855f7, #22d3ee);
      }
      .stage[data-skin="cafe_cuties"] .dance-mote {
        width: 8px;
        height: 8px;
        border-radius: 2px;
        background: linear-gradient(135deg, #fde047, #f472b6);
      }
      @keyframes gwenMoteFloat {
        0% { opacity: 0; transform: translateY(10px) scale(0.5) rotate(0deg); }
        35% { opacity: 0.92; }
        100% { opacity: 0; transform: translateY(-54px) scale(1.05) rotate(135deg); }
      }

      /* Skin-themed TFT transformation burst (GPU transform/opacity only, zero idle cost) */
      .skin-fx {
        position: absolute;
        left: 50%;
        top: 56%;
        width: 132px;
        height: 132px;
        border-radius: 50%;
        transform: translate(-50%, -50%) scale(0.35);
        pointer-events: none;
        opacity: 0;
        border: 2px solid var(--gwen-accent, #38bdf8);
        box-shadow:
          0 0 26px var(--gwen-glow, rgba(56, 189, 248, 0.45)),
          inset 0 0 20px var(--gwen-accent-soft, rgba(56, 189, 248, 0.25));
        background: radial-gradient(circle, var(--gwen-accent-soft, rgba(56, 189, 248, 0.22)) 0%, transparent 68%);
        z-index: 2;
      }
      .skin-fx::after {
        content: "";
        position: absolute;
        inset: -8px;
        border-radius: 50%;
        border: 1.5px dashed var(--gwen-accent2, #818cf8);
        opacity: 0.85;
      }
      .skin-fx.burst {
        animation: gwenSkinBurst 0.56s cubic-bezier(0.22, 1, 0.36, 1) forwards;
      }
      @keyframes gwenSkinBurst {
        0% { opacity: 0.95; transform: translate(-50%, -50%) scale(0.35) rotate(0deg); }
        60% { opacity: 0.72; transform: translate(-50%, -50%) scale(1.06) rotate(45deg); }
        100% { opacity: 0; transform: translate(-50%, -50%) scale(1.32) rotate(90deg); }
      }

      .speech-bubble {
        position: absolute;
        left: 50%;
        top: 10px;
        width: max-content;
        max-width: 210px;
        padding: 6px 11px;
        border-radius: 13px;
        background: var(--gwen-bg, rgba(15, 23, 42, 0.92));
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        border: 1px solid var(--gwen-border, rgba(125, 211, 252, 0.56));
        box-shadow: 0 8px 20px rgba(2, 6, 23, 0.55), 0 0 14px var(--gwen-glow, rgba(56, 189, 248, 0.25));
        color: #f8fafc;
        font-size: 11.5px;
        font-weight: 600;
        line-height: 1.32;
        text-align: center;
        white-space: normal;
        pointer-events: none;
        opacity: 0;
        transform: translate(-50%, 6px) scale(0.9);
        transition: opacity 0.16s ease, transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
        z-index: 4;
      }
      .speech-bubble::after {
        content: "";
        position: absolute;
        left: 50%;
        bottom: -5px;
        width: 8px;
        height: 8px;
        background: var(--gwen-bg, rgba(15, 23, 42, 0.92));
        border-right: 1px solid var(--gwen-border, rgba(125, 211, 252, 0.56));
        border-bottom: 1px solid var(--gwen-border, rgba(125, 211, 252, 0.56));
        transform: translateX(-50%) rotate(45deg);
      }
      .speech-bubble.show {
        opacity: 1;
        transform: translate(-50%, 0) scale(1);
      }

      /* Compact frosted-glass cyan timer mini widget */
      .timer-pill {
        position: absolute;
        left: 50%;
        bottom: 24px;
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

      /* TFT-style radial menu themed per active skin */
      .radial-menu {
        position: absolute;
        left: 50%;
        top: 50%;
        width: 0;
        height: 0;
        transform: translate(var(--radial-dx, 0px), var(--radial-dy, 0px));
        pointer-events: none;
        z-index: 5;
      }
      .radial-ring {
        position: absolute;
        left: 0;
        top: 0;
        width: 170px;
        height: 170px;
        border-radius: 50%;
        border: 1.5px solid var(--gwen-ring, rgba(56, 189, 248, 0.34));
        box-shadow: 0 0 24px var(--gwen-glow, rgba(56, 189, 248, 0.32)), inset 0 0 18px var(--gwen-accent-soft, rgba(56, 189, 248, 0.16));
        opacity: 0;
        transform: translate(-50%, -50%) scale(0.72);
        transition: opacity 0.18s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
        pointer-events: none;
      }
      .radial-menu.open .radial-ring {
        opacity: 1;
        transform: translate(-50%, -50%) scale(1);
      }
      .radial-slot {
        all: unset;
        box-sizing: border-box;
        position: absolute;
        left: 0;
        top: 0;
        width: 44px;
        height: 44px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--gwen-bg, rgba(11, 18, 34, 0.74));
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        border: 1.5px solid var(--gwen-border, rgba(125, 211, 252, 0.62));
        box-shadow: 0 6px 16px rgba(2, 6, 23, 0.55), 0 0 12px var(--gwen-glow, rgba(56, 189, 248, 0.3));
        color: #f8fafc;
        cursor: pointer;
        pointer-events: none;
        opacity: 0;
        transform: translate(-50%, -50%) scale(0.45);
        transition:
          opacity 0.16s ease,
          transform 0.22s cubic-bezier(0.22, 1, 0.36, 1),
          background 0.14s ease,
          border-color 0.14s ease,
          box-shadow 0.14s ease;
      }
      .radial-menu.open .radial-slot {
        pointer-events: auto;
        opacity: 1;
        transform: translate(calc(-50% + var(--sx)), calc(-50% + var(--sy))) scale(1);
      }
      .radial-menu.open .radial-slot:hover,
      .radial-menu.open .radial-slot:focus-visible {
        background: var(--gwen-accent-soft, rgba(56, 189, 248, 0.26));
        border-color: var(--gwen-accent, #38bdf8);
        box-shadow: 0 8px 20px rgba(2, 6, 23, 0.62), 0 0 18px var(--gwen-glow, rgba(56, 189, 248, 0.5));
        transform: translate(calc(-50% + var(--sx)), calc(-50% + var(--sy))) scale(1.13);
      }
      .radial-menu.open .radial-slot:active {
        transform: translate(calc(-50% + var(--sx)), calc(-50% + var(--sy))) scale(0.96);
      }
      .radial-slot.active {
        background: var(--gwen-accent-soft, rgba(56, 189, 248, 0.26));
        border-color: var(--gwen-accent, #38bdf8);
      }
      .radial-slot svg {
        width: 20px;
        height: 20px;
        stroke: currentColor;
        fill: none;
        stroke-width: 1.85;
        stroke-linecap: round;
        stroke-linejoin: round;
        opacity: 0.92;
        filter: drop-shadow(0 0 5px var(--gwen-glow, rgba(56, 189, 248, 0.45)));
      }
      .radial-tooltip {
        position: absolute;
        left: 0;
        top: -124px;
        padding: 4px 10px;
        border-radius: 999px;
        background: var(--gwen-bg, rgba(11, 18, 34, 0.88));
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        border: 1px solid var(--gwen-border, rgba(125, 211, 252, 0.55));
        box-shadow: 0 6px 16px rgba(2, 6, 23, 0.55);
        color: #f8fafc;
        font-size: 11px;
        font-weight: 600;
        white-space: nowrap;
        pointer-events: none;
        opacity: 0;
        transform: translate(-50%, 4px) scale(0.94);
        transition: opacity 0.14s ease, transform 0.14s ease;
      }
      .radial-tooltip.show {
        opacity: 1;
        transform: translate(-50%, 0) scale(1);
      }
    `;

    stageEl = document.createElement("div");
    stageEl.className = "stage";
    applySkinTheme(settings.skin);

    const hitZone = document.createElement("div");
    hitZone.className = "hit-zone";

    menuEl = document.createElement("div");
    menuEl.className = "radial-menu";
    menuEl.setAttribute("role", "menu");
    menuEl.setAttribute("aria-label", "Hành động Gwen");

    const ringEl = document.createElement("div");
    ringEl.className = "radial-ring";

    menuTooltipEl = document.createElement("div");
    menuTooltipEl.className = "radial-tooltip";

    radialBtnById = {};
    const radius = 84;
    const svgNs = "http://www.w3.org/2000/svg";
    RADIAL_ACTIONS.forEach((item, idx) => {
      const deg = -90 + idx * (360 / RADIAL_ACTIONS.length);
      const rad = (deg * Math.PI) / 180;
      const sx = Math.round(Math.cos(rad) * radius);
      const sy = Math.round(Math.sin(rad) * radius);

      const btn = document.createElement("button");
      btn.className = "radial-slot";
      btn.type = "button";
      btn.setAttribute("role", "menuitem");
      btn.setAttribute("aria-label", item.label);
      btn.style.setProperty("--sx", `${sx}px`);
      btn.style.setProperty("--sy", `${sy}px`);

      const svg = document.createElementNS(svgNs, "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      svg.innerHTML = item.svg;
      btn.appendChild(svg);

      const showTip = () => {
        if (!menuTooltipEl) return;
        menuTooltipEl.textContent = btn.dataset.label || item.label;
        menuTooltipEl.classList.add("show");
      };
      const hideTip = () => {
        if (menuTooltipEl) menuTooltipEl.classList.remove("show");
      };
      btn.addEventListener("pointerenter", showTip);
      btn.addEventListener("focus", showTip);
      btn.addEventListener("pointerleave", hideTip);
      btn.addEventListener("blur", hideTip);
      btn.addEventListener("pointerdown", (e) => e.stopPropagation());
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeMenu();
        runRadialAction(item.id);
      });

      radialBtnById[item.id] = btn;
      menuEl.appendChild(btn);
    });
    menuEl.prepend(ringEl);
    menuEl.appendChild(menuTooltipEl);
    syncSpeechButtonState();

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

    fxEl = document.createElement("div");
    fxEl.className = "skin-fx";

    danceEnvEl = document.createElement("div");
    danceEnvEl.className = "dance-env";
    danceEnvEl.innerHTML = '<div class="dance-floor-glow"></div><div class="dance-swirl"><div class="dance-ring"></div><div class="dance-ring inner"></div></div>';

    danceShockEl = document.createElement("div");
    danceShockEl.className = "dance-shock";
    danceShockEl.innerHTML = '<svg viewBox="0 0 64 48" aria-hidden="true"><path d="M12 42 L4 14 L22 25 L32 4 L42 25 L60 14 L52 42 Z"/></svg>';

    danceMotesEl = document.createElement("div");
    danceMotesEl.className = "dance-motes";
    const motePos = [
      ["16%", "28%", "0s"],
      ["82%", "32%", "0.28s"],
      ["24%", "54%", "0.56s"],
      ["76%", "56%", "0.84s"],
      ["34%", "24%", "1.12s"],
      ["68%", "26%", "1.36s"],
    ];
    for (const [mx, my, md] of motePos) {
      const m = document.createElement("span");
      m.className = "dance-mote";
      m.style.setProperty("--mx", mx);
      m.style.setProperty("--my", my);
      m.style.setProperty("--md", md);
      danceMotesEl.appendChild(m);
    }

    speechEl = document.createElement("div");
    speechEl.className = "speech-bubble";

    stageEl.append(danceEnvEl, hitZone, fxEl, danceShockEl, danceMotesEl, speechEl, timerPillEl, menuEl);
    shadow.append(style, stageEl);
    (document.body || document.documentElement).appendChild(hostEl);
    syncTimerUi(Date.now());

    // Drag & Drop + Left-click + Right-click radial menu with model-hugging raycast hit-test
    let dragging = false;
    let dragFromDoll = false;
    let activePointerId = null;
    let moved = false;
    let lastDizzyAt = 0;
    let downX = 0, downY = 0;
    let origX = 0, origY = 0;
    let prevMoveX = 0, prevMoveAt = 0;
    let lastShakeDir = 0;
    const shakeFlips = [];
    let hitActive = false;
    let wasInsideStage = false;
    let lastRaycastAt = 0;
    let lastRayX = -9999;
    let lastRayY = -9999;

    function setHitActive(next) {
      if (hitActive === next) return;
      hitActive = next;
      hitZone.classList.toggle("hit-active", next);
    }

    resetHitZoneFn = () => {
      wasInsideStage = false;
      setHitActive(false);
    };

    function isOverPetUi(e) {
      const path = e.composedPath ? e.composedPath() : [];
      return path.includes(menuEl) || path.includes(timerPillEl);
    }

    function beginDragOrClick(e) {
      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      dragFromDoll = state === "doll";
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
    }

    function toggleContextMenu(e) {
      e.preventDefault();
      e.stopPropagation();
      if (menuEl.classList.contains("open")) closeMenu();
      else openMenu();
    }

    hitZone.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      if (!hitTestModel(e.clientX, e.clientY)) {
        setHitActive(false);
        return;
      }
      beginDragOrClick(e);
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
        if (!dragFromDoll) startDragVisuals();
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

        if (!dragFromDoll && Math.abs(stepDx) >= 7) {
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
      const wasDoll = dragFromDoll;
      dragging = false;
      dragFromDoll = false;
      activePointerId = null;
      dragTiltTarget = 0;
      hitZone.classList.remove("dragging");
      if (pid != null) {
        try {
          if (hitZone.hasPointerCapture(pid)) hitZone.releasePointerCapture(pid);
        } catch {}
      }
      if (cancelled || !e || e.clientX == null || !isInsideStage(e.clientX, e.clientY)) {
        setHitActive(false);
      }
      if (cancelled) {
        if (moved && !wasDoll) {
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
      } else if (wasDoll) {
        // Keep doll-locked state when dragged to a new position
        return;
      } else if (mixer) {
        const landClip = actions["Idle_In"] ? "Idle_In" : "Dive_Out";
        const act = playTimedClip(landClip, { fade: 0.14 });
        const dur = act ? Math.min(2600, Math.max(950, act.getClip().duration * 1000)) : 1200;
        const dropExpr = posY < window.innerHeight - PET_SIZE - 6 ? "wink_tongue" : "happy_closed";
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
      if (!hitTestModel(e.clientX, e.clientY)) {
        setHitActive(false);
        return;
      }
      toggleContextMenu(e);
    });

    window.addEventListener("pointermove", (e) => {
      if (dragging || document.hidden) return;
      if (!isInsideStage(e.clientX, e.clientY)) {
        wasInsideStage = false;
        setHitActive(false);
        return;
      }
      const now = performance.now();
      if (wasInsideStage && (now - lastRaycastAt < 40 || Math.hypot(e.clientX - lastRayX, e.clientY - lastRayY) < 2)) {
        return;
      }
      wasInsideStage = true;
      lastRaycastAt = now;
      lastRayX = e.clientX;
      lastRayY = e.clientY;
      setHitActive(hitTestModel(e.clientX, e.clientY));
    }, { passive: true, signal });

    window.addEventListener("pointerdown", (e) => {
      if (dragging || hitActive || e.button !== 0) return;
      if (!isInsideStage(e.clientX, e.clientY) || isOverPetUi(e)) return;
      if (hitTestModel(e.clientX, e.clientY)) {
        setHitActive(true);
        beginDragOrClick(e);
      }
    }, { capture: true, signal });

    window.addEventListener("contextmenu", (e) => {
      if (dragging || hitActive) return;
      if (!isInsideStage(e.clientX, e.clientY) || isOverPetUi(e)) return;
      if (hitTestModel(e.clientX, e.clientY)) {
        setHitActive(true);
        toggleContextMenu(e);
      }
    }, { capture: true, signal });

    document.addEventListener("pointerdown", onDocPointerDown, { capture: true, signal });
    document.addEventListener("keydown", onDocKeyDown, { capture: true, signal });
    window.addEventListener("resize", onWindowResize, { signal });
    window.addEventListener("scroll", onWindowScroll, { passive: true, signal });
    window.addEventListener("blur", cancelDragFn, { signal });
    return stageEl;
  }

  function disposeObject3D(root) {
    if (!root) return;
    root.traverse((obj) => {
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

  function textureHasRealAlpha(img, cache, matName) {
    if (!img) return false;
    if (cache.has(img)) return cache.get(img);
    let hasAlpha = false;
    try {
      const w = Math.min(64, img.width || 64);
      const h = Math.min(64, img.height || 64);
      const cvs = document.createElement("canvas");
      cvs.width = w;
      cvs.height = h;
      const ctx = cvs.getContext("2d", { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        for (let i = 3; i < data.length; i += 4) {
          if (data[i] < 245) {
            hasAlpha = true;
            break;
          }
        }
      }
    } catch {
      hasAlpha = /eye|mouth|sleeve|vfx/i.test(matName || "");
    }
    cache.set(img, hasAlpha);
    return hasAlpha;
  }

  function classifySkinnedMesh(mesh) {
    const matName = mesh.material?.name || "";
    if (/^doll/i.test(matName)) return "doll";
    if (/^arms$/i.test(matName)) return "arms";
    if (/^flower$/i.test(matName)) return "flower";
    if (/^scissors/i.test(matName)) return "scissors";
    const geo = mesh.geometry;
    const bones = mesh.skeleton?.bones;
    const jAttr = geo?.attributes?.joints_0 || geo?.attributes?.skinIndex;
    if (bones && jAttr) {
      const idx = geo.index;
      const count = idx ? idx.count : jAttr.count;
      const step = Math.max(1, Math.floor(count / 240));
      let dollHits = 0;
      let scisHits = 0;
      let samples = 0;
      for (let i = 0; i < count; i += step) {
        const vi = idx ? idx.getX(i) : i;
        const bname = bones[jAttr.getX(vi)]?.name || "";
        if (bname.startsWith("Doll_")) dollHits++;
        else if (bname.startsWith("Scissors_")) scisHits++;
        samples++;
      }
      if (samples > 0 && dollHits / samples > 0.5) return "doll";
      if (samples > 0 && scisHits / samples > 0.5) return "scissors";
    }
    return "human";
  }

  function computeIndexedBounds(root) {
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    root.updateMatrixWorld(true);
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.visible) return;
      const geo = obj.geometry;
      const pos = geo?.attributes?.position;
      if (!pos) return;
      const idx = geo.index;
      if (idx) {
        for (let i = 0; i < idx.count; i++) {
          v.fromBufferAttribute(pos, idx.getX(i)).applyMatrix4(obj.matrixWorld);
          box.expandByPoint(v);
        }
      } else {
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
          box.expandByPoint(v);
        }
      }
    });
    return box;
  }

  function prepareSkinModel(root, skin, seq) {
    const alphaCache = new Map();
    const maxAniso = renderer ? Math.min(4, renderer.capabilities.getMaxAnisotropy()) : 1;
    const rig = {
      humanMeshes: [],
      dollMeshes: [],
      scissorsMeshes: [],
      armsMeshes: [],
      flowerMeshes: [],
      hitMeshes: [],
      eyeMeshes: {},
      mouthMeshes: {},
      hasDualMeshes: false,
    };

    root.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = false;
      obj.receiveShadow = false;

      const mat = obj.material;
      const name = mat?.name || "";
      // Permanently hide untextured VFX placeholders, stage domes, smear streaks, and Car prop
      if (!mat || !mat.map || /^(env_|smears|car$|metal$|smoke|tongue$)/i.test(name)) {
        obj.visible = false;
        return;
      }

      if (typeof mat.userData?.renderOrder === "number") {
        obj.renderOrder = mat.userData.renderOrder;
      }

      const eyeMatch = /^eye_.*?(base|smile|playful|surprise|tongue|love|scallion)$/i.exec(name);
      const mouthMatch = /^mouth_.*?(base|smile|playful|surprise)$/i.exec(name);
      const isFinisherFace = /finisher/i.test(name);
      const isExtraExpr = /^(eye_|mouth_)/i.test(name) && (isFinisherFace || (!eyeMatch && !mouthMatch));
      if (isExtraExpr) {
        obj.visible = false;
        return;
      }

      const isFaceOverlay = Boolean(eyeMatch || mouthMatch);
      const hasAlpha = textureHasRealAlpha(mat.map.image, alphaCache, name);

      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = maxAniso;
      mat.map.needsUpdate = true;

      if (hasAlpha) {
        mat.transparent = true;
        mat.depthWrite = false;
        mat.depthTest = true;
      } else {
        // Solid textures exported as BLEND by Khada must write depth to prevent Face/Hair bleed-through
        mat.transparent = false;
        mat.depthWrite = true;
        mat.depthTest = true;
        mat.alphaTest = 0;
      }
      if (isFaceOverlay) {
        obj.renderOrder = eyeMatch ? 10 : 11;
        mat.polygonOffset = true;
        mat.polygonOffsetFactor = -2;
        mat.polygonOffsetUnits = -2;
      }
      mat.needsUpdate = true;

      if (eyeMatch) {
        rig.eyeMeshes[eyeMatch[1].toLowerCase()] = obj;
        return;
      }
      if (mouthMatch) {
        rig.mouthMeshes[mouthMatch[1].toLowerCase()] = obj;
        return;
      }

      const role = classifySkinnedMesh(obj);
      if (role === "doll") rig.dollMeshes.push(obj);
      else if (role === "scissors") rig.scissorsMeshes.push(obj);
      else if (role === "arms") rig.armsMeshes.push(obj);
      else if (role === "flower") rig.flowerMeshes.push(obj);
      else rig.humanMeshes.push(obj);
    });

    rig.hasDualMeshes = rig.dollMeshes.length > 0 && rig.humanMeshes.length > 0;
    rig.hitMeshes = [
      ...rig.humanMeshes,
      ...rig.dollMeshes,
      ...rig.scissorsMeshes,
      ...rig.armsMeshes,
      ...rig.flowerMeshes,
    ].filter((m) => !/vfx/i.test(m.material?.name || ""));
    for (const m of rig.hitMeshes) {
      // SkinnedMesh.raycast tests bind-pose boundingSphere/Box; disable culling so animated poses stay hittable
      m.frustumCulled = false;
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
      m.boundingBox = null;
    }
    const baseEye = rig.eyeMeshes.base;
    if (baseEye && skin?.derpTex && baseEye.parent) {
      const derpMesh = baseEye.clone();
      if (baseEye.isSkinnedMesh && baseEye.skeleton) {
        derpMesh.bind(baseEye.skeleton, baseEye.bindMatrix);
      }
      const derpMat = baseEye.material.clone();
      derpMat.needsUpdate = true;
      derpMesh.material = derpMat;
      derpMesh.visible = false;
      baseEye.parent.add(derpMesh);
      rig.eyeMeshes.derp = derpMesh;

      new THREE.TextureLoader().load(chrome.runtime.getURL(skin.derpTex), (tex) => {
        if (seq !== skinLoadSeq || !modelRoot || modelRoot !== root) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = false;
        tex.anisotropy = maxAniso;
        tex.needsUpdate = true;
        derpMat.map = tex;
        derpMat.needsUpdate = true;
      });
    }
    skinRig = rig;
    visualMode = "human";
    currentExpr = "normal";
    updateModelParts();
  }

  function updateModelParts() {
    if (!modelRoot) return;
    let showDoll = false;
    let showScissors = true;
    let showArms = false;
    let showFlower = false;

    if (visualMode === "doll_enter") {
      showDoll = skinRig.hasDualMeshes && (!currentAction || currentAction.time >= 0.68);
      if (showDoll && !deathSwapBurstDone) {
        deathSwapBurstDone = true;
        triggerSkinFx();
      }
    } else if (visualMode === "doll_run" || visualMode === "doll_wake") {
      showDoll = skinRig.hasDualMeshes;
    } else if (visualMode === "doll_wake_rose") {
      showDoll = skinRig.hasDualMeshes;
      showScissors = false;
      showFlower = skinRig.flowerMeshes.length > 0;
    } else if (visualMode === "dance_in" || visualMode === "dance_loop") {
      showDoll = false;
      showScissors = false;
      showArms = skinRig.armsMeshes.length > 0;
    }

    const showHuman = !showDoll;
    for (const m of skinRig.humanMeshes) m.visible = showHuman;
    for (const m of skinRig.dollMeshes) m.visible = showDoll;
    for (const m of skinRig.scissorsMeshes) m.visible = showScissors;
    for (const m of skinRig.armsMeshes) m.visible = showArms;
    for (const m of skinRig.flowerMeshes) m.visible = showFlower;

    let preset = FACE_PRESETS[currentExpr] || FACE_PRESETS.normal;
    let showShock = false;
    let showDanceEnv = false;

    if (visualMode === "dance_in") {
      const t = currentAction ? currentAction.time : 0;
      if (t < 1.1) {
        preset = { eye: "playful", mouth: "playful" };
      } else if (t < 1.98) {
        preset = { eye: "scallion", mouth: "surprise" };
        showShock = true;
      } else {
        preset = { eye: "smile", mouth: "smile" };
        showDanceEnv = true;
      }
    } else if (visualMode === "dance_loop") {
      showDanceEnv = true;
      const dur = currentAction ? currentAction.getClip().duration : 3.77;
      const lt = currentAction && dur > 0 ? (currentAction.time % dur) : 0;
      if (lt < 0.48) {
        preset = { eye: "smile", mouth: "smile" };
      } else if (lt < 2.75) {
        preset = { eye: "base", mouth: "smile" };
      } else {
        preset = { eye: "base", mouth: "playful" };
      }
    }

    if (danceShockEl) danceShockEl.classList.toggle("show", showShock);
    if (danceEnvEl) danceEnvEl.classList.toggle("show", showDanceEnv);
    if (danceMotesEl) danceMotesEl.classList.toggle("show", showDanceEnv);

    const activeEye = skinRig.eyeMeshes[preset.eye] || skinRig.eyeMeshes.base || null;
    const activeMouth = skinRig.mouthMeshes[preset.mouth] || skinRig.mouthMeshes.base || null;
    for (const m of Object.values(skinRig.eyeMeshes)) m.visible = showHuman && m === activeEye;
    for (const m of Object.values(skinRig.mouthMeshes)) m.visible = showHuman && m === activeMouth;
  }

  async function loadSkinModel(skinId) {
    if (!scene || !camera || !petPivot) return;
    const seq = ++skinLoadSeq;
    const skin = getSkin(skinId);
    applySkinTheme(skin.id);

    let buffer;
    try {
      const url = chrome.runtime.getURL(skin.glb);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${skin.glb}`);
      buffer = await res.arrayBuffer();
    } catch (err) {
      console.warn("[Gwen Chrome Pet] Failed to fetch skin:", skin.id, err);
      return;
    }
    if (seq !== skinLoadSeq || !settings.enabled || !scene || !petPivot) return;

    const loader = new GLTFLoader();
    await new Promise((resolve) => {
      loader.parse(
        buffer,
        "",
        (gltf) => {
          if (seq !== skinLoadSeq || !settings.enabled || !scene || !petPivot) {
            disposeObject3D(gltf.scene);
            resolve();
            return;
          }
          if (mixer) {
            mixer.stopAllAction();
            mixer = null;
          }
          if (modelRoot) {
            petPivot.remove(modelRoot);
            disposeObject3D(modelRoot);
            modelRoot = null;
          }
          currentAction = null;
          pendingFinishAction = null;
          actions = {};
          queuedStep = null;

          modelRoot = gltf.scene;
          prepareSkinModel(modelRoot, skin, seq);

          // Compute bounds strictly from visible indexed triangles (ignores unindexed Env verts in Soul Fighter)
          let box = computeIndexedBounds(modelRoot);
          if (box.isEmpty()) box = new THREE.Box3().setFromObject(modelRoot);
          const sz = box.getSize(new THREE.Vector3());
          const scale = 1.65 / Math.max(sz.y, 0.001);
          modelRoot.scale.setScalar(scale);
          box = computeIndexedBounds(modelRoot);
          if (box.isEmpty()) box = new THREE.Box3().setFromObject(modelRoot);
          const center = box.getCenter(new THREE.Vector3());
          modelRoot.position.set(-center.x, -box.min.y, -center.z);
          petPivot.rotation.set(0, 0, 0);
          petPivot.add(modelRoot);

          // Keep uniform slightly downward-pitched TFT/Khada camera aimed at model chest/face
          const normH = Math.max(0.5, box.max.y - box.min.y);
          camera.position.set(0, normH * 0.48 + 2.25, 4.82);
          camera.lookAt(0, normH * 0.48, 0);

          mixer = new THREE.AnimationMixer(modelRoot);
          mixer.addEventListener("finished", (e) => {
            if (!pendingFinishAction || e.action !== pendingFinishAction) return;
            pendingFinishAction = null;
            if (state !== "emote") return;
            const fn = queuedStep;
            queuedStep = null;
            if (fn) fn();
            else goIdle();
          });
          for (const clip of gltf.animations) {
            actions[clip.name] = mixer.clipAction(clip);
          }

          if (state === "drag") {
            startDragVisuals();
          } else if (timerState.status === "alarm") {
            startAlarmVisuals(performance.now());
          } else {
            enterSpawnDoll();
          }
          resolve();
        },
        (err) => {
          console.warn("[Gwen Chrome Pet] GLTFLoader parse failed:", skin.id, err);
          resolve();
        },
      );
    });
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
      camera.position.set(0, 3.04, 4.82);
      camera.lookAt(0, 0.79, 0);

      scene.add(new THREE.AmbientLight(0xffffff, 0.95));
      scene.add(new THREE.HemisphereLight(0xf0f9ff, 0x3b4d71, 1.35));
      const dirLight = new THREE.DirectionalLight(0xffffff, 1.15);
      dirLight.position.set(2.5, 4.0, 3.5);
      scene.add(dirLight);

      petPivot = new THREE.Group();
      scene.add(petPivot);

      await loadSkinModel(settings.skin);
      if (!settings.enabled || !renderer) {
        destroyPet();
        return;
      }

      let lastFrame = 0;
      const tick = (now) => {
        if (!renderer) return;
        rafId = requestAnimationFrame(tick);
        if (document.hidden || now - lastFrame < FPS_INTERVAL) return;
        const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.1) : 1 / 30;
        lastFrame = now;

        if (exprHideAt < Infinity && now >= exprHideAt) {
          exprHideAt = Infinity;
          currentExpr = "normal";
          updateModelParts();
        }
        if (speechEl && speechHideAt < Infinity && now >= speechHideAt) {
          hideSpeech();
        }

        if ((state === "drag" || state === "doll") && now - lastMoveAt > 45) {
          dragTiltTarget *= Math.exp(-dt * 14);
        }

        if (mixer) {
          mixer.update(dt);
          updateModelParts();
        }
        if (petPivot) {
          petPivot.rotation.y += (targetYaw - petPivot.rotation.y) * Math.min(1, dt * 8);
          petPivot.rotation.z += (dragTiltTarget - petPivot.rotation.z) * Math.min(1, dt * 11);
        }

        if (mixer) {
          if (state === "walk" && walkTargetX !== null) {
            const diff = walkTargetX - posX;
            const step = Math.sign(diff) * Math.min(Math.abs(diff), walkSpeed * dt);
            posX += step;
            applyHostPos();
            if (Math.abs(walkTargetX - posX) <= 3) {
              const wasDollRun = /^run0?1$/i.test(activeWalkClip);
              const dollIdleIn = wasDollRun ? findClip(/doll_idlein/i, "") : "";
              if (wasDollRun && dollIdleIn && actions[dollIdleIn]) {
                triggerSkinFx();
                playTimedClip(dollIdleIn, { fade: 0.12, expr: "excited", vMode: "doll_to_human", useFinished: true });
              } else {
                goIdle();
              }
            }
          } else if (state === "emote" && !pendingFinishAction && now >= stateEndAt) {
            if (queuedStep) {
              const fn = queuedStep;
              queuedStep = null;
              fn();
            } else {
              goIdle();
            }
          } else if (state === "idle" && now >= nextAutoAt) {
            runAutoBehavior();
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
    if (resetHitZoneFn) {
      resetHitZoneFn();
      resetHitZoneFn = null;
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

    skinLoadSeq++;
    queuedStep = null;
    pendingFinishAction = null;
    visualMode = "human";
    activeWalkClip = "";
    deathSwapBurstDone = false;
    skinRig = {
      humanMeshes: [],
      dollMeshes: [],
      scissorsMeshes: [],
      armsMeshes: [],
      flowerMeshes: [],
      hitMeshes: [],
      eyeMeshes: {},
      mouthMeshes: {},
      hasDualMeshes: false,
    };
    if (scene) disposeObject3D(scene);
    if (renderer) {
      renderer.dispose();
      try { renderer.forceContextLoss(); } catch {}
    }
    if (hostEl) hostEl.remove();

    hostEl = null;
    stageEl = null;
    shadow = null;
    menuEl = null;
    menuTooltipEl = null;
    radialBtnById = {};
    timerPillEl = null;
    timerPillIconEl = null;
    timerPillTextEl = null;
    timerPillPauseBtn = null;
    timerPillStopBtn = null;
    timerPillExpanded = false;
    lastPillText = "";
    if (alarmOwner === TAB_ID) {
      alarmOwner = null;
      chrome.storage.local.set({ alarmOwner: null });
    }
    fxEl = null;
    danceEnvEl = null;
    danceShockEl = null;
    danceMotesEl = null;
    speechEl = null;
    exprHideAt = Infinity;
    speechHideAt = Infinity;
    dragTiltTarget = 0;
    renderer = null;
    scene = null;
    camera = null;
    mixer = null;
    petPivot = null;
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
    if (!mixer || state === "drag" || state === "alarm" || state === "doll") return;
    const now = performance.now();
    if (eventKind === "created") {
      runRadialAction("interact");
      return;
    }
    // On tab switch: gentle cooldown + 45% chance to wave or trot
    if (now - lastTabReactAt < 12000 || Math.random() > 0.45) return;
    lastTabReactAt = now;
    if (Math.random() < 0.65) {
      runRadialAction("interact", true);
    } else {
      runRadialAction("run", true);
    }
  }

  // Sync initial & live settings + timer state
  chrome.storage.local.get({ enabled: true, muted: false, speechEnabled: true, skin: "base", timer: T.DEFAULT_TIMER, alarmOwner: null }, (res) => {
    settings.enabled = res.enabled;
    settings.muted = res.muted;
    settings.speechEnabled = Boolean(res.speechEnabled);
    settings.skin = getSkin(res.skin).id;
    timerState = T.normalizeTimer(res.timer);
    alarmOwner = res.alarmOwner || null;
    if (settings.enabled) mountPet();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.muted) settings.muted = Boolean(changes.muted.newValue);
    if (changes.speechEnabled) {
      settings.speechEnabled = Boolean(changes.speechEnabled.newValue);
      syncSpeechButtonState();
      if (!settings.speechEnabled) hideSpeech();
    }
    if (changes.skin) {
      const nextSkin = getSkin(changes.skin.newValue).id;
      if (nextSkin !== settings.skin) {
        settings.skin = nextSkin;
        hideSpeech();
        if (renderer && scene) {
          if (document.hidden) {
            skinDirty = true;
          } else {
            skinDirty = false;
            loadSkinModel(settings.skin).catch(() => {});
          }
        }
      }
    }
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
    if (stageEl) stageEl.classList.toggle("hibernated", document.hidden);
    if (document.hidden) {
      hideSpeech();
      if (cancelDragFn) cancelDragFn();
      if (resetHitZoneFn) resetHitZoneFn();
      nextAlarmSnipAt = 0;
      soonSecondSnipAt = 0;
      if (alarmOwner === TAB_ID) {
        alarmOwner = null;
        chrome.storage.local.set({ alarmOwner: null });
      }
      if (state === "alarm") state = "idle";
    } else if (settings.enabled) {
      lastTimerCheckAt = 0;
      if (!renderer) {
        skinDirty = false;
        mountPet();
      } else {
        if (skinDirty) {
          skinDirty = false;
          loadSkinModel(settings.skin).catch(() => {});
        }
        syncTimerUi(Date.now());
      }
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || !settings.enabled) return;
    if (msg.type === "GWEN_TAB_EVENT") {
      reactToTabEvent(msg.event);
    } else if (msg.type === "GWEN_COMMAND" && msg.action === "wave") {
      if (!renderer) mountPet();
      else runRadialAction("interact");
    }
  });
})();
