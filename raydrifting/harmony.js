// ============================================================================
// PHASE//FIELD — Minimalist, Impressionist, Modal & Post-Tonal Harmony Engine
// Adapted from Strung Along (strung_along/src/chordgrid.src.html) specifically
// for Steve Reich phasing, Autechre post-tonal shifts, and ambient drift.
// ============================================================================
(() => {
  'use strict';

  const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT  = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const mod12 = n => ((n % 12) + 12) % 12;

  const QUAL = {
    '':        { iv: [0, 4, 7] },
    'm':       { iv: [0, 3, 7] },
    'add9':    { iv: [0, 4, 7, 14] },
    'madd9':   { iv: [0, 3, 7, 14] },
    'sus2':    { iv: [0, 2, 7] },
    'sus4':    { iv: [0, 5, 7] },
    '7sus4':   { iv: [0, 5, 7, 10] },
    '9sus4':   { iv: [0, 5, 7, 10, 14] },
    'maj7':    { iv: [0, 4, 7, 11] },
    'maj9':    { iv: [0, 4, 7, 11, 14] },
    'maj7#11': { iv: [0, 4, 7, 11, 18] },
    'm7':      { iv: [0, 3, 7, 10] },
    'm9':      { iv: [0, 3, 7, 10, 14] },
    'm11':     { iv: [0, 3, 7, 10, 14, 17] },
    'mMaj7':   { iv: [0, 3, 7, 11] },
    '69':      { iv: [0, 4, 7, 9, 14] },
    '7':       { iv: [0, 4, 7, 10] },
    '7b9':     { iv: [0, 4, 7, 10, 13] },
    '7#11':    { iv: [0, 4, 7, 10, 18] },
    'm7b5':    { iv: [0, 3, 6, 10] },
    'dim7':    { iv: [0, 3, 6, 9] },
    'quartal': { iv: [0, 5, 10, 15] }, // Hindemith / Autechre / McCoy quartal stack
  };

  const DOM = new Set(['7', '7b9', '7#11', '7sus4', '9sus4']);
  const FAM = q => q === 'm7b5' ? 'hdim' : q.startsWith('dim') ? 'dim' : DOM.has(q) ? 'dom' : /^m(?!aj)/.test(q) ? 'min' : 'maj';
  const flatKey = (pc, minor) => (minor ? [2, 7, 0, 5, 10, 3] : [5, 10, 3, 8, 1, 6]).includes(pc);
  const spell = k => flatKey(k.pc, k.minor) ? FLAT : SHARP;
  const MAJ_SC = [0, 2, 4, 5, 7, 9, 11];
  const MIN_SC = [0, 2, 3, 5, 7, 8, 10];
  const MAJ_Q  = ['maj7', 'm7', 'm7', 'maj7', '7', 'm7', 'm7b5'];
  const MIN_Q  = ['m7', 'm7b5', 'maj7', 'm7', '7', 'maj7', '7'];
  const ROMAN  = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

  const scale = k => (k.minor ? MIN_SC : MAJ_SC).map(i => mod12(k.pc + i));
  const sameCh = (a, b) => a.r === b.r && a.q === b.q && (a.b ?? -1) === (b.b ?? -1);
  const nameIn = (ch, k) => {
    const sp = spell(k);
    const root = sp[mod12(ch.r)];
    const bass = ch.b != null && mod12(ch.b) !== mod12(ch.r) ? '/' + sp[mod12(ch.b)] : '';
    return root + ch.q + bass;
  };
  const keyName = k => `${spell(k)[k.pc]} ${k.minor ? 'min' : 'maj'}`;

  // Curated specifically for The Fall Into Time / Rifts / Reich / Eno / warm Autechre:
  // Lush add9, sus2, maj7, maj9, m9, m11, quartal & bittersweet modal shifts
  // (zero harsh dim7, 7b9, m7b5, or clashing random chromatic semitone jumps!)
  const STYLES = {
    minimal: {
      name: 'Minimalist (Reich / Blue Drive)',
      desc: 'Gradual stepwise change, pedal points, sus2/add9 interlocking cells',
      defaultMinor: false,
      c: { tonic: 'add9', maj: 'maj9', min: 'm9', dom: '9sus4', domMin: '7sus4' },
      w: { step: 3.0, third: 2.8, pedal: 3.0, home: 2.6, sus: 2.2, plane: 1.4, borrow: 1.2, fifth: 1.2 },
      templates: [
        [[0,'add9'], [9,'m9'], [5,'maj9'], [7,'9sus4']],
        [[0,'sus2'], [2,'m9'], [5,'maj7'], [0,'sus2']],
        [[9,'m9'], [5,'maj9'], [0,'add9'], [4,'m7']],
        [[0,'add9'], [4,'m7'], [5,'maj9'], [7,'sus2']],
        [[0,'maj9'], [7,'add9'], [9,'m9'], [5,'maj9']],
      ],
    },
    impress: {
      name: 'Kosmische / Fall Into Time',
      desc: 'Luminous maj9/m9 planing, bittersweet chromatic mediants & floating stillness',
      defaultMinor: false,
      c: { tonic: 'maj9', maj: 'maj9', min: 'm9', dom: '9sus4', domMin: 'm9' },
      w: { step: 2.4, third: 2.6, plane: 2.2, pedal: 2.6, mediant: 2.2, sus: 2.0, home: 1.8 },
      templates: [
        [[0,'maj9'], [4,'m9'], [9,'m9'], [5,'maj9']],
        [[0,'maj9'], [2,'m9'], [10,'maj9'], [5,'maj9']],
        [[0,'maj9'], [8,'maj9'], [5,'maj9'], [7,'9sus4']], // Dreamy Fall Into Time I -> bVI -> IV -> Vsus
        [[9,'m9'], [7,'sus2'], [5,'maj9'], [4,'m9']],
        [[0,'sus2'], [5,'maj9'], [9,'m9'], [7,'add9']],
      ],
    },
    modal: {
      name: 'Modal / Dorian (Amber / Incunabula)',
      desc: 'Hypnotic Dorian & Aeolian colours, m9/m11, quartal stacks, prolonged centres',
      defaultMinor: true,
      c: { tonic: 'm9', maj: 'maj9', min: 'm9', dom: '9sus4', domMin: '7sus4' },
      w: { pedal: 3.0, sus: 2.8, step: 2.8, third: 2.4, plane: 2.0, home: 2.4, fifth: 1.4 },
      templates: [
        [[0,'m9'], [2,'m11'], [5,'maj9'], [0,'m9']],
        [[0,'m9'], [10,'add9'], [5,'m9'], [7,'9sus4']],
        [[0,'m11'], [8,'maj9'], [10,'sus2'], [5,'m9']],
        [[0,'quartal'], [10,'quartal'], [5,'m9'], [7,'9sus4']],
        [[0,'m9'], [3,'maj9'], [10,'sus2'], [5,'m9']],
      ],
    },
    posttonal: {
      name: 'Open Quartal / Glassy Ambient',
      desc: 'Suspended quartal stacks, open sus2/m11 harmonies, cool digital stillness',
      defaultMinor: true,
      c: { tonic: 'quartal', maj: 'sus2', min: 'm11', dom: '9sus4', domMin: '7sus4' },
      w: { pedal: 2.8, plane: 2.6, sus: 2.6, step: 2.2, third: 2.0, home: 2.0 },
      templates: [
        [[0,'quartal'], [5,'quartal'], [10,'sus2'], [7,'9sus4']],
        [[0,'m11'], [10,'maj9'], [3,'add9'], [5,'m9']],
        [[0,'sus2'], [2,'m11'], [7,'quartal'], [5,'maj9']],
        [[0,'m9'], [7,'m9'], [8,'maj9'], [10,'sus2']],
      ],
    },
    noir: {
      name: 'Nocturnal / Aeolian Drift',
      desc: 'Deep minor ninths, dark submediant swells, melancholic late-night stillness',
      defaultMinor: true,
      c: { tonic: 'm9', maj: 'maj7', min: 'm9', dom: '7sus4', domMin: 'm9' },
      w: { step: 2.8, third: 2.6, pedal: 2.6, sus: 2.2, mediant: 1.8, home: 2.4 },
      templates: [
        [[0,'m9'], [8,'maj7'], [5,'m9'], [7,'7sus4']],
        [[0,'m9'], [10,'add9'], [8,'maj9'], [5,'m9']],
        [[0,'m9'], [5,'m9'], [8,'maj7'], [10,'sus2']],
        [[0,'m11'], [3,'maj9'], [8,'maj7'], [7,'9sus4']],
      ],
    },
    renaiss: {
      name: 'Polyphonic / Open 5ths',
      desc: 'Pure triads & sus2 moving by step and third, luminous modal voice-leading',
      defaultMinor: true,
      c: { tonic: 'm', maj: '', min: 'm', dom: 'sus4', domMin: 'm' },
      w: { step: 3.0, third: 2.6, fifth: 2.4, home: 2.2, sus: 1.8 },
      templates: [
        [[0,'m'], [10,''], [8,''], [7,'sus4']],
        [[0,'m'], [3,''], [10,''], [5,'m']],
      ],
    },
  };

  function dia(k, pc) {
    const d = scale(k).indexOf(mod12(pc));
    return d < 0 ? null : { d, fam: FAM((k.minor ? MIN_Q : MAJ_Q)[d]) };
  }

  function colour(styleId, r, fam, tonic) {
    const c = (STYLES[styleId] || STYLES.minimal).c;
    // Map diminished / half-diminished degrees to lush suspended / modal voicings
    // so ambient/kosmische progressions never hit jarring jazz m7b5 or dim7 chords!
    const q = (fam === 'hdim' || fam === 'dim')
      ? (c.dom || '9sus4')
      : tonic
        ? (c[fam === 'maj' ? 'tonic' : 'min'] ?? c[fam])
        : (c[fam] ?? '');
    return { r: mod12(r), q: QUAL[q] ? q : 'sus2' };
  }

  function diaChord(styleId, k, pc) {
    const d = dia(k, pc);
    if (!d) return null;
    return colour(styleId, pc, d.fam, d.d === 0);
  }

  function roman(k, pc) {
    const d = dia(k, pc);
    if (!d) return spell(k)[mod12(pc)];
    const n = ROMAN[d.d];
    return ['min', 'hdim', 'dim'].includes(d.fam) ? n.toLowerCase() : n;
  }

  function suggestNext(node, styleId) {
    const X = node.ch;
    const k = node.key;
    const st = STYLES[styleId] || STYLES.minimal;
    const W = st.w;
    const maj = !k.minor;
    const I = k.pc;
    const S = scale(k);
    const si = S.indexOf(X.r);
    const raw = [];
    const add = (tech, ch, key = k) => {
      if (ch && W[tech] && !sameCh(ch, X)) raw.push({ ch, tech, key, w: W[tech] });
    };

    add('fifth', diaChord(styleId, k, X.r + 5) || colour(styleId, X.r + 5, 'maj'));
    if (X.r !== I) add('home', colour(styleId, I, maj ? 'maj' : 'min', true));
    if (si >= 0) {
      add('step', diaChord(styleId, k, S[(si + 1) % 7]));
      add('step', diaChord(styleId, k, S[(si + 6) % 7]));
      add('third', diaChord(styleId, k, S[(si + 5) % 7]));
      add('third', diaChord(styleId, k, S[(si + 2) % 7]));
    }
    add('plane', { r: mod12(X.r + 2), q: X.q });
    add('plane', { r: mod12(X.r + 10), q: X.q });
    add('sidestep', { r: mod12(X.r + 1), q: X.q });
    add('sidestep', { r: mod12(X.r + 11), q: X.q });
    add('mediant', colour(styleId, X.r + 4, 'maj'));
    add('mediant', colour(styleId, X.r + 8, 'maj'));
    add('mediant', colour(styleId, X.r + 3, 'min'));
    add('sus', { r: mod12(I + 7), q: '9sus4' });
    add('pedal', { ...(diaChord(styleId, k, X.r + 5) || colour(styleId, I + 5, 'maj')), b: I });
    add('pdim', { r: mod12(X.r + 1), q: 'dim7' });
    add('borrow', colour(styleId, I + (maj ? 8 : 1), 'maj'));
    add('borrow', colour(styleId, I + (maj ? 5 : 5), maj ? 'min' : 'maj'));

    const nk = { pc: mod12(I + 2), minor: k.minor };
    add('mod', colour(styleId, nk.pc, k.minor ? 'min' : 'maj', true), nk);

    const seen = [], out = [];
    for (const o of raw) {
      if (seen.some(s => sameCh(s, o.ch))) continue;
      seen.push(o.ch);
      out.push(o);
    }
    return out;
  }

  function generateProgression(key, styleId, bars = 4, useMarkov = false) {
    const st = STYLES[styleId] || STYLES.minimal;
    if (!useMarkov && st.templates && st.templates.length && Math.random() < 0.85) {
      const tpl = st.templates[Math.floor(Math.random() * st.templates.length)];
      return Array.from({ length: bars }, (_, i) => {
        const [off, q] = tpl[i % tpl.length];
        return { ch: { r: mod12(key.pc + off), q: QUAL[q] ? q : '' }, key: { ...key }, tech: i === 0 ? 'home' : 'cell' };
      });
    }
    const prog = [{ ch: colour(styleId, key.pc, key.minor ? 'min' : 'maj', true), key: { ...key }, tech: 'home' }];
    let curKey = { ...key };
    for (let i = 1; i < bars; i++) {
      const opts = suggestNext(prog[i - 1], styleId);
      if (!opts.length) { prog.push({ ...prog[0] }); continue; }
      const sum = opts.reduce((s, x) => s + x.w, 0);
      let r = Math.random() * sum, pick = opts[0];
      for (const x of opts) { r -= x.w; if (r <= 0) { pick = x; break; } }
      curKey = { ...pick.key };
      prog.push({ ch: pick.ch, key: curKey, tech: pick.tech });
    }
    return prog;
  }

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
    const smf = [...chunk('MThd', [...u16(1), ...u16(tracks.length), ...u16(TPQ)])];
    tracks.forEach((tr, idx) => smf.push(...makeTrack(tr.name, tr.evs, idx === 0 ? tempoMeta : [])));
    return new Blob([new Uint8Array(smf)], { type: 'audio/midi' });
  }

  window.PhaseHarmony = {
    SHARP, FLAT, QUAL, STYLES, mod12, scale, sameCh, nameIn, keyName, roman,
    suggestNext, generateProgression, exportMidiTracks,
  };
})();
