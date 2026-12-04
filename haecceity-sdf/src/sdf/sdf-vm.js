/**
 * SDF-VM // Haecceity Bytecode Virtual Machine (128 bytes = 32 instructions x 4 bytes)
 *
 * Exact CPU mirror of the WebGL2 GLSL ES 3.00 fragment shader raymarcher:
 *  - Closed 16-opcode ISA (`byte0 & 0x0F`) so ANY 128-byte sequence executes safely.
 *  - Evaluates RPN Signed Distance Fields returning { d, inst, mat }.
 *  - Performs mouse-cursor raycasting to target exact instruction addresses (0x00..0x7C).
 *  - Casts 8 acoustic rays from the listener into the 3D geometry to drive an
 *    8-line Hadamard FDN resonator (distance -> delay mode Hz, winning opcode -> damping/drive).
 *  - Couples live bytecode entropy, opcode histogram, and acoustic cavity volume
 *    directly into Haecceity's XY audio/visual frame.
 */

import {
  COMPOSITION_ARCHETYPES,
  DSP_ROUTINGS,
  PALETTES,
  allocateFromXY,
  createScene,
} from '../../../haecceity/src/xy-allocator.js';
import { GENRE_BIN_PROJECTS } from '../../../haecceity/src/genre-projects.js';

export { COMPOSITION_ARCHETYPES, DSP_ROUTINGS, PALETTES, GENRE_BIN_PROJECTS };

export const DRUM_KIT_NAMES = [
  '00 BINARY RASTER',
  '01 HYDRAULIC PISTON',
  '02 WIRE RITUAL KS',
  '03 CRATE DUST',
  '04 SURGICAL BLADES',
  '05 IRON FOUNDRY',
  '06 GABBER CHOP',
  '07 MICROSOUND CLICKS',
  '08 LOWERCASE FOLEY',
  '09 COMB NEEDLE',
  '10 AMEN VAULT',
  '11 BONE ROOM',
];

export const KICK_RECIPE_NAMES = [
  '00 SUB PUNCH',
  '01 IRON THUD',
  '02 GABBER OVERDRIVE',
  '03 ACID SCREECH',
  '04 HOLLOW TUBE',
  '05 INDUSTRIAL SLAM',
  '06 MICRO CLICK',
  '07 SEISMIC DRONE',
];

export const IDM_MODEL_NAMES = [
  '00 LAG/MUTE',
  '01 RATCHET BURST',
  '02 CUT MATRIX',
  '03 GHOST RING',
  '04 BODY LOCK',
  '05 STEREO COMB',
  '06 FULL CHAOS',
];

export const ARTIFACT_MODELS = ['00 OBJECTS', '01 CHATTER', '02 SUSPENDED', '03 WORN'];
export const GLITCH_FX_MODELS = ['00 SHUFFLE', '01 RETRIGGER', '02 CD SKIP', '03 BIT DESYNC', '04 SPECTRAL COMB', '05 CHAOS MATRIX'];
export const PSYCHO_MODELS = ['00 PHANTOM BASS', '01 AIR EXCITER', '02 HAAS WIDTH', '03 LOUDNESS', '04 3D BINAURAL'];

export const TAPE_BYTES = 128;
export const INST_COUNT = 32;
export const SECTOR_SIZE = 14.0;
const TAU = Math.PI * 2;
const INV_SQRT3 = 0.57735027;

export const OP = {
  NOP:    0x0,
  FLOOR:  0x1,
  SPHERE: 0x2,
  BOX:    0x3,
  TORUS:  0x4,
  OCTA:   0x5,
  CYL:    0x6,
  GYROID: 0x7,
  TRANS:  0x8,
  ROT:    0x9,
  TWIST:  0xA,
  FOLD:   0xB,
  REPEAT: 0xC,
  UNION:  0xD,
  SUB:    0xE,
  SMOOTH: 0xF,
};

export const OPCODE_META = [
  { id: 0x0, name: 'NOP',    kind: 'nop',  mat: 'VOID',     fb: 0.20, damp: 900,  drive: 0.00, shimmer: 0.00 },
  { id: 0x1, name: 'FLOOR',  kind: 'prim', mat: 'SLAB',     fb: 0.72, damp: 3200, drive: 0.06, shimmer: 0.04 },
  { id: 0x2, name: 'SPHERE', kind: 'prim', mat: 'DOME',     fb: 0.84, damp: 1850, drive: 0.10, shimmer: 0.14 },
  { id: 0x3, name: 'BOX',    kind: 'prim', mat: 'CONCRETE', fb: 0.76, damp: 4100, drive: 0.08, shimmer: 0.05 },
  { id: 0x4, name: 'TORUS',  kind: 'prim', mat: 'RING',     fb: 0.86, damp: 6200, drive: 0.26, shimmer: 0.28 },
  { id: 0x5, name: 'OCTA',   kind: 'prim', mat: 'CRYSTAL',  fb: 0.85, damp: 7400, drive: 0.18, shimmer: 0.48 },
  { id: 0x6, name: 'CYL',    kind: 'prim', mat: 'PIPE',     fb: 0.82, damp: 3400, drive: 0.14, shimmer: 0.18 },
  { id: 0x7, name: 'GYROID', kind: 'prim', mat: 'BAFFLE',   fb: 0.81, damp: 2600, drive: 0.22, shimmer: 0.42 },
  { id: 0x8, name: 'TRANS',  kind: 'dom',  mat: 'OFFSET',   fb: 0.70, damp: 3200, drive: 0.08, shimmer: 0.08 },
  { id: 0x9, name: 'ROT',    kind: 'dom',  mat: 'PHASE',    fb: 0.76, damp: 4400, drive: 0.14, shimmer: 0.24 },
  { id: 0xA, name: 'TWIST',  kind: 'dom',  mat: 'FM_WARP',  fb: 0.89, damp: 5800, drive: 0.62, shimmer: 0.56 },
  { id: 0xB, name: 'FOLD',   kind: 'dom',  mat: 'KIFS_FM',  fb: 0.91, damp: 6800, drive: 0.74, shimmer: 0.82 },
  { id: 0xC, name: 'REPEAT', kind: 'dom',  mat: 'HALL',     fb: 0.90, damp: 4800, drive: 0.24, shimmer: 0.36 },
  { id: 0xD, name: 'UNION',  kind: 'bool', mat: 'JOIN',     fb: 0.78, damp: 3600, drive: 0.10, shimmer: 0.10 },
  { id: 0xE, name: 'SUB',    kind: 'bool', mat: 'APERTURE', fb: 0.44, damp: 8200, drive: 0.04, shimmer: 0.12 },
  { id: 0xF, name: 'SMOOTH', kind: 'bool', mat: 'MEMBRANE', fb: 0.83, damp: 2400, drive: 0.30, shimmer: 0.32 },
];

