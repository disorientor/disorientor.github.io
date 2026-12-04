/**
 * Haecceity // SDF — Pure Zero-Chrome Endless Generative Soundscapes & 3D SDF-VM Instruments
 *
 *  - Zero menus, zero text chrome, zero MumbleSpeak.
 *  - Full Haecceity DSP engine (12 procedural drumkits x 8 voices, 8 kick recipes, 7 IDM models,
 *    8 unstable DSP routings, 40 Genre_Bin sound worlds, 4 master FX) chained into the
 *    6-Engine 3D Object Instrument Bank (Acid 303, Karplus-Strong Bells, Crystal FM Chords,
 *    Supersaw Pads, Dub Chords, Microsound Glitch) + 8-line Hadamard FDN Chamber!
 *  - Seamless dual-sector 3D world with continuous spatial audio crossfading.
 *  - Controls:
 *      WASD / Arrows: walk · Shift: sprint · Space: JUMP ONLY
 *      Drag or L (pointer-lock): look · LMB: fire · RMB: alt-fire · Wheel: stretch/shrink
 *      1-6: weapons · [ ]: 51 sky BGs · N/M: 13 sky FGs · ; ': 40 sky glitches
 *      , .: 40 sound worlds · K: 12 drumkits · J: 8 kicks · R: reroll · Z: undo · F: FPS/Orbit · P: pause
 */

import {
  CHAMBER_PRESETS,
  GENRE_BIN_PROJECTS,
  INST_COUNT,
  OP,
  PATCH_TOOLS,
  SECTOR_SIZE,
  applyAudioErosion,
  applyPatchTool,
  blendHaecceityFrames,
  computeCameraBasis,
  coupleTapeToHaecceityFrame,
  createSceneWithOverrides,
  evaluateSDF,
  generateArchetypeChamber,
  generateSafeChamber,
  hex2,
  hexToTape,
  mutateTapeBossPhase,
  pickSurfaceAtNdc,
  probeAcousticChamber,
  scrubInstructionParam,
  sectorHash16,
  stepFpsPlayer,
  tapeToHex,
} from '../sdf/sdf-vm.js';
import { SdfHaecceityAudioBridge } from '../audio/sdf-audio-bridge.js';
import { HAECCEITY_BREAKS, applyHaecceityBreakToFrame, selectBreakForSector } from '../audio/haecceity-breaks.js';
import { LiveSampleOrbEngine } from '../audio/live-sampler.js';
import { WavRecorder } from '../audio/wav-recorder.js';
import { DawEngine, PATTERN_LANES, SOUND_SOURCES, TOTEM_NAMES } from '../daw/daw-engine.js?v=11';
import { MidiGamepadController } from '../daw/midi-gamepad.js';
import { WorldEntityManager } from '../game/world-entities.js';
import { ClipRecorder } from '../visual/clip-recorder.js';
import { SdfHaecceityRenderer } from '../visual/sdf-renderer.js?v=6';
import { DawConsoleUI } from './daw-console.js?v=7';
import { FG_FIELD_NAMES } from '../visual/haecceity-suite.js';
import { SdfHudOverlay } from '../visual/hud-overlay.js?v=3';
import { WEAPON_DEFS } from '../visual/fps-weapons.js?v=2';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Exact Haecceity Web channel balance (with MumbleSpeak 0.0) + subtle parallel 3D room reflection send!
const MIX_DEFAULTS = {
  haecceity: {
    kickGain: 0.66,
    drumGain: 0.82,
    idmGain: 0.90,
    unstableGain: 0.42,
    mumbleGain: 0.0,
    masterGain: 0.88,
  },
  chamber: {
    chamberGain: 0.14,
    masterGain: 0.90,
  },
};

