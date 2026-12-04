/**
 * Parallel 3D SDF Acoustic Chamber Send + Brutalist Foley + Performance FX + 3D Spatial Totems
 * (`sdf-chamber-processor`)
 *
 * Preserves Haecceity Web's untouched clean direct audio floor:
 *  - When Performance Insert FX (Tape Stop / Beat Repeat / DJ Filter) are idle, Haecceity's
 *    dry output goes straight to ctx.destination cleanly while this worklet adds ONLY:
 *      1. 8-line Hadamard FDN early/late 3D wall reflections (with Chamber Freeze [9])
 *      2. Surface-matched architectural footsteps & kinetic movement foley (dash, wall-bounce, slam)
 *      3. Tight non-melodic brutalist weapon & combat foley (including on-beat crit chimes & portal warps)
 *      4. Up to 4 physically spatialized 3D Sound Totems (Sub Drone, Euclid Bell, Acid Pulse, Granular Shimmer)
 *      5. Closed-loop acoustic energy monitor for optional audio-triggered bytecode erosion
 *  - When Tape Stop / Beat Repeat / DJ Filter is actively engaged, the bridge crossfades the dry path
 *    to 0 in 8ms and this worklet outputs the sample-accurate master FX signal cleanly!
 *  - Multi-Stem lossless capture posts Master + Dry + Wet chunks for Master or Stem WAV export.
 */

const TAU = Math.PI * 2;
const NUM_LINES = 8;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function fastTanh(x) {
  if (!Number.isFinite(x)) return 0;
  if (x > 4.5) return 1;
  if (x < -4.5) return -1;
  return Math.tanh(x);
}

function polyBlep(t, dt) {
  if (dt <= 0) return 0;
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1.0;
  }
  if (t > 1.0 - dt) {
    const x = (t - 1.0) / dt;
    return x * x + x + x + 1.0;
  }
  return 0.0;
}

function blepSaw(phase, dt) {
  const d = dt > 0.45 ? 0.45 : dt;
  return (2.0 * phase - 1.0) - polyBlep(phase, d);
}

function softClipCeiling(x, thresh = 0.90, ceiling = 0.992) {
  if (!Number.isFinite(x)) return 0;
  const ax = Math.abs(x);
  if (ax <= thresh) return x;
  const span = ceiling - thresh;
  const over = (ax - thresh) / span;
  const shaped = thresh + span * (over / (1.0 + over));
  return x >= 0 ? shaped : -shaped;
}

class SchroederAllpass {
  constructor(delaySamples, g = 0.52) {
    this.size = Math.max(8, delaySamples | 0);
    this.buf = new Float32Array(this.size);
    this.idx = 0;
    this.g = g;
  }
  process(x) {
    const d = this.buf[this.idx];
    const v = x + this.g * d;
    this.buf[this.idx] = Number.isFinite(v) ? v : 0;
    this.idx = (this.idx + 1) % this.size;
    return d - this.g * v;
  }
}

class DCBlock {
  constructor() {
    this.x1 = 0;
    this.y1 = 0;
  }
  process(x) {
    const y = x - this.x1 + 0.996 * this.y1;
    this.x1 = x;
    this.y1 = Number.isFinite(y) ? y : 0;
    return this.y1;
  }
}

class SimpleSVF {
  constructor() {
    this.ic1 = 0;
    this.ic2 = 0;
    this.out = { low: 0, band: 0, high: 0 };
  }
  process(v0, cutoffHz, q, sr) {
    const o = this.out;
    const fc = clamp(cutoffHz, 28, sr * 0.42);
    const k = 1.0 / clamp(q, 0.4, 8.0);
    const g = Math.tan(Math.PI * fc / sr);
    const a1 = 1.0 / (1.0 + g * (g + k));
    const a2 = g * a1;
    const a3 = g * a2;
    const v3 = v0 - this.ic2;
    const v1 = a1 * this.ic1 + a2 * v3;
    const v2 = this.ic2 + a2 * this.ic1 + a3 * v3;
    this.ic1 = 2.0 * v1 - this.ic1;
    this.ic2 = 2.0 * v2 - this.ic2;
    if (!Number.isFinite(this.ic1) || !Number.isFinite(this.ic2)) {
      this.ic1 = 0;
      this.ic2 = 0;
      o.low = 0; o.band = 0; o.high = 0;
      return o;
    }
    o.low = v2;
    o.band = v1;
    o.high = v0 - k * v1 - v2;
    return o;
  }
}

class InterpDelay {
  constructor(maxSamples) {
    this.size = maxSamples;
    this.buf = new Float32Array(maxSamples);
    this.w = 0;
  }
  write(x) {
    this.buf[this.w] = Number.isFinite(x) ? x : 0;
    this.w = (this.w + 1) % this.size;
  }
  read(delaySamples) {
    const d = clamp(delaySamples, 1.0, this.size - 4);
    let pos = this.w - 1 - d;
    while (pos < 0) pos += this.size;
    const i0 = Math.floor(pos) % this.size;
    const im1 = (i0 - 1 + this.size) % this.size;
    const i1 = (i0 + 1) % this.size;
    const i2 = (i0 + 2) % this.size;
    const f = pos - Math.floor(pos);
    const a = this.buf[im1], b = this.buf[i0], c = this.buf[i1], dVal = this.buf[i2];
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - dVal + f * (3 * (b - c) + dVal - a)));
  }
}

class FootstepFoley {
  constructor(sr) {
    this.sr = sr;
    this.active = false;
    this.age = 0;
    this.dur = 0.09;
    this.mat = 1;
    this.p1 = 0;
    this.pan = 0;
    this.rng = 0x9931;
    this.lp = 0;
  }

  trigger(mat = 1, side = 1, sprint = false) {
    this.active = true;
    this.age = 0;
    this.mat = mat & 0x0f;
    this.dur = sprint ? 0.075 : 0.095;
    this.p1 = 0;
    this.pan = side * 0.14;
    this.rng = ((this.rng * 1664525) + 1013904223 + this.mat * 97) >>> 0;
  }

  process() {
    if (!this.active) return [0, 0];
    const dt = 1.0 / this.sr;
    this.age += dt;
    const u = this.age / this.dur;
    if (u >= 1.0) {
      this.active = false;
      return [0, 0];
    }

    this.rng = (Math.imul(this.rng, 1664525) + 1013904223) >>> 0;
    const n = (this.rng / 2147483648.0) - 1.0;
    const atk = Math.min(1.0, this.age / 0.0014);
    const f = 95 * Math.exp(-u * 12) + 38;
    this.p1 = (this.p1 + f * dt) % 1;
    this.lp += (n - this.lp) * (this.mat === 4 || this.mat === 5 ? 0.36 : 0.14);
    const s = (Math.sin(TAU * this.p1) * Math.exp(-u * 14) * 0.45 + this.lp * Math.exp(-u * 22) * 0.30) * atk * 0.32;
    return [s * (1 - this.pan), s * (1 + this.pan)];
  }
}

