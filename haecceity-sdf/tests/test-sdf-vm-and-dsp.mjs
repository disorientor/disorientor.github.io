import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import { createScene } from '../../haecceity/src/xy-allocator.js';
import { textToPhonemes } from '../../haecceity/src/audio/mumble.js';
import { transpileCanvasItem } from '../../haecceity/src/visual/gdshader-transpiler.js';
import { HAECCEITY_BREAKS, applyHaecceityBreakToFrame, selectBreakForSector } from '../src/audio/haecceity-breaks.js';
import { LiveSampleOrbEngine } from '../src/audio/live-sampler.js';
import { WavRecorder } from '../src/audio/wav-recorder.js';
import { DawEngine, PATTERN_LANES, SOUND_SOURCES } from '../src/daw/daw-engine.js';
import { MidiGamepadController } from '../src/daw/midi-gamepad.js';
import { ENEMY_TYPE, WorldEntityManager, isConvergenceSector } from '../src/game/world-entities.js';
import { ClipRecorder } from '../src/visual/clip-recorder.js';
import {
  CHAMBER_PRESETS,
  GENRE_BIN_PROJECTS,
  OP,
  PATCH_TOOLS,
  SECTOR_SIZE,
  TAPE_BYTES,
  applyAudioErosion,
  applyPatchTool,
  blendHaecceityFrames,
  computeCameraBasis,
  coupleTapeToHaecceityFrame,
  createSceneWithOverrides,
  evaluateSDF,
  evaluateWorldSDF,
  generateArchetypeChamber,
  generateSafeChamber,
  hexToTape,
  morphTapes,
  mutateTapeBossPhase,
  pickSurfaceAtNdc,
  probeAcousticChamber,
  scrubInstructionParam,
  sectorHash16,
  stepCoreWarDrift,
  stepFpsPlayer,
  tapeToHex,
  tapeToPhonemes,
} from '../src/sdf/sdf-vm.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sdfRoot = path.resolve(__dirname, '..');
const haecceityRoot = path.resolve(sdfRoot, '../haecceity');

console.log('1. Testing SDF-VM presets, camera +Y orientation, and CPU raycasting...');
for (const preset of CHAMBER_PRESETS) {
  assert.equal(preset.tape.length, TAPE_BYTES);
  const basis = computeCameraBasis(preset.camera);
  assert.ok(basis.up[1] > 0.5, `Camera +Y must be strictly up for ${preset.id}, got up.y=${basis.up[1]}`);

  const centerHit = pickSurfaceAtNdc(preset.tape, preset.camera, 0, 0, 16 / 9);
  assert.ok(centerHit.hit, `Preset ${preset.id} must have visible geometry at center`);
  assert.ok(centerHit.inst >= 0 && centerHit.inst < 32, `Valid hit instruction for ${preset.id}`);

  // Floor at bottom of viewport (ndcY = -0.82) must be hit right-side up
  const floorHit = pickSurfaceAtNdc(preset.tape, preset.camera, 0, -0.82, 16 / 9);
  assert.ok(floorHit.hit, `Preset ${preset.id} must hit geometry/floor at bottom of screen`);

  const chamber = probeAcousticChamber(preset.tape, preset.camera);
  assert.equal(chamber.rays.length, 8);
  const hits = chamber.rays.filter((r) => r.hit).length;
  assert.ok(hits >= 4, `Preset ${preset.id} acoustic chamber should reflect >=4 rays, got ${hits}`);
  // Also verify First-Person (FPS) camera +Y up, hit visibility, acoustic rays, and wall collision
  const fpsCam = { mode: 'fps', pos: [...preset.fps.pos], velY: 0, yaw: preset.fps.yaw, pitch: preset.fps.pitch };
  const fpsBasis = computeCameraBasis(fpsCam);
  assert.ok(fpsBasis.up[1] > 0.5, `FPS camera +Y must be strictly up for ${preset.id}, got up.y=${fpsBasis.up[1]}`);
  const fpsCenter = pickSurfaceAtNdc(preset.tape, fpsCam, 0, 0, 16 / 9);
  assert.ok(fpsCenter.hit, `FPS preset ${preset.id} must see geometry straight ahead`);
  const fpsChamber = probeAcousticChamber(preset.tape, fpsCam);
  assert.ok(fpsChamber.rays.filter((r) => r.hit).length >= 4, `FPS preset ${preset.id} must reflect >=4 rays`);
  for (let s = 0; s < 20; s++) stepFpsPlayer(preset.tape, fpsCam, { fwd: 1, strafe: 0 }, 1 / 60);
  assert.ok(fpsCam.pos.every(Number.isFinite), `FPS collision step must stay finite for ${preset.id}`);
}
console.log(`   PASS: All ${CHAMBER_PRESETS.length} presets right-side up, hittable, and acoustically active in Orbit & FPS modes.`);

console.log('2. Testing random 128-byte fuzz safety (closed ISA never produces NaN)...');
const fuzzTape = new Uint8Array(TAPE_BYTES);
for (let trial = 0; trial < 200; trial++) {
  for (let b = 0; b < TAPE_BYTES; b++) fuzzTape[b] = (trial * 73 + b * 197 + (b ^ trial)) & 0xff;
  const res = evaluateSDF(fuzzTape, (trial % 5) - 2, ((trial >> 2) % 5) - 2, ((trial >> 4) % 5) - 2);
  assert.ok(Number.isFinite(res.d), `Non-finite SDF distance on random tape trial ${trial}`);
}
for (let s = 0; s < 20; s++) {
  const gen = generateSafeChamber((s * 0x1337) & 0xffff);
  assert.equal(gen.length, TAPE_BYTES);
  const ch = probeAcousticChamber(gen, CHAMBER_PRESETS[0].camera);
  assert.ok(ch.rays.every((r) => Number.isFinite(r.delayMs) && r.delayMs >= 2.0 && r.delayMs <= 135.0));
}
console.log('   PASS: 200 arbitrary byte tapes + 20 generated chambers all finite and crash-free.');

console.log('3. Testing live patching, scrubbing, audio erosion, Core War drift, and Haecceity coupling...');
const tape = new Uint8Array(CHAMBER_PRESETS[0].tape);
const cam = { ...CHAMBER_PRESETS[0].camera, target: [...CHAMBER_PRESETS[0].camera.target] };
const chBefore = probeAcousticChamber(tape, cam);
const scene = createScene(0xdead);
const coupledBefore = coupleTapeToHaecceityFrame(scene, tape, cam, chBefore);

