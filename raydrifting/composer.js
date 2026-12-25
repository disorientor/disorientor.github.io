// ============================================================================
// PHASE//FIELD — Evolving Multi-Instrument & Micro-Percussion Composer (v4)
// Preserves warm Strung Along harmony & "The Fall Into Time" analog depth while
// adding rich instrument variety (Rhodes, Mellotron Flute, Muted Nylon Harp,
// Bowed Glass, Juno Ribbon) and Autechre-grade evolving micro-percussion
// (choke cuts, zero-clicks, rubber blips, spring pings, brush scrapes, and
// 32nd/64th/triplet higher-subdivision variations across 8-bar arcs).
// ============================================================================
(() => {
  'use strict';

  const midiToHz = m => 440 * Math.pow(2, (m - 69) / 12);

  // Composed 32-step (2-bar) core grooves with dedicated small-perc ornament lanes!
  // Ornament codes: 0=none, 1=zeroClick, 2=chokeCut, 3=rubberBlip, 4=springPing, 5=brushScrape
  const GROOVE_BANK = {
    autechre: [
      {
        kick:  [3,0,0,0, 0,0,2,0, 0,0,3,0, 0,0,0,1,  3,0,0,1, 0,0,0,0, 2,0,0,2, 0,0,0,0],
        snare: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0,  0,0,0,0, 3,0,0,0, 0,0,0,0, 0,3,0,0],
        ghost: [0,0,0,0, 0,0,0,1, 0,1,0,0, 0,0,0,1,  0,0,0,0, 0,0,0,1, 0,0,1,0, 0,0,0,1],
        hat:   [2,0,1,0, 2,0,1,0, 2,0,1,0, 2,0,0,0,  2,0,1,0, 2,0,0,1, 2,0,1,0, 2,0,1,0],
        ohat:  [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,1,0,  0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0],
        micro: [0,1,0,3, 0,2,0,1, 0,5,0,4, 0,1,2,0,  0,1,3,0, 0,5,2,0, 0,1,0,4, 2,0,1,3],
      },
      {
        kick:  [3,0,0,2, 0,0,0,0, 0,0,3,0, 0,1,0,0,  3,0,0,0, 0,0,2,0, 0,0,0,2, 0,0,1,0],
        snare: [0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0,  0,0,0,0, 3,0,0,0, 0,0,0,0, 3,0,0,0],
        ghost: [0,0,0,0, 0,0,1,0, 0,1,0,0, 0,0,0,1,  0,0,0,1, 0,0,0,0, 0,1,0,0, 0,0,1,0],
        hat:   [2,1,0,1, 2,0,1,0, 2,0,1,1, 2,0,1,0,  2,0,1,0, 2,1,0,0, 2,0,1,0, 2,0,0,0],
        ohat:  [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0,  0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,1,0],
        micro: [0,0,2,1, 0,3,0,5, 0,1,0,2, 0,4,3,0,  0,1,0,5, 0,2,4,0, 0,3,1,0, 0,2,0,1],
      },
    ],
    idm: [
      {
        kick:  [3,0,0,0, 0,0,2,0, 0,0,0,0, 0,0,2,0,  3,0,0,0, 0,0,0,2, 0,0,0,0, 0,0,1,0],
        snare: [0,0,0,0, 0,0,0,0, 3,0,0,0, 0,0,0,0,  0,0,0,0, 0,0,0,0, 3,0,0,0, 0,0,0,0],
        ghost: [0,0,0,1, 0,0,0,0, 0,0,0,1, 0,0,0,1,  0,0,0,1, 0,0,0,0, 0,0,1,0, 0,0,0,1],
        hat:   [2,0,1,0, 2,0,1,0, 2,0,1,0, 2,0,1,0,  2,0,1,0, 2,0,1,0, 2,0,1,0, 2,0,2,0],
        ohat:  [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,1,0,  0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0],
        micro: [0,1,0,0, 5,0,0,3, 0,2,1,0, 0,4,0,1,  0,0,3,0, 2,0,1,0, 0,5,0,4, 1,0,2,0],
      },
    ],
    microsound: [
      {
        kick:  [3,0,0,0, 0,0,0,0, 0,0,2,0, 0,0,0,0,  3,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,1,0],
        snare: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0,  0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0],
        ghost: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0,  0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
        hat:   [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0,  0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0],
        ohat:  [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0,  0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0],
        micro: [0,1,0,2, 0,0,1,4, 0,5,0,1, 0,2,0,3,  0,1,4,0, 0,2,0,1, 5,0,1,0, 0,3,2,0],
      },
    ],
    born: [
      {
        kick:  [3,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0,  3,0,0,0, 0,0,0,0, 0,0,2,0, 0,0,0,0],
        snare: [0,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0,  0,0,0,0, 0,0,0,0, 2,0,0,0, 0,0,0,0],
        ghost: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0,  0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,1],
        hat:   [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0,  0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0],
        ohat:  [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0,  0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0],
        micro: [0,0,0,0, 0,5,0,0, 0,0,2,0, 0,0,0,1,  0,0,0,0, 0,0,3,0, 0,0,0,5, 0,2,0,0],
      },
    ],
  };

  const RIBBON_MOTIFS = [
    [0, null, 2, null, 1, null, 3, null, 2, null, 1, null, 0, null, 2, null],
    [0, null, 1, null, 2, null, null, null, 3, null, 2, null, 1, null, null, null],
    [0, null, null, 2, null, null, 1, null, 3, null, null, 2, null, null, 0, null],
    [0, null, 2, 3, null, null, 2, null, 1, null, null, 2, null, null, 0, null],
  ];

  // Rich rotating instrument combinations per world (Voice A, Voice B, Pad, Counter-Voice on bars 5-8!)
  const WORLDS = {
    blue_drive: {
      name: 'BLUE DRIVE',
      sub: 'JUNO · RHODES · FLUTE',
      bpm: 108,
      harmony: 'minimal',
      rev: 0.60, del: 0.46, chorus: 0.76, wow: 0.46, tone: 0.86,
      warp: 0.0, phaseSlip: 0.42, microDensity: 0.18,
      chordBars: 6, padVel: 0.74,
      voices: { A: 'juno_ribbon', B: 'rhodes_ep', pad: 'juno_strings', counter: 'tape_flute' },
      altVoices: [
        { A: 'juno_ribbon', B: 'plucked_string', pad: 'juno_strings', counter: 'bowed_glass' },
        { A: 'rhodes_ep',   B: 'polysix',        pad: 'hollow_organ', counter: 'tape_flute' },
      ],
      desc: 'Liquid Juno-60 ribbon & warm Rhodes tine phasing over string-machine swells + Mellotron flute counter-melodies',
    },
    melancholy: {
      name: 'MELANCHOLY 3D',
      sub: 'BRASS · FLUTE · BOWED',
      bpm: 72,
      harmony: 'impress',
      rev: 0.76, del: 0.54, chorus: 0.82, wow: 0.68, tone: 0.72,
      warp: 0.08, phaseSlip: 0.22, microDensity: 0.20,
      chordBars: 8, padVel: 0.88,
      voices: { A: 'tape_flute', B: 'bowed_glass', pad: 'warm_brass', counter: 'plucked_string' },
      altVoices: [
        { A: 'rhodes_ep',  B: 'tape_flute',  pad: 'warm_brass',   counter: 'bowed_glass' },
        { A: 'bowed_glass',B: 'plucked_string', pad: 'juno_strings', counter: 'tape_flute' },
      ],
      desc: 'Fall Into Time warm analog brass swells, breathy Mellotron tape flute, bowed glass harmonics & muted harp plucks',
    },
    autechre: {
      name: 'AUTECHRE',
      sub: 'MICRO-CUTS · 32ND/64TH',
      bpm: 116,
      harmony: 'modal',
      rev: 0.40, del: 0.36, chorus: 0.48, wow: 0.26, tone: 0.96,
      warp: 0.20, phaseSlip: 0.24, microDensity: 0.44,
      chordBars: 4, padVel: 0.44,
      voices: { A: 'sh101_soft', B: 'plucked_string', pad: 'hollow_organ', counter: 'tape_flute' },
      altVoices: [
        { A: 'polysix',    B: 'rhodes_ep',      pad: 'hollow_organ', counter: 'bowed_glass' },
        { A: 'sh101_soft', B: 'bowed_glass',    pad: 'dark_vault',   counter: 'tape_flute' },
      ],
      desc: 'Evolving 8-bar micro-percussion: choke cuts, zero-clicks, rubber blips, spring pings, 32nd/64th bursts & cut-silences',
    },
    microsound: {
      name: 'KGB / MICRO',
      sub: 'XERROX · CLICKS · HARP',
      bpm: 104,
      harmony: 'posttonal',
      rev: 0.56, del: 0.44, chorus: 0.52, wow: 0.50, tone: 0.90,
      warp: 0.10, phaseSlip: 0.15, microDensity: 0.74,
      chordBars: 8, padVel: 0.42,
      voices: { A: 'bowed_glass', B: 'plucked_string', pad: 'hollow_organ', counter: 'tape_flute' },
      altVoices: [
        { A: 'rhodes_ep', B: 'bowed_glass', pad: 'juno_strings', counter: 'plucked_string' },
      ],
      desc: 'Surgical micro-clicks, choke cuts, contact-mic scrapes, crystalline sine partials & muted nylon harmonics in tape fog',
    },
    idm: {
      name: 'IDM HALFTIME',
      sub: 'RHODES · BROKEN CUTS',
      bpm: 94,
      harmony: 'modal',
      rev: 0.48, del: 0.40, chorus: 0.62, wow: 0.44, tone: 0.88,
      warp: 0.08, phaseSlip: 0.26, microDensity: 0.36,
      chordBars: 4, padVel: 0.58,
      voices: { A: 'rhodes_ep', B: 'plucked_string', pad: 'juno_strings', counter: 'tape_flute' },
      altVoices: [
        { A: 'polysix', B: 'rhodes_ep', pad: 'warm_brass', counter: 'bowed_glass' },
      ],
      desc: 'Swung halftime drums laced with brush scrapes, rubber blips & 32nd micro-fills under warm Rhodes & Mellotron flute',
    },
    born: {
      name: 'TROUBLE BORN',
      sub: 'CHOIR · FLUTE · SUB',
      bpm: 78,
      harmony: 'noir',
      rev: 0.78, del: 0.56, chorus: 0.70, wow: 0.60, tone: 0.66,
      warp: 0.06, phaseSlip: 0.16, microDensity: 0.28,
      chordBars: 8, padVel: 0.82,
      voices: { A: 'tape_flute', B: 'rhodes_ep', pad: 'dark_vault', counter: 'bowed_glass' },
      altVoices: [
        { A: 'plucked_string', B: 'bowed_glass', pad: 'dark_vault', counter: 'tape_flute' },
      ],
      desc: 'Subterranean choir drone, deep sub floor, distant brush scrapes & choke cuts echoing into cavernous dark hall',
    },
  };

  const DRIFT_ORDER = ['blue_drive', 'autechre', 'melancholy', 'idm', 'microsound', 'born'];
  const STUTTER_KINDS = ['cut', 'click', 'blip', 'ping', 'hat'];

  class PhaseFieldComposer {
    constructor(host) {
      this.host = host;
      this.H = window.PhaseHarmony;
      this.playing = false;
      this.worldId = 'autechre';
      this.drift = true;
      this.locked = false;

      this.bpm = 116;
      this.targetBpm = 116;
      this.style = 'modal';
      this.key = { pc: 2, minor: true };
      this.phaseSlip = 0.24;
      this.elasticWarp = 0.20;
      this.microDensity = 0.44;
      this.driftBars = 16;

      this.prog = [];
      this.cell = [];
      this.motif = RIBBON_MOTIFS[0];
      this.grooveIdx = 0;
      this.counterMode = 'rhodes_ep';
      this.barInChord = 0;
      this.chordIdx = 0;
      this.barInWorld = 0;
      this.globalBar = 0;
      this.stepInBar = 0;
      this.globalStep = 0;

      this.nextStepA = 0;
      this.nextStepB = 0;
      this.stepCountA = 0;
      this.stepCountB = 0;
      this.phaseDeg = 0;

      this.activeGrid = null;
      this.timer = null;
      this.worker = null;
      this.lookahead = 0.16;
      this.bgLookahead = 1.4;

      this.onStateChange = null;
      this.onEvent = null;
      this.onTransitionStart = null;
      this.midiLog = { reichA: [], reichB: [], perc: [], sub: [] };
      this.midiStartT = 0;
      this.isolationMode = false; // Periodic sparse solitary-tone breath for glassy digital isolation
      this.inTransition = false;
      this.transitionBarsLeft = 0;
      this.pendingWorldId = null;
      this.worldBag = [];

      // Tune into a curated starting world & musical key
      const startPool = ['melancholy', 'blue_drive', 'autechre', 'born', 'idm'];
      const startWorld = startPool[Math.floor(Math.random() * startPool.length)];
      this.key = { pc: [0, 2, 4, 5, 7, 9, 10][Math.floor(Math.random() * 7)], minor: true };
      this.applyWorld(startWorld, false, false);
      // First song ~75-95s so the listener experiences a full track & smooth audiovisual change without waiting 4 minutes
      this.driftBars = this._barsForDuration(this.bpm, 78 + Math.random() * 18);
    }

    _barsForDuration(bpm, targetSec) {
      const secPerBar = (60 / Math.max(60, bpm)) * 4;
      const raw = Math.round(targetSec / secPerBar);
      return Math.max(16, Math.round(raw / 4) * 4); // Clean multiple of 4 bars
    }

    _nextRelatedKey(targetMinor) {
      // Smooth voice-led key relation:
      // - Mode change (maj <-> min): always move to the relative major/minor (100% shared notes, zero clash!)
      // - Same mode: 55% stay in key, 45% move by a 4th or 5th (6/7 shared notes)
      if (targetMinor !== this.key.minor) {
        const shift = targetMinor ? 9 : 3;
        return { pc: this.H.mod12(this.key.pc + shift), minor: targetMinor };
      }
      if (Math.random() < 0.55) {
        return { pc: this.key.pc, minor: targetMinor };
      }
      const shift = Math.random() < 0.5 ? 5 : 7;
      return { pc: this.H.mod12(this.key.pc + shift), minor: targetMinor };
    }

    beginSongTransition(targetWorldId = null, at = null) {
      if (this.inTransition) return;
      const nextId = targetWorldId || this._nextWanderingWorld();
      this.pendingWorldId = nextId;
      this.inTransition = true;
      this.isolationMode = false;
      // Full velvet exhale (>= 3.8s, at least 2 bars) so old reverb/sub tails dissolve cleanly
      const secPerBar = (60 / Math.max(60, this.bpm)) * 4;
      this.transitionBarsLeft = Math.max(2, Math.ceil(3.8 / secPerBar));
      const exhaleSec = Math.max(3.2, this.transitionBarsLeft * secPerBar);
      if (this.host.ready) {
        this.host.prepareTransition(exhaleSec * 0.82, at);
      }
      if (this.onTransitionStart) {
        this.onTransitionStart(nextId, exhaleSec);
      }
    }

    _nextWanderingWorld() {
      if (!this.worldBag.length) {
        this.worldBag = [...DRIFT_ORDER].filter(id => id !== this.worldId);
        for (let i = this.worldBag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [this.worldBag[i], this.worldBag[j]] = [this.worldBag[j], this.worldBag[i]];
        }
      }
      return this.worldBag.pop() || 'melancholy';
    }

    pickGrid(group) {
      const bank = (window.MICRO_GRIDS && group && window.MICRO_GRIDS[group]) ? window.MICRO_GRIDS[group] : [];
      return bank.length ? bank[Math.floor(Math.random() * bank.length)] : null;
    }

    applyWorld(id, smoothBpm = true, refreshAudio = true, fromTransition = false, at = null) {
      const w = WORLDS[id];
      if (!w) return;
      this.worldId = id;
      this.style = w.harmony;
      const st = this.H.STYLES[this.style];
      this.key = fromTransition ? this._nextRelatedKey(st.defaultMinor) : { pc: this.key.pc, minor: st.defaultMinor };
      this.targetBpm = w.bpm;
      if (!smoothBpm) this.bpm = w.bpm;
      this.elasticWarp = w.warp;
      this.phaseSlip = w.phaseSlip;
      this.microDensity = w.microDensity;
      this.barInWorld = 0;
      this.motif = RIBBON_MOTIFS[Math.floor(Math.random() * RIBBON_MOTIFS.length)];
      this.grooveIdx = 0;

      // Pick either primary or alternate curated ensemble for instrument variety!
      const ensembles = [w.voices, ...(w.altVoices || [])];
      const ens = ensembles[Math.floor(Math.random() * ensembles.length)];
      this.host.setTrackMode(0, ens.A);
      this.host.setTrackMode(1, ens.B);
      this.host.setTrackMode(4, ens.pad);
      this.counterMode = ens.counter || 'tape_flute';
      this.host.setTrackMode(5, this.counterMode);

      this.activeGrid = id === 'microsound' ? this.pickGrid('microsound') : null;

      if (refreshAudio) {
        const beatSec = 60 / this.targetBpm;
        if (fromTransition && this.host.finishTransition) {
          this.host.finishTransition(w.rev, w.del, beatSec * 0.75, beatSec * 0.5, at);
        } else {
          this.host.setSpace(w.rev, w.del, beatSec * 0.75, beatSec * 0.5);
        }
        this.host.setTape(w.wow, w.chorus, w.tone);
      }

      // Always use curated Fall Into Time harmonic templates (never raw semitone Markov clashes)
      this.rebuildProgression(false, fromTransition, at);
      this.emitState();
    }

    rebuildProgression(useMarkov = false, slowEntrance = false, at = null) {
      this.prog = this.H.generateProgression(this.key, this.style, 4, useMarkov);
      this.chordIdx = 0;
      this.barInChord = 0;
      this.buildChordTones();
      this.updatePadForChord(slowEntrance, at);
      this.emitState();
    }

    reharmonizeBar(idx) {
      if (!this.prog.length) return;
      const prev = this.prog[(idx - 1 + this.prog.length) % this.prog.length];
      const opts = this.H.suggestNext(prev, this.style);
      if (!opts.length) return;
      const pick = opts[Math.floor(Math.random() * Math.min(5, opts.length))];
      this.prog[idx] = { ch: pick.ch, key: pick.key, tech: pick.tech };
      if (idx === this.chordIdx) {
        this.buildChordTones();
        this.updatePadForChord();
      }
      this.emitState();
    }

    buildChordTones() {
      const node = this.prog[this.chordIdx] || { ch: { r: this.key.pc, q: 'add9' }, key: this.key };
      const ivs = (this.H.QUAL[node.ch.q] || this.H.QUAL.add9).iv;
      const root = 52 + this.H.mod12(node.ch.r - 4);
      this.cell = ivs.slice(0, 4).map(i => {
        let m = root + i;
        while (m > 74) m -= 12;
        while (m < 48) m += 12;
        return m;
      });
    }

    updatePadForChord(slowEntrance = false, at = null) {
      if (!this.playing || !this.host.ready) return;
      const w = WORLDS[this.worldId] || WORLDS.autechre;
      const node = this.prog[this.chordIdx];
      if (!node) return;
      const q = node.ch.q;
      const ivs = (this.H.QUAL[q] || this.H.QUAL.add9).iv;

      // Keep pad root centered in a warm cello/viola band (MIDI 45..56) so higher roots
      // never leap an octave up into bright upper-mid sawtooth harshness!
      const pc = this.H.mod12(node.ch.r);
      const root = pc >= 9 ? 36 + pc : 48 + pc; // A2 (45)..Ab3 (56)

      // Open, consonant voicing without minor-2nd sawtooth rubs (replaces cramped maj7 +11 rub with open 9th/10th)
      let padIvs;
      if (q === 'maj7' || q === 'maj9' || q === 'add9') padIvs = [0, 7, 14, 16];
      else if (q === 'm7' || q === 'm9' || q === 'm11') padIvs = [0, 7, 10, 15];
      else if (q === 'sus2') padIvs = [0, 7, 14];
      else if (q === '7sus4' || q === '9sus4') padIvs = [0, 5, 7, 14];
      else if (q === 'quartal') padIvs = [0, 5, 10, 14];
      else padIvs = ivs.slice(0, 4);

      // Fold upper voices cleanly into warm MIDI 45..64 while preserving >= 2 semitones spacing
      const pitches = [];
      for (let i = 0; i < padIvs.length; i++) {
        let p = root + padIvs[i];
        while (p > 64) p -= 12;
        while (p < 45) p += 12;
        if (pitches.every(existing => Math.abs(existing - p) >= 2 && (Math.abs(existing - p) % 12) !== 1 && (Math.abs(existing - p) % 12) !== 11)) {
          pitches.push(p);
        }
      }
      if (!pitches.length) pitches.push(root, root + 7);
      pitches.sort((a, b) => a - b);

      this.host.setPadChord(pitches, slowEntrance ? w.padVel * 0.85 : w.padVel, slowEntrance, at);
    }

    newState() {
      // Smooth velvet transition even when manually advancing with N!
      if (this.playing) {
        this.beginSongTransition();
      } else {
        const next = this._nextWanderingWorld();
        this.applyWorld(next, false, this.host.ready, false);
      }
    }

    async start() {
      if (this.playing) return;
      const ctx = await this.host.init();
      const w = WORLDS[this.worldId];
      const beatSec = 60 / this.bpm;
      this.host.setSpace(w.rev, w.del, beatSec * 0.75, beatSec * 0.5);
      this.host.setTape(w.wow, w.chorus, w.tone);

      this.playing = true;
      const now = ctx.currentTime + 0.08;
      this.nextStepA = now;
      this.nextStepB = now;
      this.stepCountA = 0;
      this.stepCountB = 0;
      this.midiStartT = now;
      this.midiLog = { reichA: [], reichB: [], perc: [], sub: [] };
      this.updatePadForChord();
      this._startClock();
      this.emitState();
    }

    _startClock() {
      this._stopClock();
      // Dedicated Web Worker timer resists background-tab setInterval throttling (1 Hz clamp).
      try {
        if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined') {
          const src = 'let t=null;self.onmessage=e=>{if(e.data==="start"){if(!t)t=setInterval(()=>self.postMessage(0),35);}else if(e.data==="stop"){clearInterval(t);t=null;}};';
          const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
          const w = new Worker(url);
          URL.revokeObjectURL(url);
          w.onmessage = () => this.scheduler();
          w.onerror = () => {
            try { w.terminate(); } catch {}
            if (this.worker === w) this.worker = null;
            if (this.playing && !this.timer) {
              this.timer = setInterval(() => this.scheduler(), 35);
            }
          };
          w.postMessage('start');
          this.worker = w;
        }
      } catch {
        this.worker = null;
      }
      // Keep a backup main-thread interval (35ms if no worker, 350ms if worker active) so
      // even aggressive power-saving browsers (e.g. Safari App Nap) keep the background buffer full.
      this.timer = setInterval(() => this.scheduler(), this.worker ? 350 : 35);
    }

    _stopClock() {
      if (this.worker) {
        try { this.worker.postMessage('stop'); } catch {}
        try { this.worker.terminate(); } catch {}
        this.worker = null;
      }
      if (this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    }

    stop() {
      if (!this.playing) return;
      this.playing = false;
      this._stopClock();
      this.host.stopAll();
      this.emitState();
    }

    resyncClock() {
      if (!this.host.ctx) return;
      const now = this.host.ctx.currentTime;
      this.nextStepA = now + 0.06;
      this.nextStepB = now + 0.06;
    }

    handleVisibilityChange(hidden) {
      if (!this.playing || !this.host.ctx) return;
      if (this.host.ctx.state === 'suspended') {
        this.host.ctx.resume().catch(() => {});
      }
      if (hidden) {
        // Pre-fill the extended background lookahead immediately before the tab backgrounds.
        this.scheduler();
      } else {
        // Only resync on return if the clock actually fell behind or drifted far ahead;
        // otherwise let already-scheduled steps play seamlessly with zero double-triggers.
        const now = this.host.ctx.currentTime;
        if (!Number.isFinite(this.nextStepA) || this.nextStepA < now - 0.25 || this.nextStepA > now + 3.0) {
          this.resyncClock();
        } else {
          this.scheduler();
        }
      }
    }

    // Gentle harmonic shimmer chime locked to the current chord (for interactive object clicks!)
    playTouchHarmonic() {
      if (!this.playing || !this.host.ready || !this.host.ctx || !this.cell.length) return;
      const now = this.host.ctx.currentTime + 0.01;
      const pitch = this.cell[Math.floor(Math.random() * this.cell.length)] + 12;
      this.host.playInstrument(5, pitch, now, 1.4, 0.26, 'bowed_glass');
    }

    scheduler() {
      if (!this.playing || !this.host.ctx) return;
      if (this.host.ctx.state === 'suspended') {
        this.host.ctx.resume().catch(() => {});
        return;
      }
      const now = this.host.ctx.currentTime;
      const baseStep = 60 / Math.max(55, this.bpm) / 4;
      const isHidden = typeof document !== 'undefined' && document.hidden;
      const activeLookahead = isHidden ? this.bgLookahead : this.lookahead;
      const maxSteps = isHidden ? 32 : 8;
      const stallLimit = isHidden ? 2.5 : 0.40;

      // Guard against extreme CPU stalls/sleep while tolerating normal background timer jitter!
      if (this.nextStepA < now - stallLimit || !Number.isFinite(this.nextStepA)) {
        this.nextStepA = now + 0.05;
      }
      if (this.nextStepB < now - stallLimit || !Number.isFinite(this.nextStepB)) {
        this.nextStepB = now + 0.05;
      }

      try {
        let guardA = 0;
        while (this.nextStepA < now + activeLookahead && guardA++ < maxSteps) {
          let durA = baseStep;
          if (this.elasticWarp > 0.01) {
            const wv = 0.14 * Math.sin(this.globalStep * 0.38);
            durA = baseStep * (1 + this.elasticWarp * wv);
          }
          this.scheduleMainStep(this.nextStepA, durA);
          this.nextStepA += durA;
          this.stepCountA++;
          this.advanceBarState(this.nextStepA);
        }

        let guardB = 0;
        while (this.nextStepB < now + activeLookahead && guardB++ < maxSteps) {
          const slipRatio = 1 + this.phaseSlip * 0.014;
          const durB = (baseStep * 2) / slipRatio;
          this.scheduleVoiceB(this.nextStepB, durB);
          this.nextStepB += durB;
          this.stepCountB++;
        }

        const diff = (((this.stepCountB * 2 - this.stepCountA) % 16) + 16) % 16;
        this.phaseDeg = (diff / 16) * 360;
      } catch (err) {
        console.warn('PHASE//FIELD scheduler recovered from error:', err);
        this.resyncClock();
      }
    }

    advanceBarState(nextDownbeatAt = null) {
      if (Math.abs(this.targetBpm - this.bpm) > 0.25) {
        this.bpm += (this.targetBpm - this.bpm) * 0.04;
        if (Math.abs(this.targetBpm - this.bpm) <= 0.3) this.bpm = Math.round(this.targetBpm);
      }

      this.stepInBar = (this.stepInBar + 1) % 16;
      this.globalStep++;
      if (this.stepInBar !== 0) return;

      this.globalBar++;
      const w = WORLDS[this.worldId] || WORLDS.autechre;
      if (this.locked) return;

      // Handle smooth velvet outro breath between songs
      if (this.inTransition) {
        this.transitionBarsLeft--;
        if (this.transitionBarsLeft <= 0) {
          this.inTransition = false;
          const nextId = this.pendingWorldId || this._nextWanderingWorld();
          this.pendingWorldId = null;
          this.barInWorld = 0;
          const nextW = WORLDS[nextId] || WORLDS.melancholy;
          // Each song lasts a natural ~95 to 135 seconds (1.6 - 2.25 minutes)
          this.driftBars = this._barsForDuration(nextW.bpm, 95 + Math.random() * 40);
          this.applyWorld(nextId, true, true, true, nextDownbeatAt);
        }
        return;
      }

      // Gentle autonomous analog tape breathing (filter warmth & wow drift slowly over minutes!)
      if (this.host.ready && this.globalBar % 2 === 0) {
        const wave = Math.sin(this.globalBar * 0.13);
        const toneDrift = Math.max(0.45, Math.min(1.25, w.tone + wave * 0.14));
        const wowDrift = Math.max(0.15, Math.min(0.85, w.wow + Math.cos(this.globalBar * 0.09) * 0.10));
        this.host.setTape(wowDrift, w.chorus, toneDrift);
      }

      // Every 16 bars, occasionally enter a 4-bar "solitary tone" isolation breath
      // (strips percussion & dense wash back so visuals sharpen into cold glassy isolation!)
      const mod16 = this.globalBar % 16;
      if (mod16 === 12 && Math.random() < 0.42) {
        this.isolationMode = true;
      } else if (mod16 === 0) {
        this.isolationMode = false;
      }

      this.barInChord++;
      if (this.barInChord >= w.chordBars) {
        this.barInChord = 0;
        this.chordIdx = (this.chordIdx + 1) % this.prog.length;
        this.buildChordTones();
        this.updatePadForChord(false, nextDownbeatAt);
        if (this.chordIdx === 0) {
          this.motif = RIBBON_MOTIFS[(RIBBON_MOTIFS.indexOf(this.motif) + 1) % RIBBON_MOTIFS.length];
          this.grooveIdx++;
          // Rotate secondary instrument color across cycles for long-form evolution!
          if (w.altVoices && w.altVoices.length && Math.random() < 0.65) {
            const alt = w.altVoices[Math.floor(Math.random() * w.altVoices.length)];
            this.host.setTrackMode(0, Math.random() < 0.4 ? alt.A : w.voices.A);
            this.host.setTrackMode(1, alt.B);
            this.counterMode = alt.counter;
            this.host.setTrackMode(5, this.counterMode);
          }
        }
        this.emitState();
      }

      this.barInWorld++;
      if (this.drift && this.barInWorld >= this.driftBars) {
        this.beginSongTransition(null, nextDownbeatAt);
      }
    }

    // Track 1: Contrasting Voice B (Rhodes EP / Muted Nylon Harp / Bowed Glass / Polysix)
    scheduleVoiceB(at, dur8th) {
      if (!this.cell.length || this.inTransition) return;
      const wId = this.worldId;
      const tBeat = (at - this.midiStartT) * (this.bpm / 60);
      const deg = this.motif[(this.stepCountB * 2) % 16];
      if (deg == null) return;
      const m = this.cell[deg % this.cell.length];
      const breath = 0.55 + 0.45 * Math.sin(this.stepCountB * 0.28);

      if (wId === 'blue_drive') {
        this.host.playInstrument(1, m, at, dur8th * 1.15, 0.58 * breath);
        this.logMidi('reichB', 1, m, tBeat, 0.5, 0.58 * breath);
      } else if (wId === 'idm' || wId === 'autechre') {
        if (this.stepCountB % 2 === 0 && Math.random() < 0.58) {
          this.host.playInstrument(1, m, at, dur8th * 0.90, 0.54 * breath);
          this.logMidi('reichB', 1, m, tBeat, 0.4, 0.54 * breath);
        }
      } else if (wId === 'melancholy' || wId === 'born' || wId === 'microsound') {
        if (this.stepCountB % 8 === 3 && Math.random() < 0.55) {
          const highM = m <= 58 ? m + 12 : m;
          this.host.playInstrument(1, highM, at, dur8th * 3.4, 0.34);
          this.logMidi('reichB', 1, highM, tBeat, 1.7, 0.34);
        }
      }
    }

    // Main Clock A
    scheduleMainStep(at, stepDur) {
      if (this.inTransition) return; // Let the previous song breathe out cleanly into reverb air!
      const wId = this.worldId;
      const node = this.prog[this.chordIdx] || { ch: { r: this.key.pc, q: 'add9' }, key: this.key };
      const ch = node.ch;
      const ivs = (this.H.QUAL[ch.q] || this.H.QUAL.add9).iv;
      const s = this.stepInBar;
      const bar8 = this.globalBar % 8; // 8-bar compositional evolution arc!
      const cycle = Math.floor(this.globalBar / 8);
      const step32 = (this.globalBar % 2) * 16 + s;
      const tBeat = (at - this.midiStartT) * (this.bpm / 60);
      const breath = 0.62 + 0.38 * Math.sin(this.globalStep * 0.16);

      // Bar-8 beat-4 dramatic Autechre "cut-silence" before bar 1 drops back in!
      const isCutSilence = (wId === 'autechre' || wId === 'idm') && bar8 === 7 && (s === 12 || s === 13);

      // ------------------------------------------------------------------
      // 1. TRACK 0: VOICE A (Juno Ribbon / Rhodes / Tape Flute / SH-101)
      // ------------------------------------------------------------------
      if (this.cell.length && !isCutSilence) {
        const deg = this.motif[s];
        if (wId === 'blue_drive') {
          if (deg != null) {
            const m = this.cell[deg % this.cell.length];
            this.host.playInstrument(0, m, at, stepDur * 2.2, 0.64 * breath);
            this.logMidi('reichA', 0, m, tBeat, 0.55, 0.64 * breath);
          }
        } else if (wId === 'melancholy' || wId === 'born') {
          if (s === 0 && this.globalBar % 2 === 0) {
            const m = this.cell[this.globalBar % this.cell.length];
            this.host.playInstrument(0, m, at, stepDur * 8.0, 0.58);
            this.logMidi('reichA', 0, m, tBeat, 2.0, 0.58);
          } else if (s === 10 && this.globalBar % 4 === 2) {
            const m = this.cell[(this.globalBar + 2) % this.cell.length];
            this.host.playInstrument(0, m, at, stepDur * 6.0, 0.50);
          }
        } else if (wId === 'autechre' || wId === 'idm') {
          if (deg != null && (s === 0 || s === 6 || s === 10 || s === 14)) {
            const m = this.cell[deg % this.cell.length];
            this.host.playInstrument(0, m, at, stepDur * 1.8, 0.60 * breath);
            this.logMidi('reichA', 0, m, tBeat, 0.45, 0.60 * breath);
          }
        } else if (wId === 'microsound') {
          if (s === 0 && this.globalBar % 2 === 0) {
            const m = this.cell[this.globalBar % this.cell.length];
            this.host.playInstrument(0, m, at, stepDur * 4.5, 0.48);
          }
        }
      }

      // ------------------------------------------------------------------
      // 2. EVOLVING COUNTER-INSTRUMENT (Softly floats in on Bars 5–8)
      //    Kept warm, quiet & mid-register so it NEVER barges over the mix!
      // ------------------------------------------------------------------
      if (this.cell.length && bar8 >= 4 && !isCutSilence) {
        const counterPitch = idx => {
          const base = this.cell[idx % this.cell.length];
          return base <= 56 ? base + 12 : base; // Never jump into harsh high octaves
        };
        if (s === 4 && bar8 % 2 === 0) {
          this.host.playInstrument(5, counterPitch(bar8 + 1), at, stepDur * 5.2, 0.34, this.counterMode);
        } else if (s === 12 && bar8 === 5) {
          this.host.playInstrument(5, counterPitch(bar8 + 2), at, stepDur * 4.0, 0.30, this.counterMode);
        } else if (s === 8 && bar8 === 7 && (wId === 'blue_drive' || wId === 'melancholy')) {
          this.host.playInstrument(5, counterPitch(0), at, stepDur * 6.0, 0.32, this.counterMode);
        }
      }

      // ------------------------------------------------------------------
      // 3. AUTECHRE 8-BAR EVOLVING MICRO-PERCUSSION + HIGHER SUBDIVISIONS!
      //    Core pocket + clicks, choke cuts, rubber blips, spring pings,
      //    brush scrapes, 32nd/64th/triplet stutter bursts & cut-silences!
      // ------------------------------------------------------------------
      const bank = GROOVE_BANK[wId];
      if (bank && bank.length && !this.isolationMode) {
        const pat = bank[(this.grooveIdx + (bar8 >= 4 ? 1 : 0)) % bank.length];
        const swing = (s % 2 === 1 && (wId === 'idm' || wId === 'autechre')) ? stepDur * 0.16 : 0;
        const dAt = at + swing;
        const vMap = [0, 0.44, 0.70, 0.94];

        if (!isCutSilence) {
          // Core kick/snare/hat pocket
          if (pat.kick[step32])  { this.host.analogKick(dAt, vMap[pat.kick[step32]], wId === 'born' ? 0.85 : 1.0, wId === 'born' ? 0.34 : 0.21); this.logMidi('perc', 9, 36, tBeat, 0.2, 0.85); }
          if (pat.snare[step32]) { this.host.analogSnare(dAt, vMap[pat.snare[step32]], false, 0.04); this.logMidi('perc', 9, 38, tBeat, 0.2, 0.82); }
          if (pat.ghost[step32]) { this.host.analogSnare(dAt, vMap[pat.ghost[step32]], true, -0.20); }
          if (pat.ohat[step32])  { this.host.analogHat(dAt, 0.46, true, 0.22); }
          else if (pat.hat[step32]) { this.host.analogHat(dAt, vMap[pat.hat[step32]] * 0.44, false, 0.18); }

          // Small micro-percussion layer (scales density & shifts timbre across the 8-bar arc!)
          const microCode = pat.micro ? pat.micro[step32] : 0;
          if (microCode > 0) {
            // Bars 1-2: sparse (45%), Bars 3-4: fuller (75%), Bars 5-8: full intricate detail (100%)
            const arcProb = bar8 < 2 ? 0.48 : (bar8 < 4 ? 0.78 : 1.0);
            if (Math.random() <= arcProb) {
              // Rotate small-perc timbres gently across 8-bar composition cycles!
              const shifted = ((microCode - 1 + (cycle % 3)) % 5) + 1;
              const pan = ((step32 * 7 + bar8 * 3) % 9 - 4) * 0.19; // Crisp stereo dance!
              const mv = 0.42 + ((step32 * 5) % 4) * 0.09;
              if (shifted === 1)      this.host.zeroClick(dAt, mv, pan, 2600 + (step32 % 5) * 650);
              else if (shifted === 2) this.host.chokeCut(dAt, mv, pan, 1600 + (step32 % 6) * 520, 0.012 + (bar8 % 3) * 0.005);
              else if (shifted === 3) this.host.rubberBlip(dAt, mv, pan, 420 + (step32 % 5) * 95);
              else if (shifted === 4) this.host.springPing(dAt, mv * 0.9, pan, 1150 + (step32 % 6) * 190);
              else if (shifted === 5) this.host.brushScrape(dAt, mv, pan);
            }
          }

          // HIGHER SUBDIVISIONS (32nd-note / triplet micro-flams & cuts on bars 3–7!)
          if (bar8 >= 2 && (wId === 'autechre' || wId === 'idm' || wId === 'microsound')) {
            // Bar 4 turnaround: crisp 32nd-note 4-hit micro-cut sweep across stereo!
            if (bar8 === 3 && s === 14) {
              const kind = STUTTER_KINDS[(cycle + 0) % STUTTER_KINDS.length];
              this.host.stutterBurst(dAt, stepDur * 2, 4, kind, -0.6, 0.6, 0.60);
            }
            // Bar 5–6 mid-phrase triplet ornament (3 micro-hits inside 1 step!)
            else if ((bar8 === 4 || bar8 === 5) && (s === 7 || s === 11) && Math.random() < 0.65) {
              const kind = STUTTER_KINDS[(cycle + bar8) % STUTTER_KINDS.length];
              this.host.stutterBurst(dAt, stepDur, 3, kind, 0.45, -0.45, 0.52);
            }
            // Bar 7 pre-turnaround: double-time 32nd click/cut skip on step 15!
            else if (bar8 === 6 && s === 15) {
              this.host.stutterBurst(dAt, stepDur, 3, 'click', -0.4, 0.5, 0.55);
            }
          }
        }

        // Bar 8 step 14 (right after the 2-step cut-silence!): 64th-note 6-hit stereo launch into Bar 1!
        if (bar8 === 7 && s === 14 && (wId === 'autechre' || wId === 'idm')) {
          const kind = STUTTER_KINDS[(cycle + 2) % STUTTER_KINDS.length];
          this.host.stutterBurst(dAt, stepDur * 2, 6, kind, -0.75, 0.75, 0.68);
        }
      }

      // ------------------------------------------------------------------
      // 4. TRACK 3: WARM ANALOG SUB FLOOR (Deep sub octave, long plush sustain)
      // ------------------------------------------------------------------
      const subMidi = 36 + this.H.mod12(ch.b ?? ch.r);
      if (!isCutSilence && s === 0 && (this.globalBar % 2 === 0 || wId === 'autechre' || wId === 'idm')) {
        // Always long and smooth — playSubBass wraps pitch strictly into MIDI 30..42 (46Hz-92Hz)
        // and compensates upper-sub gain so nothing pops out harshly on a subwoofer!
        const subDur = Math.max(1.8, stepDur * 10.0);
        this.host.playSubBass(subMidi, at, subDur, 0.74);
        this.logMidi('sub', 2, subMidi, tBeat, 2.0, 0.74);
      }

      // ------------------------------------------------------------------
      // 5. TRACK 5: DELICATE MICROSOUND & CASSETTE DUST
      // ------------------------------------------------------------------
      if (this.microDensity > 0.02 && !isCutSilence) {
        if (this.activeGrid && wId === 'microsound') {
          const step64 = (this.globalBar % 4) * 16 + s;
          const winStart = (step64 * 0.25) % this.activeGrid.beats;
          const winEnd = winStart + 0.25;
          let count = 0;
          for (let i = 0; i < this.activeGrid.events.length && count < 2; i++) {
            const [bs, bd, vel, band, vIdx] = this.activeGrid.events[i];
            if (bs >= winStart && bs < winEnd && Math.random() < this.microDensity) {
              const evAt = at + ((bs - winStart) / 0.25) * stepDur;
              const pan = ((vIdx % 4) - 1.5) * 0.55;
              if (vIdx === 0) this.host.tapeClick(evAt, pan, vel * 0.65, 2200 + band * 140);
              else if (vIdx === 1) {
                const pc = this.H.mod12(ch.r + ivs[band % ivs.length]);
                this.host.sineGrain(evAt, midiToHz(72 + pc), Math.min(0.22, bd * 0.28), pan, vel * 0.52);
              } else {
                this.host.dustBurst(evAt, pan, vel * 0.62, 2800 + band * 120);
              }
              count++;
            }
          }
        } else if (Math.random() < this.microDensity * 0.22) {
          const pan = (Math.random() * 2 - 1) * 0.72;
          if (Math.random() < 0.5) this.host.dustBurst(at, pan, 0.28, 2600 + Math.random() * 1800);
          else {
            const pc = this.H.mod12(ch.r + ivs[Math.floor(Math.random() * ivs.length)]);
            this.host.sineGrain(at, midiToHz(72 + pc), 0.14 + Math.random() * 0.16, pan, 0.26);
          }
        }
      }

      if (this.onEvent && s % 2 === 0) {
        const delayMs = Math.max(0, (at - this.host.ctx.currentTime) * 1000);
        setTimeout(() => {
          if (this.playing && this.onEvent) this.onEvent(this);
        }, delayMs);
      }
    }

    logMidi(key, ch, note, t, dur, vel) {
      const arr = this.midiLog[key];
      if (!arr) return;
      if (arr.length > 1000) arr.splice(0, 350);
      const v = Math.max(1, Math.min(127, Math.round(vel * 127)));
      arr.push({ t: Math.max(0, t), k: 1, m: [0x90 | ch, note, v] });
      arr.push({ t: Math.max(0, t + dur), k: 0, m: [0x80 | ch, note, 0] });
    }

    exportMidi() {
      const tracks = [
        { name: 'Voice A',     evs: [...this.midiLog.reichA] },
        { name: 'Voice B',     evs: [...this.midiLog.reichB] },
        { name: 'Micro Perc',  evs: [...this.midiLog.perc] },
        { name: 'Warm Sub',    evs: [...this.midiLog.sub] },
      ];
      return this.H.exportMidiTracks(tracks, Math.round(this.bpm));
    }

    emitState() {
      if (this.onStateChange) this.onStateChange(this);
    }
  }

  PhaseFieldComposer.WORLDS = WORLDS;
  window.PhaseFieldComposer = PhaseFieldComposer;
})();
