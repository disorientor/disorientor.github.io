// ============================================================================
// PHASE//FIELD — Expanded Analog, Organic & Micro-Percussion Audio Engine (v4)
// Rich instrument variety (Juno Ribbon, Warm Rhodes EP, Mellotron Tape Flute,
// Muted Plucked String, Bowed Glass Harmonics, SH-101 Reso) + 10-voice tactile
// Autechre micro-percussion (choke-cuts, zero-clicks, rubber blips, spring pings,
// brush scrapes, higher-subdivision stutter bursts) — all zero-lag native Web Audio.
// ============================================================================
(() => {
  'use strict';

  const midiToHz = m => 440 * Math.pow(2, (m - 69) / 12);

  function makeVelvetHallIR(ctx, duration = 2.6, decay = 2.1) {
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp1 = 0, lp2 = 0, hp = 0;
      const pre = Math.floor(ctx.sampleRate * (ch === 0 ? 0.022 : 0.031));
      for (let i = 0; i < len; i++) {
        if (i < pre) { d[i] = 0; continue; }
        const t = (i - pre) / (len - pre);
        const env = Math.pow(1 - t, decay) * (1 - Math.exp(-(i - pre) / (ctx.sampleRate * 0.030)));
        const n = Math.random() * 2 - 1;
        const c = 0.55 + 0.38 * t;
        lp1 = lp1 * c + n * (1 - c);
        lp2 = lp2 * c + lp1 * (1 - c);
        hp = hp * 0.993 + lp2 * 0.007;
        d[i] = (lp2 - hp) * env * 1.4;
      }
    }
    return buf;
  }

  function makeTapeCurve(drive = 1.35) {
    const n = 512, c = new Float32Array(n);
    const norm = Math.tanh(drive);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      c[i] = Math.tanh(drive * (x + 0.035 * x * x)) / norm;
    }
    return c;
  }

  function makePinkNoiseBuf(ctx) {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.0990460;
      b1 = 0.96300 * b1 + w * 0.2965164;
      b2 = 0.57000 * b2 + w * 1.0526913;
      b3 = w * 0.1848;
      d[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3) * 0.22));
    }
    return buf;
  }

  // Truly distinct, non-plastic musical instruments (each uses its own synthesis topology!)
  const VOICE_MODES = {
    juno_ribbon:    { name: 'Blue Drive Ribbon',   synth: 'analog', osc1: 'sawtooth', osc2: 'triangle', subOct: -1, subMix: 0.45, detune: 9,  cut: 780,  envCut: 520, q: 1.4, att: 0.032, dec: 0.55, sus: 0.35, rel: 0.95 },
    rhodes_ep:      { name: 'Warm Rhodes Tine',    synth: 'rhodes', att: 0.008, dec: 0.85, sus: 0.24, rel: 0.85 },
    tape_flute:     { name: 'Mellotron Tape Flute',synth: 'flute',  att: 0.11,  dec: 0.90, sus: 0.52, rel: 1.35 },
    plucked_string: { name: 'Muted Nylon / Harp',  synth: 'pluck',  att: 0.004, dec: 0.48, sus: 0.06, rel: 0.55 },
    bowed_glass:    { name: 'Bowed Glass Overtones',synth:'bowed',  att: 0.24,  dec: 1.20, sus: 0.55, rel: 1.80 },
    polysix:        { name: 'Polysix Dark Pluck',  synth: 'analog', osc1: 'sawtooth', osc2: 'sine',     subOct: 0,  subMix: 0.55, detune: 11, cut: 680,  envCut: 640, q: 2.0, att: 0.018, dec: 0.42, sus: 0.22, rel: 0.72 },
    sh101_soft:     { name: 'SH-101 Warm Reso',    synth: 'analog', osc1: 'triangle', osc2: 'sawtooth', subOct: -1, subMix: 0.36, detune: 6,  cut: 580,  envCut: 920, q: 3.2, att: 0.008, dec: 0.24, sus: 0.16, rel: 0.38 },
  };

  const PAD_MODES = {
    juno_strings: { name: 'Juno String Machine',  osc: 'sawtooth', detune: 12, cut: 980,  q: 1.1, att: 2.2, rel: 3.4 },
    warm_brass:   { name: 'Fall Into Time Brass', osc: 'sawtooth', detune: 16, cut: 760,  q: 1.6, att: 2.8, rel: 3.8 },
    hollow_organ: { name: 'Tape Organ Drift',     osc: 'triangle', detune: 8,  cut: 920,  q: 0.9, att: 1.8, rel: 3.0 },
    dark_vault:   { name: 'Subterranean Choir',   osc: 'sawtooth', detune: 19, cut: 580,  q: 1.8, att: 3.0, rel: 4.2 },
  };

  const TRACK_SPECS = [
    { id: 0, key: 'reichA', name: 'VOICE A',      mode: 'juno_ribbon',  gain: 0.64, pan: -0.34 },
    { id: 1, key: 'reichB', name: 'VOICE B',      mode: 'rhodes_ep',    gain: 0.56, pan:  0.34 },
    { id: 2, key: 'perc',   name: 'MICRO PERC',   mode: 'tactile',      gain: 0.88, pan:  0.00 },
    { id: 3, key: 'sub',    name: 'WARM SUB',     mode: 'sh101_soft',   gain: 0.80, pan:  0.00 },
    { id: 4, key: 'pad',    name: 'TAPE SWELL',   mode: 'warm_brass',   gain: 0.56, pan:  0.00 },
    { id: 5, key: 'micro',  name: 'COUNTER/DUST', mode: 'tape_flute',   gain: 0.46, pan:  0.00 },
  ];

  class PhaseAudioHost {
    constructor() {
      this.ctx = null;
      this.ready = false;
      this.analyser = null;
      this.outGain = null;
      this.noiseBuf = null;

      this.volume = 0.80;
      this.reverbMix = 0.54;
      this.delayMix = 0.40;
      this.chorusMix = 0.68;
      this.tapeWow = 0.44;
      this.filterTone = 0.90;

      this.tracks = TRACK_SPECS.map(t => ({ ...t, mute: false, solo: false, pulse: 0 }));
      this.padVoices = [];
      this.activeSub = null;

      this.recording = false;
      this.recL = [];
      this.recR = [];
      this.recNode = null;
      this.microSparks = [];
      this._noiseSlots = [];
    }

    _safeTime(at) {
      if (!this.ctx) return 0;
      const now = this.ctx.currentTime;
      if (!Number.isFinite(at) || at < now + 0.004) return now + 0.006;
      return at;
    }

    _safeHz(hz) {
      const sr = this.ctx ? this.ctx.sampleRate : 48000;
      if (!Number.isFinite(hz)) return 440;
      return Math.max(24, Math.min(sr * 0.42, hz));
    }

    _safeGain(g) {
      if (!Number.isFinite(g)) return 0.0001;
      return Math.max(0.0001, Math.min(0.95, g));
    }

    _claimNoiseVoice(durSec, at) {
      // Track scheduled [start, end] intervals on AudioContext time (no setTimeout!).
      // Prevents both background-tab timer starvation and false drops during lookahead pre-scheduling.
      const now = this.ctx ? this.ctx.currentTime : 0;
      const t0 = Number.isFinite(at) ? Math.max(now, at) : now;
      const t1 = t0 + Math.min(1.2, Math.max(0.03, durSec + 0.03));

      let write = 0;
      let overlapping = 0;
      for (let i = 0; i < this._noiseSlots.length; i++) {
        const slot = this._noiseSlots[i];
        if (slot[1] <= now) continue;
        this._noiseSlots[write++] = slot;
        if (slot[0] < t1 && slot[1] > t0) overlapping++;
      }
      this._noiseSlots.length = write;

      if (overlapping >= 6) return false;
      this._noiseSlots.push([t0, t1]);
      return true;
    }

    async init() {
      if (this.ready && this.ctx) {
        if (this.ctx.state === 'suspended') await this.ctx.resume();
        return this.ctx;
      }

      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC({ latencyHint: 'playback' });
      this.ctx = ctx;
      this.noiseBuf = makePinkNoiseBuf(ctx);

      this.synthBus = ctx.createGain();
      this.subBus   = ctx.createGain();
      this.percBus  = ctx.createGain();
      this.percWet  = ctx.createGain();
      this.percWet.gain.value = 0.24; // Keep micro-perc crisp & dry with just a touch of room!
      this.microBus = ctx.createGain();

      // Slow VHS / Cassette Tape Wow LFO
      this.wowLfo = ctx.createOscillator();
      this.wowLfo.type = 'sine';
      this.wowLfo.frequency.value = 0.36;
      this.wowGain = ctx.createGain();
      this.wowGain.gain.value = 0.0022 * this.tapeWow;
      this.wowLfo.connect(this.wowGain);
      this.wowLfo.start();

      // Roland Juno-60 BBD Stereo Chorus
      this.chorusDry = ctx.createGain();
      this.chorusWet = ctx.createGain();
      this.chorusDry.gain.value = 0.60;
      this.chorusWet.gain.value = this.chorusMix * 0.74;

      this.bbdL = ctx.createDelay(0.05);
      this.bbdR = ctx.createDelay(0.05);
      this.bbdL.delayTime.value = 0.009;
      this.bbdR.delayTime.value = 0.013;
      const bbdLfo = ctx.createOscillator();
      bbdLfo.type = 'triangle';
      bbdLfo.frequency.value = 0.44;
      const bbdGL = ctx.createGain(), bbdGR = ctx.createGain();
      bbdGL.gain.value = 0.0025;
      bbdGR.gain.value = -0.0025;
      bbdLfo.connect(bbdGL); bbdGL.connect(this.bbdL.delayTime);
      bbdLfo.connect(bbdGR); bbdGR.connect(this.bbdR.delayTime);
      bbdLfo.start();
      this.wowGain.connect(this.bbdL.delayTime);
      this.wowGain.connect(this.bbdR.delayTime);

      const bbdMerge = ctx.createChannelMerger(2);
      const bbdLp = ctx.createBiquadFilter();
      bbdLp.type = 'lowpass';
      bbdLp.frequency.value = 4200;

      this.synthBus.connect(this.chorusDry);
      this.synthBus.connect(this.bbdL);
      this.synthBus.connect(this.bbdR);
      this.bbdL.connect(bbdMerge, 0, 0);
      this.bbdR.connect(bbdMerge, 0, 1);
      bbdMerge.connect(bbdLp);
      bbdLp.connect(this.chorusWet);

      // Space Echo RE-201 Stereo Tape Delay
      this.delSend = ctx.createGain();
      this.delSend.gain.value = this.delayMix;
      this.delL = ctx.createDelay(2.0);
      this.delR = ctx.createDelay(2.0);
      this.delL.delayTime.value = 0.375;
      this.delR.delayTime.value = 0.500;
      this.wowGain.connect(this.delL.delayTime);
      this.delFb = ctx.createGain();
      this.delFb.gain.value = 0.50;
      this.delLp = ctx.createBiquadFilter();
      this.delLp.type = 'lowpass';
      this.delLp.frequency.value = 1750;
      const delMerge = ctx.createChannelMerger(2);

      this.delSend.connect(this.delL);
      this.delL.connect(this.delR);
      this.delR.connect(this.delLp);
      this.delLp.connect(this.delFb);
      this.delFb.connect(this.delL);
      this.delL.connect(delMerge, 0, 0);
      this.delR.connect(delMerge, 0, 1);

      // Dark Velvety 2.6s Hall Reverb
      this.revSend = ctx.createGain();
      this.revSend.gain.value = this.reverbMix;
      this.revNode = ctx.createConvolver();
      this.revNode.buffer = makeVelvetHallIR(ctx, 2.6, 2.1);

      // Subtle warm cassette floor
      this.hissGain = ctx.createGain();
      this.hissGain.gain.value = 0.0045 * this.tapeWow;
      const hissSrc = ctx.createBufferSource();
      hissSrc.buffer = this.noiseBuf;
      hissSrc.loop = true;
      const hissBp = ctx.createBiquadFilter();
      hissBp.type = 'bandpass';
      hissBp.frequency.value = 2200;
      hissBp.Q.value = 0.6;
      hissSrc.connect(hissBp);
      hissBp.connect(this.hissGain);
      hissSrc.start();

      // Master Warm Tape Chain
      this.masterBus = ctx.createGain();
      this.eqLow = ctx.createBiquadFilter();
      this.eqLow.type = 'lowshelf';
      this.eqLow.frequency.value = 100;
      this.eqLow.gain.value = 2.6;

      this.eqWarm = ctx.createBiquadFilter();
      this.eqWarm.type = 'lowpass';
      this.eqWarm.frequency.value = 9600;

      this.tapeSat = ctx.createWaveShaper();
      this.tapeSat.curve = makeTapeCurve(1.36);
      this.tapeSat.oversample = 'none';

      this.comp = ctx.createDynamicsCompressor();
      this.comp.threshold.value = -11;
      this.comp.knee.value = 14;
      this.comp.ratio.value = 3.4;
      this.comp.attack.value = 0.006;
      this.comp.release.value = 0.16;

      this.outGain = ctx.createGain();
      this.outGain.gain.value = this.volume;

      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.72;
      this._fftBuf = new Uint8Array(this.analyser.frequencyBinCount);

      this.chorusDry.connect(this.masterBus);
      this.chorusWet.connect(this.masterBus);
      this.subBus.connect(this.masterBus);
      this.percBus.connect(this.masterBus);
      this.percBus.connect(this.percWet);
      this.microBus.connect(this.masterBus);
      this.hissGain.connect(this.masterBus);

      this.chorusWet.connect(this.delSend);
      this.chorusDry.connect(this.revSend);
      this.chorusWet.connect(this.revSend);
      this.percWet.connect(this.revSend);
      this.microBus.connect(this.delSend);
      this.microBus.connect(this.revSend);

      delMerge.connect(this.masterBus);
      delMerge.connect(this.revSend);
      this.revSend.connect(this.revNode);
      this.revNode.connect(this.masterBus);

      this.masterBus.connect(this.eqLow);
      this.eqLow.connect(this.eqWarm);
      this.eqWarm.connect(this.tapeSat);
      this.tapeSat.connect(this.comp);
      this.comp.connect(this.outGain);
      this.outGain.connect(this.analyser);
      this.analyser.connect(ctx.destination);

      this.ready = true;
      return ctx;
    }

    isAudible(trackId) {
      const anySolo = this.tracks.some(t => t.solo);
      const tr = this.tracks[trackId];
      if (!tr || tr.mute) return false;
      if (anySolo && !tr.solo) return false;
      return tr.gain > 0.001;
    }

    pulseTrack(trackId, amt = 1.0) {
      if (this.tracks[trackId]) this.tracks[trackId].pulse = Math.max(this.tracks[trackId].pulse, amt);
    }

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, v));
      if (this.outGain && this.ctx) this.outGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }

    setSpace(revWet, delWet, delSecL, delSecR) {
      if (revWet != null) this.reverbMix = Math.max(0, Math.min(1, revWet));
      if (delWet != null) this.delayMix = Math.max(0, Math.min(0.85, delWet));
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      if (this.revSend) this.revSend.gain.setTargetAtTime(this.reverbMix * 0.56, now, 0.65);
      if (this.delSend) this.delSend.gain.setTargetAtTime(this.delayMix * 0.42, now, 0.65);
      if (delSecL != null && this.delL) this.delL.delayTime.setTargetAtTime(Math.max(0.08, Math.min(1.6, delSecL)), now, 0.8);
      if (delSecR != null && this.delR) this.delR.delayTime.setTargetAtTime(Math.max(0.08, Math.min(1.6, delSecR)), now, 0.8);
    }

    // Smooth velvet outro breath before changing songs:
    // Fades current pad & sub with click-free exponential decay and dissolves old-key echo/reverb
    // so there is NEVER a loud disharmonic hit or pitch-warped delay clash!
    prepareTransition(fadeSec = 2.6, at = null) {
      if (!this.ctx) return;
      const t0 = at != null ? this._safeTime(at) : this.ctx.currentTime;
      this.fadeOutPad(Math.min(2.2, fadeSec), t0);
      this.fadeOutSub(0.65, t0);
      if (this.delSend) this.delSend.gain.setTargetAtTime(0.0001, t0, 0.35);
      if (this.delFb)   this.delFb.gain.setTargetAtTime(0.10, t0, 0.38);
      if (this.revSend) this.revSend.gain.setTargetAtTime(0.12, t0, 0.55);
    }

    // Silently set new delay times while send is dipped, then bloom space back open for new song
    finishTransition(revWet, delWet, delSecL, delSecR, at = null) {
      if (revWet != null) this.reverbMix = Math.max(0, Math.min(1, revWet));
      if (delWet != null) this.delayMix = Math.max(0, Math.min(0.85, delWet));
      if (!this.ctx) return;
      const t0 = at != null ? this._safeTime(at) : this.ctx.currentTime;
      if (delSecL != null && this.delL) {
        this.delL.delayTime.cancelScheduledValues(t0);
        this.delL.delayTime.setValueAtTime(Math.max(0.08, Math.min(1.6, delSecL)), t0);
      }
      if (delSecR != null && this.delR) {
        this.delR.delayTime.cancelScheduledValues(t0);
        this.delR.delayTime.setValueAtTime(Math.max(0.08, Math.min(1.6, delSecR)), t0);
      }
      if (this.delFb)   this.delFb.gain.setTargetAtTime(0.44, t0 + 0.20, 0.65);
      if (this.delSend) this.delSend.gain.setTargetAtTime(this.delayMix * 0.42, t0 + 0.35, 0.90);
      if (this.revSend) this.revSend.gain.setTargetAtTime(this.reverbMix * 0.56, t0 + 0.15, 0.85);
    }

    setTape(wow, chorus, tone) {
      if (wow != null) this.tapeWow = Math.max(0, Math.min(1, wow));
      if (chorus != null) this.chorusMix = Math.max(0, Math.min(1, chorus));
      if (tone != null) this.filterTone = Math.max(0.35, Math.min(1.6, tone));
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      if (this.wowGain) this.wowGain.gain.setTargetAtTime(0.0025 * this.tapeWow, now, 0.2);
      if (this.hissGain) this.hissGain.gain.setTargetAtTime(0.0045 * this.tapeWow, now, 0.2);
      if (this.chorusWet) this.chorusWet.gain.setTargetAtTime(this.chorusMix * 0.74, now, 0.2);
      if (this.eqWarm) this.eqWarm.frequency.setTargetAtTime(4800 + this.filterTone * 5400, now, 0.2);
    }

    setTrackMode(trackId, mode) { if (this.tracks[trackId]) this.tracks[trackId].mode = mode; }

    // Musical midrange harmonic shimmer bands (250 Hz - 4 kHz),
    // deliberately ignoring sub-bass kick spikes and top-end hi-hat clicks.
    getMidrangeBands() {
      if (!this.ready || !this.analyser || !this.ctx || !this._fftBuf) {
        return { warmth: 0.08, shimmer: 0.06, air: 0.05, wash: 0.14 };
      }
      this.analyser.getByteFrequencyData(this._fftBuf);
      const binHz = this.ctx.sampleRate / this.analyser.fftSize;
      const avgRange = (loHz, hiHz) => {
        const i0 = Math.max(1, Math.floor(loHz / binHz));
        const i1 = Math.min(this._fftBuf.length - 1, Math.ceil(hiHz / binHz));
        if (i1 <= i0) return 0;
        let sum = 0;
        for (let i = i0; i <= i1; i++) sum += this._fftBuf[i];
        return sum / ((i1 - i0 + 1) * 255);
      };
      const warmth  = Math.min(1, avgRange(250, 800) * 1.65);
      const shimmer = Math.min(1, avgRange(800, 2200) * 2.15);
      const air     = Math.min(1, avgRange(2200, 4000) * 2.75);
      const wash    = Math.min(1, warmth * 0.45 + shimmer * 0.38 + air * 0.17);
      return { warmth, shimmer, air, wash };
    }
    setTrackGain(trackId, gain) { if (this.tracks[trackId]) this.tracks[trackId].gain = Math.max(0, Math.min(1.4, gain)); }
    setTrackMute(trackId, mute) {
      if (this.tracks[trackId]) {
        this.tracks[trackId].mute = Boolean(mute);
        if (trackId === 4 && mute) this.fadeOutPad(0.4);
      }
    }
    setTrackSolo(trackId, solo) { if (this.tracks[trackId]) this.tracks[trackId].solo = Boolean(solo); }
    stopAll() { this._noiseSlots = []; this.fadeOutSub(0.25); this.fadeOutPad(0.3); }

    // =========================================================================
    // 1. MULTI-INSTRUMENT MELODIC ENGINE
    //    5 Distinct Topologies: Analog Ribbon, Rhodes EP, Mellotron Flute,
    //    Muted Nylon/Harp Pluck, Bowed Glass Overtones!
    // =========================================================================
    playInstrument(trackId, midi, at, durSec, vel = 0.70, overrideMode = null) {
      if (!this.ctx || !this.isAudible(trackId) || !Number.isFinite(midi)) return;
      const ctx = this.ctx;
      const tr = this.tracks[trackId];
      const modeKey = overrideMode || tr.mode;
      const m = VOICE_MODES[modeKey] || VOICE_MODES.juno_ribbon;
      const t0 = this._safeTime(at);
      const safeDur = Math.max(0.08, Number.isFinite(durSec) ? durSec : 0.4);
      const hz = this._safeHz(midiToHz(midi));
      // Fletcher-Munson upper-register compensation so high-octave notes never jump out!
      const highComp = midi > 64 ? Math.max(0.48, 1.0 - (midi - 64) * 0.032) : 1.0;
      const gainLevel = this._safeGain(vel * tr.gain * 0.21 * highComp);
      const driftCents = (Math.random() - 0.5) * (5 + this.tapeWow * 13);

      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, tr.pan + (Math.random() - 0.5) * 0.18)), t0);
      panner.connect(this.synthBus);

      if (m.synth === 'rhodes') {
        // Soft, dark felt-Rhodes tone (never pokes loudly out of the mix!)
        const tAtt = t0 + Math.max(0.024, m.att);
        const tDec = Math.max(tAtt + 0.06, t0 + Math.min(m.dec, safeDur + m.rel * 0.4));
        const tEnd = Math.max(tDec + 0.08, t0 + safeDur + m.rel);
        const stopAt = tEnd + 0.05;

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(this._safeHz(Math.min(1950, hz * 3.2 * this.filterTone)), t0);
        lp.Q.value = 0.7;

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(this._safeGain(gainLevel * 0.72), tAtt);
        env.gain.exponentialRampToValueAtTime(this._safeGain(Math.max(0.0008, gainLevel * m.sus * 0.72)), tDec);
        env.gain.exponentialRampToValueAtTime(0.0001, tEnd);
        lp.connect(env); env.connect(panner);

        const body = ctx.createOscillator();
        body.type = 'sine';
        body.frequency.setValueAtTime(hz, t0);
        body.detune.setValueAtTime(driftCents, t0);
        body.connect(lp);
        body.start(t0); body.stop(stopAt);

        const h2 = ctx.createOscillator();
        h2.type = 'triangle';
        h2.frequency.setValueAtTime(this._safeHz(hz * 2), t0);
        const h2g = ctx.createGain();
        h2g.gain.setValueAtTime(this._safeGain(gainLevel * 0.11), t0);
        h2g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
        h2.connect(h2g); h2g.connect(lp);
        h2.start(t0); h2.stop(t0 + 0.34);

        const tine = ctx.createOscillator();
        tine.type = 'sine';
        tine.frequency.setValueAtTime(this._safeHz(hz * 7.02), t0);
        const tg = ctx.createGain();
        tg.gain.setValueAtTime(this._safeGain(gainLevel * 0.045 * vel), t0);
        tg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.04);
        tine.connect(tg); tg.connect(lp);
        tine.start(t0); tine.stop(t0 + 0.055);
      } else if (m.synth === 'flute') {
        const tAtt = t0 + m.att;
        const tHold = Math.max(tAtt + 0.02, t0 + safeDur);
        const tEnd = Math.max(tHold + 0.08, tHold + m.rel);
        const stopAt = tEnd + 0.08;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(this._safeHz(Math.min(1850, hz * 3.0 * this.filterTone)), t0);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(this._safeGain(gainLevel * 0.74), tAtt);
        env.gain.setValueAtTime(this._safeGain(gainLevel * 0.64), tHold);
        env.gain.exponentialRampToValueAtTime(0.0001, tEnd);
        lp.connect(env); env.connect(panner);

        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(hz, t0);
        osc.detune.setValueAtTime(driftCents, t0);

        const vib = ctx.createOscillator();
        vib.frequency.setValueAtTime(4.8, t0);
        const vg = ctx.createGain();
        vg.gain.setValueAtTime(0, t0);
        vg.gain.linearRampToValueAtTime(10, t0 + 0.45);
        vib.connect(vg); vg.connect(osc.detune);
        osc.connect(lp);
        osc.start(t0); vib.start(t0);
        osc.stop(stopAt); vib.stop(stopAt);

        if (this.noiseBuf && this._claimNoiseVoice(safeDur + m.rel * 0.5, t0)) {
          const n = ctx.createBufferSource();
          n.buffer = this.noiseBuf;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(this._safeHz(Math.min(2600, hz * 2.2)), t0);
          bp.Q.value = 3.5;
          const ng = ctx.createGain();
          ng.gain.setValueAtTime(0.0001, t0);
          ng.gain.linearRampToValueAtTime(this._safeGain(gainLevel * 0.14), t0 + m.att * 0.7);
          ng.gain.exponentialRampToValueAtTime(0.0001, Math.max(t0 + m.att + 0.05, t0 + safeDur + m.rel * 0.5));
          n.connect(bp); bp.connect(ng); ng.connect(panner);
          n.start(t0, Math.random() * 1.2, Math.min(1.9, safeDur + m.rel));
        }
      } else if (m.synth === 'pluck') {
        const tAtt = t0 + 0.012;
        const tMid = Math.max(tAtt + 0.05, t0 + Math.min(0.45, safeDur + m.rel * 0.4));
        const tEnd = Math.max(tMid + 0.08, t0 + safeDur + m.rel);
        const stopAt = tEnd + 0.05;
        const bodyFlt = ctx.createBiquadFilter();
        bodyFlt.type = 'lowpass';
        bodyFlt.Q.setValueAtTime(1.2, t0);
        bodyFlt.frequency.setValueAtTime(this._safeHz(Math.min(2200, hz * 4.2 * this.filterTone)), t0);
        bodyFlt.frequency.exponentialRampToValueAtTime(this._safeHz(Math.max(240, hz * 1.4)), t0 + 0.28);

        const woodPeak = ctx.createBiquadFilter();
        woodPeak.type = 'peaking';
        woodPeak.frequency.setValueAtTime(380, t0);
        woodPeak.Q.value = 1.4;
        woodPeak.gain.value = 2.0;

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(this._safeGain(gainLevel * 0.74), tAtt);
        env.gain.exponentialRampToValueAtTime(this._safeGain(Math.max(0.0008, gainLevel * 0.10)), tMid);
        env.gain.exponentialRampToValueAtTime(0.0001, tEnd);

        bodyFlt.connect(woodPeak); woodPeak.connect(env); env.connect(panner);

        const o1 = ctx.createOscillator();
        o1.type = 'triangle';
        o1.frequency.setValueAtTime(hz, t0);
        o1.detune.setValueAtTime(driftCents, t0);
        const o2 = ctx.createOscillator();
        o2.type = 'sawtooth';
        o2.frequency.setValueAtTime(hz, t0);
        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.24, t0);
        g2.gain.exponentialRampToValueAtTime(0.02, t0 + 0.12);
        o1.connect(bodyFlt); o2.connect(g2); g2.connect(bodyFlt);
        o1.start(t0); o2.start(t0);
        o1.stop(stopAt); o2.stop(stopAt);
      } else if (m.synth === 'bowed') {
        const tEnd = t0 + safeDur + m.rel;
        const stopAt = tEnd + 0.1;
        [[1, 0.78, 0], [2, 0.20, 0.08], [3, 0.08, 0.18]].forEach(([ratio, amp, lag]) => {
          const o = ctx.createOscillator();
          o.type = 'sine';
          o.frequency.setValueAtTime(this._safeHz(hz * ratio), t0);
          o.detune.setValueAtTime(driftCents + (ratio - 1) * 4, t0);
          const g = ctx.createGain();
          const tS = t0 + lag;
          const tPeak = Math.min(tEnd - 0.1, tS + Math.max(0.28, m.att));
          g.gain.setValueAtTime(0.0001, tS);
          g.gain.linearRampToValueAtTime(this._safeGain(gainLevel * amp * 0.75), Math.max(tS + 0.02, tPeak));
          g.gain.exponentialRampToValueAtTime(0.0001, tEnd);
          o.connect(g); g.connect(panner);
          o.start(tS); o.stop(stopAt);
        });
      } else {
        // WARM 24dB ANALOG JUNO RIBBON / POLYSIX / SH-101 (strictly monotonic envelope times!)
        const tAtt = t0 + m.att;
        const tHold = Math.max(tAtt + 0.02, t0 + safeDur);
        const tDec = Math.min(tHold, tAtt + m.dec);
        const tEnd = Math.max(tHold + 0.05, tHold + m.rel);
        const stopAt = tEnd + 0.06;

        const flt1 = ctx.createBiquadFilter();
        const flt2 = ctx.createBiquadFilter();
        flt1.type = flt2.type = 'lowpass';
        flt1.Q.setValueAtTime(m.q, t0);
        flt2.Q.setValueAtTime(0.7, t0);

        const baseCut = this._safeHz(Math.max(200, Math.min(3200, m.cut * this.filterTone * (0.72 + vel * 0.45))));
        const peakCut = this._safeHz(Math.min(4000, baseCut + m.envCut * this.filterTone * vel));
        flt1.frequency.setValueAtTime(this._safeHz(baseCut * 0.85), t0);
        flt1.frequency.linearRampToValueAtTime(peakCut, tAtt + 0.015);
        flt1.frequency.exponentialRampToValueAtTime(baseCut, Math.max(tAtt + 0.04, tDec));
        flt2.frequency.setValueAtTime(this._safeHz(peakCut * 1.15), t0);
        flt2.frequency.exponentialRampToValueAtTime(this._safeHz(baseCut * 1.1), Math.max(tAtt + 0.04, tDec));

        const env = ctx.createGain();
        const susGain = this._safeGain(Math.max(0.0008, gainLevel * m.sus));
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(gainLevel, tAtt);
        env.gain.exponentialRampToValueAtTime(susGain, Math.max(tAtt + 0.02, tDec));
        if (tHold > tDec + 0.005) {
          env.gain.setValueAtTime(susGain, tHold);
        }
        env.gain.exponentialRampToValueAtTime(0.0001, tEnd);

        flt1.connect(flt2); flt2.connect(env); env.connect(panner);

        const osc1 = ctx.createOscillator();
        osc1.type = m.osc1;
        osc1.frequency.setValueAtTime(hz, t0);
        osc1.detune.setValueAtTime(driftCents - m.detune * 0.5, t0);
        osc1.connect(flt1);
        osc1.start(t0); osc1.stop(stopAt);

        const osc2 = ctx.createOscillator();
        osc2.type = m.osc2;
        osc2.frequency.setValueAtTime(this._safeHz(m.subOct === -1 ? hz * 0.5 : m.subOct === 1 ? hz * 2.0 : hz), t0);
        osc2.detune.setValueAtTime(driftCents + m.detune * 0.5, t0);
        const g2 = ctx.createGain();
        g2.gain.value = m.subMix ?? 0.45;
        osc2.connect(g2); g2.connect(flt1);
        osc2.start(t0); osc2.stop(stopAt);
      }

      this.pulseTrack(trackId, vel);
    }

    // Backwards-compatible alias
    playAnalogNote(trackId, midi, at, durSec, vel = 0.70) {
      return this.playInstrument(trackId, midi, at, durSec, vel);
    }

    fadeOutSub(sec = 0.22, at = null) {
      if (!this.ctx || !this.activeSub) return;
      const t0 = at != null ? this._safeTime(at) : this.ctx.currentTime;
      const tau = Math.max(0.03, sec * 0.22);
      const prev = this.activeSub;
      this.activeSub = null;
      try {
        prev.gain.gain.cancelScheduledValues(t0);
        prev.gain.gain.setTargetAtTime(0.0001, t0, tau);
        prev.oscs.forEach(o => o.stop(t0 + sec + 0.12));
      } catch {}
    }

    // =========================================================================
    // 2. WARM ANALOG SUB FLOOR (Deep-octave locked, monophonic crossfade, smooth)
    // =========================================================================
    playSubBass(midi, at, durSec, vel = 0.80) {
      if (!this.ctx || !this.isAudible(3)) return;
      const ctx = this.ctx;
      const tr = this.tracks[3];
      const t0 = this._safeTime(at);

      // Gently release any previous overlapping sub voice so two roots never beat/clash!
      this.fadeOutSub(0.18, t0);

      // Keep sub bass strictly inside deep warm sub range (MIDI 30..42, ~46Hz-92Hz)
      // so higher roots never jump up into jarring upper-bass chest resonance!
      let m = midi;
      while (m > 42) m -= 12;
      while (m < 30) m += 12;
      const hz = midiToHz(m);

      // Smooth minimum sustain so bass notes never feel choppy or jarring
      const safeDur = Math.max(1.45, durSec);
      const rel = 0.75;
      const stopAt = t0 + safeDur + rel + 0.08;

      // Perceived subwoofer weight compensation: attenuate upper-sub notes gently
      // so 80-92Hz sits at the exact same plush depth as 46-58Hz!
      const subComp = Math.max(0.56, Math.min(1.12, Math.pow(48 / hz, 0.62)));
      const amp = vel * tr.gain * 0.28 * subComp;

      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.Q.setValueAtTime(0.7, t0);
      flt.frequency.setValueAtTime(Math.min(240, 195 * this.filterTone), t0);
      flt.frequency.exponentialRampToValueAtTime(105, t0 + Math.min(0.9, safeDur));

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(amp, t0 + 0.095); // Plush soft attack (zero thud!)
      env.gain.exponentialRampToValueAtTime(Math.max(0.0008, amp * 0.78), t0 + safeDur);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + safeDur + rel);

      const tri = ctx.createOscillator();
      tri.type = 'triangle'; tri.frequency.setValueAtTime(hz, t0);
      const tg = ctx.createGain(); tg.gain.value = 0.42;

      const sine = ctx.createOscillator();
      sine.type = 'sine'; sine.frequency.setValueAtTime(hz, t0);
      const sg = ctx.createGain(); sg.gain.value = 0.92;

      tri.connect(tg); tg.connect(flt); flt.connect(env);
      sine.connect(sg); sg.connect(env);
      env.connect(this.subBus);
      tri.start(t0); sine.start(t0);
      tri.stop(stopAt); sine.stop(stopAt);
      this.activeSub = { oscs: [tri, sine], gain: env };
      this.pulseTrack(3, vel);
    }

    // =========================================================================
    // 3. BREATHING ANALOG BRASS / STRING SWELL PAD
    // =========================================================================
    fadeOutPad(sec = 0.95, at = null) {
      if (!this.ctx) return;
      const t0 = at != null ? this._safeTime(at) : this.ctx.currentTime;
      const tau = Math.max(0.12, sec * 0.24);
      for (const v of this.padVoices) {
        try {
          // setTargetAtTime smoothly decays from the exact live gain without clicks or jumps!
          v.gain.gain.cancelScheduledValues(t0);
          v.gain.gain.setTargetAtTime(0.0001, t0, tau);
          v.oscs.forEach(o => o.stop(t0 + sec + 0.25));
        } catch {}
      }
      this.padVoices = [];
    }

    setPadChord(pitches, vel = 0.70, slowEntrance = false, at = null) {
      if (!this.ctx) return;
      const t0 = at != null ? this._safeTime(at) : this.ctx.currentTime;
      // Clear the previous chord briskly before the new chord blooms in so two chords never clash!
      this.fadeOutPad(slowEntrance ? 1.6 : 0.85, t0);
      if (!this.isAudible(4) || !pitches || !pitches.length) return;
      const ctx = this.ctx;
      const tr = this.tracks[4];
      const pm = PAD_MODES[tr.mode] || PAD_MODES.warm_brass;
      const tStart = t0 + (slowEntrance ? 0.55 : 0.28);
      const att = slowEntrance ? Math.max(3.8, pm.att * 1.65) : Math.max(2.6, pm.att * 1.15);

      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.Q.setValueAtTime(Math.min(1.2, pm.q), tStart);
      // Keep pad warm, dark, and velvety underneath the mix (never barges in as bright reverbed keys!)
      const baseCut = this._safeHz(Math.max(260, Math.min(720, pm.cut * 0.78 * this.filterTone)));
      flt.frequency.setValueAtTime(this._safeHz(baseCut * 0.45), tStart);
      flt.frequency.setTargetAtTime(baseCut, tStart, att * 0.95);

      const g = ctx.createGain();
      const target = this._safeGain((vel * tr.gain * 0.088) / Math.sqrt(pitches.length));
      g.gain.setValueAtTime(0.0001, tStart);
      g.gain.setTargetAtTime(target, tStart + 0.04, att * 0.65);

      flt.connect(g); g.connect(this.synthBus);

      const oscs = [];
      pitches.forEach((m, idx) => {
        const hz = midiToHz(m);
        [-0.5, 0.5].forEach(side => {
          const o = ctx.createOscillator();
          o.type = pm.osc;
          o.frequency.setValueAtTime(hz, tStart);
          o.detune.setValueAtTime(side * pm.detune + (idx - 1) * 3.0, tStart);
          o.connect(flt); o.start(tStart); oscs.push(o);
        });
      });

      this.padVoices.push({ oscs, gain: g, filter: flt });
      this.pulseTrack(4, vel);
    }

    // =========================================================================
    // 4. AUTECHRE 10-VOICE TACTILE MICRO-PERCUSSION ECOSYSTEM
    //    Kick, Dry Snare, Ghost, Hats, Rim + Choke Cuts, Zero-Clicks,
    //    Rubber Filter Blips, Spring Pings, Brush Scrapes, & Subdiv Bursts!
    // =========================================================================
    recordSpark(kind, pan, intensity) {
      this.microSparks.push({ kind, pan, intensity, t: performance.now() });
      if (this.microSparks.length > 34) this.microSparks.shift();
    }

    analogKick(at, vel = 0.86, pitchMul = 1.0, decay = 0.22) {
      if (!this.ctx || !this.isAudible(2)) return;
      const ctx = this.ctx;
      const v = vel * this.tracks[2].gain;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(132 * pitchMul, at);
      osc.frequency.exponentialRampToValueAtTime(42 * pitchMul, at + 0.045);
      osc.frequency.exponentialRampToValueAtTime(32, at + decay);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(v * 0.74, at + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
      osc.connect(g); g.connect(this.percBus);
      osc.start(at); osc.stop(at + decay + 0.02);
      this.pulseTrack(2, vel);
      this.recordSpark('sub', 0, vel * 0.8);
    }

    analogSnare(at, vel = 0.74, ghost = false, pan = 0) {
      if (!this.ctx || !this.isAudible(2)) return;
      const ctx = this.ctx;
      const v = vel * this.tracks[2].gain * (ghost ? 0.44 : 0.86);
      const dur = ghost ? 0.055 : 0.13;
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(pan, at);
      p.connect(this.percBus);

      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(ghost ? 215 : 185, at);
      osc.frequency.exponentialRampToValueAtTime(102, at + 0.038);
      const og = ctx.createGain();
      og.gain.setValueAtTime(v * 0.36, at);
      og.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
      osc.connect(og); og.connect(p);
      osc.start(at); osc.stop(at + 0.06);

      const t0 = this._safeTime(at);
      if (this.noiseBuf && this._claimNoiseVoice(dur, t0)) {
        const n = ctx.createBufferSource();
        n.buffer = this.noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(this._safeHz(ghost ? 2600 : 1900 + (Math.random() - 0.5) * 280), t0);
        bp.Q.value = 1.2;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(this._safeGain(v * 0.58), t0);
        ng.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        n.connect(bp); bp.connect(ng); ng.connect(p);
        n.start(t0, Math.random() * 1.4, dur + 0.02);
      }
      this.pulseTrack(2, vel * (ghost ? 0.45 : 0.85));
      this.recordSpark('click', pan, vel * (ghost ? 0.45 : 0.8));
    }

    analogHat(at, vel = 0.45, open = false, pan = 0.18) {
      if (!this.ctx || !this.noiseBuf || !this.isAudible(2)) return;
      const dur = open ? 0.16 : 0.032;
      const t0 = this._safeTime(at);
      if (!this._claimNoiseVoice(dur, t0)) return;
      const ctx = this.ctx;
      const v = vel * this.tracks[2].gain;
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.setValueAtTime(this._safeHz(5600 + (Math.random() - 0.5) * 900), t0);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.setValueAtTime(10200, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(this._safeGain(v * 0.36), t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), t0);
      n.connect(hp); hp.connect(lp); lp.connect(g); g.connect(p); p.connect(this.percBus);
      n.start(t0, Math.random() * 1.5, dur + 0.01);
    }

    analogRim(at, vel = 0.50, pan = -0.20, freq = 620) {
      if (!this.ctx || !this.isAudible(2)) return;
      const ctx = this.ctx;
      const v = vel * this.tracks[2].gain;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, at);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.46, at + 0.016);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.setValueAtTime(freq * 1.65, at); bp.Q.value = 2.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(v * 0.42, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.026);
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(pan, at);
      osc.connect(bp); bp.connect(g); g.connect(p); p.connect(this.percBus);
      osc.start(at); osc.stop(at + 0.032);
      this.recordSpark('grain', pan, vel * 0.5);
    }

    // 5. AUTECHRE "CHOKE CUT": razor-short hard-gated noise slice (tape splice / DSP cut!)
    chokeCut(at, vel = 0.58, pan = 0, freq = 2600, dur = 0.018) {
      if (!this.ctx || !this.noiseBuf || !this.isAudible(2)) return;
      const safeD = Math.max(0.008, Math.min(0.08, dur));
      const t0 = this._safeTime(at);
      if (!this._claimNoiseVoice(safeD, t0)) return;
      const ctx = this.ctx;
      const v = vel * this.tracks[2].gain;
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(this._safeHz(freq), t0);
      bp.Q.value = 3.8;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(this._safeGain(v * 0.54), t0 + 0.0015);
      g.gain.setValueAtTime(this._safeGain(v * 0.50), t0 + Math.max(0.004, safeD - 0.002));
      g.gain.linearRampToValueAtTime(0.0001, t0 + safeD);
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), t0);
      n.connect(bp); bp.connect(g); g.connect(p); p.connect(this.percBus);
      n.start(t0, Math.random() * 1.4, safeD + 0.006);
      this.pulseTrack(2, vel * 0.5);
      this.recordSpark('click', pan, vel * 0.85);
    }

    // 6. ZERO-CROSSING MECHANICAL SWITCH CLICK (2ms–5ms hyper-tactile tick!)
    zeroClick(at, vel = 0.55, pan = 0, freq = 3400) {
      if (!this.ctx || !this.isAudible(2)) return;
      const ctx = this.ctx;
      const v = vel * this.tracks[2].gain;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, at);
      osc.frequency.exponentialRampToValueAtTime(Math.max(260, freq * 0.22), at + 0.0035);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.setValueAtTime(1400, at);
      const g = ctx.createGain();
      g.gain.setValueAtTime(v * 0.36, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.0055);
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), at);
      osc.connect(hp); hp.connect(g); g.connect(p); p.connect(this.percBus);
      osc.start(at); osc.stop(at + 0.008);
      this.recordSpark('click', pan, vel * 0.7);
    }

    // 7. RUBBERY RESONANT FILTER BLIP (LP5 / EP7 self-oscillating bandpass ping!)
    rubberBlip(at, vel = 0.56, pan = 0, startHz = 560) {
      if (!this.ctx || !this.isAudible(2)) return;
      const ctx = this.ctx;
      const v = vel * this.tracks[2].gain;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startHz, at);
      osc.frequency.exponentialRampToValueAtTime(Math.max(95, startHz * 0.28), at + 0.032);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(v * 0.44, at + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.038);
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), at);
      osc.connect(g); g.connect(p); p.connect(this.percBus);
      osc.start(at); osc.stop(at + 0.045);
      this.recordSpark('grain', pan, vel * 0.65);
    }

    // 8. GLASSY METALLIC SPRING PING (tight 2-partial wire tick, 32ms decay!)
    springPing(at, vel = 0.44, pan = 0, freq = 1450) {
      if (!this.ctx || !this.isAudible(2)) return;
      const ctx = this.ctx;
      const v = vel * this.tracks[2].gain;
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), at);
      p.connect(this.percBus);
      [1.0, 1.618].forEach((r, idx) => {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(freq * r, at);
        const g = ctx.createGain();
        const d = idx === 0 ? 0.042 : 0.024;
        g.gain.setValueAtTime(v * (idx === 0 ? 0.24 : 0.14), at);
        g.gain.exponentialRampToValueAtTime(0.0001, at + d);
        o.connect(g); g.connect(p);
        o.start(at); o.stop(at + d + 0.01);
      });
      this.recordSpark('grain', pan, vel * 0.55);
    }

    // 9. CONTACT-MIC BRUSH SCRAPE (short upward-swept textured friction!)
    brushScrape(at, vel = 0.48, pan = 0) {
      if (!this.ctx || !this.noiseBuf || !this.isAudible(2)) return;
      const dur = 0.042;
      const t0 = this._safeTime(at);
      if (!this._claimNoiseVoice(dur, t0)) return;
      const ctx = this.ctx;
      const v = vel * this.tracks[2].gain;
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(850, t0);
      bp.frequency.exponentialRampToValueAtTime(5200, t0 + dur);
      bp.Q.value = 2.8;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(this._safeGain(v * 0.40), t0 + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), t0);
      n.connect(bp); bp.connect(g); g.connect(p); p.connect(this.percBus);
      n.start(t0, Math.random() * 1.4, dur + 0.01);
      this.recordSpark('dust', pan, vel * 0.7);
    }

    // 10. HIGHER-SUBDIVISION MICRO-STUTTER / CUT BURST (32nd / 64th / triplet!)
    stutterBurst(at, totalDur, count = 4, kind = 'cut', panStart = -0.5, panEnd = 0.5, vel = 0.58) {
      const n = Math.max(2, Math.min(8, count));
      const dt = totalDur / n;
      for (let i = 0; i < n; i++) {
        const f = n > 1 ? i / (n - 1) : 0;
        const pan = panStart + (panEnd - panStart) * f;
        const v = vel * (0.55 + 0.45 * f);
        const t = at + i * dt;
        if (kind === 'cut') this.chokeCut(t, v, pan, 1600 + f * 3200, Math.min(0.018, dt * 0.65));
        else if (kind === 'click') this.zeroClick(t, v, pan, 2400 + f * 3600);
        else if (kind === 'blip') this.rubberBlip(t, v, pan, 420 + f * 560);
        else if (kind === 'ping') this.springPing(t, v, pan, 1100 + f * 1200);
        else this.analogHat(t, v * 0.85, false, pan);
      }
    }

    // Microsound dust & harmonic grains (Track 5)
    tapeClick(at, pan = 0, vel = 0.40, freq = 2600) {
      if (!this.ctx || !this.isAudible(5)) return;
      const ctx = this.ctx;
      const v = vel * this.tracks[5].gain;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, at);
      osc.frequency.exponentialRampToValueAtTime(Math.max(240, freq * 0.30), at + 0.004);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(v * 0.24, at + 0.0008);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.007);
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), at);
      osc.connect(g); g.connect(p); p.connect(this.microBus);
      osc.start(at); osc.stop(at + 0.01);
      this.pulseTrack(5, vel * 0.55);
      this.recordSpark('click', pan, vel);
    }

    sineGrain(at, hz, durSec = 0.14, pan = 0, vel = 0.30) {
      if (!this.ctx || !this.isAudible(5)) return;
      const ctx = this.ctx;
      const v = vel * this.tracks[5].gain;
      const osc = ctx.createOscillator();
      osc.type = 'sine'; osc.frequency.setValueAtTime(hz, at);
      const g = ctx.createGain();
      const mid = Math.max(0.018, durSec * 0.45);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(v * 0.20, at + mid);
      g.gain.exponentialRampToValueAtTime(0.0001, at + durSec);
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), at);
      osc.connect(g); g.connect(p); p.connect(this.microBus);
      osc.start(at); osc.stop(at + durSec + 0.02);
      this.pulseTrack(5, vel * 0.50);
      this.recordSpark('grain', pan, vel);
    }

    dustBurst(at, pan = 0, vel = 0.28, cutoff = 3200) {
      if (!this.ctx || !this.noiseBuf || !this.isAudible(5)) return;
      const dur = 0.007 + Math.random() * 0.014;
      const t0 = this._safeTime(at);
      if (!this._claimNoiseVoice(dur, t0)) return;
      const ctx = this.ctx;
      const v = vel * this.tracks[5].gain;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.setValueAtTime(this._safeHz(cutoff), t0); bp.Q.value = 2.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(this._safeGain(v * 0.28), t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), t0);
      src.connect(bp); bp.connect(g); g.connect(p); p.connect(this.microBus);
      src.start(t0, Math.random() * 1.5, dur + 0.01);
      this.pulseTrack(5, vel * 0.45);
      this.recordSpark('dust', pan, vel);
    }

    startRecording() {
      if (!this.ctx || !this.outGain || this.recording) return;
      this.recL = []; this.recR = []; this.recording = true;
      const proc = this.ctx.createScriptProcessor(4096, 2, 2);
      proc.onaudioprocess = e => {
        if (!this.recording) return;
        this.recL.push(new Float32Array(e.inputBuffer.getChannelData(0)));
        this.recR.push(new Float32Array(e.inputBuffer.getChannelData(1)));
      };
      this.outGain.connect(proc); proc.connect(this.ctx.destination);
      this.recNode = proc;
    }

    stopRecording() {
      if (!this.recording) return null;
      this.recording = false;
      if (this.recNode) {
        try { this.outGain.disconnect(this.recNode); } catch {}
        try { this.recNode.disconnect(); } catch {}
        this.recNode = null;
      }
      const total = this.recL.reduce((s, a) => s + a.length, 0);
      if (!total) return null;
      const sr = this.ctx.sampleRate;
      const buf = new ArrayBuffer(44 + total * 4);
      const dv = new DataView(buf);
      const str = (off, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); };
      str(0, 'RIFF'); dv.setUint32(4, 36 + total * 4, true); str(8, 'WAVE');
      str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);
      dv.setUint16(22, 2, true); dv.setUint32(24, sr, true); dv.setUint32(28, sr * 4, true);
      dv.setUint16(32, 4, true); dv.setUint16(34, 16, true);
      str(36, 'data'); dv.setUint32(40, total * 4, true);
      let off = 44;
      for (let c = 0; c < this.recL.length; c++) {
        const L = this.recL[c], R = this.recR[c];
        for (let i = 0; i < L.length; i++) {
          const sl = Math.max(-1, Math.min(1, L[i]));
          const srS = Math.max(-1, Math.min(1, R[i]));
          dv.setInt16(off, sl < 0 ? sl * 0x8000 : sl * 0x7FFF, true); off += 2;
          dv.setInt16(off, srS < 0 ? srS * 0x8000 : srS * 0x7FFF, true); off += 2;
        }
      }
      this.recL = []; this.recR = [];
      return new Blob([buf], { type: 'audio/wav' });
    }
  }

  PhaseAudioHost.VOICE_MODES = VOICE_MODES;
  PhaseAudioHost.PAD_MODES = PAD_MODES;
  PhaseAudioHost.TRACK_SPECS = TRACK_SPECS;
  window.PhaseAudioHost = PhaseAudioHost;
})();