class WeaponFoley {
  constructor(sr) {
    this.sr = sr;
    this.voices = Array.from({ length: 4 }, () => ({
      active: false,
      weapon: 1,
      alt: false,
      age: 0,
      dur: 0.12,
      p1: 0,
      rng: 0x1337,
      pan: 0,
      svf: new SimpleSVF(),
    }));
    this.cursor = 0;
    this.beamMode = 0;
    this.beamProgress = 0;
    this.beamEnv = 0;
    this.beamRng = 0x5A3C;
    this.beamLp = 0;
  }

  trigger(weaponIdx, paramByte = 128, alt = false) {
    const v = this.voices[this.cursor];
    this.cursor = (this.cursor + 1) % this.voices.length;
    v.active = true;
    v.weapon = clamp(weaponIdx | 0, 1, 7);
    v.alt = !!alt;
    v.age = 0;
    v.p1 = 0;
    v.rng = ((paramByte * 0x9e3779b1) ^ 0x5a3ca5) >>> 0;
    v.pan = (this.cursor & 1) ? 0.12 : -0.12;
    v.dur = v.weapon === 7 ? 0.34 : (v.weapon === 2 ? (v.alt ? 0.16 : 0.38) : 0.10);
  }

  setBeam(mode, progress = 0) {
    this.beamMode = mode | 0;
    this.beamProgress = clamp(progress, 0, 1);
  }

  process() {
    let outL = 0;
    let outR = 0;
    const dt = 1.0 / this.sr;

    for (let i = 0; i < this.voices.length; i++) {
      const v = this.voices[i];
      if (!v.active) continue;
      v.age += dt;
      const u = v.age / v.dur;
      if (u >= 1.0) {
        v.active = false;
        continue;
      }

      v.rng = (Math.imul(v.rng, 1664525) + 1013904223) >>> 0;
      const noise = (v.rng / 2147483648.0) - 1.0;
      const atk = Math.min(1.0, v.age / 0.0012);
      let s = 0;

      if (v.weapon === 2 && !v.alt) {
        // 12-Gauge Shotgun BOOM (0.00-0.19s) + Metallic CHICK-CHACK pump-action rack (0.21-0.36s)!
        let sig = 0;
        if (v.age < 0.20) {
          const ub = v.age / 0.20;
          const f = 145 * Math.exp(-ub * 11.0) + 34;
          v.p1 = (v.p1 + f * dt) % 1;
          const subBoom = Math.sin(TAU * v.p1) * Math.exp(-ub * 6.5) * 0.72;
          const crack = v.svf.process(noise, 1800 + (1 - ub) * 4800, 0.9, this.sr).low * Math.exp(-ub * 13.0) * 0.62;
          sig = (subBoom + crack) * atk * 0.56;
        } else if (v.age >= 0.21 && v.age < 0.265) {
          // "CHICK" — pump slide pulled back
          const uc = (v.age - 0.21) / 0.055;
          const clack = v.svf.process(noise, 3400, 3.2, this.sr).band;
          sig = clack * Math.sin(Math.PI * uc) * Math.exp(-uc * 3.5) * 0.34;
        } else if (v.age >= 0.285 && v.age < 0.355) {
          // "CHACK" — pump slide slammed forward into battery
          const ud = (v.age - 0.285) / 0.070;
          const clack = v.svf.process(noise, 2400, 3.5, this.sr).band;
          sig = clack * Math.sin(Math.PI * ud) * Math.exp(-ud * 4.2) * 0.40;
        }
        s = sig;
      } else if (v.weapon === 2 || v.weapon === 7) {
        const f = (v.weapon === 7 ? 95 : 130) * Math.exp(-u * 8.0) + 28;
        v.p1 = (v.p1 + f * dt) % 1;
        const shapedN = v.svf.process(noise, 1400 + (1 - u) * 2400, 1.1, this.sr).low;
        s = (Math.sin(TAU * v.p1) * Math.exp(-u * 5.0) * 0.55 + shapedN * Math.exp(-u * 14.0) * 0.28) * atk * 0.42;
      } else if (v.weapon === 5) {
        const gate = (((v.age * 4000) | 0) & 3) ? 1 : 0.25;
        const shapedN = v.svf.process(noise, 2600, 1.6, this.sr).band;
        s = shapedN * gate * Math.exp(-u * 11.0) * atk * 0.34;
      } else {
        const shapedN = v.svf.process(noise, 2200 + (v.weapon * 420), 1.3, this.sr).band;
        s = shapedN * Math.exp(-u * 20.0) * atk * 0.32;
      }

      outL += s * (1 - v.pan);
      outR += s * (1 + v.pan);
    }

    const targetEnv = this.beamMode !== 0 ? 1.0 : 0.0;
    this.beamEnv += (targetEnv - this.beamEnv) * 0.012;
    if (this.beamEnv > 0.004) {
      this.beamRng = (Math.imul(this.beamRng, 1664525) + 1013904223) >>> 0;
      const bn = (this.beamRng / 2147483648.0) - 1.0;
      this.beamLp += (bn - this.beamLp) * (0.04 + this.beamProgress * 0.22);
      const bs = this.beamLp * this.beamEnv * (0.14 + this.beamProgress * 0.16);
      outL += bs;
      outR += bs;
    }

    return [outL, outR];
  }
}

/**
 * 3D Spatialized Enemy Audio Cues & Combat / Movement Brutalist Foley
 */
class SpatialEnemyAudio {
  constructor(sr) {
    this.sr = sr;
    this.cues = Array.from({ length: 4 }, () => ({
      active: false,
      type: 1,
      pan: 0,
      gain: 0,
      targetGain: 0,
      charge: 0,
      phase: 0,
      tickPhase: 0,
      rng: 0x4123,
    }));
    this.events = Array.from({ length: 6 }, () => ({
      active: false,
      kind: 0, // 1=jumpPad, 2=shockwave, 3=enemyHit, 4=enemyKill, 5=playerHit, 6=dash, 7=wallBounce, 8=slam, 9=beatCrit, 10=portalWarp
      age: 0,
      dur: 0.2,
      pan: 0,
      p1: 0,
      p2: 0,
      rng: 0x7711,
      nLp: 0,
    }));
    this.evCursor = 0;
  }

  updateCues(list) {
    const arr = Array.isArray(list) ? list : [];
    for (let i = 0; i < this.cues.length; i++) {
      const c = this.cues[i];
      const src = arr[i];
      if (!src || src.dist > 11.5) {
        c.targetGain = 0;
        continue;
      }
      c.active = true;
      c.type = src.type | 0;
      c.pan = clamp(Number(src.pan) || 0, -1, 1);
      c.charge = clamp(Number(src.charge) || 0, 0, 1);
      const atten = clamp(1.0 - (src.dist - 1.2) / 10.5, 0, 1);
      c.targetGain = atten * atten * (src.stun ? 0.32 : 1.0);
    }
  }