export const PATCH_TOOLS = [
  { id: 'mutate',  key: '1', label: 'MUT',  twoWord: 'STEP LASER',    hint: 'STEP-LASER — LMB: toggle step / morph voice | RMB: reverse cycle' },
  { id: 'carve',   key: '2', label: 'SUB',  twoWord: 'BREAK SHOTGUN', hint: 'BREAK-SHOTGUN — LMB: scramble 5 steps / carve acoustic aperture | RMB: seal / solo' },
  { id: 'stretch', key: '3', label: '±P',   twoWord: 'GRAVITY GRAB',  hint: 'GRAVITY-GRAB — HOLD LMB: grab & throw 3D sound orbs / stretch | RMB: launch / shrink' },
  { id: 'warp',    key: '4', label: 'WRP',  twoWord: 'BLACK HOLE',    hint: 'BLACK-HOLE — LMB: 2-bar freeze/implosion grenade + warp FX | RMB: unwind geometry' },
  { id: 'xor',     key: '5', label: 'XOR',  twoWord: 'BIT GLITCH',    hint: 'ALU-SCATTER — LMB: bitcrush XOR glitch | RMB: bit-invert phase' },
  { id: 'nop',     key: '6', label: 'NULL', twoWord: 'ERASE NODE',    hint: 'EXCISION-RAIL — HOLD LMB: excise / mute | RMB: repair/restore' },
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function glMod(x, y) {
  return x - y * Math.floor(x / y);
}

function packTape(instructions) {
  const tape = new Uint8Array(TAPE_BYTES);
  for (let i = 0; i < Math.min(INST_COUNT, instructions.length); i++) {
    const ins = instructions[i];
    tape[i * 4 + 0] = ins[0] & 0xff;
    tape[i * 4 + 1] = ins[1] & 0xff;
    tape[i * 4 + 2] = ins[2] & 0xff;
    tape[i * 4 + 3] = ins[3] & 0xff;
  }
  return tape;
}

export const CHAMBER_PRESETS = [
  {
    id: 'courtyard',
    name: '01 BRUTALIST VAULT',
    camera: { yaw: 0.62, pitch: 0.28, dist: 5.8, target: [0, 0.25, 0] },
    fps: { pos: [0, -0.68, 4.15], yaw: 0.0, pitch: 0.30 },
    tape: packTape([
      [OP.TRANS,  128, 128, 128],
      [OP.FLOOR,   78,   0,   0], // y = -1.56
      [OP.TRANS,  128, 134, 128],
      [OP.BOX,    180, 145, 180], // Main concrete chamber block
      [OP.UNION,    0,   0,   0],
      [OP.TRANS,  128, 132, 128],
      [OP.BOX,    130, 118, 225], // Tunnel carve Z
      [OP.SUB,     28,   0,   0],
      [OP.TRANS,  128, 132, 128],
      [OP.BOX,    225, 118, 130], // Tunnel carve X
      [OP.SUB,     28,   0,   0],
      [OP.TRANS,  128, 146, 128],
      [OP.TWIST,  156,   0,   0],
      [OP.TORUS,  105,  52,   0], // Suspended twisted torus core
      [OP.SMOOTH,  54,  40,   0],
      [OP.TRANS,  128, 152, 128],
      [OP.ROT,     32,  48,  16],
      [OP.OCTA,    66,   0,   0], // Central crystal resonator
      [OP.UNION,    0,   0,   0],
    ]),
  },
  {
    id: 'kifs',
    name: '02 KIFS SANCTUM',
    camera: { yaw: 0.84, pitch: 0.36, dist: 5.4, target: [0, 0.2, 0] },
    fps: { pos: [0, -0.82, 4.10], yaw: 0.0, pitch: 0.10 },
    tape: packTape([
      [OP.TRANS,  128, 128, 128],
      [OP.FLOOR,   66,   0,   0],
      [OP.TRANS,  128, 136, 128],
      [OP.FOLD,     2, 112, 142], // 3-iter KIFS octahedral lattice
      [OP.ROT,     24,  18,  12],
      [OP.BOX,     86,  64,  86],
      [OP.UNION,    0,   0,   0],
      [OP.TRANS,  128, 136, 128],
      [OP.SPHERE, 118,   0,   0], // Carve spherical listening cavity
      [OP.SUB,     42,   0,   0],
      [OP.TRANS,  128, 136, 128],
      [OP.TWIST,  164,   1,   0],
      [OP.OCTA,    72,   0,   0], // Inner hovering shard
      [OP.SMOOTH,  46,  20,   0],
      [OP.TRANS,  128, 186, 128],
      [OP.TORUS,  136,  26,   0], // Overhead halo
      [OP.UNION,    0,   0,   0],
    ]),
  },
  {
    id: 'gyroid',
    name: '03 GYROID BAFFLE',
    camera: { yaw: 0.45, pitch: 0.24, dist: 5.2, target: [0, 0.25, 0] },
    fps: { pos: [0, -0.74, 3.85], yaw: 0.0, pitch: 0.08 },
    tape: packTape([
      [OP.TRANS,  128, 128, 128],
      [OP.FLOOR,   72,   0,   0],
      [OP.TRANS,  128, 138, 128],
      [OP.GYROID, 118,  72, 146], // Acoustic porous gyroid chamber
      [OP.UNION,    0,   0,   0],
      [OP.TRANS,  128, 138, 128],
      [OP.ROT,      0,  64,   0],
      [OP.CYL,     82, 220,   0], // Acoustic bore tunnel
      [OP.SUB,     36,   0,   0],
      [OP.TRANS,  128, 138, 128],
      [OP.SPHERE,  58,   0,   0], // Inner pulse core
      [OP.SMOOTH,  68,  32,   0],
      [OP.TRANS,  128, 138, 128],
      [OP.ROT,     44,  28,  64],
      [OP.TORUS,  176,  28,   0], // Outer orbital hoop
      [OP.UNION,    0,   0,   0],
    ]),
  },
  {
    id: 'colonnade',
    name: '04 INFINITE HALL',
    camera: { yaw: 0.35, pitch: 0.16, dist: 5.6, target: [0, 0.3, 0] },
    fps: { pos: [0, -0.72, 3.65], yaw: 0.10, pitch: 0.06 },
    tape: packTape([
      [OP.TRANS,  128, 128, 128],
      [OP.FLOOR,   76,   0,   0],
      [OP.TRANS,  128, 140, 128],
      [OP.REPEAT, 108,   0, 108], // Infinite X/Z pillar grid
      [OP.CYL,     38, 195,   0],
      [OP.UNION,    0,   0,   0],
      [OP.TRANS,  128, 140, 128],
      [OP.SPHERE, 158,   0,   0], // Clear central atrium around listener
      [OP.SUB,     32,   0,   0],
      [OP.TRANS,  128, 188, 128],
      [OP.REPEAT, 108,   0,   0], // Overhead ceiling ribs
      [OP.BOX,     28,  22, 255],
      [OP.UNION,    0,   0,   0],
      [OP.TRANS,  128, 132, 128],
      [OP.TWIST,  154,   0,   0],
      [OP.BOX,     68, 102,  68], // Central twisted monolith
      [OP.SMOOTH,  44,  30,   0],
    ]),
  },
  {
    id: 'vessel',
    name: '05 TWIST VESSEL',
    camera: { yaw: 1.05, pitch: 0.32, dist: 5.5, target: [0, 0.2, 0] },
    fps: { pos: [0, -0.82, 4.15], yaw: 0.0, pitch: 0.10 },
    tape: packTape([
      [OP.TRANS,  128, 128, 128],
      [OP.FLOOR,   64,   0,   0],
      [OP.TRANS,  128, 136, 128],
      [OP.TWIST,  176,   0,   0],
      [OP.TORUS,  155,  54,   0],
      [OP.UNION,    0,   0,   0],
      [OP.TRANS,  128, 136, 128],
      [OP.ROT,     64,  64,   0],
      [OP.TWIST,   82,   1,   0],
      [OP.TORUS,  128,  44,   0],
      [OP.SMOOTH,  78,  40,   0],
      [OP.TRANS,  128, 136, 128],
      [OP.OCTA,   112,   0,   0],
      [OP.SMOOTH,  90, 210,  84], // Hollow acoustic shell mode!
      [OP.TRANS,  128, 136, 128],
      [OP.BOX,     62, 200,  62],
      [OP.SUB,     26,   0,   0],
    ]),
  },
  {
    id: 'corewar',
    name: '06 CORE WAR MONOLITH',
    camera: { yaw: 0.72, pitch: 0.26, dist: 5.6, target: [0, 0.35, 0] },
    fps: { pos: [0, -0.68, 4.15], yaw: 0.0, pitch: 0.08 },
    tape: packTape([
      [OP.TRANS,  128, 128, 128],
      [OP.FLOOR,   78,   0,   0],
      [OP.TRANS,  128, 146, 128],
      [OP.BOX,    132, 168, 132],
      [OP.UNION,    0,   0,   0],
      [OP.TRANS,  148, 152, 148],
      [OP.BOX,     96,  96,  96],
      [OP.SUB,     18,   0,   0],
      [OP.TRANS,  108, 138, 108],
      [OP.SPHERE,  92,   0,   0],
      [OP.SUB,     22,   0,   0],
      [OP.TRANS,  128, 146, 128],
      [OP.FOLD,     1,  94, 128],
      [OP.GYROID, 148,  64, 102],
      [OP.SMOOTH,  52,  16,   0],
      [OP.TRANS,  128, 198, 128],
      [OP.ROT,     36,  16,  42],
      [OP.CYL,     94,  18,   0],
      [OP.UNION,    0,   0,   0],
    ]),
  },
];

/**
 * Deterministic 16-bit sector hash for infinite 2D soundscape exploration `(sx, sz)`.
 */
export function sectorHash16(worldSeed, sx, sz) {
  let h = (Math.imul((worldSeed | 0) ^ 0x9e3779b9, 0x85ebca6b)
        ^ Math.imul((sx | 0) + 0x1337, 0xc2b2ae35)
        ^ Math.imul((sz | 0) + 0x7f4a, 0x27d4eb2f)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  return h & 0xffff;
}

/**
 * Generate a genre-matched 128-byte SDF-VM architecture specifically tailored to
 * each Haecceity sound archetype so every endless scape you walk into looks AND
 * sounds completely distinct and immediately editable!
 */
export function generateArchetypeChamber(seed16, archetype = null) {
  let s = ((seed16 >>> 0) ^ 0x9e3779b9) >>> 0;
  const next = () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x10139042) >>> 0;
    return (s >>> 0) / 4294967296;
  };
  const byte = (lo, hi) => Math.floor(lo + next() * (hi - lo + 1)) & 0xff;
  const pick = (arr) => arr[Math.floor(next() * arr.length)];

  // Map Haecceity's 6 composition archetypes to distinct architectural families:
  // 0: DECONSTRUCTION -> Carved brutalist arches & levitating vaults (courtyard / corewar)
  // 1: MICROSOUND     -> Porous gyroid baffles & crystal octahedra (gyroid)
  // 2: DIGITAL_HARDCORE -> Razor KIFS fractal sanctums (kifs)
  // 3: DEATH_INDUSTRIAL -> Infinite pillar foundries & twisted iron monoliths (colonnade / corewar)
  // 4: DARK_AMBIENT   -> Cavernous hollowed monolith vaults & sunken cathedrals (courtyard / colonnade)
  // 5: POWER_ELECTRONICS -> High-twist toroidal feedback vessels (vessel / kifs)
  const archPresetMap = [
    [0, 5],
    [2, 1],
    [1, 4],
    [3, 5],
    [0, 3],
    [4, 1],
  ];
  const pool = typeof archetype === 'number' ? (archPresetMap[archetype % 6] || [0, 1, 2, 3, 4, 5]) : [0, 1, 2, 3, 4, 5];
  const basePreset = CHAMBER_PRESETS[pick(pool)];
  const tape = new Uint8Array(basePreset.tape);

  const prims = archetype === 1
    ? [OP.GYROID, OP.OCTA, OP.SPHERE, OP.TORUS]
    : archetype === 2
      ? [OP.OCTA, OP.BOX, OP.GYROID, OP.TORUS]
      : archetype === 5
        ? [OP.TORUS, OP.CYL, OP.OCTA, OP.BOX]
        : [OP.SPHERE, OP.BOX, OP.TORUS, OP.OCTA, OP.CYL, OP.GYROID];
  const doms = archetype === 2 || archetype === 5
    ? [OP.FOLD, OP.TWIST, OP.ROT]
    : [OP.ROT, OP.TWIST, OP.FOLD, OP.REPEAT];

  // Keep floor height consistent (-1.56 = byte 78) across sectors so walking endlessly feels continuous!
  tape[0] = OP.TRANS; tape[1] = 128; tape[2] = 128; tape[3] = 128;
  tape[4] = OP.FLOOR; tape[5] = 78;  tape[6] = 0;   tape[7] = 0;

  for (let i = 2; i < 20; i++) {
    const off = i * 4;
    const op = tape[off] & 0x0f;
    if (op === OP.NOP) continue;

    if (op >= OP.SPHERE && op <= OP.GYROID) {
      if (next() < 0.42) tape[off] = pick(prims);
      tape[off + 1] = clamp(tape[off + 1] + byte(0, 76) - 38, 30, 224);
      tape[off + 2] = clamp(tape[off + 2] + byte(0, 72) - 36, 24, 220);
      tape[off + 3] = clamp(tape[off + 3] + byte(0, 72) - 36, 30, 224);
    } else if (op >= OP.ROT && op <= OP.REPEAT) {
      if (next() < 0.36) tape[off] = pick(doms);
      tape[off + 1] = tape[off] === OP.FOLD ? byte(1, 3) : byte(20, 220);
      tape[off + 2] = byte(28, 185);
      tape[off + 3] = byte(48, 195);
    } else if (op === OP.UNION || op === OP.SUB || op === OP.SMOOTH) {
      // NEVER turn the primary FLOOR+CHAMBER join (i <= 6) into SUB, or the whole scape vanishes!
      if (i > 6 && next() < 0.28) tape[off] = pick([OP.UNION, OP.SUB, OP.SMOOTH]);
      tape[off + 1] = byte(16, 108);
    }
  }

  // Add 1-2 unique sculptural sound-nodes in slots 20..27
  const extraOps = [
    [OP.TRANS, byte(84, 172), byte(128, 184), byte(84, 172)],
    [pick(doms), byte(1, 195), byte(24, 170), byte(44, 185)],
    [pick(prims), byte(48, 152), byte(32, 134), byte(62, 165)],
    [pick([OP.UNION, OP.SUB, OP.SMOOTH]), byte(22, 92), byte(0, 225), byte(32, 124)],
  ];
  for (let k = 0; k < extraOps.length; k++) {
    const off = (20 + k) * 4;
    tape[off]     = extraOps[k][0];
    tape[off + 1] = extraOps[k][1];
    tape[off + 2] = extraOps[k][2];
    tape[off + 3] = extraOps[k][3];
  }
  return tape;
}

/**
 * Deterministically generate a playable, architecturally coherent 128-byte chamber from a 16-bit seed.
 */
export function generateSafeChamber(seed16) {
  return generateArchetypeChamber(seed16, null);
}

// Pre-allocated tiny evaluation stacks to avoid GC pressure during 8-ray acoustic probes
const _dStack = new Float64Array(8);
const _idStack = new Int32Array(8);
const _matStack = new Int32Array(8);

/**
 * Exact CPU mirror of the GLSL ES 3.00 RPN SDF-VM evaluator.
 * Evaluates in local sector coordinates (`wx - origin[0]`, `wy`, `wz - origin[2]`).
 * When `skipFloor` is true, ignores `OP.FLOOR` so the continuous shared world ground
 * unifies adjacent sectors seamlessly without double-floors or border seams.
 */
