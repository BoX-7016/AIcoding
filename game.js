'use strict';
// 跳跃跑酷 · 游戏引擎：画布渲染、物理、障碍、关卡、星级、音效
// 对外接口：window.Game（startLevel / restartLevel / togglePause / backToMenu / setHooks / setSfxVolume / getters）
(function () {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let needsDraw = true;
  let skyGradient = null;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ============ 第 1 部分：画布与跨端缩放 ============
  const WORLD_W = 960;
  const WORLD_H = 540;

  function resize() {
    const scale = Math.min(window.innerWidth / WORLD_W, window.innerHeight / WORLD_H);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = WORLD_W * scale;
    const cssH = WORLD_H * scale;
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    skyGradient = null;
    needsDraw = true;
  }
  window.addEventListener('resize', resize);
  resize();

  // ============ 第 2 部分：常量与关卡配置 ============
  const GRAVITY = 2200;
  const JUMP_SPEED = -820;
  const JUMP_CUT = 0.45;
  const GROUND_Y = WORLD_H - 80;

  const LEVELS = [
    { target: 800,  speed: 315, interval: 1.44, tall: 0.07, wide: 0.06 },  // 第 1 关
    { target: 900,  speed: 350, interval: 1.30, tall: 0.12, wide: 0.09 },  // 第 2 关
    { target: 1000, speed: 380, interval: 1.17, tall: 0.16, wide: 0.11 },  // 第 3 关
    { target: 1100, speed: 410, interval: 1.06, tall: 0.20, wide: 0.13 },  // 第 4 关
    { target: 1200, speed: 445, interval: 0.96, tall: 0.24, wide: 0.15 },  // 第 5 关
    { target: 1300, speed: 475, interval: 0.88, tall: 0.28, wide: 0.17 },  // 第 6 关
    { target: 1400, speed: 505, interval: 0.81, tall: 0.32, wide: 0.19 },  // 第 7 关
    { target: 1500, speed: 535, interval: 0.75, tall: 0.36, wide: 0.21 },  // 第 8 关
    { target: 1600, speed: 565, interval: 0.69, tall: 0.40, wide: 0.23 },  // 第 9 关
    { target: 1800, speed: 600, interval: 0.62, tall: 0.44, wide: 0.25 },  // 第 10 关
  ];
  const OBSTACLE_TYPES = [
    { w: 36, h: 44 },  // 普通石头
    { w: 36, h: 76 },  // 高石柱
    { w: 64, h: 44 },  // 宽大石
  ];

  // ============ 第 3 部分：游戏状态 ============
  const player = { x: 140, y: GROUND_Y, w: 44, h: 56, vy: 0, onGround: true };
  const obstacles = [];
  const particles = [];
  let spawnTimer = LEVELS[0].interval;
  let started = false;
  let paused = false;
  let countdown = 0;          // >0 时倒计时中（世界冻结）
  let goFlash = 0;            // GO! 提示计时
  let gameOver = false;
  let victory = false;
  let level = 0;
  let levelStartDistance = 0;
  let levelUpTimer = 0;
  let levelJumps = 0;         // 本关跳跃次数（星级判定）
  let distance = 0;
  let best = 0;
  let isNewRecord = false;
  let bestLevel = 1;
  let stars = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  let runStartBestLevel = 1;
  let groundOffset = 0;
  let hitFlash = 0;
  let runPhase = 0;
  let landTimer = 0;
  let blinkTimer = 2.5;

  // ---- v0.17：道具与金币状态 ----
  const items = [];            // 金币与道具（{x, y, kind, taken, bob}）
  let coinTimer = 2.2;         // 金币排生成倒计时
  let itemTimer = 7;           // 道具生成倒计时
  let levelCoinTotal = 0;      // 本关生成金币总数
  let levelCoinGot = 0;        // 本关收集金币数
  let totalCoins = 0;          // 历史累计金币
  let shieldActive = false;    // 护盾
  let shieldTimer = 0;         // v0.17f：护盾剩余时间（12 秒）
  let shieldUsed = false;      // 本关是否用护盾挡过撞击（影响星级）
  let doubleJumpActive = false;// 二段跳生效中
  let doubleJumpTimer = 0;
  let doubleJumpUsed = false;  // 本次腾空是否已用二段跳
  let magnetTimer = 0;         // 磁铁剩余时间
  let slowTimer = 0;           // 减速剩余时间
  let reviveHeld = false;      // 持有复活翅膀
  let reviveTimer = 0;         // v0.17f：复活翅膀剩余时间（15 秒）
  let reviveUsed = false;      // 本关是否已复活（影响星级）
  let invincibleTimer = 0;     // 短暂无敌（护盾破碎/复活后）
  let toastText = '';          // v0.17d：道具提示文字
  let toastTimer = 0;          // v0.17d：道具提示倒计时
  let shakeTimer = 0;          // v0.18：撞击屏幕震动
  let distPop = 0;             // v0.18：距离数字弹跳
  let lastHundred = 0;         // v0.18：上一次距离整百
  let lastCompletedStars = 0;  // v0.18：本局最后通关关卡的星数

  // ---- 存档读取 ----
  try { best = Number(localStorage.getItem('jumpRunnerBest')) || 0; } catch (e) {}
  try { bestLevel = Number(localStorage.getItem('jumpRunnerBestLevel')) || 1; } catch (e) {}
  try {
    const s = JSON.parse(localStorage.getItem('jumpRunnerStars') || 'null');
    if (Array.isArray(s)) {
      for (let i = 0; i < LEVELS.length && i < s.length; i++) {
        stars[i] = Math.max(0, Math.min(3, Number(s[i]) || 0));
      }
    }
  } catch (e) {}
  try { totalCoins = Number(localStorage.getItem('jumpRunnerCoins')) || 0; } catch (e) {}

  function saveTotalCoins() { try { localStorage.setItem('jumpRunnerCoins', String(totalCoins)); } catch (e) {} }

  function saveBest() { try { localStorage.setItem('jumpRunnerBest', String(Math.floor(best))); } catch (e) {} }
  function saveBestLevel() { try { localStorage.setItem('jumpRunnerBestLevel', String(bestLevel)); } catch (e) {} }
  function saveStars() { try { localStorage.setItem('jumpRunnerStars', JSON.stringify(stars)); } catch (e) {} }
  function totalStars() { let t = 0; for (let i = 0; i < stars.length; i++) t += stars[i]; return t; }

  // ============ 星级评定（跳跃越少星越高） ============
  function levelStarThresholds(lv) {
    const obs = Math.max(4, Math.ceil((lv.target / 100) / lv.interval));
    return {
      three: Math.max(2, Math.round(obs * 0.5)),
      two: Math.max(3, Math.round(obs * 0.75))
    };
  }
  function recordStars(lvIndex) {
    const lv = LEVELS[lvIndex];
    const th = levelStarThresholds(lv);
    let earned = 1;
    if (levelJumps <= th.three) earned = 3;
    else if (levelJumps <= th.two) earned = 2;
    // v0.17：本关收集 ≥60% 金币 → +1 星
    if (levelCoinTotal > 0 && levelCoinGot / levelCoinTotal >= 0.6) earned += 1;
    if (earned > 3) earned = 3;
    // v0.17：用护盾/复活过关 → 最多 1 星
    if (shieldUsed || reviveUsed) earned = Math.min(earned, 1);
    if (earned > stars[lvIndex]) stars[lvIndex] = earned;
    saveStars();
    saveTotalCoins();
    return earned;
  }

  // ============ 难度与障碍生成 ============
  function currentLevel() { return LEVELS[Math.min(level, LEVELS.length - 1)]; }
  function currentSpeed() { return currentLevel().speed; }
  function currentInterval() { return currentLevel().interval; }

  function spawnObstacle() {
    const lv = currentLevel();
    const r = Math.random();
    let type;
    if (r < lv.tall) type = OBSTACLE_TYPES[1];
    else if (r < lv.tall + lv.wide) type = OBSTACLE_TYPES[2];
    else type = OBSTACLE_TYPES[0];
    obstacles.push({ x: WORLD_W + 60, y: GROUND_Y, w: type.w, h: type.h, seed: Math.random() });
  }

  // ---- v0.17：金币与道具生成 ----
  const POWERUP_KINDS = ['shield', 'double', 'magnet', 'slow', 'revive'];

  function spawnCoinRow() {
    const n = 3 + Math.floor(Math.random() * 3);       // 3~5 枚
    const gap = 40;
    const arc = Math.random() < 0.35;
    for (let i = 0; i < n; i++) {
      let y = GROUND_Y - 88;                           // 悬浮在石头之上，中等跳跃即可收集
      if (arc) y = GROUND_Y - 88 - Math.sin((i / (n - 1)) * Math.PI) * 30;
      items.push({ kind: 'coin', x: WORLD_W + 60 + i * gap, y: y, taken: false, bob: Math.random() * 6 });
    }
    levelCoinTotal += n;
  }

  function spawnPowerup() {
    const r = Math.random();
    let kind;
    if (r < 0.30) kind = 'shield';
    else if (r < 0.55) kind = 'double';
    else if (r < 0.75) kind = 'magnet';
    else if (r < 0.88) kind = 'slow';
    else if (r < 0.97) kind = 'revive';
    else kind = 'mystery';
    // v0.17e：减速道具贴地放置（像障碍物一样可跳过躲避），其他道具仍悬浮空中
    const y = kind === 'slow' ? GROUND_Y - 32 : GROUND_Y - 95;
    const x = kind === 'slow' ? WORLD_W + 60 + Math.random() * 80 : WORLD_W + 60;
    items.push({ kind: kind, x: x, y: y, taken: false, bob: 0 });
  }

  function showToast(text) {
    toastText = text;
    toastTimer = 2.2;
  }

  function applyPowerup(kind) {
    let revealed = '';
    if (kind === 'mystery') {
      kind = POWERUP_KINDS[Math.floor(Math.random() * POWERUP_KINDS.length)];   // 盲盒随机
      revealed = '盲盒开出：';
    }
    const names = {
      shield: '🛡️ 护盾：12 秒内抵挡一次撞击！',
      double: '🦘 二段跳：8 秒内空中可再跳！',
      magnet: '🧲 磁铁：8 秒内自动吸附金币！',
      slow: '🐌 减速：8 秒内障碍物变慢！',
      revive: '💖 复活翅膀：15 秒内死亡可复活！'
    };
    if (kind === 'shield') { shieldActive = true; shieldTimer = 12; }
    else if (kind === 'double') { doubleJumpActive = true; doubleJumpTimer = 8; }
    else if (kind === 'magnet') magnetTimer = 8;
    else if (kind === 'slow') slowTimer = 8;
    else if (kind === 'revive') { reviveHeld = true; reviveTimer = 15; }
    showToast(revealed + (names[kind] || kind));   // v0.17d：拾取提示
    playPowerup();
  }

  function collectCoin() {
    levelCoinGot += 1;
    totalCoins += 1;
    playCoin();
  }

  // ============ 音效（Web Audio API） ============
  let audioCtx = null;
  let sfxVolume = 0.8;

  function ensureAudio() {
    if (!audioCtx) {
      try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audioCtx = null; }
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  }
  function beep(freqStart, freqEnd, duration, type, volume) {
    if (!audioCtx) return;
    const v = volume * sfxVolume;
    if (v <= 0.002) return;
    const t0 = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(freqEnd, 1), t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(v, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + duration);
  }
  // v0.21b：带"回弹"的按钮音效（频率快升→回落→再弹起→渐停，像弹簧）
  function uiPop() {
    if (!audioCtx) return;
    const v = 0.07 * sfxVolume;
    if (v <= 0.002) return;
    const t0 = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(500, t0);
    osc.frequency.exponentialRampToValueAtTime(1500, t0 + 0.025);
    osc.frequency.exponentialRampToValueAtTime(950, t0 + 0.055);
    osc.frequency.exponentialRampToValueAtTime(1250, t0 + 0.085);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(v, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.13);
  }

  function playMelody(notes, step, duration, delay) {
    if (!audioCtx) return;
    const v = 0.12 * sfxVolume;
    if (v <= 0.002) return;
    notes.forEach(function (f, i) {
      const t0 = audioCtx.currentTime + (delay || 0) + i * step;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(v, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + duration);
    });
  }
  function playJump() { beep(420, 720, 0.16, 'square', 0.10); }
  function playHit() { beep(220, 90, 0.35, 'sawtooth', 0.16); }
  // v0.20：死亡音效——撞击下坠 + 下行悲伤小调
  function playDeath() {
    beep(300, 60, 0.4, 'sawtooth', 0.16);
    playMelody([392, 330, 262, 196], 0.16, 0.28, 0.22);
  }
  function playRecord() { playMelody([523, 659, 784], 0.09, 0.18); }
  function playLevelUp() { playMelody([523, 659, 784, 1047], 0.09, 0.16); }
  function playVictory() { playMelody([523, 659, 784, 1047, 784, 1047, 1319], 0.12, 0.22); }
  // v0.17：道具音效
  function playCoin() { beep(950, 1350, 0.09, 'square', 0.09); }
  function playDoubleJump() { beep(620, 980, 0.14, 'square', 0.1); }
  function playPowerup() { playMelody([660, 880, 1100], 0.07, 0.14); }
  function playShieldBreak() { beep(300, 120, 0.25, 'sawtooth', 0.14); }
  function playReviveSound() { playMelody([392, 523, 659, 784], 0.09, 0.18); }

  // ============ 事件钩子（由 ui.js 注册） ============
  const hooks = {};
  function fire(name, arg) { if (hooks[name]) hooks[name](arg); }

  // ============ 角色与碰撞 ============
  function jump() {
    if (gameOver || victory) return null;
    if (player.onGround) {
      player.vy = JUMP_SPEED;
      player.onGround = false;
      levelJumps += 1;
      doubleJumpUsed = false;      // 新一次起跳重置二段跳
      return 'ground';
    }
    // v0.17：二段跳（空中可再跳一次）
    if (doubleJumpActive && !doubleJumpUsed) {
      doubleJumpUsed = true;
      player.vy = JUMP_SPEED * 0.92;
      return 'double';
    }
    return null;
  }
  function cutJump() {
    if (!gameOver && !victory && player.vy < 0) player.vy *= JUMP_CUT;
  }
  function hitTest(a, b) {
    const ax1 = a.x - a.w / 2;
    const ax2 = a.x + a.w / 2;
    const ay1 = a.y - a.h;
    const ay2 = a.y;
    const bx1 = b.x;
    const bx2 = b.x + b.w;
    const by1 = b.y - b.h;
    const by2 = b.y;
    return ax1 < bx2 && ax2 > bx1 && ay1 < by2 && ay2 > by1;
  }

  // ============ 流程控制 ============
  function resetRun() {
    activeJumpPointer = null;
    obstacles.length = 0;
    particles.length = 0;
    spawnTimer = currentLevel().interval;
    distance = 0;
    isNewRecord = false;
    hitFlash = 0;
    runPhase = 0;
    landTimer = 0;
    blinkTimer = 2.5;
    levelStartDistance = 0;
    levelUpTimer = 0;
    levelJumps = 0;
    goFlash = 0;
    // v0.17：道具状态重置
    items.length = 0;
    coinTimer = 2.2;
    itemTimer = 7;
    levelCoinTotal = 0;
    levelCoinGot = 0;
    shieldActive = false;
    shieldTimer = 0;
    shieldUsed = false;
    doubleJumpActive = false;
    doubleJumpTimer = 0;
    doubleJumpUsed = false;
    magnetTimer = 0;
    slowTimer = 0;
    reviveHeld = false;
    reviveTimer = 0;
    reviveUsed = false;
    invincibleTimer = 0;
    toastText = '';
    toastTimer = 0;
    shakeTimer = 0;
    distPop = 0;
    lastHundred = 0;
    lastCompletedStars = 0;
    player.y = GROUND_Y;
    player.vy = 0;
    player.onGround = true;
    gameOver = false;
    victory = false;
    paused = false;
  }

  function startLevel(n) {
    level = Math.max(0, Math.min(n - 1, LEVELS.length - 1));
    resetRun();
    spawnTimer = currentLevel().interval;
    started = true;
    countdown = 3.2;             // 3-2-1 倒计时
    runStartBestLevel = bestLevel;
  }

  function restartLevel() {
    resetRun();
    spawnTimer = currentLevel().interval;
    countdown = 3.2;
    runStartBestLevel = bestLevel;
  }

  function togglePause() {
    if (!started || gameOver || victory) return;
    paused = !paused;
    fire('onPauseChange', paused);
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) return;
    saveTotalCoins();
    if (started && !paused && !gameOver && !victory) togglePause();
  });
  window.addEventListener('pagehide', saveTotalCoins);

  function backToMenu() {
    saveTotalCoins();
    activeJumpPointer = null;
    started = false;
    paused = false;
    gameOver = false;
    victory = false;
  }

  // ============ 输入 ============
  const JUMP_KEYS = ['Space', 'ArrowUp', 'KeyW'];
  let activeJumpPointer = null;
  window.addEventListener('keydown', function (e) {
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (started && !gameOver && !victory) togglePause();
      return;
    }
    if (!JUMP_KEYS.includes(e.code)) return;
    const target = e.target;
    if (target && target.closest && target.closest('button, input, select, textarea, a[href], [contenteditable="true"]')) return;
    e.preventDefault();
    if (!started || paused || countdown > 0 || gameOver || victory) return;
    ensureAudio();
    fire('onUserGesture');
    if (e.repeat) return;
    const jr = jump();
    if (jr === 'ground') playJump();
    else if (jr === 'double') playDoubleJump();
  });
  window.addEventListener('keyup', function (e) {
    if (JUMP_KEYS.includes(e.code)) cutJump();
  });
  canvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!started || paused || countdown > 0 || gameOver || victory || activeJumpPointer !== null) return;
    activeJumpPointer = e.pointerId;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    ensureAudio();
    fire('onUserGesture');
    const jr = jump();
    if (jr === 'ground') playJump();
    else if (jr === 'double') playDoubleJump();
  });
  function endPointerJump(e) {
    if (activeJumpPointer !== e.pointerId) return;
    activeJumpPointer = null;
    cutJump();
    if (canvas.hasPointerCapture && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
  }
  canvas.addEventListener('pointerup', endPointerJump);
  canvas.addEventListener('pointercancel', endPointerJump);
  canvas.addEventListener('lostpointercapture', endPointerJump);

  // ============ 更新 ============
  function update(dt) {
    if (!started || paused || gameOver || victory) return;
    if (countdown > 0) {
      countdown -= dt;
      if (countdown <= 0) {
        countdown = 0;
        goFlash = 0.6;
        fire('onRunStart');      // v0.19：倒计时结束，通知界面开始播放音乐
      }
      return;
    }
    if (goFlash > 0) goFlash -= dt;
    const worldScale = slowTimer > 0 ? 0.5 : 1;
    const worldDt = dt * worldScale;

    // 重力 + 落地
    const wasOnGround = player.onGround;
    player.vy += GRAVITY * dt;
    player.y += player.vy * dt;
    if (player.y >= GROUND_Y) {
      player.y = GROUND_Y;
      player.vy = 0;
      if (!wasOnGround) { spawnDust(player.x, GROUND_Y); landTimer = 0.12; }
      player.onGround = true;
    }

    distance += worldDt * 100;
    groundOffset += 400 * worldDt;
    if (hitFlash > 0) hitFlash -= dt;
    // v0.18：每满 100 米，距离数字弹跳一下
    if (Math.floor(distance / 100) > lastHundred) {
      lastHundred = Math.floor(distance / 100);
      distPop = 0.3;
    }
    if (distPop > 0) distPop -= dt;

    // 动画计时器
    if (player.onGround) runPhase += worldDt * 12;
    if (landTimer > 0) landTimer -= dt;
    blinkTimer -= dt;
    if (blinkTimer < -0.12) blinkTimer = 2 + Math.random() * 2.5;

    // 关卡推进
    if (level < LEVELS.length && distance - levelStartDistance >= LEVELS[level].target) {
      levelStartDistance = distance;
      level += 1;
      if (level >= LEVELS.length) {
        victory = true;
        const earned = recordStars(LEVELS.length - 1);
        lastCompletedStars = earned;    // v0.18：结算页星星
        levelJumps = 0;                 // 星级已结算，计数清零
        levelCoinTotal = 0;             // 本关数据清零
        levelCoinGot = 0;
        shieldUsed = false;
        reviveUsed = false;
        bestLevel = 10;
        saveBestLevel();
        if (distance > best) { best = distance; isNewRecord = true; saveBest(); }
        playVictory();
        fire('onVictory', {
          distance: distance,
          level: 10,
          isNewRecord: isNewRecord,
          bestLevel: bestLevel,
          stars: totalStars(),
          lastStars: earned,
          newlyUnlocked: runStartBestLevel < 10 ? 10 : 0
        });
        return;
      } else {
        levelUpTimer = 1.4;
        const earned = recordStars(level - 1);
        lastCompletedStars = earned;    // v0.18：结算页星星
        levelJumps = 0;                 // 星级已结算，计数清零
        levelCoinTotal = 0;             // 本关数据清零
        levelCoinGot = 0;
        shieldUsed = false;
        reviveUsed = false;
        if (level + 1 > bestLevel) { bestLevel = level + 1; saveBestLevel(); }
        playLevelUp();
        fire('onLevelUp', { completedLevel: level, stars: earned });
      }
    }
    if (levelUpTimer > 0) levelUpTimer -= dt;
    if (toastTimer > 0) toastTimer -= dt;

    // 生成障碍物
    spawnTimer -= worldDt;
    if (spawnTimer <= 0) {
      spawnTimer = currentInterval();
      spawnObstacle();
    }

    // 移动障碍物（减速时整个游戏世界同步变慢）
    const speed = currentSpeed() * worldScale;
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const o = obstacles[i];
      o.x -= speed * dt;
      if (o.x + o.w < 0) obstacles.splice(i, 1);
    }

    // ---- v0.17：金币/道具生成、效果倒计时、移动与拾取 ----
    coinTimer -= worldDt;
    if (coinTimer <= 0) { coinTimer = 1.8 + Math.random() * 1.4; spawnCoinRow(); }
    itemTimer -= worldDt;
    if (itemTimer <= 0) { itemTimer = 6 + Math.random() * 6; spawnPowerup(); }

    if (doubleJumpTimer > 0) {
      doubleJumpTimer -= dt;
      if (doubleJumpTimer <= 0) { doubleJumpTimer = 0; doubleJumpActive = false; }
    }
    if (magnetTimer > 0) magnetTimer -= dt;
    if (slowTimer > 0) slowTimer -= dt;
    if (shieldActive) {           // v0.17f：护盾到期自动消失
      shieldTimer -= dt;
      if (shieldTimer <= 0) { shieldTimer = 0; shieldActive = false; }
    }
    if (reviveHeld) {             // v0.17f：复活翅膀到期自动消失
      reviveTimer -= dt;
      if (reviveTimer <= 0) { reviveTimer = 0; reviveHeld = false; }
    }
    if (invincibleTimer > 0) invincibleTimer -= dt;

    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (it.kind === 'coin' && magnetTimer > 0) {
        const dx = player.x - it.x;
        const dy = (player.y - 26) - it.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 150 && dist > 6) {
          it.x += (dx / dist) * 600 * dt;
          it.y += (dy / dist) * 600 * dt;
        }
      }
      it.x -= speed * dt;
      if (it.x < -40) items.splice(i, 1);
    }

    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (it.taken) { items.splice(i, 1); continue; }
      const pickDx = 34 + speed * 0.03;      // v0.17b：高速关卡判定窗口随速度放宽
      const pickDy = it.kind === 'slow' ? 34 : 56;   // v0.17e：减速道具贴地，跳高即可躲开
      const dx = Math.abs(it.x - player.x);
      const dy = Math.abs(itemDisplayY(it) - (player.y - 28));
      if (dx < pickDx && dy < pickDy) {
        if (it.kind === 'coin') collectCoin();
        else applyPowerup(it.kind);
        items.splice(i, 1);
      }
    }

    updateParticles(dt);

    // 碰撞检测（v0.17：无敌/护盾/复活优先判定）
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const o = obstacles[i];
      if (!hitTest(player, o)) continue;
      if (invincibleTimer > 0) continue;
      if (shieldActive) {
        shieldActive = false;
        shieldTimer = 0;
        shieldUsed = true;
        invincibleTimer = 0.6;
        obstacles.splice(i, 1);
        spawnRockParticles(o.x + o.w / 2, GROUND_Y);
        shakeTimer = 0.12;             // v0.18：护盾破碎轻微震动
        playShieldBreak();
        continue;
      }
      if (reviveHeld) {
        reviveHeld = false;
        reviveTimer = 0;
        reviveUsed = true;
        invincibleTimer = 2;
        for (let k = obstacles.length - 1; k >= 0; k--) {
          if (obstacles[k].x < player.x + 480) obstacles.splice(k, 1);
        }
        playReviveSound();
        break;
      }
      gameOver = true;
      hitFlash = 0.18;
      shakeTimer = 0.25;               // v0.18：撞击屏幕震动
      playDeath();                     // v0.20：死亡音效
      if (level + 1 > bestLevel) { bestLevel = level + 1; saveBestLevel(); }
      if (distance > best) {
        best = distance;
        isNewRecord = true;
        saveBest();
        playRecord();
      }
      saveTotalCoins();
      fire('onGameOver', {
        distance: distance,
        level: Math.min(level + 1, 10),
        isNewRecord: isNewRecord,
        bestLevel: bestLevel,
        stars: totalStars(),
        lastStars: lastCompletedStars,
        newlyUnlocked: bestLevel > runStartBestLevel ? bestLevel : 0
      });
      break;
    }
  }

  // ============ 粒子 ============
  function spawnDust(x, y) {
    for (let i = 0; i < 8; i++) {
      const life = 0.35 + Math.random() * 0.25;
      particles.push({
        x: x + (Math.random() - 0.5) * 24,
        y: y - Math.random() * 4,
        vx: (Math.random() - 0.5) * 220,
        vy: -Math.random() * 140 - 20,
        life: life,
        maxLife: life,
        size: 2 + Math.random() * 3,
        color: '#cbb89b'
      });
    }
  }
  // v0.17：护盾击碎石头时的碎石粒子
  function spawnRockParticles(x, y) {
    for (let i = 0; i < 12; i++) {
      const life = 0.4 + Math.random() * 0.3;
      particles.push({
        x: x,
        y: y - Math.random() * 32,
        vx: (Math.random() - 0.5) * 380,
        vy: -Math.random() * 260 - 40,
        life: life,
        maxLife: life,
        size: 3 + Math.random() * 4,
        color: i % 2 === 0 ? '#aab2ba' : '#8e969e'
      });
    }
  }
  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vy += 900 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }
  function drawParticles() {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      ctx.globalAlpha = p.life / p.maxLife;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  // ============ 背景（渐变天空 / 太阳 / 云 / 视差山丘） ============
  function drawCloud(x, y, s) {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(x, y, 34 * s, 16 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 26 * s, y - 8 * s, 22 * s, 13 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x - 28 * s, y - 4 * s, 20 * s, 11 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  function cloudX(base, k) {
    const span = WORLD_W + 260;
    return (((base - groundOffset * k) % span) + span) % span - 140;
  }
  function drawBackground() {
    if (!skyGradient) {
      skyGradient = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
      skyGradient.addColorStop(0, '#7ec8ef');
      skyGradient.addColorStop(0.7, '#b8e4f5');
      skyGradient.addColorStop(1, '#e8f6d8');
    }
    ctx.fillStyle = skyGradient;
    ctx.fillRect(0, 0, WORLD_W, GROUND_Y);

    // 太阳
    ctx.fillStyle = 'rgba(255,236,170,0.9)';
    ctx.beginPath();
    ctx.arc(830, 90, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,246,210,0.5)';
    ctx.beginPath();
    ctx.arc(830, 90, 56, 0, Math.PI * 2);
    ctx.fill();

    // 云（视差 0.15，三朵不同大小）
    drawCloud(cloudX(120, 0.15), 80, 1);
    drawCloud(cloudX(500, 0.15), 46, 1.3);
    drawCloud(cloudX(830, 0.15), 100, 0.85);

    // 远山（视差 0.3）
    const hSpan = 360;
    const hOff = (groundOffset * 0.3) % hSpan;
    ctx.fillStyle = '#9ed17f';
    for (let i = -1; i < 4; i++) {
      const hx = i * hSpan - hOff;
      ctx.beginPath();
      ctx.ellipse(hx + hSpan / 2, GROUND_Y + 6, 190, 64, 0, Math.PI, Math.PI * 2);
      ctx.fill();
    }
    // 近丘（视差 0.55，更浅）
    const hSpan2 = 400;
    const hOff2 = (groundOffset * 0.55) % hSpan2;
    ctx.fillStyle = '#b7e09a';
    for (let i = -1; i < 4; i++) {
      const hx = i * hSpan2 - hOff2;
      ctx.beginPath();
      ctx.ellipse(hx + hSpan2 / 2, GROUND_Y + 4, 210, 44, 0, Math.PI, Math.PI * 2);
      ctx.fill();
    }
  }

  // ============ 障碍物绘制——青苔石头 ============
  function roundRectPath(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
  function drawStone(o) {
    const w = o.w;
    const h = o.h;
    const s = o.seed || 0.5;
    const hw = w / 2;
    const r = Math.min(w, h) * 0.42;

    ctx.save();
    ctx.translate(o.x + hw, o.y);     // 以底边中心为原点（放大后仍贴地）
    ctx.scale(1.15, 1.15);            // v0.17c：模型放大（碰撞盒不变）
    roundRectPath(-hw, -h, w, h, r);
    ctx.clip();

    const light = 0.93 + s * 0.14;
    ctx.fillStyle = 'rgb(' + Math.round(188 * light) + ',' + Math.round(194 * light) + ',' + Math.round(204 * light) + ')';
    ctx.fillRect(-hw, -h, w, h);

    ctx.fillStyle = 'rgba(118,128,142,0.5)';
    ctx.fillRect(-hw, -h * 0.38, w, h * 0.38);

    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    ctx.beginPath();
    ctx.ellipse(-hw + w * 0.33, -h * 0.8, w * 0.4, h * 0.13, -0.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#a8d071';
    ctx.beginPath();
    ctx.ellipse(-hw + w * (0.18 + s * 0.45), -h * 0.97, w * (0.24 + s * 0.14), h * 0.07, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-hw + w * (0.62 + s * 0.22), -h * 0.91, w * (0.16 + (1 - s) * 0.1), h * 0.055, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-hw + w * (0.3 + s * 0.35), -h * 0.83, w * 0.2, h * 0.06, 0.25, 0, Math.PI * 2);
    ctx.fill();
    if (h > w * 1.4) {
      ctx.beginPath();
      ctx.ellipse(-hw + w * (0.55 + s * 0.3), -h * 0.7, w * 0.17, h * 0.05, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#c0e293';
    ctx.beginPath();
    ctx.ellipse(-hw + w * (0.24 + s * 0.4), -h * 0.96, w * (0.1 + s * 0.08), h * 0.035, 0.1, 0, Math.PI * 2);
    ctx.fill();

    roundRectPath(-hw, -h, w, h, r);
    ctx.strokeStyle = 'rgba(74,84,98,0.65)';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.restore();
  }

  // ============ v0.17：金币与道具绘制 ============
  function itemDisplayY(it) {
    const amplitude = it.kind === 'coin' ? 5 : 6;
    return it.y + Math.sin(runPhase * 3 + it.bob) * amplitude;
  }
  function drawItems() {
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.kind === 'coin') drawCoin(it);
      else drawPowerup(it);
    }
  }
  function drawCoin(c) {
    const bobY = itemDisplayY(c);
    // 外圈（深金）
    ctx.fillStyle = '#b8860b';
    ctx.beginPath();
    ctx.arc(c.x, bobY, 13, 0, Math.PI * 2);
    ctx.fill();
    // 币面
    ctx.fillStyle = '#f6c344';
    ctx.beginPath();
    ctx.arc(c.x, bobY, 10.5, 0, Math.PI * 2);
    ctx.fill();
    // 高光
    ctx.fillStyle = '#ffe082';
    ctx.beginPath();
    ctx.ellipse(c.x - 4.5, bobY - 5, 3.5, 2.4, -0.5, 0, Math.PI * 2);
    ctx.fill();
    // 可爱笑脸
    ctx.fillStyle = '#8a5a00';
    ctx.beginPath();
    ctx.arc(c.x - 3.2, bobY + 1, 1.4, 0, Math.PI * 2);
    ctx.arc(c.x + 3.2, bobY + 1, 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8a5a00';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(c.x, bobY + 2.2, 3.8, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  }
  // v0.17d：道具拾取提示条
  function drawToast() {
    if (toastTimer <= 0) return;
    const a = Math.min(1, toastTimer / 0.4);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = 'bold 19px system-ui, sans-serif';
    const tw = ctx.measureText(toastText).width;
    const bw = tw + 44;
    const bh = 42;
    const bx = WORLD_W / 2 - bw / 2;
    const by = 118;
    roundRectPath(bx, by, bw, bh, 16);
    ctx.fillStyle = 'rgba(20,42,64,0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(toastText, WORLD_W / 2, by + 28);
    ctx.textAlign = 'left';
    ctx.restore();
  }

  // v0.17f：道具剩余时间圆圈（图标外一圈倒计时环）
  function drawEffectRing(x, y, icon, remain, total) {
    const R = 16;
    const frac = Math.max(0, Math.min(1, remain / total));
    // 底圆背景
    ctx.fillStyle = 'rgba(20,42,64,0.7)';
    ctx.beginPath();
    ctx.arc(x, y, R + 3, 0, Math.PI * 2);
    ctx.fill();
    // 底环
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, R, 0, Math.PI * 2);
    ctx.stroke();
    // 剩余时间弧（从顶部顺时针缩减）
    ctx.strokeStyle = '#ffd54f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
    ctx.stroke();
    // 图标
    ctx.font = '15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(icon, x, y + 5);
    ctx.textAlign = 'left';
  }

  function drawPowerup(p) {
    const bobY = itemDisplayY(p);
    const icons = { shield: '🛡️', double: '🦘', magnet: '🧲', slow: '🐌', revive: '💖', mystery: '🎁' };
    // 外圈光晕
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.arc(p.x, bobY, 27, 0, Math.PI * 2);
    ctx.fill();
    // 气泡
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(p.x, bobY, 22, 0, Math.PI * 2);
    ctx.fill();
    // 高光
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.ellipse(p.x - 7, bobY - 9, 5.5, 3.2, -0.6, 0, Math.PI * 2);
    ctx.fill();
    // 边框
    ctx.strokeStyle = 'rgba(111,191,68,0.95)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, bobY, 22, 0, Math.PI * 2);
    ctx.stroke();
    // 图标
    ctx.font = '24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(icons[p.kind] || '?', p.x, bobY + 9);
    ctx.textAlign = 'left';
  }

  // ============ 角色绘制——小跳蛙（三视图还原） ============
  function drawFrog() {
    const cx = player.x;
    const footY = player.y;

    let sx = 1, sy = 1;
    if (!player.onGround) {
      const stretch = Math.min(Math.abs(player.vy) / Math.abs(JUMP_SPEED), 1) * 0.10;
      sy = 1 + stretch;
      sx = 1 - stretch * 0.6;
    }
    if (landTimer > 0) {
      const t = landTimer / 0.12;
      sx = 1 + 0.18 * t;
      sy = 1 - 0.18 * t;
    }

    // 地面软阴影
    const jumpH = Math.max(0, GROUND_Y - footY);
    const shadowAlpha = 0.18 * Math.max(0.25, 1 - jumpH / 180);
    ctx.fillStyle = 'rgba(0,0,0,' + shadowAlpha.toFixed(3) + ')';
    ctx.beginPath();
    ctx.ellipse(cx, GROUND_Y + 4, 23, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, footY);
    ctx.scale(sx * 1.18, sy * 1.18);   // v0.17c：整体放大模型（碰撞盒不变，判定更宽松）

    const running = player.onGround && !gameOver && !victory && !paused;
    const step = running ? Math.sin(runPhase) : 0;
    const bounce = running ? Math.abs(Math.sin(runPhase * 1.5)) : 0;

    ctx.fillStyle = '#82b85d';
    ctx.beginPath();
    ctx.ellipse(-15, -10 - bounce, 7, 9, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(15, -10 - bounce, 7, 9, -0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#8fc46b';
    ctx.beginPath();
    ctx.ellipse(-10 + step * 3, -2.5, 7.5, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(10 - step * 3, -2.5, 7.5, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#76a852';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    for (const fx of [-10 + step * 3, 10 - step * 3]) {
      ctx.beginPath();
      ctx.moveTo(fx - 3, -1.4); ctx.lineTo(fx - 3, -3.6);
      ctx.moveTo(fx, -1.2);     ctx.lineTo(fx, -3.6);
      ctx.moveTo(fx + 3, -1.4); ctx.lineTo(fx + 3, -3.6);
      ctx.stroke();
    }

    const bodyY = -21 - bounce * 1.2;
    ctx.fillStyle = '#8fc46b';
    ctx.beginPath();
    ctx.ellipse(0, bodyY, 21, 18 + bounce * 1.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#7fb357';
    ctx.beginPath();
    ctx.ellipse(0, bodyY + 10, 17, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(190,224,160,0.5)';
    ctx.beginPath();
    ctx.ellipse(-6, bodyY - 11, 8, 4.5, -0.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f1ecd6';
    ctx.beginPath();
    ctx.ellipse(0, bodyY + 9, 15, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#5f7d45';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-12, bodyY - 8);
    ctx.quadraticCurveTo(0, bodyY - 5, 12, bodyY - 8);
    ctx.stroke();

    const blinking = blinkTimer <= 0;
    const eyeY = bodyY - 16;
    const eyeR = 7.8;
    for (const side of [-1, 1]) {
      const ex = side * 10;
      if (blinking) {
        ctx.strokeStyle = '#242420';
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ex, eyeY + 1, 6.5, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#1c1c1a';
        ctx.beginPath();
        ctx.ellipse(ex, eyeY, eyeR, eyeR * 1.05, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.beginPath();
        ctx.ellipse(ex - side * 1.4, eyeY - 3.8, 4.4, 2.1, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex + side * 1.0, eyeY + 3.0, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  // ============ 绘制画面 ============
  function draw() {
    ctx.save();
    if (shakeTimer > 0 && !reducedMotion) {
      const m = (shakeTimer / 0.25) * 7;
      ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
    }
    drawBackground();

    // 地面
    ctx.fillStyle = '#5a3d2b';
    ctx.fillRect(0, GROUND_Y, WORLD_W, WORLD_H - GROUND_Y);

    // 地面纹理
    ctx.strokeStyle = '#3e2a1d';
    ctx.lineWidth = 4;
    ctx.beginPath();
    const texOff = groundOffset % 40;
    for (let x = -texOff; x < WORLD_W; x += 40) {
      ctx.moveTo(x, GROUND_Y + 24);
      ctx.lineTo(x + 20, GROUND_Y + 24);
    }
    ctx.stroke();

    // 障碍物
    for (const o of obstacles) drawStone(o);

    drawParticles();
    drawItems();
    drawFrog();

    // 左上信息（v0.18：距离数字弹跳）
    const popScale = 1 + Math.sin(Math.min(1, distPop / 0.3) * Math.PI) * 0.28;
    ctx.save();
    ctx.translate(20, 40);
    ctx.scale(popScale, popScale);
    ctx.fillStyle = '#1f3a5f';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('距离 ' + Math.floor(distance) + ' m', 0, 0);
    ctx.restore();

    ctx.fillStyle = 'rgba(31,58,95,0.75)';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText('最高 ' + Math.floor(best) + ' m', 20, 66);

    if (started && !gameOver && !victory) {
      ctx.fillStyle = 'rgba(31,58,95,0.6)';
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillText('跳（空格/↑/W/点击）· M 静音 · P 暂停', 20, 92);
    }

    // 右上：关卡与进度条
    const lvIdx = Math.min(level, LEVELS.length - 1);
    const lvProgress = Math.min(1, (distance - levelStartDistance) / LEVELS[lvIdx].target);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#1f3a5f';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('第 ' + (level + 1) + ' / 10 关', WORLD_W - 20, 38);
    ctx.fillStyle = 'rgba(31,58,95,0.25)';
    ctx.fillRect(WORLD_W - 160, 46, 140, 10);
    ctx.fillStyle = '#6fbf44';
    ctx.fillRect(WORLD_W - 160, 46, 140 * lvProgress, 10);
    ctx.textAlign = 'left';

    // v0.17f：顶部中央——道具图标 + 剩余时间圆圈
    if (started && !gameOver && !victory) {
      const effects = [];
      if (shieldActive) effects.push({ icon: '🛡️', remain: shieldTimer, total: 12 });
      if (doubleJumpActive) effects.push({ icon: '🦘', remain: doubleJumpTimer, total: 8 });
      if (magnetTimer > 0) effects.push({ icon: '🧲', remain: magnetTimer, total: 8 });
      if (slowTimer > 0) effects.push({ icon: '🐌', remain: slowTimer, total: 8 });
      if (reviveHeld) effects.push({ icon: '💖', remain: reviveTimer, total: 15 });
      const gap = 46;
      const startX = WORLD_W / 2 - ((effects.length - 1) * gap) / 2;
      for (let i = 0; i < effects.length; i++) {
        drawEffectRing(startX + i * gap, 44, effects[i].icon, effects[i].remain, effects[i].total);
      }
      if (levelCoinTotal > 0) {
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(31,58,95,0.8)';
        ctx.font = 'bold 16px system-ui, sans-serif';
        ctx.fillText('🪙 ' + levelCoinGot + ' / ' + levelCoinTotal, WORLD_W / 2, 84);
        ctx.textAlign = 'left';
      }
    }

    // 过关横幅（v0.18：滑入 + 星星逐颗弹出）
    if (levelUpTimer > 0 && !victory) {
      const a = Math.min(1, levelUpTimer / 0.4);
      const slide = (1 - a) * -46;
      ctx.save();
      ctx.translate(0, slide);
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(2) + ')';
      ctx.font = 'bold 42px system-ui, sans-serif';
      ctx.fillText('🎉 第 ' + level + ' 关通过！', WORLD_W / 2, WORLD_H * 0.28);
      ctx.fillStyle = 'rgba(255,255,255,' + (a * 0.9).toFixed(2) + ')';
      ctx.font = '20px system-ui, sans-serif';
      ctx.fillText('难度提升 · 进入第 ' + (level + 1) + ' 关', WORLD_W / 2, WORLD_H * 0.28 + 36);
      // 本关获得的星星逐颗弹出
      const earned = stars[level - 1];
      const t = levelUpTimer / 1.4;
      for (let k = 0; k < 3; k++) {
        const p = Math.max(0, Math.min(1, (1 - t) * 2.6 - k * 0.22));
        if (p <= 0) continue;
        ctx.globalAlpha = p;
        ctx.font = '30px system-ui, sans-serif';
        ctx.fillText(k < earned ? '⭐' : '☆', WORLD_W / 2 + (k - 1) * 46, WORLD_H * 0.28 + 78);
      }
      ctx.restore();
    }

    // v0.17d：道具拾取提示
    drawToast();

    // 撞击闪屏
    if (hitFlash > 0) {
      ctx.fillStyle = 'rgba(231,76,60,' + (hitFlash / 0.18 * 0.4).toFixed(3) + ')';
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    }

    // 倒计时 / GO!（v0.18：弹跳缩放动画）
    if (countdown > 0) {
      const k = 1 - (countdown - Math.floor(countdown));
      const sc = 0.55 + 0.45 * Math.min(1, k * 1.6);
      ctx.save();
      ctx.translate(WORLD_W / 2, WORLD_H / 2 - 8);
      ctx.scale(sc, sc);
      ctx.globalAlpha = 0.35 + 0.65 * Math.min(1, k * 1.6);
      ctx.fillStyle = 'rgba(31,58,95,0.9)';
      ctx.font = 'bold 96px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(Math.ceil(countdown)), 0, 0);
      ctx.restore();
    } else if (goFlash > 0) {
      const k = 1 - goFlash / 0.6;
      const sc = 0.5 + 0.5 * Math.min(1, k * 2.4);
      ctx.save();
      ctx.translate(WORLD_W / 2, WORLD_H / 2 - 8);
      ctx.scale(sc, sc);
      ctx.globalAlpha = Math.min(1, k * 2.4);
      ctx.fillStyle = 'rgba(111,191,68,0.95)';
      ctx.font = 'bold 72px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('GO!', 0, 0);
      ctx.restore();
    }
    ctx.restore();   // v0.18：结束震动变换
  }

  // ============ 主循环 ============
  let lastTime = 0;
  function loop(timestamp) {
    const dt = lastTime ? Math.min((timestamp - lastTime) / 1000, 0.05) : 0;
    lastTime = timestamp;
    if (document.hidden) {
      requestAnimationFrame(loop);
      return;
    }
    const animating = started && !paused && !gameOver && !victory;
    if (shakeTimer > 0 && !paused) shakeTimer -= dt;
    update(dt);
    // 菜单、暂停和结算页覆盖画布时无需持续重绘；resize 后补绘一帧。
    if (started && (animating || needsDraw)) {
      draw();
      needsDraw = false;
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // ============ 对外接口 ============
  window.Game = {
    startLevel: startLevel,
    restartLevel: restartLevel,
    togglePause: togglePause,
    resume: function () { if (paused) togglePause(); },
    backToMenu: backToMenu,
    setHooks: function (h) { for (const k in h) hooks[k] = h[k]; },
    setSfxVolume: function (v) { sfxVolume = Math.max(0, Math.min(1, v)); },
    getBest: function () { return Math.floor(best); },
    getBestLevel: function () { return bestLevel; },
    getStars: function () { return stars.slice(); },
    getTotalStars: totalStars,
    getTotalCoins: function () { return totalCoins; },
    playUiClick: function () { ensureAudio(); uiPop(); },
    getLevel: function () { return level + 1; },
    isPlaying: function () { return started && !paused && !gameOver && !victory; },
    resetProgress: function () {
      best = 0;
      bestLevel = 1;
      stars = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      totalCoins = 0;
      try {
        localStorage.removeItem('jumpRunnerBest');
        localStorage.removeItem('jumpRunnerBestLevel');
        localStorage.removeItem('jumpRunnerStars');
        localStorage.removeItem('jumpRunnerCoins');
      } catch (e) {}
    }
  };
})();
