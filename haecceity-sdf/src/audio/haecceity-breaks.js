/**
 * Haecceity Breaks Library (`haecceity-breaks.js`)
 *
 * 16 curated procedural breakbeat grooves built natively for Haecceity Web's
 * 16-step `kickPattern` + 8x16 `drumPattern` matrix and 12 procedural Drumkits
 * (especially Kit 10: Amen Vault, Kit 3: Crate Dust, Kit 6: Gabber Chop,
 * Kit 1: Hydraulic Piston, Kit 5: Iron Foundry, Kit 11: Bone Room, Kit 7: Microsound).
 *
 * Complements every Haecceity composition archetype AND mutates dynamically
 * in response to live SDF enemies, combat kills, and Convergence Boss limb dismantling.
 *
 * DrumVoice Slot Map in `haecceity-worklet.js`:
 *   0: Low Body / Break Kick    1: Main Snare / Crack     2: Ghost Snare / Rim / Clap
 *   3: Closed Hat / Tick        4: Open Hat / Ride        5: Perc / Bongo / Metal
 *   6: Low Tom / Sub Perc       7: Crash / Wire KS Tail
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Helper to parse compact 16-char step strings into velocity arrays:
 * '.' = 0, 'g' = 0.34 (ghost), 'm' = 0.62 (mid), 'x' = 0.86 (hit), 'X' = 1.0 (accent)
 */
function parseRow(str) {
  const out = new Array(16).fill(0);
  for (let i = 0; i < 16 && i < str.length; i++) {
    const ch = str[i];
    if (ch === 'X') out[i] = 1.0;
    else if (ch === 'x') out[i] = 0.84;
    else if (ch === 'm') out[i] = 0.60;
    else if (ch === 'g') out[i] = 0.34;
    else out[i] = 0;
  }
  return out;
}

function parseKick(str) {
  const out = new Array(16).fill(0);
  for (let i = 0; i < 16 && i < str.length; i++) {
    const ch = str[i];
    if (ch === 'X') out[i] = 2;
    else if (ch === 'x' || ch === 'm') out[i] = 1;
    else out[i] = 0;
  }
  return out;
}

function makeBreak(def) {
  return {
    id: def.id,
    name: def.name,
    archetypes: def.archetypes,
    kits: def.kits,
    kickRecipes: def.kickRecipes,
    bpmBias: def.bpmBias,
    idmModel: def.idmModel ?? 0,
    blendWeight: def.blendWeight ?? 0.78,
    kick: parseKick(def.kick),
    drums: [
      parseRow(def.s0 || '................'),
      parseRow(def.s1 || '................'),
      parseRow(def.s2 || '................'),
      parseRow(def.s3 || '................'),
      parseRow(def.s4 || '................'),
      parseRow(def.s5 || '................'),
      parseRow(def.s6 || '................'),
      parseRow(def.s7 || '................'),
    ],
  };
}