export function evaluateSDF(tape, wxIn, wyIn, wzIn, sectorOrigin = null, { skipFloor = false } = {}) {
  const wx = sectorOrigin ? (wxIn - sectorOrigin[0]) : wxIn;
  const wy = sectorOrigin ? (wyIn - sectorOrigin[1]) : wyIn;
  const wz = sectorOrigin ? (wzIn - sectorOrigin[2]) : wzIn;
  let qx = wx;
  let qy = wy;
  let qz = wz;
  let scaleAcc = 1.0;
  let domOp = 0;
  let sp = 0;

  for (let i = 0; i < INST_COUNT; i++) {
    const off = i * 4;
    const op = tape[off] & 0x0f;
    if (op === OP.NOP) continue;
    if (skipFloor && op === OP.FLOOR) continue;

    const a = tape[off + 1];
    const b = tape[off + 2];
    const c = tape[off + 3];

    if (op === OP.TRANS) {
      qx = wx - (a - 128) * 0.03125;
      qy = wy - (b - 128) * 0.03125;
      qz = wz - (c - 128) * 0.03125;
      scaleAcc = 1.0;
      domOp = 0;
    } else if (op === OP.ROT) {
      const ay = (a / 255.0) * TAU;
      const ax = (b / 255.0) * TAU;
      const az = (c / 255.0) * TAU;
      let cs = Math.cos(ay), sn = Math.sin(ay);
      let nx = cs * qx - sn * qz;
      let nz = sn * qx + cs * qz;
      qx = nx; qz = nz;
      cs = Math.cos(ax); sn = Math.sin(ax);
      let ny = cs * qy - sn * qz;
      nz = sn * qy + cs * qz;
      qy = ny; qz = nz;
      cs = Math.cos(az); sn = Math.sin(az);
      nx = cs * qx - sn * qy;
      ny = sn * qx + cs * qy;
      qx = nx; qy = ny;
    } else if (op === OP.TWIST) {
      const rate = (a - 128) / 56.0;
      const axis = b % 3;
      if (axis === 0) {
        const ang = rate * qy;
        const cs = Math.cos(ang), sn = Math.sin(ang);
        const nx = cs * qx - sn * qz;
        const nz = sn * qx + cs * qz;
        qx = nx; qz = nz;
      } else if (axis === 1) {
        const ang = rate * qz;
        const cs = Math.cos(ang), sn = Math.sin(ang);
        const nx = cs * qx - sn * qy;
        const ny = sn * qx + cs * qy;
        qx = nx; qy = ny;
      } else {
        const ang = rate * qx;
        const cs = Math.cos(ang), sn = Math.sin(ang);
        const ny = cs * qy - sn * qz;
        const nz = sn * qy + cs * qz;
        qy = ny; qz = nz;
      }
      scaleAcc *= (1.0 + 0.35 * Math.abs(rate));
      domOp = OP.TWIST;
    } else if (op === OP.FOLD) {
      const iters = 1 + (a & 3);
      const offset = 0.35 + (b / 255.0) * 1.85;
      const sc = 1.15 + (c / 255.0) * 0.85;
      const shift = offset * (sc - 1.0);
      for (let k = 0; k < iters; k++) {
        qx = Math.abs(qx);
        qy = Math.abs(qy);
        qz = Math.abs(qz);
        if (qx < qy) { const t = qx; qx = qy; qy = t; }
        if (qx < qz) { const t = qx; qx = qz; qz = t; }
        if (qy < qz) { const t = qy; qy = qz; qz = t; }
        qx = qx * sc - shift;
        qy = qy * sc - shift;
        qz = qz * sc - shift;
        scaleAcc *= sc;
      }
      domOp = OP.FOLD;
    } else if (op === OP.REPEAT) {
      if (a > 0) {
        const per = 1.4 + (a / 255.0) * 6.6;
        qx = glMod(qx + 0.5 * per, per) - 0.5 * per;
      }
      if (b > 0) {
        const per = 1.4 + (b / 255.0) * 6.6;
        qy = glMod(qy + 0.5 * per, per) - 0.5 * per;
      }
      if (c > 0) {
        const per = 1.4 + (c / 255.0) * 6.6;
        qz = glMod(qz + 0.5 * per, per) - 0.5 * per;
      }
      domOp = OP.REPEAT;
    } else if (op >= OP.FLOOR && op <= OP.GYROID) {
      let d = 100.0;
      if (op === OP.FLOOR) {
        const h = (a - 128) * 0.03125;
        d = (qy - h) / scaleAcc;
      } else if (op === OP.SPHERE) {
        const r = 0.15 + (a / 255.0) * 2.65;
        d = (Math.hypot(qx, qy, qz) - r) / scaleAcc;
      } else if (op === OP.BOX) {
        const bx = 0.12 + (a / 255.0) * 2.68;
        const by = 0.12 + (b / 255.0) * 2.68;
        const bz = 0.12 + (c / 255.0) * 2.68;
        const vx = Math.abs(qx) - bx;
        const vy = Math.abs(qy) - by;
        const vz = Math.abs(qz) - bz;
        const ox = vx > 0 ? vx : 0;
        const oy = vy > 0 ? vy : 0;
        const oz = vz > 0 ? vz : 0;
        d = (Math.hypot(ox, oy, oz) + Math.min(Math.max(vx, Math.max(vy, vz)), 0.0)) / scaleAcc;
      } else if (op === OP.TORUS) {
        const R = 0.25 + (a / 255.0) * 2.55;
        const r = 0.06 + (b / 255.0) * 0.78;
        const tx = Math.hypot(qx, qz) - R;
        d = (Math.hypot(tx, qy) - r) / scaleAcc;
      } else if (op === OP.OCTA) {
        const s = 0.20 + (a / 255.0) * 2.80;
        d = ((Math.abs(qx) + Math.abs(qy) + Math.abs(qz) - s) * INV_SQRT3) / scaleAcc;
      } else if (op === OP.CYL) {
        const r = 0.10 + (a / 255.0) * 2.00;
        const h = 0.20 + (b / 255.0) * 3.20;
        const vx = Math.hypot(qx, qz) - r;
        const vy = Math.abs(qy) - h;
        const ox = vx > 0 ? vx : 0;
        const oy = vy > 0 ? vy : 0;
        d = (Math.min(Math.max(vx, vy), 0.0) + Math.hypot(ox, oy)) / scaleAcc;
      } else if (op === OP.GYROID) {
        const f = 0.8 + (a / 255.0) * 4.2;
        const th = 0.04 + (b / 255.0) * 0.42;
        const R = 0.6 + (c / 255.0) * 3.4;
        const sx = Math.sin(qx * f), sy = Math.sin(qy * f), sz = Math.sin(qz * f);
        const cx = Math.cos(qz * f), cy = Math.cos(qx * f), cz = Math.cos(qy * f);
        const g = (Math.abs(sx * cx + sy * cy + sz * cz) / f - th) * 0.72;
        d = Math.max(g, Math.hypot(qx, qy, qz) - R) / scaleAcc;
      }
      if (sp < 8) {
        _dStack[sp] = d;
        _idStack[sp] = i;
        _matStack[sp] = domOp !== 0 ? domOp : op;
        sp++;
      } else {
        // Stack full: union with top slot so random bytes never overflow
        if (d < _dStack[7]) {
          _dStack[7] = d;
          _idStack[7] = i;
          _matStack[7] = domOp !== 0 ? domOp : op;
        }
      }
    } else if (op === OP.UNION && sp >= 2) {
      const d2 = _dStack[sp - 1], id2 = _idStack[sp - 1], mat2 = _matStack[sp - 1];
      const d1 = _dStack[sp - 2];
      sp--;
      if (d2 < d1) {
        _dStack[sp - 1] = d2;
        _idStack[sp - 1] = id2;
        _matStack[sp - 1] = mat2;
      }
    } else if (op === OP.SUB && sp >= 2) {
      const d2 = _dStack[sp - 1];
      const d1 = _dStack[sp - 2];
      sp--;
      const k = 0.02 + (a / 255.0) * 0.48;
      const h = clamp(0.5 - 0.5 * (d1 + d2) / k, 0.0, 1.0);
      const d = d1 + (-d2 - d1) * h + k * h * (1.0 - h);
      _dStack[sp - 1] = d;
      if (-d2 > d1 - 0.015) {
        _idStack[sp - 1] = i;
        _matStack[sp - 1] = OP.SUB;
      }
    } else if (op === OP.SMOOTH && sp >= 2) {
      const d2 = _dStack[sp - 1], id2 = _idStack[sp - 1], mat2 = _matStack[sp - 1];
      const d1 = _dStack[sp - 2], id1 = _idStack[sp - 2], mat1 = _matStack[sp - 2];
      sp--;
      const k = 0.05 + (a / 255.0) * 1.15;
      if (b < 128) {
        const h = clamp(0.5 + 0.5 * (d2 - d1) / k, 0.0, 1.0);
        const d = d2 + (d1 - d2) * h - k * h * (1.0 - h);
        _dStack[sp - 1] = d;
        _idStack[sp - 1] = d2 < d1 ? id2 : id1;
        _matStack[sp - 1] = (h > 0.22 && h < 0.78) ? OP.SMOOTH : (d2 < d1 ? mat2 : mat1);
      } else if (b < 192) {
        const h = clamp(0.5 - 0.5 * (d2 - d1) / k, 0.0, 1.0);
        const d = d2 + (d1 - d2) * h + k * h * (1.0 - h);
        _dStack[sp - 1] = d;
        _idStack[sp - 1] = d2 > d1 ? id2 : id1;
        _matStack[sp - 1] = (h > 0.22 && h < 0.78) ? OP.SMOOTH : (d2 > d1 ? mat2 : mat1);
      } else {
        const h = clamp(0.5 + 0.5 * (d2 - d1) / k, 0.0, 1.0);
        const u = d2 + (d1 - d2) * h - k * h * (1.0 - h);
        const shell = 0.04 + (c / 255.0) * 0.22;
        _dStack[sp - 1] = Math.abs(u) - shell;
        _idStack[sp - 1] = i;
        _matStack[sp - 1] = OP.SMOOTH;
      }
    }
  }

  if (sp === 0) return { d: 100.0, inst: -1, mat: OP.NOP };

  let bestD = _dStack[0];
  let bestId = _idStack[0];
  let bestMat = _matStack[0];
  for (let k = 1; k < sp; k++) {
    if (_dStack[k] < bestD) {
      bestD = _dStack[k];
      bestId = _idStack[k];
      bestMat = _matStack[k];
    }
  }
  return { d: bestD, inst: bestId, mat: bestMat };
}

/**
 * Evaluate a continuous dual-sector 3D world (Active Sector A + Adjacent Neighbor Sector B + shared ground plane)
 * so walking across 14m sector boundaries never pops, teleports, or drops collision!
 */
export function evaluateWorldSDF(tapeA, originA, tapeB, originB, wx, wy, wz) {
  const floorH = tapeA && (tapeA[4] & 0x0f) === OP.FLOOR ? ((tapeA[5] - 128) * 0.03125) : -1.5625;
  let bestD = wy - floorH;
  let bestInst = 1;
  let bestMat = OP.FLOOR;
  let bestSector = 0;

  if (tapeA && originA) {
    const lx = Math.abs(wx - originA[0]);
    const lz = Math.abs(wz - originA[2]);
    const bound = Math.max(lx - 6.35, lz - 6.35);
    if (bound < 1.2) {
      const rA = evaluateSDF(tapeA, wx, wy, wz, originA, { skipFloor: true });
      const dClip = Math.max(rA.d, bound);
      if (dClip < bestD) {
        bestD = dClip;
        bestInst = rA.inst;
        bestMat = rA.mat;
        bestSector = 0;
      }
    }
  }

  if (tapeB && originB) {
    const lx = Math.abs(wx - originB[0]);
    const lz = Math.abs(wz - originB[2]);
    const bound = Math.max(lx - 6.35, lz - 6.35);
    if (bound < 1.2) {
      const rB = evaluateSDF(tapeB, wx, wy, wz, originB, { skipFloor: true });
      const dClip = Math.max(rB.d, bound);
      if (dClip < bestD) {
        bestD = dClip;
        bestInst = rB.inst;
        bestMat = rB.mat;
        bestSector = 1;
      }
    }
  }

  return { d: bestD, inst: bestInst, mat: bestMat, sector: bestSector };
}

/**
 * Compute camera basis for BOTH First-Person ('fps') and Orbital ('orbit') modes,
 * with +Y strictly UP so floor is always at the bottom of the screen.
 */
export function computeCameraBasis(cam) {
  if (cam.mode === 'fps' && Array.isArray(cam.pos)) {
    const cp = Math.cos(cam.pitch);
    const sp = Math.sin(cam.pitch);
    const cy = Math.cos(cam.yaw);
    const sy = Math.sin(cam.yaw);

    // yaw=0 looks along -Z; +yaw turns right toward +X; +pitch looks UP toward +Y
    const fx = sy * cp;
    const fy = sp;
    const fz = -cy * cp;

    // right = normalize(cross(forward, [0, 1, 0])) = [cos(yaw), 0, sin(yaw)]
    const rx = cy;
    const ry = 0;
    const rz = sy;

    // up = cross(right, forward) -> up.y = cos(pitch) > 0 strictly!
    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;

    return {
      ro: [cam.pos[0], cam.pos[1], cam.pos[2]],
      forward: [fx, fy, fz],
      right: [rx, ry, rz],
      up: [ux, uy, uz],
      fovScale: 1.32,
    };
  }

  const cp = Math.cos(cam.pitch);
  const sp = Math.sin(cam.pitch);
  const cy = Math.cos(cam.yaw);
  const sy = Math.sin(cam.yaw);
  const tx = cam.target[0], ty = cam.target[1], tz = cam.target[2];

  const ro = [
    tx + cp * sy * cam.dist,
    ty + sp * cam.dist,
    tz + cp * cy * cam.dist,
  ];

  // forward = normalize(target - ro)
  let fx = tx - ro[0], fy = ty - ro[1], fz = tz - ro[2];
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;

  // right = normalize(cross(forward, [0, 1, 0])) = normalize([-fz, 0, fx])
  let rx = -fz, ry = 0, rz = fx;
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl; rz /= rl;

  // up = cross(right, forward) -> strictly +Y up!
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;

  return {
    ro,
    forward: [fx, fy, fz],
    right: [rx, ry, rz],
    up: [ux, uy, uz],
    fovScale: 1.45,
  };
}