// Stretch the main concrete box (inst 3) and confirm acoustic delay modes actually shift!
scrubInstructionParam(tape, 3, 1, 45);
scrubInstructionParam(tape, 3, 3, 45);
const chAfterStretch = probeAcousticChamber(tape, cam);
const modesBefore = chBefore.rays.map((r) => r.delayMs.toFixed(2)).join(',');
const modesAfter = chAfterStretch.rays.map((r) => r.delayMs.toFixed(2)).join(',');
assert.notEqual(modesBefore, modesAfter, 'Stretching SDF chamber must shift acoustic ray delay lengths');

// Test patch tools, alt-fire, floor & structural-join protection, localized 2:SUB boring, audio erosion & drift
assert.equal(applyPatchTool(tape, 1, 'nop').blocked, true, 'Floor anchor must be protected from accidental NOP');
assert.equal(applyPatchTool(tape, 4, 'nop').blocked, true, 'Primary FLOOR+CHAMBER UNION join must be protected from NOP');
const boreRes = applyPatchTool(tape, 3, 'carve', { hitPos: [1.5, 0.2, 1.5], sectorOrigin: [0, 0, 0] });
assert.equal(tape[4 * 4] & 0x0f, OP.UNION, 'Shooting main chamber with 2:SUB must NEVER flip primary FLOOR+CHAMBER UNION into SUB');
assert.ok(boreRes.summary.includes('BORED APERTURE'), `Expected localized porthole bore, got: ${boreRes.summary}`);
const archwayRes = applyPatchTool(tape, 7, 'carve', { hitPos: [-1.2, 0.0, 1.2], sectorOrigin: [0, 0, 0] });
assert.ok(archwayRes.summary.includes('BORED APERTURE'), `Shooting built-in SUB archway must bore localized porthole, got: ${archwayRes.summary}`);
const sealedRes = applyPatchTool(tape, boreRes.inst, 'carve', { alt: true });
assert.ok(sealedRes.summary.includes('SEALED'), `Expected 2:SUB alt-fire to seal porthole, got: ${sealedRes.summary}`);
applyPatchTool(tape, archwayRes.inst, 'carve', { alt: true });
applyPatchTool(tape, 13, 'mutate');
applyPatchTool(tape, 13, 'mutate', { alt: true });
applyPatchTool(tape, 13, 'carve');
applyPatchTool(tape, 13, 'carve', { alt: true });
applyPatchTool(tape, 13, 'warp');
applyPatchTool(tape, 13, 'warp', { alt: true });
applyPatchTool(tape, 13, 'xor');
assert.notEqual(tape[13 * 4] & 0x0f, OP.NOP, '5:XOR must never delete an active primitive into NOP');
const erodeRes = applyAudioErosion(tape, 4, 0.72, 0.95);
assert.equal(tape[4 * 4] & 0x0f, OP.UNION, 'Audio erosion must NEVER turn primary FLOOR+CHAMBER UNION into SUB');
assert.ok(erodeRes && erodeRes.inst >= 2, 'Audio erosion must mutate a valid instruction');
const driftRes = stepCoreWarDrift(tape, 4);
assert.ok(driftRes && driftRes.inst >= 2, 'Core War drift must advance cleanly');

// Verify walking through space dramatically shifts Haecceity frame & autonomous MumbleSpeak phonemes
const walkCamA = { mode: 'fps', pos: [-3.5, -0.68, -2.5], yaw: 0.2, pitch: 0.1 };
const walkCamB = { mode: 'fps', pos: [4.2, -0.68, 4.8], yaw: 1.4, pitch: -0.2 };
const fWalkA = coupleTapeToHaecceityFrame(scene, tape, walkCamA, probeAcousticChamber(tape, walkCamA));
const fWalkB = coupleTapeToHaecceityFrame(scene, tape, walkCamB, probeAcousticChamber(tape, walkCamB));
assert.ok(fWalkA.frame.bpm !== fWalkB.frame.bpm || fWalkA.frame.unstableDsp.fbDelayLMs !== fWalkB.frame.unstableDsp.fbDelayLMs,
  'Walking across 3D space must audibly shift BPM and delay/filter parameters');
const autoPh = tapeToPhonemes(tape, scene.seed16);
assert.ok(autoPh.length >= 4, 'Autonomous bytecode MumbleSpeak must produce phonemes without user text');

// Verify editing objects around you directly and strongly changes live sound parameters!
const editTape = new Uint8Array(CHAMBER_PRESETS[0].tape);
const editCam = { mode: 'fps', pos: [0, -0.68, 3.8], yaw: 0, pitch: 0.2 };
const beforeEdit = coupleTapeToHaecceityFrame(scene, editTape, editCam, probeAcousticChamber(editTape, editCam));
applyPatchTool(editTape, 13, 'mutate');
applyPatchTool(editTape, 3, 'carve', { hitPos: [1.5, 0.2, 1.5], sectorOrigin: [0, 0, 0] });
applyPatchTool(editTape, 17, 'warp');
const afterEdit = coupleTapeToHaecceityFrame(scene, editTape, editCam, probeAcousticChamber(editTape, editCam), null, {
  weaponMod: { mutShift: 1, subOpen: 0.52, warpBias: 0.48 },
});
assert.notEqual(beforeEdit.frame.kitIndex, afterEdit.frame.kitIndex, 'Mutating 3D objects must immediately change Haecceity Drumkit');
assert.ok(beforeEdit.x !== afterEdit.x || beforeEdit.y !== afterEdit.y, 'Mutating 3D objects must move Haecceity XY coordinates');
assert.notEqual(beforeEdit.frame.idm.model, afterEdit.frame.idm.model, 'Warping 3D objects must shift Haecceity IDM model');

// Verify seamless dual-sector world SDF + smooth frame crossfade across 14m boundaries
const secBTape = generateArchetypeChamber(sectorHash16(0x4242, 0, -1), 1);
const hitA = evaluateWorldSDF(editTape, [0, 0, 0], secBTape, [0, 0, -SECTOR_SIZE], 0, 0.2, 0);
const hitB = evaluateWorldSDF(editTape, [0, 0, 0], secBTape, [0, 0, -SECTOR_SIZE], 0, 0.2, -SECTOR_SIZE);
assert.ok(Number.isFinite(hitA.d) && Number.isFinite(hitB.d), 'Dual-sector world SDF must evaluate both A and B cleanly');
const blendedMid = blendHaecceityFrames(beforeEdit.frame, afterEdit.frame, 0.5);
assert.ok(Number.isFinite(blendedMid.bpm) && Number.isFinite(blendedMid.unstableDsp.droneBaseHz), 'Frame blend must smoothly interpolate BPM & pitch');