export const HAECCEITY_BREAKS = [
  makeBreak({
    id: 'amen_classic',
    name: 'Amen Vault Classic',
    archetypes: [0, 2], // DECONSTRUCTION, DIGITAL_HARDCORE
    kits: [10, 3, 6],
    kickRecipes: [0, 2, 5],
    bpmBias: [158, 178],
    idmModel: 0,
    blendWeight: 0.86,
    kick: 'X.x.......x.x...',
    s0:   'X.m.......x.m...',
    s1:   '....X..g.g..X..g',
    s2:   '.......m.g.....m',
    s3:   'x.x.x.x.x.x.x.x.',
    s4:   '..m...m...m...X.',
    s5:   '..........g...m.',
    s6:   '............g...',
    s7:   'X...............',
  }),
  makeBreak({
    id: 'amen_chop_jungle',
    name: 'Amen Chop Jungle',
    archetypes: [0, 2],
    kits: [10, 6, 4],
    kickRecipes: [2, 5, 6],
    bpmBias: [168, 196],
    idmModel: 2,
    blendWeight: 0.90,
    kick: 'X..x..x...x..x..',
    s0:   'X..m..m...x.....',
    s1:   '....X..g.X..X.gX',
    s2:   '..g...m.g..g..m.',
    s3:   'xmxxmxxmxxmxxmxx',
    s4:   '..m.....m....X..',
    s5:   '.....g......m..g',
    s6:   '.......m.......m',
    s7:   'X.......m.......',
  }),
  makeBreak({
    id: 'think_break',
    name: 'Think Break',
    archetypes: [0, 1],
    kits: [3, 10, 0],
    kickRecipes: [0, 1, 3],
    bpmBias: [150, 172],
    idmModel: 1,
    blendWeight: 0.84,
    kick: 'X......x..x.....',
    s0:   'X......m..x.....',
    s1:   '....X....g..X..g',
    s2:   '..g...m...g...m.',
    s3:   'xmxmxmxmxmxmxmxm',
    s4:   '......m.......m.',
    s5:   '.g.m.g.m.g.m.g.m',
    s6:   '................',
    s7:   'X...............',
  }),
  makeBreak({
    id: 'apache_gallop',
    name: 'Apache Gallop',
    archetypes: [0, 1, 3],
    kits: [3, 2, 10],
    kickRecipes: [0, 3, 4],
    bpmBias: [128, 165],
    idmModel: 3,
    blendWeight: 0.82,
    kick: 'X.........x..x..',
    s0:   'X.........m..m..',
    s1:   '....X.......X...',
    s2:   '..g....g..g....g',
    s3:   'x.x.x.x.x.x.x.x.',
    s4:   '......m.......m.',
    s5:   'm.ggm.g.m.ggm.x.',
    s6:   '..m...x...m...x.',
    s7:   '................',
  }),
  makeBreak({
    id: 'funky_drummer',
    name: 'Funky Drummer Ghost',
    archetypes: [0, 1],
    kits: [10, 3, 8],
    kickRecipes: [0, 1, 7],
    bpmBias: [108, 152],
    idmModel: 0,
    blendWeight: 0.82,
    kick: 'X.x...x.....x...',
    s0:   'X.m...m.....m...',
    s1:   '....X..g.g.gX..g',
    s2:   '.......m.g.m...m',
    s3:   'xmxmxmxmxmxmxmxm',
    s4:   '.......m.....m..',
    s5:   '................',
    s6:   '.............g..',
    s7:   '................',
  }),
  makeBreak({
    id: 'hot_pants',
    name: 'Hot Pants Shuffle',
    archetypes: [0, 1, 2],
    kits: [3, 4, 10],
    kickRecipes: [1, 2, 0],
    bpmBias: [144, 174],
    idmModel: 4,
    blendWeight: 0.84,
    kick: 'X..x......x.....',
    s0:   'X..m......m.....',
    s1:   '....X..g....X.g.',
    s2:   '..g...m..g....m.',
    s3:   'xxmxxxmxxxmxxxmx',
    s4:   '..m...m...m...m.',
    s5:   '........g.....g.',
    s6:   '................',
    s7:   'X...............',
  }),
  makeBreak({
    id: 'skull_snaps',
    name: 'Skull Snaps Concrete',
    archetypes: [0, 3, 4],
    kits: [11, 10, 3],
    kickRecipes: [4, 7, 0],
    bpmBias: [88, 146],
    idmModel: 1,
    blendWeight: 0.85,
    kick: 'X.......x.x.....',
    s0:   'X.......m.m.....',
    s1:   '....X.......X...',
    s2:   '.......g.......g',
    s3:   'x.m.x.m.x.m.x.m.',
    s4:   '..............X.',
    s5:   '..........g.....',
    s6:   'X.......m.......',
    s7:   '....g...........',
  }),
  makeBreak({
    id: 'cold_sweat',
    name: 'Cold Sweat Pocket',
    archetypes: [0, 1],
    kits: [10, 0, 3],
    kickRecipes: [0, 3, 1],
    bpmBias: [116, 158],
    idmModel: 0,
    blendWeight: 0.80,
    kick: 'X.........x...x.',
    s0:   'X.........m...m.',
    s1:   '....X..g....X...',
    s2:   '.......m..g....g',
    s3:   'x.x.x.x.x.x.x.x.',
    s4:   '..m.......m.....',
    s5:   '......g.......m.',
    s6:   '................',
    s7:   '................',
  }),
  makeBreak({
    id: 'shack_up',
    name: 'Shack Up Piston',
    archetypes: [0, 2, 3],
    kits: [1, 10, 5],
    kickRecipes: [2, 4, 5],
    bpmBias: [126, 168],
    idmModel: 2,
    blendWeight: 0.85,
    kick: 'X..x...x..x.....',
    s0:   'X..m...m..x.....',
    s1:   '....X.......X..m',
    s2:   '..g...g..g....g.',
    s3:   'x.xmx.xmx.xmx.xm',
    s4:   '......m.......m.',
    s5:   '....m.......m...',
    s6:   '..m.......m.....',
    s7:   'X...............',
  }),
  makeBreak({
    id: 'tramen_reese',
    name: 'Tramen Crossbreed',
    archetypes: [2, 0, 5],
    kits: [6, 10, 4],
    kickRecipes: [5, 6, 2],
    bpmBias: [168, 192],
    idmModel: 5,
    blendWeight: 0.90,
    kick: 'X..x......x..x..',
    s0:   'X..x......x..m..',
    s1:   '....X..g.g..X.m.',
    s2:   '..m....m..m....X',
    s3:   'xxxxxxxxxxxxxxxx',
    s4:   'X...m...X...m...',
    s5:   '......m.......m.',
    s6:   'X.........m.....',
    s7:   'X.......X.......',
  }),
  makeBreak({
    id: 'assembly_line',
    name: 'Assembly Line Foundry',
    archetypes: [3, 5, 2],
    kits: [5, 1, 11],
    kickRecipes: [4, 5, 6],
    bpmBias: [110, 150],
    idmModel: 3,
    blendWeight: 0.84,
    kick: 'X...x...X..x..x.',
    s0:   'X.......X..m....',
    s1:   '....X.......X..g',
    s2:   '..m...m...m...m.',
    s3:   'x.m.x.m.x.m.x.m.',
    s4:   '....m.......m...',
    s5:   'X..m..X..m..X..m',
    s6:   '......x.......x.',
    s7:   'X...............',
  }),
  makeBreak({
    id: 'halftime_illbient',
    name: 'Halftime Illbient',
    archetypes: [4, 3], // DARK_AMBIENT, DEATH_INDUSTRIAL
    kits: [11, 3, 2],
    kickRecipes: [7, 4, 0],
    bpmBias: [68, 98],
    idmModel: 1,
    blendWeight: 0.76,
    kick: 'X.........x..x..',
    s0:   'X.........m.....',
    s1:   '........X.......',
    s2:   '....g.......g..m',
    s3:   'x...m.g.x...m.g.',
    s4:   '..............m.',
    s5:   '..g.......g.....',
    s6:   'X.....m.........',
    s7:   '........m.......',
  }),
  makeBreak({
    id: 'micro_glitch_break',
    name: 'Microsound Glitch Break',
    archetypes: [1, 0], // MICROSOUND, DECONSTRUCTION
    kits: [7, 9, 4],
    kickRecipes: [1, 3, 0],
    bpmBias: [122, 168],
    idmModel: 6,
    blendWeight: 0.82,
    kick: 'X.....x...x...x.',
    s0:   'X.....m.......m.',
    s1:   '....X..g....X...',
    s2:   '.g.m..g..m.g..m.',
    s3:   'x.gxx.gxx.gxx.gx',
    s4:   '...m......m.....',
    s5:   '..m..g..m..g..m.',
    s6:   '.......g.....g..',
    s7:   '....g.......g...',
  }),
  makeBreak({
    id: 'gabber_breakcore',
    name: 'Gabber Breakcore',
    archetypes: [2, 5], // DIGITAL_HARDCORE, POWER_ELECTRONICS
    kits: [6, 4, 10],
    kickRecipes: [6, 5, 2],
    bpmBias: [180, 224],
    idmModel: 5,
    blendWeight: 0.92,
    kick: 'X.x.X.x.X.x.X.xx',
    s0:   'X...X...X...X...',
    s1:   '..X...X...X..XXX',
    s2:   '.m.m.m.m.m.m.m.m',
    s3:   'xxxxxxxxxxxxxxxx',
    s4:   'X...X...X...X...',
    s5:   '..m...m...m...m.',
    s6:   '....X.......X...',
    s7:   'X.......X.......',
  }),
  makeBreak({
    id: 'death_march_break',
    name: 'Death Industrial Stomp',
    archetypes: [3, 4, 5],
    kits: [5, 11, 1],
    kickRecipes: [4, 7, 5],
    bpmBias: [66, 108],
    idmModel: 4,
    blendWeight: 0.80,
    kick: 'X.....x.X.......',
    s0:   'X.....m.X.......',
    s1:   '....X.......X...',
    s2:   '..........g...m.',
    s3:   'm...m...m...m...',
    s4:   '..............X.',
    s5:   'X...m...X...m...',
    s6:   '..x.......x.....',
    s7:   'X...............',
  }),
  makeBreak({
    id: 'boss_convergence_break',
    name: 'Convergence Boss Amen',
    archetypes: [0, 2, 3, 5],
    kits: [10, 6, 5],
    kickRecipes: [5, 6, 2],
    bpmBias: [164, 198],
    idmModel: 5,
    blendWeight: 0.94,
    kick: 'X.x..x..X.x..xx.',
    s0:   'X.m..m..X.m..x..',
    s1:   '....X..g.X..X.gX',
    s2:   '..m...m...m...m.',
    s3:   'xmxmxmxmxmxmxmxm',
    s4:   'X...m...X...m..X',
    s5:   'm..g..m..g..m..x',
    s6:   'X.....m...X.....',
    s7:   'X.......X.......',
  }),
];