  triggerEvent(kind, pan = 0) {
    const ev = this.events[this.evCursor];
    this.evCursor = (this.evCursor + 1) % this.events.length;
    ev.active = true;
    ev.kind = kind | 0;
    ev.age = 0;
    ev.p1 = 0;
    ev.p2 = 0;
    ev.pan = clamp(pan, -1, 1);
    ev.rng = ((ev.rng * 1664525) + 1013904223 + kind * 131) >>> 0;
    if (kind === 10) ev.dur = 0.52;
    else if (kind === 8) ev.dur = 0.44;
    else if (kind === 4) ev.dur = 0.38;
    else if (kind === 2) ev.dur = 0.34;
    else if (kind === 1) ev.dur = 0.24;
    else if (kind === 6) ev.dur = 0.18;
    else if (kind === 9) ev.dur = 0.16;
    else ev.dur = 0.14;
  }

  process() {
    let outL = 0;
    let outR = 0;
    const dt = 1.0 / this.sr;

    for (let i = 0; i < this.cues.length; i++) {
      const c = this.cues[i];
      c.gain += (c.targetGain - c.gain) * 0.0025;
      if (c.gain < 0.0015) {
        c.active = false;
        continue;
      }
      let s = 0;

      if (c.type === 1) {
        c.tickPhase = (c.tickPhase + 6.0 * dt) % 1;
        if (c.tickPhase < 0.055) {
          const env = Math.exp(-c.tickPhase * 52.0);
          c.phase = (c.phase + 880 * dt) % 1;
          s = Math.sin(TAU * c.phase) * env * 0.085;
        }
      } else if (c.type === 2) {
        c.tickPhase = (c.tickPhase + 2.2 * dt) % 1;
        const env = 0.5 - 0.5 * Math.cos(TAU * c.tickPhase);
        c.phase = (c.phase + 64 * dt) % 1;
        s = Math.sin(TAU * c.phase) * env * 0.065;
      } else if (c.type === 6) {
        // Phase-Siren: pure singing harmonic sweep (zero hiss)
        c.tickPhase = (c.tickPhase + 1.4 * dt) % 1;
        const freq = 260 + Math.sin(TAU * c.tickPhase) * 90 + c.charge * 120;
        c.phase = (c.phase + freq * dt) % 1;
        s = Math.sin(TAU * c.phase) * 0.055;
      } else if (c.type === 7) {
        // Mirror-Wraith: crisp crystalline double-ping
        c.tickPhase = (c.tickPhase + 4.5 * dt) % 1;
        if (c.tickPhase < 0.07) {
          const env = Math.exp(-c.tickPhase * 42.0);
          c.phase = (c.phase + 1320 * dt) % 1;
          s = Math.sin(TAU * c.phase) * env * 0.075;
        }
      } else if (c.charge > 0.42) {
        const f = 54 + c.charge * 52;
        c.phase = (c.phase + f * dt) % 1;
        s = Math.sin(TAU * c.phase) * (c.charge - 0.42) * 0.14;
      }

      const g = c.gain;
      const gL = Math.sqrt(0.5 * (1.0 - c.pan));
      const gR = Math.sqrt(0.5 * (1.0 + c.pan));
      outL += s * g * gL;
      outR += s * g * gR;
    }

    for (let i = 0; i < this.events.length; i++) {
      const ev = this.events[i];
      if (!ev.active) continue;
      ev.age += dt;
      const u = ev.age / ev.dur;
      if (u >= 1.0) {
        ev.active = false;
        continue;
      }
      ev.rng = (Math.imul(ev.rng, 1664525) + 1013904223) >>> 0;
      const rawN = (ev.rng / 2147483648.0) - 1.0;
      ev.nLp += (rawN - ev.nLp) * 0.24;
      const n = ev.nLp;
      const atk = Math.min(1.0, ev.age / 0.0014);
      let s = 0;

      if (ev.kind === 1) {
        const f = 85 + u * 290;
        ev.p1 = (ev.p1 + f * dt) % 1;
        s = (Math.sin(TAU * ev.p1) * 0.45 + n * 0.35) * Math.sin(u * Math.PI) * 0.36;
      } else if (ev.kind === 2) {
        const f = 140 * Math.exp(-u * 6.0) + 32;
        ev.p1 = (ev.p1 + f * dt) % 1;
        s = (Math.sin(TAU * ev.p1) * 0.68 + n * Math.exp(-u * 9.0) * 0.32) * Math.exp(-u * 3.5) * 0.48;
      } else if (ev.kind === 3) {
        const f = 320 * Math.exp(-u * 12.0) + 95;
        ev.p1 = (ev.p1 + f * dt) % 1;
        s = (Math.sin(TAU * ev.p1) * 0.4 + n * 0.6) * Math.exp(-u * 14.0) * 0.38;
      } else if (ev.kind === 4) {
        const f = 180 * Math.exp(-u * 7.5) + 26;
        ev.p1 = (ev.p1 + f * dt) % 1;
        s = (Math.sin(TAU * ev.p1) * 0.62 + n * Math.exp(-u * 8.0) * 0.42) * Math.exp(-u * 3.2) * 0.56;
      } else if (ev.kind === 5) {
        const f = 92 * Math.exp(-u * 10.0) + 30;
        ev.p1 = (ev.p1 + f * dt) % 1;
        s = (Math.sin(TAU * ev.p1) * 0.7 + n * 0.3) * Math.exp(-u * 9.0) * 0.52;
      } else if (ev.kind === 6) {
        // Beat-synced Dash pneumatic air-slice
        const f = 240 * Math.exp(-u * 5.0) + 75;
        ev.p1 = (ev.p1 + f * dt) % 1;
        s = (Math.sin(TAU * ev.p1) * 0.35 + n * 0.52) * Math.sin(u * Math.PI) * 0.34;
      } else if (ev.kind === 7) {
        // Wall-bounce / double-jump metallic spring impulse
        const f = 160 + u * 340;
        ev.p1 = (ev.p1 + f * dt) % 1;
        s = (Math.sin(TAU * ev.p1) * 0.55 + n * 0.25) * Math.exp(-u * 11.0) * 0.36;
      } else if (ev.kind === 8) {
        // Seismic Ground-Slam sub-drop
        const f = 165 * Math.exp(-u * 9.5) + 28;
        ev.p1 = (ev.p1 + f * dt) % 1;
        s = (Math.sin(TAU * ev.p1) * 0.78 + n * Math.exp(-u * 10.0) * 0.32) * Math.exp(-u * 3.0) * 0.62;
      } else if (ev.kind === 9) {
        // On-Beat Crit harmonic chime-snap
        ev.p1 = (ev.p1 + 740 * dt) % 1;
        ev.p2 = (ev.p2 + 1110 * dt) % 1;
        s = (Math.sin(TAU * ev.p1) * 0.55 + Math.sin(TAU * ev.p2) * 0.45) * Math.exp(-u * 12.0) * 0.28;
      } else if (ev.kind === 10) {
        // Dimensional Portal Warp sweep
        const f = 90 + Math.sin(u * Math.PI) * 520;
        ev.p1 = (ev.p1 + f * dt) % 1;
        ev.p2 = (ev.p2 + (f * 1.5) * dt) % 1;
        s = (Math.sin(TAU * ev.p1) * 0.5 + Math.sin(TAU * ev.p2) * 0.35) * Math.sin(u * Math.PI) * 0.45;
      }

      const gL = Math.sqrt(0.5 * (1.0 - ev.pan));
      const gR = Math.sqrt(0.5 * (1.0 + ev.pan));
      outL += s * atk * gL;
      outR += s * atk * gR;
    }

    return [outL, outR];
  }
}

