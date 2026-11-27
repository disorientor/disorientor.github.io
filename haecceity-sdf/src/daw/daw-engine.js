/**
 * Haecceity // SDF — Studio DAW & Spatial Sequencing Engine (`daw-engine.js`)
 *
 * Implements:
 *  1. Studio Core:
 *     - Master Clock, BPM Lock, Tap Tempo, and Bar-Quantized Scene Switching
 *     - 4-Channel Stem Mixer (Kick, Break/Drums, Unstable Synth, Room FX) with Mute & Solo
 *     - 5-Lane x 16-Step Live Pattern Editor (synced 2-way with 3D Step Pillars & Tab Console)
 *     - 8 Quantized Scene Bank Slots (Ableton Session View style)
 *  2. Spatial / Diegetic DAW (Zero UI needed):
 *     - 3D 16-Step Sequencer Arc (summonable in-world SDF monoliths; shoot to edit groove!)
 *     - 3D Automation Path Looper (record walk + weapon automation; glowing playhead orb replays it!)
 */

import { computeCameraBasis } from '../sdf/sdf-vm.js';

export const SCENE_SLOTS = 8;
export const STEP_COUNT = 16;

// 5 Editable Lanes mapped to Haecceity's Kick + DrumVoice slots
export const PATTERN_LANES = [
  { id: 'kick',  label: 'KCK', drumSlot: -1 },
  { id: 'snare', label: 'SNR', drumSlot: 1 },
  { id: 'ghost', label: 'GST', drumSlot: 2 },
  { id: 'hat',   label: 'HAT', drumSlot: 3 },
  { id: 'perc',  label: 'PRC', drumSlot: 5 },
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class DawEngine {
  constructor() {
    // Master transport & tempo lock
    this.bpmLock = null; // null = follow sector BPM; number = locked BPM (DJ-sync across sectors!)
    this.currentBpm = 148;
    this.stepPhase = 0; // continuous 16th-note counter
    this.currentStep = 0; // 0..15
    this.barCount = 0;
    this.tapTimes = [];

    // 4-Channel Stem Mixer
    this.mixer = {
      kick:     { gain: 0.66, mute: false, solo: false },
      drum:     { gain: 0.82, mute: false, solo: false },
      unstable: { gain: 0.42, mute: false, solo: false },
      chamber:  { gain: 0.14, mute: false, solo: false },
    };

    // Per-cell user pattern overrides: null = use break/Haecceity default, number = override value
    this.stepOverrides = {
      kick:  new Array(STEP_COUNT).fill(null),
      snare: new Array(STEP_COUNT).fill(null),
      ghost: new Array(STEP_COUNT).fill(null),
      hat:   new Array(STEP_COUNT).fill(null),
      perc:  new Array(STEP_COUNT).fill(null),
    };

    // Last rendered effective pattern (for Tab Console & 3D Step Pillar heights)
    this.effectivePattern = {
      kick:  new Array(STEP_COUNT).fill(0),
      snare: new Array(STEP_COUNT).fill(0),
      ghost: new Array(STEP_COUNT).fill(0),
      hat:   new Array(STEP_COUNT).fill(0),
      perc:  new Array(STEP_COUNT).fill(0),
    };

    // 8 Quantized Scene Bank Slots
    this.scenes = new Array(SCENE_SLOTS).fill(null);
    this.activeSceneSlot = -1;
    this.queuedSceneSlot = -1;

    // Spatial DAW #1: 3D 16-Step Sequencer Arc
    this.stepRing = {
      active: false,
      origin: [0, -1.5625, 0],
      yaw: 0,
      radius: 3.15,
    };

    // Spatial DAW #2: 3D Automation Path Looper
    this.pathLooper = {
      mode: 'idle', // 'idle' | 'recording' | 'playing'
      samples: [],  // { tNorm, pos:[x,y,z], yaw, pitch, weaponMod }
      recTime: 0,
      loopDuration: 0,
      playTime: 0,
      sampleAccum: 0,
      orbPos: [0, 0, 0],
    };

    // Pre-allocated uniform buffers for WebGL2 renderer
    this.stepRingOriginVec = new Float32Array(4); // (x, floorH, z, active)
    this.stepRingMetaVec = new Float32Array(4);   // (yaw, currentStep, radius, 0)
    this.stepHeightsArr = new Float32Array(STEP_COUNT);
    this.pathOrbVec = new Float32Array(4);        // (x, y, z, mode: 0/1/2)
    this.pathNodesArr = new Float32Array(8 * 4);  // 8 spline markers
  }

  // =========================================================================
  // BPM LOCK & TAP TEMPO
  // =========================================================================
  setBpmLock(bpmOrNull) {
    if (bpmOrNull === null || bpmOrNull === undefined) {
      this.bpmLock = null;
    } else {
      this.bpmLock = Math.round(clamp(Number(bpmOrNull) || 132, 40, 230));
      this.currentBpm = this.bpmLock;
    }
  }

  tapTempo(nowMs = performance.now()) {
    if (this.tapTimes.length > 0 && nowMs - this.tapTimes[this.tapTimes.length - 1] > 2000) {
      this.tapTimes = [];
    }
    this.tapTimes.push(nowMs);
    if (this.tapTimes.length > 5) this.tapTimes.shift();
    if (this.tapTimes.length >= 2) {
      let sum = 0;
      for (let i = 1; i < this.tapTimes.length; i++) sum += this.tapTimes[i] - this.tapTimes[i - 1];
      const avgMs = sum / (this.tapTimes.length - 1);
      const bpm = Math.round(clamp(60000 / Math.max(250, avgMs), 40, 230));
      this.setBpmLock(bpm);
      return bpm;
    }
    return this.bpmLock || this.currentBpm;
  }

  // =========================================================================
  // 4-CHANNEL STEM MIXER (MUTE / SOLO / GAIN)
  // =========================================================================
  setStemGain(stem, val) {
    if (!this.mixer[stem]) return;
    this.mixer[stem].gain = clamp(Number(val) || 0, 0, 1.2);
  }

  toggleStemMute(stem) {
    if (!this.mixer[stem]) return;
    this.mixer[stem].mute = !this.mixer[stem].mute;
  }

  toggleStemSolo(stem) {
    if (!this.mixer[stem]) return;
    this.mixer[stem].solo = !this.mixer[stem].solo;
  }

  getEffectiveMixGains() {
    const anySolo = Object.values(this.mixer).some((ch) => ch.solo);
    const eff = (ch) => {
      if (ch.mute) return 0;
      if (anySolo && !ch.solo) return 0;
      return ch.gain;
    };
    const drumEff = eff(this.mixer.drum);
    return {
      haecceity: {
        kickGain: eff(this.mixer.kick),
        drumGain: drumEff,
        idmGain: drumEff > 0 ? clamp(drumEff * 1.12, 0, 1.0) : 0,
        unstableGain: eff(this.mixer.unstable),
      },
      chamber: {
        chamberGain: eff(this.mixer.chamber),
      },
    };
  }

  // =========================================================================
  // 16-STEP PATTERN OVERRIDES (2-WAY SYNC: TAB CONSOLE <-> 3D PILLARS)
  // =========================================================================
  toggleStepCell(laneId, stepIdx) {
    const arr = this.stepOverrides[laneId];
    if (!arr || stepIdx < 0 || stepIdx >= STEP_COUNT) return;
    const eff = this.effectivePattern[laneId]?.[stepIdx] || 0;
    if (laneId === 'kick') {
      arr[stepIdx] = eff > 0 ? 0 : 2;
    } else {
      arr[stepIdx] = eff > 0.05 ? 0 : 0.92;
    }
  }

  clearStepOverrides() {
    for (const lane of PATTERN_LANES) {
      this.stepOverrides[lane.id].fill(null);
    }
  }

  applyDawToFrame(frame) {
    if (!frame) return frame;
    const out = {
      ...frame,
      bpm: this.bpmLock !== null ? this.bpmLock : frame.bpm,
      kickPattern: Array.isArray(frame.kickPattern) ? [...frame.kickPattern] : new Array(16).fill(0),
      drumPattern: Array.isArray(frame.drumPattern)
        ? frame.drumPattern.map((r) => (Array.isArray(r) ? [...r] : new Array(16).fill(0)))
        : Array.from({ length: 8 }, () => new Array(16).fill(0)),
    };

    this.currentBpm = out.bpm;

    // Apply Kick overrides
    for (let s = 0; s < STEP_COUNT; s++) {
      if (this.stepOverrides.kick[s] !== null) {
        out.kickPattern[s] = this.stepOverrides.kick[s];
      }
      this.effectivePattern.kick[s] = out.kickPattern[s] || 0;
    }

    // Apply Drum lane overrides
    for (const lane of PATTERN_LANES) {
      if (lane.drumSlot < 0) continue;
      const ov = this.stepOverrides[lane.id];
      const row = out.drumPattern[lane.drumSlot];
      for (let s = 0; s < STEP_COUNT; s++) {
        if (ov[s] !== null) row[s] = ov[s];
        this.effectivePattern[lane.id][s] = row[s] || 0;
      }
    }

    // Update 3D Step Pillar heights (weighted composite of active voices per step)
    for (let s = 0; s < STEP_COUNT; s++) {
      const k = (this.effectivePattern.kick[s] || 0) * 0.48;
      const sn = (this.effectivePattern.snare[s] || 0) * 0.72;
      const gh = (this.effectivePattern.ghost[s] || 0) * 0.35;
      const ht = (this.effectivePattern.hat[s] || 0) * 0.30;
      const pr = (this.effectivePattern.perc[s] || 0) * 0.42;
      this.stepHeightsArr[s] = clamp(0.18 + Math.max(k, sn, gh, ht, pr) * 1.45, 0.18, 1.85);
    }

    return out;
  }

  // =========================================================================
  // 8 QUANTIZED SCENE BANK SLOTS
  // =========================================================================
  saveScene(slotIdx, snapshot) {
    if (slotIdx < 0 || slotIdx >= SCENE_SLOTS) return false;
    this.scenes[slotIdx] = {
      slot: slotIdx,
      savedAt: Date.now(),
      tape: new Uint8Array(snapshot.tape),
      seed16: snapshot.seed16,
      archetype: snapshot.archetype,
      breakCycleIdx: snapshot.breakCycleIdx ?? -1,
      soundCfg: { ...(snapshot.soundCfg || {}) },
      weaponMod: { ...(snapshot.weaponMod || {}) },
      bpmLock: this.bpmLock,
      stepOverrides: {
        kick: [...this.stepOverrides.kick],
        snare: [...this.stepOverrides.snare],
        ghost: [...this.stepOverrides.ghost],
        hat: [...this.stepOverrides.hat],
        perc: [...this.stepOverrides.perc],
      },
      label: snapshot.label || `SCN ${slotIdx + 1}`,
    };
    this.activeSceneSlot = slotIdx;
    return true;
  }

  queueScene(slotIdx, { immediate = false } = {}) {
    if (slotIdx < 0 || slotIdx >= SCENE_SLOTS || !this.scenes[slotIdx]) return null;
    if (immediate) {
      this.queuedSceneSlot = -1;
      this.activeSceneSlot = slotIdx;
      return this.restoreSceneOverrides(slotIdx);
    }
    this.queuedSceneSlot = slotIdx;
    return null;
  }

  restoreSceneOverrides(slotIdx) {
    const sc = this.scenes[slotIdx];
    if (!sc) return null;
    this.activeSceneSlot = slotIdx;
    if (sc.bpmLock !== undefined) this.bpmLock = sc.bpmLock;
    if (sc.stepOverrides) {
      for (const lane of PATTERN_LANES) {
        if (sc.stepOverrides[lane.id]) {
          this.stepOverrides[lane.id] = [...sc.stepOverrides[lane.id]];
        }
      }
    }
    return sc;
  }

  // =========================================================================
  // SPATIAL DAW #1: 3D 16-STEP SEQUENCER ARC
  // =========================================================================
  toggleStepRing(cam, floorH = -1.5625) {
    this.stepRing.active = !this.stepRing.active;
    if (this.stepRing.active) {
      this.stepRing.origin = [cam.pos[0], floorH, cam.pos[2]];
      this.stepRing.yaw = cam.yaw || 0;
    }
    this.packUniforms();
    return this.stepRing.active;
  }

  getStepPillarPos(stepIdx) {
    // 16 pillars arranged in a 220° semicircle in front of the player!
    const u = stepIdx / (STEP_COUNT - 1);
    const localAng = (u - 0.5) * (Math.PI * 1.18);
    const ang = this.stepRing.yaw + localAng;
    const r = this.stepRing.radius;
    const px = this.stepRing.origin[0] + Math.sin(ang) * r;
    const pz = this.stepRing.origin[2] - Math.cos(ang) * r;
    const h = this.stepHeightsArr[stepIdx] || 0.35;
    return [px, this.stepRing.origin[1] + h * 0.5, pz, h];
  }

  pickStepPillarAtNdc(cam, ndcX, ndcY, aspect) {
    if (!this.stepRing.active) return null;
    const basis = computeCameraBasis(cam);
    const ux = ndcX * aspect;
    const uy = ndcY;
    let rdx = basis.forward[0] * basis.fovScale + basis.right[0] * ux + basis.up[0] * uy;
    let rdy = basis.forward[1] * basis.fovScale + basis.right[1] * ux + basis.up[1] * uy;
    let rdz = basis.forward[2] * basis.fovScale + basis.right[2] * ux + basis.up[2] * uy;
    const inv = 1 / Math.max(1e-6, Math.hypot(rdx, rdy, rdz));
    rdx *= inv; rdy *= inv; rdz *= inv;

    const rox = basis.ro[0], roy = basis.ro[1], roz = basis.ro[2];
    let bestT = 18.0;
    let bestStep = -1;
    let bestPos = null;

    for (let s = 0; s < STEP_COUNT; s++) {
      const [px, py, pz, h] = this.getStepPillarPos(s);
      const hitR = Math.max(0.28, h * 0.42);
      const ocx = rox - px;
      const ocy = roy - py;
      const ocz = roz - pz;
      const b = ocx * rdx + ocy * rdy + ocz * rdz;
      const c = ocx * ocx + ocy * ocy + ocz * ocz - hitR * hitR;
      const disc = b * b - c;
      if (disc < 0) continue;
      const t = -b - Math.sqrt(disc);
      if (t > 0.2 && t < bestT) {
        bestT = t;
        bestStep = s;
        bestPos = [rox + rdx * t, roy + rdy * t, roz + rdz * t];
      }
    }

    if (bestStep < 0) return null;
    return { hit: true, step: bestStep, t: bestT, pos: bestPos };
  }

  editStepPillar(stepIdx, toolId, { alt = false } = {}) {
    if (stepIdx < 0 || stepIdx >= STEP_COUNT) return;
    if (toolId === 'carve' || toolId === 'nop') {
      // Mute step across all lanes
      for (const lane of PATTERN_LANES) this.stepOverrides[lane.id][stepIdx] = 0;
    } else if (toolId === 'stretch') {
      // Raise or lower snare/kick accent
      const curS = this.effectivePattern.snare[stepIdx] || 0;
      this.stepOverrides.snare[stepIdx] = clamp(curS + (alt ? -0.28 : 0.28), 0, 1.0);
    } else if (toolId === 'warp' || toolId === 'xor') {
      // Inject crisp ghost/perc syncopation
      this.stepOverrides.ghost[stepIdx] = 0.85;
      this.stepOverrides.perc[stepIdx] = 0.78;
    } else {
      // 1:MUT cycles: Kick -> Snare -> Kick+Snare -> Off
      const hasK = (this.effectivePattern.kick[stepIdx] || 0) > 0;
      const hasS = (this.effectivePattern.snare[stepIdx] || 0) > 0.05;
      if (!hasK && !hasS) {
        this.stepOverrides.kick[stepIdx] = 2;
      } else if (hasK && !hasS) {
        this.stepOverrides.kick[stepIdx] = 0;
        this.stepOverrides.snare[stepIdx] = 0.96;
      } else if (!hasK && hasS) {
        this.stepOverrides.kick[stepIdx] = 2;
        this.stepOverrides.snare[stepIdx] = 0.96;
      } else {
        this.stepOverrides.kick[stepIdx] = 0;
        this.stepOverrides.snare[stepIdx] = 0;
      }
    }
  }

  // =========================================================================
  // SPATIAL DAW #2: 3D AUTOMATION PATH LOOPER
  // =========================================================================
  togglePathLooper(cam, weaponMod) {
    const pl = this.pathLooper;
    if (pl.mode === 'idle') {
      pl.mode = 'recording';
      pl.samples = [];
      pl.recTime = 0;
      pl.sampleAccum = 0;
      this.recordPathSample(cam, weaponMod, 0);
      return 'recording';
    }
    if (pl.mode === 'recording') {
      if (pl.samples.length < 2) {
        pl.mode = 'idle';
        pl.samples = [];
        return 'idle';
      }
      // Quantize loop duration to nearest whole bar!
      const barSec = (60 / Math.max(40, this.currentBpm)) * 4;
      const bars = Math.max(1, Math.round(pl.recTime / barSec));
      pl.loopDuration = bars * barSec;
      pl.playTime = 0;
      pl.mode = 'playing';
      return 'playing';
    }
    // Playing -> stop & keep idle
    pl.mode = 'idle';
    return 'idle';
  }

  clearPathLooper() {
    this.pathLooper.mode = 'idle';
    this.pathLooper.samples = [];
    this.pathLooper.recTime = 0;
    this.pathLooper.loopDuration = 0;
    this.pathLooper.playTime = 0;
    this.packUniforms();
  }

  recordPathSample(cam, weaponMod, t) {
    this.pathLooper.samples.push({
      t,
      pos: [cam.pos[0], cam.pos[1], cam.pos[2]],
      yaw: cam.yaw || 0,
      pitch: cam.pitch || 0,
      weaponMod: { ...(weaponMod || {}) },
    });
  }

  // =========================================================================
  // PER-FRAME TICK (MASTER CLOCK, BAR QUANTIZATION, PATH LOOPER)
  // =========================================================================
  update(dt, playing, cam, weaponMod, { onBarQuantizedScene = null } = {}) {
    let stepChanged = false;
    let barWrapped = false;

    if (playing) {
      const stepsPerSec = (this.currentBpm / 60) * 4;
      const prevStep = this.currentStep;
      this.stepPhase += dt * stepsPerSec;
      const nextStep = Math.floor(this.stepPhase) % STEP_COUNT;
      if (nextStep !== prevStep) {
        stepChanged = true;
        this.currentStep = nextStep;
        if (nextStep === 0 && prevStep > 8) {
          this.barCount++;
          barWrapped = true;
          if (this.queuedSceneSlot >= 0) {
            const slot = this.queuedSceneSlot;
            this.queuedSceneSlot = -1;
            const restored = this.restoreSceneOverrides(slot);
            if (restored && onBarQuantizedScene) onBarQuantizedScene(slot, restored);
          }
        }
      }
    }

    // Path Looper recording / playback
    const pl = this.pathLooper;
    let playbackSample = null;
    if (pl.mode === 'recording') {
      pl.recTime += dt;
      pl.sampleAccum += dt;
      pl.orbPos = [cam.pos[0], cam.pos[1] - 0.15, cam.pos[2]];
      if (pl.sampleAccum >= 0.065) {
        pl.sampleAccum = 0;
        this.recordPathSample(cam, weaponMod, pl.recTime);
      }
      // Auto-close loop at 16 bars
      const maxSec = (60 / Math.max(40, this.currentBpm)) * 4 * 16;
      if (pl.recTime >= maxSec) {
        this.togglePathLooper(cam, weaponMod);
      }
    } else if (pl.mode === 'playing' && pl.samples.length >= 2 && pl.loopDuration > 0.1) {
      pl.playTime = (pl.playTime + dt) % pl.loopDuration;
      const u = pl.playTime / pl.loopDuration;
      const fIdx = u * (pl.samples.length - 1);
      const i0 = Math.floor(fIdx);
      const i1 = Math.min(pl.samples.length - 1, i0 + 1);
      const frac = fIdx - i0;
      const s0 = pl.samples[i0];
      const s1 = pl.samples[i1];
      const lerp = (a, b) => a + (b - a) * frac;
      pl.orbPos = [
        lerp(s0.pos[0], s1.pos[0]),
        lerp(s0.pos[1], s1.pos[1]) - 0.12,
        lerp(s0.pos[2], s1.pos[2]),
      ];
      playbackSample = {
        pos: pl.orbPos,
        weaponMod: {
          mutShift: Math.round(lerp(s0.weaponMod.mutShift || 0, s1.weaponMod.mutShift || 0)),
          subOpen: lerp(s0.weaponMod.subOpen || 0, s1.weaponMod.subOpen || 0),
          stretchBias: lerp(s0.weaponMod.stretchBias || 0, s1.weaponMod.stretchBias || 0),
          warpBias: lerp(s0.weaponMod.warpBias || 0, s1.weaponMod.warpBias || 0),
          xorSurge: lerp(s0.weaponMod.xorSurge || 0, s1.weaponMod.xorSurge || 0),
        },
      };
    }

    this.packUniforms();
    return { stepChanged, barWrapped, currentStep: this.currentStep, playbackSample };
  }

  packUniforms() {
    this.stepRingOriginVec[0] = this.stepRing.origin[0];
    this.stepRingOriginVec[1] = this.stepRing.origin[1];
    this.stepRingOriginVec[2] = this.stepRing.origin[2];
    this.stepRingOriginVec[3] = this.stepRing.active ? 1.0 : 0.0;

    this.stepRingMetaVec[0] = this.stepRing.yaw;
    this.stepRingMetaVec[1] = this.currentStep;
    this.stepRingMetaVec[2] = this.stepRing.radius;
    this.stepRingMetaVec[3] = 0;

    const pl = this.pathLooper;
    const modeNum = pl.mode === 'recording' ? 1.0 : (pl.mode === 'playing' ? 2.0 : 0.0);
    this.pathOrbVec[0] = pl.orbPos[0];
    this.pathOrbVec[1] = pl.orbPos[1];
    this.pathOrbVec[2] = pl.orbPos[2];
    this.pathOrbVec[3] = modeNum;

    this.pathNodesArr.fill(0);
    if (modeNum > 0.5 && pl.samples.length >= 2) {
      for (let i = 0; i < 8; i++) {
        const idx = Math.min(pl.samples.length - 1, Math.floor((i / 7) * (pl.samples.length - 1)));
        const s = pl.samples[idx];
        const o = i * 4;
        this.pathNodesArr[o] = s.pos[0];
        this.pathNodesArr[o + 1] = s.pos[1] - 0.18;
        this.pathNodesArr[o + 2] = s.pos[2];
        this.pathNodesArr[o + 3] = 1.0;
      }
    }
  }
}