/**
 * Compute 6-tap finite-difference SDF surface normal on CPU (for wall-sliding collision).
 */
export function evaluateNormal(tape, x, y, z, sectorOrigin = null, neighbor = null) {
  const e = 0.015;
  const evalAt = neighbor
    ? (px, py, pz) => evaluateWorldSDF(tape, sectorOrigin || [0, 0, 0], neighbor.tape, neighbor.origin, px, py, pz).d
    : (px, py, pz) => evaluateSDF(tape, px, py, pz, sectorOrigin).d;
  const nx = evalAt(x + e, y, z) - evalAt(x - e, y, z);
  const ny = evalAt(x, y + e, z) - evalAt(x, y - e, z);
  const nz = evalAt(x, y, z + e) - evalAt(x, y, z - e);
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

/**
 * Step First-Person player movement across the INFINITE seamless dual-sector world
 * with CPU SDF wall-sliding, floor gravity, double-jump, wall-bounce, dash impulse,
 * ground-slam, and underfoot material detection!
 */
export function stepFpsPlayer(
  tape,
  cam,
  { fwd = 0, strafe = 0, jump = false, jumpPressed = false, sprint = false, fly = 0, slam = false } = {},
  dt = 1 / 60,
  sectorOrigin = null,
  neighbor = null
) {
  const stepDt = clamp(dt, 0.004, 0.05);
  const speed = (sprint ? 6.4 : 3.8) * stepDt;
  const sy = Math.sin(cam.yaw);
  const cy = Math.cos(cam.yaw);

  let mx = sy * fwd + cy * strafe;
  let mz = -cy * fwd + sy * strafe;
  const ml = Math.hypot(mx, mz);
  if (ml > 1) { mx /= ml; mz /= ml; }

  // Apply decaying kinetic dash / wall-bounce impulse velocity
  if (!Array.isArray(cam.dashVel)) cam.dashVel = [0, 0, 0];
  cam.pos[0] += mx * speed + cam.dashVel[0] * stepDt;
  cam.pos[2] += mz * speed + cam.dashVel[2] * stepDt;
  const dashDamp = Math.exp(-stepDt * 8.5);
  cam.dashVel[0] *= dashDamp;
  cam.dashVel[1] *= dashDamp;
  cam.dashVel[2] *= dashDamp;

  const evalSample = (px, py, pz) => neighbor
    ? evaluateWorldSDF(tape, sectorOrigin || [0, 0, 0], neighbor.tape, neighbor.origin, px, py, pz)
    : evaluateSDF(tape, px, py, pz, sectorOrigin);

  if (typeof cam.velY !== 'number') cam.velY = 0;
  if (typeof cam.airJumps !== 'number') cam.airJumps = 1;
  if (typeof cam.slamming !== 'boolean') cam.slamming = false;
  const eyeRadius = 0.44;
  const footRes = evalSample(cam.pos[0], cam.pos[1] - 0.56, cam.pos[2]);
  const grounded = footRes.d < 0.44;

  let jumped = false;
  let doubleJumped = false;
  let wallBounced = false;
  let slammed = false;

  if (grounded) {
    cam.airJumps = 1;
    if (cam.slamming) {
      cam.slamming = false;
      slammed = true;
    }
  }

  if (fly !== 0) {
    cam.slamming = false;
    cam.velY = fly * 3.2;
  } else {
    if (slam && !grounded && !cam.slamming) {
      cam.slamming = true;
      cam.velY = -14.5;
    }

    if (jump && grounded) {
      cam.velY = 4.6;
      cam.slamming = false;
      jumped = true;
    } else if (jumpPressed && !grounded) {
      // Check for nearby SDF wall for kinetic wall-bounce!
      const bodyRes = evalSample(cam.pos[0], cam.pos[1] - 0.1, cam.pos[2]);
      if (bodyRes.d < 0.92 && bodyRes.mat !== OP.FLOOR) {
        const [wnx, wny, wnz] = evaluateNormal(tape, cam.pos[0], cam.pos[1] - 0.1, cam.pos[2], sectorOrigin, neighbor);
        if (Math.abs(wny) < 0.62) {
          cam.dashVel[0] = wnx * 8.2;
          cam.dashVel[2] = wnz * 8.2;
          cam.velY = 5.2;
          cam.slamming = false;
          wallBounced = true;
        }
      }
      if (!wallBounced && cam.airJumps > 0) {
        cam.airJumps--;
        cam.velY = 4.7;
        cam.slamming = false;
        doubleJumped = true;
      }
    } else if (!grounded) {
      const grav = cam.slamming ? 26.0 : 10.5;
      const minVy = cam.slamming ? -18.0 : -7.8;
      cam.velY = Math.max(minVy, cam.velY - grav * stepDt);
    } else if (cam.velY < 0) {
      cam.velY = 0;
    }
  }
  cam.pos[1] += cam.velY * stepDt;

  if (cam.pos[1] < -3.5) {
    cam.pos[1] = -3.5;
    cam.velY = 0;
  }
  cam.pos[1] = clamp(cam.pos[1], -3.5, 13.5);

  let collided = false;
  for (let iter = 0; iter < 3; iter++) {
    const res = evalSample(cam.pos[0], cam.pos[1], cam.pos[2]);
    if (res.d < eyeRadius) {
      const [nx, ny, nz] = evaluateNormal(tape, cam.pos[0], cam.pos[1], cam.pos[2], sectorOrigin, neighbor);
      const push = eyeRadius - res.d + 0.002;
      cam.pos[0] += nx * push;
      cam.pos[1] += ny * push;
      cam.pos[2] += nz * push;
      if (ny > 0.45 && cam.velY < 0) {
        if (cam.slamming) {
          cam.slamming = false;
          slammed = true;
        }
        cam.velY = 0;
      }
      collided = true;
    } else {
      break;
    }
  }
  return {
    collided,
    grounded,
    footMat: footRes.mat || OP.FLOOR,
    jumped,
    doubleJumped,
    wallBounced,
    slammed,
  };
}

/**
 * Raymarch a single ray on CPU using the exact same RPN VM as the GPU (supports dual-sector targeting, unlimited range!).
 */
export function raycastSDF(tape, ro, rd, maxDist = 180.0, maxSteps = 160, sectorOrigin = null, neighbor = null) {
  let t = 0.02;
  for (let step = 0; step < maxSteps; step++) {
    const px = ro[0] + rd[0] * t;
    const py = ro[1] + rd[1] * t;
    const pz = ro[2] + rd[2] * t;
    const hit = neighbor
      ? evaluateWorldSDF(tape, sectorOrigin || [0, 0, 0], neighbor.tape, neighbor.origin, px, py, pz)
      : evaluateSDF(tape, px, py, pz, sectorOrigin);
    const eps = 0.008 + t * 0.0004;
    if (hit.d < eps) {
      return {
        hit: true,
        t,
        pos: [px, py, pz],
        inst: hit.inst,
        mat: hit.mat,
        sector: hit.sector || 0,
      };
    }
    t += Math.max(0.012 + t * 0.001, hit.d * 0.92);
    if (t > maxDist) break;
  }
  return {
    hit: false,
    t: maxDist,
    pos: [ro[0] + rd[0] * maxDist, ro[1] + rd[1] * maxDist, ro[2] + rd[2] * maxDist],
    inst: -1,
    mat: OP.NOP,
    sector: 0,
  };
}

/**
 * Cast a ray from cursor NDC coordinates (ndcX in [-1,1], ndcY in [-1,1] bottom-to-top) with no weapon range cap.
 */
export function pickSurfaceAtNdc(tape, cam, ndcX, ndcY, aspect, sectorOrigin = null, neighbor = null) {
  const b = computeCameraBasis(cam);
  const uvx = ndcX * aspect;
  const uvy = ndcY;
  let rdx = b.forward[0] * b.fovScale + b.right[0] * uvx + b.up[0] * uvy;
  let rdy = b.forward[1] * b.fovScale + b.right[1] * uvx + b.up[1] * uvy;
  let rdz = b.forward[2] * b.fovScale + b.right[2] * uvx + b.up[2] * uvy;
  const rl = Math.hypot(rdx, rdy, rdz) || 1;
  return raycastSDF(tape, b.ro, [rdx / rl, rdy / rl, rdz / rl], 180.0, 160, sectorOrigin, neighbor);
}

// 8 fixed acoustic probe directions (6 axis-biased + 2 diagonal golden-angle vectors)
const ACOUSTIC_DIRS = [
  [ 1.000,  0.120,  0.080],
  [-0.980,  0.150, -0.120],
  [ 0.110,  0.970,  0.180],
  [-0.080, -0.985,  0.140],
  [ 0.140,  0.110,  0.984],
  [-0.120, -0.090, -0.988],
  [ 0.640,  0.520, -0.565],
  [-0.580,  0.480,  0.658],
].map(([x, y, z]) => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
});

/**
 * Cast 8 rays from the acoustic probe point inside the SDF chamber.
 * Converts hit distances -> physical delay times (ms) & resonant modes (Hz),
 * and winning opcodes -> acoustic material damping, feedback, wavefolder drive, shimmer.
 */
