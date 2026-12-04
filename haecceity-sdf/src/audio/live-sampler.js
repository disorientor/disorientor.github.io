/**
 * Live Sample & Mic-to-Orb 16-Slice Engine (`live-sampler.js`)
 *
 * Powers two instant creator / streamer features directly inside the 3D room:
 *  1. Drag-and-drop any .wav / .mp3 / .ogg / .m4a onto the canvas -> auto-normalized & sliced
 *     across all 16 pillars of the 3D Step Ring + spawned as a glowing, shootable 3D SAMPLE ORB.
 *  2. Hold [M] (or click [M] MIC ORB) -> captures 0.3s-3.0s from the user's microphone,
 *     trims leading silence, normalizes peak gain, and spawns their voice as a live 3D orb
 *     that can be shot with the Breakcore Shotgun [2] or thrown with Gravity Grab [3]!
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class LiveSampleOrbEngine {
  constructor() {
    this.ctx = null;
    this.destNode = null;
    this.masterGain = null;
    this.panner = null;
    this.filter = null;
    this.buffer = null;
    this.label = '';
    this.active = false;
    this.muted = false;
    this.gainVal = 0.88;

    // 16-step slice mapping (each step 0..15 maps to a slice index 0..15, or -1 if muted)
    this.sliceMap = Array.from({ length: 16 }, (_, i) => i);
    this.slicePitch = new Float32Array(16).fill(1.0);
    this.sliceReverse = new Uint8Array(16);
    this.dopplerRate = 1.0;
    this.peakLevel = 0;

    // Live 3D Orb physics state (spawns right in front of the player!)
    this.orb = {
      active: false,
      pos: [0, 0.2, 0.8],
      homePos: [0, 0.2, 0.8],
      vel: [0, 0, 0],
      grabbed: false,
      thrown: false,
      pulse: 0,
      radius: 0.46,
    };

    // Mic recording state
    this.micRecording = false;
    this.micStartedAtMs = 0;
    this.micStream = null;
    this.mediaRecorder = null;
    this.micChunks = [];
    this.micMaxTimer = null;
    this.activeSources = new Set();
  }

  attachAudio(ctx, destinationNode) {
    if (!ctx || !destinationNode) return;
    if (this.ctx === ctx && this.masterGain) return;
    this.ctx = ctx;
    this.destNode = destinationNode;

    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 14000;
    this.filter.Q.value = 0.9;

    this.panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.gainVal;

    if (this.panner) {
      this.filter.connect(this.panner);
      this.panner.connect(this.masterGain);
    } else {
      this.filter.connect(this.masterGain);
    }
    this.masterGain.connect(destinationNode);
  }

  /**
   * Trim leading silence and peak-normalize an AudioBuffer so mic grabs & dropped samples hit loud.
   */
  normalizeAndTrimBuffer(rawBuf) {
    if (!this.ctx || !rawBuf || rawBuf.length < 64) return rawBuf;
    const sr = rawBuf.sampleRate;
    const chCount = Math.min(2, rawBuf.numberOfChannels);
    const len = rawBuf.length;

    let maxAbs = 0;
    for (let c = 0; c < chCount; c++) {
      const d = rawBuf.getChannelData(c);
      for (let i = 0; i < len; i++) {
        const a = Math.abs(d[i]);
        if (a > maxAbs) maxAbs = a;
      }
    }
    if (maxAbs < 1e-5) return rawBuf;

    // Trim leading silence below 3% of peak (max 0.35s trim)
    const thresh = maxAbs * 0.03;
    let startIdx = 0;
    const maxLead = Math.min(len - 256, Math.floor(sr * 0.35));
    for (let i = 0; i < maxLead; i++) {
      let loud = false;
      for (let c = 0; c < chCount; c++) {
        if (Math.abs(rawBuf.getChannelData(c)[i]) >= thresh) {
          loud = true;
          break;
        }
      }
      if (loud) {
        startIdx = Math.max(0, i - 64);
        break;
      }
    }

    // Cap sample length to 8 seconds so 16-slice rhythmic chopping stays tight
    const maxLen = Math.min(len - startIdx, Math.floor(sr * 8.0));
    const outLen = Math.max(256, maxLen);
    const out = this.ctx.createBuffer(chCount, outLen, sr);
    const normGain = 0.92 / maxAbs;
    const fadeN = Math.min(128, Math.floor(outLen * 0.05));

    for (let c = 0; c < chCount; c++) {
      const src = rawBuf.getChannelData(c);
      const dst = out.getChannelData(c);
      for (let i = 0; i < outLen; i++) {
        let s = src[startIdx + i] * normGain;
        if (i < fadeN) s *= i / fadeN;
        else if (i > outLen - fadeN) s *= (outLen - i) / fadeN;
        dst[i] = clamp(s, -0.98, 0.98);
      }
    }
    return out;
  }

  async loadFromArrayBuffer(arrayBuffer, label = 'SAMPLE', spawnPos = null) {
    if (!this.ctx) throw new Error('AudioContext not ready');
    const decoded = await this.ctx.decodeAudioData(arrayBuffer.slice(0));
    this.buffer = this.normalizeAndTrimBuffer(decoded);
    this.label = String(label || 'SAMPLE').replace(/\.[^.]+$/, '').slice(0, 14).toUpperCase();
    this.active = true;
    this.muted = false;
    this.sliceMap = Array.from({ length: 16 }, (_, i) => i);
    this.slicePitch.fill(1.0);
    this.sliceReverse.fill(0);
    this.dopplerRate = 1.0;

    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.gainVal, this.ctx.currentTime, 0.015);
    }

    this.orb.active = true;
    this.orb.grabbed = false;
    this.orb.thrown = false;
    this.orb.vel = [0, 0, 0];
    if (Array.isArray(spawnPos)) {
      this.orb.pos = [...spawnPos];
      this.orb.homePos = [...spawnPos];
    }
    this.orb.pulse = 1.0;
    return { duration: this.buffer.duration, label: this.label };
  }

  async loadFromFile(file, spawnPos = null) {
    if (!file) throw new Error('No file provided');
    const ab = await file.arrayBuffer();
    return this.loadFromArrayBuffer(ab, file.name || 'SAMPLE', spawnPos);
  }

  async startMicCapture({ maxDurationMs = 3000, onAutoStop = null } = {}) {
    if (this.micRecording) return true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Microphone API unavailable');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true },
    });
    this.micStream = stream;
    this.micChunks = [];

    const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
    let mimeType = '';
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported) {
      for (const m of mimeCandidates) {
        if (MediaRecorder.isTypeSupported(m)) { mimeType = m; break; }
      }
    }
    this.mediaRecorder = mimeType
      ? new MediaRecorder(stream, { mimeType })
      : new MediaRecorder(stream);
    this.mediaRecorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) this.micChunks.push(ev.data);
    };
    this.micRecording = true;
    this.micStartedAtMs = performance.now();
    this.mediaRecorder.start(80);

    clearTimeout(this.micMaxTimer);
    this.micMaxTimer = setTimeout(() => {
      if (this.micRecording && onAutoStop) onAutoStop();
    }, maxDurationMs);
    return true;
  }

  async stopMicCapture(spawnPos = null) {
    clearTimeout(this.micMaxTimer);
    if (!this.micRecording || !this.mediaRecorder) return null;
    this.micRecording = false;
    const rec = this.mediaRecorder;
    const stream = this.micStream;
    this.mediaRecorder = null;
    this.micStream = null;

    const blob = await new Promise((resolve) => {
      rec.onstop = () => resolve(new Blob(this.micChunks, { type: rec.mimeType || 'audio/webm' }));
      try { rec.stop(); } catch (_) { resolve(null); }
    });
    if (stream) {
      for (const tr of stream.getTracks()) tr.stop();
    }
    this.micChunks = [];
    if (!blob || blob.size < 128) return null;
    const ab = await blob.arrayBuffer();
    return this.loadFromArrayBuffer(ab, 'MIC ORB', spawnPos);
  }

  getMicDurationSec() {
    if (!this.micRecording) return 0;
    return Math.max(0, (performance.now() - this.micStartedAtMs) / 1000);
  }

  triggerSlice(stepIdx, { velocity = 0.95, rateMul = 1.0, stutterCount = 1, bpm = 150, pan = null } = {}) {
    if (!this.active || this.muted || !this.buffer || !this.ctx || !this.filter) return false;
    const s = ((stepIdx | 0) % 16 + 16) % 16;
    const mapped = this.sliceMap[s];
    if (mapped < 0) return false;

    const now = this.ctx.currentTime;
    const bufDur = this.buffer.duration;
    const sliceDur = Math.max(0.055, bufDur / 16);
    const offset = clamp((mapped / 16) * bufDur, 0, Math.max(0, bufDur - 0.04));
    const stepSec = 60 / Math.max(40, bpm) / 4;
    const playDur = Math.min(bufDur - offset, Math.max(0.06, Math.min(sliceDur * 1.15, stepSec * 1.35)));
    const rate = clamp(this.slicePitch[s] * this.dopplerRate * rateMul, 0.35, 3.2);

    const hits = clamp(stutterCount | 0, 1, 4);
    const subDt = playDur / hits;

    for (let h = 0; h < hits; h++) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffer;
      src.playbackRate.setValueAtTime(rate * (1 + h * 0.04), now + h * subDt);

      const env = this.ctx.createGain();
      const t0 = now + h * subDt;
      const dur = Math.max(0.03, subDt * 0.94);
      const gainPeak = clamp(velocity, 0.1, 1.2);
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(gainPeak, t0 + 0.004);
      env.gain.setValueAtTime(gainPeak, t0 + Math.max(0.006, dur - 0.012));
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      src.connect(env);
      env.connect(this.filter);
      if (this.panner && typeof pan === 'number') {
        this.panner.pan.setTargetAtTime(clamp(pan, -1, 1), t0, 0.015);
      }

      this.activeSources.add(src);
      src.onended = () => {
        this.activeSources.delete(src);
        try { src.disconnect(); env.disconnect(); } catch (_) {}
      };
      try {
        src.start(t0, offset, dur / Math.max(0.35, rate) + 0.02);
        src.stop(t0 + dur + 0.01);
      } catch (_) {}
    }

    this.peakLevel = Math.min(1.2, Math.max(this.peakLevel, velocity));
    this.orb.pulse = 1.0;
    return true;
  }

  /**
   * Breakcore Shotgun blast on the Sample Orb or Step Ring: scrambles slices + pitches into instant chaos!
   */
  shotgunScramble(centerStep = -1) {
    if (!this.active) return;
    const steps = centerStep >= 0
      ? [centerStep - 2, centerStep - 1, centerStep, centerStep + 1, centerStep + 2].map((x) => ((x % 16) + 16) % 16)
      : Array.from({ length: 16 }, (_, i) => i);
    const pitchChoices = [0.75, 1.0, 1.0, 1.25, 1.5, 2.0, 0.5];
    for (const s of steps) {
      this.sliceMap[s] = Math.floor(Math.random() * 16);
      this.slicePitch[s] = pitchChoices[Math.floor(Math.random() * pitchChoices.length)];
    }
    this.orb.pulse = 1.0;
  }

  setSpatialAudio({ pan = 0, dist = 3.0, doppler = 1.0, cutoffHz = null } = {}) {
    this.dopplerRate = clamp(doppler, 0.45, 2.2);
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.panner) {
      this.panner.pan.setTargetAtTime(clamp(pan, -1, 1), now, 0.02);
    }
    if (this.filter) {
      const distCut = clamp(15000 - Math.max(0, dist - 2.0) * 1400, 900, 15000);
      this.filter.frequency.setTargetAtTime(cutoffHz ?? distCut, now, 0.025);
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.gainVal, this.ctx.currentTime, 0.015);
    }
    return this.muted;
  }

  clear() {
    this.active = false;
    this.buffer = null;
    this.label = '';
    this.orb.active = false;
    this.orb.grabbed = false;
    this.orb.thrown = false;
    for (const src of this.activeSources) {
      try { src.stop(); } catch (_) {}
    }
    this.activeSources.clear();
  }

  update(dt) {
    this.peakLevel = Math.max(0, this.peakLevel - dt * 3.8);
    this.orb.pulse = Math.max(0, this.orb.pulse - dt * 3.2);
  }
}
