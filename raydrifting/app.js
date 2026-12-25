// ============================================================================
// PHASE//FIELD — Endless Zero-UI Audiovisual Installation
// Connects the nonstop wandering analog/microsound composer with the 2-pass
// 1991 Bryce/VHS renderer (480x360 retro raytracer -> full-res NTSC YIQ +
// CCD temporal ghosting + analog scene transitions + fading VCR OSD).
// ============================================================================
(() => {
  'use strict';

  const canvas = document.getElementById('bryceCanvas');
  const startVeil = document.getElementById('startVeil');
  const vcrOsd = document.getElementById('vcrOsd');
  const osdStatus = document.getElementById('osdStatus');
  const osdTimecode = document.getElementById('osdTimecode');

  const host = new window.PhaseAudioHost();
  const composer = new window.PhaseFieldComposer(host);
  composer.drift = true;

  let renderer = null;
  try {
    renderer = new window.BryceVHSRenderer(canvas);
  } catch (err) {
    console.error('BRYCE//VHS init error:', err);
  }

  let started = false;
  let muted = false;
  let tapeSeconds = Math.floor(Math.random() * 5400); // Drifting found-tape timecode offset
  let osdHideTimer = null;

  function fmtTimecode(sec) {
    const s = Math.floor(sec) % 86400;
    const hh = String(Math.floor(s / 3600)).padStart(2, '0');
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }

  function showOsd(statusText, durationMs = 5200) {
    osdStatus.textContent = statusText || (composer.playing ? (muted ? 'MUTE' : 'PLAY \u25B8') : 'PAUSE \u2016');
    osdTimecode.textContent = fmtTimecode(tapeSeconds);

    vcrOsd.classList.add('visible');
    if (osdHideTimer) clearTimeout(osdHideTimer);
    osdHideTimer = setTimeout(() => {
      vcrOsd.classList.remove('visible');
    }, durationMs);
  }

  if (renderer) {
    renderer.onDioramaChange = () => {
      if (started) showOsd(composer.playing ? (muted ? 'MUTE' : 'PLAY \u25B8') : 'PAUSE \u2016', 5000);
    };
  }

  // Sync every smooth audio song transition directly with an 8-second analog Bryce visual dissolve!
  composer.onTransitionStart = () => {
    if (renderer) renderer.triggerTransition();
  };

  async function beginTransmission() {
    if (!started) {
      started = true;
      startVeil.classList.add('hidden');
      await composer.start();
      showOsd('PLAY \u25B8', 6200);
      return;
    }
    if (composer.playing) {
      composer.stop();
      showOsd('PAUSE \u2016', 4200);
    } else {
      await composer.start();
      showOsd(muted ? 'MUTE' : 'PLAY \u25B8', 4800);
    }
  }

  startVeil.addEventListener('click', () => { beginTransmission(); });
  startVeil.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      beginTransmission();
    }
  });

  // Resync audio clock cleanly when returning from a background tab (prevents backlog bursts!)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && composer.playing) {
      composer.resyncClock();
      if (host.ctx && host.ctx.state === 'suspended') {
        host.ctx.resume().catch(() => {});
      }
    }
  });

  // Interactive Mouse & Touch Controls:
  //   - Drag anywhere to orbit the landscape smoothly around the objects (with syrupy inertia)
  //   - Click / tap any 3D object to give it a tactile spin + soft harmonic shimmer!
  let activePointerId = null;
  let downX = 0, downY = 0, lastX = 0, lastY = 0;
  let totalDragDist = 0;
  let downTime = 0;

  canvas.addEventListener('pointerdown', (e) => {
    if (activePointerId !== null) return;
    activePointerId = e.pointerId;
    canvas.setPointerCapture?.(e.pointerId);
    downX = lastX = e.clientX;
    downY = lastY = e.clientY;
    totalDragDist = 0;
    downTime = performance.now();
    if (renderer) renderer.isDragging = true;
    canvas.classList.add('dragging');
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== activePointerId) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    totalDragDist += Math.hypot(dx, dy);
    if (renderer && (dx !== 0 || dy !== 0)) {
      const yawScale = 3.2 / Math.max(360, window.innerWidth);
      const pitchScale = 2.0 / Math.max(360, window.innerHeight);
      renderer.addCameraDrag(-dx * yawScale, dy * pitchScale);
    }
  });

  function finishPointer(e, isCancel = false) {
    if (e.pointerId !== activePointerId) return;
    activePointerId = null;
    if (renderer) renderer.isDragging = false;
    canvas.classList.remove('dragging');
    canvas.releasePointerCapture?.(e.pointerId);

    // Tap / Click (minimal drag distance) -> ray-pick objects and give the hit object a spin!
    if (!isCancel && totalDragDist < 10 && (performance.now() - downTime) < 380 && renderer) {
      const rect = canvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
      const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
      const hitIdx = renderer.spinObjectAt(nx, ny);
      if (hitIdx >= 0 && composer.playing && !muted) {
        composer.playTouchHarmonic();
      }
    }
  }

  canvas.addEventListener('pointerup', (e) => finishPointer(e, false));
  canvas.addEventListener('pointercancel', (e) => finishPointer(e, true));

  // Subtle invisible keyboard controls (zero on-screen clutter)
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      beginTransmission();
    } else if (e.key === 'n' || e.key === 'N') {
      // Smoothly exhales current song + launches synced Bryce analog dissolve (zero clash!)
      if (composer.playing) {
        composer.newState();
      } else {
        if (renderer) renderer.triggerTransition();
        composer.newState();
      }
      if (started) showOsd('PLAY \u25B8', 4800);
    } else if (e.key === 'v' || e.key === 'V') {
      showOsd(null, 5000);
    } else if (e.key === 'm' || e.key === 'M') {
      muted = !muted;
      host.setVolume(muted ? 0 : 0.80);
      showOsd(muted ? 'MUTE' : 'PLAY \u25B8', 3600);
    } else if (e.key === 'f' || e.key === 'F') {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    }
  });

  // Keep GPU whisper-quiet: cap post-pass pixel density at 1.25x and target ~40fps
  let lastTs = performance.now();
  let accumDt = 0;
  let lastTcInt = -1;
  const FRAME_INTERVAL = 1 / 40;

  function frame(ts) {
    requestAnimationFrame(frame);
    const rawDt = Math.min(0.08, Math.max(0.001, (ts - lastTs) * 0.001));
    lastTs = ts;
    accumDt += rawDt;
    if (accumDt < FRAME_INTERVAL * 0.88) return;
    const dt = Math.min(0.06, accumDt);
    accumDt = 0;

    if (composer.playing) {
      tapeSeconds += dt;
      const tcInt = Math.floor(tapeSeconds);
      if (tcInt !== lastTcInt && vcrOsd.classList.contains('visible')) {
        lastTcInt = tcInt;
        osdTimecode.textContent = fmtTimecode(tapeSeconds);
      }
    }

    if (!renderer) return;

    // Feed syrupy midrange bands (250Hz - 4kHz) into Bryce-VHS
    let bands;
    if (composer.playing && host.ready) {
      bands = host.getMidrangeBands();
    } else {
      // Quiet ambient breathing while waiting on the start veil
      const breath = 0.5 + 0.5 * Math.sin(ts * 0.00045);
      bands = {
        warmth: 0.14 + breath * 0.08,
        shimmer: 0.10 + breath * 0.08,
        air: 0.08,
        wash: 0.22 + breath * 0.10,
      };
    }
    renderer.updateAudio(dt, bands);

    // Full-viewport dimensions (capped DPR <= 1.25 keeps laptop fans silent!)
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    const vpW = Math.max(320, Math.round(window.innerWidth * dpr));
    const vpH = Math.max(240, Math.round(window.innerHeight * dpr));
    renderer.render(dt, vpW, vpH);
  }

  requestAnimationFrame(frame);

  // Clean global handle for optional inspection/console control
  window.PHASE_FIELD = {
    host,
    composer,
    renderer,
    nextDiorama: (idx, mode) => renderer && renderer.triggerTransition(idx, mode),
  };
})();