export function probeAcousticChamber(tape, cam, sectorOrigin = null) {
  const b = computeCameraBasis(cam);
  const so = sectorOrigin || [0, 0, 0];
  let origin;
  let focusTarget;

  if (cam.mode === 'fps' && Array.isArray(cam.pos)) {
    origin = [cam.pos[0], cam.pos[1], cam.pos[2]];
    const ct = [so[0], so[1] + 0.25, so[2]];
    const distToCore = Math.hypot(cam.pos[0] - ct[0], cam.pos[1] - ct[1], cam.pos[2] - ct[2]);
    focusTarget = distToCore < 7.2
      ? ct
      : [
          cam.pos[0] + b.forward[0] * 3.0,
          cam.pos[1] + b.forward[1] * 3.0,
          cam.pos[2] + b.forward[2] * 3.0,
        ];
  } else {
    const toCamX = b.ro[0] - cam.target[0];
    const toCamY = b.ro[1] - cam.target[1];
    const toCamZ = b.ro[2] - cam.target[2];
    const toCamLen = Math.hypot(toCamX, toCamY, toCamZ) || 1;
    const vx = toCamX / toCamLen;
    const vy = toCamY / toCamLen;
    const vz = toCamZ / toCamLen;

    origin = [
      cam.target[0] + vx * 0.25,
      cam.target[1] + vy * 0.25,
      cam.target[2] + vz * 0.25,
    ];
    for (let step = 0; step < 12; step++) {
      const check = evaluateSDF(tape, origin[0], origin[1], origin[2], sectorOrigin);
      if (check.d >= 0.08) break;
      const dist = 0.45 + step * 0.24;
      origin = [
        cam.target[0] + vx * dist,
        cam.target[1] + vy * dist,
        cam.target[2] + vz * dist,
      ];
    }
    focusTarget = cam.target;
  }

  const rays = [];
  let sumDist = 0;
  let hitCount = 0;
  let foldCount = 0;
  let subCount = 0;

  for (let i = 0; i < 8; i++) {
    const dir = ACOUSTIC_DIRS[i];
    let res = raycastSDF(tape, origin, dir, 12.0, 52, sectorOrigin);
    let effDist = res.t;

    if (!res.hit) {
      const shellR = 5.2;
      const sRo = [
        focusTarget[0] + dir[0] * shellR,
        focusTarget[1] + dir[1] * shellR,
        focusTarget[2] + dir[2] * shellR,
      ];
      const invDir = [-dir[0], -dir[1], -dir[2]];
      const inward = raycastSDF(tape, sRo, invDir, shellR * 1.4, 48, sectorOrigin);
      if (inward.hit) {
        res = inward;
        effDist = clamp(2.6 + inward.t, 1.5, 11.5);
      }
    }

    const meta = res.hit ? (OPCODE_META[res.mat & 0x0f] || OPCODE_META[0]) : OPCODE_META[0];

    // Map geometric distance [0.16 .. 12.0] to wider acoustic round-trip delay [2.6ms .. 118ms]
    // Tight spaces -> bright singing ~380Hz comb; open courtyards -> huge 8.5Hz cavernous hall!
    effDist = res.hit ? clamp(effDist, 0.16, 12.0) : (10.5 + i * 0.45);
    const primeSpread = 1.0 + (i - 3.5) * 0.023;
    const delayMs = clamp((2.4 + Math.pow(effDist, 1.18) * 6.4) * primeSpread, 2.3, 122.0);
    const modeHz = Math.round(1000.0 / delayMs);

    // Acoustic material parameters from winning opcode
    const fb = res.hit ? meta.fb : 0.30;
    const dampHz = res.hit ? meta.damp : 1600;
    const drive = res.hit ? meta.drive : 0.02;
    const shimmer = res.hit ? meta.shimmer : 0.02;

    if (res.hit) {
      hitCount++;
      sumDist += effDist;
      if (res.mat === OP.TWIST || res.mat === OP.FOLD) foldCount++;
      if (res.mat === OP.SUB) subCount++;
    }

    rays.push({
      line: i,
      origin,
      dir,
      hit: res.hit,
      dist: effDist,
      pos: res.pos,
      inst: res.inst,
      mat: res.mat,
      matName: meta.mat,
      delayMs,
      modeHz,
      fb,
      dampHz,
      drive,
      shimmer,
    });
  }

  const meanDist = hitCount > 0 ? sumDist / hitCount : 10.5;
  const enclosure = hitCount / 8.0; // 0 = open void, 1 = fully enclosed chamber
  const minDist = rays.reduce((acc, r) => (r.hit && r.dist < acc ? r.dist : acc), 12.0);
  const proximity = clamp(1.0 - (minDist - 0.25) / 2.8, 0, 1);

  // L/R lateral reflection asymmetry (ray 0 = +X right, ray 1 = -X left; rotated by camera yaw!)
  const cosY = Math.cos(cam.yaw || 0);
  const sinY = Math.sin(cam.yaw || 0);
  let leftSum = 0, rightSum = 0;
  for (const r of rays) {
    const lateral = r.dir[0] * cosY + r.dir[2] * sinY;
    const closeness = clamp(1.0 / (0.35 + r.dist), 0, 2.2);
    if (lateral > 0.1) rightSum += closeness * lateral;
    else if (lateral < -0.1) leftSum += closeness * (-lateral);
  }
  const stereoSkew = clamp((rightSum - leftSum) / Math.max(0.5, rightSum + leftSum), -1, 1);

  return {
    origin,
    rays,
    meanDist,
    minDist,
    proximity,
    stereoSkew,
    enclosure,
    foldRatio: foldCount / 8.0,
    apertureRatio: subCount / 8.0,
  };
}

function isPrimaryFloorJoin(tape, idx) {
  if (idx <= 1) return true;
  const op = tape[idx * 4] & 0x0f;
  return idx <= 6 && (op === OP.UNION || op === OP.SMOOTH);
}

/**
 * Mutate a specific instruction in the 128-byte tape using a weapon's primary OR alt-fire (`alt = true`).
 * Note: XOR never zeroes an opcode into NOP; FLOOR (inst <= 1) and the primary FLOOR+CHAMBER UNION join
 * are protected so a single shot or audio erosion can never make the entire world disappear!
 */
export function applyPatchTool(tape, instIdx, toolId, { alt = false, hitPos = null, sectorOrigin = null } = {}) {
  const idx = clamp(instIdx | 0, 0, INST_COUNT - 1);
  const off = idx * 4;
  const op = tape[off] & 0x0f;

  if (toolId === 'nop') {
    if (op === OP.FLOOR || isPrimaryFloorJoin(tape, idx)) {
      return { inst: idx, blocked: true, summary: `0x${hex2(off)} ANCHOR PROTECTED` };
    }
    tape[off] = 0; tape[off + 1] = 0; tape[off + 2] = 0; tape[off + 3] = 0;
    return { inst: idx, summary: `0x${hex2(off)} EXCISED -> NOP` };
  }

  if (toolId === 'xor') {
    if (alt) {
      // Alt-fire: bit-invert parameters while keeping opcode alive!
      tape[off + 1] = (~tape[off + 1]) & 0xff;
      tape[off + 2] = (tape[off + 2] ^ 0xCC) & 0xff;
      tape[off + 3] = (~tape[off + 3]) & 0xff;
      return { inst: idx, summary: `0x${hex2(off)} BIT-INVERT ${OPCODE_META[op].name}` };
    }
    // Primary fire: XOR glitch parameter bytes (never deletes opcode into NOP!)
    const nextOp = op === OP.FLOOR ? OP.FLOOR : (((op ^ 0x03) & 0x0f) || OP.GYROID);
    if (op >= OP.SPHERE && op <= OP.GYROID) {
      tape[off] = nextOp >= OP.SPHERE && nextOp <= OP.GYROID ? nextOp : OP.GYROID;
    }
    tape[off + 1] = clamp((tape[off + 1] ^ 0x3A) & 0xff, 24, 232);
    tape[off + 2] = clamp((tape[off + 2] ^ 0x5C) & 0xff, 20, 232);
    tape[off + 3] = clamp((tape[off + 3] ^ 0x69) & 0xff, 24, 232);
    return { inst: idx, summary: `0x${hex2(off)} XOR-GLITCH -> ${OPCODE_META[tape[off] & 0x0f].name}` };
  }

  if (toolId === 'stretch') {
    const dir = alt ? -1 : 1;
    tape[off + 1] = clamp(tape[off + 1] + dir * 18, 14, 244);
    tape[off + 2] = clamp(tape[off + 2] + dir * 10, 12, 244);
    return { inst: idx, summary: `0x${hex2(off)} ${OPCODE_META[op].name} ${alt ? 'SHRINK' : 'EXTEND'} ${tape[off + 1]}` };
  }

  if (toolId === 'carve') {
    if (alt) {
      // Alt-fire: seal SUB aperture back to solid UNION (or remove most recent bored porthole)
      if (op === OP.SUB) {
        if (idx >= 20 && (tape[(idx - 2) * 4] & 0x0f) === OP.TRANS) {
          for (let s = idx - 2; s <= idx; s++) {
            tape[s * 4] = 0; tape[s * 4 + 1] = 0; tape[s * 4 + 2] = 0; tape[s * 4 + 3] = 0;
          }
          return { inst: idx, summary: `0x${hex2(off)} SEALED PORTHOLE` };
        }
        tape[off] = OP.UNION;
        return { inst: idx, summary: `0x${hex2(off)} SEALED -> UNION` };
      }
      // Search backward from end of tape for player-bored portholes first
      for (let j = INST_COUNT - 1; j >= 20; j--) {
        if ((tape[j * 4] & 0x0f) === OP.SUB && (tape[(j - 2) * 4] & 0x0f) === OP.TRANS) {
          for (let s = j - 2; s <= j; s++) {
            tape[s * 4] = 0; tape[s * 4 + 1] = 0; tape[s * 4 + 2] = 0; tape[s * 4 + 3] = 0;
          }
          return { inst: j, summary: `0x${hex2(j * 4)} SEALED PORTHOLE` };
        }
      }
      for (let j = idx + 1; j < Math.min(INST_COUNT, idx + 4); j++) {
        if ((tape[j * 4] & 0x0f) === OP.SUB) {
          tape[j * 4] = OP.UNION;
          return { inst: j, summary: `0x${hex2(j * 4)} SEALED -> UNION` };
        }
      }
      tape[off + 1] = clamp(tape[off + 1] - 20, 18, 236);
      return { inst: idx, summary: `0x${hex2(off)} TIGHTEN CAVITY` };
    }

    // Primary fire: only widen player-carved portholes (idx >= 20); built-in archway cutouts get a fresh localized porthole!
    if (op === OP.SUB && idx >= 20) {
      tape[off + 1] = clamp(tape[off + 1] + 20, 16, 180);
      if (idx > 0 && (tape[(idx - 1) * 4] & 0x0f) >= OP.SPHERE && (tape[(idx - 1) * 4] & 0x0f) <= OP.GYROID) {
        tape[(idx - 1) * 4 + 1] = clamp(tape[(idx - 1) * 4 + 1] + 14, 24, 150);
      }
      return { inst: idx, summary: `0x${hex2(off)} WIDEN BORE` };
    }

    // Bore a localized 3D carved porthole RIGHT AT THE EXACT 3D HIT POINT using 3 free slots!
    if (hitPos && op !== OP.FLOOR) {
      const so = sectorOrigin || [0, 0, 0];
      const lx = hitPos[0] - so[0];
      const ly = hitPos[1] - so[1];
      const lz = hitPos[2] - so[2];
      // Only inject local porthole when within TRANS encoding bounds (~±3.9m of sector center)
      if (Math.abs(lx) < 3.85 && Math.abs(ly) < 3.85 && Math.abs(lz) < 3.85) {
        let baseSlot = -1;
        for (let s = 20; s <= INST_COUNT - 3; s++) {
          if ((tape[s * 4] & 0x0f) === OP.NOP && (tape[(s + 1) * 4] & 0x0f) === OP.NOP && (tape[(s + 2) * 4] & 0x0f) === OP.NOP) {
            baseSlot = s;
            break;
          }
        }
        if (baseSlot < 0) {
          // Recycle the final 6 slots cleanly as two rotating bore slots (26..28, 29..31)
          const hashBit = (Math.round(Math.abs(lx * 7 + lz * 11)) & 1);
          baseSlot = hashBit ? 29 : 26;
        }
        const tx = clamp(Math.round(lx / 0.03125 + 128), 4, 251);
        const ty = clamp(Math.round(ly / 0.03125 + 128), 96, 251); // keep above floor!
        const tz = clamp(Math.round(lz / 0.03125 + 128), 4, 251);
        tape[baseSlot * 4 + 0] = OP.TRANS;
        tape[baseSlot * 4 + 1] = tx;
        tape[baseSlot * 4 + 2] = ty;
        tape[baseSlot * 4 + 3] = tz;
        tape[(baseSlot + 1) * 4 + 0] = OP.SPHERE;
        tape[(baseSlot + 1) * 4 + 1] = 68; // ~0.86m radius acoustic porthole
        tape[(baseSlot + 1) * 4 + 2] = 0;
        tape[(baseSlot + 1) * 4 + 3] = 0;
        tape[(baseSlot + 2) * 4 + 0] = OP.SUB;
        tape[(baseSlot + 2) * 4 + 1] = 28;
        tape[(baseSlot + 2) * 4 + 2] = 0;
        tape[(baseSlot + 2) * 4 + 3] = 0;
        return { inst: baseSlot + 2, summary: `0x${hex2((baseSlot + 2) * 4)} BORED APERTURE` };
      }
    }

    // Fallback when no 3D hitPos or hitting non-primary boolean: hollow non-anchor shapes safely
    if ((op === OP.UNION || op === OP.SMOOTH) && !isPrimaryFloorJoin(tape, idx)) {
      tape[off] = OP.SUB;
      tape[off + 1] = clamp(tape[off + 1] || 36, 18, 120);
      return { inst: idx, summary: `0x${hex2(off)} CARVED -> SUB` };
    }
    for (let j = idx + 1; j < Math.min(INST_COUNT, idx + 4); j++) {
      const bop = tape[j * 4] & 0x0f;
      if ((bop === OP.UNION || bop === OP.SMOOTH) && !isPrimaryFloorJoin(tape, j)) {
        tape[j * 4] = OP.SUB;
        tape[j * 4 + 1] = 38;
        return { inst: j, summary: `0x${hex2(j * 4)} CARVED -> SUB` };
      }
    }
    if (op !== OP.FLOOR) {
      tape[off] = OP.GYROID;
      tape[off + 1] = 124; tape[off + 2] = 58; tape[off + 3] = 156;
      return { inst: idx, summary: `0x${hex2(off)} HOLLOW -> GYROID` };
    }
    return { inst: idx, summary: `0x${hex2(off)} FLOOR SOLID` };
  }

  if (toolId === 'warp') {
    const prevIdx = Math.max(0, idx - 1);
    const prevOp = tape[prevIdx * 4] & 0x0f;
    if (alt) {
      // Alt-fire: unwind twist/fold/repeat back toward clean Euclidean geometry
      const target = (prevOp >= OP.ROT && prevOp <= OP.REPEAT) ? prevIdx : idx;
      const top = tape[target * 4] & 0x0f;
      if (top === OP.TWIST) {
        tape[target * 4 + 1] = Math.round(tape[target * 4 + 1] + (128 - tape[target * 4 + 1]) * 0.55);
        return { inst: target, summary: `0x${hex2(target * 4)} UNWIND TWIST` };
      }
      if (top === OP.FOLD) {
        tape[target * 4 + 1] = Math.max(0, (tape[target * 4 + 1] & 3) - 1);
        tape[target * 4 + 3] = clamp(tape[target * 4 + 3] - 28, 32, 220);
        return { inst: target, summary: `0x${hex2(target * 4)} UNFOLD KIFS` };
      }
      if (top === OP.REPEAT) {
        tape[target * 4] = OP.ROT;
        return { inst: target, summary: `0x${hex2(target * 4)} UNWRAP -> ROT` };
      }
      return { inst: idx, summary: `0x${hex2(off)} STABILIZE` };
    }

    const warpCycle = [OP.TWIST, OP.FOLD, OP.REPEAT, OP.ROT];
    if (prevOp >= OP.ROT && prevOp <= OP.REPEAT) {
      const nextWarp = warpCycle[(warpCycle.indexOf(prevOp) + 1) % warpCycle.length];
      tape[prevIdx * 4] = nextWarp;
      tape[prevIdx * 4 + 1] = nextWarp === OP.FOLD ? 2 : 172;
      tape[prevIdx * 4 + 2] = 108;
      tape[prevIdx * 4 + 3] = 142;
      return { inst: prevIdx, summary: `0x${hex2(prevIdx * 4)} WARP -> ${OPCODE_META[nextWarp].name}` };
    }
    if (op === OP.FLOOR) {
      tape[off + 1] = clamp(tape[off + 1] + 8, 48, 112);
      return { inst: idx, summary: `0x${hex2(off)} FLOOR SHIFT` };
    }
    tape[off] = op === OP.TWIST ? OP.FOLD : OP.TWIST;
    tape[off + 1] = tape[off] === OP.FOLD ? 2 : 174;
    tape[off + 2] = 110;
    tape[off + 3] = 148;
    return { inst: idx, summary: `0x${hex2(off)} WARP -> ${OPCODE_META[tape[off]].name}` };
  }

  // Default: 'mutate' — forward (LMB) or reverse (RMB) semantic transmute!
  const primCycle = [OP.BOX, OP.TORUS, OP.OCTA, OP.SPHERE, OP.GYROID, OP.CYL];
  const boolCycle = [OP.UNION, OP.SUB, OP.SMOOTH];
  const domCycle  = [OP.TWIST, OP.FOLD, OP.REPEAT, OP.ROT];
  const step = alt ? -1 : 1;

  if (op === OP.FLOOR) {
    tape[off + 1] = clamp(tape[off + 1] + step * 10, 48, 112);
    return { inst: idx, summary: `0x${hex2(off)} FLOOR H=${tape[off + 1]}` };
  }
  if (primCycle.includes(op)) {
    const pos = primCycle.indexOf(op);
    const nextOp = primCycle[(pos + step + primCycle.length) % primCycle.length];
    tape[off] = nextOp;
    if (nextOp === OP.GYROID) {
      tape[off + 1] = clamp(tape[off + 1], 72, 180);
      tape[off + 2] = clamp(tape[off + 2], 42, 110);
      tape[off + 3] = clamp(tape[off + 3], 100, 190);
    } else if (nextOp === OP.TORUS) {
      tape[off + 1] = clamp(tape[off + 1], 76, 175);
      tape[off + 2] = clamp(tape[off + 2], 24, 90);
    }
    return { inst: idx, summary: `0x${hex2(off)} ${OPCODE_META[op].name} -> ${OPCODE_META[nextOp].name}` };
  }
  if (boolCycle.includes(op)) {
    if (isPrimaryFloorJoin(tape, idx)) {
      tape[off] = op === OP.UNION ? OP.SMOOTH : OP.UNION;
      tape[off + 1] = clamp(tape[off + 1] || 36, 18, 84);
      return { inst: idx, summary: `0x${hex2(off)} ${OPCODE_META[op].name} -> ${OPCODE_META[tape[off]].name}` };
    }
    const pos = boolCycle.indexOf(op);
    const nextOp = boolCycle[(pos + step + boolCycle.length) % boolCycle.length];
    tape[off] = nextOp;
    tape[off + 1] = clamp(tape[off + 1] || 42, 18, 96);
    return { inst: idx, summary: `0x${hex2(off)} ${OPCODE_META[op].name} -> ${OPCODE_META[nextOp].name}` };
  }
  if (domCycle.includes(op)) {
    const pos = domCycle.indexOf(op);
    const nextOp = domCycle[(pos + step + domCycle.length) % domCycle.length];
    tape[off] = nextOp;
    return { inst: idx, summary: `0x${hex2(off)} ${OPCODE_META[op].name} -> ${OPCODE_META[nextOp].name}` };
  }
  tape[off] = OP.TORUS;
  tape[off + 1] = 112; tape[off + 2] = 44; tape[off + 3] = 96;
  return { inst: idx, summary: `0x${hex2(off)} -> TORUS` };
}