/**
 * 3D Spatial Sound Totems (up to 4 placeable in-world 3D Audio Emitters)
 *  0 = SUB DRONE (resonant fifth rooted to chamber baseHz)
 *  1 = EUCLID BELL (BPM-synced 5/16 FM metallic bell polyrhythm)
 *  2 = ACID PULSE (BPM-synced resonant squelch 16th pulse)
 *  3 = GRANULAR SHIMMER (octave-up micro-grain reflection cloud)
 */
class SpatialTotemSynth {
  constructor(sr) {
    this.sr = sr;
    this.bpm = 140;
    this.baseHz = 55;
    this.stepPhase = 0;
    this.lastStep = -1;
    this.totems = Array.from({ length: 4 }, (_, idx) => ({
      active: false,
      type: idx % 4,
      pan: 0,
      curPan: 0,
      gain: 0,
      targetGain: 0,
      pitch: 0.5,
      p1: 0,
      p2: 0,
      env: 0,
      atkEnv: 0,
      noteMul: 1.0,
      grainPhase: (idx * 0.25) % 1,
      grainR: (idx * 512) % 4096,
      svf: new SimpleSVF(),
    }));
    // Ring buffer for Type 3 Granular Shimmer (dual overlapping Hann grains)
    this.grainSize = Math.max(4096, Math.floor(sr * 0.35));
    this.grainBuf = new Float32Array(this.grainSize);
    this.grainW = 0;
    this.grainLen = Math.max(1024, Math.floor(sr * 0.048));
  }

  updateTotems(list) {
    const arr = Array.isArray(list) ? list : [];
    for (let i = 0; i < 4; i++) {
      const t = this.totems[i];
      const src = arr[i];
      if (!src || !src.active) {
        t.targetGain = 0;
        continue;
      }
      t.active = true;
      t.type = (src.type | 0) & 3;
      t.pan = clamp(Number(src.pan) || 0, -1, 1);
      t.pitch = clamp(Number(src.pitch ?? 0.5), 0, 1);
      const dist = Math.max(0.4, Number(src.dist) || 3.0);
      t.targetGain = clamp(1.0 / (0.65 + dist * 0.34), 0, 0.95);
    }
  }

  readShimmerGrain(ph) {
    const lag = 16 + (1.0 - ph) * this.grainLen;
    let pos = this.grainW - 1 - lag;
    while (pos < 0) pos += this.grainSize;
    const i0 = Math.floor(pos) % this.grainSize;
    const i1 = (i0 + 1) % this.grainSize;
    const frac = pos - Math.floor(pos);
    const sample = this.grainBuf[i0] + (this.grainBuf[i1] - this.grainBuf[i0]) * frac;
    const win = 0.5 - 0.5 * Math.cos(TAU * ph);
    return sample * win;
  }

  process(playing, roomMono) {
    const dt = 1.0 / this.sr;
    this.grainBuf[this.grainW] = Number.isFinite(roomMono) ? roomMono : 0;
    this.grainW = (this.grainW + 1) % this.grainSize;

    let stepTrig = -1;
    if (playing) {
      this.stepPhase += (this.bpm / 60) * 4 * dt;
      const curStep = Math.floor(this.stepPhase) & 15;
      if (curStep !== this.lastStep) {
        this.lastStep = curStep;
        stepTrig = curStep;
      }
    }

    let outL = 0;
    let outR = 0;
    const rootHz = clamp(this.baseHz || 55, 36, 130);

    for (let i = 0; i < 4; i++) {
      const t = this.totems[i];
      t.gain += (t.targetGain - t.gain) * 0.002;
      t.curPan += (t.pan - t.curPan) * 0.004;
      if (t.gain < 0.0015 || !playing) {
        if (t.gain < 0.0015) t.active = false;
        continue;
      }

      const pitchMul = Math.pow(2, (t.pitch - 0.5) * 2.0);
      let s = 0;

      if (t.type === 0) {
        // 0: SUB DRONE — warm root + perfect fifth
        const f1 = rootHz * pitchMul;
        const f2 = f1 * 1.498;
        t.p1 = (t.p1 + f1 * dt) % 1;
        t.p2 = (t.p2 + f2 * dt) % 1;
        s = (Math.sin(TAU * t.p1) * 0.65 + Math.sin(TAU * t.p2) * 0.35) * 0.14;
      } else if (t.type === 1) {
        // 1: EUCLID BELL — 5-in-16 Euclidean FM metallic chime (anti-click 2ms attack)
        if (stepTrig >= 0 && (((stepTrig * 5 + i * 3) % 16) < 5)) {
          t.env = 1.0;
          t.atkEnv = 0.0;
        }
        t.env *= Math.exp(-dt * 9.5);
        t.atkEnv = Math.min(1.0, t.atkEnv + dt * 500.0);
        if (t.env > 0.002) {
          const fc = rootHz * 4.0 * pitchMul;
          t.p2 = (t.p2 + fc * 2.756 * dt) % 1;
          const mod = Math.sin(TAU * t.p2) * 2.4 * t.env;
          t.p1 = (t.p1 + fc * dt) % 1;
          s = Math.sin(TAU * t.p1 + mod) * t.env * t.atkEnv * 0.18;
        }
      } else if (t.type === 2) {
        // 2: ACID PULSE — 7-in-16 PolyBLEP resonant saw squelch with latched step pitch
        if (stepTrig >= 0 && (((stepTrig * 7 + i * 5) % 16) < 7)) {
          t.env = 1.0;
          t.atkEnv = 0.0;
          t.noteMul = (stepTrig & 3) === 0 ? 1.0 : ((stepTrig & 2) ? 1.189 : 1.498);
        }
        t.env *= Math.exp(-dt * 14.0);
        t.atkEnv = Math.min(1.0, t.atkEnv + dt * 500.0);
        if (t.env > 0.002) {
          const f = rootHz * 2.0 * pitchMul * t.noteMul;
          const fDt = f * dt;
          t.p1 = (t.p1 + fDt) % 1;
          const saw = blepSaw(t.p1, fDt);
          const filt = t.svf.process(saw, 220 + t.env * 2600, 4.2, this.sr);
          s = fastTanh(filt.low * 1.55) * t.env * t.atkEnv * 0.16;
        }
      } else {
        // 3: GRANULAR SHIMMER — dual 180°-overlapping interpolated Hann-windowed pitch-shift grains
        const rate = 1.5 + t.pitch * 1.0;
        t.grainPhase = (t.grainPhase + (rate - 1.0) / this.grainLen) % 1.0;
        const phA = t.grainPhase;
        const phB = (phA + 0.5) % 1.0;
        s = (this.readShimmerGrain(phA) + this.readShimmerGrain(phB)) * 0.36;
      }

      const gL = Math.sqrt(0.5 * (1.0 - t.curPan));
      const gR = Math.sqrt(0.5 * (1.0 + t.curPan));
      outL += s * t.gain * gL;
      outR += s * t.gain * gR;
    }

    return [outL, outR];
  }
}

