// ============================================================================
// KEYGEN//SID — Endless Zero-UI C64 SID Journey + Combinatorial Demoscene
// Connects the endless morphing SID keygen composer with the 4-layer
// combinatorial 384x272 PAL C64 demoscene synthesizer.
// ============================================================================
(() => {
  'use strict';

  const canvas = document.getElementById('demoCanvas');
  const startVeil = document.getElementById('startVeil');

  const engine = new window.SIDEngine();
  const composer = new window.KeygenComposer(engine);
  const demo = new window.C64DemoRenderer(canvas);

  // Drive emergent visual mutations, bar-4 escalations & raster wipes from the musical journey!
  composer.onJourneyEvent = (ev) => {
    demo.onJourneyEvent(ev);
  };
  composer.onBar = (barInSection) => {
    demo.onBarPulse(barInSection);
  };

  let started = false;
  let splashRunning = false;
  let muted = false;

  function beginDemo() {
    if (!started) {
      started = true;
      splashRunning = true;
      startVeil.classList.add('hidden');
      engine.playSplashSequence();
      demo.startSplash(() => {
        splashRunning = false;
        composer.start();
      });
      return;
    }
    if (splashRunning) return;
    if (composer.playing) composer.stop();
    else composer.start();
  }

  startVeil.addEventListener('click', () => beginDemo());
  startVeil.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      beginDemo();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (composer.playing) composer.handleVisibilityChange(document.hidden);
  });

  // Interactive pointer controls: drag to orbit/twist, click to mutate a visual layer
  let activePointerId = null;
  let lastX = 0, lastY = 0;
  let dragDist = 0;
  let downTime = 0;

  canvas.addEventListener('pointerdown', (e) => {
    if (activePointerId !== null) return;
    activePointerId = e.pointerId;
    canvas.setPointerCapture?.(e.pointerId);
    lastX = e.clientX;
    lastY = e.clientY;
    dragDist = 0;
    downTime = performance.now();
    demo.isDragging = true;
    canvas.classList.add('dragging');
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== activePointerId) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    dragDist += Math.hypot(dx, dy);
    if (dx !== 0 || dy !== 0) {
      demo.addDrag(dx / Math.max(320, window.innerWidth) * 3.0, dy / Math.max(240, window.innerHeight) * 2.2);
    }
  });

  function finishPointer(e, isCancel) {
    if (e.pointerId !== activePointerId) return;
    activePointerId = null;
    demo.isDragging = false;
    canvas.classList.remove('dragging');
    canvas.releasePointerCapture?.(e.pointerId);
    if (!isCancel && dragDist < 10 && (performance.now() - downTime) < 350) {
      demo.pulseClick();
    }
  }

  canvas.addEventListener('pointerup', (e) => finishPointer(e, false));
  canvas.addEventListener('pointercancel', (e) => finishPointer(e, true));

  // Invisible keyboard shortcuts (zero on-screen clutter)
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      beginDemo();
    } else if (e.key === 'n' || e.key === 'N') {
      composer.nextJourneyChapter();
      if (!composer.playing && started) composer.start();
    } else if (e.code === 'ArrowRight') {
      demo.randomizeScene(true);
    } else if (e.code === 'ArrowLeft') {
      demo.mutateRecipe(2);
    } else if (e.key === 'b' || e.key === 'B') {
      demo.triggerBasicWarp();
    } else if (e.key === 'm' || e.key === 'M') {
      muted = !muted;
      engine.setVolume(muted ? 0 : 0.78);
    } else if (e.key === 'f' || e.key === 'F') {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
      else document.exitFullscreen?.().catch(() => {});
    }
  });

  let lastTs = performance.now();
  let accumDt = 0;
  const FRAME_INTERVAL = 1 / 50;

  function frame(ts) {
    requestAnimationFrame(frame);
    if (document.hidden) {
      lastTs = ts;
      return;
    }
    const rawDt = Math.min(0.08, Math.max(0.001, (ts - lastTs) * 0.001));
    lastTs = ts;
    accumDt += rawDt;
    if (accumDt < FRAME_INTERVAL * 0.85) return;
    const dt = Math.min(0.05, accumDt);
    accumDt = 0;

    let viz;
    if (composer.playing) {
      viz = engine.sampleViz(dt);
    } else {
      const b = 0.5 + 0.5 * Math.sin(ts * 0.0022);
      viz = {
        kick: b * 0.25, snare: 0, hat: 0, leadGate: b * 0.45, leadPitch: 0.5,
        leadBend: 0, lead2Gate: 0, bassHit: b * 0.2, arpEnergy: 0.2, energy: 0.2 + b * 0.15, sectionPulse: 0,
      };
    }
    demo.updateAudio(viz, engine.regs, engine.timeBuf);
    demo.liveTelemetry = {
      bpm: Math.round(composer.bpm),
      state: composer.stateName,
      cut: Math.round(engine.filterCutoff),
    };

    const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    const vpW = Math.max(384, Math.round(window.innerWidth * dpr));
    const vpH = Math.max(272, Math.round(window.innerHeight * dpr));
    demo.render(dt, vpW, vpH);
  }

  requestAnimationFrame(frame);

  window.KEYGEN_SID = { engine, composer, demo };
})();
