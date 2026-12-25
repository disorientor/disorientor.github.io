// ============================================================================
// KEYGEN//SID — Authentic MOS 6581/8580 Web Audio Synthesizer Engine
// Strictly C64 SID-chip synthesis with morphing timbre patches, expressive
// long bendy vocal-line leads, 50Hz PAL arps, 23-bit LFSR cracktro drums,
// live $D400-$D418 register mirror, and audio-reactive demoscene telemetry.
// ============================================================================
(() => {
  'use strict';

  const midiToHz = m => 440 * Math.pow(2, (m - 69) / 12);
  const hzToSidFreq = hz => Math.max(0, Math.min(65535, Math.round(hz * 16777216 / 985248)));

  const SID_A = [0.002, 0.008, 0.016, 0.024, 0.038, 0.056, 0.068, 0.08, 0.1, 0.25, 0.5, 0.8, 1.0, 3.0, 5.0, 8.0];
  const SID_DR = [0.006, 0.024, 0.048, 0.072, 0.114, 0.168, 0.204, 0.24, 0.3, 0.75, 1.5, 2.4, 3.0, 9.0, 15.0, 24.0];

  // Build anti-aliased PeriodicWave pulse tables (duty cycles 15%..50%) ONCE at init!
  // Keeps rapid bass/arp voices to 1 OscillatorNode (zero per-note WaveShaper allocation!).
  function makePulseWaves(ctx) {
    const duties = [0.15, 0.22, 0.30, 0.38, 0.50];
    const N = 48;
    return duties.map(d => {
      const real = new Float32Array(N);
      const imag = new Float32Array(N);
      for (let k = 1; k < N; k++) {
        imag[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * d);
      }
      return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
    });
  }

  // Strictly disconnect all ephemeral nodes when a source finishes (prevents 5-min audio graph buildup!)
  function autoDisconnect(src, nodes) {
    if (!src) return;
    src.onended = () => {
      src.onended = null;
      for (let i = 0; i < nodes.length; i++) {
        try { nodes[i].disconnect(); } catch {}
      }
    };
  }

  function makePwmCurve(k = 28) {
    const n = 2048, c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      c[i] = Math.tanh(k * x);
    }
    return c;
  }

  function make6581Drive(amount = 2.2) {
    const n = 1024, c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      c[i] = Math.tanh(amount * (x + 0.06 * x * x)) / Math.tanh(amount);
    }
    return c;
  }

  function makeLfsrNoiseBuffer(ctx) {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const out = buf.getChannelData(0);
    let reg = 0x7FFFF8;
    let hold = 0;
    const step = 3;
    for (let i = 0; i < len; i++) {
      if (i % step === 0) {
        const bit0 = ((reg >> 22) ^ (reg >> 17)) & 1;
        reg = ((reg << 1) | bit0) & 0x7FFFFF;
        const val =
          ((reg >> 22) & 1) << 7 |
          ((reg >> 20) & 1) << 6 |
          ((reg >> 16) & 1) << 5 |
          ((reg >> 13) & 1) << 4 |
          ((reg >> 11) & 1) << 3 |
          ((reg >> 7) & 1) << 2 |
          ((reg >> 4) & 1) << 1 |
          ((reg >> 2) & 1);
        hold = (val / 127.5) - 1.0;
      }
      out[i] = hold;
    }
    return buf;
  }

  function makeReverbIR(ctx, duration = 2.1, decay = 3.0) {
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1 - t, decay) * (1 - Math.exp(-i / (ctx.sampleRate * 0.01)));
        const white = Math.random() * 2 - 1;
        const coeff = 0.28 + 0.52 * t;
        lp = lp * coeff + white * (1 - coeff);
        data[i] = lp * env;
      }
    }
    return buf;
  }

  // 6 Classic C64 SID Lead Archetypes (loudness-matched via gainMul so none overpower the mix!)
  const LEAD_VOICES = [
    { id: 'wailing_vocal',   gainMul: 0.72, wf: 0x40, pw: 0.34, pwmRate: 2.2, pwmDepth: 0.32, ring: false, fat: true,  pluck: 0.00, powerIv: 0,   arpLead: false, octOff: 0,   a: 1, d: 7, s: 11, r: 4, vibDepth: 32, vibRate: 5.8, leadCut: 5000 },
    { id: 'power_fifth',     gainMul: 0.86, wf: 0x60, pw: 0.28, pwmRate: 2.6, pwmDepth: 0.22, ring: false, fat: false, pluck: 0.32, powerIv: 7,   arpLead: false, octOff: -12, a: 0, d: 6, s: 10, r: 3, vibDepth: 16, vibRate: 5.4, leadCut: 4600 },
    { id: 'ring_bell',       gainMul: 1.24, wf: 0x10, pw: 0.50, pwmRate: 1.5, pwmDepth: 0.10, ring: true,  fat: false, pluck: 0.18, powerIv: 0,   arpLead: false, octOff: 0,   a: 0, d: 7, s: 4,  r: 6, vibDepth: 12, vibRate: 5.2, leadCut: 6800 },
    { id: 'weeping_flute',   gainMul: 1.18, wf: 0x10, pw: 0.50, pwmRate: 1.4, pwmDepth: 0.15, ring: false, fat: false, pluck: 0.00, powerIv: 0,   arpLead: false, octOff: 0,   a: 2, d: 8, s: 13, r: 5, vibDepth: 40, vibRate: 6.2, leadCut: 3800 },
    { id: 'fast_arp_lead',   gainMul: 1.04, wf: 0x40, pw: 0.22, pwmRate: 4.2, pwmDepth: 0.20, ring: false, fat: false, pluck: 0.24, powerIv: 0,   arpLead: true,  octOff: 0,   a: 0, d: 5, s: 9,  r: 2, vibDepth: 0,  vibRate: 5.5, leadCut: 6000 },
    { id: 'plucked_clavi',   gainMul: 1.16, wf: 0x40, pw: 0.16, pwmRate: 3.0, pwmDepth: 0.14, ring: false, fat: false, pluck: 0.36, powerIv: 12,  arpLead: false, octOff: -12, a: 0, d: 5, s: 5,  r: 3, vibDepth: 10, vibRate: 5.8, leadCut: 5600 },
  ];

  // 8 Curated C64 SID Timbre Patches that morph across the endless journey!
  const TIMBRE_PATCHES = [
    {
      name: 'warm_pwm', chip: '6581', cut: 3600, res: 5.0, leadCut: 5400, leadRes: 2.6, rev: 0.22, del: 0.16,
      lead:  { wf: 0x40, pw: 0.34, pwmRate: 2.2, pwmDepth: 0.32, ring: false },
      lead2: { wf: 0x40, pw: 0.22, pwmRate: 3.1, pwmDepth: 0.26, ring: false },
      bass:  { wf: 0x20, pw: 0.44, pwmRate: 1.3, pwmDepth: 0.14 },
      arp:   { wf: 0x40, pw: 0.22, pwmRate: 4.8, pwmDepth: 0.18 },
    },
    {
      name: 'saw_pulse', chip: '6581', cut: 4200, res: 6.2, leadCut: 6200, leadRes: 3.2, rev: 0.18, del: 0.14,
      lead:  { wf: 0x60, pw: 0.28, pwmRate: 2.8, pwmDepth: 0.28, ring: false },
      lead2: { wf: 0x40, pw: 0.18, pwmRate: 3.8, pwmDepth: 0.22, ring: false },
      bass:  { wf: 0x60, pw: 0.40, pwmRate: 1.6, pwmDepth: 0.18 },
      arp:   { wf: 0x40, pw: 0.16, pwmRate: 5.5, pwmDepth: 0.15 },
    },
    {
      name: 'euro_choir', chip: 'dual', cut: 4600, res: 4.2, leadCut: 6800, leadRes: 2.0, rev: 0.28, del: 0.20,
      lead:  { wf: 0x40, pw: 0.42, pwmRate: 1.8, pwmDepth: 0.36, ring: false },
      lead2: { wf: 0x50, pw: 0.30, pwmRate: 2.5, pwmDepth: 0.30, ring: false },
      bass:  { wf: 0x20, pw: 0.50, pwmRate: 1.0, pwmDepth: 0.10 },
      arp:   { wf: 0x40, pw: 0.25, pwmRate: 4.2, pwmDepth: 0.20 },
    },
    {
      name: 'acid_6581', chip: '6581', cut: 2400, res: 9.5, leadCut: 4400, leadRes: 6.5, rev: 0.16, del: 0.18,
      lead:  { wf: 0x40, pw: 0.16, pwmRate: 3.6, pwmDepth: 0.26, ring: false },
      lead2: { wf: 0x20, pw: 0.22, pwmRate: 4.4, pwmDepth: 0.20, ring: false },
      bass:  { wf: 0x40, pw: 0.24, pwmRate: 2.4, pwmDepth: 0.30 },
      arp:   { wf: 0x20, pw: 0.20, pwmRate: 6.0, pwmDepth: 0.14 },
    },
    {
      name: 'crisp_8580', chip: '8580', cut: 5000, res: 5.8, leadCut: 7400, leadRes: 2.8, rev: 0.15, del: 0.12,
      lead:  { wf: 0x40, pw: 0.50, pwmRate: 2.0, pwmDepth: 0.24, ring: false },
      lead2: { wf: 0x40, pw: 0.25, pwmRate: 3.4, pwmDepth: 0.22, ring: false },
      bass:  { wf: 0x40, pw: 0.35, pwmRate: 1.5, pwmDepth: 0.22 },
      arp:   { wf: 0x40, pw: 0.18, pwmRate: 5.2, pwmDepth: 0.16 },
    },
    {
      name: 'glass_ring', chip: '8580', cut: 3800, res: 4.5, leadCut: 6000, leadRes: 2.4, rev: 0.30, del: 0.22,
      lead:  { wf: 0x50, pw: 0.36, pwmRate: 1.9, pwmDepth: 0.30, ring: false },
      lead2: { wf: 0x10, pw: 0.50, pwmRate: 2.0, pwmDepth: 0.15, ring: true },
      bass:  { wf: 0x20, pw: 0.45, pwmRate: 1.1, pwmDepth: 0.12 },
      arp:   { wf: 0x50, pw: 0.28, pwmRate: 3.8, pwmDepth: 0.20 },
    },
    {
      name: 'ballad_flute', chip: '6581', cut: 2900, res: 3.6, leadCut: 4600, leadRes: 2.0, rev: 0.36, del: 0.24,
      lead:  { wf: 0x50, pw: 0.46, pwmRate: 1.4, pwmDepth: 0.22, ring: false },
      lead2: { wf: 0x10, pw: 0.50, pwmRate: 1.2, pwmDepth: 0.12, ring: false },
      bass:  { wf: 0x10, pw: 0.50, pwmRate: 0.9, pwmDepth: 0.10 },
      arp:   { wf: 0x40, pw: 0.32, pwmRate: 3.2, pwmDepth: 0.22 },
    },
    {
      name: 'cyber_shred', chip: 'dual', cut: 4400, res: 7.4, leadCut: 7000, leadRes: 4.0, rev: 0.20, del: 0.15,
      lead:  { wf: 0x60, pw: 0.20, pwmRate: 4.2, pwmDepth: 0.34, ring: false },
      lead2: { wf: 0x60, pw: 0.32, pwmRate: 3.0, pwmDepth: 0.28, ring: false },
      bass:  { wf: 0x60, pw: 0.30, pwmRate: 2.0, pwmDepth: 0.25 },
      arp:   { wf: 0x40, pw: 0.15, pwmRate: 6.4, pwmDepth: 0.14 },
    },
  ];

  class SIDEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.filter = null;
      this.leadFilter = null;
      this.drive = null;
      this.comp = null;
      this.analyser = null;
      this.noiseBuf = null;
      this.pwmCurve = makePwmCurve(28);
      this.drive6581 = make6581Drive(2.35);
      this.drive8580 = make6581Drive(1.15);

      this.chip = '6581';
      this.filterCutoff = 3800;
      this.filterRes = 5.2;
      this.filterMode = 'lowpass';
      this.reverbMix = 0.22;
      this.delayMix = 0.16;
      this.volume = 0.78;
      this.patchIdx = 0;

      this.channels = {
        lead:  { vol: 0.72, mute: false, solo: false, wf: 0x40, pw: 0.34, pwmRate: 2.3, pwmDepth: 0.30, ring: false },
        lead2: { vol: 0.62, mute: false, solo: false, wf: 0x40, pw: 0.24, pwmRate: 3.1, pwmDepth: 0.26, ring: false },
        arp:   { vol: 0.46, mute: false, solo: false, wf: 0x40, pw: 0.22, pwmRate: 4.8, pwmDepth: 0.18, ring: false },
        bass:  { vol: 0.80, mute: false, solo: false, wf: 0x20, pw: 0.44, pwmRate: 1.3, pwmDepth: 0.14, ring: false },
        drums: { vol: 0.92, mute: false, solo: false },
      };

      this.regs = new Uint8Array(25);
      this.regs[0x18] = 0x1F;

      this.viz = {
        kick: 0, snare: 0, hat: 0, leadGate: 0, leadPitch: 0.5,
        leadBend: 0, lead2Gate: 0, bassHit: 0, arpEnergy: 0, energy: 0, sectionPulse: 0,
      };
      this.freqBuf = null;
      this.timeBuf = null;
      this.pulseWaves = null;
      this._lastDuckAt = -1;
      this._lastFilterAt = -1;
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return this.ctx;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC();
      this.ctx = ctx;
      this.noiseBuf = makeLfsrNoiseBuffer(ctx);
      this.pulseWaves = makePulseWaves(ctx);

      this.busFilter = ctx.createGain();
      this.busLead = ctx.createGain();
      this.busDirect = ctx.createGain();

      this.drumDrive = ctx.createWaveShaper();
      this.drumDrive.curve = make6581Drive(1.65);
      this.drumGain = ctx.createGain();
      this.drumGain.gain.value = 1.18;

      this.drive = ctx.createWaveShaper();
      this.drive.oversample = '2x';

      this.leadDrive = ctx.createWaveShaper();
      this.leadDrive.oversample = '2x';
      this.leadDrive.curve = make6581Drive(1.85);

      this.leadFilter = ctx.createBiquadFilter();
      this.leadFilter.type = 'lowpass';
      this.leadFilter.frequency.value = 5400;
      this.leadFilter.Q.value = 2.6;

      this.filter = ctx.createBiquadFilter();
      this.filter.type = this.filterMode;
      this.filter.frequency.value = this.filterCutoff;
      this.filter.Q.value = this.filterRes;

      this.comp = ctx.createDynamicsCompressor();
      this.comp.threshold.value = -12;
      this.comp.knee.value = 10;
      this.comp.ratio.value = 4.8;
      this.comp.attack.value = 0.003;
      this.comp.release.value = 0.095;

      this.master = ctx.createGain();
      this.master.gain.value = this.volume;

      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.72;
      this.freqBuf = new Uint8Array(this.analyser.frequencyBinCount);
      this.timeBuf = new Uint8Array(this.analyser.fftSize);

      this.reverb = ctx.createConvolver();
      this.reverb.buffer = makeReverbIR(ctx, 2.1, 3.0);
      this.revSend = ctx.createGain();
      this.revSend.gain.value = this.reverbMix * 0.75;
      this.revLeadSend = ctx.createGain();
      this.revLeadSend.gain.value = this.reverbMix * 1.05;

      this.delay = ctx.createDelay(1.2);
      this.delay.delayTime.value = 0.32;
      this.delayFb = ctx.createGain();
      this.delayFb.gain.value = 0.30;
      this.delayFilter = ctx.createBiquadFilter();
      this.delayFilter.type = 'lowpass';
      this.delayFilter.frequency.value = 3200;
      this.delaySend = ctx.createGain();
      this.delaySend.gain.value = this.delayMix * 0.85;

      this.delay.connect(this.delayFilter);
      this.delayFilter.connect(this.delayFb);
      this.delayFb.connect(this.delay);

      this.busFilter.connect(this.drive);
      this.drive.connect(this.filter);
      this.filter.connect(this.comp);
      this.filter.connect(this.revSend);
      this.revSend.connect(this.reverb);

      this.busLead.connect(this.leadDrive);
      this.leadDrive.connect(this.leadFilter);
      this.leadFilter.connect(this.comp);
      this.leadFilter.connect(this.revLeadSend);
      this.revLeadSend.connect(this.reverb);
      this.leadFilter.connect(this.delaySend);
      this.delaySend.connect(this.delay);
      this.delayFilter.connect(this.comp);

      this.reverb.connect(this.comp);

      this.busDirect.connect(this.drumDrive);
      this.drumDrive.connect(this.drumGain);
      this.drumGain.connect(this.comp);

      this.comp.connect(this.master);
      this.master.connect(this.analyser);
      this.analyser.connect(ctx.destination);

      this.applyTimbrePatch(this.patchIdx);
      return ctx;
    }

    // Morph smoothly into one of the 8 C64 SID timbre presets!
    applyTimbrePatch(idx, bpm = 138) {
      this.patchIdx = ((idx % TIMBRE_PATCHES.length) + TIMBRE_PATCHES.length) % TIMBRE_PATCHES.length;
      const p = TIMBRE_PATCHES[this.patchIdx];
      Object.assign(this.channels.lead, p.lead);
      Object.assign(this.channels.lead2, p.lead2);
      Object.assign(this.channels.bass, p.bass);
      Object.assign(this.channels.arp, p.arp);
      this.setChip(p.chip);
      this.setFilter(p.cut, p.res, 'lowpass');
      const dotted8th = (60 / Math.max(80, bpm)) * 0.75;
      this.setSpace(p.rev, p.del, dotted8th);
      if (this.ctx && this.leadFilter) {
        const now = this.ctx.currentTime;
        this.leadFilter.frequency.setTargetAtTime(p.leadCut, now, 0.35);
        this.leadFilter.Q.setTargetAtTime(p.leadRes, now, 0.35);
      }
      return p;
    }

    setSpace(revWet, delWet, delSec) {
      if (revWet != null) this.reverbMix = Math.max(0, Math.min(1, revWet));
      if (delWet != null) this.delayMix = Math.max(0, Math.min(0.65, delWet));
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      if (this.revSend) this.revSend.gain.setTargetAtTime(this.reverbMix * 0.72, now, 0.3);
      if (this.revLeadSend) this.revLeadSend.gain.setTargetAtTime(this.reverbMix * 1.05, now, 0.3);
      if (this.delaySend) this.delaySend.gain.setTargetAtTime(this.delayMix * 0.85, now, 0.3);
      if (delSec != null && this.delay) {
        this.delay.delayTime.setTargetAtTime(Math.max(0.08, Math.min(1.0, delSec)), now, 0.25);
      }
    }

    duckBacking(at, amount = 0.24, release = 0.085) {
      if (!this.busFilter || amount <= 0.01) return;
      // Prevent overlapping AudioParam ramps & prune timeline so it never leaks over hours!
      if (at < this._lastDuckAt + 0.095) return;
      this._lastDuckAt = at;
      const g = this.busFilter.gain;
      const floor = Math.max(0.48, 1.0 - amount);
      try {
        g.cancelScheduledValues(at);
        g.setValueAtTime(1.0, at);
        g.linearRampToValueAtTime(floor, at + 0.008);
        g.exponentialRampToValueAtTime(1.0, at + release);
      } catch {}
    }

    sweepFilterTo(cutoff, at) {
      if (!this.filter || !this.ctx) return;
      if (at <= this._lastFilterAt + 0.08) return;
      this._lastFilterAt = at;
      const f = this.filter.frequency;
      const clamped = Math.max(220, Math.min(9500, cutoff));
      try {
        f.cancelScheduledValues(at);
        f.setTargetAtTime(clamped, at, 0.06);
      } catch {}
    }

    setChip(chip) {
      this.chip = chip;
      if (!this.ctx) return;
      this.drive.curve = chip === '8580' ? this.drive8580 : this.drive6581;
      this.filter.Q.setTargetAtTime(chip === '8580' ? this.filterRes * 1.15 : this.filterRes * 0.9, this.ctx.currentTime, 0.08);
    }

    setFilter(cutoff, res, mode) {
      if (cutoff != null) this.filterCutoff = cutoff;
      if (res != null) this.filterRes = res;
      if (mode != null) this.filterMode = mode;
      const fc = Math.max(0, Math.min(2047, Math.round((this.filterCutoff - 120) / 7000 * 2047)));
      this.regs[0x15] = fc & 0x07;
      this.regs[0x16] = (fc >> 3) & 0xFF;
      const rNib = Math.max(0, Math.min(15, Math.round(this.filterRes)));
      this.regs[0x17] = (rNib << 4) | 0x07;
      const mBit = this.filterMode === 'bandpass' ? 0x20 : this.filterMode === 'highpass' ? 0x40 : 0x10;
      this.regs[0x18] = mBit | Math.round(this.volume * 15);

      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      this.filter.type = this.filterMode;
      this.filter.frequency.setTargetAtTime(Math.max(180, Math.min(14000, this.filterCutoff)), now, 0.06);
      this.filter.Q.setTargetAtTime(Math.max(0.5, Math.min(16, this.filterRes)), now, 0.06);
    }

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, v));
      this.regs[0x18] = (this.regs[0x18] & 0xF0) | Math.round(this.volume * 15);
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
      }
    }

    isAudible(chName) {
      const anySolo = Object.values(this.channels).some(c => c.solo);
      const ch = this.channels[chName];
      if (!ch || ch.mute) return false;
      if (anySolo && !ch.solo) return false;
      return ch.vol > 0.001;
    }

    updateVoiceRegs(voiceIdx, hz, wf, pw01, a, d, s, r, gate, ring, sync) {
      if (voiceIdx < 0 || voiceIdx > 2) return;
      const b = voiceIdx * 7;
      const sf = hzToSidFreq(hz);
      const pw12 = Math.max(0, Math.min(4095, Math.round(pw01 * 4095)));
      this.regs[b] = sf & 0xFF;
      this.regs[b + 1] = (sf >> 8) & 0xFF;
      this.regs[b + 2] = pw12 & 0xFF;
      this.regs[b + 3] = (pw12 >> 8) & 0x0F;
      this.regs[b + 4] = (wf & 0xF0) | (ring ? 0x04 : 0) | (sync ? 0x02 : 0) | (gate ? 1 : 0);
      this.regs[b + 5] = ((a & 0xF) << 4) | (d & 0xF);
      this.regs[b + 6] = ((s & 0xF) << 4) | (r & 0xF);
    }

    playNote(chName, midi, at, dur, opts = {}) {
      if (!this.ctx || !this.isAudible(chName)) return;
      const ctx = this.ctx;
      const ch = this.channels[chName];
      const wf = opts.wf ?? ch.wf ?? 0x40;
      const vel = (opts.vel ?? 0.8) * ch.vol;
      const aIdx = opts.a ?? 0;
      const dIdx = opts.d ?? 5;
      const sIdx = opts.s ?? 8;
      const rIdx = opts.r ?? 3;
      const pwBase = opts.pw ?? ch.pw ?? 0.34;
      const pwmDepth = opts.pwmDepth ?? ch.pwmDepth ?? 0.24;
      const pwmRate = opts.pwmRate ?? ch.pwmRate ?? 2.6;
      const ring = opts.ring ?? ch.ring ?? false;
      const isLead = chName === 'lead' || chName === 'lead2';

      const panVal = opts.pan != null
        ? opts.pan
        : (chName === 'lead' ? -0.10 : chName === 'lead2' ? 0.26 : chName === 'arp' ? 0.28 : 0);

      const hz = midiToHz(midi);
      const regVoice = chName === 'lead' ? 0 : chName === 'arp' ? 1 : chName === 'bass' ? 2 : -1;
      if (regVoice >= 0) {
        this.updateVoiceRegs(regVoice, hz, wf, pwBase, aIdx, dIdx, sIdx, rIdx, 1, ring, false);
      }

      if (typeof document === 'undefined' || !document.hidden) {
        const delayMs = Math.max(0, (at - ctx.currentTime) * 1000);
        setTimeout(() => {
          if (chName === 'lead') {
            this.viz.leadGate = Math.min(1, 0.55 + (opts.vel ?? 0.8) * 0.45);
            this.viz.leadPitch = Math.max(0, Math.min(1, (midi - 58) / 30));
            this.viz.leadBend = (opts.slideFrom != null || opts.bendTo != null) ? 1.0 : this.viz.leadBend * 0.5;
          } else if (chName === 'lead2') {
            this.viz.lead2Gate = 0.85;
          } else if (chName === 'bass') {
            this.viz.bassHit = Math.max(this.viz.bassHit, 0.85);
          } else if (chName === 'arp') {
            this.viz.arpEnergy = Math.max(this.viz.arpEnergy, 0.8);
          }
        }, delayMs);
      }

      const env = ctx.createGain();
      const att = Math.min(0.15, Math.max(0.003, SID_A[aIdx] || 0.006));
      const dec = Math.min(0.85, Math.max(0.02, SID_DR[dIdx] || 0.16));
      const sus = Math.max(0.06, (sIdx / 15) * vel * (isLead ? 0.48 : 0.42));
      const rel = Math.min(0.55, Math.max(0.03, SID_DR[rIdx] || 0.08));
      const peak = vel * (isLead ? 0.50 : 0.44);

      // Strictly monotonic envelope timestamps (prevents AudioParam stalls on short notes!)
      const safeDur = Math.max(0.025, dur);
      const tAtt = at + Math.min(att, safeDur * 0.45);
      const tDec = Math.min(at + safeDur, tAtt + dec);
      const tOff = at + safeDur;
      const tEnd = tOff + rel;

      env.gain.setValueAtTime(0.0001, at);
      env.gain.linearRampToValueAtTime(peak, tAtt);
      if (tDec > tAtt + 0.004) {
        env.gain.exponentialRampToValueAtTime(Math.max(0.001, sus), tDec);
      }
      env.gain.setValueAtTime(Math.max(0.001, sus), tOff);
      env.gain.exponentialRampToValueAtTime(0.0001, tEnd);

      const cleanupNodes = [env];

      let dest = isLead ? this.busLead : this.busFilter;
      if (panVal !== 0 && ctx.createStereoPanner) {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(panVal, at);
        panner.connect(dest);
        dest = panner;
        cleanupNodes.push(panner);
      }

      let voiceOut = env;
      if (ring) {
        const ringGain = ctx.createGain();
        ringGain.gain.value = 0;
        const modOsc = ctx.createOscillator();
        modOsc.type = 'triangle';
        modOsc.frequency.setValueAtTime(hz * 1.498, at);
        modOsc.connect(ringGain.gain);
        modOsc.start(at);
        modOsc.stop(tEnd + 0.04);
        env.connect(ringGain);
        voiceOut = ringGain;
        cleanupNodes.push(ringGain, modOsc);
      }
      voiceOut.connect(dest);

      const stopAt = tEnd + 0.04;
      const oscs = [];

      const schedulePitch = (osc, detuneCents = 0) => {
        if (opts.slideFrom != null) {
          const fromHz = midiToHz(opts.slideFrom);
          const slideSec = opts.slideTime != null
            ? Math.min(safeDur * 0.65, opts.slideTime)
            : Math.min(0.11, Math.max(0.035, safeDur * 0.28));
          osc.frequency.setValueAtTime(fromHz, at);
          osc.frequency.exponentialRampToValueAtTime(hz, at + slideSec);
        } else {
          osc.frequency.setValueAtTime(hz, at);
        }

        if (opts.bendTo != null && safeDur > 0.14) {
          const bendStart = at + safeDur * (opts.bendDelay ?? 0.58);
          const bendEnd = Math.min(tEnd, bendStart + (opts.bendTime ?? safeDur * 0.38));
          osc.frequency.setValueAtTime(hz, bendStart);
          osc.frequency.exponentialRampToValueAtTime(midiToHz(opts.bendTo), Math.max(bendStart + 0.025, bendEnd));
        }

        if (opts.arpIntervals && opts.arpIntervals.length > 1) {
          const tickSec = opts.arpTickSec || 0.02;
          const steps = Math.min(24, Math.floor(safeDur / tickSec));
          for (let k = 0; k <= steps; k++) {
            const iv = opts.arpIntervals[k % opts.arpIntervals.length];
            osc.frequency.setValueAtTime(midiToHz(midi + iv), at + k * tickSec);
          }
        }
        if (detuneCents) osc.detune.setValueAtTime(detuneCents, at);
      };

      const addPulseOsc = (detuneCents, gainScale) => {
        // Lightweight PeriodicWave pulse for fast bass/arp voices (1 node vs 6!),
        // full continuous LFO PWM for singing lead voices (cleaned up on onended!).
        if (!isLead && this.pulseWaves) {
          const osc = ctx.createOscillator();
          const idx = Math.max(0, Math.min(this.pulseWaves.length - 1, Math.round(pwBase * (this.pulseWaves.length - 1))));
          osc.setPeriodicWave(this.pulseWaves[idx]);
          schedulePitch(osc, detuneCents);
          const subGain = ctx.createGain();
          subGain.gain.value = gainScale;
          osc.connect(subGain);
          subGain.connect(env);
          osc.start(at);
          osc.stop(stopAt);
          oscs.push(osc);
          cleanupNodes.push(osc, subGain);
          return;
        }

        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        schedulePitch(osc, detuneCents);

        const bias = ctx.createConstantSource();
        const dc = (pwBase - 0.5) * 1.5;
        bias.offset.setValueAtTime(dc, at);

        const lfo = ctx.createOscillator();
        lfo.type = 'triangle';
        lfo.frequency.setValueAtTime(pwmRate, at);
        const lfoGain = ctx.createGain();
        lfoGain.gain.setValueAtTime(pwmDepth * 0.72, at);
        lfo.connect(lfoGain);
        lfoGain.connect(bias.offset);

        const shaper = ctx.createWaveShaper();
        shaper.curve = this.pwmCurve;

        const subGain = ctx.createGain();
        subGain.gain.value = gainScale;

        osc.connect(shaper);
        bias.connect(shaper);
        shaper.connect(subGain);
        subGain.connect(env);

        osc.start(at); bias.start(at); lfo.start(at);
        osc.stop(stopAt); bias.stop(stopAt); lfo.stop(stopAt);
        oscs.push(osc);
        cleanupNodes.push(osc, bias, lfo, lfoGain, shaper, subGain);
      };

      if (wf & 0x40) {
        const baseScale = (wf & 0x30) ? 0.52 : 0.82;
        if (opts.fat && isLead) {
          addPulseOsc(-6.5, baseScale * 0.62);
          addPulseOsc(+6.5, baseScale * 0.62);
        } else {
          addPulseOsc(this.chip === '6581' ? (Math.random() - 0.5) * 3.5 : 0, baseScale);
        }
      }

      if (wf & 0x20) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        schedulePitch(osc, (wf & 0x40) ? 5 : 0);
        const g = ctx.createGain();
        g.gain.value = (wf & 0x40) ? 0.48 : 0.84;
        osc.connect(g);
        g.connect(env);
        osc.start(at);
        osc.stop(stopAt);
        oscs.push(osc);
        cleanupNodes.push(osc, g);
      }

      if (wf & 0x10 || !(wf & 0x70)) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        schedulePitch(osc, 0);
        const g = ctx.createGain();
        g.gain.value = (wf & 0x60) ? 0.50 : 1.0;
        osc.connect(g);
        g.connect(env);
        osc.start(at);
        osc.stop(stopAt);
        oscs.push(osc);
        cleanupNodes.push(osc, g);
      }

      // Optional thick stadium Power-Fifth (+7) or Octave (+/-12) layered voice!
      if (opts.powerIv) {
        const pHz = midiToHz(midi + opts.powerIv);
        const pOsc = ctx.createOscillator();
        pOsc.type = (wf & 0x20) ? 'sawtooth' : 'triangle';
        if (opts.slideFrom != null) {
          const pFromHz = midiToHz(opts.slideFrom + opts.powerIv);
          const slideSec = opts.slideTime != null
            ? Math.min(safeDur * 0.65, opts.slideTime)
            : Math.min(0.11, Math.max(0.035, safeDur * 0.28));
          pOsc.frequency.setValueAtTime(pFromHz, at);
          pOsc.frequency.exponentialRampToValueAtTime(pHz, at + slideSec);
        } else {
          pOsc.frequency.setValueAtTime(pHz, at);
        }
        pOsc.detune.setValueAtTime(7, at); // subtle stadium thickness detune!
        const pg = ctx.createGain();
        pg.gain.value = 0.52;
        pOsc.connect(pg);
        pg.connect(env);
        pOsc.start(at);
        pOsc.stop(stopAt);
        oscs.push(pOsc);
        cleanupNodes.push(pOsc, pg);
      }

      // Optional tiny burst of pitched 23-bit LFSR noise on the transient for pick/pluck bite!
      if (opts.pluckNoise && opts.pluckNoise > 0.02 && this.noiseBuf) {
        const pn = ctx.createBufferSource();
        pn.buffer = this.noiseBuf;
        const rate = Math.max(0.4, Math.min(2.8, hz / 440));
        pn.playbackRate.setValueAtTime(rate * 1.4, at);
        const pbp = ctx.createBiquadFilter();
        pbp.type = 'bandpass';
        pbp.frequency.setValueAtTime(Math.max(700, Math.min(5200, hz * 3.2)), at);
        pbp.Q.value = 2.2;
        const png = ctx.createGain();
        png.gain.setValueAtTime(vel * opts.pluckNoise * 0.48, at);
        png.gain.exponentialRampToValueAtTime(0.0008, at + 0.022);
        pn.connect(pbp);
        pbp.connect(png);
        png.connect(dest);
        pn.start(at);
        pn.stop(at + 0.032);
        autoDisconnect(pn, [pn, pbp, png]);
      }

      if (opts.vibrato && safeDur > 0.16 && oscs.length) {
        const vib = ctx.createOscillator();
        vib.type = 'sine';
        vib.frequency.setValueAtTime(opts.vibratoRate || 5.9, at);
        const vg = ctx.createGain();
        const vibDelay = Math.min(safeDur * 0.32, opts.vibratoDelay ?? 0.09);
        const vibPeak = opts.vibratoDepth ?? 26;
        vg.gain.setValueAtTime(0.001, at);
        vg.gain.setValueAtTime(0.001, at + vibDelay);
        vg.gain.linearRampToValueAtTime(vibPeak, at + Math.min(safeDur * 0.78, vibDelay + 0.22));
        vib.connect(vg);
        for (const o of oscs) vg.connect(o.detune);
        vib.start(at);
        vib.stop(stopAt);
        cleanupNodes.push(vib, vg);
      }

      autoDisconnect(oscs[0], cleanupNodes);
    }

    playDrum(type, at, vel = 0.85, pitchMul = 1.0) {
      if (!this.ctx || !this.isAudible('drums')) return;
      const ctx = this.ctx;
      const v = vel * this.channels.drums.vol;
      const pm = pitchMul * (0.98 + Math.random() * 0.04);

      if (typeof document === 'undefined' || !document.hidden) {
        const delayMs = Math.max(0, (at - ctx.currentTime) * 1000);
        setTimeout(() => {
          if (type === 'kick') this.viz.kick = Math.min(1, Math.max(this.viz.kick, vel));
          else if (type === 'snare' || type === 'clap') this.viz.snare = Math.min(1, Math.max(this.viz.snare, vel));
          else if (type === 'hat' || type === 'ohat') this.viz.hat = Math.min(1, Math.max(this.viz.hat, vel * 0.7));
        }, delayMs);
      }

      if (type === 'kick') {
        this.duckBacking(at, 0.24 * vel, 0.085);
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(215 * pm, at);
        osc.frequency.exponentialRampToValueAtTime(44 * pm, at + 0.055);
        const g = ctx.createGain();
        g.gain.setValueAtTime(v * 1.12, at);
        g.gain.exponentialRampToValueAtTime(0.001, at + 0.145);
        osc.connect(g);
        g.connect(this.busDirect);
        osc.start(at);
        osc.stop(at + 0.165);
        autoDisconnect(osc, [osc, g]);

        const subOsc = ctx.createOscillator();
        subOsc.type = 'sine';
        subOsc.frequency.setValueAtTime(62 * pm, at);
        subOsc.frequency.exponentialRampToValueAtTime(38, at + 0.14);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(v * 0.65, at);
        sg.gain.exponentialRampToValueAtTime(0.001, at + 0.145);
        subOsc.connect(sg);
        sg.connect(this.busDirect);
        subOsc.start(at);
        subOsc.stop(at + 0.165);
        autoDisconnect(subOsc, [subOsc, sg]);

        const n = ctx.createBufferSource();
        n.buffer = this.noiseBuf;
        n.playbackRate.setValueAtTime(0.70 * pm, at);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(v * 0.30, at);
        ng.gain.exponentialRampToValueAtTime(0.001, at + 0.018);
        n.connect(ng);
        ng.connect(this.busDirect);
        n.start(at);
        n.stop(at + 0.025);
        autoDisconnect(n, [n, ng]);
      } else if (type === 'snare' || type === 'ghost') {
        const isGhost = type === 'ghost';
        const gv = isGhost ? v * 0.48 : v * 1.05;
        const dur = isGhost ? 0.07 : 0.145;

        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime((isGhost ? 280 : 250) * pm, at);
        osc.frequency.exponentialRampToValueAtTime(112 * pm, at + 0.045);
        const og = ctx.createGain();
        og.gain.setValueAtTime(gv * 0.60, at);
        og.gain.exponentialRampToValueAtTime(0.001, at + (isGhost ? 0.04 : 0.08));
        osc.connect(og);
        og.connect(this.busDirect);
        osc.start(at);
        osc.stop(at + 0.095);
        autoDisconnect(osc, [osc, og]);

        const n = ctx.createBufferSource();
        n.buffer = this.noiseBuf;
        n.playbackRate.setValueAtTime((isGhost ? 1.5 : 1.18) * pm, at);
        n.playbackRate.exponentialRampToValueAtTime(0.68 * pm, at + dur);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2250 * pm, at);
        bp.Q.value = 1.05;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(gv * 0.78, at);
        ng.gain.exponentialRampToValueAtTime(0.001, at + dur);
        n.connect(bp);
        bp.connect(ng);
        ng.connect(this.busDirect);
        n.start(at);
        n.stop(at + dur + 0.02);
        autoDisconnect(n, [n, bp, ng]);
      } else if (type === 'hat' || type === 'ohat') {
        const dur = type === 'ohat' ? 0.15 : 0.040;
        const n = ctx.createBufferSource();
        n.buffer = this.noiseBuf;
        n.playbackRate.setValueAtTime((type === 'ohat' ? 1.9 : 2.4) * pm, at);
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(5600, at);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(v * (type === 'ohat' ? 0.36 : 0.28), at);
        ng.gain.exponentialRampToValueAtTime(0.001, at + dur);
        n.connect(hp);
        hp.connect(ng);
        ng.connect(this.busDirect);
        n.start(at);
        n.stop(at + dur + 0.02);
        autoDisconnect(n, [n, hp, ng]);
      } else if (type === 'tom') {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(270 * pm, at);
        osc.frequency.exponentialRampToValueAtTime(86 * pm, at + 0.11);
        const g = ctx.createGain();
        g.gain.setValueAtTime(v * 0.50, at);
        g.gain.exponentialRampToValueAtTime(0.001, at + 0.13);
        osc.connect(g);
        g.connect(this.busDirect);
        osc.start(at);
        osc.stop(at + 0.15);
        autoDisconnect(osc, [osc, g]);
      } else if (type === 'crash') {
        const dur = 0.34;
        const n = ctx.createBufferSource();
        n.buffer = this.noiseBuf;
        n.playbackRate.setValueAtTime(1.6 * pm, at);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(3800 * pm, at);
        bp.Q.value = 1.6;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(v * 0.44, at);
        ng.gain.exponentialRampToValueAtTime(0.001, at + dur);
        n.connect(bp);
        bp.connect(ng);
        ng.connect(this.busDirect);
        n.start(at);
        n.stop(at + dur + 0.02);
        autoDisconnect(n, [n, bp, ng]);
      } else if (type === 'rim') {
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.setValueAtTime(720 * pm, at);
        osc.frequency.exponentialRampToValueAtTime(260 * pm, at + 0.022);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1750, at);
        bp.Q.value = 2.6;
        const g = ctx.createGain();
        g.gain.setValueAtTime(v * 0.52, at);
        g.gain.exponentialRampToValueAtTime(0.001, at + 0.036);
        osc.connect(bp);
        bp.connect(g);
        g.connect(this.busDirect);
        osc.start(at);
        osc.stop(at + 0.045);
        autoDisconnect(osc, [osc, bp, g]);
      }
    }

    // Classic C64 23-bit LFSR Resonant Noise Riser / Downlifter for arrangement drops!
    playSweep(dir, at, dur = 0.9, vel = 0.55) {
      if (!this.ctx || !this.isAudible('drums')) return;
      const ctx = this.ctx;
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuf;
      n.loop = true;
      const up = dir === 'up';
      n.playbackRate.setValueAtTime(up ? 0.35 : 2.1, at);
      n.playbackRate.exponentialRampToValueAtTime(up ? 2.2 : 0.32, at + dur);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 4.2;
      bp.frequency.setValueAtTime(up ? 380 : 4800, at);
      bp.frequency.exponentialRampToValueAtTime(up ? 5200 : 340, at + dur);

      const g = ctx.createGain();
      const peak = vel * this.channels.drums.vol * 0.62;
      if (up) {
        g.gain.setValueAtTime(0.001, at);
        g.gain.exponentialRampToValueAtTime(peak, at + dur * 0.92);
        g.gain.exponentialRampToValueAtTime(0.001, at + dur + 0.03);
      } else {
        g.gain.setValueAtTime(peak * 0.85, at);
        g.gain.exponentialRampToValueAtTime(0.001, at + dur);
      }

      n.connect(bp);
      bp.connect(g);
      g.connect(this.busDirect);
      n.start(at);
      n.stop(at + dur + 0.05);
      autoDisconnect(n, [n, bp, g]);
    }

    // 3-Second Startup Splash Audio Sequence:
    //   0.00-1.22s: Pac-Man waka-waka pitch sweeps (text fill)
    //   1.22-2.22s: Bubbly rising pitched chirps (low-res logo dither-in)
    //   2.22-3.05s: Bright steel metallic chime chord ("DISORIENTOR ENVIRONMENTS")
    playSplashSequence() {
      const ctx = this.init();
      const t0 = ctx.currentTime + 0.03;

      // 1. Pac-Man waka-waka blips (0.00s -> 1.22s)
      const wakaCount = 14;
      const wakaStep = 0.086;
      for (let i = 0; i < wakaCount; i++) {
        const at = t0 + i * wakaStep;
        const up = (i % 2 === 0);
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(up ? 240 : 620, at);
        osc.frequency.exponentialRampToValueAtTime(up ? 640 : 210, at + wakaStep * 0.85);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, at);
        g.gain.linearRampToValueAtTime(0.34, at + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, at + wakaStep * 0.92);
        osc.connect(g);
        g.connect(this.comp);
        osc.start(at);
        osc.stop(at + wakaStep);
      }

      // 2. Bubbly pitched dither droplets (1.22s -> 2.22s)
      const bubStart = t0 + 1.22;
      const bubScale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5, 1567.98];
      for (let i = 0; i < 24; i++) {
        const at = bubStart + i * 0.041;
        const baseHz = bubScale[(i + (i >> 2)) % bubScale.length] * (0.75 + (i / 24) * 0.55);
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseHz * 0.68, at);
        osc.frequency.exponentialRampToValueAtTime(baseHz * 1.48, at + 0.055);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, at);
        g.gain.linearRampToValueAtTime(0.22, at + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, at + 0.075);
        osc.connect(g);
        g.connect(this.comp);
        if (this.revLeadSend) g.connect(this.revLeadSend);
        osc.start(at);
        osc.stop(at + 0.085);
      }

      // 3. Bright steel metallic chime chord (2.22s -> 3.15s)
      const stAt = t0 + 2.22;
      const partials = [
        [880.0,  1.0,  0.34, 0.90],
        [1318.5, 1.0,  0.26, 0.85],
        [1760.0, 1.0,  0.22, 0.80],
        [2489.0, 1.41, 0.16, 0.65], // steel inharmonic clang
        [3520.0, 1.73, 0.12, 0.55], // bright steel sheen
        [5274.0, 2.0,  0.08, 0.42], // air sparkle
      ];
      for (const [hz, modMul, amp, dec] of partials) {
        const car = ctx.createOscillator();
        car.type = 'sine';
        car.frequency.setValueAtTime(hz, stAt);

        const mod = ctx.createOscillator();
        mod.type = 'triangle';
        mod.frequency.setValueAtTime(hz * modMul * 1.498, stAt);
        const modG = ctx.createGain();
        modG.gain.setValueAtTime(hz * 0.42, stAt);
        modG.gain.exponentialRampToValueAtTime(1.0, stAt + dec * 0.6);
        mod.connect(modG);
        modG.connect(car.frequency);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, stAt);
        g.gain.linearRampToValueAtTime(amp, stAt + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0008, stAt + dec);

        car.connect(g);
        g.connect(this.comp);
        if (this.revLeadSend) g.connect(this.revLeadSend);
        car.start(stAt); mod.start(stAt);
        car.stop(stAt + dec + 0.05); mod.stop(stAt + dec + 0.05);
      }
    }

    sampleViz(dt) {
      const decFast = Math.exp(-dt * 11);
      const decMed = Math.exp(-dt * 5.5);
      this.viz.kick *= decFast;
      this.viz.snare *= decFast;
      this.viz.hat *= decFast;
      this.viz.bassHit *= decFast;
      this.viz.arpEnergy *= decMed;
      this.viz.leadGate *= Math.exp(-dt * 2.6);
      this.viz.lead2Gate *= Math.exp(-dt * 3.0);
      this.viz.leadBend *= Math.exp(-dt * 3.2);
      this.viz.sectionPulse *= Math.exp(-dt * 2.0);

      if (this.analyser && this.freqBuf) {
        this.analyser.getByteFrequencyData(this.freqBuf);
        this.analyser.getByteTimeDomainData(this.timeBuf);
        let sum = 0;
        for (let i = 1; i < 48; i++) sum += this.freqBuf[i];
        const e = sum / (47 * 255);
        this.viz.energy += (e - this.viz.energy) * Math.min(1, dt * 14);
      }
      return this.viz;
    }
  }

  SIDEngine.TIMBRE_PATCHES = TIMBRE_PATCHES;
  SIDEngine.LEAD_VOICES = LEAD_VOICES;
  window.SIDEngine = SIDEngine;
})();