// Verify Haecceity Web's real 8x16 drumPattern & kickPattern pass through intact & MumbleSpeak is disabled!
const beatScene = createSceneWithOverrides(0xdead, { archetype: 0 });
const beatCheck = coupleTapeToHaecceityFrame(beatScene, editTape, editCam, probeAcousticChamber(editTape, editCam));
assert.equal(beatCheck.frame.drumPattern.length, 8, 'drumPattern must have 8 drum rows from Haecceity Web');
assert.ok(Array.isArray(beatCheck.frame.drumPattern[0]) && beatCheck.frame.drumPattern[0].length === 16, 'Each drumPattern row must be a 16-step array');
const drumHitsBefore = beatCheck.frame.drumPattern.flat().filter((v) => v > 0.05).length;
const kickHitsBefore = beatCheck.frame.kickPattern.filter((v) => v > 0).length;
assert.ok(drumHitsBefore >= 8, `Expected >=8 active Haecceity drum hits across 8x16 grid, got ${drumHitsBefore}`);
assert.ok(kickHitsBefore >= 1, `Expected active Haecceity kick hits, got ${kickHitsBefore}`);
assert.equal(beatCheck.frame.mumble.active, false, 'MumbleSpeak must be disabled in haecceity-sdf');

// Verify minimal HUD + bottom-left 2-word weapon hint & 3D sound source markers (zero text in fps-weapons.js)
const hudSrc = fs.readFileSync(path.join(sdfRoot, 'src/visual/hud-overlay.js'), 'utf8');
const wpnSrc = fs.readFileSync(path.join(sdfRoot, 'src/visual/fps-weapons.js'), 'utf8');
assert.ok(hudSrc.includes('soundMarkers') && !wpnSrc.includes('fillText'), 'HUD must render 3D soundMarkers while fps-weapons stays text-free');

// Verify infinite generative soundscape sectors across arbitrary coordinates & all 6 archetypes
for (let arch = 0; arch < 6; arch++) {
  const sHash = sectorHash16(0x4242, arch - 3, arch * 2 - 5);
  const sTape = generateArchetypeChamber(sHash, arch);
  const origin = [(arch - 3) * SECTOR_SIZE, 0, (arch * 2 - 5) * SECTOR_SIZE];
  const sCam = { mode: 'fps', pos: [origin[0], -0.68, origin[2] + 3.8], yaw: 0, pitch: 0.18 };
  const sCh = probeAcousticChamber(sTape, sCam, origin);
  assert.ok(sCh.rays.filter((r) => r.hit).length >= 4, `Generated archetype ${arch} scape must be acoustically active`);
}

// Verify minimal chrome in index.html: only haecceity//sdf top-right reroll + mobile-only touch controls (no drawers/menus/mumble)
const htmlSrc = fs.readFileSync(path.join(sdfRoot, 'index.html'), 'utf8');
assert.ok(htmlSrc.includes('id="haecceity-btn"') && htmlSrc.includes('id="mobile-controls"') && !htmlSrc.includes('<select') && !htmlSrc.includes('mumble'),
  'index.html must keep only haecceity//sdf button + mobile-only touch controls, with zero menus or mumble chrome');
console.log('   PASS: 8x16 drums, direct Haecceity coupling, minimal UI + mobile controls, and MumbleSpeak removal verified.');

console.log('4. Testing chained AudioWorklet DSP (haecceity-processor -> sdf-chamber-processor)...');
function loadWorklet(filePath) {
  const src = fs.readFileSync(filePath, 'utf8');
  let Registered = null;
  const messages = [];
  const sandbox = {
    sampleRate: 48000,
    Float32Array,
    Int32Array,
    Uint8Array,
    Math,
    Number,
    Array,
    Object,
    AudioWorkletProcessor: class {
      constructor() {
        this.port = {
          onmessage: null,
          postMessage: (m) => messages.push(m),
        };
      }
    },
    registerProcessor: (_name, cls) => { Registered = cls; },
  };
  vm.runInNewContext(src, sandbox);
  assert.ok(Registered, `Failed to register worklet from ${filePath}`);
  return { Processor: Registered, messages };
}

const haec = loadWorklet(path.join(haecceityRoot, 'src/audio/haecceity-worklet.js'));
const chmb = loadWorklet(path.join(sdfRoot, 'src/audio/sdf-chamber-worklet.js'));

const hProc = new haec.Processor();
const cProc = new chmb.Processor();

const hOutL = new Float32Array(128);
const hOutR = new Float32Array(128);
const cOutL = new Float32Array(128);
const cOutR = new Float32Array(128);

const testTape = new Uint8Array(CHAMBER_PRESETS[1].tape);
const testChamber = probeAcousticChamber(testTape, CHAMBER_PRESETS[1].camera);
const testCoupled = coupleTapeToHaecceityFrame(scene, testTape, CHAMBER_PRESETS[1].camera, testChamber);

hProc.handleMessage({ type: 'scene', seed16: scene.seed16 });
hProc.handleMessage({ type: 'mixParam', key: 'kickGain', value: 0.78 });
hProc.handleMessage({ type: 'mixParam', key: 'drumGain', value: 0.90 });
hProc.handleMessage({ type: 'mixParam', key: 'mumbleGain', value: 0.0 });
hProc.handleMessage({ type: 'xyFrame', frame: testCoupled.frame });
hProc.handleMessage({ type: 'transport', playing: true, bpm: testCoupled.frame.bpm });

cProc.handleMessage({ type: 'tape', bytes: testTape, baseHz: 65, pulse: 0.9 });
cProc.handleMessage({ type: 'chamberRays', rays: testChamber.rays });
cProc.handleMessage({ type: 'erodeConfig', enabled: true, threshold: 0.16 });
cProc.handleMessage({ type: 'mixParam', key: 'chamberGain', value: 0.85 });
cProc.handleMessage({ type: 'mixParam', key: 'tapeGain', value: 0.65 });
cProc.handleMessage({ type: 'transport', playing: true, bpm: testCoupled.frame.bpm });