/**
 * Autonomous generative MumbleSpeak phoneme synthesis directly from the 128-byte SDF-VM tape!
 * Turns MumbleSpeak into a living bytecode-driven formant instrument with zero user text box.
 */
export function tapeToPhonemes(tape, seed16 = 0) {
  const phonemes = [];
  for (let i = 0; i < INST_COUNT; i++) {
    const off = i * 4;
    const op = tape[off] & 0x0f;
    if (op === OP.NOP) continue;
    const a = tape[off + 1];
    const b = tape[off + 2];
    const c = tape[off + 3];
    // Map raw bytecode opcodes & parameters directly into vowel/consonant formant events
    const vowel = (op * 3 + (a >> 4) + (seed16 & 7)) % 10;
    const consonant = (op === OP.SUB || op === OP.GYROID) ? 2
      : (op === OP.BOX || op === OP.OCTA) ? 1
      : (op === OP.TORUS || op === OP.CYL) ? 4
      : (op === OP.TWIST || op === OP.FOLD) ? 3
      : 0;
    const pitch = ((b / 255) - 0.5) * 14;
    const ms = 85 + (c % 140);
    phonemes.push({
      vowel,
      consonant,
      pitch,
      amp: 0.65 + (a / 255) * 0.35,
      ms,
      text: '',
    });
    if (phonemes.length >= 16) break;
  }
  if (phonemes.length === 0) {
    phonemes.push({ vowel: 4, consonant: 0, pitch: -4, amp: 0.6, ms: 160, text: '' });
  }
  return phonemes;
}

/**
 * Scrub a single parameter byte (slot 1=a, 2=b, 3=c) with wrap/clamp safety.
 */
export function scrubInstructionParam(tape, instIdx, paramSlot, delta) {
  const idx = clamp(instIdx | 0, 0, INST_COUNT - 1);
  const slot = clamp(paramSlot | 0, 1, 3);
  const off = idx * 4 + slot;
  const next = clamp(tape[off] + delta, 0, 255);
  tape[off] = next;
  return {
    inst: idx,
    addr: off,
    value: next,
    summary: `0x${hex2(idx * 4)} ${OPCODE_META[tape[idx * 4] & 0x0f].name} P${slot}=${next}`,
  };
}

/**
 * Closed-loop audio-triggered bytecode erosion:
 * Sound energy writes directly back into the hottest resonant instruction!
 */
export function applyAudioErosion(tape, targetInst, centroidNorm, energy) {
  // Prefer the instruction that resonated; if void/floor, find an active non-floor instruction
  let idx = targetInst;
  if (idx < 2 || idx >= INST_COUNT || (tape[idx * 4] & 0x0f) === OP.NOP || (tape[idx * 4] & 0x0f) === OP.FLOOR) {
    const active = [];
    for (let i = 2; i < INST_COUNT; i++) {
      const op = tape[i * 4] & 0x0f;
      if (op !== OP.NOP && op !== OP.FLOOR && op !== OP.TRANS) active.push(i);
    }
    if (active.length === 0) return null;
    idx = active[Math.floor(clamp(centroidNorm, 0, 0.999) * active.length)];
  }

  const off = idx * 4;
  const op = tape[off] & 0x0f;
  const step = Math.max(3, Math.round(4 + energy * 14));
  const dir = centroidNorm > 0.45 ? 1 : -1;

  // High-centroid harsh resonance occasionally flips UNION<->SUB on non-anchor slots (never erases main vault!)
  if (energy > 0.72 && (op === OP.UNION || op === OP.SUB || op === OP.SMOOTH) && !isPrimaryFloorJoin(tape, idx)) {
    tape[off] = op === OP.SUB ? OP.SMOOTH : OP.SUB;
    tape[off + 1] = clamp(tape[off + 1] + step * dir, 14, 118);
    return {
      inst: idx,
      summary: `AUDIO -> 0x${hex2(off)} ${OPCODE_META[op].name}=>${OPCODE_META[tape[off]].name}`,
    };
  }

  // Otherwise erode parameter byte a or b while keeping geometry visible (never total black)
  const slot = centroidNorm > 0.55 ? 2 : 1;
  if (op === OP.FOLD && slot === 1) {
    tape[off + 2] = clamp(tape[off + 2] + step * dir, 36, 210);
  } else {
    tape[off + slot] = clamp(tape[off + slot] + step * dir, 18, 236);
  }
  return {
    inst: idx,
    summary: `AUDIO -> 0x${hex2(off)} ${OPCODE_META[op].name}[${slot}]=${hex2(tape[off + slot])}`,
  };
}

/**
 * Autonomous Core War drift cursor: nudges one byte at ip and advances.
 */
export function stepCoreWarDrift(tape, ip) {
  // Walk instructions 2..27 so floor/root stays anchored
  let idx = 2 + (ip % 26);
  for (let tries = 0; tries < 26; tries++) {
    const op = tape[idx * 4] & 0x0f;
    if (op !== OP.NOP && op !== OP.FLOOR && op !== OP.TRANS) break;
    idx = 2 + ((idx - 1) % 26);
  }
  const off = idx * 4;
  const op = tape[off] & 0x0f;
  const slot = 1 + (ip % 2);
  const delta = ((tape[(off + 3) & 0x7f] ^ ip) & 1) ? 7 : -7;
  if (op === OP.FOLD && slot === 1) {
    tape[off + 2] = clamp(tape[off + 2] + delta, 36, 210);
  } else if (op !== OP.NOP) {
    tape[off + slot] = clamp(tape[off + slot] + delta, 16, 238);
  }
  return {
    inst: idx,
    nextIp: (idx - 1) % 26,
    summary: `DRIFT -> 0x${hex2(off)} ${OPCODE_META[op].name}`,
  };
}

/**
 * Analyze the 128-byte SDF-VM tape to extract live musical structure directly from the 3D objects:
 *  - Primitive species (metallic rings/crystals vs concrete boxes vs porous gyroids)
 *  - Object scale (`avgSize`), carved apertures (`subCount`), domain warps (`twistCount`/`foldCount`/`repeatCount`)
 *  - Active instruction bitmask & XOR fingerprint (so every object edit directly reshapes the music!)
 */