/**
 * Pick a deterministic break that complements the sector's Haecceity archetype & seed.
 */
export function selectBreakForSector(seed16, archetype, { overrideIdx = -1, isBoss = false } = {}) {
  if (overrideIdx >= 0 && overrideIdx < HAECCEITY_BREAKS.length) {
    return HAECCEITY_BREAKS[overrideIdx];
  }
  if (isBoss) {
    return HAECCEITY_BREAKS[HAECCEITY_BREAKS.length - 1];
  }
  const arch = clamp(archetype | 0, 0, 5);
  const matching = HAECCEITY_BREAKS.filter((b) => b.archetypes.includes(arch));
  const pool = matching.length > 0 ? matching : HAECCEITY_BREAKS;
  const idx = Math.abs((seed16 * 2654435761) >>> 16) % pool.length;
  return pool[idx];
}

/**
 * Blend a Haecceity break groove into a live `allocateFromXY` frame AND apply
 * dynamic enemy/combat/boss stem mutations!
 *
 * Returns a new frame object (never mutates the source frame arrays in place).
 */
export function applyHaecceityBreakToFrame(frame, breakDef, combatState = null) {
  if (!frame || !breakDef) return frame;

  const cs = combatState || {};
  const overclock = clamp(cs.overclock || 0, 0, 1);
  const leechThreat = clamp(cs.leechThreat || 0, 0, 1);
  const wormThreat = clamp(cs.wormThreat || 0, 0, 1);
  const wardenCharge = clamp(cs.wardenCharge || 0, 0, 1);
  const sirenThreat = clamp(cs.sirenThreat || 0, 0, 1);
  const wraithThreat = clamp(cs.wraithThreat || 0, 0, 1);
  const combo = clamp(cs.combo || 0, 0, 12);
  const hitFlash = clamp(cs.hitFlash || 0, 0, 1);
  const bossLimbs = cs.bossLimbs || null; // [kickAlive, drumAlive, unstableAlive, fxAlive]

  // Combo >= 8 enters Breakcore Convergence; Overclock snaps to Amen Chop Jungle!
  const activeBreak = combo >= 8
    ? HAECCEITY_BREAKS[13] // Gabber Breakcore
    : (overclock > 0.25 || combo >= 5 ? HAECCEITY_BREAKS[1] : breakDef);
  const w = clamp(activeBreak.blendWeight + overclock * 0.12 + wardenCharge * 0.08 + combo * 0.01, 0.55, 0.98);

  const srcKick = Array.isArray(frame.kickPattern) ? frame.kickPattern : new Array(16).fill(0);
  const srcDrums = Array.isArray(frame.drumPattern) ? frame.drumPattern : Array.from({ length: 8 }, () => new Array(16).fill(0));

  // 1. Merge 16-step Kick Pattern
  const kickPattern = new Array(16);
  for (let s = 0; s < 16; s++) {
    const bk = activeBreak.kick[s] || 0;
    const fk = srcKick[s] || 0;
    let v = bk > 0 ? bk : (fk > 0 && w < 0.85 ? fk : 0);
    // Sub-Warden charge accents the downbeats heavily!
    if (wardenCharge > 0.35 && (s === 0 || s === 8)) v = 2;
    // Boss Kick Limb dismantled -> strip kicks down to sparse ghost pulse!
    if (bossLimbs && !bossLimbs[0]) {
      v = (s === 0 && overclock > 0.1) ? 1 : 0;
    }
    kickPattern[s] = v;
  }

  // 2. Merge 8x16 Drum Pattern Matrix
  const drumPattern = Array.from({ length: 8 }, (_, slot) => {
    const row = new Array(16);
    const bRow = activeBreak.drums[slot];
    const fRow = Array.isArray(srcDrums[slot]) ? srcDrums[slot] : null;
    for (let s = 0; s < 16; s++) {
      const bv = bRow ? bRow[s] : 0;
      const fv = fRow ? (fRow[s] || 0) : 0;
      let val = Math.max(bv * w, fv * (1.0 - w * 0.65));

      // Clock-Leech hijacks hi-hats (slots 3-4) when close, and injects 16th ghost snare chatter!
      if (leechThreat > 0.38) {
        if (slot === 3 || slot === 4) val *= (1.0 - leechThreat * 0.82);
        if (slot === 2 && (s & 1) === 1) val = Math.max(val, 0.45 * leechThreat);
      }

      // Overclock or combat hit flash adds crisp Amen snare rolls on the last beat!
      if ((overclock > 0.2 || hitFlash > 0.25) && (slot === 1 || slot === 2) && s >= 12) {
        val = Math.max(val, 0.72);
      }

      // Boss Drum Limb dismantled -> strip breakbeat down to eerie sparse clicks!
      if (bossLimbs && !bossLimbs[1]) {
        val = (slot === 3 && (s % 4 === 0)) ? val * 0.35 : 0;
      }

      row[s] = val > 0.04 ? Number(clamp(val, 0, 1).toFixed(2)) : 0;
    }
    return row;
  });

  // 3. Clone & modulate Haecceity frame parameters cleanly
  const out = {
    ...frame,
    kickPattern,
    drumPattern,
    breakId: activeBreak.id,
    breakName: activeBreak.name,
    kick: { ...(frame.kick || {}) },
    idm: { ...(frame.idm || {}) },
    glitch: { ...(frame.glitch || {}) },
    chopScrew: { ...(frame.chopScrew || {}) },
    unstableDsp: {
      ...(frame.unstableDsp || {}),
      ambientPreset: frame.unstableDsp?.ambientPreset ? { ...frame.unstableDsp.ambientPreset } : undefined,
    },
    unstableParams: { ...(frame.unstableParams || {}) },
  };

  // Prefer break-compatible kits when in combat or overclock (keeps Haecceity's Amen Vault / Crate Dust / Gabber prominent!)
  if (overclock > 0.25) {
    out.kitIndex = 10; // Amen Vault
    out.bpm = Math.round(clamp(out.bpm + 14, 60, 232));
    out.idm.wet = clamp(Math.max(out.idm.wet || 0, 0.85), 0, 1);
    out.glitch.wet = Math.min(out.glitch.wet || 0, 0.18); // clean crisp break drop!
    out.chopScrew.wet = 0;
  } else if (activeBreak.kits?.length && (cs.hasEnemies || cs.forceBreakKit)) {
    out.kitIndex = activeBreak.kits[Math.abs(frame.kitIndex | 0) % activeBreak.kits.length];
  }

  // Clock-Leech threat: forces IDM stutter/ratchet when close (without adding constant static fuzz!)
  if (leechThreat > 0.45) {
    const lt = clamp((leechThreat - 0.45) / 0.55, 0, 1);
    out.idm.model = 2; // Ratchet / Cut
    out.idm.wet = clamp(Math.max(out.idm.wet || 0, 0.72 + lt * 0.24), 0, 1);
    out.idm.amount = clamp(Math.max(out.idm.amount || 0, 0.58 + lt * 0.32), 0, 1);
  }

  // Tape-Worm threat: drags BPM down + darkens ambient filter + adds slight chop&screw slump
  if (wormThreat > 0.15) {
    out.bpm = Math.round(clamp(out.bpm - wormThreat * 26, 42, 220));
    if (out.unstableDsp.ambientPreset) {
      out.unstableDsp.ambientPreset.cutoff = Math.round(
        clamp(out.unstableDsp.ambientPreset.cutoff * (1.0 - wormThreat * 0.48), 180, 6400)
      );
    }
    out.chopScrew.wet = clamp(Math.max(out.chopScrew.wet || 0, wormThreat * 0.55), 0, 0.82);
  }

  // Sub-Warden charge: boosts kick drive & sub impact
  if (wardenCharge > 0.15) {
    out.kick.drive1 = clamp((out.kick.drive1 ?? 0.45) + wardenCharge * 0.45, 0, 1.0);
    out.kick.sub = clamp((out.kick.sub ?? 0.7) + wardenCharge * 0.32, 0.3, 1.15);
    out.unstableParams.shaperDrive = clamp((out.unstableParams.shaperDrive ?? 0.3) + wardenCharge * 0.45, 0, 1.0);
  }

  // Phase-Siren harmonic tether: sweeps ambient cutoff & bends drum pitch slightly
  if (sirenThreat > 0.18) {
    out.drumPitchShift = Number(clamp((out.drumPitchShift || 0) + sirenThreat * 3.5, -12, 12).toFixed(2));
    if (out.unstableDsp.ambientPreset) {
      out.unstableDsp.ambientPreset.res = clamp((out.unstableDsp.ambientPreset.res ?? 0.25) + sirenThreat * 0.42, 0.05, 0.85);
    }
  }

  // Mirror-Wraith flanking: sharpens IDM ghost ring / stereo comb
  if (wraithThreat > 0.35) {
    out.idm.wet = clamp(Math.max(out.idm.wet || 0, 0.65 + wraithThreat * 0.25), 0, 1);
  }

  // Combo escalation bonus (Layer 2 Amen Drive at 4+, Layer 3 Breakcore Convergence at 8+)
  if (combo >= 4) {
    out.bpm = Math.round(clamp(out.bpm + Math.min(18, (combo - 3) * 2.2), 60, 232));
    out.idm.wet = clamp(Math.max(out.idm.wet || 0, 0.68 + (combo / 12) * 0.24), 0, 1);
  }

  // Convergence Boss stem dismantling:
  if (bossLimbs) {
    if (!bossLimbs[2]) {
      // Unstable synth limb destroyed -> calm/strip unstable synth FM & feedback!
      out.unstableParams.fmIndex = 0.05;
      out.unstableParams.fbGain = 0.06;
      out.unstableParams.shaperDrive = 0.05;
    }
    if (!bossLimbs[3]) {
      // FX limb destroyed -> strip Glitch, Chop&Screw, Artifact cleanly!
      out.glitch.wet = 0;
      out.chopScrew.wet = 0;
      if (out.artifact) out.artifact = { ...out.artifact, wet: 0 };
    }
  }

  return out;
}