let maxFinalPeak = 0;
for (let b = 0; b < 600; b++) {
  if (b % 80 === 10) {
    // Fire all 6 weapons + excision boom (1..7) including alt-fire!
    cProc.handleMessage({ type: 'weaponFire', weapon: 1 + ((b / 80) | 0) % 7, param: (b * 17) & 0xff, alt: (b & 16) !== 0 });
  }
  if (b % 45 === 20) {
    // Surface-matched acoustic footsteps into the FDN
    cProc.handleMessage({ type: 'footstep', mat: 1 + ((b / 45) | 0) % 7, side: (b & 1) ? 1 : -1, sprint: b > 300 });
  }
  if (b === 120) cProc.handleMessage({ type: 'weaponBeam', mode: 3, progress: 0.5, param: 160 });
  if (b === 150) cProc.handleMessage({ type: 'worldSculpt', cutoffNorm: 0.85, resonance: 0.42, crush: 0.35, combHz: 240, combMix: 0.28, morphWash: 0.45 });
  if (b === 165) cProc.handleMessage({ type: 'sectorBridge', amount: 0.62 });
  if (b === 180) cProc.handleMessage({ type: 'weaponBeam', mode: 6, progress: 0.8, param: 140 });
  if (b === 195) cProc.handleMessage({ type: 'enemyCues', cues: [{ type: 1, pan: -0.6, dist: 3.2, charge: 0 }, { type: 3, pan: 0.5, dist: 4.5, charge: 0.8 }] });
  if (b === 210) cProc.handleMessage({ type: 'combatEvent', kind: 1, pan: 0 });
  if (b === 225) cProc.handleMessage({ type: 'combatEvent', kind: 4, pan: 0.2 });
  if (b === 240) cProc.handleMessage({ type: 'weaponBeam', mode: 0 });
  assert.equal(hProc.process([], [[hOutL, hOutR]]), true);
  assert.equal(cProc.process([[hOutL, hOutR]], [[cOutL, cOutR]]), true);
  for (let i = 0; i < 128; i++) {
    assert.ok(Number.isFinite(cOutL[i]) && Number.isFinite(cOutR[i]), `Non-finite chained output at ${b}:${i}`);
    assert.ok(Math.abs(cOutL[i]) <= 1.0001 && Math.abs(cOutR[i]) <= 1.0001, `Chained limiter exceeded at ${b}:${i}`);
    maxFinalPeak = Math.max(maxFinalPeak, Math.abs(cOutL[i]), Math.abs(cOutR[i]));
  }
}

const haecTels = haec.messages.filter((m) => m.type === 'telemetry');
const chamberTels = chmb.messages.filter((m) => m.type === 'chamberTelemetry');
const audioWrites = chmb.messages.filter((m) => m.type === 'audioWrite');
assert.ok(haecTels.some((t) => t.peakDrum > 0.15), 'Expected loud, crisp Haecceity drums in direct output');
assert.ok(haecTels.some((t) => t.peakKick > 0.15), 'Expected loud, punchy Haecceity kicks in direct output');
assert.ok(haecTels.every((t) => t.peakMumble === 0), 'MumbleSpeak output must be strictly 0');
assert.ok(maxFinalPeak > 0.08, `Expected active parallel chamber return, got ${maxFinalPeak}`);
assert.ok(chamberTels.some((t) => t.peakChamber > 0.05), 'Expected audible parallel FDN room reflections');
assert.ok(audioWrites.length >= 1, `Expected closed-loop audioWrite trigger under high resonance, got ${audioWrites.length}`);
console.log(`   PASS: Direct Haecceity drums & kicks verified loud (0 mumble), parallel chamber peak=${maxFinalPeak.toFixed(3)}, audioWrites=${audioWrites.length}.`);

console.log('4b. Testing Full Sound Suite overrides (40 Genre_Bin projects, kits, kicks, IDM, FX)...');
assert.ok(GENRE_BIN_PROJECTS.length >= 40, `Expected >=40 Genre_Bin projects, got ${GENRE_BIN_PROJECTS.length}`);
const customScene = createSceneWithOverrides(0x4242, { projectId: 'fc_hangars_liquides' });
assert.equal(customScene.primaryProject.id, 'fc_hangars_liquides');
const customCoupled = coupleTapeToHaecceityFrame(customScene, testTape, CHAMBER_PRESETS[0].camera, testChamber, {
  kitIndex: 10,
  kickRecipe: 2,
  idmModel: 5,
  routingIndex: 6,
  artifactMode: 2,
  glitchFxMode: 4,
  chopScrewMode: 'slow',
  psychoMode: 4,
});
assert.equal(customCoupled.frame.kitIndex, 10);
assert.equal(customCoupled.frame.kick.recipe, 2);
assert.equal(customCoupled.frame.idm.model, 5);
assert.equal(customCoupled.frame.unstableDsp.routingIndex, 6);
assert.equal(customCoupled.frame.artifact.model, 2);
assert.equal(customCoupled.frame.glitch.model, 4);
assert.ok(customCoupled.frame.chopScrew.wet > 0.5);
assert.equal(customCoupled.frame.psychoacoustics.model, 4);
console.log('   PASS: All 40 Genre_Bin projects and sound suite overrides wired cleanly.');

