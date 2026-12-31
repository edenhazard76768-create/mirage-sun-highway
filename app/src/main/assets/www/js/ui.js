/* ==========================================================================
   MIRAGE: SUN HIGHWAY — UI Controller, Tachometer, Radar, Touch & Keyboard
   ========================================================================== */
(function () {
  'use strict';

  const BEST_KEY = 'mirage_horizon_best_v1';
  const MUTE_KEY = 'mirage_horizon_mute_v1';
  const QUAL_KEY = 'mirage_horizon_qual_v1';

  const $ = (id) => document.getElementById(id);

  let engine;
  let bestScore = Number(localStorage.getItem(BEST_KEY) || 0);
  let muted = localStorage.getItem(MUTE_KEY) === '1';
  let quality = localStorage.getItem(QUAL_KEY) || 'ultra';
  let calloutTimeout = null;
  let speedCtx = null;

  function setActiveScreen(name) {
    $('menuOverlay').classList.toggle('active', name === 'menu');
    $('hudOverlay').classList.toggle('active', name === 'playing' || name === 'paused');
    $('pauseOverlay').classList.toggle('active', name === 'paused');
    $('gameOverOverlay').classList.toggle('active', name === 'gameover');
  }

  function showCallout(text, sub, tone) {
    const el = $('calloutBanner');
    $('calloutText').textContent = text;
    $('calloutSub').textContent = sub || '';
    el.className = 'callout ' + (tone === 'gold' ? 'gold' : '');
    clearTimeout(calloutTimeout);
    calloutTimeout = setTimeout(() => el.classList.add('hidden'), 1550);
  }

  function drawRpmGauge(rpm, nitroActive) {
    const c = $('rpmCanvas');
    const ctx = c.getContext('2d');
    const w = c.width, h = c.height;
    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.72;
    const r = Math.min(w * 0.40, h * 0.60);
    const startA = Math.PI * 0.94;
    const endA = Math.PI * 2.06;
    const span = endA - startA;

    // Background track
    ctx.lineCap = 'round';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, startA, endA);
    ctx.stroke();

    // Redline hint arc
    ctx.strokeStyle = 'rgba(255,60,48,0.45)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, startA + span * 0.78, endA);
    ctx.stroke();

    // Active RPM fill arc
    const grad = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
    if (nitroActive) {
      grad.addColorStop(0, '#00b4ff');
      grad.addColorStop(1, '#a6f4ff');
    } else {
      grad.addColorStop(0, '#ffd464');
      grad.addColorStop(0.75, '#ff8b1f');
      grad.addColorStop(1, '#ff3526');
    }
    ctx.strokeStyle = grad;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(cx, cy, r, startA, startA + span * Math.max(0.03, Math.min(1, rpm)));
    ctx.stroke();
  }

  function drawRadar(data) {
    const c = $('radarCanvas');
    const ctx = c.getContext('2d');
    const W = c.width, H = c.height;
    const cx = W * 0.5, cy = H * 0.74;
    ctx.clearRect(0, 0, W, H);

    // Subtle radar sweep grid rings
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1;
    for (const r of [26, 48, 70]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, Math.PI, Math.PI * 2);
      ctx.stroke();
    }

    // Road curve ahead
    const scaleX = 2.0;
    const scaleZ = 0.56;
    const pS = data.playerS;
    const pRoadX = MMath.trackX(pS);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let ds = -12; ds <= 140; ds += 14) {
      const rx = cx + (MMath.trackX(pS + ds) - pRoadX) * 0.65;
      const ry = cy - ds * scaleZ;
      if (ds === -12) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.stroke();

    // Nearby traffic dots
    const traffic = data.traffic;
    for (let i = 0; i < traffic.length; i++) {
      const tc = traffic[i];
      const ds = tc.s - pS;
      if (ds < -14 || ds > 145) continue;
      const rx = cx + (MMath.trackX(tc.s) - pRoadX) * 0.65 + tc.lat * scaleX * 0.48;
      const ry = cy - ds * scaleZ;
      ctx.fillStyle = tc.type === 'truck' ? '#ff6b4a' : '#ffd25a';
      ctx.beginPath();
      ctx.arc(rx, ry, tc.type === 'truck' ? 4.2 : 3.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player chevron
    const px = cx + data.playerLat * scaleX * 0.48;
    ctx.fillStyle = '#38d9ff';
    ctx.beginPath();
    ctx.moveTo(px, cy - 6);
    ctx.lineTo(px - 4.8, cy + 5);
    ctx.lineTo(px + 4.8, cy + 5);
    ctx.closePath();
    ctx.fill();
  }

  function drawSpeedLines(speedKmh, nitroActive) {
    const c = $('speedLinesCanvas');
    if (!speedCtx) speedCtx = c.getContext('2d');
    const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== w || c.height !== h) {
      c.width = w; c.height = h;
    }
    speedCtx.clearRect(0, 0, w, h);
    const intensity = Math.max(0, (speedKmh - 210) / 170) + (nitroActive ? 0.55 : 0);
    if (intensity <= 0.05) return;

    const cx = w * 0.5, cy = h * 0.48;
    const count = Math.min(28, Math.floor(intensity * 20));
    speedCtx.strokeStyle = nitroActive
      ? `rgba(110, 232, 255, ${Math.min(0.45, intensity * 0.25)})`
      : `rgba(255, 224, 175, ${Math.min(0.28, intensity * 0.16)})`;
    speedCtx.lineWidth = 1.6;
    const t = performance.now() * 0.008;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.sin(t + i * 3.1) * 0.06;
      const r0 = Math.min(w, h) * (0.34 + ((i * 37 + t * 18) % 10) * 0.025);
      const r1 = r0 + 55 + intensity * 65;
      speedCtx.beginPath();
      speedCtx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      speedCtx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      speedCtx.stroke();
    }
  }

  function updateMuteUI() {
    $('btnMuteMenu').classList.toggle('off', muted);
    $('btnMuteHud').classList.toggle('off', muted);
  }

  function updateQualityUI() {
    $('btnQualityMenu').textContent = quality.toUpperCase();
    $('selQuality').value = quality;
  }

  function init() {
    $('bestScoreMenu').textContent = bestScore.toLocaleString('en-US');

    try {
      engine = new MirageEngine(
        $('gameCanvas'),
        (hud) => {
          $('fpsBadgeMenu').textContent = `${hud.fps} FPS`;
          $('fpsBadgeHud').textContent = `${hud.fps} FPS`;
          if (hud.state !== 'playing') {
            drawSpeedLines(0, false);
            return;
          }
          $('hudScore').textContent = hud.score.toLocaleString('en-US');
          $('hudDist').textContent = hud.distanceKm.toFixed(1);
          $('hudSpeed').textContent = hud.speedKmh;
          $('hudGear').textContent = hud.gear;
          $('hudNitroFill').style.width = hud.nitro + '%';
          $('fxVignette').classList.toggle('nitro', hud.nitroActive);

          const isCP = hud.mode === 'checkpoint';
          $('hudTimeWrap').classList.toggle('hidden', !isCP);
          $('hudHpWrap').classList.toggle('hidden', isCP);
          if (isCP) {
            $('hudTime').textContent = Math.ceil(hud.timeLeft);
          } else {
            $('hudHpFill').style.width = hud.hp + '%';
          }

          if (hud.driftScore > 20) {
            $('driftBadge').classList.remove('hidden');
            $('driftPoints').textContent = '+' + hud.driftScore.toLocaleString('en-US');
            $('driftMult').textContent = '×' + hud.driftCombo;
          } else {
            $('driftBadge').classList.add('hidden');
          }

          drawRpmGauge(hud.rpm, hud.nitroActive);
          drawRadar(hud);
          drawSpeedLines(hud.speedKmh, hud.nitroActive);
        },
        (evt, payload) => {
          if (evt === 'start') {
            setActiveScreen('playing');
            if (window.AndroidBridge && window.AndroidBridge.setKeepScreenOn) {
              window.AndroidBridge.setKeepScreenOn(true);
            }
          } else if (evt === 'banner') {
            showCallout(payload.text, payload.sub, payload.tone);
          } else if (evt === 'crash') {
            const fl = $('crashFlash');
            fl.classList.add('show');
            setTimeout(() => fl.classList.remove('show'), 180);
          } else if (evt === 'gameover') {
            const s = payload.stats;
            const isBest = s.score > bestScore;
            if (isBest) {
              bestScore = s.score;
              localStorage.setItem(BEST_KEY, String(bestScore));
              $('bestScoreMenu').textContent = bestScore.toLocaleString('en-US');
            }
            $('goReason').textContent = payload.reason === 'time' ? 'انتهى الوقت' : 'تعطلت المركبة';
            $('goScore').textContent = s.score.toLocaleString('en-US');
            $('goNewBest').classList.toggle('hidden', !isBest);
            $('goMaxSpeed').textContent = Math.round(s.maxSpeedKmh) + ' كم/س';
            $('goDist').textContent = s.distanceKm.toFixed(2) + ' كم';
            $('goNear').textContent = s.nearMisses;
            $('goDrift').textContent = Math.round(s.longestDrift) + ' م';
            setActiveScreen('gameover');
          }
        }
      );
    } catch (err) {
      console.error(err);
      $('errorBox').classList.remove('hidden');
      return;
    }

    engine.setMuted(muted);
    engine.setQuality(quality);
    updateMuteUI();
    updateQualityUI();

    window.addEventListener('resize', () => engine.resize());

    // Menu selectors
    document.querySelectorAll('#carSelector .seg').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#carSelector .seg').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        engine.setCar(btn.dataset.car);
      });
    });

    document.querySelectorAll('#timeSelector .seg').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#timeSelector .seg').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        engine.setTime(btn.dataset.time);
      });
    });

    document.querySelectorAll('#modeSelector .seg').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#modeSelector .seg').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        engine.setMode(btn.dataset.mode);
      });
    });

    $('btnStart').addEventListener('click', () => engine.startGame());
    $('btnReplay').addEventListener('click', () => engine.startGame());
    $('btnRestartPause').addEventListener('click', () => engine.startGame());

    const toggleMute = () => {
      muted = !muted;
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      engine.setMuted(muted);
      updateMuteUI();
    };
    $('btnMuteMenu').addEventListener('click', toggleMute);
    $('btnMuteHud').addEventListener('click', toggleMute);

    const cycleQuality = () => {
      const order = ['ultra', 'high', 'smooth'];
      quality = order[(order.indexOf(quality) + 1) % order.length];
      localStorage.setItem(QUAL_KEY, quality);
      engine.setQuality(quality);
      updateQualityUI();
    };
    $('btnQualityMenu').addEventListener('click', cycleQuality);
    $('selQuality').addEventListener('change', (e) => {
      quality = e.target.value;
      localStorage.setItem(QUAL_KEY, quality);
      engine.setQuality(quality);
      updateQualityUI();
    });

    $('chkAutoThrottle').addEventListener('change', (e) => engine.setAutoThrottle(e.target.checked));

    $('btnCam').addEventListener('click', () => {
      const mode = engine.cycleCamera();
      const names = ['خلف السيارة', 'كاميرا قريبة', 'داخل القمرة', 'سينمائي'];
      showCallout(names[mode], 'تبديل المنظور', 'cyan');
    });

    $('btnLights').addEventListener('click', () => {
      const on = engine.toggleHeadlights();
      $('btnLights').classList.toggle('off', !on);
      showCallout(on ? 'المصابيح: تشغيل' : 'المصابيح: إيقاف', '', 'cyan');
    });

    const togglePause = () => {
      const st = engine.togglePause();
      setActiveScreen(st);
    };
    $('btnPause').addEventListener('click', togglePause);
    $('btnResume').addEventListener('click', togglePause);

    const goMenu = () => {
      engine.returnToMenu();
      setActiveScreen('menu');
    };
    $('btnMenuPause').addEventListener('click', goMenu);
    $('btnMenuGo').addEventListener('click', goMenu);

    // Expose hook for Android hardware Back button
    window.onAndroidBack = () => {
      if (engine.state === 'playing') {
        togglePause();
        return true;
      } else if (engine.state === 'paused') {
        togglePause();
        return true;
      } else if (engine.state === 'gameover') {
        goMenu();
        return true;
      }
      return false;
    };

    // Multi-touch pointer controls
    const bindHold = (id, key) => {
      const el = $(id);
      const setVal = (v) => {
        engine.input[key] = v;
        el.classList.toggle('pressed', v > 0);
      };
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); engine.audio.unlock(); setVal(1); });
      el.addEventListener('pointerup', (e) => { e.preventDefault(); setVal(0); });
      el.addEventListener('pointercancel', () => setVal(0));
      el.addEventListener('lostpointercapture', () => setVal(0));
    };
    bindHold('tLeft', 'left');
    bindHold('tRight', 'right');
    bindHold('tDrift', 'drift');
    bindHold('tNitro', 'nitro');

    // Keyboard controls
    const keyMap = {
      ArrowLeft: 'left', KeyA: 'left',
      ArrowRight: 'right', KeyD: 'right',
      ArrowUp: 'accel', KeyW: 'accel',
      ArrowDown: 'brake', KeyS: 'brake',
      Space: 'drift',
      ShiftLeft: 'nitro', ShiftRight: 'nitro',
    };
    window.addEventListener('keydown', (e) => {
      if (keyMap[e.code]) {
        e.preventDefault();
        engine.audio.unlock();
        engine.input[keyMap[e.code]] = 1;
      } else if (e.code === 'KeyC') {
        $('btnCam').click();
      } else if (e.code === 'KeyL') {
        $('btnLights').click();
      } else if (e.code === 'KeyP' || e.code === 'Escape') {
        if (engine.state === 'playing' || engine.state === 'paused') togglePause();
      } else if (e.code === 'Enter' && engine.state === 'menu') {
        engine.startGame();
      }
    });
    window.addEventListener('keyup', (e) => {
      if (keyMap[e.code]) {
        engine.input[keyMap[e.code]] = 0;
      }
    });

    // Expose read-only diagnostics for automated verification
    window.__MIRAGE__ = { engine, setActiveScreen };
  }

  window.addEventListener('DOMContentLoaded', init);
})();
