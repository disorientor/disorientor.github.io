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

import {
  ARTIFACT_MODELS,
  DRUM_KIT_NAMES,
  DSP_ROUTINGS,
  GLITCH_FX_MODELS,
  IDM_MODEL_NAMES,
  KICK_RECIPE_NAMES,
  PSYCHO_MODELS,
  computeCameraBasis,
  evaluateSDF,
  hexToTape,
  morphTapes,
  tapeToHex,
} from '../sdf/sdf-vm.js';

export const SCENE_SLOTS = 8;
export const STEP_COUNT = 16;
export const STEP_RING_ARC = 2.15; // ~123° spacious monolith arc (~42cm spacing between pillars — zero clumping!)
export const MAX_TOTEMS = 4;
export const TOTEM_NAMES = ['SUB DRONE', 'EUCLID BELL', 'ACID PULSE', 'SHIMMER'];
const STORAGE_KEY = 'haecceity_sdf_studio_set_v3';

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function hzToMidi(hz) {
  return Math.round(69 + 12 * Math.log2(Math.max(16, hz) / 440));
}

export function midiToName(midi) {
  const m = Math.round(midi);
  const oct = Math.floor(m / 12) - 1;
  return `${NOTE_NAMES[((m % 12) + 12) % 12]}${oct}`;
}

// All 9 Editable Sequencer Lanes mapped to Haecceity's Kick + all 8 DrumVoice slots
export const PATTERN_LANES = [
  { id: 'kick',    label: 'KCK', drumSlot: -1 },
  { id: 'sub',     label: 'SUB', drumSlot: 0 },
  { id: 'snare',   label: 'SNR', drumSlot: 1 },
  { id: 'ghost',   label: 'GST', drumSlot: 2 },
  { id: 'hat',     label: 'CHH', drumSlot: 3 },
  { id: 'openhat', label: 'OHH', drumSlot: 4 },
  { id: 'perc',    label: 'PRC', drumSlot: 5 },
  { id: 'tom',     label: 'TOM', drumSlot: 6 },
  { id: 'crash',   label: 'CRS', drumSlot: 7 },
];

// 6 Visible, Directly Editable 3D Sound Source Beacons floating around every sector
export const SOUND_SOURCES = [
  { id: 'kick',     label: 'KICK',  color: '#ff5436', rgb: [1.00, 0.33, 0.21], offset: [-3.1, 1.05, -2.2] },
  { id: 'drum',     label: 'BREAK', color: '#3ad8e8', rgb: [0.23, 0.85, 0.91], offset: [-4.0, 1.70,  0.5] },
  { id: 'idm',      label: 'IDM',   color: '#a8ff3e', rgb: [0.66, 1.00, 0.24], offset: [-2.1, 2.35, -3.5] },
  { id: 'unstable', label: 'SYNTH', color: '#c47cff', rgb: [0.77, 0.49, 1.00], offset: [ 3.2, 1.65, -2.2] },
  { id: 'fx',       label: 'FX',    color: '#ece535', rgb: [0.93, 0.90, 0.21], offset: [ 4.0, 2.25,  0.5] },
  { id: 'chamber',  label: 'ROOM',  color: '#62f7c8', rgb: [0.38, 0.97, 0.78], offset: [ 0.0, 2.95, -3.4] },
];

// 6 Beat-Quantized Amen Break Fragments for Weapon 2 (BREAK SHOTGUN)
// Built specifically for Haecceity's Kit 10 (AMEN VAULT):
//   slot 0: Break Kick   slot 1: Main Snare   slot 2: Ghost Snare   slot 3: Closed Hat/Ride
//   slot 4: Open Ride    slot 5: Metal Perc   slot 6: Break Tom     slot 7: Amen Crash
function parseAmenRow(str) {
  const out = new Array(STEP_COUNT).fill(0);
  for (let i = 0; i < STEP_COUNT && i < str.length; i++) {
    const ch = str[i];
    if (ch === 'X') out[i] = 1.0;
    else if (ch === 'x') out[i] = 0.86;
    else if (ch === 'm') out[i] = 0.62;
    else if (ch === 'g') out[i] = 0.36;
  }
  return out;
}

function parseAmenKick(str) {
  const out = new Array(STEP_COUNT).fill(0);
  for (let i = 0; i < STEP_COUNT && i < str.length; i++) {
    const ch = str[i];
    if (ch === 'X') out[i] = 2;
    else if (ch === 'x' || ch === 'm') out[i] = 1;
  }
  return out;
}

function makeAmenFragment(def) {
  return {
    id: def.id,
    name: def.name,
    kitIndex: def.kitIndex ?? 10,
    pitchShift: def.pitchShift ?? 0,
    idm: {
      model: def.idmModel ?? 5,
      alt: def.idmAlt ?? 1,
      wet: def.idmWet ?? 0.96,
      amount: def.idmAmount ?? 0.94,
      p0: def.p0 ?? 0.90,  // Roll chance (triggers breaks=[3,4,5,6,8,12])
      p1: def.p1 ?? 0.92,  // Roll density
      p2: def.p2 ?? 0.15,  // Roll every bar
      p3: def.p3 ?? 0.62,  // Roll dynamics
      p4: def.p4 ?? 0.72,  // Ghost notes
      p5: def.p5 ?? 0.64,  // Body pitch-locks
      p6: def.p6 ?? 0.56,  // Body decay choke
      p7: def.p7 ?? 0.74,  // Hit brightness
      p8: def.p8 ?? 0.76,  // Stereo comb tail
      p9: def.p9 ?? 0.76,  // Cut division
      p10: def.p10 ?? 0.86, // Cut chance
      p11: def.p11 ?? 0.72, // Cut reverse probability
      p12: def.p12 ?? 0.64, // Lag variation
      p13: def.p13 ?? 0.14, // Keep hocket mutes tight so burst stays dense
      p16: def.p16 ?? 0.22, // Tight gap
      p18: def.p18 ?? 0.80, // Cut accelerate
      p19: def.p19 ?? 0.55, // Accent protect on downbeats
      p20: 0.0,             // Zero weave suppression — edits hit immediately!
    },
    kick: parseAmenKick(def.kick),
    drums: [
      parseAmenRow(def.s0 || '................'),
      parseAmenRow(def.s1 || '................'),
      parseAmenRow(def.s2 || '................'),
      parseAmenRow(def.s3 || '................'),
      parseAmenRow(def.s4 || '................'),
      parseAmenRow(def.s5 || '................'),
      parseAmenRow(def.s6 || '................'),
      parseAmenRow(def.s7 || '................'),
    ],
  };
}

