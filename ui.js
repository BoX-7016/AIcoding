'use strict';
// 跳跃跑酷 · 界面层：首页 / 选关 / 设置 / 帮助 / 暂停 / 结算 / 背景音乐
(function () {
  const G = window.Game;
  const $ = (id) => document.getElementById(id);

  // ============ 背景音乐（BGM） ============
  const bgm = $('bgm');
  const musicToggle = $('music-toggle');
  const musicSliderMini = $('music-volume-mini');
  const musicSlider = $('music-volume');
  const sfxSlider = $('sfx-volume');

  let musicVolume = 0.6;
  let musicMuted = false;
  let musicFailed = false;
  let bgmGain = null;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);

  // 只记忆音量；静音状态不持久化（避免误点导致永久无声）
  try {
    const savedV = Number(localStorage.getItem('jumpRunnerMusicVolume'));
    if (savedV >= 0 && savedV <= 1) musicVolume = savedV;
  } catch (e) {}

  function saveMusicSettings() {
    try { localStorage.setItem('jumpRunnerMusicVolume', String(musicVolume)); } catch (e) {}
  }
  function applyMusicVolume() {
    const v = musicMuted ? 0 : musicVolume;
    if (bgmGain) bgmGain.gain.value = v;
    else bgm.volume = v;
    musicToggle.textContent = musicFailed ? '🎵✖' : (musicMuted ? '🔇' : '🔊');
  }
  let lastBlockReason = '';
  let embeddedMusicLoading = false;

  function clearMusicRetry() {
    window.removeEventListener('pointerdown', retryMusicOnce);
    window.removeEventListener('keydown', retryMusicOnce);
  }
  function armMusicRetry() {
    window.addEventListener('pointerdown', retryMusicOnce, { once: true });
    window.addEventListener('keydown', retryMusicOnce, { once: true });
  }
  function retryMusicOnce() {
    clearMusicRetry();
    if (bgmShouldPlay && !musicFailed) {
      applyMusicVolume();
      safePlay();
    }
  }
  function safePlay() {
    if (musicFailed || !bgm.paused) return;
    const prevMuted = bgm.muted;
    bgm.muted = true;
    const p = bgm.play();
    if (p && p.then) {
      p.then(function () {
        bgm.muted = prevMuted;
        lastBlockReason = '';
        clearMusicRetry();
        updateMusicStatus();
      }).catch(function (err) {
        bgm.muted = prevMuted;
        lastBlockReason = (err && err.name) ? err.name : 'unknown';
        armMusicRetry();
        updateMusicStatus();
      });
    } else {
      bgm.muted = prevMuted;
    }
  }

  function startMusic() {
    if (musicFailed) return;
    if (isIOS && !bgmGain) {
      try {
        const actx = new (window.AudioContext || window.webkitAudioContext)();
        const srcNode = actx.createMediaElementSource(bgm);
        bgmGain = actx.createGain();
        srcNode.connect(bgmGain);
        bgmGain.connect(actx.destination);
      } catch (e) { bgmGain = null; }
    }
    applyMusicVolume();
    if (bgm.paused) safePlay();
  }
  function pauseMusic() { if (!bgm.paused) bgm.pause(); }
  function resumeMusic() { startMusic(); }
  function toggleMusic() {
    unlockBgm();
    musicMuted = !musicMuted;
    applyMusicVolume();
    saveMusicSettings();
    if (bgmShouldPlay) startMusic();
  }

  // 在真实点击手势中解锁音频；已在播放时绝不再暂停。
  function unlockBgm() {
    if (musicFailed || !bgm.paused) return;
    applyMusicVolume();
    const p = bgm.play();
    if (p && p.then) {
      p.then(function () {
        if (!bgmShouldPlay) {
          bgm.pause();
          try { bgm.currentTime = 0; } catch (e) {}
        }
      }).catch(function (err) {
        lastBlockReason = (err && err.name) ? err.name : 'unknown';
        armMusicRetry();
      });
    }
  }

  // v0.19c：音乐状态提示（诊断用）
  const musicStatus = $('music-status');
  function updateMusicStatus() {
    if (musicFailed) {
      musicStatus.textContent = '🎵 音乐文件加载失败（music.mp3 缺失？）';
      musicStatus.className = 'error';
      return;
    }
    if (bgmShouldPlay && bgm.paused) {
      musicStatus.textContent = '🎵 音乐未播放' + (lastBlockReason ? '（' + lastBlockReason + '）' : '') + '：点屏幕重试';
      musicStatus.className = 'warn';
      return;
    }
    musicStatus.className = 'hidden';
  }

  musicSliderMini.value = String(Math.round(musicVolume * 100));
  musicSlider.value = String(Math.round(musicVolume * 100));
  musicSlider.addEventListener('input', function () {
    musicVolume = Number(musicSlider.value) / 100;
    musicMuted = false;
    musicSliderMini.value = musicSlider.value;
    applyMusicVolume();
    saveMusicSettings();
    if (bgmShouldPlay) startMusic();
  });
  musicSliderMini.addEventListener('input', function () {
    musicVolume = Number(musicSliderMini.value) / 100;
    musicMuted = false;
    musicSlider.value = musicSliderMini.value;
    applyMusicVolume();
    saveMusicSettings();
    if (bgmShouldPlay) startMusic();
  });
  musicToggle.addEventListener('click', function () {
    toggleMusic();
  });

  // 音效音量
  let savedSfx = 0.8;
  try {
    const s = Number(localStorage.getItem('jumpRunnerSfxVolume'));
    if (s >= 0 && s <= 1) savedSfx = s;
  } catch (e) {}
  sfxSlider.value = String(Math.round(savedSfx * 100));
  G.setSfxVolume(savedSfx);
  sfxSlider.addEventListener('input', function () {
    const v = Number(sfxSlider.value) / 100;
    G.setSfxVolume(v);
    try { localStorage.setItem('jumpRunnerSfxVolume', String(v)); } catch (e) {}
  });

  function failMusic() {
    musicFailed = true;
    clearMusicRetry();
    applyMusicVolume();
    updateMusicStatus();
    console.warn('背景音乐加载失败：请确认 music.mp3 与 index.html 在同一目录');
  }
  function loadEmbeddedMusic() {
    if (embeddedMusicLoading) return;
    if (window.BGM_DATA_URI) {
      bgm.src = window.BGM_DATA_URI;
      bgm.load();
      if (bgmShouldPlay) startMusic();
      return;
    }
    embeddedMusicLoading = true;
    const script = document.createElement('script');
    script.src = 'music-b64.js';
    script.onload = function () {
      embeddedMusicLoading = false;
      if (!window.BGM_DATA_URI) { failMusic(); return; }
      bgm.src = window.BGM_DATA_URI;
      bgm.load();
      if (bgmShouldPlay) startMusic();
    };
    script.onerror = function () {
      embeddedMusicLoading = false;
      failMusic();
    };
    document.head.appendChild(script);
  }
  bgm.addEventListener('error', function () {
    // 仅本地文件加载失败时按需加载内嵌音源，网页部署不下载 Base64 脚本。
    if (window.location.protocol === 'file:' && bgm.src.indexOf('data:') !== 0) {
      loadEmbeddedMusic();
      return;
    }
    failMusic();
  });

  // 首次交互启动音乐（浏览器禁止自动播放）
  // v0.19：改为"只在游戏进行时播放"——由倒计时结束的 onRunStart 事件驱动
  let bgmShouldPlay = false;

  // ============ 页面切换 ============
  const SCREENS = ['home-screen', 'level-screen', 'settings-screen', 'help-screen'];
  const pauseOverlay = $('pause-overlay');
  const resultOverlay = $('result-overlay');
  const gameControls = $('in-game-controls');

  function show(sid) {
    SCREENS.forEach(function (id) { $(id).classList.toggle('hidden', id !== sid); });
  }
  function hideOverlays() {
    pauseOverlay.classList.add('hidden');
    resultOverlay.classList.add('hidden');
  }
  function showGameUI() {
    gameControls.classList.remove('hidden');
    document.body.classList.add('playing');
  }
  function hideGameUI() {
    gameControls.classList.add('hidden');
    document.body.classList.remove('playing');
  }
  function focusGame() { $('game').focus({ preventScroll: true }); }

  function updateHomeStats() {
    $('home-stats').textContent =
      '最高纪录 ' + G.getBest() + ' m · 最高关卡 第 ' + G.getBestLevel() + ' 关 · ' + G.getTotalStars() + ' / 30 星 · 🪙 ' + G.getTotalCoins();
  }
  function stopMusic() {
    bgmShouldPlay = false;
    pauseMusic();
    clearMusicRetry();
    updateMusicStatus();
  }
  function goHome() {
    stopMusic();
    hideOverlays();
    hideGameUI();
    show('home-screen');
    updateHomeStats();
    G.backToMenu();
  }
  function goLevels() {
    stopMusic();
    hideOverlays();
    hideGameUI();
    buildLevelGrid();
    show('level-screen');
    G.backToMenu();
  }
  function playLevel(n) {
    bgmShouldPlay = false;
    pauseMusic();
    unlockBgm();
    hideOverlays();
    showGameUI();
    SCREENS.forEach(function (id) { $(id).classList.add('hidden'); });
    G.startLevel(n);
    focusGame();
  }

  // ============ 首页按钮 ============
  $('btn-play').addEventListener('click', function () { playLevel(G.getBestLevel()); });
  $('btn-levels').addEventListener('click', function () { goLevels(); });
  $('btn-settings').addEventListener('click', function () { show('settings-screen'); });
  $('btn-help').addEventListener('click', function () { show('help-screen'); });
  $('btn-levels-back').addEventListener('click', goHome);
  $('btn-settings-back').addEventListener('click', goHome);
  $('btn-help-back').addEventListener('click', goHome);

  // ============ 选关网格 ============
  const levelGrid = $('level-grid');
  let newlyUnlocked = 0;

  function buildLevelGrid() {
    levelGrid.innerHTML = '';
    const stars = G.getStars();
    const bestLevel = G.getBestLevel();
    for (let i = 1; i <= 10; i++) {
      const unlocked = i <= bestLevel;
      const cleared = stars[i - 1] >= 1;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.disabled = !unlocked;
      btn.className = 'level-btn' + (unlocked ? '' : ' locked') + (cleared ? ' cleared' : '') + (i === newlyUnlocked ? ' new' : '');
      let inner = (cleared ? '<span class="crown">👑</span>' : '') + '第 ' + i + ' 关';
      if (unlocked) {
        let s = '';
        for (let k = 1; k <= 3; k++) s += k <= stars[i - 1] ? '★' : '☆';
        inner += '<span class="stars">' + s + '</span>';
      } else {
        inner += '<span class="lock">🔒</span>';
      }
      btn.innerHTML = inner;
      if (unlocked) {
        btn.addEventListener('click', function () { playLevel(i); });
      }
      levelGrid.appendChild(btn);
    }
    newlyUnlocked = 0;   // 弹跳动画只播一次
  }

  // ============ 结算面板 ============
  function showResult(isVictory, stats) {
    hideOverlays();
    hideGameUI();
    $('result-title').textContent = isVictory ? '🎉 恭喜通关！' : '💥 游戏结束';
    const lines = [];
    if (isVictory) {
      lines.push('10 个关卡全部完成！');
      lines.push('总距离 ' + Math.floor(stats.distance) + ' 米');
      lines.push('累计 ' + stats.stars + ' 颗星');
      if (stats.isNewRecord) lines.push('🎖 新距离纪录！');
    } else {
      lines.push('你跑了 ' + Math.floor(stats.distance) + ' 米 · 到达第 ' + stats.level + ' 关');
      lines.push('历史最高：第 ' + stats.bestLevel + ' 关 · 累计 ' + stats.stars + ' 颗星');
      if (stats.isNewRecord) lines.push('🎖 新距离纪录！');
      if (stats.newlyUnlocked > 0) lines.push('🔓 第 ' + stats.newlyUnlocked + ' 关已解锁！');
    }
    // v0.18：星级逐颗弹出
    let starRow = '<div class="result-stars">';
    const lastStars = stats.lastStars || 0;
    for (let k = 1; k <= 3; k++) {
      starRow += '<span class="rs" style="animation-delay:' + (k * 0.15) + 's">' + (k <= lastStars ? '⭐' : '☆') + '</span>';
    }
    starRow += '</div>';
    $('result-stats').innerHTML = starRow + lines.map(function (l) { return '<p>' + l + '</p>'; }).join('');
    resultOverlay.classList.remove('hidden');
    $('btn-retry').focus({ preventScroll: true });
  }

  $('btn-retry').addEventListener('click', function () {
    hideOverlays();
    showGameUI();
    G.restartLevel();
    focusGame();
  });
  $('btn-result-quit').addEventListener('click', goLevels);

  // ============ 暂停 ============
  $('btn-resume').addEventListener('click', function () { G.resume(); });
  $('btn-restart-level').addEventListener('click', function () {
    hideOverlays();
    showGameUI();
    G.restartLevel();
    focusGame();
  });
  $('btn-pause-quit').addEventListener('click', goLevels);
  $('pause-btn').addEventListener('click', function () { G.togglePause(); });

  // ============ 游戏事件钩子 ============
  G.setHooks({
    onLevelUp: function (info) { /* 过关横幅由画布绘制，星级已存档 */ },
    onUserGesture: function () {      // v0.19b：跳跃/点击等手势中重试音乐（绕过自动播放拦截）
      if (bgmShouldPlay && !musicFailed && bgm.paused) {
        applyMusicVolume();
        safePlay();
      }
      updateMusicStatus();
    },
    onRunStart: function () {           // v0.19：倒计时结束，音乐响起（从头播放）
      bgmShouldPlay = true;
      try { bgm.currentTime = 0; } catch (e) {}
      startMusic();
      updateMusicStatus();
    },
    onGameOver: function (stats) {
      bgmShouldPlay = false;            // v0.19：死亡即停止
      pauseMusic();
      updateMusicStatus();
      newlyUnlocked = stats.newlyUnlocked || 0;
      showResult(false, stats);
    },
    onVictory: function (stats) {
      bgmShouldPlay = false;            // v0.19：通关即停止
      pauseMusic();
      updateMusicStatus();
      newlyUnlocked = stats.newlyUnlocked || 0;
      showResult(true, stats);
    },
    onPauseChange: function (p) {
      if (p) {
        hideOverlays();
        pauseOverlay.classList.remove('hidden');
        $('btn-resume').focus({ preventScroll: true });
        pauseMusic();
      } else {
        pauseOverlay.classList.add('hidden');
        focusGame();
        if (bgmShouldPlay) resumeMusic();   // v0.19：倒计时中恢复不播放
      }
      updateMusicStatus();
    }
  });

  // ============ 设置：清除存档 ============
  let resetArmed = false;
  $('btn-reset').addEventListener('click', function () {
    if (!resetArmed) {
      resetArmed = true;
      $('btn-reset').textContent = '⚠️ 再点一次确认清除';
      setTimeout(function () { resetArmed = false; $('btn-reset').textContent = '🗑 清除存档'; }, 3000);
      return;
    }
    resetArmed = false;
    $('btn-reset').textContent = '🗑 清除存档';
    G.resetProgress();
    updateHomeStats();
  });

  // ============ 键盘：覆盖层快捷键 ============
  window.addEventListener('keydown', function (e) {
    if (e.code === 'KeyM') { toggleMusic(); return; }
    if (e.code === 'Space' || e.code === 'Enter') {
      if (!resultOverlay.classList.contains('hidden')) {
        e.preventDefault();
        hideOverlays();
        showGameUI();
        G.restartLevel();
        focusGame();
      } else if (!pauseOverlay.classList.contains('hidden')) {
        e.preventDefault();
        G.resume();
      }
    } else if (e.code === 'Escape') {
      if (!resultOverlay.classList.contains('hidden')) {
        resultOverlay.classList.add('hidden');
        goLevels();
      } else if (pauseOverlay.classList.contains('hidden') &&
                 (!$('level-screen').classList.contains('hidden') ||
                  !$('settings-screen').classList.contains('hidden') ||
                  !$('help-screen').classList.contains('hidden'))) {
        goHome();
      }
    }
  });

  // ============ 初始状态 ============
  // v0.21：所有按钮的点击音效（事件委托，含动态生成的选关卡片）
  document.addEventListener('click', function (e) {
    const btn = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!btn || btn.disabled) return;
    G.playUiClick();
  });

  updateHomeStats();
})();
