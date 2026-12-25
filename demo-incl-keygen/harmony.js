// ============================================================================
// KEYGEN//SID — Harmony & Progression Engine
// Adapted & expanded from Strung Along (strung_along/src/chordgrid.src.html)
// with dedicated Keygen / Cracktro / C64 SID harmonic styles + MIDI export.
// ============================================================================
(() => {
  'use strict';

  const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT  = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const mod12 = n => ((n % 12) + 12) % 12;

  const QUAL = {
    '':       { iv: [0, 4, 7] },
    'm':      { iv: [0, 3, 7] },
    '5':      { iv: [0, 7, 12] },
    '7':      { iv: [0, 4, 7, 10] },
    'm7':     { iv: [0, 3, 7, 10] },
    'maj7':   { iv: [0, 4, 7, 11] },
    '6':      { iv: [0, 4, 7, 9] },
    'm6':     { iv: [0, 3, 7, 9] },
    'add9':   { iv: [0, 4, 7, 14] },
    'madd9':  { iv: [0, 3, 7, 14] },
    'maj9':   { iv: [0, 4, 7, 11, 14] },
    'm9':     { iv: [0, 3, 7, 10, 14] },
    '9':      { iv: [0, 4, 7, 10, 14] },
    '7b9':    { iv: [0, 4, 7, 10, 13] },
    'sus2':   { iv: [0, 2, 7] },
    'sus4':   { iv: [0, 5, 7] },
    '7sus4':  { iv: [0, 5, 7, 10] },
    'dim':    { iv: [0, 3, 6] },
    'dim7':   { iv: [0, 3, 6, 9] },
    'm7b5':   { iv: [0, 3, 6, 10] },
    'aug':    { iv: [0, 4, 8] },
  };

  const DOM = new Set(['7', '9', '7b9', '7sus4']);
  const FAM = q => q === 'm7b5' ? 'hdim' : q.startsWith('dim') ? 'dim' : q === 'aug' ? 'aug' : DOM.has(q) ? 'dom' : /^m(?!aj)/.test(q) ? 'min' : 'maj';
  const flatKey = (pc, minor) => (minor ? [2, 7, 0, 5, 10, 3] : [5, 10, 3, 8, 1, 6]).includes(pc);
  const spell = k => flatKey(k.pc, k.minor) ? FLAT : SHARP;
  const MAJ_SC = [0, 2, 4, 5, 7, 9, 11];
  const MIN_SC = [0, 2, 3, 5, 7, 8, 10];
  const MAJ_Q  = ['', 'm', 'm', '', '7', 'm', 'm7b5'];
  const MIN_Q  = ['m', 'm7b5', '', 'm', '7', '', ''];
  const ROMAN  = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

  const scale = k => (k.minor ? MIN_SC : MAJ_SC).map(i => mod12(k.pc + i));
  const tones = ch => {
    const ivs = (QUAL[ch.q] || QUAL['']).iv;
    const t = new Set(ivs.map(i => mod12(ch.r + i)));
    if (ch.b != null) t.add(mod12(ch.b));
    return t;
  };
  const sameCh = (a, b) => a.r === b.r && a.q === b.q && (a.b ?? -1) === (b.b ?? -1);
  const nameIn = (ch, k) => {
    const sp = spell(k);
    const root = sp[mod12(ch.r)];
    const bass = ch.b != null && mod12(ch.b) !== mod12(ch.r) ? '/' + sp[mod12(ch.b)] : '';
    return root + ch.q + bass;
  };
  const keyName = k => `${spell(k)[k.pc]} ${k.minor ? 'min' : 'maj'}`;

  // Keygen / Cracktro / C64 SID styles + favorite Strung Along styles
  const STYLES = {
    cracktro: {
      name: 'Cracktro Minor',
      desc: 'Classic C64 minor anthems: i-VI-III-VII, harmonic minor V7, heroic bVI lifts',
      defaultMinor: true,
      c: { tonic: 'm', maj: '', min: 'm', dom: '7', domMin: '7' },
      w: { fifth: 2.6, home: 2.4, step: 2.8, third: 2.4, borrow: 2.2, sec: 1.8, deceptive: 2.0, walk: 2.0, pedal: 1.6, mod: 1.2, mediant: 1.2, iiV: 0.8, pdim: 1.2, sus: 1.0 },
      templates: [
        [[0,'m'], [8,''], [3,''], [10,'']],          // i - VI - III - VII (ultimate keygen anthem)
        [[0,'m'], [10,''], [8,''], [7,'7']],         // i - VII - VI - V7 (Andalusian cracktro)
        [[0,'m'], [5,'m'], [10,''], [3,'']],         // i - iv - VII - III
        [[0,'m'], [8,''], [5,'m'], [7,'7']],         // i - VI - iv - V7
        [[0,'m'], [3,''], [10,''], [5,'m']],         // i - III - VII - iv
        [[0,'m'], [7,'m'], [8,''], [10,'']],         // i - v - VI - VII
      ]
    },
    eurokeygen: {
      name: 'Euro-Keygen Anthem',
      desc: 'Uplifting 90s Euro-chip hooks: bright major/minor lifts, pumping octave bass, key shifts',
      defaultMinor: false,
      c: { tonic: '', maj: '', min: 'm', dom: '7', domMin: '7' },
      w: { fifth: 2.8, home: 2.2, step: 2.4, third: 2.6, borrow: 1.8, sec: 2.0, deceptive: 2.2, sus: 1.8, mod: 2.0, walk: 1.6, pedal: 1.4, iiV: 1.2 },
      templates: [
        [[0,''], [7,''], [9,'m'], [5,'']],           // I - V - vi - IV
        [[9,'m'], [5,''], [0,''], [7,'']],           // vi - IV - I - V
        [[0,''], [9,'m'], [5,''], [7,'']],           // I - vi - IV - V
        [[0,''], [5,''], [9,'m'], [7,'']],           // I - IV - vi - V
        [[5,''], [7,''], [9,'m'], [0,'']],           // IV - V - vi - I
      ]
    },
    baroque: {
      name: 'Baroque Minor SID',
      desc: 'Dramatic C64 minor counterpoint: descending basslines, secondary V7s, dim7 turns',
      defaultMinor: true,
      c: { tonic: 'm', maj: '', min: 'm', dom: '7', domMin: '7b9' },
      w: { fifth: 2.8, home: 2.0, sec: 2.8, pdim: 2.6, walk: 3.0, deceptive: 2.4, borrow: 2.4, step: 2.0, third: 2.2, mediant: 1.6, mod: 1.6, pedal: 1.4 },
      templates: [
        [[0,'m'], [0,'m',10], [8,''], [7,'7']],      // i - i/b7 - VI - V7
        [[0,'m'], [5,'m'], [10,''], [3,''], [8,''], [2,'m7b5'], [7,'7'], [0,'m']], // Baroque circle of 5ths
        [[0,'m'], [7,'7'], [8,''], [4,'dim7']],      // Dramatic dim7 climb
      ]
    },
    c64acid: {
      name: 'C64 Demo Acid',
      desc: 'Hypnotic pedal-point SID basslines, Phrygian bII tension, chromatic side-steps and resonant sweeps',
      defaultMinor: true,
      c: { tonic: 'm', maj: '', min: 'm', dom: '7sus4', domMin: '7b9' },
      w: { pedal: 3.0, step: 2.6, borrow: 2.8, sidestep: 2.4, mediant: 2.0, sus: 2.0, home: 2.2, fifth: 1.2, mod: 1.2 },
      templates: [
        [[0,'m'], [1,''], [0,'m'], [10,'']],         // Phrygian i - bII - i - bVII
        [[0,'m'], [0,'m'], [8,''], [1,'']],          // Dark acid pedal
        [[0,'m'], [3,''], [1,''], [7,'7']],          // Tension lift
      ]
    },
    citypop_chip: {
      name: 'Chiptune City Pop',
      desc: 'Strung Along City Pop meets 8-bit SID: lush maj9/m7 arpeggios, ii–V turnarounds, Japanese arcade shimmer',
      defaultMinor: false,
      c: { tonic: 'maj7', maj: 'maj7', min: 'm7', dom: '9', domMin: '7' },
      w: { fifth: 2.6, home: 1.8, iiV: 3.0, sec: 2.6, deceptive: 2.0, borrow: 2.0, step: 1.6, third: 1.6, sus: 2.2, mod: 2.0 },
      templates: [
        [[5,'maj7'], [7,'9'], [4,'m7'], [9,'m7']],   // IVmaj7 - V9 - iii7 - vi7 (Royal Road!)
        [[2,'m7'], [7,'9'], [0,'maj7'], [9,'m7']],   // ii7 - V9 - Imaj7 - vi7
        [[5,'maj7'], [4,'7'], [9,'m7'], [7,'m7']],   // IV - III7 - vi - v7
      ]
    },
    keygen_jazz: {
      name: 'Keygen Fusion / Jazz',
      desc: 'Strung Along Jazz-Fusion engine at 140 BPM: tritone subs, chromatic mediants, rapid 9th/m7b5 arps',
      defaultMinor: false,
      c: { tonic: 'maj7', maj: 'maj7', min: 'm9', dom: '9', domMin: '7b9' },
      w: { fifth: 2.6, iiV: 2.8, trit: 2.6, sec: 2.4, borrow: 2.0, mediant: 2.2, sidestep: 1.6, deceptive: 1.8, mod: 1.6 },
      templates: [
        [[2,'m9'], [7,'9'], [0,'maj7'], [9,'7']],
        [[0,'maj7'], [8,'maj7'], [5,'m7'], [10,'9']],
      ]
    },
  };

  function dia(k, pc) {
    const d = scale(k).indexOf(mod12(pc));
    return d < 0 ? null : { d, fam: FAM((k.minor ? MIN_Q : MAJ_Q)[d]) };
  }

  function colour(styleId, r, fam, tonic) {
    const c = (STYLES[styleId] || STYLES.cracktro).c;
    const q = fam === 'hdim' ? 'm7b5' : fam === 'dim' ? 'dim7' : tonic ? (c[fam === 'maj' ? 'tonic' : 'min'] ?? c[fam]) : (c[fam] ?? '');
    return { r: mod12(r), q };
  }

  function diaChord(styleId, k, pc) {
    const d = dia(k, pc);
    if (!d) return null;
    let fam = d.fam;
    if (fam === 'dom' && dia(k, pc + 5)?.fam === 'min') fam = 'domMin';
    return colour(styleId, pc, fam, d.d === 0);
  }

  function roman(k, pc) {
    const d = dia(k, pc);
    if (!d) return spell(k)[mod12(pc)];
    const n = ROMAN[d.d];
    return ['min', 'hdim', 'dim'].includes(d.fam) ? n.toLowerCase() : n;
  }

  // Strung Along's weighted harmonic suggestion engine, streamlined for real-time generation
  function suggestNext(node, styleId) {
    const X = node.ch;
    const k = node.key;
    const st = STYLES[styleId] || STYLES.cracktro;
    const W = st.w;
    const fx = FAM(X.q);
    const maj = !k.minor;
    const I = k.pc;
    const S = scale(k);
    const si = S.indexOf(X.r);
    const raw = [];
    const add = (tech, ch, key = k) => {
      if (ch && W[tech] && !sameCh(ch, X)) raw.push({ ch, tech, key, w: W[tech] });
    };
    const dch = (pc, fam = 'maj') => diaChord(styleId, k, pc) || colour(styleId, pc, fam);

    // Down a 5th
    add('fifth', diaChord(styleId, k, X.r + 5) || colour(styleId, X.r + 5, 'dom'));
    // Home
    if (X.r !== I) add('home', colour(styleId, I, maj ? 'maj' : 'min', true));
    // Stepwise & thirds
    if (si >= 0) {
      add('step', diaChord(styleId, k, S[(si + 1) % 7]));
      add('step', diaChord(styleId, k, S[(si + 6) % 7]));
      add('third', diaChord(styleId, k, S[(si + 5) % 7]));
      add('third', diaChord(styleId, k, S[(si + 2) % 7]));
    }
    // Secondary dominant / V7
    if (fx === 'dom') {
      const T = mod12(X.r + 5);
      add('fifth', dch(T, dia(k, T)?.fam || 'maj'));
      add('deceptive', maj ? dch(T + 9, 'min') : dch(T + 8, 'maj'));
      add('trit', colour(X.r + 6, 'dom'));
    } else {
      add('sec', colour(styleId, I + 7, maj ? 'dom' : 'domMin'));
    }
    // Borrowed chords
    const BOR = maj
      ? [[5, 'min'], [8, 'maj'], [10, 'maj'], [3, 'maj']]
      : [[1, 'maj'], [5, 'maj'], [0, 'maj']];
    for (const [o, f] of BOR) add('borrow', colour(styleId, I + o, f));

    // Chromatic mediant & side-step
    add('mediant', colour(styleId, X.r + 4, maj ? 'maj' : 'min'));
    add('mediant', colour(styleId, X.r + 8, 'maj'));
    add('sidestep', { r: mod12(X.r + 1), q: X.q });
    add('pdim', colour(styleId, X.r + 1, 'dim'));
    add('sus', { r: mod12(I + 7), q: '7sus4' });
    add('pedal', { ...(diaChord(styleId, k, X.r + 5) || dch(I + 5)), b: I });

    // Key modulation candidates
    const nkUp2 = { pc: mod12(I + 2), minor: k.minor };
    const nkUp3 = { pc: mod12(I + 3), minor: k.minor };
    add('mod', colour(styleId, nkUp2.pc, k.minor ? 'min' : 'maj', true), nkUp2);
    add('mod', colour(styleId, nkUp3.pc, k.minor ? 'min' : 'maj', true), nkUp3);

    // Deduplicate
    const seen = [];
    const out = [];
    for (const o of raw) {
      if (seen.some(s => sameCh(s, o.ch))) continue;
      seen.push(o.ch);
      out.push(o);
    }
    return out;
  }

  // Generate a 4-bar or 8-bar progression using templates OR Strung Along Markov walks
  function generateProgression(key, styleId, bars = 4, useMarkov = false) {
    const st = STYLES[styleId] || STYLES.cracktro;
    if (!useMarkov && st.templates && st.templates.length && Math.random() < 0.65) {
      const tpl = st.templates[Math.floor(Math.random() * st.templates.length)];
      const prog = [];
      for (let i = 0; i < bars; i++) {
        const [off, q, bOff] = tpl[i % tpl.length];
        const ch = { r: mod12(key.pc + off), q };
        if (bOff != null) ch.b = mod12(key.pc + bOff);
        prog.push({ ch, key: { ...key }, tech: i === 0 ? 'home' : 'tpl' });
      }
      return prog;
    }

    // Markov walk through Strung Along's suggestNext()
    const prog = [{ ch: colour(styleId, key.pc, key.minor ? 'min' : 'maj', true), key: { ...key }, tech: 'home' }];
    let curKey = { ...key };
    for (let i = 1; i < bars; i++) {
      const opts = suggestNext(prog[i - 1], styleId).filter(o => o.tech !== 'mod' || i === bars - 1);
      if (!opts.length) {
        prog.push({ ch: prog[0].ch, key: curKey, tech: 'home' });
        continue;
      }
      // On last bar, prefer dominant / turnaround back to tonic
      const weighted = opts.map(o => {
        let w = o.w;
        if (i === bars - 1 && (mod12(o.ch.r - curKey.pc) === 7 || mod12(o.ch.r - curKey.pc) === 10)) w *= 2.4;
        return { o, w };
      });
      const sum = weighted.reduce((s, x) => s + x.w, 0);
      let r = Math.random() * sum;
      let pick = weighted[0].o;
      for (const x of weighted) { r -= x.w; if (r <= 0) { pick = x.o; break; } }
      curKey = { ...pick.key };
      prog.push({ ch: pick.ch, key: curKey, tech: pick.tech });
    }
    return prog;
  }

  // Multi-track Standard MIDI File (SMF Format 1) exporter adapted from Strung Along
  function exportMidiTracks(tracks, bpm) {
    const TPQ = 480;
    const vlq = n => { const b = [n & 127]; while (n >>= 7) b.push((n & 127) | 128); return b.reverse(); };
    const u32 = n => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
    const u16 = n => [(n >> 8) & 255, n & 255];
    const chunk = (id, b) => [...[...id].map(c => c.charCodeAt(0)), ...u32(b.length), ...b];
    const us = Math.round(6e7 / bpm);

    const makeTrack = (name, evs, meta = []) => {
      evs.sort((a, b) => a.t - b.t || a.k - b.k);
      const nb = [...name].map(c => c.charCodeAt(0));
      const b = [0, 0xFF, 0x03, ...vlq(nb.length), ...nb, ...meta];
      let last = 0;
      for (const e of evs) {
        const dt = Math.max(0, Math.round(e.t * TPQ) - last);
        last += dt;
        b.push(...vlq(dt), ...e.m);
      }
      b.push(0, 0xFF, 0x2F, 0);
      return chunk('MTrk', b);
    };

    const tempoMeta = [0, 0xFF, 0x51, 3, us >> 16, (us >> 8) & 255, us & 255, 0, 0xFF, 0x58, 4, 4, 2, 24, 8];
    const smf = [
      ...chunk('MThd', [...u16(1), ...u16(tracks.length), ...u16(TPQ)]),
    ];
    tracks.forEach((tr, idx) => {
      smf.push(...makeTrack(tr.name, tr.evs, idx === 0 ? tempoMeta : []));
    });
    return new Blob([new Uint8Array(smf)], { type: 'audio/midi' });
  }

  window.KeygenHarmony = {
    SHARP, FLAT, QUAL, STYLES, mod12, scale, tones, sameCh, nameIn, keyName, roman,
    suggestNext, generateProgression, exportMidiTracks,
  };
})();