export function analyzeTape(tape) {
  let activeOps = 0;
  let primOps = 0;
  let warpOps = 0;
  let subOps = 0;
  let crystalOps = 0;
  let solidOps = 0;
  let gyroidOps = 0;
  let repeatOps = 0;
  let sizeSum = 0;
  let byteSum = 0;
  let xorAcc = 0;
  let opSignature = 0;

  for (let i = 0; i < INST_COUNT; i++) {
    const off = i * 4;
    const op = tape[off] & 0x0f;
    const a = tape[off + 1], b = tape[off + 2], c = tape[off + 3];
    if (op !== OP.NOP) {
      activeOps++;
      opSignature = (Math.imul(opSignature ^ (op + 1), 31) + (a >> 3) + (b >> 4)) >>> 0;
    }
    if (op >= OP.SPHERE && op <= OP.GYROID) {
      primOps++;
      sizeSum += (a + b * 0.65 + c * 0.35) / (255 * 2.0);
    }
    if (op === OP.TORUS || op === OP.OCTA) crystalOps++;
    if (op === OP.BOX || op === OP.CYL || op === OP.SPHERE) solidOps++;
    if (op === OP.GYROID) gyroidOps++;
    if (op === OP.TWIST || op === OP.FOLD) warpOps++;
    if (op === OP.REPEAT) { warpOps++; repeatOps++; }
    if (op === OP.SUB) subOps++;
    byteSum += a + b + c;
    xorAcc ^= (op * 17 + a + (b << 1) + c) & 0xff;
  }

  const avgSize = primOps > 0 ? clamp(sizeSum / primOps, 0.05, 1.0) : 0.5;
  return {
    activeOps,
    primOps,
    crystalOps,
    solidOps,
    gyroidOps,
    repeatOps,
    subOps,
    warpOps,
    avgSize,
    opSignature,
    density: clamp(activeOps / 20.0, 0, 1),
    warpRatio: clamp(warpOps / Math.max(1, activeOps), 0, 1),
    subRatio: clamp(subOps / Math.max(1, activeOps), 0, 1),
    crystalRatio: clamp(crystalOps / Math.max(1, primOps), 0, 1),
    gyroidRatio: clamp(gyroidOps / Math.max(1, primOps), 0, 1),
    energyNorm: clamp((byteSum / (INST_COUNT * 3 * 255)) * 1.65, 0, 1),
    entropy: xorAcc / 255.0,
  };
}

/**
 * Build a Haecceity scene pinned to a specific Genre_Bin project or Archetype
 * (for live switching across all 40 projects & 6 archetypes in the Sound Suite).
 */
export function createSceneWithOverrides(seed16, { projectId = null, archetype = null, glitchCount = 40 } = {}) {
  const proj = projectId ? GENRE_BIN_PROJECTS.find((p) => p.id === projectId) : null;
  const effArch = proj ? proj.archetype : archetype;
  const sc = createScene(seed16, { backgroundCount: 51, glitchCount, archetype: effArch });
  if (proj) {
    sc.primaryProject = proj;
    sc.tempoArchetype = proj.archetype;
    sc.archetypeName = COMPOSITION_ARCHETYPES[proj.archetype] || sc.archetypeName;
    sc.kitOrder = [proj.kits[0], proj.kits[1] ?? proj.kits[0], sc.donorProject.kits[0], proj.kits[2] ?? proj.kits[0]];
    sc.kickOrder = [proj.kickRecipes[0], proj.kickRecipes[1] ?? proj.kickRecipes[0], sc.donorProject.kickRecipes[0], proj.kickRecipes[0]];
    if (proj.ambientPreset) {
      sc.ambientPreset = { ...proj.ambientPreset, name: `${proj.ambientPreset.name} × ${sc.donorProject.name}` };
    }
    sc.bpmMin = proj.bpm[0];
    sc.bpmMax = proj.bpm[1];
  }
  return sc;
}

/**
 * Derive a dramatically responsive Haecceity XY audio/visual frame from:
 *  - 3D Walking Territory (East/West & North/South sweep ALL 4 quadrants, kits, kicks, BPM, filter!)
 *  - Physical Wall Proximity & Acoustic Enclosure (tight cramped rooms crush/resonate; open halls bloom!)
 *  - Currently Aimed 3D Object (`aimHit` material & distance voice timbre, IDM, FX!)
 *  - Persistent Weapon Impact State (`worldAudio` from 1:MUT kit shifts, 2:SUB pressure, 4:WRP chaos, 5:XOR crush!)
 *  - Explicit Sound Suite overrides (`soundCfg`).
 */
export function coupleTapeToHaecceityFrame(scene, tape, cam, chamber, soundCfg = null, worldCtx = null) {
  const stats = analyzeTape(tape);

  // 3D walking & 3D object edits directly drive Haecceity Web's REAL (x, y) allocator!
  // Keeps 100% of Haecceity Web's authentic drum patterns, kicks, IDM, unstable DSP, and FX intact!
  const px = cam.mode === 'fps' && Array.isArray(cam.pos) ? cam.pos[0] : Math.sin(cam.yaw) * 3.4;
  const pz = cam.mode === 'fps' && Array.isArray(cam.pos) ? cam.pos[2] : Math.cos(cam.yaw) * 3.4;

  let walkX = 0.5 + 0.46 * Math.sin(px * 0.44 + (cam.yaw || 0) * 0.45);
  let walkY = 0.5 + 0.46 * Math.cos(pz * 0.40 - (cam.pitch || 0) * 0.60);
  if (Array.isArray(worldCtx?.pathOrbPos)) {
    const orbX = 0.5 + 0.46 * Math.sin(worldCtx.pathOrbPos[0] * 0.52);
    const orbY = 0.5 + 0.46 * Math.cos(worldCtx.pathOrbPos[2] * 0.52);
    walkX = walkX * 0.62 + orbX * 0.38;
    walkY = walkY * 0.62 + orbY * 0.38;
  }
  const wMod = worldCtx?.weaponMod || {};

  // Every weapon/object mutation sweeps Haecceity's real XY plane boldly across quadrants!
  const objX = 0.5 + (stats.crystalRatio - 0.3) * 0.75 + (wMod.mutShift || 0) * 0.23 - (wMod.stretchBias || 0) * 0.45;
  const objY = 0.5 + stats.warpRatio * 0.65 - stats.subRatio * 0.55 + (wMod.warpBias || 0) * 0.38 - (wMod.subOpen || 0) * 0.38;
  const wrap01 = (v) => {
    const m = v - Math.floor(v);
    return clamp(m, 0.02, 0.98);
  };
  const x = wrap01(walkX * 0.52 + objX * 0.48);
  const y = clamp(walkY * 0.52 + clamp(objY, 0.02, 0.98) * 0.48, 0.02, 0.98);

  // Use Haecceity Web's EXACT built-in allocateFromXY frame!
  const frame = allocateFromXY(scene, x, y);

  // Clean, Haecceity-native weapon modulations (no fake extra synths or corrupted patterns):
  const roomNorm = clamp((chamber.meanDist - 0.5) / 7.0, 0, 1);

  // 3:±P stretch/shrink directly bends BPM & Haecceity drumPitchShift
  if (wMod.stretchBias) {
    frame.bpm = Math.round(clamp(frame.bpm - wMod.stretchBias * 34, 34, 230));
    frame.drumPitchShift = clamp((frame.drumPitchShift || 0) - wMod.stretchBias * 10, -12, 12);
    if (frame.kick) {
      frame.kick.pitchMidi = Math.round(clamp((frame.kick.pitchMidi ?? 34) - wMod.stretchBias * 8, 22, 52));
    }
  }

  // 1:MUT directly cycles Haecceity's 12 Drumkits & 8 Kick Recipes!
  if (wMod.mutShift) {
    frame.kitIndex = (frame.kitIndex + wMod.mutShift) % 12;
    if (frame.kick) frame.kick.recipe = (frame.kick.recipe + wMod.mutShift) % 8;
  }

  // 2:SUB carving opens Haecceity's ambient filter & cuts unstable feedback pressure
  if (wMod.subOpen) {
    if (frame.unstableDsp?.ambientPreset) {
      frame.unstableDsp.ambientPreset.cutoff = Math.round(
        clamp(frame.unstableDsp.ambientPreset.cutoff * (1.0 + wMod.subOpen * 0.85), 160, 7600)
      );
    }
    if (frame.unstableParams) {
      frame.unstableParams.fbGain = clamp(frame.unstableParams.fbGain * (1.0 - wMod.subOpen * 0.45), 0.08, 0.84);
    }
  }

  // 4:WRP directly shifts Haecceity's DSP Routing, IDM model, FM index & Glitch FX!
  if ((wMod.warpBias || 0) > 0.05) {
    frame.unstableDsp.routingIndex = (frame.unstableDsp.routingIndex + Math.ceil(wMod.warpBias * 2)) % 8;
    frame.unstableParams.fmIndex = clamp(frame.unstableParams.fmIndex + wMod.warpBias * 2.2, 0.05, 5.8);
    frame.idm.model = (frame.idm.model + Math.ceil(wMod.warpBias * 2)) % 7;
    frame.idm.wet = clamp(Math.max(frame.idm.wet, 0.78), 0, 1.0);
    frame.glitch.wet = clamp(Math.max(frame.glitch.wet, 0.35 + wMod.warpBias * 0.38), 0, 0.94);
  }

  // 5:XOR directly engages Haecceity's bitcrush, Chop & Screw, and Glitch FX!
  if ((wMod.xorSurge || 0) > 0.06) {
    frame.unstableDsp.bitDepth = Math.round(clamp(16 - wMod.xorSurge * 10, 4, 16));
    frame.unstableDsp.srDivider = Math.max(1, Math.round(1 + wMod.xorSurge * 10));
    frame.glitch.wet = clamp(Math.max(frame.glitch.wet, 0.55 + wMod.xorSurge * 0.40), 0, 0.95);
    frame.chopScrew.wet = clamp(Math.max(frame.chopScrew.wet, 0.45 + wMod.xorSurge * 0.48), 0, 0.92);
  }

  // Spatial L/R reflection skew drives Haecceity's built-in 3D Psychoacoustics!
  frame.psychoacoustics.x = clamp(chamber.stereoSkew || 0, -1, 1);
  frame.psychoacoustics.y = clamp(roomNorm * 2 - 1, -1, 1);

  // MumbleSpeak disabled completely in haecceity-sdf
  frame.mumble = { active: false, density: 0, vocalSize: 1.0, pitchShift: 0, fragment: 0 };

  const worldSculpt = {
    cutoffNorm: clamp(0.65 + (wMod.subOpen || 0) * 0.25, 0.1, 1.0),
    morphWash: 0,
  };

  // Explicit Sound Suite overrides always win when manually selected
  if (soundCfg) {
    if (typeof soundCfg.kitIndex === 'number') frame.kitIndex = clamp(soundCfg.kitIndex, 0, 11);
    if (typeof soundCfg.kickRecipe === 'number') frame.kick.recipe = clamp(soundCfg.kickRecipe, 0, 7);
    if (typeof soundCfg.idmModel === 'number') {
      frame.idm.model = clamp(soundCfg.idmModel, 0, 6);
      frame.idm.wet = Math.max(frame.idm.wet, 0.85);
      frame.idm.amount = Math.max(frame.idm.amount, 0.68);
    }
    if (typeof soundCfg.routingIndex === 'number') {
      frame.unstableDsp.routingIndex = clamp(soundCfg.routingIndex, 0, 7);
      frame.routingName = DSP_ROUTINGS[frame.unstableDsp.routingIndex];
    }
    if (soundCfg.artifactMode === 'off') {
      frame.artifact.wet = 0;
    } else if (typeof soundCfg.artifactMode === 'number') {
      frame.artifact.model = clamp(soundCfg.artifactMode, 0, 3);
      frame.artifact.wet = 0.72;
    }
    if (soundCfg.glitchFxMode === 'off') {
      frame.glitch.wet = 0;
    } else if (typeof soundCfg.glitchFxMode === 'number') {
      frame.glitch.model = clamp(soundCfg.glitchFxMode, 0, 5);
      frame.glitch.wet = 0.78;
    }
    if (soundCfg.chopScrewMode === 'off') {
      frame.chopScrew.wet = 0;
    } else if (soundCfg.chopScrewMode === 'slow') {
      frame.chopScrew.wet = 0.85;
      frame.chopScrew.p0 = 0.30;
    } else if (soundCfg.chopScrewMode === 'rotor') {
      frame.chopScrew.wet = 0.85;
      frame.chopScrew.p0 = 0.66;
    }
    if (soundCfg.psychoMode === 'off') {
      frame.psychoacoustics.wet = 0;
    } else if (typeof soundCfg.psychoMode === 'number') {
      frame.psychoacoustics.model = clamp(soundCfg.psychoMode, 0, 4);
      frame.psychoacoustics.wet = 0.82;
    }
  }

  return { frame, stats, worldSculpt, x, y };
}