export const AMEN_BREAK_FRAGMENTS = [
  makeAmenFragment({
    id: 'amen_vault_classic',
    name: 'AMEN VAULT',
    kitIndex: 10,
    pitchShift: 0,
    idmModel: 5,
    idmAlt: 1,
    idmWet: 0.96,
    idmAmount: 0.92,
    p5: 0.42,
    p10: 0.78,
    p11: 0.58,
    // Exact Gregory Coleman Bar 1: K . K . | S . . g | . g K K | S . . g + 8th-note ride
    kick: 'X.x.......xx....',
    s0:   'X.m.......xx....',
    s1:   '....X..g.g..X..g',
    s2:   '.......m.g.....m',
    s3:   'x.x.x.x.x.x.x.x.',
    s4:   '..m...m...m...X.',
    s5:   '..........g...m.',
    s6:   '............g...',
    s7:   'X...............',
  }),
  makeAmenFragment({
    id: 'amen_razor_chop',
    name: 'AMEN RAZOR',
    kitIndex: 10,
    pitchShift: 2,
    idmModel: 5,
    idmAlt: 1,
    idmWet: 0.98,
    idmAmount: 0.96,
    p0: 0.95,
    p1: 0.96,
    p5: 0.68,
    p10: 0.92,
    p11: 0.76,
    p18: 0.88,
    kick: 'X.x.......XX....',
    s0:   'X.m.......XX....',
    s1:   '....X..g.X..X.gX',
    s2:   '..g...m.g..g..m.',
    s3:   'xmxxmxxmxxmxxmxx',
    s4:   '..m.....m....X..',
    s5:   '.....g......m..g',
    s6:   '.......m.......m',
    s7:   'X.......m.......',
  }),
  makeAmenFragment({
    id: 'amen_bar4_crash',
    name: 'AMEN CRASH',
    kitIndex: 10,
    pitchShift: 1,
    idmModel: 5,
    idmAlt: 1,
    idmWet: 0.95,
    idmAmount: 0.90,
    p5: 0.52,
    p10: 0.82,
    p11: 0.68,
    // Exact Bar 4: . g K K | S . . g | . g K+CRASH . | . . S .
    kick: '..xx......x.....',
    s0:   '..xx......x.....',
    s1:   '....X..g......X.',
    s2:   '.g.....m.g.....m',
    s3:   'x.x.x.x.x...x.x.',
    s4:   '..m...m.....X.m.',
    s5:   '..........m.....',
    s6:   '................',
    s7:   '..........X.....',
  }),
  makeAmenFragment({
    id: 'amen_gabber_chop',
    name: 'TRAMEN CHOP',
    kitIndex: 6, // Gabber / Hardcore Chop
    pitchShift: 3,
    idmModel: 5,
    idmAlt: 1,
    idmWet: 0.98,
    idmAmount: 0.98,
    p0: 0.96,
    p1: 0.98,
    p5: 0.76,
    p8: 0.84,
    p10: 0.94,
    p11: 0.80,
    p18: 0.92,
    kick: 'X..x......XX....',
    s0:   'X..x......XX....',
    s1:   '....X..g.g..X.mX',
    s2:   '..m....m..m....X',
    s3:   'xxxxxxxxxxxxxxxx',
    s4:   'X...m...X...m...',
    s5:   '......m.......m.',
    s6:   'X.........m.....',
    s7:   'X.......X.......',
  }),
  makeAmenFragment({
    id: 'amen_lift_shaft',
    name: 'LIFT SHAFT AMEN',
    kitIndex: 10,
    pitchShift: -2,
    idmModel: 4, // Hyper-cut / ghost mode
    idmAlt: 1,
    idmWet: 0.96,
    idmAmount: 0.94,
    p4: 0.85,
    p5: 0.72,
    p8: 0.88,
    p10: 0.90,
    p11: 0.78,
    // Exact Bar 3 syncopated delayed snare on step 14
    kick: 'X.x.......x.....',
    s0:   'X.m.......x.....',
    s1:   '....X..g......X.',
    s2:   '.......m.g.....m',
    s3:   'xmxmxmxmxmxmxmxm',
    s4:   '..m...m...m...X.',
    s5:   '....g.......m...',
    s6:   '............g...',
    s7:   'X...............',
  }),
  makeAmenFragment({
    id: 'amen_surgical_rush',
    name: 'SURGICAL AMEN',
    kitIndex: 4, // Surgical Blades (tight hyper-crisp breakcore chops)
    pitchShift: 4,
    idmModel: 5,
    idmAlt: 1,
    idmWet: 0.98,
    idmAmount: 0.96,
    p0: 0.96,
    p1: 0.98,
    p5: 0.82,
    p10: 0.95,
    p11: 0.82,
    p18: 0.94,
    kick: 'X.x.......XX....',
    s0:   'X.m.......XX....',
    s1:   '....X.gX..X.XXgX',
    s2:   '..g..m..g..m..m.',
    s3:   'xxxxxxxxxxxxxxxx',
    s4:   '..m...X...m...X.',
    s5:   '....g...m...g...',
    s6:   '............m...',
    s7:   'X.......X.......',
  }),
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function makeDefaultOverrides() {
  return {
    // Kick
    kickRecipe: null,
    kickPitchMidi: null,
    kickDecayMs: null,
    kickSub: null,
    kickDrive: null,
    kickClick: null,
    // Break / Drums
    kitIndex: null,
    drumPitchShift: null,
    // IDM
    idmModel: null,
    idmWet: null,
    idmAmount: null,
    // Synth (Unstable DSP + Ambient Pad)
    routingIndex: null,
    droneMidi: null,
    cutoffHz: null,
    res: null,
    fmIndex: null,
    shaperDrive: null,
    fbGain: null,
    bitDepth: null,
    srDivider: null,
    // Master FX
    glitchModel: null,
    glitchWet: null,
    chopWet: null,
    chopRate: null,
    artifactModel: null,
    artifactWet: null,
    psychoModel: null,
    psychoWet: null,
  };
}

export class DawEngine {
  constructor() {
    // Master transport & tempo lock
    this.bpmLock = null; // null = follow sector BPM; number = locked BPM (DJ-sync across sectors!)
    this.compositionLock = false; // when true, walking around NEVER scrambles your crafted track!
    this.currentBpm = 148;
    this.stepPhase = 0; // continuous 16th-note counter
    this.currentStep = 0; // 0..15
    this.barCount = 0;
    this.tapTimes = [];

    // 6-Channel Independent Stem Mixer (matches all 6 visible 3D Sound Sources!)
    this.mixer = {
      kick:     { gain: 0.66, mute: false, solo: false },
      drum:     { gain: 0.82, mute: false, solo: false },
      idm:      { gain: 0.90, mute: false, solo: false },
      unstable: { gain: 0.44, mute: false, solo: false },
      fx:       { gain: 1.00, mute: false, solo: false },
      chamber:  { gain: 0.14, mute: false, solo: false },
    };

    // Deep editable sound engine parameter overrides (null = follow sector/scene)
    this.soundOverrides = makeDefaultOverrides();
    this.lastEffectiveFrame = null;

    // 3D Sound Source visibility, Gravity-Grab physics & live Inspector focus
    this.showSoundNodes = true;
    this.selectedSourceId = 'kick';
    this.hoveredSourceId = null;
    this.soundNodePhys = SOUND_SOURCES.map(() => ({
      offset: [0, 0, 0],
      vel: [0, 0, 0],
      grabbed: false,
      thrown: false,
      doppler: 0,
    }));
    this.grabbedNodeIdx = -1;

    // Per-cell user pattern overrides across all 9 lanes
    this.stepOverrides = {};
    this.effectivePattern = {};
    for (const lane of PATTERN_LANES) {
      this.stepOverrides[lane.id] = new Array(STEP_COUNT).fill(null);
      this.effectivePattern[lane.id] = new Array(STEP_COUNT).fill(0);
    }

    // 8 Quantized Scene Bank Slots
    this.scenes = new Array(SCENE_SLOTS).fill(null);
    this.activeSceneSlot = -1;
    this.queuedSceneSlot = -1;

    // Spatial DAW #1: 3D 16-Step Sequencer Arc
    this.stepRing = {
      active: false,
      origin: [0, -1.5625, 0],
      yaw: 0,
      radius: 2.95,
      hoveredStep: -1,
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

    // Spatial DAW #3: 3D Placeable Sound Totems (up to 4 physical audio emitters in world)
    this.totems = []; // { x, y, z, type: 0..3, pitch: 0..1 }

    // Live DJ / Breakcore Performance FX state
    this.perfFx = {
      tapeStop: false,
      beatRepeatDiv: 0, // 0, 8, 16, 32
      djFilter: 0,      // -1..1
      freeze: false,
    };

    // Dual-Chamber A/B Morph Crossfader
    this.morph = {
      deckA: null,
      deckB: null,
      mix: 0,
      active: false,
    };

    // Weapon 2 (BREAK SHOTGUN): Beat-quantized BPM-synced Amen Break replacement burst
    this.amenBurst = {
      state: 'idle', // 'idle' | 'queued' | 'active'
      fragmentIdx: -1,
      fragment: null,
      targetKind: null, // 'soundSource' | 'stepPillar' | 'architecture' | 'enemy' | 'sampleOrb' | 'totem'
      targetId: null,
      targetLabel: '',
      stepsTotal: 8,
      stepsRemaining: 0,
      stepOffset: 0,
    };
    this._amenFragCursor = -1;
    this._audioClockActive = false;

    // Pre-allocated uniform buffers for WebGL2 renderer
    this.stepRingOriginVec = new Float32Array(4); // (x, floorH, z, active)
    this.stepRingMetaVec = new Float32Array(4);   // (yaw, currentStep, radius, 0)
    this.stepHeightsArr = new Float32Array(STEP_COUNT);
    this.pathOrbVec = new Float32Array(4);        // (x, y, z, mode: 0/1/2)
    this.pathNodesArr = new Float32Array(8 * 4);  // 8 spline markers
    this.totemPosTypeArr = new Float32Array(MAX_TOTEMS * 4); // (x, y, z, active ? type+1 : 0)
    this.totemMetaArr = new Float32Array(MAX_TOTEMS * 4);    // (pitch, pulse, 0, 0)
    this.soundNodesPosArr = new Float32Array(6 * 4);         // (x, y, z, activeRadius)
    this.soundNodesStateArr = new Float32Array(6 * 4);       // (peakLevel, muted, hovered, soloed)
  }

  getBeatPhase() {
    return (this.stepPhase * 0.25) % 1;
  }

  isOnBeatWindow(tolerance = 0.22) {
    // Reward firing near quarter-notes OR eighth-notes!
    const p8 = (this.stepPhase * 0.5) % 1;
    const dist = Math.min(p8, 1.0 - p8);
    return dist <= tolerance;
  }

  isPerfInsertActive() {
    return !!(this.perfFx.tapeStop || this.perfFx.beatRepeatDiv > 0 || Math.abs(this.perfFx.djFilter) > 0.015);
  }

  setPerfFx(patch) {
    if (!patch) return this.perfFx;
    if (typeof patch.tapeStop === 'boolean') this.perfFx.tapeStop = patch.tapeStop;
    if (typeof patch.beatRepeatDiv === 'number') this.perfFx.beatRepeatDiv = patch.beatRepeatDiv | 0;
    if (typeof patch.djFilter === 'number') this.perfFx.djFilter = clamp(patch.djFilter, -1, 1);
    if (typeof patch.freeze === 'boolean') this.perfFx.freeze = patch.freeze;
    return this.perfFx;
  }

  // =========================================================================
  // SPATIAL DAW #3: 3D PLACEABLE SOUND TOTEMS
  // =========================================================================
  placeTotem(pos, type = null) {
    if (!Array.isArray(pos)) return null;
    const nextType = typeof type === 'number' ? ((type | 0) & 3) : (this.totems.length % 4);
    const totem = {
      x: pos[0],
      y: pos[1],
      z: pos[2],
      type: nextType,
      pitch: 0.5,
    };
    if (this.totems.length >= MAX_TOTEMS) this.totems.shift();
    this.totems.push(totem);
    this.packUniforms();
    return totem;
  }

  clearTotems() {
    this.totems = [];
    this.packUniforms();
  }

  pickTotemAtNdc(cam, ndcX, ndcY, aspect) {
    if (this.totems.length === 0) return null;
    const basis = computeCameraBasis(cam);
    const ux = ndcX * aspect;
    const uy = ndcY;
    let rdx = basis.forward[0] * basis.fovScale + basis.right[0] * ux + basis.up[0] * uy;
    let rdy = basis.forward[1] * basis.fovScale + basis.right[1] * ux + basis.up[1] * uy;
    let rdz = basis.forward[2] * basis.fovScale + basis.right[2] * ux + basis.up[2] * uy;
    const inv = 1 / Math.max(1e-6, Math.hypot(rdx, rdy, rdz));
    rdx *= inv; rdy *= inv; rdz *= inv;

    const rox = basis.ro[0], roy = basis.ro[1], roz = basis.ro[2];
    let bestT = Infinity;
    let bestIdx = -1;
    let bestPos = null;

    for (let i = 0; i < this.totems.length; i++) {
      const tm = this.totems[i];
      const hitR = 0.52;
      const ocx = rox - tm.x;
      const ocy = roy - tm.y;
      const ocz = roz - tm.z;
      const b = ocx * rdx + ocy * rdy + ocz * rdz;
      const c = ocx * ocx + ocy * ocy + ocz * ocz - hitR * hitR;
      const disc = b * b - c;
      if (disc < 0) continue;
      const t = -b - Math.sqrt(disc);
      if (t > 0.2 && t < bestT) {
        bestT = t;
        bestIdx = i;
        bestPos = [rox + rdx * t, roy + rdy * t, roz + rdz * t];
      }
    }

    if (bestIdx < 0) return null;
    return { hit: true, index: bestIdx, totem: this.totems[bestIdx], t: bestT, pos: bestPos };
  }

  editTotem(idx, toolId, { alt = false } = {}) {
    if (idx < 0 || idx >= this.totems.length) return { removed: false };
    const tm = this.totems[idx];
    if (toolId === 'nop' || (toolId === 'carve' && !alt)) {
      this.totems.splice(idx, 1);
      this.packUniforms();
      return { removed: true };
    }
    if (toolId === 'stretch') {
      tm.pitch = clamp(tm.pitch + (alt ? -0.12 : 0.12), 0, 1);
    } else {
      tm.type = (tm.type + (alt ? 3 : 1)) & 3;
    }
    this.packUniforms();
    return { removed: false, totem: tm };
  }

  getTotemAudioCues(cam) {
    const camRightX = Math.cos(cam.yaw || 0);
    const camRightZ = Math.sin(cam.yaw || 0);
    return this.totems.map((tm) => {
      const rx = tm.x - cam.pos[0];
      const rz = tm.z - cam.pos[2];
      const dist = Math.hypot(rx, tm.y - cam.pos[1], rz);
      const pan = clamp((rx * camRightX + rz * camRightZ) / Math.max(1.0, Math.hypot(rx, rz)), -1, 1);
      return { active: true, type: tm.type, pan, dist, pitch: tm.pitch };
    });
  }

  // =========================================================================
  // SPATIAL DAW #4: 6 VISIBLE, DIRECTLY EDITABLE 3D SOUND SOURCE BEACONS
  // =========================================================================
  getSoundNodeWorldPos(idx, sectorOrigin = [0, 0, 0], floorH = -1.5625) {
    const def = SOUND_SOURCES[idx];
    if (!def) return [0, 0, 0];
    const dyn = this.soundNodePhys?.[idx]?.offset || [0, 0, 0];
    return [
      sectorOrigin[0] + def.offset[0] + dyn[0],
      floorH + def.offset[1] + dyn[1],
      sectorOrigin[2] + def.offset[2] + dyn[2],
    ];
  }

  grabSoundNode(idx) {
    if (idx < 0 || idx >= SOUND_SOURCES.length) return false;
    this.releaseGrabbedNode(null, 0);
    const p = this.soundNodePhys[idx];
    p.grabbed = true;
    p.thrown = false;
    p.vel = [0, 0, 0];
    this.grabbedNodeIdx = idx;
    this.selectedSourceId = SOUND_SOURCES[idx].id;
    return true;
  }

  releaseGrabbedNode(cam = null, throwSpeed = 0) {
    if (this.grabbedNodeIdx < 0) return null;
    const idx = this.grabbedNodeIdx;
    const p = this.soundNodePhys[idx];
    this.grabbedNodeIdx = -1;
    p.grabbed = false;
    if (cam && throwSpeed > 0.5) {
      const basis = computeCameraBasis(cam);
      p.vel = [
        basis.forward[0] * throwSpeed,
        basis.forward[1] * throwSpeed + 2.2,
        basis.forward[2] * throwSpeed,
      ];
      p.thrown = true;
    } else {
      p.thrown = true;
    }
    return { index: idx, source: SOUND_SOURCES[idx] };
  }

  stepSoundNodePhysics(dt, cam, tape, sectorOrigin = [0, 0, 0], floorH = -1.5625, { onImpact = null } = {}) {
    let maxDoppler = 0;
    const basis = cam ? computeCameraBasis(cam) : null;

    for (let i = 0; i < SOUND_SOURCES.length; i++) {
      const p = this.soundNodePhys[i];
      const def = SOUND_SOURCES[i];
      const baseX = sectorOrigin[0] + def.offset[0];
      const baseY = floorH + def.offset[1];
      const baseZ = sectorOrigin[2] + def.offset[2];

      if (p.grabbed && basis) {
        const holdDist = 2.45;
        const tx = basis.ro[0] + basis.forward[0] * holdDist;
        const ty = Math.max(floorH + 0.55, basis.ro[1] + basis.forward[1] * holdDist);
        const tz = basis.ro[2] + basis.forward[2] * holdDist;
        const targetOx = tx - baseX;
        const targetOy = ty - baseY;
        const targetOz = tz - baseZ;
        const k = Math.min(1, dt * 16.0);
        const prevOx = p.offset[0], prevOy = p.offset[1], prevOz = p.offset[2];
        p.offset[0] += (targetOx - p.offset[0]) * k;
        p.offset[1] += (targetOy - p.offset[1]) * k;
        p.offset[2] += (targetOz - p.offset[2]) * k;
        p.vel[0] = (p.offset[0] - prevOx) / Math.max(0.004, dt);
        p.vel[1] = (p.offset[1] - prevOy) / Math.max(0.004, dt);
        p.vel[2] = (p.offset[2] - prevOz) / Math.max(0.004, dt);
        p.doppler = clamp((p.offset[1] * 0.25), -1, 1);
        maxDoppler = Math.abs(p.doppler) > Math.abs(maxDoppler) ? p.doppler : maxDoppler;
        continue;
      }

      if (p.thrown) {
        p.vel[1] -= 7.4 * dt; // physical gravity arc!
        p.offset[0] += p.vel[0] * dt;
        p.offset[1] += p.vel[1] * dt;
        p.offset[2] += p.vel[2] * dt;

        const wx = baseX + p.offset[0];
        const wy = baseY + p.offset[1];
        const wz = baseZ + p.offset[2];
        const speed = Math.hypot(p.vel[0], p.vel[1], p.vel[2]);

        // Live radial Doppler shift relative to camera!
        if (basis && speed > 0.4) {
          const rx = wx - basis.ro[0];
          const ry = wy - basis.ro[1];
          const rz = wz - basis.ro[2];
          const rLen = Math.hypot(rx, ry, rz) || 1;
          const radialVel = (p.vel[0] * rx + p.vel[1] * ry + p.vel[2] * rz) / rLen;
          p.doppler = clamp(-radialVel * 0.11, -1.0, 1.0);
          if (Math.abs(p.doppler) > Math.abs(maxDoppler)) maxDoppler = p.doppler;
        }

        // Floor or SDF wall collision bounce + audio impact burst!
        let collided = false;
        if (wy < floorH + 0.48) {
          p.offset[1] = (floorH + 0.48) - baseY;
          p.vel[1] = Math.abs(p.vel[1]) * 0.52;
          p.vel[0] *= 0.72;
          p.vel[2] *= 0.72;
          collided = speed > 2.2;
        } else if (tape) {
          const sdf = evaluateSDF(tape, wx, wy, wz, sectorOrigin);
          if (sdf.d < 0.42 && speed > 1.8) {
            p.vel[0] = -p.vel[0] * 0.55;
            p.vel[1] = Math.abs(p.vel[1]) * 0.45 + 1.2;
            p.vel[2] = -p.vel[2] * 0.55;
            collided = true;
          }
        }

        if (collided && onImpact) {
          onImpact({ index: i, source: def, pos: [wx, wy, wz], speed });
        }

        // Gentle spring-return once momentum dies down or out of sector range
        const offDist = Math.hypot(p.offset[0], p.offset[1], p.offset[2]);
        if (speed < 1.1 || offDist > 12.0) {
          p.thrown = false;
        }
      } else {
        // Elastic return toward anchor so thrown orbs gracefully rejoin the room
        const ret = Math.exp(-dt * 2.2);
        p.offset[0] *= ret;
        p.offset[1] *= ret;
        p.offset[2] *= ret;
        p.vel[0] *= 0.8;
        p.vel[1] *= 0.8;
        p.vel[2] *= 0.8;
        p.doppler *= ret;
      }
    }

    return { maxDoppler };
  }

  pickSoundNodeAtNdc(cam, ndcX, ndcY, aspect, sectorOrigin = [0, 0, 0], floorH = -1.5625) {
    if (!this.showSoundNodes) return null;
    const basis = computeCameraBasis(cam);
    const ux = ndcX * aspect;
    const uy = ndcY;
    let rdx = basis.forward[0] * basis.fovScale + basis.right[0] * ux + basis.up[0] * uy;
    let rdy = basis.forward[1] * basis.fovScale + basis.right[1] * ux + basis.up[1] * uy;
    let rdz = basis.forward[2] * basis.fovScale + basis.right[2] * ux + basis.up[2] * uy;
    const inv = 1 / Math.max(1e-6, Math.hypot(rdx, rdy, rdz));
    rdx *= inv; rdy *= inv; rdz *= inv;

    const rox = basis.ro[0], roy = basis.ro[1], roz = basis.ro[2];
    let bestT = Infinity;
    let bestIdx = -1;
    let bestPos = null;

    for (let i = 0; i < SOUND_SOURCES.length; i++) {
      const [nx, ny, nz] = this.getSoundNodeWorldPos(i, sectorOrigin, floorH);
      const hitR = 0.64;
      const ocx = rox - nx;
      const ocy = roy - ny;
      const ocz = roz - nz;
      const b = ocx * rdx + ocy * rdy + ocz * rdz;
      const c = ocx * ocx + ocy * ocy + ocz * ocz - hitR * hitR;
      const disc = b * b - c;
      if (disc < 0) continue;
      const t = -b - Math.sqrt(disc);
      if (t > 0.2 && t < bestT) {
        bestT = t;
        bestIdx = i;
        bestPos = [rox + rdx * t, roy + rdy * t, roz + rdz * t];
      }
    }

    if (bestIdx < 0) return null;
    return {
      hit: true,
      index: bestIdx,
      source: SOUND_SOURCES[bestIdx],
      sourceId: SOUND_SOURCES[bestIdx].id,
      t: bestT,
      pos: bestPos,
    };
  }

  packSoundNodes(sectorOrigin = [0, 0, 0], floorH = -1.5625, peaks = {}) {
    this.soundNodesPosArr.fill(0);
    this.soundNodesStateArr.fill(0);
    if (!this.showSoundNodes) return;

    const anySolo = Object.values(this.mixer).some((ch) => ch.solo);
    for (let i = 0; i < SOUND_SOURCES.length; i++) {
      const src = SOUND_SOURCES[i];
      const [nx, ny, nz] = this.getSoundNodeWorldPos(i, sectorOrigin, floorH);
      const o = i * 4;
      this.soundNodesPosArr[o] = nx;
      this.soundNodesPosArr[o + 1] = ny;
      this.soundNodesPosArr[o + 2] = nz;
      this.soundNodesPosArr[o + 3] = 0.44; // base radius

      const ch = this.mixer[src.id];
      const ab = this.amenBurst;
      const isAmenTarget = ab && ab.state !== 'idle' && ab.targetKind === 'soundSource' && ab.targetId === src.id;
      const isMuted = isAmenTarget ? false : (ch ? (ch.mute || (anySolo && !ch.solo)) : false);
      const basePeak = clamp(Number(peaks[src.id]) || 0, 0, 1.4);
      const peakVal = isAmenTarget && ab.state === 'active'
        ? Math.max(0.95, clamp(Number(peaks.drum) || 0, 0, 1.4))
        : basePeak;
      this.soundNodesStateArr[o] = isMuted ? 0 : peakVal;
      this.soundNodesStateArr[o + 1] = isMuted ? 1.0 : 0.0;
      this.soundNodesStateArr[o + 2] = (this.hoveredSourceId === src.id || this.selectedSourceId === src.id || isAmenTarget) ? 1.0 : 0.0;
      this.soundNodesStateArr[o + 3] = ch?.solo ? 1.0 : 0.0;
    }
  }

  getSoundSourceSummary(sourceId, frame = null) {
    const f = frame || this.lastEffectiveFrame || {};
    const ov = this.soundOverrides;
    if (sourceId === 'kick') {
      const rec = ov.kickRecipe ?? f.kick?.recipe ?? 0;
      const midi = ov.kickPitchMidi ?? f.kick?.pitchMidi ?? 34;
      const name = (KICK_RECIPE_NAMES[rec] || 'KICK').replace(/^\d+\s+/, '');
      return `${name} · ${midiToName(midi)}`;
    }
    if (sourceId === 'drum') {
      const kit = ov.kitIndex ?? f.kitIndex ?? 0;
      const pitch = ov.drumPitchShift ?? f.drumPitchShift ?? 0;
      const name = (DRUM_KIT_NAMES[kit] || 'KIT').replace(/^\d+\s+/, '');
      return `${name}${pitch ? ` ${pitch > 0 ? '+' : ''}${Math.round(pitch)}st` : ''}`;
    }
    if (sourceId === 'idm') {
      const m = ov.idmModel ?? f.idm?.model ?? 0;
      const w = Math.round((ov.idmWet ?? f.idm?.wet ?? 0) * 100);
      const name = (IDM_MODEL_NAMES[m] || 'IDM').replace(/^\d+\s+/, '');
      return `${name} · ${w}%`;
    }
    if (sourceId === 'unstable') {
      const rt = ov.routingIndex ?? f.unstableDsp?.routingIndex ?? 0;
      const hz = ov.droneMidi !== null ? midiToHz(ov.droneMidi) : (f.unstableDsp?.droneBaseHz ?? 55);
      const cut = Math.round(ov.cutoffHz ?? f.unstableDsp?.ambientPreset?.cutoff ?? 1400);
      return `${midiToName(hzToMidi(hz))} · ${cut}Hz · R${rt}`;
    }
    if (sourceId === 'fx') {
      const gm = ov.glitchModel ?? f.glitch?.model ?? 0;
      const gw = Math.round((ov.glitchWet ?? f.glitch?.wet ?? 0) * 100);
      const name = (GLITCH_FX_MODELS[gm] || 'FX').replace(/^\d+\s+/, '');
      return `${name} · ${gw}%`;
    }
    if (sourceId === 'chamber') {
      const g = Math.round((this.mixer.chamber?.gain ?? 0.14) * 100);
      return this.perfFx.freeze ? `FROZEN · ${g}%` : `FDN ROOM · ${g}%`;
    }
    return '';
  }

  setSoundOverride(key, val) {
    if (!(key in this.soundOverrides)) return;
    this.soundOverrides[key] = val;
  }

  clearSoundOverrides(sourceId = null) {
    if (!sourceId) {
      this.soundOverrides = makeDefaultOverrides();
      return;
    }
    const groups = {
      kick: ['kickRecipe', 'kickPitchMidi', 'kickDecayMs', 'kickSub', 'kickDrive', 'kickClick'],
      drum: ['kitIndex', 'drumPitchShift'],
      idm: ['idmModel', 'idmWet', 'idmAmount'],
      unstable: ['routingIndex', 'droneMidi', 'cutoffHz', 'res', 'fmIndex', 'shaperDrive', 'fbGain', 'bitDepth', 'srDivider'],
      fx: ['glitchModel', 'glitchWet', 'chopWet', 'chopRate', 'artifactModel', 'artifactWet', 'psychoModel', 'psychoWet'],
    };
    const keys = groups[sourceId] || [];
    for (const k of keys) this.soundOverrides[k] = null;
  }

  lockCurrentSound(frame) {
    const f = frame || this.lastEffectiveFrame;
    if (!f) return;
    this.compositionLock = true;
    this.setBpmLock(f.bpm || this.currentBpm);
    const ov = this.soundOverrides;
    if (ov.kickRecipe === null) ov.kickRecipe = f.kick?.recipe ?? 0;
    if (ov.kickPitchMidi === null) ov.kickPitchMidi = f.kick?.pitchMidi ?? 34;
    if (ov.kickDecayMs === null) ov.kickDecayMs = f.kick?.decayMs ?? 300;
    if (ov.kickSub === null) ov.kickSub = f.kick?.sub ?? 0.72;
    if (ov.kickDrive === null) ov.kickDrive = f.kick?.drive1 ?? 0.45;
    if (ov.kickClick === null) ov.kickClick = f.kick?.click ?? 0.9;
    if (ov.kitIndex === null) ov.kitIndex = f.kitIndex ?? 0;
    if (ov.drumPitchShift === null) ov.drumPitchShift = f.drumPitchShift ?? 0;
    if (ov.idmModel === null) ov.idmModel = f.idm?.model ?? 0;
    if (ov.idmWet === null) ov.idmWet = f.idm?.wet ?? 0.4;
    if (ov.idmAmount === null) ov.idmAmount = f.idm?.amount ?? 0.4;
    if (ov.routingIndex === null) ov.routingIndex = f.unstableDsp?.routingIndex ?? 0;
    if (ov.droneMidi === null) ov.droneMidi = hzToMidi(f.unstableDsp?.droneBaseHz ?? 55);
    if (ov.cutoffHz === null) ov.cutoffHz = f.unstableDsp?.ambientPreset?.cutoff ?? 1600;
    if (ov.res === null) ov.res = f.unstableDsp?.ambientPreset?.res ?? 0.25;
    if (ov.fmIndex === null) ov.fmIndex = f.unstableParams?.fmIndex ?? 0.8;
    if (ov.shaperDrive === null) ov.shaperDrive = f.unstableParams?.shaperDrive ?? 0.3;
    if (ov.fbGain === null) ov.fbGain = f.unstableParams?.fbGain ?? 0.25;
    if (ov.bitDepth === null) ov.bitDepth = f.unstableDsp?.bitDepth ?? 16;
    if (ov.srDivider === null) ov.srDivider = f.unstableDsp?.srDivider ?? 1;
    if (ov.glitchModel === null) ov.glitchModel = f.glitch?.model ?? 0;
    if (ov.glitchWet === null) ov.glitchWet = f.glitch?.wet ?? 0;
    if (ov.chopWet === null) ov.chopWet = f.chopScrew?.wet ?? 0;
    if (ov.artifactModel === null) ov.artifactModel = f.artifact?.model ?? 0;
    if (ov.artifactWet === null) ov.artifactWet = f.artifact?.wet ?? 0;
    if (ov.psychoModel === null) ov.psychoModel = f.psychoacoustics?.model ?? 0;
    if (ov.psychoWet === null) ov.psychoWet = f.psychoacoustics?.wet ?? 0;
    // Pin current 9x16 step patterns too so walking never changes your groove!
    for (const lane of PATTERN_LANES) {
      for (let s = 0; s < STEP_COUNT; s++) {
        if (this.stepOverrides[lane.id][s] === null) {
          this.stepOverrides[lane.id][s] = this.effectivePattern[lane.id][s] || 0;
        }
      }
    }
  }

  /**
   * Shoot ANY 3D Sound Source Beacon directly in-world with Weapons 1-6 to shape its exact voice!
   */
  editSoundNodeWithWeapon(sourceId, toolId, { alt = false, frame = null } = {}) {
    const f = frame || this.lastEffectiveFrame || {};
    const ov = this.soundOverrides;
    const dir = alt ? -1 : 1;
    this.selectedSourceId = sourceId;

    // 2:SUB -> LMB toggles MUTE, RMB toggles SOLO!
    if (toolId === 'carve') {
      if (alt) this.toggleStemSolo(sourceId);
      else this.toggleStemMute(sourceId);
      return `${sourceId.toUpperCase()} ${this.mixer[sourceId]?.solo ? 'SOLO' : (this.mixer[sourceId]?.mute ? 'MUTED' : 'ACTIVE')}`;
    }

    // 6:NULL -> LMB resets & mutes stem, RMB restores/unmutes!
    if (toolId === 'nop') {
      if (alt) {
        if (this.mixer[sourceId]) this.mixer[sourceId].mute = false;
        this.clearSoundOverrides(sourceId);
        return `${sourceId.toUpperCase()} RESTORED`;
      }
      if (this.mixer[sourceId]) this.mixer[sourceId].mute = true;
      return `${sourceId.toUpperCase()} MUTED`;
    }

    // 1:MUT -> Cycles the engine / kit / recipe / routing / model cleanly!
    if (toolId === 'mutate') {
      if (sourceId === 'kick') {
        const cur = ov.kickRecipe ?? f.kick?.recipe ?? 0;
        ov.kickRecipe = (cur + dir + 8) % 8;
      } else if (sourceId === 'drum') {
        const cur = ov.kitIndex ?? f.kitIndex ?? 0;
        ov.kitIndex = (cur + dir + 12) % 12;
      } else if (sourceId === 'idm') {
        const cur = ov.idmModel ?? f.idm?.model ?? 0;
        ov.idmModel = (cur + dir + 7) % 7;
        ov.idmWet = Math.max(ov.idmWet ?? f.idm?.wet ?? 0.55, 0.55);
      } else if (sourceId === 'unstable') {
        const cur = ov.routingIndex ?? f.unstableDsp?.routingIndex ?? 0;
        ov.routingIndex = (cur + dir + 8) % 8;
      } else if (sourceId === 'fx') {
        const cur = ov.glitchModel ?? f.glitch?.model ?? 0;
        ov.glitchModel = (cur + dir + 6) % 6;
        ov.glitchWet = Math.max(ov.glitchWet ?? f.glitch?.wet ?? 0.5, 0.45);
      } else if (sourceId === 'chamber') {
        this.perfFx.freeze = !this.perfFx.freeze;
      }
      return this.getSoundSourceSummary(sourceId, f);
    }

    // 3:±P -> Tunes Pitch / Cutoff / Gain!
    if (toolId === 'stretch') {
      return this.scrubSoundNodeParam(sourceId, dir, { frame: f });
    }

    // 4:WRP -> Drives FM / Distortion / Stutter intensity!
    if (toolId === 'warp') {
      if (sourceId === 'kick') {
        ov.kickDrive = clamp((ov.kickDrive ?? f.kick?.drive1 ?? 0.4) + dir * 0.22, 0, 1);
      } else if (sourceId === 'drum') {
        this.fillEuclideanLane('snare', alt ? 2 : 5, 16, 0.92);
      } else if (sourceId === 'idm') {
        ov.idmAmount = clamp((ov.idmAmount ?? f.idm?.amount ?? 0.4) + dir * 0.22, 0, 1);
        ov.idmWet = clamp((ov.idmWet ?? f.idm?.wet ?? 0.4) + dir * 0.20, 0, 1);
      } else if (sourceId === 'unstable') {
        ov.fmIndex = clamp((ov.fmIndex ?? f.unstableParams?.fmIndex ?? 0.8) + dir * 0.75, 0, 5.5);
        ov.shaperDrive = clamp((ov.shaperDrive ?? f.unstableParams?.shaperDrive ?? 0.3) + dir * 0.20, 0, 1);
      } else if (sourceId === 'fx') {
        ov.chopWet = clamp((ov.chopWet ?? f.chopScrew?.wet ?? 0) + dir * 0.25, 0, 0.95);
      } else if (sourceId === 'chamber') {
        this.setStemGain('chamber', (this.mixer.chamber.gain || 0.14) + dir * 0.12);
      }
      return this.getSoundSourceSummary(sourceId, f);
    }

    // 5:XOR -> Euclidean groove burst / bitcrush!
    if (toolId === 'xor') {
      if (sourceId === 'kick') {
        this.fillEuclideanLane('kick', alt ? 4 : 5, 16, 2);
      } else if (sourceId === 'drum') {
        this.fillEuclideanLane('hat', alt ? 8 : 11, 16, 0.82);
        this.fillEuclideanLane('perc', alt ? 3 : 7, 16, 0.76);
      } else if (sourceId === 'unstable') {
        ov.bitDepth = alt ? 16 : clamp((ov.bitDepth ?? f.unstableDsp?.bitDepth ?? 16) - 3, 4, 16);
      } else if (sourceId === 'fx') {
        ov.glitchWet = alt ? 0 : clamp((ov.glitchWet ?? f.glitch?.wet ?? 0.2) + 0.3, 0, 0.95);
      }
      return this.getSoundSourceSummary(sourceId, f);
    }

    return this.getSoundSourceSummary(sourceId, f);
  }

  /**
   * Mouse-wheel scrub directly on any 3D Sound Source Beacon!
   */
  scrubSoundNodeParam(sourceId, dir, { shift = false, alt = false, frame = null } = {}) {
    const f = frame || this.lastEffectiveFrame || {};
    const ov = this.soundOverrides;
    const s = dir >= 0 ? 1 : -1;
    this.selectedSourceId = sourceId;

    if (sourceId === 'kick') {
      if (shift) ov.kickDecayMs = clamp((ov.kickDecayMs ?? f.kick?.decayMs ?? 300) + s * 45, 80, 950);
      else if (alt) ov.kickDrive = clamp((ov.kickDrive ?? f.kick?.drive1 ?? 0.45) + s * 0.08, 0, 1);
      else ov.kickPitchMidi = clamp((ov.kickPitchMidi ?? f.kick?.pitchMidi ?? 34) + s, 22, 56);
    } else if (sourceId === 'drum') {
      if (shift) this.setStemGain('drum', (this.mixer.drum.gain ?? 0.82) + s * 0.08);
      else ov.drumPitchShift = clamp((ov.drumPitchShift ?? f.drumPitchShift ?? 0) + s, -12, 12);
    } else if (sourceId === 'idm') {
      if (shift) ov.idmAmount = clamp((ov.idmAmount ?? f.idm?.amount ?? 0.4) + s * 0.08, 0, 1);
      else ov.idmWet = clamp((ov.idmWet ?? f.idm?.wet ?? 0.4) + s * 0.08, 0, 1);
    } else if (sourceId === 'unstable') {
      if (shift) {
        const curM = ov.droneMidi ?? hzToMidi(f.unstableDsp?.droneBaseHz ?? 55);
        ov.droneMidi = clamp(curM + s, 24, 72);
      } else if (alt) {
        ov.fmIndex = clamp((ov.fmIndex ?? f.unstableParams?.fmIndex ?? 0.8) + s * 0.35, 0, 5.5);
      } else {
        const curC = ov.cutoffHz ?? f.unstableDsp?.ambientPreset?.cutoff ?? 1600;
        ov.cutoffHz = Math.round(clamp(curC * (s > 0 ? 1.18 : 0.84), 120, 7600));
      }
    } else if (sourceId === 'fx') {
      if (shift) ov.chopWet = clamp((ov.chopWet ?? f.chopScrew?.wet ?? 0) + s * 0.08, 0, 1);
      else ov.glitchWet = clamp((ov.glitchWet ?? f.glitch?.wet ?? 0) + s * 0.08, 0, 1);
    } else if (sourceId === 'chamber') {
      this.setStemGain('chamber', (this.mixer.chamber.gain ?? 0.14) + s * 0.06);
    }
    return this.getSoundSourceSummary(sourceId, f);
  }

  // =========================================================================
  // DUAL-CHAMBER A/B MORPH CROSSFADER
  // =========================================================================
  captureMorphDeck(which, snapshot) {
    if (!snapshot || !snapshot.tape) return null;
    const copy = {
      tape: new Uint8Array(snapshot.tape),
      seed16: snapshot.seed16 ?? 0xdead,
      archetype: snapshot.archetype ?? 0,
      breakCycleIdx: snapshot.breakCycleIdx ?? -1,
      soundCfg: { ...(snapshot.soundCfg || {}) },
      weaponMod: { ...(snapshot.weaponMod || {}) },
      label: snapshot.label || `DECK ${which}`,
    };
    if (which === 'A') this.morph.deckA = copy;
    else this.morph.deckB = copy;
    this.morph.active = !!(this.morph.deckA && this.morph.deckB);
    return copy;
  }

  setMorphMix(val) {
    this.morph.mix = clamp(Number(val) || 0, 0, 1);
    if (!this.morph.deckA || !this.morph.deckB) return null;
    this.morph.active = true;
    return {
      tape: morphTapes(this.morph.deckA.tape, this.morph.deckB.tape, this.morph.mix),
      mix: this.morph.mix,
      deckA: this.morph.deckA,
      deckB: this.morph.deckB,
    };
  }

  // =========================================================================
  // STUDIO SET PERSISTENCE (LOCALSTORAGE / JSON) & SHAREABLE PATCH URLS
  // =========================================================================
  serializeSet() {
    const encodeSlot = (sc) => sc ? {
      ...sc,
      tapeHex: tapeToHex(sc.tape),
      tape: undefined,
    } : null;
    return {
      v: 3,
      bpmLock: this.bpmLock,
      compositionLock: this.compositionLock,
      mixer: this.mixer,
      soundOverrides: this.soundOverrides,
      stepOverrides: this.stepOverrides,
      scenes: this.scenes.map(encodeSlot),
      totems: this.totems,
      morphA: encodeSlot(this.morph.deckA),
      morphB: encodeSlot(this.morph.deckB),
      morphMix: this.morph.mix,
    };
  }

  deserializeSet(data) {
    if (!data || typeof data !== 'object') return false;
    const decodeSlot = (sc) => {
      if (!sc || !sc.tapeHex) return null;
      const tape = hexToTape(sc.tapeHex);
      if (!tape) return null;
      return { ...sc, tape };
    };
    if (data.bpmLock === null || typeof data.bpmLock === 'number') {
      this.setBpmLock(data.bpmLock);
    }
    if (typeof data.compositionLock === 'boolean') {
      this.compositionLock = data.compositionLock;
    }
    if (data.mixer) {
      for (const k of Object.keys(this.mixer)) {
        if (data.mixer[k]) Object.assign(this.mixer[k], data.mixer[k]);
      }
    }
    if (data.soundOverrides && typeof data.soundOverrides === 'object') {
      this.soundOverrides = { ...makeDefaultOverrides(), ...data.soundOverrides };
    }
    if (data.stepOverrides) {
      for (const lane of PATTERN_LANES) {
        if (Array.isArray(data.stepOverrides[lane.id]) && data.stepOverrides[lane.id].length === STEP_COUNT) {
          this.stepOverrides[lane.id] = [...data.stepOverrides[lane.id]];
        }
      }
    }
    if (Array.isArray(data.scenes)) {
      for (let i = 0; i < SCENE_SLOTS; i++) {
        this.scenes[i] = decodeSlot(data.scenes[i]);
      }
    }
    if (Array.isArray(data.totems)) {
      this.totems = data.totems.slice(0, MAX_TOTEMS).map((t) => ({
        x: Number(t.x) || 0,
        y: Number(t.y) || 0,
        z: Number(t.z) || 0,
        type: (t.type | 0) & 3,
        pitch: clamp(Number(t.pitch ?? 0.5), 0, 1),
      }));
    }
    this.morph.deckA = decodeSlot(data.morphA);
    this.morph.deckB = decodeSlot(data.morphB);
    this.morph.mix = clamp(Number(data.morphMix) || 0, 0, 1);
    this.morph.active = !!(this.morph.deckA && this.morph.deckB);
    this.packUniforms();
    return true;
  }

  saveToStorage() {
    try {
      if (typeof localStorage === 'undefined') return false;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.serializeSet()));
      return true;
    } catch (_) {
      return false;
    }
  }

  loadFromStorage() {
    try {
      if (typeof localStorage === 'undefined') return false;
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      return this.deserializeSet(JSON.parse(raw));
    } catch (_) {
      return false;
    }
  }

  encodePatchHash({ tape, seed16 = 0xdead, archetype = 0, breakCycleIdx = -1, kitIndex = null, kickRecipe = null }) {
    const payload = {
      v: 2,
      t: tapeToHex(tape),
      s: seed16 & 0xffff,
      a: archetype | 0,
      b: this.bpmLock,
      k: breakCycleIdx,
      ki: kitIndex,
      kr: kickRecipe,
    };
    const json = JSON.stringify(payload);
    const b64 = typeof btoa === 'function'
      ? btoa(json)
      : Buffer.from(json, 'utf8').toString('base64');
    return '#p=' + b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  decodePatchHash(hashStr) {
    try {
      const m = String(hashStr || '').match(/[#&]?p=([A-Za-z0-9_-]+)/);
      if (!m) return null;
      let b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      const json = typeof atob === 'function'
        ? atob(b64)
        : Buffer.from(b64, 'base64').toString('utf8');
      const obj = JSON.parse(json);
      if (!obj || !obj.t) return null;
      const tape = hexToTape(obj.t);
      if (!tape) return null;
      return {
        tape,
        seed16: (Number(obj.s) || 0xdead) & 0xffff,
        archetype: typeof obj.a === 'number' ? (obj.a | 0) : 0,
        bpmLock: typeof obj.b === 'number' ? obj.b : null,
        breakCycleIdx: typeof obj.k === 'number' ? obj.k : -1,
        kitIndex: typeof obj.ki === 'number' ? obj.ki : null,
        kickRecipe: typeof obj.kr === 'number' ? obj.kr : null,
      };
    } catch (_) {
      return null;
    }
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
      if (!ch || ch.mute) return 0;
      if (anySolo && !ch.solo) return 0;
      return ch.gain;
    };
    const gains = {
      haecceity: {
        kickGain: eff(this.mixer.kick),
        drumGain: eff(this.mixer.drum),
        idmGain: eff(this.mixer.idm),
        unstableGain: eff(this.mixer.unstable),
      },
      chamber: {
        chamberGain: eff(this.mixer.chamber),
      },
      fxScale: eff(this.mixer.fx),
    };

    // During an active beat-quantized Break Shotgun burst:
    // Drive Haecceity's native DrumVoice + IdmUnit (model 5, alt 1 breakcore chopper) at full punch
    // while cleanly ducking/replacing whatever target was shot, then restore on the beat!
    const ab = this.amenBurst;
    if (ab && ab.state === 'active') {
      gains.haecceity.drumGain = Math.max(gains.haecceity.drumGain, 0.96);
      gains.haecceity.idmGain = Math.max(gains.haecceity.idmGain, 1.08);
      if (ab.targetKind === 'soundSource') {
        if (ab.targetId === 'unstable') gains.haecceity.unstableGain = 0;
        else if (ab.targetId === 'kick') gains.haecceity.kickGain = 0;
        else if (ab.targetId === 'idm') {
          gains.haecceity.idmGain = 1.16;
          gains.haecceity.unstableGain *= 0.45;
        } else if (ab.targetId === 'chamber') gains.chamber.chamberGain = 0.02;
        else if (ab.targetId === 'fx') gains.fxScale = 0;
        else if (ab.targetId === 'drum') {
          gains.haecceity.drumGain = 1.06;
          gains.haecceity.idmGain = 1.15;
        }
      } else if (ab.targetKind === 'architecture' || ab.targetKind === 'enemy' || ab.targetKind === 'totem') {
        gains.haecceity.unstableGain *= 0.35;
        gains.chamber.chamberGain *= 0.25;
      } else if (ab.targetKind === 'stepPillar') {
        gains.haecceity.drumGain = Math.max(gains.haecceity.drumGain, 1.04);
        gains.haecceity.idmGain = Math.max(gains.haecceity.idmGain, 1.14);
      }
    }

    return gains;
  }

  /**
   * Weapon 2 (BREAK SHOTGUN): Queue or engage a BPM-synced, beat-quantized Amen Break fragment
   * burst that temporarily replaces whatever target was shot, then cleanly snaps back on the beat.
   *
   * Audio clock alignment note: `this.currentStep` represents the 16th-note step that JUST fired,
   * so `(this.currentStep % 4) === 3` means the very next 16th-note step IS a beat downbeat (0,4,8,12).
   */
  triggerAmenShotgunBurst({
    targetKind = 'architecture',
    targetId = null,
    targetLabel = 'TARGET',
    durationSteps = 8,
    playing = true,
  } = {}) {
    const beatsAligned = Math.max(4, Math.round((Number(durationSteps) || 8) / 4) * 4);
    this._amenFragCursor = (this._amenFragCursor + 1) % AMEN_BREAK_FRAGMENTS.length;
    const frag = AMEN_BREAK_FRAGMENTS[this._amenFragCursor];
    const stepOffset = targetKind === 'stepPillar' && typeof targetId === 'number'
      ? (Math.floor(((targetId % STEP_COUNT) + STEP_COUNT) % STEP_COUNT / 4) * 4)
      : ((this._amenFragCursor * 4) % STEP_COUNT);

    const ab = this.amenBurst;
    ab.fragmentIdx = this._amenFragCursor;
    ab.fragment = frag;
    ab.targetKind = targetKind;
    ab.targetId = targetId;
    ab.targetLabel = String(targetLabel || 'TARGET').toUpperCase();
    ab.stepOffset = stepOffset;

    if (!playing) {
      ab.state = 'idle';
      ab.stepsTotal = beatsAligned;
      ab.stepsRemaining = 0;
      return {
        state: 'idle',
        fragment: frag,
        targetKind: ab.targetKind,
        targetId: ab.targetId,
        targetLabel: ab.targetLabel,
        beats: beatsAligned / 4,
        stepsUntilBeat: 0,
      };
    }

    const stepInBeat = ((this.currentStep % 4) + 4) % 4;
    const stepsUntilBeat = stepInBeat === 3 ? 0 : (3 - stepInBeat);

    if (ab.state === 'active') {
      // Already mid-burst: swap fragment/target immediately and align release cleanly to a beat boundary!
      const remToBeatEnd = 3 - stepInBeat;
      const totalRem = remToBeatEnd === 0 ? beatsAligned : (remToBeatEnd + Math.max(4, beatsAligned - 4));
      ab.stepsTotal = totalRem;
      ab.stepsRemaining = totalRem;
    } else if (stepInBeat === 3) {
      // Next worklet step IS the exact beat downbeat — arm immediately so it fires on the beat!
      ab.state = 'active';
      ab.stepsTotal = beatsAligned;
      ab.stepsRemaining = beatsAligned;
    } else {
      // Quantize cleanly to the next beat downbeat!
      ab.state = 'queued';
      ab.stepsTotal = beatsAligned;
      ab.stepsRemaining = beatsAligned;
    }

    return {
      state: ab.state,
      fragment: frag,
      targetKind: ab.targetKind,
      targetId: ab.targetId,
      targetLabel: ab.targetLabel,
      beats: Math.round(beatsAligned / 4),
      stepsUntilBeat,
    };
  }

  cancelAmenBurst() {
    this.amenBurst.state = 'idle';
    this.amenBurst.stepsRemaining = 0;
    this.amenBurst.targetKind = null;
    this.amenBurst.targetId = null;
    this.amenBurst.targetLabel = '';
  }

  _advanceAmenBurstOnStep(stepIdx, onAmenBurstChange = null) {
    const ab = this.amenBurst;
    if (!ab || ab.state === 'idle') return null;
    if (ab.state === 'queued') {
      if ((((stepIdx % 4) + 4) % 4) === 3) {
        ab.state = 'active';
        ab.stepsRemaining = ab.stepsTotal;
        if (onAmenBurstChange) onAmenBurstChange('started', ab);
        return 'started';
      }
      return null;
    }
    if (ab.state === 'active') {
      ab.stepsRemaining = Math.max(0, ab.stepsRemaining - 1);
      if (ab.stepsRemaining <= 0) {
        ab.state = 'idle';
        if (onAmenBurstChange) onAmenBurstChange('ended', ab);
        return 'ended';
      }
      return 'tick';
    }
    return null;
  }

  // =========================================================================
  // 9-LANE x 16-STEP VELOCITY SEQUENCER & EUCLIDEAN PATTERN TOOLS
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

  setStepCell(laneId, stepIdx, val) {
    const arr = this.stepOverrides[laneId];
    if (!arr || stepIdx < 0 || stepIdx >= STEP_COUNT) return;
    if (laneId === 'kick') {
      arr[stepIdx] = val > 0 ? (val >= 2 ? 2 : 1) : 0;
    } else {
      arr[stepIdx] = clamp(Number(val) || 0, 0, 1.0);
    }
  }

  cycleStepVelocity(laneId, stepIdx) {
    const arr = this.stepOverrides[laneId];
    if (!arr || stepIdx < 0 || stepIdx >= STEP_COUNT) return;
    const eff = this.effectivePattern[laneId]?.[stepIdx] || 0;
    if (laneId === 'kick') {
      arr[stepIdx] = eff <= 0 ? 1 : (eff === 1 ? 2 : 0);
    } else {
      if (eff < 0.05) arr[stepIdx] = 0.36;      // ghost
      else if (eff < 0.55) arr[stepIdx] = 0.76; // mid
      else if (eff < 0.90) arr[stepIdx] = 1.0;  // accent
      else arr[stepIdx] = 0;                    // off
    }
  }

  fillEuclideanLane(laneId, hits, steps = STEP_COUNT, vel = null) {
    const arr = this.stepOverrides[laneId];
    if (!arr) return;
    const h = clamp(hits | 0, 0, steps);
    const hitVal = vel !== null ? vel : (laneId === 'kick' ? 2 : 0.88);
    for (let s = 0; s < STEP_COUNT; s++) {
      const on = h > 0 && (((s * h) % steps) < h);
      arr[s] = on ? hitVal : 0;
    }
  }

  shiftLane(laneId, dir = 1) {
    const arr = this.stepOverrides[laneId];
    const eff = this.effectivePattern[laneId];
    if (!arr || !eff) return;
    const src = eff.map((v, i) => (arr[i] !== null ? arr[i] : v));
    for (let s = 0; s < STEP_COUNT; s++) {
      const from = (s - dir + STEP_COUNT) % STEP_COUNT;
      arr[s] = src[from];
    }
  }

  clearLane(laneId, toZero = true) {
    const arr = this.stepOverrides[laneId];
    if (!arr) return;
    arr.fill(toZero ? 0 : null);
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
      kick: { ...(frame.kick || {}) },
      idm: { ...(frame.idm || {}) },
      glitch: { ...(frame.glitch || {}) },
      chopScrew: { ...(frame.chopScrew || {}) },
      artifact: { ...(frame.artifact || {}) },
      psychoacoustics: { ...(frame.psychoacoustics || {}) },
      unstableDsp: {
        ...(frame.unstableDsp || {}),
        ambientPreset: frame.unstableDsp?.ambientPreset ? { ...frame.unstableDsp.ambientPreset } : { cutoff: 1600, res: 0.25 },
      },
      unstableParams: { ...(frame.unstableParams || {}) },
      kickPattern: Array.isArray(frame.kickPattern) ? [...frame.kickPattern] : new Array(16).fill(0),
      drumPattern: Array.isArray(frame.drumPattern)
        ? frame.drumPattern.map((r) => (Array.isArray(r) ? [...r] : new Array(16).fill(0)))
        : Array.from({ length: 8 }, () => new Array(16).fill(0)),
    };

    this.currentBpm = out.bpm;

    // Apply deep sound engine overrides so users can sculpt exact sounds they want!
    const ov = this.soundOverrides;
    if (ov.kickRecipe !== null) out.kick.recipe = clamp(ov.kickRecipe | 0, 0, 7);
    if (ov.kickPitchMidi !== null) out.kick.pitchMidi = clamp(Math.round(ov.kickPitchMidi), 22, 56);
    if (ov.kickDecayMs !== null) out.kick.decayMs = clamp(Math.round(ov.kickDecayMs), 80, 950);
    if (ov.kickSub !== null) out.kick.sub = clamp(ov.kickSub, 0, 1.25);
    if (ov.kickDrive !== null) out.kick.drive1 = clamp(ov.kickDrive, 0, 1.0);
    if (ov.kickClick !== null) out.kick.click = clamp(ov.kickClick, 0, 1.4);

    if (ov.kitIndex !== null) out.kitIndex = clamp(ov.kitIndex | 0, 0, 11);
    if (ov.drumPitchShift !== null) out.drumPitchShift = clamp(ov.drumPitchShift, -12, 12);

    if (ov.idmModel !== null) out.idm.model = clamp(ov.idmModel | 0, 0, 6);
    if (ov.idmWet !== null) out.idm.wet = clamp(ov.idmWet, 0, 1);
    if (ov.idmAmount !== null) out.idm.amount = clamp(ov.idmAmount, 0, 1);

    if (ov.routingIndex !== null) {
      out.unstableDsp.routingIndex = clamp(ov.routingIndex | 0, 0, 7);
      out.routingName = DSP_ROUTINGS[out.unstableDsp.routingIndex];
    }
    if (ov.droneMidi !== null) {
      out.unstableDsp.droneBaseHz = Number(midiToHz(clamp(ov.droneMidi, 24, 72)).toFixed(2));
    }
    if (ov.cutoffHz !== null) out.unstableDsp.ambientPreset.cutoff = Math.round(clamp(ov.cutoffHz, 120, 7600));
    if (ov.res !== null) out.unstableDsp.ambientPreset.res = clamp(ov.res, 0.05, 0.92);
    if (ov.fmIndex !== null) out.unstableParams.fmIndex = clamp(ov.fmIndex, 0, 5.8);
    if (ov.shaperDrive !== null) out.unstableParams.shaperDrive = clamp(ov.shaperDrive, 0, 1.0);
    if (ov.fbGain !== null) out.unstableParams.fbGain = clamp(ov.fbGain, 0.05, 0.86);
    if (ov.bitDepth !== null) out.unstableDsp.bitDepth = Math.round(clamp(ov.bitDepth, 4, 16));
    if (ov.srDivider !== null) out.unstableDsp.srDivider = Math.round(clamp(ov.srDivider, 1, 16));

    if (ov.glitchModel !== null) out.glitch.model = clamp(ov.glitchModel | 0, 0, 5);
    if (ov.glitchWet !== null) out.glitch.wet = clamp(ov.glitchWet, 0, 1);
    if (ov.chopWet !== null) out.chopScrew.wet = clamp(ov.chopWet, 0, 1);
    if (ov.chopRate !== null) out.chopScrew.p0 = clamp(ov.chopRate, 0, 1);
    if (ov.artifactModel !== null) out.artifact.model = clamp(ov.artifactModel | 0, 0, 3);
    if (ov.artifactWet !== null) out.artifact.wet = clamp(ov.artifactWet, 0, 1);
    if (ov.psychoModel !== null) out.psychoacoustics.model = clamp(ov.psychoModel | 0, 0, 4);
    if (ov.psychoWet !== null) out.psychoacoustics.wet = clamp(ov.psychoWet, 0, 1);

    // Apply FX channel mixer scale / mute cleanly!
    const fxScale = this.getEffectiveMixGains().fxScale;
    if (fxScale < 0.999) {
      out.glitch.wet = (out.glitch.wet || 0) * fxScale;
      out.chopScrew.wet = (out.chopScrew.wet || 0) * fxScale;
      out.artifact.wet = (out.artifact.wet || 0) * fxScale;
    }

    // Apply Kick pattern overrides
    for (let s = 0; s < STEP_COUNT; s++) {
      if (this.stepOverrides.kick[s] !== null) {
        out.kickPattern[s] = this.stepOverrides.kick[s];
      }
      this.effectivePattern.kick[s] = out.kickPattern[s] || 0;
    }

    // Apply all 8 Drum lane overrides
    for (const lane of PATTERN_LANES) {
      if (lane.drumSlot < 0) continue;
      const ovRow = this.stepOverrides[lane.id];
      const row = out.drumPattern[lane.drumSlot];
      for (let s = 0; s < STEP_COUNT; s++) {
        if (ovRow[s] !== null) row[s] = ovRow[s];
        this.effectivePattern[lane.id][s] = row[s] || 0;
      }
    }

    // Active Weapon 2 (BREAK SHOTGUN): engage Haecceity's native DrumVoice + IdmUnit (model 5, alt 1)
    // breakcore chopper & Amen patterns (non-destructive: restores cleanly on the beat boundary!)
    const ab = this.amenBurst;
    if (ab && ab.state === 'active' && ab.fragment) {
      const frag = ab.fragment;
      const off = ab.stepOffset || 0;
      out.kitIndex = frag.kitIndex ?? 10;
      out.drumPitchShift = frag.pitchShift;
      out.polymeterSkew = 0; // Lock strictly to 4/4 beat grid
      out.chopScrew.wet = 0;
      out.glitch.wet = ab.targetId === 'fx' ? 0 : Math.min(out.glitch.wet || 0, 0.14);
      out.artifact.wet = ab.targetId === 'fx' ? 0 : Math.min(out.artifact.wet || 0, 0.12);
      out.idm = { ...(out.idm || {}), ...frag.idm };
      out.breakId = frag.id;
      out.breakName = frag.name;

      for (let s = 0; s < STEP_COUNT; s++) {
        const fs = (s + off) % STEP_COUNT;
        out.kickPattern[s] = frag.kick[fs] || 0;
        this.effectivePattern.kick[s] = out.kickPattern[s];
      }
      for (const lane of PATTERN_LANES) {
        if (lane.drumSlot < 0) continue;
        const fRow = frag.drums[lane.drumSlot];
        const row = out.drumPattern[lane.drumSlot];
        for (let s = 0; s < STEP_COUNT; s++) {
          const fs = (s + off) % STEP_COUNT;
          const v = fRow ? (fRow[fs] || 0) : 0;
          row[s] = v;
          this.effectivePattern[lane.id][s] = v;
        }
      }
    }

    // Update 3D Step Pillar heights (compact, readable arcade-console bars that never block the room!)
    for (let s = 0; s < STEP_COUNT; s++) {
      const k = (this.effectivePattern.kick[s] || 0) * 0.42;
      const sn = (this.effectivePattern.snare[s] || 0) * 0.65;
      const gh = (this.effectivePattern.ghost[s] || 0) * 0.34;
      const ht = (this.effectivePattern.hat[s] || 0) * 0.28;
      const pr = (this.effectivePattern.perc[s] || 0) * 0.40;
      this.stepHeightsArr[s] = clamp(0.18 + Math.max(k, sn, gh, ht, pr) * 0.92, 0.18, 1.15);
    }

    this.lastEffectiveFrame = out;
    return out;
  }

  // =========================================================================
  // 8 QUANTIZED SCENE BANK SLOTS
  // =========================================================================
  saveScene(slotIdx, snapshot) {
    if (slotIdx < 0 || slotIdx >= SCENE_SLOTS) return false;
    const savedSteps = {};
    for (const lane of PATTERN_LANES) savedSteps[lane.id] = [...this.stepOverrides[lane.id]];
    this.scenes[slotIdx] = {
      slot: slotIdx,
      savedAt: Date.now(),
      tape: new Uint8Array(snapshot.tape),
      seed16: snapshot.seed16,
      archetype: snapshot.archetype,
      breakCycleIdx: snapshot.breakCycleIdx ?? -1,
      soundCfg: { ...(snapshot.soundCfg || {}) },
      weaponMod: { ...(snapshot.weaponMod || {}) },
      soundOverrides: { ...this.soundOverrides },
      bpmLock: this.bpmLock,
      stepOverrides: savedSteps,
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
    if (sc.soundOverrides) {
      this.soundOverrides = { ...makeDefaultOverrides(), ...sc.soundOverrides };
    }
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
  toggleStepRing(cam, floorH = -1.5625, { tape = null, sectorOrigin = null, pads = null } = {}) {
    this.stepRing.active = !this.stepRing.active;
    this.stepRing.hoveredStep = -1;
    if (this.stepRing.active) {
      this.stepRing.origin = [cam.pos[0], floorH, cam.pos[2]];
      this.stepRing.yaw = cam.yaw || 0;
      // Pick the widest clean unobstructed radius in [2.45..3.05] so pillars stay well-spaced & clear of walls!
      let chosenR = 2.95;
      if (tape) {
        for (const candR of [2.95, 2.75, 2.55, 2.35]) {
          let clear = true;
          for (let s = 0; s < STEP_COUNT; s++) {
            const u = s / (STEP_COUNT - 1);
            const ang = this.stepRing.yaw + (u - 0.5) * STEP_RING_ARC;
            const px = this.stepRing.origin[0] + Math.sin(ang) * candR;
            const pz = this.stepRing.origin[2] - Math.cos(ang) * candR;
            if (evaluateSDF(tape, px, floorH + 0.60, pz, sectorOrigin).d < 0.28) {
              clear = false;
              break;
            }
          }
          if (clear) { chosenR = candR; break; }
        }
      }
      this.stepRing.radius = chosenR;

      // Guarantee zero overlap with Jump Pads on any random world seed!
      if (Array.isArray(pads)) {
        for (const pad of pads) {
          let overlaps = false;
          for (let s = 0; s < STEP_COUNT; s++) {
            const [px, _py, pz] = this.getStepPillarPos(s);
            if (Math.hypot(px - pad.x, pz - pad.z) < (pad.radius || 0.72) + 0.65) {
              overlaps = true;
              break;
            }
          }
          if (overlaps) {
            const side = pad.x >= 0 ? 1 : -1;
            pad.x = (sectorOrigin ? sectorOrigin[0] : 0) + side * 4.4;
            pad.z = (sectorOrigin ? sectorOrigin[2] : 0) + 1.2;
          }
        }
      }
    }
    this.packUniforms();
    return this.stepRing.active;
  }

  getStepPillarPos(stepIdx) {
    // 16 sleek pillars arranged in an ~85° front console arc — all 16 visible & clear of room walls!
    const u = stepIdx / (STEP_COUNT - 1);
    const localAng = (u - 0.5) * STEP_RING_ARC;
    const ang = this.stepRing.yaw + localAng;
    const r = this.stepRing.radius;
    const px = this.stepRing.origin[0] + Math.sin(ang) * r;
    const pz = this.stepRing.origin[2] - Math.cos(ang) * r;
    const h = this.stepHeightsArr[stepIdx] || 0.35;
    return [px, this.stepRing.origin[1] + h * 0.5, pz, h];
  }

  getStepPillarSummary(stepIdx) {
    if (stepIdx < 0 || stepIdx >= STEP_COUNT) return '';
    const tags = [];
    if ((this.effectivePattern.kick[stepIdx] || 0) > 0) tags.push('KCK');
    if ((this.effectivePattern.snare[stepIdx] || 0) > 0.05) tags.push('SNR');
    if ((this.effectivePattern.ghost[stepIdx] || 0) > 0.05) tags.push('GST');
    if ((this.effectivePattern.hat[stepIdx] || 0) > 0.05) tags.push('HAT');
    if ((this.effectivePattern.perc[stepIdx] || 0) > 0.05) tags.push('PRC');
    return tags.length > 0 ? tags.join('+') : 'EMPTY';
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
    const baseY = this.stepRing.origin[1];
    let bestT = Infinity;
    let bestStep = -1;
    let bestPos = null;

    // Exact ray-to-vertical-pillar cylinder test (tall, crisp, accurate even on short/empty steps!)
    for (let s = 0; s < STEP_COUNT; s++) {
      const [px, _midY, pz, h] = this.getStepPillarPos(s);
      const topY = baseY + Math.max(0.65, h + 0.16);
      const hitR = 0.145; // clean individual cylinder hitbox matched to spacious 42cm pillar spacing!

      // Solve closest approach in XZ plane: (rox + t*rdx - px)^2 + (roz + t*rdz - pz)^2 <= hitR^2
      const ox = rox - px;
      const oz = roz - pz;
      const a = rdx * rdx + rdz * rdz;
      if (a < 1e-6) continue;
      const b = ox * rdx + oz * rdz;
      const c = ox * ox + oz * oz - hitR * hitR;
      const disc = b * b - a * c;
      if (disc < 0) continue;
      const sq = Math.sqrt(disc);
      const t0 = (-b - sq) / a;
      const t1 = (-b + sq) / a;
      const tHit = t0 > 0.2 ? t0 : (t1 > 0.2 ? t1 : -1);
      if (tHit <= 0 || tHit >= bestT) continue;

      const hy = roy + rdy * tHit;
      if (hy >= baseY - 0.12 && hy <= topY) {
        bestT = tHit;
        bestStep = s;
        bestPos = [px, Math.min(baseY + h, Math.max(baseY + 0.14, hy)), pz];
      }
    }

    if (bestStep < 0) return null;
    return {
      hit: true,
      step: bestStep,
      t: bestT,
      pos: bestPos,
      summary: this.getStepPillarSummary(bestStep),
    };
  }

  /**
   * Breakcore Shotgun spread on the 3D Step Ring: blasts a real musical 5-step breakcore fill
   * (cycling Amen Roll / Jungle Chop / Venetian Flurry / Gabber Slam) across center +/- 2 pillars!
   */
  blastStepRingShotgun(centerStep) {
    const FILLS = [
      {
        name: 'AMEN ROLL',
        steps: [
          { kick: 2, snare: 0,    ghost: 0,    hat: 0.88, openhat: 0,    perc: 0,    tom: 0,    crash: 0 },
          { kick: 0, snare: 0,    ghost: 0.72, hat: 0.85, openhat: 0,    perc: 0.45, tom: 0,    crash: 0 },
          { kick: 0, snare: 1.0,  ghost: 0,    hat: 0.92, openhat: 0,    perc: 0,    tom: 0,    crash: 0.75 },
          { kick: 0, snare: 0,    ghost: 0.84, hat: 0.76, openhat: 0,    perc: 0.82, tom: 0,    crash: 0 },
          { kick: 0, snare: 0.94, ghost: 0,    hat: 0.90, openhat: 0.55, perc: 0,    tom: 0,    crash: 0 },
        ],
      },
      {
        name: 'JUNGLE CHOP',
        steps: [
          { kick: 0, snare: 0.92, ghost: 0,    hat: 0.80, openhat: 0,    perc: 0,    tom: 0,    crash: 0 },
          { kick: 0, snare: 0,    ghost: 0.78, hat: 0.88, openhat: 0,    perc: 0.65, tom: 0,    crash: 0 },
          { kick: 2, snare: 0.96, ghost: 0,    hat: 0.90, openhat: 0,    perc: 0,    tom: 0,    crash: 0 },
          { kick: 0, snare: 0,    ghost: 0.62, hat: 0.92, openhat: 0.65, perc: 0.86, tom: 0,    crash: 0 },
          { kick: 2, snare: 0,    ghost: 0.84, hat: 0.82, openhat: 0,    perc: 0,    tom: 0.60, crash: 0 },
        ],
      },
      {
        name: 'VENETIAN FLURRY',
        steps: [
          { kick: 0, snare: 0,    ghost: 0.82, hat: 0.90, openhat: 0,    perc: 0.85, tom: 0,    crash: 0 },
          { kick: 0, snare: 0.88, ghost: 0.50, hat: 0.85, openhat: 0,    perc: 0,    tom: 0.72, crash: 0 },
          { kick: 0, snare: 1.0,  ghost: 0,    hat: 0.95, openhat: 0,    perc: 0.90, tom: 0.82, crash: 0 },
          { kick: 0, snare: 0.48, ghost: 0.92, hat: 0.88, openhat: 0,    perc: 0.78, tom: 0,    crash: 0 },
          { kick: 2, snare: 0.96, ghost: 0,    hat: 0.92, openhat: 0.70, perc: 0,    tom: 0,    crash: 0 },
        ],
      },
      {
        name: 'GABBER SLAM',
        steps: [
          { kick: 2, snare: 0,    ghost: 0,    hat: 0.90, openhat: 0,    perc: 0,    tom: 0,    crash: 0 },
          { kick: 2, snare: 0,    ghost: 0.65, hat: 0.92, openhat: 0,    perc: 0.75, tom: 0,    crash: 0 },
          { kick: 2, snare: 1.0,  ghost: 0,    hat: 0.95, openhat: 0,    perc: 0,    tom: 0,    crash: 0.80 },
          { kick: 0, snare: 0,    ghost: 0.86, hat: 0.88, openhat: 0,    perc: 0.88, tom: 0,    crash: 0 },
          { kick: 2, snare: 0.85, ghost: 0,    hat: 0.90, openhat: 0.82, perc: 0,    tom: 0,    crash: 0 },
        ],
      },
    ];

    this._shotgunFillIdx = ((this._shotgunFillIdx ?? -1) + 1) % FILLS.length;
    const fill = FILLS[this._shotgunFillIdx];
    const blasted = [];
    const offsets = [-2, -1, 0, 1, 2];
    for (let i = 0; i < offsets.length; i++) {
      const s = ((centerStep + offsets[i]) % STEP_COUNT + STEP_COUNT) % STEP_COUNT;
      const spec = fill.steps[i];
      for (const lane of PATTERN_LANES) {
        this.stepOverrides[lane.id][s] = spec[lane.id] ?? 0;
      }
      const p = this.getStepPillarPos(s);
      blasted.push({ step: s, pos: [p[0], p[1], p[2]] });
    }
    return { fillName: fill.name, blasted };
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
  // PER-FRAME TICK (MASTER CLOCK, BAR QUANTIZATION, AMEN BURST, PATH LOOPER)
  // =========================================================================
  syncFromAudioStep(audioStep, playing, { onBarQuantizedScene = null, onAmenBurstChange = null } = {}) {
    if (!playing || typeof audioStep !== 'number' || !Number.isFinite(audioStep)) return { stepChanged: false, barWrapped: false, amenEvent: null };
    this._audioClockActive = true;
    const s = ((Math.floor(audioStep) % STEP_COUNT) + STEP_COUNT) % STEP_COUNT;
    if (s === this.currentStep) return { stepChanged: false, barWrapped: false, amenEvent: null };

    const prevStep = this.currentStep;
    const delta = (s - prevStep + STEP_COUNT) % STEP_COUNT;
    let barWrapped = false;
    let amenEvent = null;

    if (delta > 0 && delta <= 4) {
      for (let i = 1; i <= delta; i++) {
        const cur = (prevStep + i) % STEP_COUNT;
        this.currentStep = cur;
        if (cur === 0 && (prevStep + i - 1) % STEP_COUNT > 8) {
          this.barCount++;
          barWrapped = true;
          if (this.queuedSceneSlot >= 0) {
            const slot = this.queuedSceneSlot;
            this.queuedSceneSlot = -1;
            const restored = this.restoreSceneOverrides(slot);
            if (restored && onBarQuantizedScene) onBarQuantizedScene(slot, restored);
          }
        }
        const ev = this._advanceAmenBurstOnStep(cur, onAmenBurstChange);
        if (ev) amenEvent = ev;
      }
    } else {
      this.currentStep = s;
      const ev = this._advanceAmenBurstOnStep(s, onAmenBurstChange);
      if (ev) amenEvent = ev;
    }

    const baseBar = Math.floor(this.stepPhase / STEP_COUNT) * STEP_COUNT;
    this.stepPhase = baseBar + this.currentStep + 0.04;
    return { stepChanged: true, barWrapped, currentStep: this.currentStep, amenEvent };
  }

  update(dt, playing, cam, weaponMod, { onBarQuantizedScene = null, onAmenBurstChange = null } = {}) {
    let stepChanged = false;
    let barWrapped = false;
    let amenEvent = null;

    if (playing) {
      const stepsPerSec = (this.currentBpm / 60) * 4;
      if (this._audioClockActive) {
        // Keep smooth sub-step fractional phase for animations while worklet telemetry owns exact step edges
        const curBase = Math.floor(this.stepPhase);
        this.stepPhase = Math.min(curBase + 0.96, this.stepPhase + dt * stepsPerSec);
      } else {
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
          amenEvent = this._advanceAmenBurstOnStep(nextStep, onAmenBurstChange);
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
    return { stepChanged, barWrapped, currentStep: this.currentStep, amenEvent, playbackSample };
  }

  packUniforms() {
    this.stepRingOriginVec[0] = this.stepRing.origin[0];
    this.stepRingOriginVec[1] = this.stepRing.origin[1];
    this.stepRingOriginVec[2] = this.stepRing.origin[2];
    this.stepRingOriginVec[3] = this.stepRing.active ? 1.0 : 0.0;

    this.stepRingMetaVec[0] = this.stepRing.yaw;
    this.stepRingMetaVec[1] = this.currentStep;
    this.stepRingMetaVec[2] = this.stepRing.radius;
    this.stepRingMetaVec[3] = this.stepRing.hoveredStep;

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

    this.totemPosTypeArr.fill(0);
    this.totemMetaArr.fill(0);
    for (let i = 0; i < MAX_TOTEMS && i < this.totems.length; i++) {
      const tm = this.totems[i];
      const o = i * 4;
      this.totemPosTypeArr[o] = tm.x;
      this.totemPosTypeArr[o + 1] = tm.y;
      this.totemPosTypeArr[o + 2] = tm.z;
      this.totemPosTypeArr[o + 3] = tm.type + 1; // 1..4 = active
      this.totemMetaArr[o] = tm.pitch;
      this.totemMetaArr[o + 1] = this.getBeatPhase();
    }
  }
}
