/**
 * Parallel 3D SDF Acoustic Chamber Send + Brutalist Foley Worklet (`sdf-chamber-processor`)
 *
 * Runs strictly IN PARALLEL alongside Haecceity Web's untouched direct output:
 *  - NEVER muffles, filters, or attenuates Haecceity's dry kicks, drums, IDM, or unstable synth!
 *  - ZERO pseudo-melodic synth / ZERO arpeggiator / ZERO MumbleSpeak!
 *  - Outputs ONLY:
 *      1. Subtle 8-line Hadamard FDN early/late 3D wall reflections driven by the 8 SDF acoustic rays
 *         (plus stereo L/R wall skew & smooth sector-border reverb tail).
 *      2. Dry surface-matched architectural footsteps into the 3D walls.
 *      3. Tight, non-melodic brutalist mechanical/transient weapon foley (clicks, thuds, static bursts).
 *      4. Closed-loop acoustic energy monitor for optional audio-triggered bytecode erosion.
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
    const d = clamp(delaySamples, 1.0, this.size - 3);
    let pos = this.w - 1 - d;
    if (pos < 0) pos += this.size;
    const i0 = Math.floor(pos) % this.size;
    const i1 = (i0 + 1) % this.size;
    const frac = pos - Math.floor(pos);
    return this.buf[i0] + (this.buf[i1] - this.buf[i0]) * frac;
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
    const f = 95 * Math.exp(-u * 12) + 38;
    this.p1 = (this.p1 + f * dt) % 1;
    this.lp += (n - this.lp) * (this.mat === 4 || this.mat === 5 ? 0.45 : 0.16);
    const s = (Math.sin(TAU * this.p1) * Math.exp(-u * 14) * 0.45 + this.lp * Math.exp(-u * 22) * 0.32) * 0.32;
    return [s * (1 - this.pan), s * (1 + this.pan)];
  }
}

/**
 * Tight non-melodic brutalist mechanical/transient weapon foley (no cheesy synth melodies).
 */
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
    v.dur = v.weapon === 7 ? 0.34 : (v.weapon === 2 ? 0.18 : 0.10);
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
      let s = 0;

      if (v.weapon === 2 || v.weapon === 7) {
        // Low hydraulic pressure thud / excision sub-drop
        const f = (v.weapon === 7 ? 95 : 130) * Math.exp(-u * 8.0) + 28;
        v.p1 = (v.p1 + f * dt) % 1;
        s = (Math.sin(TAU * v.p1) * Math.exp(-u * 5.0) * 0.55 + noise * Math.exp(-u * 14.0) * 0.25) * 0.42;
      } else if (v.weapon === 5) {
        // Short digital static crunch
        const gate = (((v.age * 4000) | 0) & 3) ? 1 : 0.2;
        s = noise * gate * Math.exp(-u * 11.0) * 0.30;
      } else {
        // Tight mechanical relay click / air impulse
        s = noise * Math.exp(-u * 20.0) * 0.26;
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
 * 3D Spatialized Enemy Audio Cues & Combat/Jump-Pad Brutalist Foley
 * - Up to 4 live panned enemy hums/telegraphs so you hear parasites orbiting behind you
 * - Non-melodic mechanical transients for jump pads, shockwave launches, hits, and banishes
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
      lp: 0,
    }));
    this.events = Array.from({ length: 4 }, () => ({
      active: false,
      kind: 0, // 1=jumpPad, 2=shockwave, 3=enemyHit, 4=enemyKill, 5=playerHit
      age: 0,
      dur: 0.2,
      pan: 0,
      p1: 0,
      rng: 0x7711,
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
    ev.pan = clamp(pan, -1, 1);
    ev.rng = ((ev.rng * 1664525) + 1013904223 + kind * 131) >>> 0;
    ev.dur = kind === 4 ? 0.38 : (kind === 2 ? 0.34 : (kind === 1 ? 0.24 : 0.14));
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
      c.rng = (Math.imul(c.rng, 1664525) + 1013904223) >>> 0;
      const n = (c.rng / 2147483648.0) - 1.0;
      let s = 0;

      if (c.type === 1) {
        // Clock-Leech: crisp zero-noise metallic tick panned in 3D space (100% silent between ticks!)
        c.tickPhase = (c.tickPhase + 6.0 * dt) % 1;
        if (c.tickPhase < 0.055) {
          const env = Math.exp(-c.tickPhase * 52.0);
          c.phase = (c.phase + 880 * dt) % 1;
          s = Math.sin(TAU * c.phase) * env * 0.085;
        }
      } else if (c.type === 2) {
        // Tape-Worm: clean low muted sub-pulse (no white noise hiss!)
        c.tickPhase = (c.tickPhase + 2.2 * dt) % 1;
        const env = 0.5 - 0.5 * Math.cos(TAU * c.tickPhase);
        c.phase = (c.phase + 64 * dt) % 1;
        s = Math.sin(TAU * c.phase) * env * 0.065;
      } else if (c.charge > 0.42) {
        // Sub-Warden / Boss: clean pure-sine sub swell ONLY while actively charging a shockwave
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
      const n = (ev.rng / 2147483648.0) - 1.0;
      let s = 0;

      if (ev.kind === 1) {
        // Jump-Pad pneumatic upward whoosh
        const f = 85 + u * 290;
        ev.p1 = (ev.p1 + f * dt) % 1;
        s = (Math.sin(TAU * ev.p1) * 0.45 + n * 0.35) * Math.sin(u * Math.PI) * 0.36;
      } else if (ev.kind === 2) {
        // Sub-Warden shockwave release drop
        const f = 140 * Math.exp(-u * 6.0) + 32;
        ev.p1 = (ev.p1 + f * dt) % 1;
        s = (Math.sin(TAU * ev.p1) * 0.68 + n * Math.exp(-u * 9.0) * 0.32) * Math.exp(-u * 3.5) * 0.48;
      } else if (ev.kind === 3) {
        // Enemy hit metallic fracture crunch
        const f = 320 * Math.exp(-u * 12.0) + 95;
        ev.p1 = (ev.p1 + f * dt) % 1;
        s = (Math.sin(TAU * ev.p1) * 0.4 + n * 0.6) * Math.exp(-u * 14.0) * 0.38;
      } else if (ev.kind === 4) {
        // Enemy banish / Boss limb shatter sub-implosion
        const f = 180 * Math.exp(-u * 7.5) + 26;
        ev.p1 = (ev.p1 + f * dt) % 1;
        s = (Math.sin(TAU * ev.p1) * 0.62 + n * Math.exp(-u * 8.0) * 0.42) * Math.exp(-u * 3.2) * 0.56;
      } else if (ev.kind === 5) {
        // Player hit by shockwave thump
        const f = 92 * Math.exp(-u * 10.0) + 30;
        ev.p1 = (ev.p1 + f * dt) % 1;
        s = (Math.sin(TAU * ev.p1) * 0.7 + n * 0.3) * Math.exp(-u * 9.0) * 0.52;
      }

      const gL = Math.sqrt(0.5 * (1.0 - ev.pan));
      const gR = Math.sqrt(0.5 * (1.0 + ev.pan));
      outL += s * gL;
      outR += s * gR;
    }

    return [outL, outR];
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

    this.weaponFoley = new WeaponFoley(this.sr);
    this.footsteps = new FootstepFoley(this.sr);
    this.enemyAudio = new SpatialEnemyAudio(this.sr);
    this.playing = false;

    // Lossless stereo master capture buffer (posts 4096-sample chunks when recording)
    this.recording = false;
    this.recBufL = new Float32Array(4096);
    this.recBufR = new Float32Array(4096);
    this.recIdx = 0;

    // Clean subtle parallel wet spatial room reflection return (never adds fuzz or masks Haecceity!)
    this.chamberGain = 0.14;
    this.masterGain = 0.90;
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
        if (msg.key === 'chamberGain') this.chamberGain = clamp(msg.value, 0, 0.85);
        else if (msg.key === 'masterGain') this.masterGain = clamp(msg.value, 0, 1.2);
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
      case 'record':
        this.recording = !!msg.active;
        if (!this.recording && this.recIdx > 0) {
          this.port.postMessage({
            type: 'recChunk',
            l: this.recBufL.slice(0, this.recIdx),
            r: this.recBufR.slice(0, this.recIdx),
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

    const y = new Float32Array(NUM_LINES);
    const baseWet = clamp(this.chamberGain, 0, 0.85);

    for (let i = 0; i < blockLen; i++) {
      this.curProximity += (this.targetProximity - this.curProximity) * slewParam;
      this.curSkew += (this.targetSkew - this.curSkew) * slewParam;
      this.curEnclosure += (this.targetEnclosure - this.curEnclosure) * slewParam;
      this.curMorphWash += (this.targetMorphWash - this.curMorphWash) * slewParam;
      this.bridgeBoost *= bridgeRel;

      // Parallel send ONLY (dry Haecceity goes directly to ctx.destination cleanly!)
      const sendL = inL ? inL[i] : 0;
      const sendR = inR ? inR[i] : 0;

      const [wL, wR] = this.weaponFoley.process();
      const [fL, fR] = this.footsteps.process();
      const [eL, eR] = this.enemyAudio.process();

      // Keep enemy cues dry & panned cleanly (never recirculated into FDN feedback)
      const excL = sendL * 0.36 + wL * 0.55 + fL * 0.65;
      const excR = sendR * 0.36 + wR * 0.55 + fR * 0.65;

      for (let k = 0; k < NUM_LINES; k++) {
        this.curDelaySamp[k] += (this.targetDelaySamp[k] - this.curDelaySamp[k]) * slewDelay;
        this.curFb[k] += (this.targetFb[k] - this.curFb[k]) * slewParam;
        this.curDamp[k] += (this.targetDamp[k] - this.curDamp[k]) * slewParam;
        this.curDrive[k] += (this.targetDrive[k] - this.curDrive[k]) * slewParam;
        this.curShimmer[k] += (this.targetShimmer[k] - this.curShimmer[k]) * slewParam;

        let s = this.delays[k].read(this.curDelaySamp[k]);
        this.lp[k] += (s - this.lp[k]) * this.curDamp[k];
        s = this.lp[k];

        const sh = this.curShimmer[k] * 0.45;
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
      const mixed = [
        (b0 + b4) * invS8, (b1 + b5) * invS8, (b2 + b6) * invS8, (b3 + b7) * invS8,
        (b0 - b4) * invS8, (b1 - b5) * invS8, (b2 - b6) * invS8, (b3 - b7) * invS8,
      ];

      for (let k = 0; k < NUM_LINES; k++) {
        const inj = (k & 1) === 0 ? excL : excR;
        const fbSig = fastTanh(mixed[k] * this.curFb[k] + inj * 0.34);
        this.delays[k].write(fbSig);
      }

      const skewL = 1.0 - this.curSkew * 0.35;
      const skewR = 1.0 + this.curSkew * 0.35;
      const chL = (y[0] + y[2] - y[4] + y[6]) * 0.36 * skewL;
      const chR = (y[1] - y[3] + y[5] + y[7]) * 0.36 * skewR;

      const wetReturn = clamp(baseWet * (0.60 + this.curEnclosure * 0.45 + this.curMorphWash * 0.40 + this.bridgeBoost * 0.45), 0, 0.72);
      const finalL = fastTanh(this.outDcL.process(chL * wetReturn + wL * 0.45 + fL * 0.45 + eL * 0.65) * this.masterGain);
      const finalR = fastTanh(this.outDcR.process(chR * wetReturn + wR * 0.45 + fR * 0.45 + eR * 0.65) * this.masterGain);

      outL[i] = finalL;
      outR[i] = finalR;

      if (this.recording) {
        this.recBufL[this.recIdx] = clamp(sendL + finalL, -1, 1);
        this.recBufR[this.recIdx] = clamp(sendR + finalR, -1, 1);
        this.recIdx++;
        if (this.recIdx >= this.recBufL.length) {
          this.port.postMessage({
            type: 'recChunk',
            l: new Float32Array(this.recBufL),
            r: new Float32Array(this.recBufR),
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
      } else if (this.autoErode && this.playing && this.rmsEnv > this.erodeThreshold) {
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