/**
 * Sample-Accurate DJ / Breakcore Master Performance FX:
 *  - Tape Stop (smooth inertia ramp to 0 Hz & spin-up)
 *  - Beat Repeat (BPM-synced 1/8, 1/16, 1/32 live stutter)
 *  - Bipolar DJ Filter (-1 LPF <-> 0 pure bypass <-> +1 HPF)
 */
class MasterPerfFx {
  constructor(sr) {
    this.sr = sr;
    this.bufSize = Math.max(8192, Math.floor(sr * 2.2));
    this.bufL = new Float32Array(this.bufSize);
    this.bufR = new Float32Array(this.bufSize);
    this.w = 0;

    this.tapeStop = false;
    this.tapeRate = 1.0;
    this.tapeReadPos = 0;

    this.beatRepeatDiv = 0; // 0 = off, 8 / 16 / 32
    this.repStart = 0;
    this.repLen = 4096;
    this.repPos = 0;
    this.bpm = 148;

    this.djFilter = 0; // -1..1
    this.curFilter = 0;
    this.svfL = new SimpleSVF();
    this.svfR = new SimpleSVF();

    this.activeBlend = 0;
  }

  setState({ tapeStop, beatRepeatDiv, djFilter, bpm }) {
    if (typeof bpm === 'number' && bpm >= 30) this.bpm = bpm;
    if (typeof tapeStop === 'boolean') {
      if (tapeStop && !this.tapeStop) {
        this.tapeReadPos = (this.w - 2 + this.bufSize) % this.bufSize;
      }
      this.tapeStop = tapeStop;
    }
    if (typeof beatRepeatDiv === 'number') {
      const nextDiv = beatRepeatDiv | 0;
      if (nextDiv > 0 && this.beatRepeatDiv !== nextDiv) {
        const beatSamples = (60.0 / clamp(this.bpm, 40, 240)) * this.sr;
        this.repLen = Math.round(clamp(beatSamples * (4.0 / nextDiv), 512, this.bufSize * 0.5));
        this.repStart = (this.w - this.repLen + this.bufSize) % this.bufSize;
        this.repPos = 0;
      }
      this.beatRepeatDiv = nextDiv;
    }
    if (typeof djFilter === 'number') {
      this.djFilter = clamp(djFilter, -1, 1);
    }
  }

  isEngaged() {
    return this.tapeStop || this.tapeRate < 0.99 || this.beatRepeatDiv > 0 || Math.abs(this.djFilter) > 0.015 || Math.abs(this.curFilter) > 0.015;
  }

  readInterp(buf, pos) {
    const s = this.bufSize;
    let p = pos % s;
    if (p < 0) p += s;
    const i0 = Math.floor(p);
    const im1 = (i0 - 1 + s) % s;
    const i1 = (i0 + 1) % s;
    const i2 = (i0 + 2) % s;
    const f = p - i0;
    const a = buf[im1], b = buf[i0], c = buf[i1], d = buf[i2];
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  }

  process(inL, inR) {
    // Always record incoming mix into ring buffer when not stopped/repeating
    if (!this.tapeStop && this.beatRepeatDiv === 0) {
      this.bufL[this.w] = inL;
      this.bufR[this.w] = inR;
      this.w = (this.w + 1) % this.bufSize;
    }

    const dt = 1.0 / this.sr;
    const targetRate = this.tapeStop ? 0.0 : 1.0;
    const rateSlew = this.tapeStop ? (1.0 - Math.exp(-dt * 4.8)) : (1.0 - Math.exp(-dt * 9.5));
    this.tapeRate += (targetRate - this.tapeRate) * rateSlew;
    if (!this.tapeStop && this.tapeRate > 0.994) this.tapeRate = 1.0;
    if (this.tapeStop && this.tapeRate < 0.002) this.tapeRate = 0.0;

    this.curFilter += (this.djFilter - this.curFilter) * (1.0 - Math.exp(-dt * 28.0));

    let outL = inL;
    let outR = inR;

    if (this.beatRepeatDiv > 0) {
      const idx = (this.repStart + this.repPos) % this.bufSize;
      outL = this.bufL[idx];
      outR = this.bufR[idx];
      // Clickless 64-sample cosine edge micro-window
      const edge = Math.min(this.repPos, this.repLen - 1 - this.repPos);
      if (edge < 64) {
        const win = 0.5 - 0.5 * Math.cos(Math.PI * (edge / 64.0));
        outL *= win;
        outR *= win;
      }
      this.repPos = (this.repPos + 1) % this.repLen;
    } else if (this.tapeStop || this.tapeRate < 0.995) {
      outL = this.readInterp(this.bufL, this.tapeReadPos) * clamp(this.tapeRate * 1.4, 0, 1);
      outR = this.readInterp(this.bufR, this.tapeReadPos) * clamp(this.tapeRate * 1.4, 0, 1);
      this.tapeReadPos = (this.tapeReadPos + this.tapeRate) % this.bufSize;
    }

    const absFilt = Math.abs(this.curFilter);
    if (absFilt > 0.005) {
      const fBlend = clamp((absFilt - 0.005) / 0.06, 0, 1);
      let fL, fR;
      if (this.curFilter < 0) {
        const amt = -this.curFilter;
        const hz = 160 * Math.pow(85, 1.0 - amt);
        const q = 0.8 + amt * 3.0;
        fL = this.svfL.process(outL, hz, q, this.sr).low;
        fR = this.svfR.process(outR, hz, q, this.sr).low;
      } else {
        const amt = this.curFilter;
        const hz = 55 * Math.pow(110, amt);
        const q = 0.8 + amt * 2.6;
        fL = this.svfL.process(outL, hz, q, this.sr).high;
        fR = this.svfR.process(outR, hz, q, this.sr).high;
      }
      outL += (fL - outL) * fBlend;
      outR += (fR - outR) * fBlend;
    }

    const want = this.isEngaged() ? 1.0 : 0.0;
    this.activeBlend += (want - this.activeBlend) * (1.0 - Math.exp(-dt * 110.0));
    return [outL, outR, this.activeBlend];
  }
}

class SdfChamberProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.sr = sampleRate;
    const maxDelaySamp = Math.max(512, Math.ceil(this.sr * 0.145));

    this.delays = Array.from({ length: NUM_LINES }, () => new InterpDelay(maxDelaySamp));
    this.lp = new Float32Array(NUM_LINES);
    this.dc = Array.from({ length: NUM_LINES }, () => new DCBlock());
    this.allpassState = new Float32Array(NUM_LINES);
    this.lineEnergy = new Float32Array(NUM_LINES);
    this.fdnY = new Float32Array(NUM_LINES);
    this.fdnMixed = new Float32Array(NUM_LINES);

    // 2-stage stereo Schroeder allpass input diffuser (eliminates metallic slapback on sharp drum transients)
    this.diffL1 = new SchroederAllpass(Math.round(this.sr * 0.0047), 0.52);
    this.diffL2 = new SchroederAllpass(Math.round(this.sr * 0.0079), 0.48);
    this.diffR1 = new SchroederAllpass(Math.round(this.sr * 0.0053), 0.52);
    this.diffR2 = new SchroederAllpass(Math.round(this.sr * 0.0087), 0.48);

    // 125 Hz HPF on FDN reverb send so Haecceity dry sub-bass stays tight & punchy
    this.sendHpCoeff = 1.0 - Math.exp(-TAU * 125 / this.sr);
    this.sendHpL = 0;
    this.sendHpR = 0;

    // Subtle incommensurate LFO modulation across the 8 FDN lines to break up metallic standing modes
    this.fdnLfoPhase = new Float32Array([0.0, 0.13, 0.27, 0.41, 0.53, 0.67, 0.79, 0.91]);
    this.fdnLfoInc = new Float32Array([
      0.19 / this.sr, 0.23 / this.sr, 0.29 / this.sr, 0.31 / this.sr,
      0.37 / this.sr, 0.41 / this.sr, 0.43 / this.sr, 0.47 / this.sr,
    ]);

    this.targetDelaySamp = new Float32Array(NUM_LINES).fill(this.sr * 0.022);
    this.curDelaySamp = new Float32Array(NUM_LINES).fill(this.sr * 0.022);
    this.targetFb = new Float32Array(NUM_LINES).fill(0.70);
    this.curFb = new Float32Array(NUM_LINES).fill(0.70);
    this.targetDamp = new Float32Array(NUM_LINES).fill(0.32);
    this.curDamp = new Float32Array(NUM_LINES).fill(0.32);
    this.targetDrive = new Float32Array(NUM_LINES).fill(0.08);
    this.curDrive = new Float32Array(NUM_LINES).fill(0.08);
    this.targetShimmer = new Float32Array(NUM_LINES).fill(0.08);
    this.curShimmer = new Float32Array(NUM_LINES).fill(0.08);
    this.rayInst = new Int32Array(NUM_LINES).fill(-1);

    this.targetProximity = 0.25;
    this.curProximity = 0.25;
    this.targetSkew = 0.0;
    this.curSkew = 0.0;
    this.targetEnclosure = 0.6;
    this.curEnclosure = 0.6;
    this.targetMorphWash = 0.0;
    this.curMorphWash = 0.0;
    this.bridgeBoost = 0.0;

    this.chamberFreeze = false;

    this.weaponFoley = new WeaponFoley(this.sr);
    this.footsteps = new FootstepFoley(this.sr);
    this.enemyAudio = new SpatialEnemyAudio(this.sr);
    this.totems = new SpatialTotemSynth(this.sr);
    this.perfFx = new MasterPerfFx(this.sr);
    this.playing = false;

    // Multi-Stem lossless capture buffers (Master + Dry Haecceity + Wet Spatial Chamber)
    this.recording = false;
    this.recBufL = new Float32Array(4096);
    this.recBufR = new Float32Array(4096);
    this.recDryL = new Float32Array(4096);
    this.recDryR = new Float32Array(4096);
    this.recWetL = new Float32Array(4096);
    this.recWetR = new Float32Array(4096);
    this.recIdx = 0;

    this.chamberGain = 0.14;
    this.curChamberGain = 0.14;
    this.masterGain = 0.90;
    this.curMasterGain = 0.90;
    this.gainSlew = 1.0 - Math.exp(-1.0 / (this.sr * 0.015));
    this.autoErode = true;
    this.erodeThreshold = 0.28;

    this.rmsEnv = 0;
    this.peakChamber = 0;
    this.peakMaster = 0;
    this.prevMono = 0;
    this.zcrAccum = 0;
    this.zcrSamples = 0;
    this.erodeCooldownSamples = 0;

    this.telemetryCounter = 0;
    this.scopeBuf = new Float32Array(64);
    this.scopeIdx = 0;

    this.outDcL = new DCBlock();
    this.outDcR = new DCBlock();

    this.port.onmessage = (e) => this.handleMessage(e.data);
  }

  handleMessage(msg) {
    if (!msg || !msg.type) return;
    switch (msg.type) {
      case 'transport':
        if (typeof msg.playing === 'boolean') this.playing = msg.playing;
        if (typeof msg.bpm === 'number' && msg.bpm >= 30) {
          this.totems.bpm = msg.bpm;
          this.perfFx.bpm = msg.bpm;
        }
        break;
      case 'tape':
        if (typeof msg.baseHz === 'number' && msg.baseHz > 20) {
          this.totems.baseHz = msg.baseHz;
        }
        break;
      case 'weaponFire':
        this.weaponFoley.trigger(msg.weapon || 1, msg.param ?? 128, !!msg.alt);
        break;
      case 'weaponBeam':
        this.weaponFoley.setBeam(msg.mode || 0, msg.progress || 0);
        break;
      case 'footstep':
        this.footsteps.trigger(msg.mat ?? 1, msg.side ?? 1, !!msg.sprint);
        break;
      case 'chamberRays': {
        const rays = msg.rays;
        if (!Array.isArray(rays)) break;
        for (let i = 0; i < Math.min(NUM_LINES, rays.length); i++) {
          const r = rays[i];
          const delayMs = clamp(Number(r.delayMs) || 20, 2.2, 132.0);
          this.targetDelaySamp[i] = (delayMs * 0.001) * this.sr;
          this.targetFb[i] = clamp(Number(r.fb) || 0.72, 0.16, 0.88);
          const dampHz = clamp(Number(r.dampHz) || 3200, 220, this.sr * 0.40);
          this.targetDamp[i] = 1.0 - Math.exp(-TAU * dampHz / this.sr);
          this.targetDrive[i] = clamp(Number(r.drive) || 0.06, 0.0, 0.85);
          this.targetShimmer[i] = clamp(Number(r.shimmer) || 0.06, 0.0, 0.85);
          this.rayInst[i] = typeof r.inst === 'number' ? r.inst : -1;
        }
        if (typeof msg.proximity === 'number') this.targetProximity = clamp(msg.proximity, 0, 1);
        if (typeof msg.stereoSkew === 'number') this.targetSkew = clamp(msg.stereoSkew, -1, 1);
        if (typeof msg.enclosure === 'number') this.targetEnclosure = clamp(msg.enclosure, 0, 1);
        break;
      }
      case 'mixParam':
        if (msg.key === 'chamberGain') {
          this.chamberGain = clamp(msg.value, 0, 0.85);
          if (!this.playing) this.curChamberGain = this.chamberGain;
        } else if (msg.key === 'masterGain') {
          this.masterGain = clamp(msg.value, 0, 1.2);
          if (!this.playing) this.curMasterGain = this.masterGain;
        }
        break;
      case 'erodeConfig':
        if (typeof msg.enabled === 'boolean') this.autoErode = msg.enabled;
        if (typeof msg.threshold === 'number') this.erodeThreshold = clamp(msg.threshold, 0.10, 0.85);
        break;
      case 'worldSculpt':
        if (typeof msg.morphWash === 'number') this.targetMorphWash = clamp(msg.morphWash, 0, 1.0);
        break;
      case 'sectorBridge':
        this.bridgeBoost = Math.max(this.bridgeBoost, clamp(msg.amount ?? 0.5, 0.1, 0.85));
        break;
      case 'enemyCues':
        this.enemyAudio.updateCues(msg.cues);
        break;
      case 'combatEvent':
        this.enemyAudio.triggerEvent(msg.kind || 3, msg.pan || 0);
        break;
      case 'totems':
        this.totems.updateTotems(msg.totems);
        break;
      case 'perfFx':
        if (typeof msg.freeze === 'boolean') this.chamberFreeze = msg.freeze;
        this.perfFx.setState(msg);
        break;
      case 'record':
        this.recording = !!msg.active;
        if (!this.recording && this.recIdx > 0) {
          this.port.postMessage({
            type: 'recChunk',
            l: this.recBufL.slice(0, this.recIdx),
            r: this.recBufR.slice(0, this.recIdx),
            dryL: this.recDryL.slice(0, this.recIdx),
            dryR: this.recDryR.slice(0, this.recIdx),
            wetL: this.recWetL.slice(0, this.recIdx),
            wetR: this.recWetR.slice(0, this.recIdx),
          });
          this.recIdx = 0;
        } else if (this.recording) {
          this.recIdx = 0;
        }
        break;
    }
  }

  process(inputs, outputs) {
    const out = outputs[0];
    if (!out || out.length === 0) return true;
    const outL = out[0];
    const outR = out[1] || out[0];
    const blockLen = outL.length;

    const inBus = inputs[0];
    const inL = inBus && inBus[0] ? inBus[0] : null;
    const inR = inBus && inBus[1] ? inBus[1] : inL;

    const slewDelay = 1.0 - Math.exp(-1.0 / (this.sr * 0.032));
    const slewParam = 1.0 - Math.exp(-1.0 / (this.sr * 0.024));
    const envAtk = 1.0 - Math.exp(-1.0 / (this.sr * 0.008));
    const envRel = 1.0 - Math.exp(-1.0 / (this.sr * 0.14));
    const bridgeRel = Math.exp(-1.0 / (this.sr * 0.55));

    const y = this.fdnY;
    const mixed = this.fdnMixed;
    const frozen = this.chamberFreeze;
    const modDepthSamp = (frozen ? 0.00012 : 0.00022) * this.sr;

    for (let i = 0; i < blockLen; i++) {
      this.curChamberGain += (this.chamberGain - this.curChamberGain) * this.gainSlew;
      this.curMasterGain += (this.masterGain - this.curMasterGain) * this.gainSlew;
      this.curProximity += (this.targetProximity - this.curProximity) * slewParam;
      this.curSkew += (this.targetSkew - this.curSkew) * slewParam;
      this.curEnclosure += (this.targetEnclosure - this.curEnclosure) * slewParam;
      this.curMorphWash += (this.targetMorphWash - this.curMorphWash) * slewParam;
      this.bridgeBoost *= bridgeRel;

      const sendL = inL ? inL[i] : 0;
      const sendR = inR ? inR[i] : 0;

      // High-pass dry send at ~125 Hz before entering FDN so reverb tails stay spacious & never muddy sub-bass
      this.sendHpL += (sendL - this.sendHpL) * this.sendHpCoeff;
      this.sendHpR += (sendR - this.sendHpR) * this.sendHpCoeff;
      const hpSendL = sendL - this.sendHpL;
      const hpSendR = sendR - this.sendHpR;

      const [wL, wR] = this.weaponFoley.process();
      const [fL, fR] = this.footsteps.process();
      const [eL, eR] = this.enemyAudio.process();
      const [tL, tR] = this.totems.process(this.playing, 0.5 * (sendL + sendR));

      // When Chamber Freeze is active, close input gate and sustain infinite crystalline reflections!
      const excGate = frozen ? 0.0 : 1.0;
      const rawExcL = (hpSendL * 0.42 + wL * 0.55 + fL * 0.65 + tL * 0.45) * excGate;
      const rawExcR = (hpSendR * 0.42 + wR * 0.55 + fR * 0.65 + tR * 0.45) * excGate;
      // 2-stage stereo allpass diffusion smears sharp drum transients into lush room reflections
      const excL = this.diffL2.process(this.diffL1.process(rawExcL));
      const excR = this.diffR2.process(this.diffR1.process(rawExcR));

      for (let k = 0; k < NUM_LINES; k++) {
        this.curDelaySamp[k] += (this.targetDelaySamp[k] - this.curDelaySamp[k]) * slewDelay;
        this.curFb[k] += (this.targetFb[k] - this.curFb[k]) * slewParam;
        this.curDamp[k] += (this.targetDamp[k] - this.curDamp[k]) * slewParam;
        this.curDrive[k] += (this.targetDrive[k] - this.curDrive[k]) * slewParam;
        this.curShimmer[k] += (this.targetShimmer[k] - this.curShimmer[k]) * slewParam;

        this.fdnLfoPhase[k] = (this.fdnLfoPhase[k] + this.fdnLfoInc[k]) % 1.0;
        const modDelay = this.curDelaySamp[k] + Math.sin(TAU * this.fdnLfoPhase[k]) * modDepthSamp;
        let s = this.delays[k].read(modDelay);
        const effDamp = frozen ? Math.max(this.curDamp[k], 0.58) : this.curDamp[k];
        this.lp[k] += (s - this.lp[k]) * effDamp;
        s = this.lp[k];

        const sh = (frozen ? 0.48 : this.curShimmer[k] * 0.45);
        if (sh > 0.02) {
          const ap = -sh * s + this.allpassState[k];
          this.allpassState[k] = s + sh * ap;
          s = s * (1.0 - sh * 0.45) + ap * (sh * 0.45);
        }

        s = this.dc[k].process(s);
        y[k] = s;
        this.lineEnergy[k] = this.lineEnergy[k] * 0.996 + Math.abs(s) * 0.004;
      }

      const a0 = y[0] + y[1], a1 = y[0] - y[1];
      const a2 = y[2] + y[3], a3 = y[2] - y[3];
      const a4 = y[4] + y[5], a5 = y[4] - y[5];
      const a6 = y[6] + y[7], a7 = y[6] - y[7];
      const b0 = a0 + a2, b1 = a1 + a3, b2 = a0 - a2, b3 = a1 - a3;
      const b4 = a4 + a6, b5 = a5 + a7, b6 = a4 - a6, b7 = a5 - a7;
      const invS8 = 0.35355339;
      mixed[0] = (b0 + b4) * invS8; mixed[1] = (b1 + b5) * invS8;
      mixed[2] = (b2 + b6) * invS8; mixed[3] = (b3 + b7) * invS8;
      mixed[4] = (b0 - b4) * invS8; mixed[5] = (b1 - b5) * invS8;
      mixed[6] = (b2 - b6) * invS8; mixed[7] = (b3 - b7) * invS8;

      for (let k = 0; k < NUM_LINES; k++) {
        const inj = (k & 1) === 0 ? excL : excR;
        const fb = frozen ? 0.9965 : this.curFb[k];
        const rawFb = mixed[k] * fb + inj * 0.34;
        const drv = this.curDrive[k];
        const fbSig = drv > 0.05
          ? softClipCeiling(fastTanh(rawFb * (1.0 + drv * 0.85)) / (1.0 + drv * 0.55), 0.88, 0.98)
          : softClipCeiling(rawFb, 0.85, 0.98);
        this.delays[k].write(fbSig);
      }

      const skewL = 1.0 - this.curSkew * 0.35;
      const skewR = 1.0 + this.curSkew * 0.35;
      const chL = (y[0] + y[2] - y[4] + y[6]) * 0.36 * skewL;
      const chR = (y[1] - y[3] + y[5] + y[7]) * 0.36 * skewR;

      const baseWet = clamp(this.curChamberGain, 0, 0.85);
      const freezeBoost = frozen ? 0.36 : 0.0;
      const wetReturn = clamp(baseWet * (0.60 + this.curEnclosure * 0.45 + this.curMorphWash * 0.40 + this.bridgeBoost * 0.45) + freezeBoost, 0, 0.85);
      const spatialRawL = this.outDcL.process(chL * wetReturn + wL * 0.45 + fL * 0.45 + eL * 0.65 + tL * 0.72) * this.curMasterGain;
      const spatialRawR = this.outDcR.process(chR * wetReturn + wR * 0.45 + fR * 0.45 + eR * 0.65 + tR * 0.72) * this.curMasterGain;
      const spatialL = softClipCeiling(spatialRawL, 0.86, 0.98);
      const spatialR = softClipCeiling(spatialRawR, 0.86, 0.98);

      // Process Master Performance FX on combined mix; crossfade in ONLY when engaged!
      const [fxL, fxR, fxBlend] = this.perfFx.process(sendL + spatialL, sendR + spatialR);
      const finalL = fxBlend > 0.001
        ? softClipCeiling(spatialL * (1.0 - fxBlend) + fxL * fxBlend, 0.90, 0.992)
        : spatialL;
      const finalR = fxBlend > 0.001
        ? softClipCeiling(spatialR * (1.0 - fxBlend) + fxR * fxBlend, 0.90, 0.992)
        : spatialR;

      outL[i] = finalL;
      outR[i] = finalR;

      if (this.recording) {
        const fullL = softClipCeiling(sendL * (1.0 - fxBlend) + finalL, 0.92, 0.992);
        const fullR = softClipCeiling(sendR * (1.0 - fxBlend) + finalR, 0.92, 0.992);
        this.recBufL[this.recIdx] = fullL;
        this.recBufR[this.recIdx] = fullR;
        this.recDryL[this.recIdx] = clamp(sendL, -1, 1);
        this.recDryR[this.recIdx] = clamp(sendR, -1, 1);
        this.recWetL[this.recIdx] = clamp(spatialL, -1, 1);
        this.recWetR[this.recIdx] = clamp(spatialR, -1, 1);
        this.recIdx++;
        if (this.recIdx >= this.recBufL.length) {
          this.port.postMessage({
            type: 'recChunk',
            l: new Float32Array(this.recBufL),
            r: new Float32Array(this.recBufR),
            dryL: new Float32Array(this.recDryL),
            dryR: new Float32Array(this.recDryR),
            wetL: new Float32Array(this.recWetL),
            wetR: new Float32Array(this.recWetR),
          });
          this.recIdx = 0;
        }
      }

      const chMono = 0.5 * (chL + chR);
      const chAbs = Math.max(Math.abs(chL), Math.abs(chR)) * 2.5;
      this.rmsEnv += (chAbs - this.rmsEnv) * (chAbs > this.rmsEnv ? envAtk : envRel);

      if ((chMono >= 0 && this.prevMono < 0) || (chMono < 0 && this.prevMono >= 0)) {
        this.zcrAccum++;
      }
      this.prevMono = chMono;
      this.zcrSamples++;

      this.peakChamber = Math.max(this.peakChamber, Math.max(Math.abs(chL), Math.abs(chR)));
      this.peakMaster = Math.max(this.peakMaster, Math.max(Math.abs(finalL), Math.abs(finalR)));

      if ((i & 1) === 0) {
        this.scopeBuf[this.scopeIdx] = 0.5 * (finalL + finalR);
        this.scopeIdx = (this.scopeIdx + 1) % this.scopeBuf.length;
      }

      if (this.erodeCooldownSamples > 0) {
        this.erodeCooldownSamples--;
      } else if (this.autoErode && this.playing && !frozen && this.rmsEnv > this.erodeThreshold) {
        let hottestLine = 0;
        let maxE = -1;
        for (let k = 0; k < NUM_LINES; k++) {
          if (this.lineEnergy[k] > maxE) {
            maxE = this.lineEnergy[k];
            hottestLine = k;
          }
        }
        const zcrRate = this.zcrSamples > 0 ? this.zcrAccum / this.zcrSamples : 0.1;
        const centroidNorm = clamp(zcrRate * 4.5, 0, 1);
        this.port.postMessage({
          type: 'audioWrite',
          energy: clamp(this.rmsEnv, 0, 1),
          centroid: centroidNorm,
          hottestLine,
          hottestInst: this.rayInst[hottestLine],
        });
        this.erodeCooldownSamples = Math.floor(this.sr * (0.48 + (1.0 - clamp(this.rmsEnv, 0, 1)) * 0.45));
      }
    }

    if (++this.telemetryCounter >= 12) {
      this.telemetryCounter = 0;
      const centroid = this.zcrSamples > 0 ? clamp((this.zcrAccum / this.zcrSamples) * 4.5, 0, 1) : 0;
      this.zcrAccum = 0;
      this.zcrSamples = 0;

      let hottestLine = 0;
      let maxE = -1;
      for (let k = 0; k < NUM_LINES; k++) {
        if (this.lineEnergy[k] > maxE) {
          maxE = this.lineEnergy[k];
          hottestLine = k;
        }
      }

      this.port.postMessage({
        type: 'chamberTelemetry',
        rmsEnv: this.rmsEnv,
        centroid,
        peakChamber: this.peakChamber,
        peakMaster: this.peakMaster,
        hottestLine,
        scope: Array.from(this.scopeBuf),
      });
      this.peakChamber *= 0.4;
      this.peakMaster *= 0.4;
    }

    return true;
  }
}

registerProcessor('sdf-chamber-processor', SdfChamberProcessor);