/**
 * Smoothly interpolate two Haecceity frames (`t` in [0..1]) so walking between
 * adjacent 14m soundscapes morphs BPM, pitch, filter, FM, delays, and FX seamlessly
 * instead of abruptly hard-cutting!
 */
export function blendHaecceityFrames(fa, fb, tIn) {
  const t = clamp(tIn, 0, 1);
  if (!fb || t <= 0.005) return fa;
  if (!fa || t >= 0.995) return fb;
  const lerp = (a, b) => a + (b - a) * t;
  const base = t < 0.5 ? fa : fb;

  const out = {
    ...base,
    bpm: Math.round(lerp(fa.bpm ?? 120, fb.bpm ?? 120)),
    drumPitchShift: Number(lerp(fa.drumPitchShift ?? 0, fb.drumPitchShift ?? 0).toFixed(2)),
    kick: {
      ...(base.kick || {}),
      pitchMidi: Math.round(lerp(fa.kick?.pitchMidi ?? 34, fb.kick?.pitchMidi ?? 34)),
      decayMs: Math.round(lerp(fa.kick?.decayMs ?? 300, fb.kick?.decayMs ?? 300)),
      drive1: lerp(fa.kick?.drive1 ?? 0.45, fb.kick?.drive1 ?? 0.45),
      click: lerp(fa.kick?.click ?? 0.9, fb.kick?.click ?? 0.9),
    },
    unstableDsp: {
      ...(base.unstableDsp || {}),
      droneBaseHz: Number(lerp(fa.unstableDsp?.droneBaseHz ?? 55, fb.unstableDsp?.droneBaseHz ?? 55).toFixed(2)),
      fbDelayLMs: Number(lerp(fa.unstableDsp?.fbDelayLMs ?? 120, fb.unstableDsp?.fbDelayLMs ?? 120).toFixed(1)),
      fbDelayRMs: Number(lerp(fa.unstableDsp?.fbDelayRMs ?? 140, fb.unstableDsp?.fbDelayRMs ?? 140).toFixed(1)),
      bitDepth: Math.round(lerp(fa.unstableDsp?.bitDepth ?? 16, fb.unstableDsp?.bitDepth ?? 16)),
      srDivider: Math.max(1, Math.round(lerp(fa.unstableDsp?.srDivider ?? 1, fb.unstableDsp?.srDivider ?? 1))),
      ambientPreset: base.unstableDsp?.ambientPreset ? {
        ...base.unstableDsp.ambientPreset,
        cutoff: Math.round(lerp(fa.unstableDsp?.ambientPreset?.cutoff ?? 1200, fb.unstableDsp?.ambientPreset?.cutoff ?? 1200)),
        res: lerp(fa.unstableDsp?.ambientPreset?.res ?? 0.2, fb.unstableDsp?.ambientPreset?.res ?? 0.2),
      } : undefined,
    },
    unstableParams: {
      ...(base.unstableParams || {}),
      fmIndex: lerp(fa.unstableParams?.fmIndex ?? 0.8, fb.unstableParams?.fmIndex ?? 0.8),
      shaperDrive: lerp(fa.unstableParams?.shaperDrive ?? 0.3, fb.unstableParams?.shaperDrive ?? 0.3),
      fbGain: lerp(fa.unstableParams?.fbGain ?? 0.3, fb.unstableParams?.fbGain ?? 0.3),
    },
    idm: {
      ...(base.idm || {}),
      wet: lerp(fa.idm?.wet ?? 0, fb.idm?.wet ?? 0),
      amount: lerp(fa.idm?.amount ?? 0.3, fb.idm?.amount ?? 0.3),
    },
    artifact: { ...(base.artifact || {}), wet: lerp(fa.artifact?.wet ?? 0, fb.artifact?.wet ?? 0) },
    glitch: { ...(base.glitch || {}), wet: lerp(fa.glitch?.wet ?? 0, fb.glitch?.wet ?? 0) },
    chopScrew: { ...(base.chopScrew || {}), wet: lerp(fa.chopScrew?.wet ?? 0, fb.chopScrew?.wet ?? 0) },
    psychoacoustics: {
      ...(base.psychoacoustics || {}),
      wet: lerp(fa.psychoacoustics?.wet ?? 0, fb.psychoacoustics?.wet ?? 0),
      x: lerp(fa.psychoacoustics?.x ?? 0, fb.psychoacoustics?.x ?? 0),
      y: lerp(fa.psychoacoustics?.y ?? 0, fb.psychoacoustics?.y ?? 0),
    },
  };
  return out;
}

export function hex2(n) {
  return (n & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

export function disassembleInstruction(tape, instIdx) {
  const off = instIdx * 4;
  const op = tape[off] & 0x0f;
  const a = tape[off + 1];
  const b = tape[off + 2];
  const c = tape[off + 3];
  const meta = OPCODE_META[op];

  if (op === OP.NOP) return 'NOP';
  if (op === OP.FLOOR) return `FLOOR ${((a - 128) / 32).toFixed(2)}`;
  if (op === OP.SPHERE) return `SPHERE ${(0.15 + (a / 255) * 2.65).toFixed(2)}`;
  if (op === OP.BOX) return `BOX ${a},${b},${c}`;
  if (op === OP.TORUS) return `TORUS ${a},${b}`;
  if (op === OP.OCTA) return `OCTA ${(0.2 + (a / 255) * 2.8).toFixed(2)}`;
  if (op === OP.CYL) return `CYL ${a},${b}`;
  if (op === OP.GYROID) return `GYROID f${a} t${b}`;
  if (op === OP.TRANS) return `TRANS ${((a - 128) / 32).toFixed(1)},${((b - 128) / 32).toFixed(1)},${((c - 128) / 32).toFixed(1)}`;
  if (op === OP.ROT) return `ROT ${a},${b},${c}`;
  if (op === OP.TWIST) return `TWIST ${((a - 128) / 56).toFixed(2)} ${'YZX'[b % 3]}`;
  if (op === OP.FOLD) return `FOLD x${1 + (a & 3)} ${b},${c}`;
  if (op === OP.REPEAT) return `REPEAT ${a},${b},${c}`;
  if (op === OP.UNION) return 'UNION';
  if (op === OP.SUB) return `SUB k${a}`;
  if (op === OP.SMOOTH) {
    const mode = b < 128 ? 'U' : b < 192 ? 'I' : 'SHL';
    return `SMOOTH ${mode} k${a}`;
  }
  return meta.name;
}

/**
 * Smoothly morph two 128-byte SDF-VM chamber tapes (`t` in [0..1]) for the A/B Morph Crossfader.
 * Interpolates parameter bytes cleanly while protecting floor anchors and structural joins.
 */
export function morphTapes(tapeA, tapeB, tIn) {
  const t = clamp(Number(tIn) || 0, 0, 1);
  const out = new Uint8Array(TAPE_BYTES);
  if (!tapeA || !tapeB) return tapeA ? new Uint8Array(tapeA) : out;
  for (let i = 0; i < INST_COUNT; i++) {
    const off = i * 4;
    const opA = tapeA[off] & 0x0f;
    const opB = tapeB[off] & 0x0f;
    if (i <= 1) {
      out[off] = tapeA[off];
      out[off + 1] = Math.round(tapeA[off + 1] + (tapeB[off + 1] - tapeA[off + 1]) * t);
      out[off + 2] = Math.round(tapeA[off + 2] + (tapeB[off + 2] - tapeA[off + 2]) * t);
      out[off + 3] = Math.round(tapeA[off + 3] + (tapeB[off + 3] - tapeA[off + 3]) * t);
      continue;
    }
    let op = t < 0.5 ? opA : opB;
    if (i <= 6 && op === OP.SUB && (opA === OP.UNION || opB === OP.UNION)) op = OP.UNION;
    out[off] = op;
    // If one side is NOP and the other is active, ease parameters from/to neutral midpoint
    if (opA === OP.NOP && opB !== OP.NOP) {
      const k = clamp((t - 0.35) / 0.65, 0, 1);
      out[off] = k > 0.05 ? opB : OP.NOP;
      out[off + 1] = Math.round(tapeB[off + 1] * k);
      out[off + 2] = Math.round(tapeB[off + 2] * k);
      out[off + 3] = Math.round(tapeB[off + 3] * k);
    } else if (opB === OP.NOP && opA !== OP.NOP) {
      const k = clamp((0.65 - t) / 0.65, 0, 1);
      out[off] = k > 0.05 ? opA : OP.NOP;
      out[off + 1] = Math.round(tapeA[off + 1] * k);
      out[off + 2] = Math.round(tapeA[off + 2] * k);
      out[off + 3] = Math.round(tapeA[off + 3] * k);
    } else {
      out[off + 1] = Math.round(tapeA[off + 1] + (tapeB[off + 1] - tapeA[off + 1]) * t);
      out[off + 2] = Math.round(tapeA[off + 2] + (tapeB[off + 2] - tapeA[off + 2]) * t);
      out[off + 3] = Math.round(tapeA[off + 3] + (tapeB[off + 3] - tapeA[off + 3]) * t);
    }
  }
  return out;
}

/**
 * Serialize a 128-byte SDF-VM tape into a compact 256-char uppercase hex string.
 */
export function tapeToHex(tape) {
  let s = '';
  for (let i = 0; i < TAPE_BYTES; i++) {
    s += hex2(tape[i] || 0);
  }
  return s;
}

/**
 * Parse a hex string (up to 256 hex chars) into a safe 128-byte SDF-VM tape.
 */
export function hexToTape(hexStr) {
  const clean = String(hexStr || '').replace(/[^0-9a-fA-F]/g, '');
  if (clean.length < 16) return null;
  const tape = new Uint8Array(TAPE_BYTES);
  const byteLen = Math.min(TAPE_BYTES, Math.floor(clean.length / 2));
  for (let i = 0; i < byteLen; i++) {
    tape[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) & 0xff;
  }
  // Ensure opcode nibbles stay within 0..15 and keep floor slot safe
  for (let i = 0; i < INST_COUNT; i++) {
    tape[i * 4] &= 0x0f;
  }
  if (tape[4] !== OP.FLOOR) {
    tape[0] = OP.TRANS; tape[1] = 128; tape[2] = 128; tape[3] = 128;
    tape[4] = OP.FLOOR; tape[5] = 78; tape[6] = 0; tape[7] = 0;
  }
  return tape;
}

/**
 * Morph the arena's 128-byte SDF geometry dynamically during multi-phase Convergence Boss fights
 * whenever a stem-limb is shattered (shifts warps/folds/sculptures while keeping floor intact!).
 */
export function mutateTapeBossPhase(tape, phaseIdx = 0) {
  if (!tape || tape.length < TAPE_BYTES) return;
  const p = (phaseIdx | 0) & 3;
  const domPool = [OP.TWIST, OP.FOLD, OP.ROT, OP.REPEAT];
  const primPool = [OP.OCTA, OP.TORUS, OP.GYROID, OP.CYL];
  for (let i = 8; i < 20; i++) {
    const off = i * 4;
    const op = tape[off] & 0x0f;
    if (op === OP.NOP || op === OP.FLOOR || isPrimaryFloorJoin(tape, i)) continue;
    if (op >= OP.ROT && op <= OP.REPEAT) {
      tape[off] = domPool[(i + p) % domPool.length];
      tape[off + 1] = tape[off] === OP.FOLD ? (1 + (p % 2)) : clamp(128 + ((p & 1) ? 46 : -44), 32, 224);
      tape[off + 2] = clamp(80 + p * 28, 32, 210);
    } else if (op >= OP.SPHERE && op <= OP.GYROID && ((i + p) % 3 === 0)) {
      tape[off] = primPool[(i + p) % primPool.length];
      tape[off + 1] = clamp(tape[off + 1] + ((p & 1) ? 26 : -22), 38, 210);
    }
  }
}
