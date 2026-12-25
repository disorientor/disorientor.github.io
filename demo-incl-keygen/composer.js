// ============================================================================
// KEYGEN//SID — Hook-Driven Endless C64 SID Keygen Composer
// Tight, cohesive 7-state song architecture built around catchy, memorable
// A-A'-B-C singing vocal-line hooks (long sustained notes, portamento scoops,
// yearning bends, sighing drops, lush vibrato), rock-solid 4-bar iconic keygen
// harmony, pivot-V7 harmonic modulations, exact 24-step Einstein 3/4-beat
// transitions, and continuous SID timbre morphing.
// ============================================================================
(() => {
  'use strict';

  const KEYGEN_STYLES = ['cracktro', 'eurokeygen', 'baroque', 'c64acid', 'citypop_chip'];

  // Clean DJ Einstein 3/4-roll launch BPMs (x 4/3 -> 128, 140, 152, 160, 168, 176 BPM!)
  const EINSTEIN_LOW_BPMS = [96, 105, 114, 120, 126, 132];

  // Tight, Cohesive 7-State Song Cycle — Guided by Chapter Arcs so Songs Always Evolve!
  const STATES = {
    VERSE_HOOK:     { bars: 8, steps: 16, drums: 'verse',    lead2: 'answer',  arp: true,  bass: true,  filtBias: 200,  fat: false, next: ['CHORUS_HARMONY', 'CALL_RESPONSE'] },
    CHORUS_HARMONY: { bars: 8, steps: 16, drums: 'chorus',   lead2: 'harmony', arp: true,  bass: true,  filtBias: 1150, fat: true,  dropIn: true, next: ['CALL_RESPONSE', 'BREAKDOWN', 'KEY_LIFT', 'EINSTEIN_SHIFT', 'TEMPO_GLIDE'] },
    CALL_RESPONSE:  { bars: 8, steps: 16, drums: 'verse',    lead2: 'trade',   arp: true,  bass: true,  filtBias: 650,  fat: false, next: ['CHORUS_HARMONY', 'BREAKDOWN', 'KEY_LIFT', 'EINSTEIN_SHIFT'] },
    BREAKDOWN:      { bars: 4, steps: 16, drums: 'half',     lead2: 'none',    arp: true,  bass: true,  filtBias: -550, fat: true,  ballad: true, riser: true, next: ['KEY_LIFT', 'EINSTEIN_SHIFT', 'CHORUS_HARMONY'] },
    KEY_LIFT:       { bars: 4, steps: 16, drums: 'verse',    lead2: 'harmony', arp: true,  bass: true,  filtBias: 850,  fat: true,  modulate: true, riser: true, next: ['CHORUS_HARMONY', 'VERSE_HOOK'] },
    // Exact 24-step (2 x 12 = 8 loops of 3 sixteenths) Einstein 3/4 roll -> locks cleanly at BPM x 4/3!
    EINSTEIN_SHIFT: { bars: 2, steps: 12, drums: 'einstein', lead2: 'none',    arp: true,  bass: true,  filtBias: 950,  fat: true,  metricShift: true, next: ['CHORUS_HARMONY', 'VERSE_HOOK'] },
    TEMPO_GLIDE:    { bars: 4, steps: 16, drums: 'verse',    lead2: 'answer',  arp: true,  bass: true,  filtBias: 350,  fat: true,  tempoSlide: true, next: ['VERSE_HOOK', 'EINSTEIN_SHIFT'] },
  };

  // 4 Distinct C64 Chapter Drum Kits (each has a verse + chorus energy level!)
  const DRUM_KITS = [
    { // 0: Classic Cracktro 4/4
      verse:  { kick: [1,0,0,0, 0,0,1,0, 1,0,0,0, 0,0,0,0], snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0], hat: [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0], ohat: [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0], ghost: [0,0,0,0, 0,0,0,1, 0,0,0,0, 0,0,0,0] },
      chorus: { kick: [1,0,0,1, 0,0,1,0, 1,0,0,0, 0,0,1,0], snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1], hat: [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1], ohat: [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0], ghost: [0,0,0,0, 0,0,0,1, 0,1,0,0, 0,0,0,0] },
    },
    { // 1: Euro-Keygen Four-on-the-Floor Stomper
      verse:  { kick: [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0], snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0], hat: [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0], ohat: [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0] },
      chorus: { kick: [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,1,0], snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0], hat: [1,0,1,1, 1,0,1,1, 1,0,1,1, 1,0,1,1], ohat: [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0] },
    },
    { // 2: Syncopated C64 Electro Break
      verse:  { kick: [1,0,0,0, 0,0,0,0, 0,0,1,0, 0,0,0,0], snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0], hat: [1,0,1,0, 1,0,1,1, 1,0,1,0, 1,0,1,1], rim: [0,0,0,1, 0,0,0,0, 0,1,0,0, 0,0,0,0] },
      chorus: { kick: [1,0,0,1, 0,0,0,0, 0,0,1,0, 0,0,1,0], snare: [0,0,0,0, 1,0,0,1, 0,0,0,0, 1,0,0,0], hat: [1,1,1,0, 1,1,1,0, 1,1,1,0, 1,1,1,1], ohat: [0,0,1,0, 0,0,0,0, 0,0,1,0, 0,0,0,0] },
    },
    { // 3: Double-Kick Rocktro Drive
      verse:  { kick: [1,0,1,0, 0,0,1,0, 1,0,1,0, 0,0,0,0], snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0], hat: [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0] },
      chorus: { kick: [1,0,1,0, 0,0,1,1, 1,0,1,0, 0,0,1,0], snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1], hat: [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1], ohat: [0,0,0,0, 0,0,1,0, 0,0,0,0, 0,0,1,0] },
    },
  ];
  const HALF_DRUMS = { kick: [1,0,0,0, 0,0,1,0, 0,0,0,0, 0,0,0,0], snare: [0,0,0,0, 0,0,0,0, 1,0,0,0, 0,0,0,0], hat: [1,0,1,0, 1,0,1,1, 1,0,1,0, 1,0,1,0], ohat: [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,1,0] };

  // ==========================================================================
  // 10 CRAFTED, ULTRA-CATCHY SINGING VOCAL HOOK SETS (Each has A + B lift!)
  // Format per note: [stepIn32, lenIn16ths, art, scaleDegree]
  //   art: 'scoop' (bend up into note), 'slide' (legato glide from prev),
  //        'hold' (long sustained vibrato), 'yearn' (bend up at tail),
  //        'drop' (expressive sighing bend down at phrase end)
  // Structured as 8-bar songs: A (bars 1-2) -> A' (bars 3-4) -> B (bars 5-6) -> C (bars 7-8)
  // ==========================================================================
  const VOCAL_SONGS = [
    { // 0: Classic Razor1911 / Euro-Keygen Anthem
      A:  [[0, 6, 'scoop', 2], [6, 2, 'slide', 3], [8, 4, 'hold', 4], [12, 4, 'slide', 3], [16, 8, 'hold', 2], [24, 6, 'drop', 0]],
      A2: [[0, 6, 'scoop', 2], [6, 2, 'slide', 3], [8, 4, 'hold', 4], [12, 4, 'slide', 5], [16,10, 'yearn', 4], [26, 4, 'drop', 2]],
      B:  [[0, 6, 'scoop', 5], [6, 4, 'slide', 4], [10, 6, 'hold', 5], [16, 6, 'scoop', 7], [22, 4, 'slide', 5], [26, 4, 'drop', 4]],
      C:  [[0, 8, 'scoop', 4], [8, 4, 'slide', 3], [12, 4, 'slide', 2], [16,10, 'hold', 0], [26, 4, 'drop', 0]],
    },
    { // 1: Rob Hubbard Emotional Soaring Ballad-Keygen
      A:  [[0, 8, 'scoop', 0], [8, 4, 'slide', 2], [12, 4, 'yearn', 3], [16, 6, 'hold', 4], [22, 2, 'slide', 3], [24, 6, 'drop', 2]],
      A2: [[0, 8, 'scoop', 0], [8, 4, 'slide', 2], [12, 4, 'slide', 4], [16, 8, 'hold', 5], [24, 6, 'drop', 4]],
      B:  [[0, 6, 'scoop', 7], [6, 2, 'slide', 6], [8, 8, 'hold', 5], [16, 6, 'slide', 4], [22, 4, 'slide', 3], [26, 4, 'drop', 2]],
      C:  [[0, 6, 'scoop', 3], [6, 4, 'slide', 2], [10, 6, 'yearn', 4], [16,12, 'hold', 0]],
    },
    { // 2: Syncopated Vocal Hook with High Chorus Leap
      A:  [[0, 4, 'scoop', 0], [4, 2, 'slide', 2], [6, 6, 'hold', 4], [12, 2, 'slide', 5], [14, 2, 'slide', 4], [16, 6, 'scoop', 3], [22, 4, 'slide', 2], [26, 4, 'drop', 0]],
      A2: [[0, 4, 'scoop', 0], [4, 2, 'slide', 2], [6, 6, 'hold', 4], [12, 4, 'yearn', 5], [16, 8, 'hold', 4], [24, 6, 'drop', 2]],
      B:  [[0, 6, 'scoop', 5], [6, 2, 'slide', 6], [8, 6, 'hold', 7], [14, 2, 'slide', 5], [16, 6, 'slide', 4], [22, 8, 'drop', 2]],
      C:  [[0, 4, 'scoop', 4], [4, 4, 'slide', 3], [8, 8, 'yearn', 2], [16,12, 'hold', 0]],
    },
    { // 3: Anacrusis / Pickup Vocal Chorus (enters on beat 1.5, glides across barline!)
      A:  [[2, 6, 'scoop', 2], [8, 2, 'slide', 3], [10, 6, 'yearn', 4], [16, 6, 'hold', 5], [22, 4, 'slide', 4], [26, 4, 'drop', 2]],
      A2: [[2, 6, 'scoop', 2], [8, 2, 'slide', 3], [10, 6, 'hold', 4], [16, 8, 'yearn', 2], [24, 6, 'drop', 0]],
      B:  [[2, 6, 'scoop', 4], [8, 4, 'slide', 5], [12, 4, 'slide', 6], [16, 8, 'hold', 7], [24, 6, 'drop', 5]],
      C:  [[0, 6, 'scoop', 5], [6, 4, 'slide', 4], [10, 6, 'slide', 2], [16,10, 'hold', 0]],
    },
    { // 4: Ultra-Long Yearning Synth-Vocal Melody (huge 10-step held bends!)
      A:  [[0,10, 'scoop', 4], [10, 2, 'slide', 3], [12, 4, 'slide', 2], [16,10, 'yearn', 3], [26, 4, 'drop', 0]],
      A2: [[0,10, 'scoop', 4], [10, 2, 'slide', 5], [12, 4, 'slide', 4], [16,12, 'hold', 2]],
      B:  [[0, 8, 'scoop', 5], [8, 8, 'yearn', 7], [16, 6, 'slide', 5], [22, 4, 'slide', 4], [26, 4, 'drop', 2]],
      C:  [[0, 8, 'scoop', 3], [8, 8, 'slide', 2], [16,12, 'hold', 0]],
    },
    { // 5: Heroic Climbing C64 Adventure Anthem
      A:  [[0, 4, 'scoop', 0], [4, 4, 'slide', 1], [8, 8, 'yearn', 2], [16, 4, 'scoop', 3], [20, 4, 'slide', 4], [24, 6, 'hold', 5]],
      A2: [[0, 4, 'scoop', 2], [4, 4, 'slide', 3], [8, 8, 'hold', 4], [16, 6, 'slide', 3], [22, 8, 'drop', 2]],
      B:  [[0, 6, 'scoop', 4], [6, 4, 'slide', 5], [10, 6, 'yearn', 6], [16, 8, 'hold', 7], [24, 6, 'drop', 5]],
      C:  [[0, 6, 'scoop', 5], [6, 6, 'slide', 4], [12, 4, 'slide', 2], [16,12, 'hold', 0]],
    },
    { // 6: Melancholic Descending Keygen Sigh
      A:  [[0, 6, 'scoop', 5], [6, 4, 'slide', 4], [10, 6, 'hold', 3], [16, 4, 'slide', 2], [20, 4, 'slide', 1], [24, 6, 'drop', 0]],
      A2: [[0, 6, 'scoop', 5], [6, 4, 'slide', 4], [10, 6, 'yearn', 3], [16,10, 'hold', 2]],
      B:  [[0, 6, 'scoop', 7], [6, 4, 'slide', 6], [10, 6, 'hold', 5], [16, 6, 'slide', 4], [22, 8, 'drop', 3]],
      C:  [[0, 6, 'scoop', 4], [6, 4, 'slide', 3], [10, 6, 'slide', 2], [16,10, 'hold', 0]],
    },
    { // 7: Bouncy Call-and-Glide Cracktro Chorus
      A:  [[0, 3, 'scoop', 0], [3, 3, 'slide', 2], [6, 6, 'hold', 3], [12, 4, 'drop', 2], [16, 3, 'scoop', 2], [19, 3, 'slide', 4], [22, 8, 'hold', 5]],
      A2: [[0, 3, 'scoop', 0], [3, 3, 'slide', 2], [6, 6, 'hold', 3], [12, 4, 'slide', 4], [16, 8, 'yearn', 2], [24, 6, 'drop', 0]],
      B:  [[0, 6, 'scoop', 5], [6, 3, 'slide', 6], [9, 7, 'hold', 7], [16, 6, 'slide', 5], [22, 8, 'drop', 4]],
      C:  [[0, 6, 'scoop', 4], [6, 4, 'slide', 2], [10, 6, 'yearn', 3], [16,10, 'hold', 0]],
    },
    { // 8: Dotted-8th Syncopated Dubmood / Razor1911 Bounce!
      A:  [[0, 3, 'scoop', 4], [3, 3, 'slide', 2], [6, 4, 'hold', 0], [10, 3, 'scoop', 2], [13, 3, 'slide', 3], [16, 6, 'hold', 4], [22, 6, 'drop', 2]],
      A2: [[0, 3, 'scoop', 4], [3, 3, 'slide', 5], [6, 4, 'hold', 4], [10, 6, 'yearn', 2], [16,10, 'hold', 0]],
      B:  [[0, 3, 'scoop', 7], [3, 3, 'slide', 5], [6, 6, 'hold', 4], [12, 4, 'slide', 5], [16, 6, 'yearn', 7], [22, 6, 'drop', 5]],
      C:  [[0, 6, 'scoop', 4], [6, 6, 'slide', 2], [12, 4, 'slide', 1], [16,10, 'hold', 0]],
    },
    { // 9: High Octave-Leap Synthpop Vocal Soarer
      A:  [[0, 4, 'scoop', 0], [4, 8, 'yearn', 7], [12, 4, 'slide', 6], [16, 8, 'hold', 5], [24, 6, 'drop', 4]],
      A2: [[0, 4, 'scoop', 0], [4, 8, 'hold', 7], [12, 4, 'slide', 5], [16,10, 'drop', 2]],
      B:  [[0, 6, 'scoop', 5], [6, 6, 'yearn', 7], [12, 4, 'slide', 8], [16, 8, 'hold', 7], [24, 6, 'drop', 4]],
      C:  [[0, 8, 'scoop', 4], [8, 4, 'slide', 2], [12, 4, 'slide', 3], [16,12, 'hold', 0]],
    },
    { // 10: Dramatic Phrygian / Acid-C64 Hypnotic Tension Line
      A:  [[0, 6, 'scoop', 0], [6, 4, 'slide', 1], [10, 6, 'drop', 0], [16, 6, 'scoop', 3], [22, 4, 'slide', 1], [26, 4, 'drop', 0]],
      A2: [[0, 6, 'scoop', 0], [6, 4, 'slide', 1], [10, 6, 'yearn', 3], [16,10, 'hold', 4]],
      B:  [[0, 8, 'scoop', 4], [8, 4, 'slide', 5], [12, 4, 'slide', 4], [16, 6, 'slide', 3], [22, 8, 'drop', 1]],
      C:  [[0, 6, 'scoop', 1], [6, 6, 'slide', 0], [12, 4, 'yearn', 4], [16,10, 'hold', 0]],
    },
    { // 11: Uplifting Japanese Arcade / City-Pop Chiptune Hook
      A:  [[2, 4, 'scoop', 4], [6, 4, 'slide', 5], [10, 6, 'hold', 7], [16, 4, 'slide', 6], [20, 4, 'slide', 4], [24, 6, 'drop', 2]],
      A2: [[2, 4, 'scoop', 4], [6, 4, 'slide', 5], [10, 6, 'yearn', 7], [16, 6, 'slide', 9], [22, 8, 'drop', 7]],
      B:  [[0, 6, 'scoop', 7], [6, 4, 'slide', 6], [10, 6, 'hold', 4], [16, 6, 'slide', 5], [22, 8, 'drop', 4]],
      C:  [[0, 4, 'scoop', 2], [4, 4, 'slide', 4], [8, 8, 'yearn', 5], [16,12, 'hold', 4]],
    },
  ];

  const ANSWER_PHRASES = [
    [[26, 3, 'scoop', 4], [29, 3, 'slide', 5]],
    [[26, 6, 'scoop', 3]],
    [[24, 4, 'slide', 4], [28, 4, 'drop', 2]],
  ];

  const START_BPMS = [96, 105, 114, 120, 126, 132, 138, 144];
  const PHRASE_FORMS = [
    ['A', 'A2', 'B', 'C'],
    ['A', 'B', 'A2', 'C'],
    ['A', 'A2', 'B', 'B'],
    ['B', 'A', 'B', 'C'],
    ['A', 'C', 'B', 'A2'],
  ];

  // Apply subtle, strictly musical per-chapter variation to a song's phrases so no two runs repeat verbatim!
  function buildVariedSong(rawSong) {
    const degShift = [-1, 0, 0, 1, 2][Math.floor(Math.random() * 5)];
    const liftB = Math.random() < 0.45 ? 1 : 0;
    const clonePhrase = (arr, extraDeg = 0) => arr.map(([step, len, art, deg], idx) => {
      let s = step, l = len, a = art, d = deg + degShift + extraDeg;
      // Occasional tasteful rhythmic nudge or articulation variation on inner notes
      if (idx > 0 && idx < arr.length - 1 && Math.random() < 0.22) {
        if (Math.random() < 0.5 && l >= 4) l += 2;
        else a = (a === 'hold') ? 'yearn' : (a === 'slide' ? 'scoop' : a);
      }
      return [s, l, a, Math.max(-1, Math.min(9, d))];
    });
    return {
      A:  clonePhrase(rawSong.A, 0),
      A2: clonePhrase(rawSong.A2, 0),
      B:  clonePhrase(rawSong.B, liftB),
      C:  clonePhrase(rawSong.C, 0),
    };
  }

  function snapToScale(midi, scalePcs, chordPcs, preferChord = false) {
    const pc = ((midi % 12) + 12) % 12;
    const pool = preferChord && chordPcs.length ? chordPcs : scalePcs;
    if (pool.includes(pc)) return midi;
    for (let d = 1; d <= 6; d++) {
      if (pool.includes((pc + d) % 12)) return midi + d;
      if (pool.includes((pc - d + 12) % 12)) return midi - d;
    }
    return midi;
  }

  function stepInScale(midi, scalePcs, degDelta) {
    const snapped = snapToScale(midi, scalePcs, [], false);
    const dir = degDelta >= 0 ? 1 : -1;
    let rem = Math.abs(degDelta);
    let cur = snapped;
    while (rem > 0) {
      cur += dir;
      if (scalePcs.includes(((cur % 12) + 12) % 12)) rem--;
    }
    return cur;
  }

  class KeygenComposer {
    constructor(engine) {
      this.engine = engine;
      this.H = window.KeygenHarmony;
      this.playing = false;

      // Randomized opening every single load (zero startup tramlines!)
      const startBpm = START_BPMS[Math.floor(Math.random() * START_BPMS.length)];
      this.bpm = startBpm;
      this.targetBpm = startBpm;
      this.bpmSlideRate = 0.04;
      this.pendingMetricTargetBpm = null;

      this.style = 'cracktro';
      this.key = { pc: Math.floor(Math.random() * 12), minor: true };
      this.pendingKey = null;

      // Active catchy vocal song + chapter identity (shuffle bags prevent repeats!)
      this.songBag = [];
      this.styleBag = [];
      this.leadVoiceBag = [];
      this.songIdx = 0;
      this.activeSong = VOCAL_SONGS[0];
      this.phraseForm = PHRASE_FORMS[0];
      this.leadVoice = window.SIDEngine.LEAD_VOICES[0];
      this.lead2Voice = window.SIDEngine.LEAD_VOICES[2];
      this.initPatchIdx = Math.floor(Math.random() * window.SIDEngine.TIMBRE_PATCHES.length);
      this.drumKitIdx = 0;
      this.arpStyle = '50hz';
      this.sectionsInChapter = 0;
      this.chapterTargetSections = 3;
      this.answerPhrase = ANSWER_PHRASES[0];
      this.bassStyle = 'octave';
      this.harmonyInterval = -2;
      this.swingAmt = 0;
      this.fillType = 0;

      // Randomize opening structural state so every visit starts with its own vibe!
      const startStates = ['VERSE_HOOK', 'CHORUS_HARMONY', 'CALL_RESPONSE', 'VERSE_HOOK', 'BREAKDOWN'];
      this.stateName = startStates[Math.floor(Math.random() * startStates.length)];
      this.sectionBars = this._pickSectionBars(this.stateName);
      this.barInSection = 0;
      this.globalBar = 0;
      this.stepInBar = 0;
      this.globalStep = 0;
      this.lastLeadMidi = 72;
      this.lastLead2Midi = 69;

      this.timer = null;
      this.worker = null;
      this.nextStepTime = 0;
      this.lookahead = 0.16;
      this.bgLookahead = 1.6;
      this.onJourneyEvent = null;
      this.onBar = null;

      // Fully randomize the initial chapter on load!
      this.rollSongChapter(true);
      this.rebuildProgression();
    }

    _pickSectionBars(stateName) {
      if (stateName === 'EINSTEIN_SHIFT') return 2; // Exact 24-step (2 x 12) locked Einstein roll!
      if (stateName === 'KEY_LIFT' || stateName === 'TEMPO_GLIDE') return 4;
      if (stateName === 'BREAKDOWN') return Math.random() < 0.7 ? 4 : 8;
      // Vary main section lengths (4, 8, or 12 bars) to break clockwork phrasing!
      return [4, 8, 8, 8, 12][Math.floor(Math.random() * 5)];
    }

    _drawBag(bag, count) {
      if (!bag.length) {
        for (let i = 0; i < count; i++) bag.push(i);
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [bag[i], bag[j]] = [bag[j], bag[i]];
        }
      }
      return bag.pop();
    }

    pickNextLeadVoice(forceId = null) {
      const voices = window.SIDEngine.LEAD_VOICES;
      if (forceId) {
        const found = voices.find(v => v.id === forceId);
        if (found) { this.applyLeadVoice(found); return; }
      }
      if (!this.leadVoiceBag.length) {
        // Weighted bag: wailing_vocal appears twice so it stays the signature, while all 6 rotate!
        this.leadVoiceBag = [0, 0, 1, 2, 3, 4, 5];
        for (let i = this.leadVoiceBag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [this.leadVoiceBag[i], this.leadVoiceBag[j]] = [this.leadVoiceBag[j], this.leadVoiceBag[i]];
        }
      }
      const idx = this.leadVoiceBag.pop();
      this.applyLeadVoice(voices[idx]);
      // Pick a contrasting Lead 2 voice for call-and-response & harmony!
      const altIdx = (idx + 1 + Math.floor(Math.random() * (voices.length - 1))) % voices.length;
      this.lead2Voice = voices[altIdx];
    }

    applyLeadVoice(v) {
      if (!v) return;
      this.leadVoice = v;
      if (this.engine.ctx && this.engine.leadFilter) {
        try {
          this.engine.leadFilter.frequency.setTargetAtTime(v.leadCut || 5200, this.engine.ctx.currentTime, 0.25);
        } catch {}
      }
    }

    rollSongChapter(changeSong = true) {
      if (changeSong) {
        this.songIdx = this._drawBag(this.songBag, VOCAL_SONGS.length);
        this.activeSong = buildVariedSong(VOCAL_SONGS[this.songIdx]);
        this.phraseForm = PHRASE_FORMS[Math.floor(Math.random() * PHRASE_FORMS.length)];
        this.style = KEYGEN_STYLES[this._drawBag(this.styleBag, KEYGEN_STYLES.length)];
        this.pickNextLeadVoice();
        if (!this.pendingKey) {
          const wantMinor = this.H.STYLES[this.style].defaultMinor;
          const shifts = wantMinor === this.key.minor ? [2, 5, 7, 4, 9] : (wantMinor ? [9, 0, 4] : [3, 0, 7]);
          const delta = shifts[Math.floor(Math.random() * shifts.length)];
          this.key = { pc: this.H.mod12(this.key.pc + delta), minor: wantMinor };
        }
      }
      this.drumKitIdx = Math.floor(Math.random() * DRUM_KITS.length);
      this.arpStyle = ['50hz', '50hz_wide', '16th_up', 'sync_stab'][Math.floor(Math.random() * 4)];
      this.answerPhrase = ANSWER_PHRASES[Math.floor(Math.random() * ANSWER_PHRASES.length)];
      this.bassStyle = ['octave', 'gallop', 'offbeat', 'sync_fifth', 'walk_climb'][Math.floor(Math.random() * 5)];
      this.harmonyInterval = [-2, 2, -2, 7][Math.floor(Math.random() * 4)];
      this.swingAmt = Math.random() < 0.25 ? 0.16 : 0;
      this.fillType = Math.floor(Math.random() * 4);
      this.sectionsInChapter = 0;
      this.chapterTargetSections = [2, 3, 3, 4][Math.floor(Math.random() * 4)];
    }

    // Iconic 4-bar keygen chord progressions + 40% Strung Along Markov variations!
    rebuildProgression() {
      const useMarkov = Math.random() < 0.40;
      this.prog = this.H.generateProgression(this.key, this.style, 4, useMarkov);
    }

    // Harmonically sound key modulation with Pivot V7 on Bar 4!
    planHarmonicModulation() {
      const k = this.key;
      const options = [
        { name: 'relative',    pc: this.H.mod12(k.pc + (k.minor ? 3 : 9)), minor: !k.minor },
        { name: 'parallel',    pc: k.pc,                                    minor: !k.minor },
        { name: 'dominant',    pc: this.H.mod12(k.pc + 7),                  minor: k.minor },
        { name: 'subdominant', pc: this.H.mod12(k.pc + 5),                  minor: k.minor },
        { name: 'lift',        pc: this.H.mod12(k.pc + 2),                  minor: k.minor },
        { name: 'mediant_up',  pc: this.H.mod12(k.pc + 4),                  minor: k.minor },
      ];
      const pick = options[Math.floor(Math.random() * options.length)];
      this.pendingKey = { pc: pick.pc, minor: pick.minor, relation: pick.name };
      if (this.prog.length >= 4) {
        const newV = this.H.mod12(pick.pc + 7);
        this.prog[3] = {
          ch: { r: newV, q: pick.minor ? '7b9' : '7' },
          key: { pc: pick.pc, minor: pick.minor }, tech: 'pivotV7',
        };
      }
    }

    commitPendingKey() {
      if (!this.pendingKey) return;
      this.key = { pc: this.pendingKey.pc, minor: this.pendingKey.minor };
      this.pendingKey = null;
      const matchingStyles = KEYGEN_STYLES.filter(s => this.H.STYLES[s].defaultMinor === this.key.minor);
      if (matchingStyles.length && Math.random() < 0.75) {
        this.style = matchingStyles[Math.floor(Math.random() * matchingStyles.length)];
      }
      this.rebuildProgression();
    }

    // Manual chapter jump ("N" key)
    nextJourneyChapter() {
      this.planHarmonicModulation();
      this.commitPendingKey();
      const nextPatch = (this.engine.patchIdx + 1 + Math.floor(Math.random() * 3)) % window.SIDEngine.TIMBRE_PATCHES.length;
      this.engine.applyTimbrePatch(nextPatch, this.bpm);
      this.rollSongChapter(true);
      this.stateName = 'VERSE_HOOK';
      this.barInSection = 0;
      this.stepInBar = 0;
      this.engine.viz.sectionPulse = 1.0;
      if (this.onJourneyEvent) this.onJourneyEvent({ type: 'chapter', intensity: 1.0 });
    }

    start() {
      if (this.playing) return;
      const ctx = this.engine.init();
      this.engine.applyTimbrePatch(this.initPatchIdx, this.bpm);
      this.applyLeadVoice(this.leadVoice);
      this.playing = true;
      this.nextStepTime = ctx.currentTime + 0.05;
      this._startClock();
    }

    _startClock() {
      this._stopClock();
      // Dedicated Web Worker timer resists background-tab 1 Hz setInterval throttling!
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
      // Backup main-thread interval keeps buffer topped up even under Safari App Nap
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
    }

    resyncClock() {
      if (!this.engine.ctx) return;
      this.nextStepTime = this.engine.ctx.currentTime + 0.06;
    }

    handleVisibilityChange(hidden) {
      if (!this.playing || !this.engine.ctx) return;
      if (this.engine.ctx.state === 'suspended') {
        this.engine.ctx.resume().catch(() => {});
      }
      if (hidden) {
        // Pre-fill extended 1.6s background lookahead immediately before tab sleeps!
        this.scheduler();
      } else {
        const now = this.engine.ctx.currentTime;
        if (!Number.isFinite(this.nextStepTime) || this.nextStepTime < now - 0.25 || this.nextStepTime > now + 3.0) {
          this.resyncClock();
        } else {
          this.scheduler();
        }
      }
    }

    scheduler() {
      if (!this.playing || !this.engine.ctx) return;
      if (this.engine.ctx.state === 'suspended') {
        this.engine.ctx.resume().catch(() => {});
        return;
      }
      const now = this.engine.ctx.currentTime;
      const isHidden = typeof document !== 'undefined' && document.hidden;
      const activeLookahead = isHidden ? this.bgLookahead : this.lookahead;
      const maxSteps = isHidden ? 36 : 8;
      const stallLimit = isHidden ? 2.5 : 0.40;

      if (!Number.isFinite(this.nextStepTime) || this.nextStepTime < now - stallLimit) {
        this.nextStepTime = now + 0.05;
      }

      try {
        let guard = 0;
        while (this.nextStepTime < now + activeLookahead && guard++ < maxSteps) {
          const stepDur = 60 / Math.max(70, this.bpm) / 4;
          this.scheduleStep(this.nextStepTime, stepDur);
          this.nextStepTime += stepDur;
          this.advanceStep();
        }
      } catch (err) {
        console.warn('KEYGEN//SID scheduler recovered from error:', err);
        this.resyncClock();
      }
    }

    transitionToNextState() {
      const prevState = STATES[this.stateName];
      const wasTransition = Boolean(prevState.modulate || prevState.metricShift || prevState.tempoSlide);

      // Snap exact BPM right at the end of the 24-step Einstein 3/4 roll!
      if (prevState.metricShift && this.pendingMetricTargetBpm != null) {
        this.bpm = this.pendingMetricTargetBpm;
        this.targetBpm = this.pendingMetricTargetBpm;
        this.pendingMetricTargetBpm = null;
        this.engine.setSpace(null, null, (60 / this.bpm) * 0.75);
      }
      if (this.pendingKey) this.commitPendingKey();

      this.sectionsInChapter++;

      // GUARANTEED SONG EVOLUTION: After 3 sections (~20-24 bars) in one song,
      // route through a clean DJ/harmonic transition into a BRAND NEW song chapter!
      let nextName;
      if (wasTransition) {
        this.rollSongChapter(true);
        this.rebuildProgression();
        nextName = prevState.tempoSlide ? 'VERSE_HOOK' : 'CHORUS_HARMONY';
      } else if (this.sectionsInChapter >= this.chapterTargetSections) {
        const transPool = this.bpm <= 134
          ? ['KEY_LIFT', 'EINSTEIN_SHIFT', 'KEY_LIFT', 'TEMPO_GLIDE']
          : ['KEY_LIFT', 'TEMPO_GLIDE', 'KEY_LIFT', 'BREAKDOWN'];
        nextName = transPool[Math.floor(Math.random() * transPool.length)];
      } else {
        const choices = prevState.next || ['VERSE_HOOK'];
        nextName = choices[Math.floor(Math.random() * choices.length)];
        if (nextName === 'EINSTEIN_SHIFT' && this.bpm > 134) nextName = 'TEMPO_GLIDE';
      }

      this.stateName = nextName;
      const nextState = STATES[nextName];
      this.sectionBars = this._pickSectionBars(nextName);
      this.barInSection = 0;
      this.stepInBar = 0;
      this.fillType = Math.floor(Math.random() * 4);

      let eventType = 'mutate';

      if (nextState.modulate) {
        this.planHarmonicModulation();
        eventType = 'key_prepare';
      } else if (nextState.metricShift) {
        this.pendingMetricTargetBpm = Math.round(this.bpm * 4 / 3);
        eventType = 'metric_shift';
      } else if (nextState.tempoSlide) {
        if (this.bpm > 136) {
          this.targetBpm = EINSTEIN_LOW_BPMS[Math.floor(Math.random() * 4)]; // 96, 105, 114, 120
        } else {
          this.targetBpm = Math.min(156, Math.round(this.bpm + 12 + Math.random() * 10));
        }
        this.bpmSlideRate = 0.042;
        eventType = 'basic_warp';
      }

      // Morph SID timbre & lead voice smoothly on major transitions
      if (nextName === 'BREAKDOWN') {
        this.engine.applyTimbrePatch(Math.random() < 0.5 ? 6 : 5, this.bpm);
        this.pickNextLeadVoice(Math.random() < 0.55 ? 'weeping_flute' : 'ring_bell');
        eventType = 'basic_warp';
      } else if (nextName === 'CHORUS_HARMONY') {
        const brightPatches = [0, 1, 2, 3, 4, 7];
        this.engine.applyTimbrePatch(brightPatches[Math.floor(Math.random() * brightPatches.length)], this.bpm);
        if (!wasTransition && Math.random() < 0.45) this.pickNextLeadVoice();
        eventType = 'climax_wipe';
        this.engine.viz.sectionPulse = 1.0;
      } else if (nextName === 'VERSE_HOOK') {
        const nextP = (this.engine.patchIdx + 1 + Math.floor(Math.random() * 3)) % window.SIDEngine.TIMBRE_PATCHES.length;
        this.engine.applyTimbrePatch(nextP, this.bpm);
        eventType = 'chapter';
        this.engine.viz.sectionPulse = 0.75;
      } else if (nextName === 'CALL_RESPONSE') {
        this.bassStyle = ['octave', 'gallop', 'offbeat', 'sync_fifth', 'walk_climb'][Math.floor(Math.random() * 5)];
        this.engine.viz.sectionPulse = 0.5;
      }

      if (this.onJourneyEvent) {
        this.onJourneyEvent({
          type: eventType,
          state: nextName,
          bpm: Math.round(this.bpm),
          minor: this.key.minor,
          intensity: nextName === 'CHORUS_HARMONY' ? 1.0 : nextName === 'BREAKDOWN' ? 0.35 : 0.75,
        });
      }
    }

    advanceStep() {
      const sec = STATES[this.stateName];
      const spb = sec.steps || 16;
      if (Math.abs(this.targetBpm - this.bpm) > 0.25) {
        this.bpm += (this.targetBpm - this.bpm) * this.bpmSlideRate;
        if (this.stepInBar === 0) this.engine.setSpace(null, null, (60 / this.bpm) * 0.75);
      }
      this.stepInBar = (this.stepInBar + 1) % spb;
      this.globalStep++;
      if (this.stepInBar === 0) {
        this.globalBar++;
        this.barInSection++;
        if (this.barInSection >= this.sectionBars) this.transitionToNextState();
        else if (this.onBar) this.onBar(this.barInSection);
      }
    }

    // Pure, singable, chord-grounded vocal pitch calculation (no noisy random-walk jitter!)
    pickHookNote(scaleDegree, scalePcs, chordPcs, curKey, preferChord = true) {
      const keyBase = 67 + this.H.mod12(curKey.pc); // G4..F#5 singing center
      let target = stepInScale(keyBase, scalePcs, scaleDegree);
      while (target < 67) target += 12;
      while (target > 86) target -= 12;
      return snapToScale(target, scalePcs, chordPcs, preferChord);
    }

    scheduleStep(at, stepDur) {
      const sec = STATES[this.stateName];
      const spb = sec.steps || 16;
      const s = this.stepInBar;
      const barIdx = this.globalBar % this.prog.length;
      const node = this.prog[barIdx] || { ch: { r: this.key.pc, q: 'm' }, key: this.key };
      const ch = node.ch;
      const curKey = node.key || this.key;
      const scalePcs = this.H.scale(curKey);
      if (curKey.minor) {
        const lt = this.H.mod12(curKey.pc + 11);
        if (!scalePcs.includes(lt)) scalePcs.push(lt);
      }
      const chordIvs = (this.H.QUAL[ch.q] || this.H.QUAL['']).iv;
      const chordPcs = chordIvs.map(i => this.H.mod12(ch.r + i));

      const swingSec = (this.swingAmt && !sec.metricShift && (s % 2 === 1)) ? (stepDur * this.swingAmt) : 0;
      const evAt = at + swingSec;

      const isLastBar = (this.barInSection === this.sectionBars - 1);
      const stepIn32 = ((this.barInSection % 2) * 16 + s);
      const pairIdx = Math.floor(this.barInSection / 2) % 4; // 0=A, 1=A', 2=B, 3=C!

      // Downlifter on chorus drop & SID noise riser on bar 4 of breakdowns / key lifts
      if (this.barInSection === 0 && s === 0 && sec.dropIn && this.engine.playSweep) {
        this.engine.playSweep('down', at, stepDur * 10, 0.50);
      }
      if (isLastBar && s === 4 && sec.riser && this.engine.playSweep) {
        this.engine.playSweep('up', at, stepDur * 12, 0.58);
      }

      // Smooth musical filter sweep once per beat (pruned timeline via sweepFilterTo!)
      if (this.engine.sweepFilterTo && s % 4 === 0) {
        const phrasePhase = ((barIdx * 16 + s) / 64) * Math.PI * 2;
        const autoCut = this.engine.filterCutoff + sec.filtBias * 0.35 + Math.sin(phrasePhase) * 480;
        this.engine.sweepFilterTo(autoCut, evAt);
      }

      // ==================================================================
      // EXACT 24-STEP (8 x 3 SIXTEENTHS) EINSTEIN 3/4 ROLL TRANSITION!
      // ==================================================================
      if (sec.metricShift) {
        const step24 = this.barInSection * 12 + s; // 0..23
        const gIdx = step24 % 3;                   // 0, 1, 2 (exact 3/4 beat!)
        const newBeat = Math.floor(step24 / 3);    // 0..7 (2 full 4/4 bars at 4/3x BPM)
        const beatInNewBar = newBeat % 4;
        const bassRoot = 36 + this.H.mod12(ch.b ?? ch.r);

        if (step24 === 12 && this.engine.playSweep) {
          this.engine.playSweep('up', at, stepDur * 12, 0.65);
        }
        if (gIdx === 0) {
          if (newBeat < 7) {
            if (beatInNewBar === 0 || beatInNewBar === 2) this.engine.playDrum('kick', at, 1.0, 1.0 + newBeat * 0.015);
            if (beatInNewBar === 1 || beatInNewBar === 3) this.engine.playDrum('snare', at, 0.96, 1.0 + newBeat * 0.02);
            this.engine.playNote('bass', bassRoot + (beatInNewBar % 2 === 1 ? 12 : 0), at, stepDur * 2.2, { vel: 0.94, a: 0, d: 4, s: 5, r: 2 });
            const ivs = chordIvs.slice(0, 3); if (ivs.length < 3) ivs.push(12);
            this.engine.playNote('arp', 55 + this.H.mod12(ch.r), at, stepDur * 2.6, { vel: 0.56, a: 0, d: 3, s: 7, r: 1, arpIntervals: ivs, arpTickSec: 0.02 });
            const climbDeg = [0, 2, 3, 4, 4, 5, 7][newBeat];
            const lMidi = this.pickHookNote(climbDeg, scalePcs, chordPcs, curKey, true);
            this.engine.playNote('lead', lMidi, at, stepDur * 2.75, {
              vel: 0.96, a: 0, d: 6, s: 11, r: 3,
              slideFrom: lMidi - 2, slideTime: stepDur * 0.75, vibrato: true, vibratoDepth: 22, fat: true,
            });
            this.lastLeadMidi = lMidi;
          } else {
            this.engine.playDrum('snare', at, 0.98, 1.15);
          }
        } else if (gIdx === 1) {
          this.engine.playDrum('hat', at, 0.55, 1.12);
        } else {
          if (step24 === 23) this.engine.playDrum('snare', at, 0.96, 1.24);
          else this.engine.playDrum('ohat', at, 0.52, 1.15);
        }
        return;
      }

      // Clean 1-beat pre-drop silence pickup at the very end of BREAKDOWN
      const preDrop = sec.ballad && isLastBar && s >= 12;

      // ==================================================================
      // 1. PUMPING SID BASSLINE (Always Locked to Chord Root!)
      // ==================================================================
      const bassRoot = 36 + this.H.mod12(ch.b ?? ch.r);
      if (sec.bass && !preDrop) {
        let bassMidi = null;
        let bassDurMul = 0.78;
        if (sec.ballad) {
          if (s === 0 || s === 8) { bassMidi = bassRoot; bassDurMul = 6.2; }
        } else if (this.bassStyle === 'octave') {
          bassMidi = (s % 2 === 0) ? bassRoot : (bassRoot + 12);
          bassDurMul = (s % 2 === 0) ? 0.80 : 0.60;
        } else if (this.bassStyle === 'gallop') {
          if (s % 4 === 0) bassMidi = bassRoot;
          else if (s % 4 === 2 || s % 4 === 3) bassMidi = bassRoot + (s % 4 === 3 ? 12 : 0);
        } else if (this.bassStyle === 'offbeat') {
          if (s % 4 === 0) { bassMidi = bassRoot; bassDurMul = 0.75; }
          else if (s % 4 === 2) { bassMidi = bassRoot + 12; bassDurMul = 1.45; }
        } else if (this.bassStyle === 'sync_fifth') {
          // Bouncy C64 root -> octave -> 5th -> octave syncopated bass!
          const pat = [0, null, 12, 0, null, 7, 12, null, 0, null, 12, 7, null, 10, 7, null];
          const off = pat[s];
          if (off != null) {
            bassMidi = snapToScale(bassRoot + off, scalePcs, chordPcs, s % 4 === 0);
            bassDurMul = (s % 4 === 0) ? 0.95 : 0.65;
          }
        } else {
          // walk_climb: driving 8th/16th bass with a melodic climb on beat 4 into the next bar!
          if (s >= 12) {
            bassMidi = stepInScale(bassRoot, scalePcs, s - 12);
            bassDurMul = 0.72;
          } else if (s % 2 === 0) {
            bassMidi = bassRoot + ((s % 4 === 2) ? 12 : 0);
            bassDurMul = 0.80;
          }
        }
        if (bassMidi != null) {
          while (bassMidi < 34) bassMidi += 12;
          while (bassMidi > 55) bassMidi -= 12;
          this.engine.playNote('bass', bassMidi, evAt, stepDur * bassDurMul, {
            vel: s % 4 === 0 ? 0.94 : 0.72, a: 0, d: 4, s: sec.ballad ? 10 : 5, r: 2,
          });
        }
      }

      // ==================================================================
      // 2. SHIMMERING 50Hz PAL / 16TH / SYNCOPATED SID ARPEGGIO CHORDS
      // ==================================================================
      if (sec.arp && !preDrop) {
        const arpBase = 55 + this.H.mod12(ch.r);
        if (this.arpStyle === '16th_up' && !sec.ballad) {
          const seq = [...chordIvs, chordIvs[0] + 12];
          this.engine.playNote('arp', arpBase + seq[s % seq.length], evAt, stepDur * 0.78, { vel: 0.44, a: 0, d: 3, s: 5, r: 2 });
        } else if (this.arpStyle === 'sync_stab' && !sec.ballad) {
          if (s === 0 || s === 3 || s === 6 || s === 10 || s === 14) {
            const ivs = chordIvs.slice(0, 3); if (ivs.length < 3) ivs.push(12);
            this.engine.playNote('arp', arpBase + 5, evAt, stepDur * 1.4, {
              vel: 0.52, a: 0, d: 2, s: 7, r: 1, arpIntervals: ivs, arpTickSec: 0.02,
            });
          }
        } else if (s % 2 === 0) {
          const ivs = chordIvs.slice(0, 3);
          if (ivs.length < 3) ivs.push(12);
          if (this.arpStyle === '50hz_wide' && ivs.length === 3) ivs.push(12);
          this.engine.playNote('arp', arpBase, evAt, stepDur * (sec.ballad ? 3.0 : 1.65), {
            vel: s % 4 === 0 ? 0.50 : 0.36,
            a: sec.ballad ? 2 : 0, d: 3, s: 7, r: 1,
            arpIntervals: ivs, arpTickSec: 0.02,
          });
        }
      }

      // ==================================================================
      // 3. VARIED PHRASE-FORM SINGING BENDY VOCAL LEADS!
      // ==================================================================
      const song = this.activeSong || VOCAL_SONGS[this.songIdx];
      const phraseKey = this.phraseForm[pairIdx % this.phraseForm.length];
      const phrase = song[phraseKey] || song.A;
      const ev = phrase.find(e => e[0] === stepIn32);

      if (preDrop && s === 12) {
        // Soaring exposed vocal scoop-up pickup right into the Chorus drop!
        const pMidi = this.pickHookNote(5, scalePcs, chordPcs, curKey, true);
        this.engine.playNote('lead', pMidi, evAt, stepDur * 3.8, {
          vel: 1.0, a: 1, d: 7, s: 13, r: 4,
          slideFrom: pMidi - 3, slideTime: stepDur * 1.4,
          bendTo: stepInScale(pMidi, scalePcs, 1), bendDelay: 0.62, bendTime: stepDur * 1.1,
          vibrato: true, vibratoDepth: 34, fat: true,
        });
        this.lastLeadMidi = pMidi;
      } else if (ev) {
        const [, lenSteps, art, deg] = ev;
        const isStrong = (s % 4 === 0) || lenSteps >= 6;
        const midi = this.pickHookNote(deg, scalePcs, chordPcs, curKey, isStrong);
        const dur = stepDur * Math.max(1.5, lenSteps * (sec.ballad ? 1.04 : 0.94));

        let slideFrom = null, slideTime = null, bendTo = null, bendDelay = 0.60, bendTime = null;
        if (art === 'scoop') {
          slideFrom = midi - (Math.random() < 0.65 ? 2 : 1);
          slideTime = Math.min(0.16, stepDur * 1.05);
        } else if (art === 'slide' && this.lastLeadMidi != null && this.lastLeadMidi !== midi) {
          slideFrom = this.lastLeadMidi;
          slideTime = Math.min(0.14, stepDur * 0.88);
        } else if (art === 'hold' && this.lastLeadMidi != null && Math.abs(midi - this.lastLeadMidi) <= 5) {
          slideFrom = this.lastLeadMidi;
          slideTime = Math.min(0.12, stepDur * 0.78);
        }
        if (art === 'drop' && lenSteps >= 4) {
          bendTo = midi - 2; bendDelay = 0.62; bendTime = Math.min(0.26, dur * 0.38);
        } else if (art === 'yearn' && lenSteps >= 4) {
          bendTo = stepInScale(midi, scalePcs, 1); bendDelay = 0.54; bendTime = Math.min(0.24, dur * 0.36);
        }

        const isLong = lenSteps >= 4;
        const isTradeB = (sec.lead2 === 'trade' && (pairIdx % 2 === 1));
        const primaryCh = isTradeB ? 'lead2' : 'lead';
        const lv = isTradeB ? this.lead2Voice : this.leadVoice;
        const voiceMidi = midi + (lv.octOff || 0);
        const voiceSlide = slideFrom != null ? (slideFrom + (lv.octOff || 0)) : null;
        const voiceBend = bendTo != null ? (bendTo + (lv.octOff || 0)) : null;
        const leadArpIvs = lv.arpLead
          ? (Math.random() < 0.5 ? [0, 12] : [0, curKey.minor ? 3 : 4, 7])
          : null;

        this.engine.playNote(primaryCh, voiceMidi, evAt, dur, {
          vel: (isStrong ? 0.94 : 0.82) * (lv.gainMul || 1.0),
          wf: lv.wf, pw: lv.pw, pwmRate: lv.pwmRate, pwmDepth: lv.pwmDepth, ring: lv.ring,
          a: lv.a, d: lv.d, s: lv.s, r: sec.ballad ? Math.max(5, lv.r) : lv.r,
          pluckNoise: lv.pluck,
          powerIv: lv.powerIv,
          arpIntervals: leadArpIvs,
          arpTickSec: 0.02,
          slideFrom: lv.arpLead ? null : voiceSlide, slideTime,
          bendTo: lv.arpLead ? null : voiceBend, bendDelay, bendTime,
          vibrato: !lv.arpLead && lv.vibDepth > 0 && (isLong || lenSteps >= 3),
          vibratoDepth: sec.ballad ? Math.max(32, lv.vibDepth) : lv.vibDepth,
          vibratoRate: lv.vibRate + (barIdx % 2) * 0.3,
          vibratoDelay: Math.min(0.12, dur * 0.24),
          fat: lv.fat && (sec.fat || isLong),
        });

        // CHORUS / KEY LIFT: Lead 2 enters immediately from Bar 1 in lush vocal/bell harmony!
        if (sec.lead2 === 'harmony') {
          const hLv = this.lead2Voice;
          const hBase = this.harmonyInterval === 7
            ? (midi > 79 ? midi - 12 : midi + 12)
            : stepInScale(midi, scalePcs, this.harmonyInterval);
          const hMidi = hBase + (hLv.octOff || 0);
          const hSlide = (slideFrom != null) ? (hMidi + (slideFrom - midi)) : null;
          const hBend = (bendTo != null) ? (hMidi + (bendTo - midi)) : null;
          this.engine.playNote('lead2', hMidi, evAt + 0.008, dur * 0.96, {
            vel: 0.74 * (hLv.gainMul || 1.0),
            wf: hLv.wf, pw: hLv.pw, pwmRate: hLv.pwmRate, pwmDepth: hLv.pwmDepth, ring: hLv.ring,
            a: hLv.a, d: hLv.d, s: hLv.s, r: hLv.r,
            pluckNoise: hLv.pluck * 0.7,
            slideFrom: hLv.arpLead ? null : hSlide, slideTime,
            bendTo: hLv.arpLead ? null : hBend, bendDelay, bendTime,
            vibrato: !hLv.arpLead && isLong, vibratoDepth: Math.min(26, hLv.vibDepth), vibratoRate: 6.1, vibratoDelay: 0.11,
          });
          this.lastLead2Midi = hBase;
        }
        this.lastLeadMidi = midi;
      } else if (sec.lead2 === 'answer' || sec.lead2 === 'trade') {
        const ans = this.answerPhrase.find(e => e[0] === stepIn32);
        if (ans) {
          const [, lenSteps, art, deg] = ans;
          const midi = this.pickHookNote(deg, scalePcs, chordPcs, curKey, false);
          const dur = stepDur * Math.max(1.6, lenSteps * 0.92);
          const isTradeB = (sec.lead2 === 'trade' && (pairIdx % 2 === 1));
          const ansCh = isTradeB ? 'lead' : 'lead2';
          const aLv = isTradeB ? this.leadVoice : this.lead2Voice;
          const aMidi = midi + (aLv.octOff || 0);
          this.engine.playNote(ansCh, aMidi, evAt, dur, {
            vel: 0.82 * (aLv.gainMul || 1.0),
            wf: aLv.wf, pw: aLv.pw, pwmRate: aLv.pwmRate, pwmDepth: aLv.pwmDepth, ring: aLv.ring,
            a: aLv.a, d: aLv.d, s: aLv.s, r: aLv.r,
            pluckNoise: aLv.pluck,
            powerIv: aLv.powerIv,
            slideFrom: art === 'scoop' ? aMidi - 2 : (this.lastLead2Midi + (aLv.octOff || 0)), slideTime: 0.09,
            bendTo: art === 'drop' ? aMidi - 2 : null,
            vibrato: aLv.vibDepth > 0, vibratoDepth: aLv.vibDepth, vibratoDelay: 0.08,
          });
          this.lastLead2Midi = midi;
        }
      }

      // ==================================================================
      // 4. CRISP DRIVING C64 CRACKTRO DRUMS + CLEAN BAR-4/8 FILLS
      // ==================================================================
      if (preDrop) {
        if (s === 15) this.engine.playDrum('snare', evAt, 0.96, 1.15);
        return;
      }
      if (this.barInSection === 0 && s === 0) this.engine.playDrum('crash', evAt, 0.86, 1.0);

      const kit = DRUM_KITS[this.drumKitIdx % DRUM_KITS.length];
      const dp = sec.drums === 'half' ? HALF_DRUMS : (sec.drums === 'chorus' ? kit.chorus : kit.verse);
      const isPhraseEnd = (this.barInSection % 4 === 3);
      if (isPhraseEnd && s >= 12 && !sec.ballad) {
        const fs = s - 12;
        if (this.fillType === 0) {
          if (fs === 0 || fs === 2) this.engine.playDrum('snare', evAt, 0.92, 1.0 + fs * 0.05);
          if (fs === 1 || fs === 3) this.engine.playDrum('tom', evAt, 0.88, 1.15 - fs * 0.14);
        } else if (this.fillType === 1) {
          this.engine.playDrum('snare', evAt, 0.76 + fs * 0.07, 1.0 + fs * 0.06);
          if (fs >= 2) this.engine.playDrum('snare', evAt + stepDur * 0.5, 0.75, 1.22);
        } else if (this.fillType === 2) {
          if (fs === 0) this.engine.playDrum('kick', evAt, 0.95);
          if (fs === 1 || fs === 3) this.engine.playDrum('rim', evAt, 0.84, 1.1);
          if (fs === 2) this.engine.playDrum('snare', evAt, 0.95, 1.05);
        } else {
          if (fs === 0 || fs === 3) this.engine.playDrum('tom', evAt, 0.90, fs === 0 ? 1.22 : 0.86);
          if (fs === 2) this.engine.playDrum('kick', evAt, 0.92);
        }
      } else {
        if (dp.kick?.[s])  this.engine.playDrum('kick', evAt, 0.96);
        if (dp.snare?.[s]) this.engine.playDrum('snare', evAt, 0.92);
        if (dp.ghost?.[s]) this.engine.playDrum('ghost', evAt, 0.62);
        if (dp.rim?.[s])   this.engine.playDrum('rim', evAt, 0.62);
        if (dp.ohat?.[s])  this.engine.playDrum('ohat', evAt, 0.66);
        else if (dp.hat?.[s]) this.engine.playDrum('hat', evAt, 0.56);
      }
    }
  }

  KeygenComposer.STATES = STATES;
  window.KeygenComposer = KeygenComposer;
})();