class HaecceitySdfApp {
  constructor() {
    this.worldSeed = Math.floor(Math.random() * 0x10000);
    this.sectors = new Map();
    this.activeTool = 'mutate';

    this.soundCfg = {
      projectId: null,
      archetype: null,
      kitIndex: null,
      kickRecipe: null,
      idmModel: null,
      routingIndex: null,
      artifactMode: null,
      glitchFxMode: null,
      chopScrewMode: null,
      psychoMode: null,
    };

    this.weaponMod = {
      mutShift: 0,
      subOpen: 0,
      stretchBias: 0,
      warpBias: 0,
      xorSurge: 0,
    };

    // Boot at origin sector (0, 0) using Haecceity Web's iconic 0xDEAD sound engine + Preset 01 vault
    this.sectorCoords = [0, 0];
    this.sectorOrigin = [0, 0, 0];
    this.currentSector = this.getOrCreateSector(0, 0, { initialPreset: 0, fixedSeed16: 0xdead });
    this.neighborSector = this.getOrCreateSector(0, -1);
    this.neighborOrigin = [0, 0, -SECTOR_SIZE];
    this.neighborKey = this.neighborSector.key;

    this.tape = this.currentSector.tape;
    this.scene = this.currentSector.scene;
    this.integrity = this.currentSector.integrity;
    this.excisedStack = this.currentSector.excisedStack;
    this.undoStack = [];
    this.morphWash = 0;

    this.cam = {
      mode: 'fps',
      pos: [0, -0.68, 6.45], // Open foreground courtyard with clean clearance in front of the Brutalist Vault!
      velY: 0,
      yaw: CHAMBER_PRESETS[0].fps.yaw,
      pitch: 0.14,
      dist: CHAMBER_PRESETS[0].camera.dist,
      target: [0, 0.25, 0],
    };

    this.holdFire = null;
    this.walkDistAccum = 0;
    this.footSide = 1;

    this.keys = new Set();
    this.pointerLocked = false;
    this.lastPointerUnlockMs = 0;
    this.touchMove = { fwd: 0, strafe: 0, jump: false };
    this.lastFrameMs = performance.now();
    this.moveSpeed = 0;
    this.hoverHit = null;
    this.hoveredStepPillar = null;
    this.writeInst = -1;
    this.writeFlash = 0;

    this.autoErode = true;
    this.playing = false;
    this.audioConfigured = false;
    this.lastAudioSyncMs = 0;
    this.lastProbeMs = 0;

    // Keyboard-cycled shader/sound indices
    this.bgCycleIdx = -1;
    this.fgCycleIdx = -1;
    this.glCycleIdx = -1;
    this.projCycleIdx = -1;
    this.breakCycleIdx = -1;

    this.entities = new WorldEntityManager();
    this.daw = new DawEngine();
    this.recorder = new WavRecorder();
    this.sampler = new LiveSampleOrbEngine();
    this.clipRecorder = new ClipRecorder({ maxDurationSec: 15.0 });
    this.recStems = false;
    this._bpmAutoPinnedByLock = false;
    this.entryDismissed = false;
    this.controlsModalOpen = false;
    this.toastTimer = null;
    this.lastRecHudSyncMs = 0;
    this.lastEntityAudioMs = 0;
    this.lastCombatSyncMs = 0;
    this.lastDawUiSyncMs = 0;
    this.carvedApertures = 0;
    this.blackHoleTimer = 0;
    this.blackHoleTotal = 1.65;
    this.grabbedSampleOrb = false;
    this.micHoldActive = false;

    // Kinetic FPS movement state (Dash, Double-Jump / Wall-Bounce, Ground-Slam)
    this.dashCharges = 2;
    this.dashRecharge = 0;
    this.dashFx = 0;
    this.jumpWasDown = false;
    this.slamQueued = false;
    this.fovBoost = 0;

    // Autonomous Cinema / Autopilot & A/B Morph LFO
    this.cinemaMode = false;
    this.cinemaMutate = true;
    this.cinemaTime = 0;
    this.cinemaMutTimer = 0;
    this.morphLfo = false;
    this.morphLfoPhase = 0;

    // Restore persisted Studio Set & optional Shareable Patch URL (`#p=...`)
    this.daw.loadFromStorage();
    const sharedPatch = typeof window !== 'undefined' ? this.daw.decodePatchHash(window.location.hash) : null;
    if (sharedPatch) {
      this.tape.set(sharedPatch.tape);
      this.breakCycleIdx = sharedPatch.breakCycleIdx ?? -1;
      if (sharedPatch.kitIndex !== null) this.soundCfg.kitIndex = sharedPatch.kitIndex;
      if (sharedPatch.kickRecipe !== null) this.soundCfg.kickRecipe = sharedPatch.kickRecipe;
      if (sharedPatch.bpmLock !== null) this.daw.setBpmLock(sharedPatch.bpmLock);
      this.scene = createSceneWithOverrides(sharedPatch.seed16, { archetype: sharedPatch.archetype });
      this.currentSector.scene = this.scene;
    }

    this.chamber = probeAcousticChamber(this.tape, this.cam, this.sectorOrigin);
    this.entities.enterSector(0, 0, this.worldSeed, -1.65);
    this.coupled = this.computeBlendedCoupled();

    this.renderer = new SdfHaecceityRenderer(document.getElementById('gl-canvas'));
    this.hud = new SdfHudOverlay(document.getElementById('hud-canvas'));
    this.audio = new SdfHaecceityAudioBridge({
      onHaecceityTelemetry: (t) => {
        this.renderer.updateHaecceityTelemetry(t);
        if (this.daw && typeof t?.step === 'number') {
          const sync = this.daw.syncFromAudioStep(t.step, this.playing, {
            onBarQuantizedScene: (_slot, restored) => this.applyRestoredScene(restored),
            onAmenBurstChange: (ev, ab) => this.handleAmenBurstChange(ev, ab),
          });
          if (sync.stepChanged) {
            this.onDawStepTick(sync.currentStep);
          }
        }
      },
      onChamberTelemetry: (t) => this.renderer.updateChamberTelemetry(t),
      onAudioWrite: (ev) => this.onAudioWrite(ev),
      onRecChunk: (ch) => this.recorder.pushChunk(ch.l, ch.r, {
        dryL: ch.dryL,
        dryR: ch.dryR,
        wetL: ch.wetL,
        wetR: ch.wetR,
      }),
    });

    this.midiCtrl = new MidiGamepadController({
      onScenePad: (slot, forceSave) => this.handleSceneSlot(slot, forceSave),
      onPerfFx: (patch) => this.applyPerfFx(patch),
      onToggleFreeze: () => this.applyPerfFx({ freeze: !this.daw.perfFx.freeze }),
      onReroll: () => this.rerollHaecceityScene(),
      onSelectWeaponIdx: (idx) => {
        const tool = PATCH_TOOLS[idx];
        if (tool) this.selectTool(tool.id);
      },
      onStemGain: (stem, val) => {
        this.daw.setStemGain(stem, val);
        this.pushMixerGains();
      },
      onMorphMix: (val) => this.applyMorphMix(val),
    });

    this.dawConsole = new DawConsoleUI(document.getElementById('daw-console'), {
      onTogglePlay: () => this.toggleTransport(),
      onToggleBpmLock: () => {
        this._bpmAutoPinnedByLock = false;
        this.daw.setBpmLock(this.daw.bpmLock === null ? this.coupled.frame.bpm : null);
        this.syncTapeEverywhere({ forceAudio: true });
      },
      onNudgeBpm: (delta) => {
        this._bpmAutoPinnedByLock = false;
        const cur = this.daw.bpmLock ?? this.coupled.frame.bpm;
        this.daw.setBpmLock(cur + delta);
        this.syncTapeEverywhere({ forceAudio: true });
      },
      onTapTempo: () => {
        this._bpmAutoPinnedByLock = false;
        this.daw.tapTempo(performance.now());
        this.syncTapeEverywhere({ forceAudio: true });
      },
      onCycleBreak: () => {
        this.breakCycleIdx = (this.breakCycleIdx + 1) % HAECCEITY_BREAKS.length;
        this.syncTapeEverywhere({ forceAudio: true, pulse: 0.4 });
      },
      onCycleKit: () => {
        this.soundCfg.kitIndex = ((this.soundCfg.kitIndex ?? -1) + 1) % 12;
        this.syncTapeEverywhere({ forceAudio: true });
      },
      onToggleRec: () => this.toggleWavRecording(),
      onToggleClipRec: () => this.toggleClipRecording(),
      onToggleMicOrb: () => this.toggleMicOrbClick(),
      onToggleRecStems: () => { this.recStems = !this.recStems; },
      onSaveSet: () => { this.daw.saveToStorage(); },
      onCycleQuality: () => {
        const order = ['auto', 'crisp', 'retro'];
        const next = order[(order.indexOf(this.renderer.qualityMode) + 1) % order.length];
        this.renderer.setQualityMode(next);
      },
      onCopyShareUrl: () => this.copySharePatchUrl(),
      onPerfFx: (patch) => this.applyPerfFx(patch),
      onToggleFreeze: () => this.applyPerfFx({ freeze: !this.daw.perfFx.freeze }),
      onStemGain: (stem, val) => {
        this.daw.setStemGain(stem, val);
        this.pushMixerGains();
      },
      onStemMute: (stem) => {
        this.daw.toggleStemMute(stem);
        this.pushMixerGains();
      },
      onStemSolo: (stem) => {
        this.daw.toggleStemSolo(stem);
        this.pushMixerGains();
      },
      onToggleStep: (laneId, stepIdx) => {
        this.daw.toggleStepCell(laneId, stepIdx);
        this.syncTapeEverywhere({ forceAudio: true });
      },
      onSetStepCell: (laneId, stepIdx, val) => {
        this.daw.setStepCell(laneId, stepIdx, val);
        this.syncTapeEverywhere({ forceAudio: true });
      },
      onCycleStepVel: (laneId, stepIdx) => {
        this.daw.cycleStepVelocity(laneId, stepIdx);
        this.syncTapeEverywhere({ forceAudio: true });
      },
      onClearStepCell: (laneId, stepIdx) => {
        if (this.daw.stepOverrides[laneId]) this.daw.stepOverrides[laneId][stepIdx] = 0;
        this.syncTapeEverywhere({ forceAudio: true });
      },
      onEuclideanLane: (laneId, hits) => {
        this.daw.fillEuclideanLane(laneId, hits);
        this.syncTapeEverywhere({ forceAudio: true });
      },
      onShiftLane: (laneId, dir) => {
        this.daw.shiftLane(laneId, dir);
        this.syncTapeEverywhere({ forceAudio: true });
      },
      onClearLane: (laneId) => {
        this.daw.clearLane(laneId, true);
        this.syncTapeEverywhere({ forceAudio: true });
      },
      onClearAllLanes: () => {
        for (const lane of PATTERN_LANES) this.daw.clearLane(lane.id, true);
        this.syncTapeEverywhere({ forceAudio: true });
      },
      onClearSteps: () => {
        this.daw.clearStepOverrides();
        this.syncTapeEverywhere({ forceAudio: true });
      },
      onToggleCompositionLock: () => {
        if (!this.daw.compositionLock) {
          this._bpmAutoPinnedByLock = this.daw.bpmLock === null;
          this.daw.lockCurrentSound(this.coupled.frame);
          this.autoErode = false;
          this.audio.sendChamber({ type: 'erodeConfig', enabled: false });
        } else {
          this.daw.compositionLock = false;
          if (this._bpmAutoPinnedByLock) {
            this.daw.setBpmLock(null);
            this._bpmAutoPinnedByLock = false;
          }
        }
        this.syncTapeEverywhere({ forceAudio: true });
      },
      onToggleSoundNodes: () => {
        this.daw.showSoundNodes = !this.daw.showSoundNodes;
      },
      onSelectSource: (sourceId) => {
        this.daw.selectedSourceId = sourceId;
      },
      onSetSoundOverride: (key, val) => {
        this.daw.setSoundOverride(key, val);
        this.syncTapeEverywhere({ forceAudio: true });
      },
      onStepOverrideChoice: (key, dir, count) => {
        const f = this.coupled.frame;
        const curMap = {
          kickRecipe: this.daw.soundOverrides.kickRecipe ?? f.kick?.recipe ?? 0,
          kitIndex: this.daw.soundOverrides.kitIndex ?? f.kitIndex ?? 0,
          idmModel: this.daw.soundOverrides.idmModel ?? f.idm?.model ?? 0,
          routingIndex: this.daw.soundOverrides.routingIndex ?? f.unstableDsp?.routingIndex ?? 0,
          glitchModel: this.daw.soundOverrides.glitchModel ?? f.glitch?.model ?? 0,
          artifactModel: this.daw.soundOverrides.artifactModel ?? f.artifact?.model ?? 0,
          psychoModel: this.daw.soundOverrides.psychoModel ?? f.psychoacoustics?.model ?? 0,
        };
        const next = ((curMap[key] ?? 0) + dir + count) % count;
        this.daw.setSoundOverride(key, next);
        this.syncTapeEverywhere({ forceAudio: true });
      },
      onCycleBreakDir: (dir) => {
        const n = HAECCEITY_BREAKS.length;
        this.breakCycleIdx = ((this.breakCycleIdx < 0 ? 0 : this.breakCycleIdx) + dir + n) % n;
        this.syncTapeEverywhere({ forceAudio: true, pulse: 0.4 });
      },
      onResetSourceOverrides: (sourceId) => {
        this.daw.clearSoundOverrides(sourceId);
        if (sourceId === 'drum') this.breakCycleIdx = -1;
        this.syncTapeEverywhere({ forceAudio: true });
      },
      onAuditionSource: (sourceId) => {
        this.audio.unlock();
        void this.bootAudioAndPlay().catch(() => {});
        if (sourceId === 'kick') this.audio.sendHaecceity({ type: 'trigKick', vel: 1.1 });
        else if (sourceId === 'drum') {
          this.audio.sendHaecceity({ type: 'trigDrum', slot: 1, vel: 1.0 });
          setTimeout(() => this.audio.sendHaecceity({ type: 'trigDrum', slot: 3, vel: 0.9 }), 90);
        } else if (sourceId === 'chamber') this.triggerSonarPing();
        else this.audio.sendChamber({ type: 'weaponFire', weapon: 1, param: 160 });
      },
      onToggleAutoErode: () => {
        this.autoErode = !this.autoErode;
        this.audio.sendChamber({ type: 'erodeConfig', enabled: this.autoErode });
      },
      onEditTotem: (idx, toolId) => {
        this.daw.editTotem(idx, toolId);
        this.audio.sendChamber({ type: 'totems', totems: this.daw.getTotemAudioCues(this.cam) });
      },
      onSetTotemPitch: (idx, val) => {
        if (this.daw.totems[idx]) {
          this.daw.totems[idx].pitch = clamp(val, 0, 1);
          this.daw.packUniforms();
          this.audio.sendChamber({ type: 'totems', totems: this.daw.getTotemAudioCues(this.cam) });
        }
      },
      onScenePad: (slotIdx, forceSave) => this.handleSceneSlot(slotIdx, forceSave),
      onToggleStepRing: () => {
        this.toggleStepRing({ fromConsole: true });
      },
      onTogglePath: () => {
        this.daw.togglePathLooper(this.cam, this.weaponMod);
        this.audio.sendChamber({ type: 'weaponFire', weapon: 3, param: 180 });
      },
      onClearPath: () => {
        this.daw.clearPathLooper();
      },
      onDropTotem: () => this.dropTotemAtAim(),
      onClearTotems: () => {
        this.daw.clearTotems();
        this.audio.sendChamber({ type: 'totems', totems: [] });
      },
      onTriggerSonar: () => this.triggerSonarPing(),
      onSpawnPortal: () => {
        const basis = this.cam.mode === 'fps'
          ? [this.cam.pos[0] + Math.sin(this.cam.yaw) * 3.2, (this.renderer.floorH ?? -1.5625) + 1.25, this.cam.pos[2] - Math.cos(this.cam.yaw) * 3.2]
          : [this.sectorOrigin[0], (this.renderer.floorH ?? -1.5625) + 1.25, this.sectorOrigin[2]];
        this.entities.spawnManualPortal(basis[0], basis[1], basis[2], this.sectorCoords[0], this.sectorCoords[1]);
        this.audio.sendChamber({ type: 'combatEvent', kind: 10, pan: 0 });
      },
      // VM // HEX Live-Coder callbacks
      onLoadPreset: (idx) => {
        const p = CHAMBER_PRESETS[idx];
        if (!p) return;
        this.pushUndoSnapshot();
        this.tape.set(p.tape);
        this.syncTapeEverywhere({ forceAudio: true, pulse: 0.75, snap: true });
      },
      onRandomizeChamber: () => {
        this.pushUndoSnapshot();
        this.tape.set(generateSafeChamber(Math.floor(Math.random() * 0x10000)));
        this.syncTapeEverywhere({ forceAudio: true, pulse: 0.85, snap: true });
      },
      onCopyTapeHex: () => {
        const hex = tapeToHex(this.tape);
        try { navigator.clipboard?.writeText(hex); } catch (_) {}
      },
      onLoadTapeHex: (hexStr) => {
        const parsed = hexToTape(hexStr);
        if (!parsed) return false;
        this.pushUndoSnapshot();
        this.tape.set(parsed);
        this.syncTapeEverywhere({ forceAudio: true, pulse: 0.9, snap: true });
        return true;
      },
      onVmCycleOp: (instIdx, dir) => {
        if (instIdx <= 1) return; // keep floor anchor safe
        this.pushUndoSnapshot();
        const off = instIdx * 4;
        const nextOp = ((this.tape[off] & 0x0f) + dir + 16) % 16;
        this.tape[off] = (instIdx <= 6 && nextOp === OP.SUB) ? OP.UNION : nextOp;
        this.writeInst = instIdx;
        this.writeFlash = 0.85;
        this.syncTapeEverywhere({ forceAudio: true, pulse: 0.5 });
      },
      onVmSetByte: (instIdx, slot, val) => {
        this.tape[instIdx * 4 + slot] = clamp(val | 0, 0, 255);
        this.writeInst = instIdx;
        this.writeFlash = 0.65;
        this.syncTapeEverywhere({ forceAudio: false, pulse: 0.25 });
      },
      // MORPH // AUTO // MIDI callbacks
      onCaptureMorph: (which) => {
        this.daw.captureMorphDeck(which, {
          tape: this.tape,
          seed16: this.scene.seed16,
          archetype: this.scene.tempoArchetype,
          breakCycleIdx: this.breakCycleIdx,
          soundCfg: this.soundCfg,
          weaponMod: this.weaponMod,
        });
      },
      onMorphMix: (val) => this.applyMorphMix(val),
      onToggleMorphLfo: () => { this.morphLfo = !this.morphLfo; },
      onToggleCinema: () => {
        this.cinemaMode = !this.cinemaMode;
        if (this.cinemaMode && document.pointerLockElement) document.exitPointerLock?.();
      },
      onToggleCinemaMutate: () => { this.cinemaMutate = !this.cinemaMutate; },
      onConnectMidi: () => { void this.midiCtrl.connectMidi(); },
      onExportSetJson: () => {
        const json = JSON.stringify(this.daw.serializeSet(), null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `haecceity-sdf-set-${Date.now()}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      },
      onImportSetJson: (text) => {
        try {
          const ok = this.daw.deserializeSet(JSON.parse(text));
          if (ok) {
            this.pushMixerGains();
            this.syncTapeEverywhere({ forceAudio: true, pulse: 0.5 });
          }
          return ok;
        } catch (_) {
          return false;
        }
      },
    });

    this.setupAudioUnlock();
    this.setupEntryAndControlsUi();
    this.setupNextLevelControls();
    this.setupHaecceityButton();
    this.setupMobileControls();
    this.setupViewportInteraction();
    this.setupKeyboard();
    this.updateWeaponHint();

    // Pre-spawn the spacious 3D 16-Step Sequencer Ring cleanly in open foreground air (zero wall/pad overlap!)
    this.daw.toggleStepRing(this.cam, -1.5625, {
      tape: this.tape,
      sectorOrigin: this.sectorOrigin,
      pads: this.entities.activePads,
    });
    this.entities.packUniforms(0);

    this.renderer.setSector(this.sectorOrigin, this.worldSeed, 0);
    this.renderer.setNeighborSector(this.neighborSector.tape, this.neighborOrigin);
    this.renderer.setWorldEntities(
      this.entities.entPosR,
      this.entities.entMeta,
      this.entities.padPos,
      this.entities.shockwaveVec,
      this.entities.beaconVec,
      this.entities.portalVec
    );
    this.renderer.setDawVisuals(
      this.daw.stepRingOriginVec,
      this.daw.stepRingMetaVec,
      this.daw.stepHeightsArr,
      this.daw.pathOrbVec,
      this.daw.pathNodesArr,
      this.daw.totemPosTypeArr,
      this.daw.totemMetaArr,
      this.daw.soundNodesPosArr,
      this.daw.soundNodesStateArr
    );
    this.syncTapeEverywhere({ forceAudio: true, pulse: 0, snap: true });
    this.startLoop();
  }

  getOrCreateSector(sx, sz, { initialPreset = null, fixedSeed16 = null } = {}) {
    const key = `${sx},${sz}`;
    if (this.sectors.has(key)) return this.sectors.get(key);

    const seed16 = typeof fixedSeed16 === 'number' ? (fixedSeed16 & 0xffff) : sectorHash16(this.worldSeed, sx, sz);
    const glCount = this.renderer?.manifest?.glitches?.length || 40;
    const scene = createSceneWithOverrides(seed16, {
      projectId: this.soundCfg.projectId,
      archetype: this.soundCfg.archetype,
      glitchCount: glCount,
    });
    const tape = typeof initialPreset === 'number'
      ? new Uint8Array(CHAMBER_PRESETS[initialPreset].tape)
      : generateArchetypeChamber(seed16, scene.tempoArchetype);

    const sector = {
      sx,
      sz,
      key,
      seed16,
      scene,
      tape,
      integrity: new Float32Array(INST_COUNT).fill(1.0),
      excisedStack: [],
    };
    this.sectors.set(key, sector);
    return sector;
  }

  getNeighborRef() {
    if (!this.neighborSector || this.cam.mode !== 'fps') return null;
    return { tape: this.neighborSector.tape, origin: this.neighborOrigin, sector: this.neighborSector };
  }

  updateNeighborSector() {
    if (this.cam.mode !== 'fps') return;
    const [sx, sz] = this.sectorCoords;
    const lx = this.cam.pos[0] - this.sectorOrigin[0];
    const lz = this.cam.pos[2] - this.sectorOrigin[2];
    const fx = Math.sin(this.cam.yaw || 0) * 2.6;
    const fz = -Math.cos(this.cam.yaw || 0) * 2.6;
    const tx = lx + fx * clamp(1.0 - Math.hypot(lx, lz) / 5.0, 0.15, 1.0);
    const tz = lz + fz * clamp(1.0 - Math.hypot(lx, lz) / 5.0, 0.15, 1.0);

    let nx = sx, nz = sz;
    if (Math.abs(tx) >= Math.abs(tz)) nx = sx + (tx >= 0 ? 1 : -1);
    else nz = sz + (tz >= 0 ? 1 : -1);

    const key = `${nx},${nz}`;
    if (key === this.neighborKey) return;

    this.neighborSector = this.getOrCreateSector(nx, nz);
    this.neighborOrigin = [nx * SECTOR_SIZE, 0, nz * SECTOR_SIZE];
    this.neighborKey = key;
    this.renderer.setNeighborSector(this.neighborSector.tape, this.neighborOrigin);
  }

  computeBlendedCoupled() {
    const orbPos = this.daw?.pathLooper?.mode === 'playing' ? this.daw.pathLooper.orbPos : null;
    const a = coupleTapeToHaecceityFrame(
      this.scene, this.tape, this.cam, this.chamber, this.soundCfg,
      { aimHit: this.hoverHit, weaponMod: this.weaponMod, pathOrbPos: orbPos }
    );
    this.morphWash = 0;

    let out = {
      ...a,
      worldSculpt: { ...a.worldSculpt, morphWash: this.morphWash },
    };

    if (this.cam.mode === 'fps' && this.neighborSector) {
      const dx = this.neighborOrigin[0] - this.sectorOrigin[0];
      const dz = this.neighborOrigin[2] - this.sectorOrigin[2];
      const len = Math.hypot(dx, dz) || SECTOR_SIZE;
      const proj = ((this.cam.pos[0] - this.sectorOrigin[0]) * (dx / len)
                  + (this.cam.pos[2] - this.sectorOrigin[2]) * (dz / len)) / len;
      const rawT = clamp((proj - 0.14) / 0.72, 0, 1);
      const blendT = rawT * rawT * (3 - 2 * rawT);
      this.morphWash = Math.sin(clamp((proj - 0.10) / 0.80, 0, 1) * Math.PI) * 0.72;

      if (blendT > 0.01) {
        const b = coupleTapeToHaecceityFrame(
          this.neighborSector.scene, this.neighborSector.tape, this.cam, this.chamber, this.soundCfg,
          { aimHit: this.hoverHit, weaponMod: this.weaponMod, pathOrbPos: orbPos }
        );
        const frame = blendHaecceityFrames(a.frame, b.frame, blendT);
        const lerp = (u, v) => u + (v - u) * blendT;
        const worldSculpt = {
          cutoffNorm: lerp(a.worldSculpt.cutoffNorm, b.worldSculpt.cutoffNorm),
          morphWash: this.morphWash,
        };
        out = { ...a, frame, worldSculpt };
      } else {
        out.worldSculpt.morphWash = this.morphWash;
      }
    }

    // Layer Haecceity Breaks + live Enemy/Boss stem mutations + Studio DAW overrides onto the blended frame!
    const combat = this.entities?.combatState || null;
    const brk = selectBreakForSector(this.currentSector?.seed16 ?? 0xdead, this.scene?.tempoArchetype ?? 0, {
      overrideIdx: this.breakCycleIdx,
      isBoss: !!combat?.isBossSector,
    });
    out.frame = applyHaecceityBreakToFrame(out.frame, brk, combat);
    if (this.daw) out.frame = this.daw.applyDawToFrame(out.frame);
    return out;
  }

  checkSectorTransition() {
    if (this.cam.mode !== 'fps') return;
    this.updateNeighborSector();

    const sx = Math.round(this.cam.pos[0] / SECTOR_SIZE);
    const sz = Math.round(this.cam.pos[2] / SECTOR_SIZE);
    if (sx === this.sectorCoords[0] && sz === this.sectorCoords[1]) return;

    this.stopHoldBeam();
    const prevSector = this.currentSector;
    const prevOrigin = [...this.sectorOrigin];

    this.sectorCoords = [sx, sz];
    this.sectorOrigin = [sx * SECTOR_SIZE, 0, sz * SECTOR_SIZE];
    this.currentSector = this.getOrCreateSector(sx, sz);
    this.neighborSector = prevSector;
    this.neighborOrigin = prevOrigin;
    this.neighborKey = prevSector.key;

    this.tape = this.currentSector.tape;
    this.scene = this.currentSector.scene;
    this.integrity = this.currentSector.integrity;
    this.excisedStack = this.currentSector.excisedStack;

    this.weaponMod.xorSurge *= 0.35;
    this.weaponMod.subOpen *= 0.45;
    this.carvedApertures = 0;

    this.renderer.setSector(this.sectorOrigin, this.worldSeed, 0.75);
    this.renderer.setNeighborSector(this.neighborSector.tape, this.neighborOrigin);
    this.entities.enterSector(sx, sz, this.worldSeed, this.renderer.floorH ?? -1.5625);
    this.renderer.setWorldEntities(
      this.entities.entPosR,
      this.entities.entMeta,
      this.entities.padPos,
      this.entities.shockwaveVec,
      this.entities.beaconVec
    );
    this.audio.sendChamber({ type: 'sectorBridge', amount: 0.62 });
    this.audio.sendHaecceity({ type: 'scene', seed16: this.scene.seed16 });

    this.syncTapeEverywhere({ forceAudio: true, pulse: 0.45, snap: true });
  }

  setupAudioUnlock() {
    const unlockAndStart = () => {
      this.audio.unlock();
      if (!this.audioConfigured) {
        void this.bootAudioAndPlay().catch((err) => console.error(err));
      }
    };
    for (const ev of ['touchstart', 'pointerdown', 'mousedown', 'keydown']) {
      window.addEventListener(ev, unlockAndStart, { capture: true, passive: true });
    }
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.audio.ctx) this.audio.unlock();
    });
  }

  async bootAudioAndPlay() {
    this.audio.unlock();
    if (!this.audio.ready) {
      await this.audio.init();
    }
    this.sampler.attachAudio(this.audio.ctx, this.audio.getMasterBus());
    if (!this.audioConfigured) {
      this.audioConfigured = true;
      this.audio.sendHaecceity({ type: 'scene', seed16: this.scene.seed16 });
      for (const [key, value] of Object.entries(MIX_DEFAULTS.haecceity)) {
        this.audio.sendHaecceity({ type: 'mixParam', key, value });
      }
      for (const [key, value] of Object.entries(MIX_DEFAULTS.chamber)) {
        this.audio.sendChamber({ type: 'mixParam', key, value });
      }
      this.pushMixerGains();
      this.audio.sendChamber({ type: 'erodeConfig', enabled: this.autoErode });
      this.pushAudioState(true);
    }
    if (!this.playing) {
      this.playing = true;
      const bpm = this.coupled.frame.bpm;
      this.audio.sendHaecceity({ type: 'transport', playing: true, bpm });
      this.audio.sendChamber({ type: 'transport', playing: true, bpm });
    }
  }

  async toggleTransport() {
    await this.bootAudioAndPlay().catch(() => {});
    if (this.audio.ready) {
      this.playing = !this.playing;
      if (!this.playing) {
        this.daw.cancelAmenBurst();
        this.pushMixerGains();
      }
      const bpm = this.coupled.frame.bpm;
      this.audio.sendHaecceity({ type: 'transport', playing: this.playing, bpm });
      this.audio.sendChamber({ type: 'transport', playing: this.playing, bpm });
    }
  }

  pushMixerGains() {
    if (!this.daw) return;
    const eff = this.daw.getEffectiveMixGains();
    for (const [key, value] of Object.entries(eff.haecceity)) {
      this.audio.sendHaecceity({ type: 'mixParam', key, value });
    }
    for (const [key, value] of Object.entries(eff.chamber)) {
      this.audio.sendChamber({ type: 'mixParam', key, value });
    }
  }

  formatRecTime(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const mins = Math.floor(s / 60);
    const rem = (s % 60).toFixed(1).padStart(4, '0');
    return `${String(mins).padStart(2, '0')}:${rem}`;
  }

  updateRecHud() {
    const badge = document.getElementById('rec-hud-badge');
    const timeEl = document.getElementById('rec-hud-time');
    const keyEl = document.getElementById('rec-hud-key');
    const clipBtn = document.getElementById('clip-rec-btn');
    const micBtn = document.getElementById('mic-orb-btn');

    if (clipBtn) {
      clipBtn.classList.toggle('is-rec-live', !!this.clipRecorder.recording);
      clipBtn.textContent = this.clipRecorder.recording
        ? `CLIP ${this.clipRecorder.getDurationSec().toFixed(0)}s`
        : 'CLIP';
    }
    if (micBtn) {
      micBtn.classList.toggle('is-rec-live', !!this.sampler.micRecording);
      micBtn.textContent = this.sampler.micRecording
        ? `MIC ${this.sampler.getMicDurationSec().toFixed(1)}s`
        : (this.sampler.active ? '[M] ORB' : '[M] MIC');
    }

    if (!badge || !timeEl) return;
    const isMic = !!this.sampler.micRecording;
    const isClip = !!this.clipRecorder.recording;
    const isWav = !!this.recorder.recording;
    const anyRec = isMic || isClip || isWav;
    badge.classList.toggle('is-recording', anyRec);
    if (isMic) {
      timeEl.textContent = `MIC ORB ${this.sampler.getMicDurationSec().toFixed(1)}s / 3.0s`;
      if (keyEl) keyEl.textContent = '[M]';
    } else if (isClip) {
      timeEl.textContent = `CLIP ${this.formatRecTime(this.clipRecorder.getDurationSec())} / 15s`;
      if (keyEl) keyEl.textContent = '[SHIFT+V]';
    } else if (isWav) {
      timeEl.textContent = `REC ${this.formatRecTime(this.recorder.getDurationSec())}`;
      if (keyEl) keyEl.textContent = '[V]';
    }
  }

  updateSampleHudPill() {
    const pill = document.getElementById('sample-hud-pill');
    const lbl = document.getElementById('sample-hud-label');
    const muteBtn = document.getElementById('sample-mute-btn');
    if (!pill) return;
    pill.classList.toggle('is-visible', !!this.sampler.active);
    pill.classList.toggle('is-muted', !!this.sampler.muted);
    if (lbl && this.sampler.active) {
      lbl.textContent = `ORB: ${this.sampler.label}`;
    }
    if (muteBtn) {
      muteBtn.textContent = this.sampler.muted ? 'UNMUTE' : 'MUTE';
    }
    this.updateRecHud();
  }

  getOrbSpawnPos(dist = 2.8) {
    const basis = computeCameraBasis(this.cam);
    const floorH = this.renderer?.floorH ?? -1.5625;
    return [
      basis.ro[0] + basis.forward[0] * dist,
      Math.max(floorH + 0.95, basis.ro[1] + basis.forward[1] * dist + 0.12),
      basis.ro[2] + basis.forward[2] * dist,
    ];
  }

  async toggleClipRecording() {
    if (this.clipRecorder.recording) {
      await this.stopClipRecording();
      return;
    }
    await this.bootAudioAndPlay().catch(() => {});
    const glCanvas = document.getElementById('gl-canvas');
    const hudCanvas = document.getElementById('hud-canvas');
    const audioStream = this.audio.getMasterCaptureStream();
    const ok = this.clipRecorder.start({
      glCanvas,
      hudCanvas,
      audioStream,
      onAutoStop: () => { void this.stopClipRecording(); },
    });
    if (ok) {
      this.updateRecHud();
      this.showHudToast('RECORDING 15s SYNCED VIDEO CLIP — CLICK CLIP TO STOP', 2400);
    } else {
      this.showHudToast('VIDEO CLIP CAPTURE UNSUPPORTED IN THIS BROWSER', 2200);
    }
  }

  async stopClipRecording() {
    if (!this.clipRecorder.recording) return;
    this.showHudToast('SAVING SYNCED .WEBM CLIP...', 1800);
    const ok = await this.clipRecorder.stopAndDownload('haecceity-sdf-clip');
    this.updateRecHud();
    if (ok) this.showHudToast('DOWNLOADED SYNCED VIDEO CLIP (.WEBM)', 2400);
  }

  async startMicOrb() {
    if (this.sampler.micRecording) return;
    await this.bootAudioAndPlay().catch(() => {});
    this.sampler.attachAudio(this.audio.ctx, this.audio.getMasterBus());
    try {
      await this.sampler.startMicCapture({
        maxDurationMs: 3000,
        onAutoStop: () => { void this.stopMicOrb(); },
      });
      this.updateRecHud();
      this.showHudToast('MIC SAMPLING (MAX 3s) — RELEASE [M] TO SPAWN 3D ORB', 3200);
    } catch (_) {
      this.showHudToast('MIC PERMISSION DENIED OR UNAVAILABLE', 2200);
    }
  }

  async stopMicOrb() {
    if (!this.sampler.micRecording) return;
    const spawnPos = this.getOrbSpawnPos(2.75);
    try {
      const res = await this.sampler.stopMicCapture(spawnPos);
      this.updateSampleHudPill();
      if (res) {
        this.hud.weapons.fire('mutate', spawnPos);
        this.sampler.triggerSlice(0, { velocity: 1.0, bpm: this.coupled.frame.bpm });
        this.showHudToast(`SPAWNED MIC ORB (${res.duration.toFixed(1)}s) — SHOOT OR GRAB [3] IT!`, 2800);
      } else {
        this.showHudToast('MIC CLIP TOO SHORT — HOLD [M] FOR ~1s', 2000);
      }
    } catch (_) {
      this.updateRecHud();
      this.showHudToast('FAILED TO DECODE MIC SAMPLE', 2000);
    }
  }

  async toggleMicOrbClick() {
    if (this.sampler.micRecording) {
      await this.stopMicOrb();
    } else {
      await this.startMicOrb();
    }
  }

  async loadDroppedAudioFile(file) {
    if (!file) return;
    this.dismissEntryOverlay({ startAudio: true });
    await this.bootAudioAndPlay().catch(() => {});
    this.sampler.attachAudio(this.audio.ctx, this.audio.getMasterBus());
    const spawnPos = this.getOrbSpawnPos(2.85);
    try {
      const res = await this.sampler.loadFromFile(file, spawnPos);
      this.updateSampleHudPill();
      this.hud.weapons.fire('mutate', spawnPos);
      this.sampler.triggerSlice(0, { velocity: 1.0, bpm: this.coupled.frame.bpm });
      this.showHudToast(`LOADED "${res.label}" (${res.duration.toFixed(1)}s) -> 16-SLICE 3D ORB!`, 2800);
    } catch (_) {
      this.showHudToast('COULD NOT DECODE AUDIO FILE (USE WAV/MP3/OGG)', 2400);
    }
  }

  pickSampleOrbAtNdc(ndcX, ndcY, aspect) {
    if (!this.sampler.active || !this.sampler.orb.active) return null;
    const basis = computeCameraBasis(this.cam);
    const ux = ndcX * aspect;
    const uy = ndcY;
    let rdx = basis.forward[0] * basis.fovScale + basis.right[0] * ux + basis.up[0] * uy;
    let rdy = basis.forward[1] * basis.fovScale + basis.right[1] * ux + basis.up[1] * uy;
    let rdz = basis.forward[2] * basis.fovScale + basis.right[2] * ux + basis.up[2] * uy;
    const inv = 1 / Math.max(1e-6, Math.hypot(rdx, rdy, rdz));
    rdx *= inv; rdy *= inv; rdz *= inv;

    const p = this.sampler.orb.pos;
    const hitR = 0.68;
    const ocx = basis.ro[0] - p[0];
    const ocy = basis.ro[1] - p[1];
    const ocz = basis.ro[2] - p[2];
    const b = ocx * rdx + ocy * rdy + ocz * rdz;
    const c = ocx * ocx + ocy * ocy + ocz * ocz - hitR * hitR;
    const disc = b * b - c;
    if (disc < 0) return null;
    const t = -b - Math.sqrt(disc);
    if (t <= 0.2) return null;
    return {
      hit: true,
      t,
      pos: [basis.ro[0] + rdx * t, basis.ro[1] + rdy * t, basis.ro[2] + rdz * t],
    };
  }

  fireWeaponAtSampleOrb(orbHit, toolId, { alt = false } = {}) {
    if (!this.sampler.active) return;
    if (toolId === 'carve' && !alt) {
      this.sampler.shotgunScramble(-1);
      this.triggerBreakShotgunOnTarget({
        centerPos: orbHit.pos,
        pelletPositions: [orbHit.pos],
        targetKind: 'sampleOrb',
        targetId: 'sampleOrb',
        targetLabel: this.sampler.label || 'SAMPLE ORB',
        durationSteps: 8,
      });
    } else if (toolId === 'warp') {
      this.triggerBlackHoleGrenade(orbHit.pos);
    } else if (toolId === 'nop') {
      if (alt) {
        this.sampler.muted = false;
        this.sampler.setSpatialAudio({ doppler: 1.0 });
        this.updateSampleHudPill();
      } else {
        this.sampler.toggleMute();
        this.updateSampleHudPill();
      }
      this.hud.weapons.fire(toolId, orbHit.pos, { alt });
    } else {
      this.sampler.triggerSlice(Math.floor(Math.random() * 16), { velocity: 1.1, rateMul: alt ? 0.75 : 1.25, stutterCount: 2, bpm: this.coupled.frame.bpm });
      this.hud.weapons.fire(toolId, orbHit.pos, { alt });
      this.audio.sendChamber({ type: 'weaponFire', weapon: (WEAPON_DEFS[toolId] || WEAPON_DEFS.mutate).idx, param: 170, alt });
    }
  }

  triggerBlackHoleGrenade(hitPos3D) {
    const pos = hitPos3D || this.getOrbSpawnPos(3.5);
    this.hud.weapons.fireBlackHole(pos);
    this.entities.screenShake = Math.max(this.entities.screenShake, 0.65);
    this.fovBoost = Math.max(this.fovBoost, 0.22);
    this.blackHoleTotal = Math.max(0.9, Math.min(2.2, (60 / Math.max(60, this.coupled.frame.bpm)) * 4)); // 1 full bar!
    this.blackHoleTimer = this.blackHoleTotal;
    this.applyPerfFx({ freeze: true, djFilter: -0.78 });
    this.audio.sendChamber({ type: 'combatEvent', kind: 10, pan: 0 });
    this.showHudToast('BLACK HOLE GRENADE — 1-BAR FREEZE IMPLOSION', 1600);
  }

  stepSampleOrbPhysics(dt) {
    this.sampler.update(dt);
    if (!this.sampler.active || !this.sampler.orb.active) return;
    const o = this.sampler.orb;
    const floorH = this.renderer.floorH ?? -1.5625;
    const basis = computeCameraBasis(this.cam);

    if (this.grabbedSampleOrb) {
      const holdDist = 2.35;
      const tx = basis.ro[0] + basis.forward[0] * holdDist;
      const ty = Math.max(floorH + 0.55, basis.ro[1] + basis.forward[1] * holdDist);
      const tz = basis.ro[2] + basis.forward[2] * holdDist;
      const k = Math.min(1, dt * 16.0);
      o.pos[0] += (tx - o.pos[0]) * k;
      o.pos[1] += (ty - o.pos[1]) * k;
      o.pos[2] += (tz - o.pos[2]) * k;
      this.hud.weapons.setSustainBeam({ toolId: 'stretch', target3D: [...o.pos], alt: false, progress: 0.65 });
    } else if (o.thrown) {
      o.vel[1] -= 7.2 * dt;
      o.pos[0] += o.vel[0] * dt;
      o.pos[1] += o.vel[1] * dt;
      o.pos[2] += o.vel[2] * dt;
      const speed = Math.hypot(o.vel[0], o.vel[1], o.vel[2]);
      let bounced = false;
      if (o.pos[1] < floorH + 0.5) {
        o.pos[1] = floorH + 0.5;
        o.vel[1] = Math.abs(o.vel[1]) * 0.55;
        o.vel[0] *= 0.72;
        o.vel[2] *= 0.72;
        bounced = speed > 2.0;
      } else {
        const sdf = evaluateSDF(this.tape, o.pos[0], o.pos[1], o.pos[2], this.sectorOrigin);
        if (sdf.d < 0.44 && speed > 1.8) {
          o.vel[0] = -o.vel[0] * 0.55;
          o.vel[1] = Math.abs(o.vel[1]) * 0.45 + 1.1;
          o.vel[2] = -o.vel[2] * 0.55;
          bounced = true;
        }
      }
      if (bounced) {
        this.entities.screenShake = Math.max(this.entities.screenShake, 0.45);
        this.hud.weapons.fire('xor', [...o.pos]);
        this.sampler.shotgunScramble(this.daw.currentStep);
        this.sampler.triggerSlice(this.daw.currentStep, { velocity: 1.15, stutterCount: 3, bpm: this.coupled.frame.bpm });
        this.audio.sendChamber({ type: 'combatEvent', kind: 8, pan: 0 });
      }
      if (speed < 1.1 || Math.hypot(o.pos[0] - o.homePos[0], o.pos[2] - o.homePos[2]) > 14.0) {
        o.thrown = false;
        o.homePos = [
          clamp(o.pos[0], this.sectorOrigin[0] - 5.2, this.sectorOrigin[0] + 5.2),
          Math.max(floorH + 0.9, Math.min(floorH + 3.2, o.pos[1])),
          clamp(o.pos[2], this.sectorOrigin[2] - 5.2, this.sectorOrigin[2] + 5.2),
        ];
      }
    } else {
      const ret = Math.exp(-dt * 2.4);
      o.pos[0] = o.homePos[0] + (o.pos[0] - o.homePos[0]) * ret;
      o.pos[1] = o.homePos[1] + Math.sin(performance.now() * 0.003) * 0.14;
      o.pos[2] = o.homePos[2] + (o.pos[2] - o.homePos[2]) * ret;
    }

    // Update live stereo pan, distance filter & radial Doppler playback rate!
    const rx = o.pos[0] - basis.ro[0];
    const ry = o.pos[1] - basis.ro[1];
    const rz = o.pos[2] - basis.ro[2];
    const dist = Math.hypot(rx, ry, rz) || 1;
    const camRightX = Math.cos(this.cam.yaw || 0);
    const camRightZ = Math.sin(this.cam.yaw || 0);
    const pan = clamp((rx * camRightX + rz * camRightZ) / Math.max(1.0, Math.hypot(rx, rz)), -1, 1);
    const radialVel = o.thrown ? ((o.vel[0] * rx + o.vel[1] * ry + o.vel[2] * rz) / dist) : 0;
    const doppler = o.thrown ? clamp(1.0 - radialVel * 0.055, 0.55, 1.85) : (this.grabbedSampleOrb ? clamp(1.0 + (o.pos[1] - (floorH + 1.2)) * 0.25, 0.65, 1.65) : 1.0);
    this.sampler.setSpatialAudio({ pan, dist, doppler });
  }

  setupNextLevelControls() {
    const micBtn = document.getElementById('mic-orb-btn');
    const clipBtn = document.getElementById('clip-rec-btn');
    const sampleMuteBtn = document.getElementById('sample-mute-btn');
    const sampleClearBtn = document.getElementById('sample-clear-btn');
    const dropOverlay = document.getElementById('drop-audio-overlay');

    if (micBtn) {
      micBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      micBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        micBtn.blur();
        this.dismissEntryOverlay({ startAudio: true });
        void this.toggleMicOrbClick();
      });
    }
    if (clipBtn) {
      clipBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      clipBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        clipBtn.blur();
        this.dismissEntryOverlay({ startAudio: true });
        void this.toggleClipRecording();
      });
    }
    if (sampleMuteBtn) {
      sampleMuteBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      sampleMuteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        sampleMuteBtn.blur();
        this.sampler.toggleMute();
        this.updateSampleHudPill();
      });
    }
    if (sampleClearBtn) {
      sampleClearBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      sampleClearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        sampleClearBtn.blur();
        this.grabbedSampleOrb = false;
        this.sampler.clear();
        this.updateSampleHudPill();
        this.showHudToast('CLEARED SAMPLE ORB', 1400);
      });
    }

    // Drag-and-drop .wav / .mp3 / .ogg / .m4a anywhere onto the window!
    let dragDepth = 0;
    window.addEventListener('dragenter', (e) => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
      e.preventDefault();
      dragDepth++;
      dropOverlay?.classList.add('is-visible');
    });
    window.addEventListener('dragover', (e) => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    });
    window.addEventListener('dragleave', (e) => {
      e.preventDefault();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) dropOverlay?.classList.remove('is-visible');
    });
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      dropOverlay?.classList.remove('is-visible');
      const file = e.dataTransfer?.files?.[0];
      if (file) void this.loadDroppedAudioFile(file);
    });
  }

  showHudToast(text, durationMs = 2000) {
    const el = document.getElementById('hud-toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('is-visible');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      el.classList.remove('is-visible');
    }, durationMs);
  }

  toggleStepRing({ fromConsole = false } = {}) {
    const active = this.daw.toggleStepRing(this.cam, this.renderer.floorH ?? -1.5625, {
      tape: this.tape,
      sectorOrigin: this.sectorOrigin,
      pads: this.entities.activePads,
    });
    this.entities.packUniforms(performance.now() * 0.001);
    if (!active) {
      this.hoveredStepPillar = null;
      this.hud.setState({ hoveredStepPillar: null });
    }
    this.renderer.setDawVisuals(
      this.daw.stepRingOriginVec,
      this.daw.stepRingMetaVec,
      this.daw.stepHeightsArr,
      this.daw.pathOrbVec,
      this.daw.pathNodesArr,
      this.daw.totemPosTypeArr,
      this.daw.totemMetaArr,
      this.daw.soundNodesPosArr,
      this.daw.soundNodesStateArr
    );
    this.audio.sendChamber({ type: 'weaponFire', weapon: 1, param: active ? 140 : 96 });
    if (active && fromConsole && this.dawConsole?.isOpen) {
      this.dawConsole.setOpen(false);
    }
    this.showHudToast(active ? '3D STEP RING ON — SHOOT PILLARS TO EDIT [O]' : '3D STEP RING OFF');
    return active;
  }

  async toggleWavRecording() {
    if (!this.recorder.recording) {
      await this.bootAudioAndPlay().catch(() => {});
      const sr = this.audio.ctx?.sampleRate || 48000;
      this.recorder.start(sr);
      this.audio.sendChamber({ type: 'record', active: true });
      this.updateRecHud();
      this.showHudToast('RECORDING WAV — PRESS [V] TO STOP & SAVE');
    } else {
      this.audio.sendChamber({ type: 'record', active: false });
      this.recorder.recording = false;
      this.updateRecHud();
      this.showHudToast('SAVING LOSSLESS WAV...');
      setTimeout(() => {
        if (this.recStems) {
          const stems = this.recorder.stopAndEncodeStems();
          if (stems?.master) this.recorder.triggerDownload(stems.master, 'haecceity-sdf-master');
          if (stems?.dry) setTimeout(() => this.recorder.triggerDownload(stems.dry, 'haecceity-sdf-dry'), 160);
          if (stems?.wet) setTimeout(() => this.recorder.triggerDownload(stems.wet, 'haecceity-sdf-chamber'), 320);
        } else {
          const wavBytes = this.recorder.stopAndEncode();
          if (wavBytes) this.recorder.triggerDownload(wavBytes, 'haecceity-sdf');
        }
        this.updateRecHud();
      }, 60);
    }
  }

  applyPerfFx(patch) {
    const fx = this.daw.setPerfFx(patch);
    this.audio.sendChamber({ type: 'perfFx', ...fx, bpm: this.coupled.frame.bpm });
    this.audio.setPerfBypassDry(this.daw.isPerfInsertActive());
  }

  applyMorphMix(val) {
    const res = this.daw.setMorphMix(val);
    if (!res) return;
    this.tape.set(res.tape);
    this.syncTapeEverywhere({ forceAudio: false, pulse: 0.25 });
  }

  copySharePatchUrl() {
    const hash = this.daw.encodePatchHash({
      tape: this.tape,
      seed16: this.scene.seed16,
      archetype: this.scene.tempoArchetype,
      breakCycleIdx: this.breakCycleIdx,
      kitIndex: this.soundCfg.kitIndex,
      kickRecipe: this.soundCfg.kickRecipe,
    });
    try {
      window.history.replaceState(null, '', hash);
      navigator.clipboard?.writeText(window.location.href);
      return true;
    } catch (_) {
      return false;
    }
  }

  dropTotemAtAim() {
    const rect = document.getElementById('hud-canvas').getBoundingClientRect();
    const aspect = rect.width / Math.max(1, rect.height);
    const existing = this.daw.pickTotemAtNdc(this.cam, 0, 0, aspect);
    if (existing) {
      this.daw.editTotem(existing.index, 'mutate');
      this.audio.sendChamber({ type: 'weaponFire', weapon: 1, param: 170 });
      return;
    }
    const hit = this.pickCenterCrosshair();
    let pos;
    if (hit?.hit) {
      pos = [hit.pos[0], Math.max((this.renderer.floorH ?? -1.5625) + 0.65, hit.pos[1] + 0.35), hit.pos[2]];
    } else {
      const sy = Math.sin(this.cam.yaw || 0);
      const cy = Math.cos(this.cam.yaw || 0);
      pos = [this.cam.pos[0] + sy * 4.0, (this.renderer.floorH ?? -1.5625) + 1.05, this.cam.pos[2] - cy * 4.0];
    }
    this.daw.placeTotem(pos);
    this.hud.weapons.fire('mutate', pos);
    this.audio.sendChamber({ type: 'weaponFire', weapon: 1, param: 185 });
    this.audio.sendChamber({ type: 'totems', totems: this.daw.getTotemAudioCues(this.cam) });
  }

  fireWeaponAtTotem(totemHit, toolId, { alt = false } = {}) {
    if (toolId === 'carve' && !alt) {
      const tName = TOTEM_NAMES[totemHit.totem?.type] || 'TOTEM';
      this.triggerBreakShotgunOnTarget({
        centerPos: totemHit.pos,
        pelletPositions: [totemHit.pos],
        targetKind: 'totem',
        targetId: totemHit.index,
        targetLabel: tName,
        durationSteps: 8,
      });
      return;
    }
    this.daw.editTotem(totemHit.index, toolId, { alt });
    this.hud.weapons.fire(toolId, totemHit.pos, { alt });
    this.audio.sendChamber({ type: 'weaponFire', weapon: (WEAPON_DEFS[toolId] || WEAPON_DEFS.mutate).idx, param: 150, alt });
    this.audio.sendChamber({ type: 'totems', totems: this.daw.getTotemAudioCues(this.cam) });
  }

  fireWeaponAtSoundSource(srcHit, toolId, { alt = false } = {}) {
    const wDef = WEAPON_DEFS[toolId] || WEAPON_DEFS.mutate;
    // Weapon 2 (BREAK SHOTGUN, LMB): replaces the shot Sound Source stem with a BPM-synced,
    // beat-quantized Amen Break fragment burst for 2 beats, then cleanly restores the stem!
    if (toolId === 'carve' && !alt) {
      this.daw.selectedSourceId = srcHit.sourceId;
      this.triggerBreakShotgunOnTarget({
        centerPos: srcHit.pos,
        pelletPositions: [srcHit.pos],
        targetKind: 'soundSource',
        targetId: srcHit.sourceId,
        targetLabel: srcHit.source.label,
        durationSteps: 8,
      });
      this.updateSourceHoverHint(srcHit.source, `AMEN BURST -> ${srcHit.source.label}`);
      return;
    }

    const summary = this.daw.editSoundNodeWithWeapon(srcHit.sourceId, toolId, { alt, frame: this.coupled.frame });
    this.hud.weapons.fire(toolId, srcHit.pos, { alt });
    this.audio.sendChamber({ type: 'weaponFire', weapon: wDef.idx, param: 165, alt });
    this.pushMixerGains();
    this.audio.sendChamber({ type: 'perfFx', ...this.daw.perfFx, bpm: this.coupled.frame.bpm });
    if (srcHit.sourceId === 'kick') this.audio.sendHaecceity({ type: 'trigKick', vel: 1.05 });
    else if (srcHit.sourceId === 'drum') this.audio.sendHaecceity({ type: 'trigDrum', slot: 1, vel: 0.96 });
    this.syncTapeEverywhere({ forceAudio: true, pulse: 0.55 });
    this.updateSourceHoverHint(srcHit.source, summary);
  }

  updateWeaponHint() {
    const el = document.getElementById('weapon-hint');
    if (!el) return;
    const tool = PATCH_TOOLS.find((t) => t.id === this.activeTool) || PATCH_TOOLS[0];
    const wDef = WEAPON_DEFS[this.activeTool] || WEAPON_DEFS.mutate;
    el.textContent = `${tool.key} · ${tool.twoWord}`;
    el.style.color = wDef.color;
  }

  updateSourceHoverHint(source, summary = '') {
    const el = document.getElementById('source-hover-hint');
    if (!el) return;
    if (!source) {
      el.classList.remove('is-visible');
      el.textContent = '';
      return;
    }
    const actionTip = this.activeTool === 'carve'
      ? 'LMB: AMEN BURST · RMB: SOLO'
      : 'ENTER: EDIT · WHEEL: TUNE';
    el.textContent = `${source.label}${summary ? ` · ${summary}` : ''}  [${actionTip}]`;
    el.style.borderLeftColor = source.color || '#3ad8e8';
    el.classList.add('is-visible');
  }

  triggerSonarPing() {
    this.chamber = probeAcousticChamber(this.tape, this.cam, this.sectorOrigin);
    this.renderer.triggerSonarPing(this.cam.pos);
    this.hud.triggerSonarNodes(this.chamber.rays);
    this.audio.sendChamber({ type: 'combatEvent', kind: 9, pan: 0 });
  }

  triggerDash() {
    if (this.cam.mode !== 'fps' || this.dashCharges <= 0) return;
    this.dashCharges--;
    this.dashFx = 1.0;
    this.fovBoost = Math.max(this.fovBoost, 0.16);
    const keyFwd = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0)
                 - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const keyStrafe = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    let fwd = clamp(keyFwd + this.touchMove.fwd, -1, 1);
    let strafe = clamp(keyStrafe + this.touchMove.strafe, -1, 1);
    if (Math.abs(fwd) < 0.1 && Math.abs(strafe) < 0.1) fwd = 1;
    const sy = Math.sin(this.cam.yaw || 0);
    const cy = Math.cos(this.cam.yaw || 0);
    let dx = sy * fwd + cy * strafe;
    let dz = -cy * fwd + sy * strafe;
    const dl = Math.hypot(dx, dz) || 1;
    this.cam.dashVel = [(dx / dl) * 15.5, 0, (dz / dl) * 15.5];
    this.audio.sendChamber({ type: 'combatEvent', kind: 6, pan: 0 });
    this.audio.sendHaecceity({ type: 'trigDrum', slot: 3, vel: 0.95 });
  }

  warpViaPortal(portal) {
    if (!portal) return;
    this.cam.pos = [portal.targetSx * SECTOR_SIZE, -0.68, portal.targetSz * SECTOR_SIZE + 3.6];
    this.cam.velY = 2.2;
    this.fovBoost = 0.28;
    this.audio.sendChamber({ type: 'combatEvent', kind: 10, pan: 0 });
    this.audio.sendChamber({ type: 'sectorBridge', amount: 0.85 });
    this.checkSectorTransition();
  }

  stepCinemaMode(dt) {
    this.cinemaTime += dt;
    this.cam.mode = 'fps';
    const t = this.cinemaTime;
    const radius = 3.8 + Math.sin(t * 0.24) * 1.4;
    const ang = t * 0.28;
    const targetX = this.sectorOrigin[0] + Math.sin(ang) * radius;
    const targetZ = this.sectorOrigin[2] + Math.cos(ang) * radius;
    const targetY = (this.renderer.floorH ?? -1.5625) + 1.35 + Math.sin(t * 0.42) * 0.55;
    this.cam.pos[0] += (targetX - this.cam.pos[0]) * Math.min(1, dt * 1.8);
    this.cam.pos[1] += (targetY - this.cam.pos[1]) * Math.min(1, dt * 1.8);
    this.cam.pos[2] += (targetZ - this.cam.pos[2]) * Math.min(1, dt * 1.8);
    // Smoothly gaze toward sector center
    const lookDx = this.sectorOrigin[0] - this.cam.pos[0];
    const lookDz = this.sectorOrigin[2] - this.cam.pos[2];
    this.cam.yaw = Math.atan2(lookDx, -lookDz);
    this.cam.pitch = Math.sin(t * 0.35) * 0.22;

    if (this.cinemaMutate && this.playing) {
      this.cinemaMutTimer += dt;
      if (this.cinemaMutTimer >= 6.5) {
        this.cinemaMutTimer = 0;
        const slot = 8 + Math.floor(Math.random() * 12);
        applyPatchTool(this.tape, slot, Math.random() < 0.5 ? 'mutate' : 'warp');
        this.writeInst = slot;
        this.writeFlash = 0.85;
        this.syncTapeEverywhere({ forceAudio: true, pulse: 0.5 });
      }
    }
  }

  handleSceneSlot(slotIdx, forceSave = false) {
    const hasSaved = !!this.daw.scenes[slotIdx];
    if (forceSave || !hasSaved) {
      this.daw.saveScene(slotIdx, {
        tape: this.tape,
        seed16: this.scene.seed16,
        archetype: this.scene.tempoArchetype,
        breakCycleIdx: this.breakCycleIdx,
        soundCfg: this.soundCfg,
        weaponMod: this.weaponMod,
      });
      this.audio.sendChamber({ type: 'weaponFire', weapon: 1, param: 196 });
      return;
    }
    const immediate = !this.playing;
    const restored = this.daw.queueScene(slotIdx, { immediate });
    if (restored) this.applyRestoredScene(restored);
  }

  applyRestoredScene(sc) {
    if (!sc) return;
    this.pushUndoSnapshot();
    this.tape.set(sc.tape);
    this.breakCycleIdx = sc.breakCycleIdx ?? -1;
    Object.assign(this.soundCfg, sc.soundCfg || {});
    Object.assign(this.weaponMod, sc.weaponMod || {});
    this.scene = createSceneWithOverrides(sc.seed16, {
      projectId: this.soundCfg.projectId,
      archetype: sc.archetype,
      glitchCount: this.renderer.manifest?.glitches?.length || 40,
    });
    this.currentSector.scene = this.scene;
    this.renderer.setSector(this.sectorOrigin, this.worldSeed, 0.72);
    this.audio.sendHaecceity({ type: 'scene', seed16: this.scene.seed16 });
    this.audio.sendChamber({ type: 'sectorBridge', amount: 0.45 });
    this.syncTapeEverywhere({ forceAudio: true, pulse: 0.85, snap: true });
  }

  triggerBreakShotgunBurst(centerPos, pelletPositions = []) {
    const basis = computeCameraBasis(this.cam);
    this.hud.weapons.fireShotgunBlast(centerPos, pelletPositions, basis);
    this.entities.screenShake = Math.max(this.entities.screenShake, 0.42);
    this.fovBoost = Math.max(this.fovBoost, 0.07);
    // Clean 12-gauge shotgun BOOM + CHICK-CHACK pump rack (zero master-bus stutter!)
    this.audio.sendChamber({ type: 'weaponFire', weapon: 2, param: 175, alt: false });
  }

  triggerBreakShotgunOnTarget({
    centerPos,
    pelletPositions = [],
    targetKind = 'architecture',
    targetId = null,
    targetLabel = 'TARGET',
    durationSteps = 8,
  }) {
    this.triggerBreakShotgunBurst(centerPos, pelletPositions.length > 0 ? pelletPositions : [centerPos]);
    const res = this.daw.triggerAmenShotgunBurst({
      targetKind,
      targetId,
      targetLabel,
      durationSteps,
      playing: this.playing,
    });
    if (res.state === 'active') {
      this.pushMixerGains();
      this.syncTapeEverywhere({ forceAudio: true, pulse: 0.85 });
      this.showHudToast(`BREAK BURST · ${res.fragment.name} -> REPLACING ${res.targetLabel} (${res.beats} BEATS)`, 1500);
    } else if (res.state === 'queued') {
      this.showHudToast(`BREAK QUEUED · NEXT BEAT -> REPLACING ${res.targetLabel} (${res.beats} BEATS)`, 1100);
    } else {
      this.audio.sendHaecceity({ type: 'trigDrum', slot: 1, vel: 0.96 });
      this.showHudToast(`BREAK SHOTGUN · PRESS [P] TO SYNC TO TRANSPORT`, 1400);
    }
    return res;
  }

  handleAmenBurstChange(ev, ab) {
    if (ev === 'started') {
      this.pushMixerGains();
      this.syncTapeEverywhere({ forceAudio: true, pulse: 0.78 });
      this.showHudToast(`BREAK BURST · ${ab.fragment?.name || 'AMEN'} -> REPLACING ${ab.targetLabel}`, 1400);
    } else if (ev === 'ended') {
      this.pushMixerGains();
      this.syncTapeEverywhere({ forceAudio: true, pulse: 0.25 });
    }
  }

  onDawStepTick(stepIdx) {
    if (!this.playing) return;
    // Sync dropped audio / Mic Orb 16-slice playback tightly to the DAW step clock
    // (paused while Break Shotgun is temporarily replacing the Sample Orb with Amen breaks!)
    const replacedOrb = this.daw.amenBurst.state === 'active' && this.daw.amenBurst.targetKind === 'sampleOrb';
    if (!replacedOrb && this.sampler.active && !this.sampler.muted) {
      const hasHit = (this.daw.effectivePattern.snare[stepIdx] || 0) > 0.05
        || (this.daw.effectivePattern.kick[stepIdx] || 0) > 0
        || (stepIdx % 2 === 0);
      if (hasHit) {
        this.sampler.triggerSlice(stepIdx, { velocity: 0.86, bpm: this.coupled.frame.bpm });
      }
    }
  }

  fireWeaponAtStepPillar(pillarHit, toolId, { alt = false } = {}) {
    if (toolId === 'carve' && !alt) {
      // [2] BREAK SHOTGUN on Step Ring: fires a beat-quantized BPM-synced Amen Break fragment burst
      // across the ring (temporarily replacing the groove for 2 beats, then cleanly snapping back!)
      const pelletPositions = [-2, -1, 0, 1, 2].map((off) => {
        const s = ((pillarHit.step + off) % 16 + 16) % 16;
        const p = this.daw.getStepPillarPos(s);
        return [p[0], p[1], p[2]];
      });
      this.triggerBreakShotgunOnTarget({
        centerPos: pillarHit.pos,
        pelletPositions,
        targetKind: 'stepPillar',
        targetId: pillarHit.step,
        targetLabel: `STEP ${String(pillarHit.step + 1).padStart(2, '0')}`,
        durationSteps: 8,
      });
      return;
    }

    this.daw.editStepPillar(pillarHit.step, toolId, { alt });
    if (toolId === 'warp' && !alt) {
      this.triggerBlackHoleGrenade(pillarHit.pos);
    } else {
      this.hud.weapons.fire(toolId, pillarHit.pos, { alt });
    }
    this.audio.sendChamber({ type: 'weaponFire', weapon: (WEAPON_DEFS[toolId] || WEAPON_DEFS.mutate).idx, param: 120 + pillarHit.step * 8, alt });
    // Audibly audition the exact drum voice edited on this step!
    const hasK = (this.daw.effectivePattern.kick[pillarHit.step] || 0) > 0;
    const hasS = (this.daw.effectivePattern.snare[pillarHit.step] || 0) > 0.05;
    if (hasK) this.audio.sendHaecceity({ type: 'trigKick', vel: 1.02 });
    if (hasS || (!hasK && toolId !== 'nop')) {
      this.audio.sendHaecceity({ type: 'trigDrum', slot: hasS ? 1 : (pillarHit.step % 4 === 0 ? 0 : 3), vel: 0.92 });
    }
    if (this.sampler.active) {
      this.sampler.triggerSlice(pillarHit.step, { velocity: 0.96, bpm: this.coupled.frame.bpm });
    }
    this.syncTapeEverywhere({ forceAudio: true, pulse: 0.55 });
    const summary = this.daw.getStepPillarSummary(pillarHit.step);
    this.hoveredStepPillar = { ...pillarHit, summary };
    this.hud.setState({ hoveredStepPillar: this.hoveredStepPillar });
    this.showHudToast(`STEP ${String(pillarHit.step + 1).padStart(2, '0')} -> ${summary}`, 1100);
  }

  pushUndoSnapshot() {
    this.undoStack.push({
      sectorKey: this.currentSector.key,
      tape: new Uint8Array(this.tape),
      integrity: new Float32Array(this.integrity),
    });
    if (this.undoStack.length > 64) this.undoStack.shift();
  }

  undoMutation() {
    if (this.undoStack.length === 0) return;
    const snap = this.undoStack.pop();
    const targetSec = this.sectors.get(snap.sectorKey) || this.currentSector;
    targetSec.tape.set(snap.tape);
    targetSec.integrity.set(snap.integrity);
    this.renderer.setNopDissolve(-1, 0);
    this.syncTapeEverywhere({ forceAudio: true, pulse: 0.45 });
  }

  syncTapeEverywhere({ forceAudio = false, pulse = 0, snap = false } = {}) {
    this.renderer.setTape(this.tape, { snap });
    this.chamber = probeAcousticChamber(this.tape, this.cam, this.sectorOrigin);
    this.coupled = this.computeBlendedCoupled();

    this.renderer.setVisual(this.coupled.frame.visual, this.coupled.x, this.coupled.y);
    this.hud.setState({ targetIntegrity: this.getHoveredIntegrity() });
    this.pushAudioState(forceAudio, pulse);
  }

  pushAudioState(force = false, pulse = 0) {
    const now = performance.now();
    if (!force && now - this.lastAudioSyncMs < 34) return;
    this.lastAudioSyncMs = now;

    this.audio.sendHaecceity({ type: 'xyFrame', frame: this.coupled.frame });
    this.audio.sendChamber({
      type: 'tape',
      bytes: new Uint8Array(this.tape),
      baseHz: this.coupled.frame.unstableDsp?.droneBaseHz || 55,
      pulse,
    });
    // Real-time Acoustic SDF Carving coupling: carved apertures physically open reverb tail & brightness!
    const carveOpen = clamp(this.carvedApertures * 0.16, 0, 0.72);
    const openFactor = clamp((1.0 - (this.chamber.enclosure ?? 0.65)) + carveOpen, 0, 1.35);
    this.audio.sendChamber({
      type: 'chamberRays',
      proximity: this.chamber.proximity,
      stereoSkew: this.chamber.stereoSkew,
      enclosure: clamp((this.chamber.enclosure ?? 0.65) - carveOpen * 0.45, 0.08, 1.0),
      rays: this.chamber.rays.map((r) => ({
        delayMs: clamp(r.delayMs * (1.0 + carveOpen * 0.42), 2.3, 130.0),
        fb: clamp(r.fb * (r.inst >= 0 ? (0.45 + 0.55 * (this.integrity[r.inst] ?? 1)) : 1) + carveOpen * 0.14, 0.18, 0.96),
        dampHz: clamp(r.dampHz * (0.82 + openFactor * 0.75), 650, 11500),
        drive: r.drive,
        shimmer: clamp(r.shimmer + carveOpen * 0.28, 0, 0.95),
        inst: r.inst,
      })),
    });
    if (this.carvedApertures > 0 && this.daw && !this.daw.mixer.chamber.mute && this.daw.amenBurst.state !== 'active') {
      const baseCh = this.daw.mixer.chamber.gain ?? 0.14;
      this.audio.sendChamber({
        type: 'mixParam',
        key: 'chamberGain',
        value: clamp(baseCh + carveOpen * 0.34, 0.05, 0.78),
      });
    }
    if (this.coupled.worldSculpt) {
      this.audio.sendChamber({ type: 'worldSculpt', ...this.coupled.worldSculpt });
    }
    if (this.playing) {
      this.audio.sendChamber({ type: 'transport', playing: true, bpm: this.coupled.frame.bpm });
    }
  }

  getHoveredIntegrity() {
    const inst = this.hoverHit?.hit ? this.hoverHit.inst : -1;
    return (inst >= 0 && inst < INST_COUNT) ? (this.integrity[inst] ?? 1.0) : 1.0;
  }

  stopHoldBeam() {
    if (!this.holdFire) return;
    this.holdFire = null;
    this.hud.weapons.setSustainBeam(null);
    this.audio.sendChamber({ type: 'weaponBeam', mode: 0 });
    this.renderer.setNopDissolve(-1, 0);
  }

  pickEnemyAtClientPos(clientX, clientY) {
    const hudCanvas = document.getElementById('hud-canvas');
    const rect = hudCanvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ndcY = 1 - ((clientY - rect.top) / Math.max(1, rect.height)) * 2;
    const aspect = rect.width / Math.max(1, rect.height);
    return this.entities.pickEnemyAtNdc(this.cam, ndcX, ndcY, aspect);
  }

  pickEnemyCenter() {
    const hudCanvas = document.getElementById('hud-canvas');
    const rect = hudCanvas.getBoundingClientRect();
    const aspect = rect.width / Math.max(1, rect.height);
    return this.entities.pickEnemyAtNdc(this.cam, 0, 0, aspect);
  }

  fireWeaponAtEnemy(entHit, toolId, { alt = false, dt = 0 } = {}) {
    const wDef = WEAPON_DEFS[toolId] || WEAPON_DEFS.mutate;
    const onBeat = dt === 0 && this.playing && this.daw.isOnBeatWindow(0.24);
    const res = this.entities.hitEnemy(entHit.entity, toolId, { alt, dt, onBeat });

    if (res.onBeatCrit) {
      this.hud.triggerCritFlash();
      this.audio.sendChamber({ type: 'combatEvent', kind: 9, pan: 0 });
    }

    if (dt === 0) {
      if (toolId === 'carve' && !alt) {
        this.triggerBreakShotgunOnTarget({
          centerPos: entHit.pos,
          pelletPositions: [entHit.pos],
          targetKind: 'enemy',
          targetId: entHit.entity.id,
          targetLabel: entHit.entity.name || 'ENEMY',
          durationSteps: 8,
        });
      } else {
        this.hud.weapons.fire(toolId, entHit.pos, { alt, excisionComplete: res.killed });
        this.audio.sendChamber({ type: 'weaponFire', weapon: res.killed ? 7 : wDef.idx, param: 164, alt });
      }
      this.audio.sendChamber({ type: 'combatEvent', kind: res.killed ? 4 : 3, pan: 0 });
    } else if (res.killed) {
      this.stopHoldBeam();
      this.hud.weapons.fire(toolId, entHit.pos, { excisionComplete: true });
      this.audio.sendChamber({ type: 'weaponFire', weapon: 7, param: 96 });
      this.audio.sendChamber({ type: 'combatEvent', kind: 4, pan: 0 });
    }

    // Multi-Phase Convergence Boss: shattering a stem-limb morphs the 3D arena architecture!
    if (res.limbKilled) {
      mutateTapeBossPhase(this.tape, res.limbIdx);
      this.renderer.setTape(this.tape);
      this.renderer.setSector(this.sectorOrigin, this.worldSeed, 0.92);
    }

    // Immediate musical feedback on Haecceity's drum/kick engine!
    if (res.killed) {
      this.audio.sendHaecceity({ type: 'trigKick', vel: 1.18 });
      this.audio.sendHaecceity({ type: 'trigDrum', slot: 1, vel: 1.0 });
      this.audio.sendHaecceity({ type: 'trigDrum', slot: 7, vel: 0.95 });
      this.renderer.setSector(this.sectorOrigin, this.worldSeed, res.bossKilled ? 1.0 : 0.55);
      if (res.portalOpened) {
        this.audio.sendChamber({ type: 'combatEvent', kind: 10, pan: 0 });
      }
    } else if (dt === 0 && !(toolId === 'carve' && !alt)) {
      this.audio.sendHaecceity({ type: 'trigDrum', slot: toolId === 'carve' ? 0 : (toolId === 'xor' ? 3 : 1), vel: res.onBeatCrit ? 1.08 : 0.92 });
    }

    this.coupled = this.computeBlendedCoupled();
    this.pushAudioState(dt === 0 || res.killed, res.killed ? 1.0 : 0.45);
    return res;
  }

  fireWeaponAt(inst, toolId, hitPos3D, { alt = false, targetSector = 0 } = {}) {
    const isNeighbor = targetSector === 1 && this.neighborSector;
    const activeTape = isNeighbor ? this.neighborSector.tape : this.tape;
    const activeOrigin = isNeighbor ? this.neighborOrigin : this.sectorOrigin;
    const wDef = WEAPON_DEFS[toolId] || WEAPON_DEFS.mutate;
    const addrHex = hex2(inst * 4);
    const paramByte = activeTape[inst * 4 + 1] || 128;

    if (toolId === 'nop' && alt) {
      if (inst >= 0 && this.integrity[inst] < 0.99) {
        this.integrity[inst] = 1.0;
        this.hud.weapons.fire('nop', hitPos3D, { alt: true, addrHex });
        this.audio.sendChamber({ type: 'weaponFire', weapon: 6, param: paramByte, alt: true });
        this.syncTapeEverywhere({ forceAudio: true, pulse: 0.65 });
        return;
      }
      if (this.excisedStack.length > 0) {
        const rec = this.excisedStack.pop();
        this.pushUndoSnapshot();
        this.tape.set(rec.bytes, rec.inst * 4);
        this.integrity[rec.inst] = 1.0;
        this.hud.weapons.fire('nop', hitPos3D, { alt: true, addrHex: hex2(rec.inst * 4) });
        this.audio.sendChamber({ type: 'weaponFire', weapon: 6, param: 190, alt: true });
        this.renderer.triggerWeaponReaction({ inst: rec.inst, weaponIdx: 1, hitPos: hitPos3D });
        this.syncTapeEverywhere({ forceAudio: true, pulse: 0.9 });
        return;
      }
      return;
    }

    if (toolId === 'mutate') {
      this.weaponMod.mutShift = (this.weaponMod.mutShift + (alt ? 11 : 1)) % 12;
      this.audio.sendHaecceity({ type: 'trigDrum', slot: (inst + 2) % 8, vel: 0.96 });
    } else if (toolId === 'carve') {
      this.weaponMod.subOpen = clamp(this.weaponMod.subOpen + (alt ? -0.52 : 0.52), -0.75, 1.25);
      if (alt) this.audio.sendHaecceity({ type: 'trigKick', vel: 1.15 });
    } else if (toolId === 'stretch') {
      this.weaponMod.stretchBias = clamp(this.weaponMod.stretchBias + (alt ? -0.22 : 0.22), -1.0, 1.0);
    } else if (toolId === 'warp') {
      this.weaponMod.warpBias = clamp(this.weaponMod.warpBias + (alt ? -0.48 : 0.48), 0, 1.6);
      this.audio.sendHaecceity({ type: 'trigDrum', slot: 5, vel: 0.94 });
    } else if (toolId === 'xor') {
      this.weaponMod.xorSurge = clamp(this.weaponMod.xorSurge + 0.92, 0, 1.45);
      this.audio.sendHaecceity({ type: 'trigDrum', slot: 3, vel: 1.0 });
    }

    if (toolId === 'warp' && !alt) {
      this.triggerBlackHoleGrenade(hitPos3D);
    } else if (toolId === 'carve' && !alt) {
      this.triggerBreakShotgunOnTarget({
        centerPos: hitPos3D,
        pelletPositions: [hitPos3D],
        targetKind: 'architecture',
        targetId: inst,
        targetLabel: `WALL #${addrHex}`,
        durationSteps: 8,
      });
    } else {
      this.hud.weapons.fire(toolId, hitPos3D, { alt, addrHex });
      this.audio.sendChamber({ type: 'weaponFire', weapon: wDef.idx, param: paramByte, alt });
    }

    this.pushUndoSnapshot();
    const res = applyPatchTool(activeTape, inst, toolId, {
      alt,
      hitPos: hitPos3D,
      sectorOrigin: activeOrigin,
    });
    if (isNeighbor) {
      this.renderer.setNeighborSector(this.neighborSector.tape, this.neighborOrigin);
    }
    if (toolId === 'carve' && res?.summary) {
      if (res.summary.includes('BORED APERTURE')) {
        this.carvedApertures = Math.min(8, this.carvedApertures + 1);
        this.entities.screenShake = Math.max(this.entities.screenShake, 0.38);
      } else if (res.summary.includes('SEALED')) {
        this.carvedApertures = Math.max(0, this.carvedApertures - 1);
        this.showHudToast(`SEALED APERTURE · CHAMBER TIGHTENED (${this.carvedApertures} OPEN)`, 1800);
      }
    }
    this.writeInst = res.inst;
    this.writeFlash = 1.0;
    this.renderer.triggerWeaponReaction({
      inst: res.inst,
      weaponIdx: wDef.idx,
      hitPos: hitPos3D,
    });
    this.syncTapeEverywhere({ forceAudio: true, pulse: 0.95 });
  }

  updateHoldBeam(dt) {
    if (!this.holdFire) return;
    const hf = this.holdFire;

    // Prioritize enemy hits for sustained beams (3:±P shrink/stretch & 6:NULL containment drain!)
    const entHit = this.pickEnemyCenter();
    if (entHit) {
      const prog = clamp(1.0 - entHit.entity.hp / Math.max(0.01, entHit.entity.maxHp), 0, 1);
      this.hud.weapons.setSustainBeam({ toolId: hf.toolId, target3D: entHit.pos, alt: hf.alt, progress: prog });
      this.audio.sendChamber({ type: 'weaponBeam', mode: hf.toolId === 'nop' ? 6 : 3, progress: prog });
      this.fireWeaponAtEnemy(entHit, hf.toolId, { alt: hf.alt, dt });
      return;
    }

    const hit = this.pointerLocked ? this.pickCenterCrosshair() : this.hoverHit;
    if (!hit || !hit.hit || hit.inst < 0) {
      this.hud.weapons.setSustainBeam(null);
      this.audio.sendChamber({ type: 'weaponBeam', mode: 0 });
      this.renderer.setNopDissolve(-1, 0);
      return;
    }

    const inst = hit.inst;
    const addrHex = hex2(inst * 4);

    if (hf.toolId === 'stretch') {
      hf.accumScrub += dt * 42;
      const dir = hf.alt ? -1 : 1;
      let changed = false;
      while (hf.accumScrub >= 1) {
        hf.accumScrub -= 1;
        scrubInstructionParam(this.tape, inst, 1, dir * 2);
        scrubInstructionParam(this.tape, inst, 2, dir * 1);
        changed = true;
      }
      this.weaponMod.stretchBias = clamp(this.weaponMod.stretchBias + dir * dt * 0.48, -1.0, 1.0);
      const pVal = this.tape[inst * 4 + 1];
      this.hud.weapons.setSustainBeam({ toolId: 'stretch', target3D: hit.pos, alt: hf.alt, progress: pVal / 255, paramVal: pVal });
      this.audio.sendChamber({ type: 'weaponBeam', mode: hf.alt ? -3 : 3, progress: pVal / 255, param: pVal });
      this.renderer.triggerWeaponReaction({ inst, weaponIdx: 3, hitPos: hit.pos });
      if (changed) this.syncTapeEverywhere({ forceAudio: false, pulse: 0.25 });
      return;
    }

    if (hf.toolId === 'nop' && !hf.alt) {
      const tOp = this.tape[inst * 4] & 0x0f;
      if (inst <= 1 || tOp === OP.FLOOR || (inst <= 6 && (tOp === OP.UNION || tOp === OP.SMOOTH))) {
        this.hud.weapons.setSustainBeam(null);
        this.audio.sendChamber({ type: 'weaponBeam', mode: 0 });
        return;
      }

      const drainRate = 1.0 / 1.4;
      this.integrity[inst] = Math.max(0, this.integrity[inst] - dt * drainRate);
      const dmg = 1.0 - this.integrity[inst];
      this.renderer.setNopDissolve(inst, dmg);
      this.hud.setState({ targetIntegrity: this.integrity[inst] });
      this.hud.weapons.setSustainBeam({ toolId: 'nop', target3D: hit.pos, alt: false, progress: dmg });
      this.audio.sendChamber({ type: 'weaponBeam', mode: 6, progress: dmg, param: this.tape[inst * 4 + 1] });
      this.pushAudioState(false, 0.15);

      if (this.integrity[inst] <= 0) {
        this.pushUndoSnapshot();
        this.excisedStack.push({
          inst,
          bytes: new Uint8Array(this.tape.subarray(inst * 4, inst * 4 + 4)),
        });
        if (this.excisedStack.length > 16) this.excisedStack.shift();

        applyPatchTool(this.tape, inst, 'nop');
        this.integrity[inst] = 1.0;
        this.stopHoldBeam();
        this.hud.weapons.fire('nop', hit.pos, { excisionComplete: true, addrHex });
        this.audio.sendChamber({ type: 'weaponFire', weapon: 7, param: 64 });
        this.writeInst = inst;
        this.writeFlash = 1.0;
        this.syncTapeEverywhere({ forceAudio: true, pulse: 1.0 });
      }
    }
  }

  rerollHaecceityScene() {
    this.stopHoldBeam();
    this.pushUndoSnapshot();
    const nextSeed = Math.floor(Math.random() * 0x10000);
    const glCount = this.renderer.manifest?.glitches?.length || 40;
    this.scene = createSceneWithOverrides(nextSeed, {
      projectId: this.soundCfg.projectId,
      archetype: this.soundCfg.archetype,
      glitchCount: glCount,
    });
    this.currentSector.scene = this.scene;
    this.tape.set(generateArchetypeChamber(nextSeed, this.scene.tempoArchetype));
    this.integrity.fill(1.0);
    this.carvedApertures = 0;
    this.worldSeed = nextSeed;
    this.entities.resetAll();
    this.entities.enterSector(this.sectorCoords[0], this.sectorCoords[1], this.worldSeed, this.renderer.floorH ?? -1.5625);
    this.renderer.setSector(this.sectorOrigin, this.worldSeed, 0.85);
    this.renderer.setWorldEntities(
      this.entities.entPosR,
      this.entities.entMeta,
      this.entities.padPos,
      this.entities.shockwaveVec,
      this.entities.beaconVec
    );
    this.renderer.resetSimulations();
    this.audio.sendChamber({ type: 'sectorBridge', amount: 0.55 });
    this.audio.sendHaecceity({ type: 'scene', seed16: this.scene.seed16 });
    this.syncTapeEverywhere({ forceAudio: true, pulse: 0.9, snap: true });
  }

  toggleCameraMode() {
    this.stopHoldBeam();
    const next = this.cam.mode === 'fps' ? 'orbit' : 'fps';
    this.cam.mode = next;
    if (next === 'fps') {
      this.cam.pos = [this.sectorOrigin[0], -0.68, this.sectorOrigin[2] + 4.15];
      this.cam.velY = 0;
      this.cam.yaw = 0;
      this.cam.pitch = 0.25;
    } else {
      if (document.pointerLockElement) document.exitPointerLock?.();
      this.cam.yaw = 0.62;
      this.cam.pitch = 0.28;
      this.cam.dist = 5.8;
      this.cam.target = [this.sectorOrigin[0], 0.25, this.sectorOrigin[2]];
    }
    this.syncTapeEverywhere({ forceAudio: true, pulse: 0 });
  }

  selectTool(toolId) {
    this.stopHoldBeam();
    this.activeTool = toolId;
    this.hud.weapons.selectWeapon(toolId);
    this.updateWeaponHint();
  }

  updateStepHoverHint(pillarHit) {
    const el = document.getElementById('source-hover-hint');
    if (!el || !pillarHit) return;
    const wDef = WEAPON_DEFS[this.activeTool] || WEAPON_DEFS.mutate;
    const actionMap = {
      mutate: 'LMB: CYCLE KCK/SNR · RMB: REVERSE',
      carve: 'LMB: BEAT-SYNCED AMEN BURST · RMB: MUTE',
      stretch: 'LMB: ACCENT+ · RMB: SOFTEN-',
      warp: 'LMB: BLACK HOLE + GHOST/PERC',
      xor: 'LMB: INJECT GHOST/PERC GLITCH',
      nop: 'LMB: CLEAR STEP',
    };
    const num = String(pillarHit.step + 1).padStart(2, '0');
    el.textContent = `STEP ${num} · ${pillarHit.summary || 'EMPTY'}  [${actionMap[this.activeTool] || 'LMB: EDIT'}]`;
    el.style.borderLeftColor = wDef.color;
    el.classList.add('is-visible');
  }

  pickCenterCrosshair() {
    const hudCanvas = document.getElementById('hud-canvas');
    const rect = hudCanvas.getBoundingClientRect();
    const aspect = rect.width / Math.max(1, rect.height);
    const floorH = this.renderer.floorH ?? -1.5625;
    const pillarHit = this.daw.pickStepPillarAtNdc(this.cam, 0, 0, aspect);
    const srcHit = this.daw.pickSoundNodeAtNdc(this.cam, 0, 0, aspect, this.sectorOrigin, floorH);
    const pillarWins = !!(pillarHit && (!srcHit || pillarHit.t <= srcHit.t));

    this.hoveredStepPillar = pillarWins ? pillarHit : null;
    this.daw.stepRing.hoveredStep = pillarWins ? pillarHit.step : -1;
    this.daw.hoveredSourceId = (!pillarWins && srcHit) ? srcHit.sourceId : null;

    if (pillarWins) {
      this.updateStepHoverHint(pillarHit);
    } else if (srcHit) {
      this.updateSourceHoverHint(srcHit.source, this.daw.getSoundSourceSummary(srcHit.sourceId, this.coupled.frame));
    } else {
      this.updateSourceHoverHint(null);
    }

    const hit = pickSurfaceAtNdc(this.tape, this.cam, 0, 0, aspect, this.sectorOrigin, this.getNeighborRef());
    this.hoverHit = hit;
    this.hud.setState({
      hoverHit: hit,
      targetIntegrity: this.getHoveredIntegrity(),
      hoveredStepPillar: this.hoveredStepPillar,
    });
    this.audio.sendChamber({
      type: 'hover',
      inst: hit.hit ? hit.inst : -1,
      dist: hit.t,
      mat: hit.mat,
    });
    return hit;
  }

  pickAtClientPos(clientX, clientY) {
    const hudCanvas = document.getElementById('hud-canvas');
    const rect = hudCanvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ndcY = 1 - ((clientY - rect.top) / Math.max(1, rect.height)) * 2;
    const aspect = rect.width / Math.max(1, rect.height);
    const floorH = this.renderer.floorH ?? -1.5625;
    const pillarHit = this.daw.pickStepPillarAtNdc(this.cam, ndcX, ndcY, aspect);
    const srcHit = this.daw.pickSoundNodeAtNdc(this.cam, ndcX, ndcY, aspect, this.sectorOrigin, floorH);
    const pillarWins = !!(pillarHit && (!srcHit || pillarHit.t <= srcHit.t));

    this.hoveredStepPillar = pillarWins ? pillarHit : null;
    this.daw.stepRing.hoveredStep = pillarWins ? pillarHit.step : -1;
    this.daw.hoveredSourceId = (!pillarWins && srcHit) ? srcHit.sourceId : null;

    if (pillarWins) {
      this.updateStepHoverHint(pillarHit);
    } else if (srcHit) {
      this.updateSourceHoverHint(srcHit.source, this.daw.getSoundSourceSummary(srcHit.sourceId, this.coupled.frame));
    } else {
      this.updateSourceHoverHint(null);
    }

    const hit = pickSurfaceAtNdc(this.tape, this.cam, ndcX, ndcY, aspect, this.sectorOrigin, this.getNeighborRef());
    this.hoverHit = hit;
    this.hud.setCursor(clientX - rect.left, clientY - rect.top, true);
    this.hud.setState({
      hoverHit: hit,
      targetIntegrity: this.getHoveredIntegrity(),
      hoveredStepPillar: this.hoveredStepPillar,
    });
    this.audio.sendChamber({
      type: 'hover',
      inst: hit.hit ? hit.inst : -1,
      dist: hit.t,
      mat: hit.mat,
    });
    return hit;
  }

  dismissEntryOverlay({ startAudio = true } = {}) {
    if (this.entryDismissed) return;
    this.entryDismissed = true;
    const overlay = document.getElementById('entry-overlay');
    if (overlay) {
      overlay.classList.remove('is-visible');
      overlay.setAttribute('aria-hidden', 'true');
    }
    if (startAudio) {
      this.audio.unlock();
      void this.bootAudioAndPlay().catch((err) => console.error(err));
    }
  }

  setControlsModalOpen(open) {
    this.controlsModalOpen = !!open;
    const modal = document.getElementById('controls-modal');
    const helpBtn = document.getElementById('help-toggle-btn');
    if (modal) {
      modal.classList.toggle('is-open', this.controlsModalOpen);
      modal.setAttribute('aria-hidden', this.controlsModalOpen ? 'false' : 'true');
    }
    if (helpBtn) {
      helpBtn.classList.toggle('is-active', this.controlsModalOpen);
      helpBtn.setAttribute('aria-expanded', this.controlsModalOpen ? 'true' : 'false');
    }
    if (this.controlsModalOpen && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }

  setupEntryAndControlsUi() {
    const overlay = document.getElementById('entry-overlay');
    const startBtn = document.getElementById('entry-start-btn');
    const dawBtn = document.getElementById('daw-toggle-btn');
    const helpBtn = document.getElementById('help-toggle-btn');
    const modal = document.getElementById('controls-modal');
    const modalClose = document.getElementById('controls-close-btn');
    const recBadge = document.getElementById('rec-hud-badge');

    if (startBtn) {
      startBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        startBtn.blur();
        this.dismissEntryOverlay({ startAudio: true });
      });
    }
    if (overlay) {
      overlay.addEventListener('pointerdown', (e) => e.stopPropagation());
      overlay.addEventListener('click', (e) => {
        if (e.target.closest('a[href]')) return;
        e.stopPropagation();
        this.dismissEntryOverlay({ startAudio: true });
      });
    }
    if (dawBtn) {
      dawBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      dawBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        dawBtn.blur();
        this.dismissEntryOverlay({ startAudio: true });
        this.setControlsModalOpen(false);
        this.dawConsole?.toggle();
      });
    }
    if (helpBtn) {
      helpBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      helpBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        helpBtn.blur();
        this.dismissEntryOverlay({ startAudio: true });
        this.setControlsModalOpen(!this.controlsModalOpen);
      });
    }
    if (modal) {
      modal.addEventListener('pointerdown', (e) => e.stopPropagation());
      modal.addEventListener('click', (e) => {
        if (e.target === modal) this.setControlsModalOpen(false);
      });
    }
    if (modalClose) {
      modalClose.addEventListener('click', (e) => {
        e.stopPropagation();
        modalClose.blur();
        this.setControlsModalOpen(false);
      });
    }
    if (recBadge) {
      recBadge.addEventListener('pointerdown', (e) => e.stopPropagation());
      recBadge.addEventListener('click', (e) => {
        e.stopPropagation();
        recBadge.blur();
        if (this.sampler.micRecording) void this.stopMicOrb();
        else if (this.clipRecorder.recording) void this.stopClipRecording();
        else void this.toggleWavRecording();
      });
    }
  }

  setupHaecceityButton() {
    const btn = document.getElementById('haecceity-btn');
    if (!btn) return;
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      btn.blur(); // Ensure Space never re-triggers rerandomise!
      this.dismissEntryOverlay({ startAudio: true });
      this.audio.unlock();
      void this.bootAudioAndPlay().catch((err) => console.error(err));
      this.rerollHaecceityScene();
      this.showHudToast('RANDOMIZED WORLD & PATCH [R]');
    });
  }

  setupMobileControls() {
    const pad = document.getElementById('touch-move-pad');
    const knob = document.getElementById('touch-move-knob');
    const fireBtn = document.getElementById('touch-fire');
    const altBtn = document.getElementById('touch-alt');
    const jumpBtn = document.getElementById('touch-jump');
    const wpnBtn = document.getElementById('touch-weapon');
    if (!pad || !knob) return;

    let movePtrId = null;
    const maxR = 38;
    const updatePad = (clientX, clientY) => {
      const r = pad.getBoundingClientRect();
      const cx = r.left + r.width * 0.5;
      const cy = r.top + r.height * 0.5;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
      this.touchMove.strafe = clamp(dx / maxR, -1, 1);
      this.touchMove.fwd = clamp(-dy / maxR, -1, 1);
    };
    const resetPad = () => {
      movePtrId = null;
      knob.style.transform = 'translate3d(0, 0, 0)';
      this.touchMove.fwd = 0;
      this.touchMove.strafe = 0;
    };

    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.audio.unlock();
      void this.bootAudioAndPlay().catch(() => {});
      movePtrId = e.pointerId;
      try { pad.setPointerCapture(e.pointerId); } catch (_) {}
      updatePad(e.clientX, e.clientY);
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== movePtrId) return;
      e.preventDefault();
      updatePad(e.clientX, e.clientY);
    });
    const endPad = (e) => {
      if (e.pointerId !== movePtrId) return;
      try { if (pad.hasPointerCapture(e.pointerId)) pad.releasePointerCapture(e.pointerId); } catch (_) {}
      resetPad();
    };
    pad.addEventListener('pointerup', endPad);
    pad.addEventListener('pointercancel', endPad);

    const bindActionFire = (btn, alt) => {
      if (!btn) return;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        btn.blur();
        btn.classList.add('is-active');
        this.audio.unlock();
        void this.bootAudioAndPlay().catch(() => {});
        const rect = document.getElementById('hud-canvas').getBoundingClientRect();
        const aspect = rect.width / Math.max(1, rect.height);
        const floorH = this.renderer.floorH ?? -1.5625;
        const srcHit = this.daw.pickSoundNodeAtNdc(this.cam, 0, 0, aspect, this.sectorOrigin, floorH);
        const pillarHit = this.daw.pickStepPillarAtNdc(this.cam, 0, 0, aspect);
        const entHit = this.pickEnemyCenter();
        const hit = this.pickCenterCrosshair();
        if (srcHit && (!entHit || srcHit.t <= entHit.t)) {
          this.fireWeaponAtSoundSource(srcHit, this.activeTool, { alt });
          return;
        }
        const isCont = this.activeTool === 'stretch' || (this.activeTool === 'nop' && !alt);
        if (isCont) {
          this.holdFire = { btn: alt ? 2 : 0, toolId: this.activeTool, alt, accumScrub: 0 };
          return;
        }
        if (pillarHit && (!entHit || pillarHit.t <= entHit.t)) {
          this.fireWeaponAtStepPillar(pillarHit, this.activeTool, { alt });
        } else if (entHit && (!hit.hit || entHit.t <= hit.t + 0.35)) {
          this.fireWeaponAtEnemy(entHit, this.activeTool, { alt });
        } else if (hit.hit && hit.inst >= 0) {
          this.fireWeaponAt(hit.inst, this.activeTool, hit.pos, { alt, targetSector: hit.sector || 0 });
        } else if (this.activeTool === 'nop' && alt) {
          this.fireWeaponAt(-1, 'nop', hit.pos, { alt: true });
        } else {
          this.hud.weapons.fire(this.activeTool, hit.pos, { alt });
          this.audio.sendChamber({ type: 'weaponFire', weapon: WEAPON_DEFS[this.activeTool].idx, param: 96, alt });
        }
      });
      const release = () => {
        btn.classList.remove('is-active');
        this.stopHoldBeam();
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    };
    bindActionFire(fireBtn, false);
    bindActionFire(altBtn, true);

    if (jumpBtn) {
      jumpBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        jumpBtn.blur();
        jumpBtn.classList.add('is-active');
        this.audio.unlock();
        void this.bootAudioAndPlay().catch(() => {});
        this.touchMove.jump = true;
      });
      const stopJump = () => {
        jumpBtn.classList.remove('is-active');
        this.touchMove.jump = false;
      };
      jumpBtn.addEventListener('pointerup', stopJump);
      jumpBtn.addEventListener('pointercancel', stopJump);
      jumpBtn.addEventListener('pointerleave', stopJump);
    }

    if (wpnBtn) {
      wpnBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        wpnBtn.blur();
        wpnBtn.classList.add('is-active');
        this.audio.unlock();
        void this.bootAudioAndPlay().catch(() => {});
        const curIdx = PATCH_TOOLS.findIndex((t) => t.id === this.activeTool);
        const nextTool = PATCH_TOOLS[(curIdx + 1) % PATCH_TOOLS.length];
        if (nextTool) this.selectTool(nextTool.id);
      });
      const stopWpn = () => wpnBtn.classList.remove('is-active');
      wpnBtn.addEventListener('pointerup', stopWpn);
      wpnBtn.addEventListener('pointercancel', stopWpn);
    }
  }

  setupViewportInteraction() {
    const hudCanvas = document.getElementById('hud-canvas');
    let pointerDown = false;
    let dragged = false;
    let startX = 0, startY = 0, lastX = 0, lastY = 0;
    let downBtn = 0;
    let lastHoverPickMs = 0;

    document.addEventListener('pointerlockchange', () => {
      const wasLocked = this.pointerLocked;
      this.pointerLocked = document.pointerLockElement === hudCanvas;
      if (wasLocked && !this.pointerLocked) {
        this.lastPointerUnlockMs = performance.now();
      }
      this.hud.setState({ pointerLocked: this.pointerLocked });
    });

    const isContinuousWeapon = (tool, btn) => {
      if (tool === 'stretch') return true;
      if (tool === 'nop' && btn === 0) return true;
      return false;
    };

    hudCanvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.audio.unlock();
      void this.bootAudioAndPlay().catch((err) => console.error(err));

      const alt = e.button === 2;

      if (this.pointerLocked) {
        const rect = hudCanvas.getBoundingClientRect();
        const aspect = rect.width / Math.max(1, rect.height);
        const floorH = this.renderer.floorH ?? -1.5625;
        const orbHit = this.pickSampleOrbAtNdc(0, 0, aspect);
        const srcHit = this.daw.pickSoundNodeAtNdc(this.cam, 0, 0, aspect, this.sectorOrigin, floorH);
        const pillarHit = this.daw.pickStepPillarAtNdc(this.cam, 0, 0, aspect);
        const totemHit = this.daw.pickTotemAtNdc(this.cam, 0, 0, aspect);
        const entHit = this.pickEnemyCenter();
        const hit = this.pickCenterCrosshair();

        // Prioritize 3D Step Ring Pillars whenever closest — works reliably with ALL 6 weapons!
        if (pillarHit && (!srcHit || pillarHit.t <= srcHit.t) && (!orbHit || pillarHit.t <= orbHit.t) && (!entHit || pillarHit.t <= entHit.t)) {
          this.fireWeaponAtStepPillar(pillarHit, this.activeTool, { alt });
          return;
        }
        // [3] GRAVITY GRAB: hold LMB on Sample Orb or any 3D Sound Node to pick up & throw!
        if (this.activeTool === 'stretch' && !alt) {
          if (orbHit && (!srcHit || orbHit.t <= srcHit.t)) {
            this.grabbedSampleOrb = true;
            this.sampler.orb.thrown = false;
            this.showHudToast(`GRABBED ${this.sampler.label} — RELEASE TO THROW!`, 1400);
            return;
          }
          if (srcHit && (!entHit || srcHit.t <= entHit.t)) {
            this.daw.grabSoundNode(srcHit.index);
            this.showHudToast(`GRABBED ${srcHit.source.label} ORB — RELEASE TO THROW!`, 1400);
            return;
          }
        }
        // RMB while holding an orb launches it at high speed!
        if (alt && (this.grabbedSampleOrb || this.daw.grabbedNodeIdx >= 0)) {
          this.releaseAnyGrabbedOrb(17.5);
          return;
        }
        if (orbHit && (!srcHit || orbHit.t <= srcHit.t) && (!entHit || orbHit.t <= entHit.t)) {
          this.fireWeaponAtSampleOrb(orbHit, this.activeTool, { alt });
          return;
        }
        if (srcHit && (!entHit || srcHit.t <= entHit.t)) {
          this.fireWeaponAtSoundSource(srcHit, this.activeTool, { alt });
          return;
        }
        if (isContinuousWeapon(this.activeTool, e.button)) {
          this.holdFire = { btn: e.button, toolId: this.activeTool, alt, accumScrub: 0 };
          return;
        }
        if (totemHit && (!entHit || totemHit.t <= entHit.t)) {
          this.fireWeaponAtTotem(totemHit, this.activeTool, { alt });
        } else if (entHit && (!hit.hit || entHit.t <= hit.t + 0.35)) {
          this.fireWeaponAtEnemy(entHit, this.activeTool, { alt });
        } else if (hit.hit && hit.inst >= 0) {
          this.fireWeaponAt(hit.inst, this.activeTool, hit.pos, { alt, targetSector: hit.sector || 0 });
        } else if (this.activeTool === 'warp' && !alt) {
          this.triggerBlackHoleGrenade(hit.pos);
        } else if (this.activeTool === 'carve' && !alt) {
          this.triggerBreakShotgunBurst(hit.pos, [hit.pos]);
        } else if (this.activeTool === 'nop' && alt) {
          this.fireWeaponAt(-1, 'nop', hit.pos, { alt: true });
        } else {
          this.hud.weapons.fire(this.activeTool, hit.pos, { alt });
          this.audio.sendChamber({ type: 'weaponFire', weapon: WEAPON_DEFS[this.activeTool].idx, param: 96, alt });
        }
        return;
      }

      downBtn = e.button;
      pointerDown = true;
      dragged = false;
      startX = lastX = e.clientX;
      startY = lastY = e.clientY;
      try { hudCanvas.setPointerCapture(e.pointerId); } catch (_) {}

      const rect = hudCanvas.getBoundingClientRect();
      const aspect = rect.width / Math.max(1, rect.height);
      const ndcX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ndcY = 1 - ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2;
      const floorH = this.renderer.floorH ?? -1.5625;

      // Unlocked click: do NOT start holdFire if aiming at a Step Pillar (so click cleanly edits it!)
      const pillarDownHit = this.daw.pickStepPillarAtNdc(this.cam, ndcX, ndcY, aspect);

      // Unlocked Gravity Grab: grab Sample Orb or Sound Node directly on pointerdown (unless aiming at a closer Step Pillar)!
      if (this.activeTool === 'stretch' && !alt) {
        const orbHit = this.pickSampleOrbAtNdc(ndcX, ndcY, aspect);
        const srcHit = this.daw.pickSoundNodeAtNdc(this.cam, ndcX, ndcY, aspect, this.sectorOrigin, floorH);
        if (orbHit && (!pillarDownHit || orbHit.t < pillarDownHit.t) && (!srcHit || orbHit.t <= srcHit.t)) {
          this.grabbedSampleOrb = true;
          this.sampler.orb.thrown = false;
          this.showHudToast(`GRABBED ${this.sampler.label} — RELEASE TO THROW!`, 1400);
          return;
        }
        if (srcHit && (!pillarDownHit || srcHit.t < pillarDownHit.t)) {
          this.daw.grabSoundNode(srcHit.index);
          this.showHudToast(`GRABBED ${srcHit.source.label} ORB — RELEASE TO THROW!`, 1400);
          return;
        }
      }

      const hit = this.pickAtClientPos(e.clientX, e.clientY);
      if (!pillarDownHit && isContinuousWeapon(this.activeTool, e.button) && hit.hit && hit.inst >= 0) {
        this.holdFire = { btn: e.button, toolId: this.activeTool, alt, accumScrub: 0 };
      }
    });

    hudCanvas.addEventListener('pointermove', (e) => {
      if (this.pointerLocked && this.cam.mode === 'fps') {
        const mx = e.movementX || 0;
        const my = e.movementY || 0;
        this.cam.yaw += mx * 0.0028;
        this.cam.pitch = clamp(this.cam.pitch - my * 0.0026, -1.25, 1.25);
        this.hud.weapons.addLookSway(mx, my);
        const now = performance.now();
        if (now - lastHoverPickMs >= 28) {
          lastHoverPickMs = now;
          this.updateNeighborSector();
          this.pickCenterCrosshair();
          this.coupled = this.computeBlendedCoupled();
          this.pushAudioState(false, 0);
        }
        return;
      }

      if (pointerDown && !this.holdFire) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        if (!dragged && Math.hypot(e.clientX - startX, e.clientY - startY) > 5) {
          dragged = true;
          hudCanvas.classList.add('is-orbiting');
        }
        if (dragged) {
          if (this.cam.mode === 'fps') {
            this.cam.yaw += dx * 0.0046;
            this.cam.pitch = clamp(this.cam.pitch - dy * 0.0042, -1.22, 1.22);
            this.hud.weapons.addLookSway(dx * 1.4, dy * 1.4);
          } else {
            this.cam.yaw -= dx * 0.0068;
            this.cam.pitch = clamp(this.cam.pitch + dy * 0.0058, -1.18, 1.25);
          }
          lastX = e.clientX;
          lastY = e.clientY;

          const now = performance.now();
          if (now - this.lastProbeMs > 34) {
            this.lastProbeMs = now;
            this.updateNeighborSector();
            this.chamber = probeAcousticChamber(this.tape, this.cam, this.sectorOrigin);
            this.coupled = this.computeBlendedCoupled();
            this.renderer.setVisual(this.coupled.frame.visual, this.coupled.x, this.coupled.y);
            this.pushAudioState(false, 0);
          }
        }
        return;
      }

      const now = performance.now();
      if (now - lastHoverPickMs >= 26) {
        lastHoverPickMs = now;
        this.pickAtClientPos(e.clientX, e.clientY);
      } else {
        const rect = hudCanvas.getBoundingClientRect();
        this.hud.setCursor(e.clientX - rect.left, e.clientY - rect.top, true);
      }
    });

    const endPointer = (e) => {
      const wasHold = !!this.holdFire;
      this.stopHoldBeam();

      // Release & throw any Gravity-Grabbed 3D orb!
      if (this.grabbedSampleOrb || this.daw.grabbedNodeIdx >= 0) {
        this.releaseAnyGrabbedOrb(13.5);
        pointerDown = false;
        hudCanvas.classList.remove('is-orbiting');
        try {
          if (hudCanvas.hasPointerCapture(e.pointerId)) hudCanvas.releasePointerCapture(e.pointerId);
        } catch (_) {}
        return;
      }

      if (!pointerDown) return;
      pointerDown = false;
      hudCanvas.classList.remove('is-orbiting');
      try {
        if (hudCanvas.hasPointerCapture(e.pointerId)) hudCanvas.releasePointerCapture(e.pointerId);
      } catch (_) {}

      if (!dragged && !wasHold) {
        const alt = downBtn === 2;
        const rect = hudCanvas.getBoundingClientRect();
        const aspect = rect.width / Math.max(1, rect.height);
        const ndcX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        const ndcY = 1 - ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2;
        const floorH = this.renderer.floorH ?? -1.5625;
        const orbHit = this.pickSampleOrbAtNdc(ndcX, ndcY, aspect);
        const srcHit = this.daw.pickSoundNodeAtNdc(this.cam, ndcX, ndcY, aspect, this.sectorOrigin, floorH);
        const totemHit = this.daw.pickTotemAtNdc(this.cam, ndcX, ndcY, aspect);
        const pillarHit = this.daw.pickStepPillarAtNdc(this.cam, ndcX, ndcY, aspect);
        const entHit = this.pickEnemyAtClientPos(e.clientX, e.clientY);
        const hit = this.pickAtClientPos(e.clientX, e.clientY);
        if (pillarHit && (!srcHit || pillarHit.t <= srcHit.t) && (!orbHit || pillarHit.t <= orbHit.t) && (!entHit || pillarHit.t <= entHit.t)) {
          this.fireWeaponAtStepPillar(pillarHit, this.activeTool, { alt });
        } else if (orbHit && (!srcHit || orbHit.t <= srcHit.t) && (!entHit || orbHit.t <= entHit.t)) {
          this.fireWeaponAtSampleOrb(orbHit, this.activeTool, { alt });
        } else if (srcHit && (!entHit || srcHit.t <= entHit.t)) {
          this.fireWeaponAtSoundSource(srcHit, this.activeTool, { alt });
        } else if (totemHit && (!entHit || totemHit.t <= entHit.t)) {
          this.fireWeaponAtTotem(totemHit, this.activeTool, { alt });
        } else if (entHit && (!hit.hit || entHit.t <= hit.t + 0.35)) {
          this.fireWeaponAtEnemy(entHit, this.activeTool, { alt });
        } else if (hit.hit && hit.inst >= 0) {
          this.fireWeaponAt(hit.inst, this.activeTool, hit.pos, { alt, targetSector: hit.sector || 0 });
        } else if (this.activeTool === 'warp' && !alt) {
          this.triggerBlackHoleGrenade(hit.pos);
        } else if (this.activeTool === 'carve' && !alt) {
          this.triggerBreakShotgunBurst(hit.pos, [hit.pos]);
        } else if (this.activeTool === 'nop' && alt) {
          this.fireWeaponAt(-1, 'nop', hit.pos, { alt: true });
        } else {
          this.hud.weapons.fire(this.activeTool, hit.pos, { alt });
          this.audio.sendChamber({ type: 'weaponFire', weapon: WEAPON_DEFS[this.activeTool].idx, param: 96, alt });
        }
      }
    };

    hudCanvas.addEventListener('pointerup', endPointer);
    hudCanvas.addEventListener('pointercancel', endPointer);
    hudCanvas.addEventListener('pointerleave', () => {
      this.stopHoldBeam();
      this.hud.setCursor(-100, -100, false);
      this.hoverHit = null;
      this.hud.setState({ hoverHit: null });
      this.audio.sendChamber({ type: 'hover', inst: -1 });
    });
    hudCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

    hudCanvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.audio.unlock();
      void this.bootAudioAndPlay().catch(() => {});

      const rect = hudCanvas.getBoundingClientRect();
      const aspect = rect.width / Math.max(1, rect.height);
      const ndcX = this.pointerLocked ? 0 : (((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1);
      const ndcY = this.pointerLocked ? 0 : (1 - ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2);
      const floorH = this.renderer.floorH ?? -1.5625;
      const srcHit = this.daw.pickSoundNodeAtNdc(this.cam, ndcX, ndcY, aspect, this.sectorOrigin, floorH);
      if (srcHit && !e.ctrlKey && !e.metaKey) {
        const dir = e.deltaY < 0 ? 1 : -1;
        const summary = this.daw.scrubSoundNodeParam(srcHit.sourceId, dir, {
          shift: e.shiftKey,
          alt: e.altKey,
          frame: this.coupled.frame,
        });
        this.hud.weapons.fire('stretch', srcHit.pos, { alt: dir < 0, scrubOnly: true });
        this.pushMixerGains();
        this.syncTapeEverywhere({ forceAudio: true, pulse: 0.25 });
        this.updateSourceHoverHint(srcHit.source, summary);
        return;
      }

      const hit = this.pointerLocked
        ? this.pickCenterCrosshair()
        : this.pickAtClientPos(e.clientX, e.clientY);
      if (hit.hit && hit.inst >= 0 && !e.ctrlKey && !e.metaKey) {
        const paramSlot = e.altKey ? 3 : e.shiftKey ? 2 : 1;
        const step = e.deltaY < 0 ? 8 : -8;
        const alt = step < 0;
        const res = scrubInstructionParam(this.tape, hit.inst, paramSlot, step);
        this.weaponMod.stretchBias = clamp(this.weaponMod.stretchBias + (alt ? -0.10 : 0.10), -1.0, 1.0);
        this.writeInst = hit.inst;
        this.writeFlash = 0.72;
        this.hud.weapons.fire('stretch', hit.pos, { alt, scrubOnly: true });
        this.renderer.triggerWeaponReaction({ inst: hit.inst, weaponIdx: 3, hitPos: hit.pos });
        this.audio.sendChamber({ type: 'weaponFire', weapon: 3, param: res.value, alt });
        this.syncTapeEverywhere({ forceAudio: false, pulse: 0.35 });
      } else if (this.cam.mode !== 'fps') {
        this.cam.dist = clamp(this.cam.dist + (e.deltaY > 0 ? 0.36 : -0.36), 1.8, 12.5);
        this.chamber = probeAcousticChamber(this.tape, this.cam, this.sectorOrigin);
        this.pushAudioState(false, 0);
      }
    }, { passive: false });
  }

  setupKeyboard() {
    window.addEventListener('keydown', async (e) => {
      const targetTag = e.target && e.target.tagName;
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA') {
        if (e.code === 'Escape') {
          e.target.blur();
        }
        if (e.code !== 'Tab' && e.code !== 'Escape') return;
      }

      // First-load 1-click entry overlay: Enter/Space enters immediately
      if (!this.entryDismissed) {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          this.dismissEntryOverlay({ startAudio: true });
          return;
        }
        this.dismissEntryOverlay({ startAudio: true });
      }

      // '?' toggles the Controls Cheat-Sheet modal anytime
      if (e.key === '?' || (e.code === 'Slash' && e.shiftKey)) {
        e.preventDefault();
        if (!e.repeat) this.setControlsModalOpen(!this.controlsModalOpen);
        return;
      }

      // Tab toggles the hidden Studio DAW Console (0 pixels on screen until pressed!)
      if (e.code === 'Tab') {
        e.preventDefault();
        if (!e.repeat) {
          this.setControlsModalOpen(false);
          this.dawConsole?.toggle();
        }
        return;
      }

      // Enter opens the Sound Source Inspector directly on the hovered/selected 3D Sound Source!
      if (e.code === 'Enter') {
        e.preventDefault();
        if (e.repeat) return;
        const targetSrc = this.daw.hoveredSourceId || this.daw.selectedSourceId || 'kick';
        if (this.dawConsole?.isOpen && this.dawConsole.activeTab === 'inspector') {
          this.dawConsole.setOpen(false);
        } else {
          this.setControlsModalOpen(false);
          this.dawConsole?.openInspectorFor(targetSrc);
        }
        return;
      }

      // Space is strictly JUMP ONLY (never scrolls, never clicks buttons, never rerandomises!)
      if (e.code === 'Space') {
        e.preventDefault();
        this.keys.add('Space');
        return;
      }

      // Desktop: hit Escape to close Controls Modal / DAW Console (if open) or toggle mouse look (pointer lock)!
      if (e.code === 'Escape') {
        e.preventDefault();
        if (this.controlsModalOpen) {
          this.setControlsModalOpen(false);
          return;
        }
        if (this.dawConsole?.isOpen) {
          this.dawConsole.setOpen(false);
          return;
        }
        const hudCanvas = document.getElementById('hud-canvas');
        if (document.pointerLockElement === hudCanvas) {
          document.exitPointerLock?.();
        } else if (performance.now() - this.lastPointerUnlockMs > 240) {
          if (this.cam.mode !== 'fps') this.toggleCameraMode();
          this.audio.unlock();
          void this.bootAudioAndPlay().catch(() => {});
          Promise.resolve(hudCanvas.requestPointerLock?.()).catch(() => {});
        }
        return;
      }

      this.keys.add(e.code);

      if (e.code === 'KeyP') {
        e.preventDefault();
        if (e.repeat) return;
        await this.bootAudioAndPlay().catch(() => {});
        if (this.audio.ready) {
          this.playing = !this.playing;
          const bpm = this.coupled.frame.bpm;
          this.audio.sendHaecceity({ type: 'transport', playing: this.playing, bpm });
          this.audio.sendChamber({ type: 'transport', playing: this.playing, bpm });
        }
      } else if (e.code === 'KeyF') {
        if (!e.repeat) this.toggleCameraMode();
      } else if (e.code === 'KeyL') {
        if (e.repeat) return;
        const hudCanvas = document.getElementById('hud-canvas');
        if (document.pointerLockElement === hudCanvas) document.exitPointerLock?.();
        else {
          if (this.cam.mode !== 'fps') this.toggleCameraMode();
          Promise.resolve(hudCanvas.requestPointerLock?.()).catch(() => {});
        }
      } else if (e.shiftKey && e.code.startsWith('Digit') && e.code.length === 6) {
        const slot = Number(e.code[5]) - 1;
        if (slot >= 0 && slot < 8) {
          e.preventDefault();
          this.handleSceneSlot(slot, false);
        }
      } else if (e.key >= '1' && e.key <= '6') {
        const tool = PATCH_TOOLS[Number(e.key) - 1];
        if (tool) this.selectTool(tool.id);
      } else if (e.code === 'Digit7' && !e.shiftKey) {
        this.applyPerfFx({ tapeStop: true });
      } else if (e.code === 'Digit8' && !e.shiftKey) {
        this.applyPerfFx({ beatRepeatDiv: 16 });
      } else if (e.code === 'Digit9' && !e.shiftKey) {
        if (!e.repeat) this.applyPerfFx({ freeze: !this.daw.perfFx.freeze });
      } else if (e.code === 'Digit0' && !e.shiftKey) {
        this.applyPerfFx({ djFilter: -0.72 });
      } else if (e.code === 'KeyX') {
        if (!e.repeat) this.triggerDash();
      } else if (e.code === 'KeyC') {
        if (!e.repeat) this.slamQueued = true;
      } else if (e.code === 'KeyY') {
        if (!e.repeat) this.dropTotemAtAim();
      } else if (e.code === 'KeyI') {
        if (!e.repeat) this.triggerSonarPing();
      } else if (e.code === 'KeyH') {
        if (!e.repeat) {
          this.cinemaMode = !this.cinemaMode;
          if (this.cinemaMode && document.pointerLockElement) document.exitPointerLock?.();
        }
      } else if (e.code === 'KeyO') {
        if (!e.repeat) {
          this.toggleStepRing({ fromConsole: false });
        }
      } else if (e.code === 'KeyT') {
        if (e.repeat) return;
        if (e.shiftKey) this.daw.clearPathLooper();
        else this.daw.togglePathLooper(this.cam, this.weaponMod);
      } else if (e.code === 'KeyV') {
        if (!e.repeat) {
          if (e.shiftKey) void this.toggleClipRecording();
          else void this.toggleWavRecording();
        }
      } else if (e.code === 'KeyM') {
        if (!e.repeat) {
          this.micHoldActive = true;
          void this.startMicOrb();
        }
      } else if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
        const n = this.renderer.manifest?.backgrounds?.length || 51;
        this.bgCycleIdx = (this.bgCycleIdx + (e.code === 'BracketRight' ? 1 : n - 1) + n) % n;
        this.renderer.setVisualConfig({ bgMode: this.bgCycleIdx });
      } else if (e.code === 'KeyN') {
        const n = FG_FIELD_NAMES.length;
        this.fgCycleIdx = (this.fgCycleIdx + (e.shiftKey ? n - 1 : 1) + n) % n;
        this.renderer.setVisualConfig({ fgMode: FG_FIELD_NAMES[this.fgCycleIdx] });
        this.renderer.resetSimulations();
      } else if (e.code === 'Semicolon' || e.code === 'Quote') {
        const n = this.renderer.manifest?.glitches?.length || 40;
        this.glCycleIdx = (this.glCycleIdx + (e.code === 'Quote' ? 1 : n - 1) + n) % n;
        this.renderer.setVisualConfig({ glitchMode: this.glCycleIdx });
      } else if (e.code === 'Comma' || e.code === 'Period') {
        const n = GENRE_BIN_PROJECTS.length;
        this.projCycleIdx = (this.projCycleIdx + (e.code === 'Period' ? 1 : n - 1) + n) % n;
        this.soundCfg.projectId = GENRE_BIN_PROJECTS[this.projCycleIdx].id;
        this.scene = createSceneWithOverrides(Math.floor(Math.random() * 0x10000), { projectId: this.soundCfg.projectId });
        this.currentSector.scene = this.scene;
        this.audio.sendHaecceity({ type: 'scene', seed16: this.scene.seed16 });
        this.syncTapeEverywhere({ forceAudio: true, pulse: 0.65 });
      } else if (e.code === 'KeyK') {
        this.soundCfg.kitIndex = ((this.soundCfg.kitIndex ?? -1) + 1) % 12;
        this.syncTapeEverywhere({ forceAudio: true });
      } else if (e.code === 'KeyJ') {
        this.soundCfg.kickRecipe = ((this.soundCfg.kickRecipe ?? -1) + 1) % 8;
        this.syncTapeEverywhere({ forceAudio: true });
      } else if (e.code === 'KeyB') {
        this.breakCycleIdx = (this.breakCycleIdx + 1) % HAECCEITY_BREAKS.length;
        this.syncTapeEverywhere({ forceAudio: true, pulse: 0.4 });
      } else if (e.code === 'KeyZ') {
        this.undoMutation();
      } else if (e.code === 'KeyE') {
        if (!e.repeat) {
          this.autoErode = !this.autoErode;
          this.audio.sendChamber({ type: 'erodeConfig', enabled: this.autoErode });
        }
      } else if (e.code === 'KeyG') {
        if (!e.repeat) {
          const next = this.renderer.visualCfg.glitchLayer === 'off' ? 'skybox' : 'off';
          this.renderer.setVisualConfig({ glitchLayer: next });
        }
      } else if (e.code === 'KeyR') {
        if (!e.repeat) {
          this.rerollHaecceityScene();
          this.showHudToast('RANDOMIZED WORLD & PATCH [R]');
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Digit7') this.applyPerfFx({ tapeStop: false });
      else if (e.code === 'Digit8') this.applyPerfFx({ beatRepeatDiv: 0 });
      else if (e.code === 'Digit0') this.applyPerfFx({ djFilter: 0 });
      else if (e.code === 'KeyM' && this.micHoldActive) {
        this.micHoldActive = false;
        void this.stopMicOrb();
      }
    });
  }

  releaseAnyGrabbedOrb(throwSpeed = 13.5) {
    this.hud.weapons.setSustainBeam(null);
    if (this.grabbedSampleOrb) {
      this.grabbedSampleOrb = false;
      const basis = computeCameraBasis(this.cam);
      this.sampler.orb.vel = [
        basis.forward[0] * throwSpeed,
        basis.forward[1] * throwSpeed + 2.2,
        basis.forward[2] * throwSpeed,
      ];
      this.sampler.orb.thrown = true;
      this.hud.weapons.fire('stretch', [...this.sampler.orb.pos]);
      this.audio.sendChamber({ type: 'weaponFire', weapon: 3, param: 195 });
      return true;
    }
    if (this.daw.grabbedNodeIdx >= 0) {
      const released = this.daw.releaseGrabbedNode(this.cam, throwSpeed);
      if (released) {
        const floorH = this.renderer.floorH ?? -1.5625;
        const pos = this.daw.getSoundNodeWorldPos(released.index, this.sectorOrigin, floorH);
        this.hud.weapons.fire('stretch', pos);
        this.audio.sendChamber({ type: 'weaponFire', weapon: 3, param: 195 });
      }
      return true;
    }
    return false;
  }

  onAudioWrite(ev) {
    if (!this.autoErode || !this.playing) return;
    const res = applyAudioErosion(this.tape, ev.hottestInst, ev.centroid, ev.energy);
    if (!res) return;
    this.writeInst = res.inst;
    this.writeFlash = 0.95;

    const hotRay = this.chamber.rays[ev.hottestLine];
    if (hotRay?.hit) {
      this.hud.triggerWriteRing(hotRay.pos);
      this.renderer.triggerWeaponReaction({ inst: res.inst, weaponIdx: 3, hitPos: hotRay.pos });
    }
    this.syncTapeEverywhere({ forceAudio: false, pulse: 0.45 });
  }

  updateCameraKeyboard(dt) {
    let moved = false;
    this.moveSpeed = 0;

    // Recharge kinetic dash charges smoothly (2 charges max, 1.35s per charge)
    if (this.dashCharges < 2) {
      this.dashRecharge += dt;
      if (this.dashRecharge >= 1.35) {
        this.dashRecharge = 0;
        this.dashCharges = Math.min(2, this.dashCharges + 1);
      }
    }
    this.dashFx = Math.max(0, this.dashFx - dt * 3.4);
    this.fovBoost *= Math.exp(-dt * 6.5);

    if (this.cinemaMode) {
      this.stepCinemaMode(dt);
      this.checkSectorTransition();
      const now = performance.now();
      if (now - this.lastProbeMs > 64) {
        this.lastProbeMs = now;
        this.chamber = probeAcousticChamber(this.tape, this.cam, this.sectorOrigin);
        this.coupled = this.computeBlendedCoupled();
        this.renderer.setVisual(this.coupled.frame.visual, this.coupled.x, this.coupled.y);
        this.pushAudioState(false, 0);
      }
      return;
    }

    // Poll HTML5 Gamepad seamlessly alongside keyboard/mouse
    const gp = this.midiCtrl.pollGamepad();
    if (gp.connected) {
      if (Math.abs(gp.lookX) > 0.01) { this.cam.yaw += gp.lookX * 2.4 * dt; moved = true; }
      if (Math.abs(gp.lookY) > 0.01) { this.cam.pitch = clamp(this.cam.pitch - gp.lookY * 2.0 * dt, -1.22, 1.22); moved = true; }
      if (gp.dashPressed) this.triggerDash();
      if (gp.slamPressed) this.slamQueued = true;
      if (gp.nextWeapon || gp.prevWeapon) {
        const curIdx = PATCH_TOOLS.findIndex((t) => t.id === this.activeTool);
        const nextTool = PATCH_TOOLS[(curIdx + (gp.nextWeapon ? 1 : PATCH_TOOLS.length - 1)) % PATCH_TOOLS.length];
        if (nextTool) this.selectTool(nextTool.id);
      }
      if (gp.firePressed || gp.altPressed) {
        const alt = !!gp.altPressed;
        const rect = document.getElementById('hud-canvas').getBoundingClientRect();
        const aspect = rect.width / Math.max(1, rect.height);
        const floorH = this.renderer.floorH ?? -1.5625;
        const srcHit = this.daw.pickSoundNodeAtNdc(this.cam, 0, 0, aspect, this.sectorOrigin, floorH);
        const totemHit = this.daw.pickTotemAtNdc(this.cam, 0, 0, aspect);
        const pillarHit = this.daw.pickStepPillarAtNdc(this.cam, 0, 0, aspect);
        const entHit = this.pickEnemyCenter();
        const hit = this.pickCenterCrosshair();
        if (srcHit && (!entHit || srcHit.t <= entHit.t)) this.fireWeaponAtSoundSource(srcHit, this.activeTool, { alt });
        else if (totemHit && (!entHit || totemHit.t <= entHit.t)) this.fireWeaponAtTotem(totemHit, this.activeTool, { alt });
        else if (pillarHit && (!entHit || pillarHit.t <= entHit.t)) this.fireWeaponAtStepPillar(pillarHit, this.activeTool, { alt });
        else if (entHit && (!hit.hit || entHit.t <= hit.t + 0.35)) this.fireWeaponAtEnemy(entHit, this.activeTool, { alt });
        else if (hit.hit && hit.inst >= 0) this.fireWeaponAt(hit.inst, this.activeTool, hit.pos, { alt, targetSector: hit.sector || 0 });
      }
    }

    if (this.cam.mode === 'fps') {
      const keyFwd = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0)
                   - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
      const keyStrafe = (this.keys.has('KeyD') ? 1 : 0)
                      - (this.keys.has('KeyA') ? 1 : 0);
      const fwd = clamp(keyFwd + this.touchMove.fwd + gp.fwd, -1, 1);
      const strafe = clamp(keyStrafe + this.touchMove.strafe + gp.strafe, -1, 1);
      if (this.keys.has('ArrowLeft')) { this.cam.yaw -= 1.8 * dt; moved = true; }
      if (this.keys.has('ArrowRight')) { this.cam.yaw += 1.8 * dt; moved = true; }
      const jump = this.keys.has('Space') || this.touchMove.jump || gp.jump;
      const jumpPressed = (jump && !this.jumpWasDown) || gp.jumpPressed;
      this.jumpWasDown = jump;
      const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      const fly = (this.keys.has('KeyU') ? 1 : 0) - (this.keys.has('KeyQ') ? 1 : 0);
      const slam = this.slamQueued;
      this.slamQueued = false;

      const prevX = this.cam.pos[0], prevY = this.cam.pos[1], prevZ = this.cam.pos[2];
      const phys = stepFpsPlayer(
        this.tape, this.cam,
        { fwd, strafe, jump, jumpPressed, sprint, fly, slam },
        dt, this.sectorOrigin, this.getNeighborRef()
      );
      const horizDist = Math.hypot(this.cam.pos[0] - prevX, this.cam.pos[2] - prevZ);
      const stepDist = Math.hypot(horizDist, this.cam.pos[1] - prevY);
      this.moveSpeed = stepDist / Math.max(0.004, dt);

      if (phys.wallBounced || phys.doubleJumped) {
        this.fovBoost = Math.max(this.fovBoost, 0.12);
        this.audio.sendChamber({ type: 'combatEvent', kind: 7, pan: 0 });
        this.audio.sendHaecceity({ type: 'trigDrum', slot: phys.wallBounced ? 5 : 4, vel: 0.88 });
      }
      if (phys.slammed) {
        const slamRes = this.entities.triggerPlayerSlam(this.cam.pos[0], this.cam.pos[2], this.renderer.floorH ?? -1.5625);
        this.fovBoost = Math.max(this.fovBoost, 0.20);
        this.audio.sendChamber({ type: 'combatEvent', kind: 8, pan: 0 });
        this.audio.sendHaecceity({ type: 'trigKick', vel: 1.25 });
        this.renderer.setSector(this.sectorOrigin, this.worldSeed, 0.72);
        if (slamRes.hits > 0) {
          this.hud.triggerCritFlash();
          this.coupled = this.computeBlendedCoupled();
          this.pushAudioState(true, 1.0);
        }
      }

      if (phys.grounded && horizDist > 0.001) {
        this.walkDistAccum += horizDist;
        const stride = sprint ? 0.85 : 1.05;
        if (this.walkDistAccum >= stride) {
          this.walkDistAccum -= stride;
          this.footSide = -this.footSide;
          if (this.audioConfigured && this.playing) {
            this.audio.sendChamber({ type: 'footstep', mat: phys.footMat, side: this.footSide, sprint });
          }
        }
      }
      if (stepDist > 0.001) moved = true;

      this.checkSectorTransition();
    } else {
      const speed = 0.045;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) {
        this.cam.dist = clamp(this.cam.dist - speed * 1.4, 1.8, 12.5); moved = true;
      }
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) {
        this.cam.dist = clamp(this.cam.dist + speed * 1.4, 1.8, 12.5); moved = true;
      }
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) {
        this.cam.yaw -= 0.025; moved = true;
      }
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) {
        this.cam.yaw += 0.025; moved = true;
      }
    }

    if (moved) {
      const now = performance.now();
      if (now - this.lastProbeMs > 36) {
        this.lastProbeMs = now;
        this.chamber = probeAcousticChamber(this.tape, this.cam, this.sectorOrigin);
        this.coupled = this.computeBlendedCoupled();
        this.renderer.setVisual(this.coupled.frame.visual, this.coupled.x, this.coupled.y);
        this.pushAudioState(false, 0);
        if (this.cam.mode === 'fps' && this.pointerLocked) this.pickCenterCrosshair();
      }
    }
  }

  startLoop() {
    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.004, (now - this.lastFrameMs) / 1000));
      this.lastFrameMs = now;

      if (this.weaponMod.xorSurge > 0.005) {
        this.weaponMod.xorSurge = Math.max(0, this.weaponMod.xorSurge - dt * 0.36);
      }

      // Optional 4-bar Auto-LFO breathing on Dual-Chamber A/B Morph Crossfader
      if (this.morphLfo && this.daw.morph.active && this.playing) {
        const bpm = this.coupled.frame.bpm || 140;
        const barSec = (60 / bpm) * 4;
        this.morphLfoPhase = (this.morphLfoPhase + dt / (barSec * 4)) % 1;
        const mixVal = 0.5 - 0.5 * Math.cos(this.morphLfoPhase * Math.PI * 2);
        this.applyMorphMix(mixVal);
      }

      this.updateHoldBeam(dt);
      this.updateCameraKeyboard(dt);

      // Update SDF Enemies, Jump Pads, Shockwaves, Bosses, Portals & 3D Spatial Audio Cues
      const entTick = this.entities.update(dt, now * 0.001, this.cam, {
        kickEnv: this.renderer.state?.kickEnv || 0,
        floorH: this.renderer.floorH ?? -1.5625,
        tape: this.tape,
        onWormErode: (worm, res) => {
          this.writeInst = res.inst;
          this.writeFlash = 0.85;
          this.renderer.setTape(this.tape);
          this.renderer.triggerWeaponReaction({ inst: res.inst, weaponIdx: 5, hitPos: [worm.x, worm.y, worm.z] });
        },
        onJumpPad: () => {
          this.fovBoost = Math.max(this.fovBoost, 0.16);
          this.audio.sendChamber({ type: 'combatEvent', kind: 1, pan: 0 });
          this.audio.sendHaecceity({ type: 'trigDrum', slot: 4, vel: 0.92 });
        },
        onShockwaveFire: () => {
          this.audio.sendChamber({ type: 'combatEvent', kind: 2, pan: 0 });
          this.audio.sendHaecceity({ type: 'trigKick', vel: 1.12 });
        },
        onPlayerHit: () => {
          this.audio.sendChamber({ type: 'combatEvent', kind: 5, pan: 0 });
          this.weaponMod.xorSurge = Math.max(this.weaponMod.xorSurge, 0.72);
        },
        onPortalWarp: (portal) => this.warpViaPortal(portal),
      });
      this.renderer.setWorldEntities(
        this.entities.entPosR,
        this.entities.entMeta,
        this.entities.padPos,
        this.entities.shockwaveVec,
        this.entities.beaconVec,
        this.entities.portalVec
      );

      // Update Studio DAW clock, Bar-Quantized Scene Banks, Amen Burst, 3D Step Ring, Path Looper & Totems
      const dawTick = this.daw.update(dt, this.playing, this.cam, this.weaponMod, {
        onBarQuantizedScene: (_slot, restored) => this.applyRestoredScene(restored),
        onAmenBurstChange: (ev, ab) => this.handleAmenBurstChange(ev, ab),
      });
      if (dawTick.playbackSample) {
        Object.assign(this.weaponMod, dawTick.playbackSample.weaponMod);
      }

      if (dawTick.stepChanged) {
        this.onDawStepTick(dawTick.currentStep);
      }

      // Black-Hole Freeze/Implosion Grenade envelope -> snaps bone-dry back onto the beat!
      if (this.blackHoleTimer > 0) {
        this.blackHoleTimer = Math.max(0, this.blackHoleTimer - dt);
        const prog = 1.0 - (this.blackHoleTimer / Math.max(0.2, this.blackHoleTotal));
        const dive = -0.82 * Math.sin(prog * Math.PI);
        if (this.blackHoleTimer > 0) {
          this.applyPerfFx({ freeze: true, djFilter: dive });
        } else {
          this.applyPerfFx({ freeze: false, djFilter: 0 });
          this.entities.screenShake = Math.max(this.entities.screenShake, 0.72);
          this.audio.sendHaecceity({ type: 'trigKick', vel: 1.32 });
          this.audio.sendHaecceity({ type: 'trigDrum', slot: 1, vel: 1.08 });
          this.audio.sendChamber({ type: 'combatEvent', kind: 8, pan: 0 });
        }
      }

      // Gravity-Grab & Thrown Sound Orb physics + Doppler shift + Wall-Impact bursts!
      const floorH = this.renderer.floorH ?? -1.5625;
      const nodePhys = this.daw.stepSoundNodePhysics(dt, this.cam, this.tape, this.sectorOrigin, floorH, {
        onImpact: ({ source, pos }) => {
          this.entities.screenShake = Math.max(this.entities.screenShake, 0.52);
          this.hud.weapons.fire('xor', pos);
          this.weaponMod.xorSurge = Math.max(this.weaponMod.xorSurge, 0.92);
          this.audio.sendHaecceity({ type: 'trigKick', vel: 1.12 });
          this.audio.sendHaecceity({ type: 'trigDrum', slot: 1, vel: 0.98 });
          this.audio.sendChamber({ type: 'combatEvent', kind: 8, pan: 0 });
          this.showHudToast(`${source.label} ORB IMPACT — BITCRUSH BURST!`, 1200);
        },
      });
      if (this.daw.grabbedNodeIdx >= 0) {
        const gpPos = this.daw.getSoundNodeWorldPos(this.daw.grabbedNodeIdx, this.sectorOrigin, floorH);
        this.hud.weapons.setSustainBeam({ toolId: 'stretch', target3D: gpPos, alt: false, progress: 0.72 });
      }
      if (Math.abs(nodePhys.maxDoppler) > 0.06) {
        this.weaponMod.stretchBias = clamp(nodePhys.maxDoppler, -1.0, 1.0);
      }
      this.stepSampleOrbPhysics(dt);

      // Pack 6 Visible 3D Sound Source Beacons with live audio peak levels from worklet telemetry
      const rs = this.renderer.state || {};
      const fxWet = Math.max(this.coupled.frame.glitch?.wet || 0, this.coupled.frame.chopScrew?.wet || 0);
      const peaks = {
        kick: clamp((rs.peakKick || rs.kickEnv || 0) * 1.25, 0, 1.2),
        drum: clamp((rs.peakDrum || 0) * 1.25, 0, 1.2),
        idm: clamp((rs.peakIdm || 0) * 1.25, 0, 1.2),
        unstable: clamp((rs.peakUnstable || 0) * 1.35, 0, 1.2),
        fx: clamp(fxWet * (0.45 + (rs.peakMaster || 0) * 0.85), 0, 1.2),
        chamber: clamp((rs.chamberEnv || 0) * 1.15, 0, 1.2),
      };
      this.daw.packSoundNodes(this.sectorOrigin, floorH, peaks);

      this.renderer.setDawVisuals(
        this.daw.stepRingOriginVec,
        this.daw.stepRingMetaVec,
        this.daw.stepHeightsArr,
        this.daw.pathOrbVec,
        this.daw.pathNodesArr,
        this.daw.totemPosTypeArr,
        this.daw.totemMetaArr,
        this.daw.soundNodesPosArr,
        this.daw.soundNodesStateArr
      );

      // Build 3D-projected diegetic sound markers for every active sound source + placed totem
      const soundMarkers = [];
      if (this.daw.showSoundNodes) {
        const anySolo = Object.values(this.daw.mixer).some((ch) => ch.solo);
        for (let i = 0; i < SOUND_SOURCES.length; i++) {
          const src = SOUND_SOURCES[i];
          const ch = this.daw.mixer[src.id];
          const muted = ch ? (ch.mute || (anySolo && !ch.solo)) : false;
          const hovered = this.daw.hoveredSourceId === src.id;
          const ab = this.daw.amenBurst;
          const isAmenTarget = ab && ab.state !== 'idle' && ab.targetKind === 'soundSource' && ab.targetId === src.id;
          soundMarkers.push({
            id: src.id,
            label: isAmenTarget ? (ab.state === 'active' ? `AMEN -> ${src.label}` : `NEXT BEAT -> ${src.label}`) : src.label,
            color: isAmenTarget ? '#ff8b36' : src.color,
            pos: this.daw.getSoundNodeWorldPos(i, this.sectorOrigin, floorH),
            peak: isAmenTarget && ab.state === 'active' ? Math.max(0.85, peaks.drum || 0) : (muted ? 0 : (peaks[src.id] || 0)),
            muted: isAmenTarget ? false : muted,
            solo: !!ch?.solo,
            hovered: hovered || isAmenTarget,
            summary: isAmenTarget ? (ab.fragment?.name || 'AMEN BREAK') : (hovered ? this.daw.getSoundSourceSummary(src.id, this.coupled.frame) : ''),
          });
        }
        for (let ti = 0; ti < this.daw.totems.length; ti++) {
          const tm = this.daw.totems[ti];
          soundMarkers.push({
            id: `totem-${ti}`,
            label: `T${ti + 1} ${TOTEM_NAMES[tm.type]?.split(' ')[0] || 'TOTEM'}`,
            color: '#62f7c8',
            pos: [tm.x, tm.y, tm.z],
            peak: this.playing ? (0.45 + 0.4 * Math.sin(this.daw.getBeatPhase() * Math.PI * 2)) : 0.1,
            muted: false,
            solo: false,
            hovered: false,
            summary: '',
          });
        }
        if (this.sampler.active && this.sampler.orb.active) {
          soundMarkers.push({
            id: 'live-sample-orb',
            label: this.sampler.label || 'SAMPLE ORB',
            color: '#a8ff3e',
            pos: [...this.sampler.orb.pos],
            peak: this.sampler.muted ? 0 : Math.max(0.25, this.sampler.peakLevel),
            muted: this.sampler.muted,
            solo: false,
            hovered: this.grabbedSampleOrb || this.sampler.orb.thrown,
            summary: this.grabbedSampleOrb ? 'RELEASE TO THROW' : '16-SLICE · [2] SHOTGUN · [3] GRAB',
          });
        }
      }

      const beatPhase = this.daw.getBeatPhase();
      this.renderer.setAtmosphere({
        beatPhase,
        comboNorm: clamp((this.entities.combo || 0) / 12, 0, 1),
        dashFx: this.dashFx,
        freezeFx: this.daw.perfFx.freeze ? 1.0 : 0.0,
        screenShake: this.entities.screenShake || 0,
        fovBoost: this.fovBoost,
      });

      this.hud.setState({
        beatPhase,
        onBeatNow: this.playing && this.daw.isOnBeatWindow(0.22),
        combo: this.entities.combo || 0,
        dashCharges: this.dashCharges,
        cinemaMode: this.cinemaMode,
        soundMarkers,
      });

      if ((this.recorder.recording || this.clipRecorder.recording || this.sampler.micRecording) && now - this.lastRecHudSyncMs >= 80) {
        this.lastRecHudSyncMs = now;
        this.updateRecHud();
      }

      if (this.dawConsole?.isOpen && now - this.lastDawUiSyncMs >= 50) {
        this.lastDawUiSyncMs = now;
        const rayInstSet = new Set();
        if (this.chamber?.rays) {
          for (const r of this.chamber.rays) {
            if (r.hit && r.inst >= 0) rayInstSet.add(r.inst);
          }
        }
        this.dawConsole.sync({
          daw: this.daw,
          playing: this.playing,
          breakCycleIdx: this.breakCycleIdx,
          kitIndex: this.coupled.frame.kitIndex ?? 0,
          recording: this.recorder.recording,
          recSec: this.recorder.getDurationSec(),
          clipRecording: this.clipRecorder.recording,
          clipSec: this.clipRecorder.getDurationSec(),
          micRecording: this.sampler.micRecording,
          sampleActive: this.sampler.active,
          recStems: this.recStems,
          breakName: this.coupled.frame.breakName || 'AUTO',
          qualityMode: this.renderer.qualityMode,
          tape: this.tape,
          hoverInst: this.hoverHit?.hit ? this.hoverHit.inst : -1,
          writeInst: this.writeFlash > 0.15 ? this.writeInst : -1,
          rayInstSet,
          cinemaMode: this.cinemaMode,
          cinemaMutate: this.cinemaMutate,
          morphLfo: this.morphLfo,
          midiCtrl: this.midiCtrl,
          frame: this.coupled.frame,
          autoErode: this.autoErode,
        });
      }
      if (this.playing && now - this.lastEntityAudioMs >= 50) {
        this.lastEntityAudioMs = now;
        this.audio.sendChamber({ type: 'enemyCues', cues: entTick.spatialCues });
        if (this.daw.totems.length > 0) {
          this.audio.sendChamber({ type: 'totems', totems: this.daw.getTotemAudioCues(this.cam) });
        }
      }
      if (this.playing && (entTick.combatState.hasEnemies || entTick.combatState.overclock > 0.05 || this.daw.pathLooper.mode === 'playing') && now - this.lastCombatSyncMs >= 160) {
        this.lastCombatSyncMs = now;
        this.coupled = this.computeBlendedCoupled();
        this.pushAudioState(false, 0);
      }

      const activeHover = this.hoverHit?.hit ? this.hoverHit.inst : -1;
      this.renderer.setHighlights({
        hoverInst: activeHover,
        writeInst: this.writeInst,
        writeFlash: this.writeFlash,
        driftInst: -1,
      });
      this.writeFlash *= 0.89;

      const { weaponState, beamState } = this.hud.stepWeaponsAndGetUniforms(this.cam, this.tape, dt, {
        moveSpeed: this.moveSpeed,
        velY: this.cam.velY || 0,
      });
      this.renderer.setWeaponRenderState(weaponState, beamState);
      this.renderer.render(this.cam);
      this.hud.render(this.cam);
      if (this.clipRecorder.recording) {
        this.clipRecorder.captureFrame(
          document.getElementById('gl-canvas'),
          document.getElementById('hud-canvas')
        );
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new HaecceitySdfApp();
});