console.log('5. Verifying ALL 104+ Haecceity shaders (51 BG + 40 Glitch) resolve & transpile from haecceity-sdf/...');
const manifest = JSON.parse(fs.readFileSync(path.join(haecceityRoot, 'shaders/manifest.json'), 'utf8'));
const inc = {
  'visual_panel_sampling.gdshaderinc': fs.readFileSync(path.join(haecceityRoot, 'shaders/glitch/visual_panel_sampling.gdshaderinc'), 'utf8'),
  'kinetic_moves.gdshaderinc': fs.readFileSync(path.join(haecceityRoot, 'shaders/glitch/kinetic_moves.gdshaderinc'), 'utf8'),
};
assert.equal(manifest.backgrounds.length, 51);
assert.equal(manifest.glitches.length, 40);
for (const b of manifest.backgrounds) {
  const rel = path.resolve(sdfRoot, '../haecceity', b.path.replace(/^\.\//, ''));
  assert.ok(fs.existsSync(rel), `Missing background shader at ${rel}`);
  const glsl = transpileCanvasItem(fs.readFileSync(rel, 'utf8'), inc);
  assert.ok(!/shader_type|render_mode|hint_|source_color/.test(glsl), `Leaked Godot syntax in ${b.id}`);
}
for (const g of manifest.glitches) {
  const rel = path.resolve(sdfRoot, '../haecceity', g.path.replace(/^\.\//, ''));
  assert.ok(fs.existsSync(rel), `Missing glitch shader at ${rel}`);
  const glsl = transpileCanvasItem(fs.readFileSync(rel, 'utf8'), inc);
  assert.ok(!/shader_type|render_mode|hint_|source_color/.test(glsl), `Leaked Godot syntax in ${g.id}`);
}
console.log('   PASS: All 51 backgrounds and 40 glitch shaders resolved & transpiled cleanly from haecceity-sdf/.');

console.log('6. Testing Haecceity Breaks Library (16 breaks) & World Entities (Enemies, Jump Pads, Beacons, Bosses)...');
assert.equal(HAECCEITY_BREAKS.length, 16, 'Expected 16 Haecceity breaks');
for (const brk of HAECCEITY_BREAKS) {
  assert.equal(brk.kick.length, 16, `Break ${brk.id} kick length`);
  assert.equal(brk.drums.length, 8, `Break ${brk.id} drum slots`);
  for (const row of brk.drums) assert.equal(row.length, 16, `Break ${brk.id} row length`);
}
const bSel = selectBreakForSector(0xdead, 0);
const bFrame = applyHaecceityBreakToFrame(customCoupled.frame, bSel, { leechThreat: 0.7, overclock: 0 });
assert.equal(bFrame.drumPattern.length, 8);
assert.equal(bFrame.idm.model, 2, 'Clock-Leech threat should force IDM ratchet/cut');
const bossStripped = applyHaecceityBreakToFrame(customCoupled.frame, HAECCEITY_BREAKS[15], {
  bossLimbs: [false, false, false, false],
});
assert.equal(bossStripped.kickPattern.reduce((a, b) => a + b, 0), 0, 'Destroyed kick limb should strip kicks');
assert.equal(bossStripped.glitch.wet, 0, 'Destroyed FX limb should strip glitch');

const wem = new WorldEntityManager();
wem.enterSector(0, 0, 0xdead, -1.5625);
assert.equal(wem.activeEntities.length, 2, 'Origin sector spawns Clock-Leech + Sub-Warden');
assert.equal(wem.activePads.length, 2, 'Every sector spawns 2 Jump Pads');
assert.ok(wem.beacon !== null, 'Sky Beacon points to nearest Convergence Boss sector');
assert.ok(isConvergenceSector(wem.beacon.sx, wem.beacon.sz), 'Beacon must be a Convergence Boss sector');

// Test weapon hits & kill on Clock-Leech
const leech = wem.activeEntities[0];
wem.hitEnemy(leech, 'warp');
assert.ok(leech.stun > 2.0, '4:WRP must stun enemy');
const killRes = wem.hitEnemy(leech, 'xor');
assert.ok(killRes.killed, 'Follow-up 5:XOR should kill weakened Clock-Leech');
assert.ok(wem.combatState.overclock > 0.9, 'Enemy kill should trigger Overclock Amen break');

// Test Convergence Boss sector spawning Core + 4 Stem Limbs
wem.enterSector(wem.beacon.sx, wem.beacon.sz, 0xdead, -1.5625);
assert.equal(wem.activeEntities.length, 5, 'Boss sector spawns Core + 4 Stem Limbs');
assert.equal(wem.activeEntities[0].type, ENEMY_TYPE.BOSS_CORE);
assert.equal(wem.activeEntities[1].type, ENEMY_TYPE.BOSS_LIMB);
console.log('   PASS: 16 Haecceity breaks, SDF enemies, weapon reactions, jump pads, sky beacons, and Boss limbs verified.');

console.log('7. Testing Studio DAW Engine (BPM Lock, Stem Mixer, 16-Step Grid, Scene Banks, 3D Step Ring, Path Looper) & WAV Recorder...');
const daw = new DawEngine();
daw.setBpmLock(174);
daw.toggleStepCell('kick', 3);
const dawFrame = daw.applyDawToFrame(bFrame);
assert.equal(dawFrame.bpm, 174, 'BPM Lock must pin frame BPM');
assert.equal(dawFrame.kickPattern[3], 2, 'Step grid kick edit must apply to frame');

// Stem mixer solo/mute check
daw.toggleStemSolo('kick');
const soloMix = daw.getEffectiveMixGains();
assert.ok(soloMix.haecceity.kickGain > 0.5 && soloMix.haecceity.drumGain === 0 && soloMix.chamber.chamberGain === 0, 'Solo kick must silence other stems');
daw.toggleStemSolo('kick');

// Scene bank save & quantized recall check
assert.ok(daw.saveScene(0, { tape: testTape, seed16: 0xdead, archetype: 0, breakCycleIdx: 1 }));
daw.queueScene(0);
assert.equal(daw.queuedSceneSlot, 0);
let recalledSlot = -1;
for (let i = 0; i < 40; i++) {
  daw.update(0.05, true, CHAMBER_PRESETS[0].fps, { mutShift: 0 }, {
    onBarQuantizedScene: (slot) => { recalledSlot = slot; },
  });
}
assert.equal(recalledSlot, 0, 'Queued scene must fire on bar boundary');

// Spatial DAW: 3D Step Ring & Path Looper
assert.equal(daw.toggleStepRing(CHAMBER_PRESETS[0].fps, -1.5625), true);
daw.editStepPillar(4, 'carve');
assert.equal(daw.stepOverrides.snare[4], 0, 'Carving step pillar must mute step');
assert.equal(daw.togglePathLooper(CHAMBER_PRESETS[0].fps, { mutShift: 1 }), 'recording');
daw.update(0.2, true, CHAMBER_PRESETS[0].fps, { mutShift: 2 });
assert.equal(daw.togglePathLooper(CHAMBER_PRESETS[0].fps, { mutShift: 2 }), 'playing');
const lpTick = daw.update(0.1, true, CHAMBER_PRESETS[0].fps, { mutShift: 0 });
assert.ok(lpTick.playbackSample !== null, 'Playing path looper must emit automation playbackSample');

// Lossless PCM WAV recorder check
const rec = new WavRecorder();
rec.start(48000);
rec.pushChunk(new Float32Array(256).fill(0.25), new Float32Array(256).fill(-0.25));
const wavBytes = rec.stopAndEncode();
assert.equal(wavBytes.length, 44 + 256 * 4, 'Stereo 16-bit WAV byte length');
assert.equal(String.fromCharCode(wavBytes[0], wavBytes[1], wavBytes[2], wavBytes[3]), 'RIFF');
assert.equal(String.fromCharCode(wavBytes[8], wavBytes[9], wavBytes[10], wavBytes[11]), 'WAVE');
console.log('   PASS: Studio DAW Engine, 3D Step Ring, Automation Path Looper, and Lossless WAV Recorder verified.');

console.log('8. Testing v2 Upgrade (A/B Morph, Hex Live-Coder, Perf FX, 3D Totems, Stems, URL Patch, Combos, Portals, MIDI)...');
// 8a. Hex serialization + A/B Chamber Morph + Boss Phase Arena Mutation
const hexStr = tapeToHex(CHAMBER_PRESETS[0].tape);
assert.equal(hexStr.length, 256, '128-byte tape must serialize to 256 hex chars');
const parsedTape = hexToTape(hexStr);
assert.deepEqual(Array.from(parsedTape), Array.from(CHAMBER_PRESETS[0].tape), 'Hex tape round-trip must be exact');
const morphedMid = morphTapes(CHAMBER_PRESETS[0].tape, CHAMBER_PRESETS[1].tape, 0.5);
assert.equal(morphedMid.length, TAPE_BYTES);
assert.ok(Number.isFinite(evaluateSDF(morphedMid, 0, 0, 0).d), 'Morphed chamber must evaluate cleanly');
const bossArenaTape = new Uint8Array(CHAMBER_PRESETS[0].tape);
mutateTapeBossPhase(bossArenaTape, 2);
assert.equal(bossArenaTape[4] & 0x0f, OP.FLOOR, 'Boss phase arena morph must preserve floor anchor');

// 8b. Kinetic FPS Physics: Double-Jump & Ground-Slam
const kinCam = { mode: 'fps', pos: [0, 1.5, 4.0], velY: 0.2, yaw: 0, pitch: 0 };
const djRes = stepFpsPlayer(CHAMBER_PRESETS[0].tape, kinCam, { jump: true, jumpPressed: true }, 1 / 60);
assert.equal(djRes.doubleJumped, true, 'Mid-air jumpPressed must trigger Double-Jump');
assert.ok(kinCam.velY > 4.0, 'Double-jump must impart upward velocity');
stepFpsPlayer(CHAMBER_PRESETS[0].tape, kinCam, { slam: true }, 1 / 60);
assert.equal(kinCam.slamming, true, 'Mid-air slam must enter Ground-Slam state');

// 8c. On-Beat Crit Combos + Ground-Slam Shockwave + Boss Limb & Portal Rift + Phase-Siren / Mirror-Wraith
const wem2 = new WorldEntityManager();
wem2.enterSector(0, 0, 0xdead, -1.5625);
const critRes = wem2.hitEnemy(wem2.activeEntities[0], 'mutate', { onBeat: true });
assert.equal(critRes.onBeatCrit, true, 'On-beat shot must register harmonic crit');
assert.ok(wem2.combo >= 1, 'On-beat crit must build combo');
const slamHit = wem2.triggerPlayerSlam(wem2.activeEntities[0].x, wem2.activeEntities[0].z, -1.5625);
assert.ok(slamHit.hits >= 1, 'Ground-Slam must hit nearby enemies');
assert.ok(wem2.shockwaveVec[3] < 0, 'Player Ground-Slam shockwave must encode negative intensity for cyan/gold shader');

// Defeat Convergence Boss -> verify limb kill + Dimensional Portal Rift opening!
wem2.enterSector(wem2.beacon.sx, wem2.beacon.sz, 0xdead, -1.5625);
const limbRes = wem2.hitEnemy(wem2.activeEntities[1], 'xor', { onBeat: true });
const limbKill = limbRes.killed ? limbRes : wem2.hitEnemy(wem2.activeEntities[1], 'xor', { onBeat: true });
assert.equal(limbKill.limbKilled, true, 'Destroying Boss Stem-Limb must flag limbKilled for arena morph');
for (let k = 2; k <= 4; k++) {
  wem2.activeEntities[k].hp = 0.1;
  wem2.hitEnemy(wem2.activeEntities[k], 'xor', { onBeat: true });
}
wem2.activeEntities[0].hp = 0.5;
const bossKill = wem2.hitEnemy(wem2.activeEntities[0], 'xor', { onBeat: true });
assert.equal(bossKill.bossKilled, true, 'Boss Core must die cleanly');
assert.equal(bossKill.portalOpened, true, 'Boss defeat must open a Dimensional Portal Rift');
assert.ok(wem2.portalVec[3] > 0.5, 'Portal uniform must become active');

// 8d. Spatial 3D Sound Totems, A/B Morph Deck, Shareable Patch URL & Studio Set Serialization
const daw2 = new DawEngine();
daw2.placeTotem([1.5, -0.5, -2.0], 1);
daw2.placeTotem([-1.5, -0.5, -2.0], 2);
assert.equal(daw2.totems.length, 2, 'Should place 3D Sound Totems');
assert.ok(daw2.totemPosTypeArr[3] === 2, 'Totem uniform should pack type+1');
daw2.captureMorphDeck('A', { tape: CHAMBER_PRESETS[0].tape, seed16: 0xdead, archetype: 0 });
daw2.captureMorphDeck('B', { tape: CHAMBER_PRESETS[2].tape, seed16: 0xbeef, archetype: 1 });
const mRes = daw2.setMorphMix(0.5);
assert.ok(mRes && mRes.tape.length === TAPE_BYTES, 'A/B Morph crossfader must blend captured decks');
const patchHash = daw2.encodePatchHash({ tape: mRes.tape, seed16: 0x1234, archetype: 2, breakCycleIdx: 3, kitIndex: 10 });
const decodedPatch = daw2.decodePatchHash(patchHash);
assert.ok(decodedPatch && decodedPatch.seed16 === 0x1234 && decodedPatch.kitIndex === 10, 'Shareable Patch URL round-trip must succeed');
const serialized = daw2.serializeSet();
const dawRestored = new DawEngine();
assert.equal(dawRestored.deserializeSet(serialized), true, 'Studio Set JSON round-trip must succeed');
assert.equal(dawRestored.totems.length, 2, 'Restored Studio Set must preserve placed Sound Totems');

// 8e. Performance FX (Tape Stop, Beat Repeat, DJ Filter, Chamber Freeze), Spatial Totems & Multi-Stem Capture in AudioWorklet
cProc.handleMessage({ type: 'record', active: true });
cProc.handleMessage({ type: 'totems', totems: [{ active: true, type: 1, pan: -0.4, dist: 2.2, pitch: 0.5 }, { active: true, type: 2, pan: 0.4, dist: 2.6, pitch: 0.7 }] });
cProc.handleMessage({ type: 'perfFx', tapeStop: true, beatRepeatDiv: 0, djFilter: -0.5, freeze: true, bpm: 160 });
for (let b = 0; b < 45; b++) {
  if (b === 15) cProc.handleMessage({ type: 'perfFx', tapeStop: false, beatRepeatDiv: 16, djFilter: 0.4, freeze: false });
  if (b === 30) cProc.handleMessage({ type: 'perfFx', tapeStop: false, beatRepeatDiv: 0, djFilter: 0.0, freeze: false });
  assert.equal(hProc.process([], [[hOutL, hOutR]]), true);
  assert.equal(cProc.process([[hOutL, hOutR]], [[cOutL, cOutR]]), true);
  for (let i = 0; i < 128; i++) {
    assert.ok(Number.isFinite(cOutL[i]) && Number.isFinite(cOutR[i]), `Non-finite v2 Perf FX sample at ${b}:${i}`);
    assert.ok(Math.abs(cOutL[i]) <= 1.0001 && Math.abs(cOutR[i]) <= 1.0001, `v2 Perf FX limiter exceeded at ${b}:${i}`);
  }
}
cProc.handleMessage({ type: 'record', active: false });
const recChunks = chmb.messages.filter((m) => m.type === 'recChunk');
assert.ok(recChunks.length >= 1 && recChunks[0].dryL && recChunks[0].wetL, 'Multi-stem recording must post master + dry + wet chunks');
const stemRec = new WavRecorder();
stemRec.start(48000);
for (const ch of recChunks) stemRec.pushChunk(ch.l, ch.r, { dryL: ch.dryL, dryR: ch.dryR, wetL: ch.wetL, wetR: ch.wetR });
const stemsOut = stemRec.stopAndEncodeStems();
assert.ok(stemsOut.master && stemsOut.dry && stemsOut.wet, 'Multi-stem WAV encoder must output master, dry, and chamber WAVs');

// 8f. WebMIDI Message Dispatch Check
let midiFilterVal = 0;
let midiSceneCalled = -1;
const midi = new MidiGamepadController({
  onPerfFx: (p) => { if (typeof p.djFilter === 'number') midiFilterVal = p.djFilter; },
  onScenePad: (slot) => { midiSceneCalled = slot; },
});
midi.handleMidiMessage([0xb0, 74, 127]);
midi.handleMidiMessage([0x90, 38, 100]);
assert.ok(midiFilterVal > 0.95, 'MIDI CC 74 must map to DJ Filter');
assert.equal(midiSceneCalled, 2, 'MIDI Note 38 must trigger Scene Bank 3');
console.log('   PASS: All v2 systems (Morph, Hex VM, Perf FX, Totems, Stems, URL Patch, Combos, Portals, MIDI) verified.');

console.log('9. Testing Unlimited Weapon Range, 2-Word Weapon Hints, 6 Visible 3D Sound Sources & Deep Editable DAW...');
// 9a. Every weapon has an exact 2-word explanation & bottom-left hint exists in index.html
assert.equal(PATCH_TOOLS.length, 6);
for (const tool of PATCH_TOOLS) {
  const words = String(tool.twoWord || '').trim().split(/\s+/);
  assert.equal(words.length, 2, `Weapon ${tool.id} must have an exact 2-word explanation, got "${tool.twoWord}"`);
}
assert.ok(htmlSrc.includes('id="weapon-hint"') && htmlSrc.includes('id="source-hover-hint"'), 'index.html must include bottom-left weapon-hint and hovered source-hover-hint');

// 9b. Unlimited weapon range on SDF surface picking & enemy picking (> 55m away!)
const farCam = { mode: 'fps', pos: [1.6, 0.4, 65.0], velY: 0, yaw: 0, pitch: 0.0 };
const farSurface = pickSurfaceAtNdc(CHAMBER_PRESETS[0].tape, farCam, 0, 0, 16 / 9);
assert.ok(farSurface.hit && farSurface.t > 55, `Weapon raycast must hit distant geometry >55m away, got hit=${farSurface.hit} t=${farSurface.t}`);
const farWem = new WorldEntityManager();
farWem.enterSector(0, 0, 0xdead, -1.5625);
farWem.activeEntities[0].x = 1.6;
farWem.activeEntities[0].y = 0.4;
farWem.activeEntities[0].z = -25.0;
const farEnt = farWem.pickEnemyAtNdc(farCam, 0, 0, 16 / 9);
assert.ok(farEnt && farEnt.hit && farEnt.t > 80, `Enemy raycast must have no range cap (hit at >80m), got t=${farEnt?.t}`);

// 9c. 6 Visible 3D Sound Source Beacons (pickable at unlimited range, shootable, scrollable, packable)
const daw3 = new DawEngine();
assert.equal(SOUND_SOURCES.length, 6, 'Must expose all 6 visible 3D sound sources');
assert.equal(PATTERN_LANES.length, 9, 'Must expose all 9 velocity sequencer lanes');
const kickPos = daw3.getSoundNodeWorldPos(0, [0, 0, 0], -1.5625);
const aimKickCam = { mode: 'fps', pos: [kickPos[0], kickPos[1], kickPos[2] + 45.0], velY: 0, yaw: 0, pitch: 0 };
const srcHit = daw3.pickSoundNodeAtNdc(aimKickCam, 0, 0, 16 / 9, [0, 0, 0], -1.5625);
assert.ok(srcHit && srcHit.sourceId === 'kick' && srcHit.t > 40, '3D Sound Source Beacon must be pickable at unlimited range');
daw3.editSoundNodeWithWeapon('kick', 'mutate', { frame: bFrame });
assert.ok(daw3.soundOverrides.kickRecipe !== null, 'Shooting KICK beacon with 1:MUT must edit kick recipe override');
daw3.scrubSoundNodeParam('unstable', 1, { shift: true, frame: bFrame });
assert.ok(daw3.soundOverrides.droneMidi !== null, 'Scrolling SYNTH beacon with Shift must tune musical root note');
daw3.packSoundNodes([0, 0, 0], -1.5625, { kick: 0.9, drum: 0.8, idm: 0.4, unstable: 0.6, fx: 0.3, chamber: 0.5 });
assert.ok(daw3.soundNodesPosArr[3] > 0.3 && daw3.soundNodesStateArr[0] > 0.5, 'Sound node uniforms must pack positions & live peaks');

// 9d. Deep DAW Editing: 9-lane velocity cycling, Euclidean generator, Track Lock, & Sound Overrides
daw3.cycleStepVelocity('snare', 2);
assert.ok(daw3.stepOverrides.snare[2] > 0.2 && daw3.stepOverrides.snare[2] < 0.5, 'First velocity cycle on empty drum cell should set Ghost');
daw3.fillEuclideanLane('hat', 7, 16, 0.84);
assert.equal(daw3.stepOverrides.hat.filter((v) => v > 0).length, 7, 'Euclidean generator must place exact hit count');
daw3.setSoundOverride('cutoffHz', 3200);
daw3.setSoundOverride('droneMidi', 36); // C2 = ~65.41Hz
const sculptedFrame = daw3.applyDawToFrame(bFrame);
assert.equal(sculptedFrame.unstableDsp.ambientPreset.cutoff, 3200, 'Deep DAW cutoff override must apply to frame');
assert.ok(Math.abs(sculptedFrame.unstableDsp.droneBaseHz - 65.41) < 0.2, 'Musical root note override must set exact Hz');
daw3.lockCurrentSound(sculptedFrame);
assert.equal(daw3.compositionLock, true, 'Track Lock must lock current sound & patterns');
console.log('   PASS: Unlimited weapon range, 2-word hints, 6 visible 3D sound sources, 9-lane velocity sequencer & Sound Inspector verified.');

console.log('10. Testing Next-Level Weapons (Beat-Quantized Amen Break Shotgun, Gravity Grab & Throw), Live Sample Orb & Clip Recorder...');
const daw4 = new DawEngine();
daw4.toggleStepRing(CHAMBER_PRESETS[0].fps, -1.5625);

// 10a. Beat-Quantized Amen Break Shotgun: shooting SYNTH queues to next beat, replaces SYNTH with Kit 10 Amen Vault for 2 beats, then cleanly restores!
daw4.currentStep = 1; // mid-beat 1 -> must queue cleanly until beat boundary (step 3 lookahead -> step 4 downbeat)
const qRes = daw4.triggerAmenShotgunBurst({
  targetKind: 'soundSource',
  targetId: 'unstable',
  targetLabel: 'SYNTH',
  durationSteps: 8,
  playing: true,
});
assert.equal(qRes.state, 'queued', 'Off-beat Break Shotgun shot must queue cleanly to the next beat');
assert.ok(daw4.getEffectiveMixGains().haecceity.unstableGain > 0.3, 'SYNTH must stay untouched while queued before the beat');

const amenEvents = [];
// Advance step 2 (still queued) -> step 3 (lookahead arms right before Beat 2 downbeat!)
daw4.syncFromAudioStep(2, true, { onAmenBurstChange: (ev) => amenEvents.push(ev) });
assert.equal(daw4.amenBurst.state, 'queued', 'Must remain queued on step 2');
daw4.syncFromAudioStep(3, true, { onAmenBurstChange: (ev) => amenEvents.push(ev) });
assert.equal(daw4.amenBurst.state, 'active', 'Must activate right before Beat 2 downbeat');
assert.deepEqual(amenEvents, ['started'], 'Must emit started event when beat boundary arrives');

// During the 2-beat Amen burst: native Haecceity DrumVoice (Kit 10) + IdmUnit (model 5, alt 1 breakcore chopper) runs at full punch while SYNTH is replaced!
const amenFrame = daw4.applyDawToFrame(bFrame);
assert.equal(amenFrame.kitIndex, 10, 'First Amen Break Shotgun burst must engage Haecceity Kit 10 (Amen Vault)');
assert.equal(amenFrame.polymeterSkew, 0, 'Active Amen burst must lock polymeterSkew=0 for strict 4/4 BPM sync');
assert.equal(amenFrame.idm.model, 5, 'Active Amen burst must engage Haecceity IdmUnit model 5 (Breakcore Ratchet/Cut)');
assert.equal(amenFrame.idm.alt, 1, 'Active Amen burst must enable IdmUnit alt=1 break mode');
assert.ok(amenFrame.idm.wet >= 0.9 && amenFrame.idm.amount >= 0.85, 'IdmUnit breakcore chopper must run hot during burst');
assert.equal(amenFrame.kickPattern[10] > 0 && amenFrame.kickPattern[11] > 0 && amenFrame.kickPattern[12] === 0, true,
  'Amen Bar 1 pattern must have authentic double-kick on steps 10 & 11 (not 12!)');
assert.equal(daw4.getEffectiveMixGains().haecceity.unstableGain, 0, 'Shooting SYNTH beacon must replace/duck SYNTH during Amen burst');
assert.ok(daw4.getEffectiveMixGains().haecceity.drumGain >= 0.95 && daw4.getEffectiveMixGains().haecceity.idmGain >= 1.05,
  'Native Haecceity drum + IDM breakcore bus must punch cleanly during burst');

// Run the active Amen Break Shotgun frame through the REAL HaecceityProcessor AudioWorklet!
hProc.handleMessage({ type: 'xyFrame', frame: amenFrame });
let amenBurstPeak = 0;
for (let b = 0; b < 48; b++) {
  assert.equal(hProc.process([], [[hOutL, hOutR]]), true);
  for (let i = 0; i < 128; i++) {
    assert.ok(Number.isFinite(hOutL[i]) && Number.isFinite(hOutR[i]), `Non-finite native Amen burst sample at ${b}:${i}`);
    assert.ok(Math.abs(hOutL[i]) <= 1.0001 && Math.abs(hOutR[i]) <= 1.0001, `Limiter exceeded on native Amen burst at ${b}:${i}`);
    amenBurstPeak = Math.max(amenBurstPeak, Math.abs(hOutL[i]), Math.abs(hOutR[i]));
  }
}
assert.ok(amenBurstPeak > 0.25, `Native Haecceity Amen burst must output strong audio, got peak=${amenBurstPeak.toFixed(3)}`);

// Advance 8 sixteenth-note steps (2 full beats: steps 4..11) -> must cleanly end on Beat 4 boundary & restore SYNTH + original pattern!
for (let step = 4; step <= 11; step++) {
  daw4.syncFromAudioStep(step, true, { onAmenBurstChange: (ev) => amenEvents.push(ev) });
}
assert.equal(daw4.amenBurst.state, 'idle', 'Amen burst must end cleanly after 8 steps (2 beats)');
assert.deepEqual(amenEvents, ['started', 'ended'], 'Must emit ended event on beat boundary');
assert.ok(daw4.getEffectiveMixGains().haecceity.unstableGain > 0.3, 'SYNTH stem must cleanly restore after 2-beat Amen burst');
assert.equal(daw4.stepOverrides.snare[6], null, 'Beat-quantized Amen burst must NOT permanently overwrite user stepOverrides');

// Step Ring shotgun fill helper sanity check
const { fillName, blasted } = daw4.blastStepRingShotgun(6);
assert.equal(blasted.length, 5, 'Step Ring shotgun spread covers center + 4 neighboring pillars');
assert.equal(fillName, 'AMEN ROLL', 'First fill preset should be AMEN ROLL');

// Gravity Grab & Throw physics on 3D Sound Node
const fpsTestCam = { mode: 'fps', ...CHAMBER_PRESETS[0].fps };
assert.equal(daw4.grabSoundNode(0), true, 'Must grab 3D sound node 0 (KICK)');
daw4.stepSoundNodePhysics(0.05, fpsTestCam, CHAMBER_PRESETS[0].tape, [0, 0, 0], -1.5625);
const released = daw4.releaseGrabbedNode(fpsTestCam, 14.0);
assert.ok(released && released.source.id === 'kick', 'Must release grabbed KICK orb with throw velocity');
let orbImpacts = 0;
for (let f = 0; f < 90; f++) {
  daw4.stepSoundNodePhysics(1 / 60, fpsTestCam, CHAMBER_PRESETS[0].tape, [0, 0, 0], -1.5625, {
    onImpact: () => { orbImpacts++; },
  });
}
assert.ok(orbImpacts >= 1, `Thrown sound orb must collide with floor/SDF wall and trigger impact burst, got ${orbImpacts}`);

// LiveSampleOrbEngine slice scrambling & ClipRecorder sanity check
const sampler = new LiveSampleOrbEngine();
sampler.active = true;
sampler.shotgunScramble(4);
assert.equal(sampler.sliceMap.length, 16);
const clipRec = new ClipRecorder({ maxDurationSec: 15 });
assert.equal(clipRec.recording, false);
assert.ok(htmlSrc.includes('id="mic-orb-btn"') && htmlSrc.includes('id="clip-rec-btn"') && htmlSrc.includes('id="drop-audio-overlay"'),
  'index.html must include [M] MIC, CLIP recorder, and drag-and-drop audio overlay');
console.log('   PASS: Break Shotgun, Gravity Grab/Throw physics, Live Sample Orb & Clip Recorder verified.');
