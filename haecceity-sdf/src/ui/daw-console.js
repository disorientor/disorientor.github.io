/**
 * Hidden Tab-Toggleable Studio DAW + Sound Source Inspector + SDF-VM Live-Coder (`daw-console.js`)
 *
 * Strictly zero pixels on screen until `Tab` (or `Enter` while aiming at a 3D Sound Source) is pressed.
 * Four compact studio tabs:
 *  1. STUDIO DAW: Transport, Track Lock, BPM Lock, Performance FX, 6-Channel Stem Mixer,
 *                 Full 9-Lane x 16-Step Velocity Sequencer (Off/Ghost/Mid/Accent + Euclidean + Shift),
 *                 8 Quantized Scene Banks, Spatial 3D DAW & 3D Sound Node toggle.
 *  2. INSPECTOR: Deep precision Channel Strip for every individual sound source in the world
 *                (KICK, BREAK, IDM, SYNTH, FX, ROOM & 3D TOTEMS) with musical note readouts & audition.
 *  3. VM // HEX: Live 32-instruction 128-byte SDF-VM bytecode disassembler & live-coder.
 *  4. MORPH // AUTO: Dual-Chamber A/B Morph Crossfader, Autonomous Cinema Mode, WebMIDI & JSON Set I/O.
 */

import { HAECCEITY_BREAKS } from '../audio/haecceity-breaks.js';
import {
  PATTERN_LANES,
  SCENE_SLOTS,
  SOUND_SOURCES,
  STEP_COUNT,
  TOTEM_NAMES,
  hzToMidi,
  midiToName,
} from '../daw/daw-engine.js';
import {
  ARTIFACT_MODELS,
  CHAMBER_PRESETS,
  DRUM_KIT_NAMES,
  DSP_ROUTINGS,
  GLITCH_FX_MODELS,
  IDM_MODEL_NAMES,
  INST_COUNT,
  KICK_RECIPE_NAMES,
  OPCODE_META,
  PSYCHO_MODELS,
  disassembleInstruction,
  hex2,
} from '../sdf/sdf-vm.js';

const EUC_PRESETS = [4, 5, 7, 9, 11, 3];

export class DawConsoleUI {
  constructor(rootEl, callbacks) {
    this.root = rootEl;
    this.cb = callbacks || {};
    this.isOpen = false;
    this.activeTab = 'studio'; // 'studio' | 'inspector' | 'vm' | 'morph'
    this.activeSourceId = 'kick';
    this.saveMode = false;
    this.cellEls = {};
    this.eucIdx = {};
    this.sceneBtns = [];
    this.stemEls = {};
    this.srcTabBtns = {};
    this.inspCtrl = {};
    this.vmRows = [];
    this.statusFlashTimer = null;
    this.seqDrag = null;

    if (this.root) this.buildDom();
  }

  buildDom() {
    this.root.innerHTML = '';
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.addEventListener('click', (e) => e.stopPropagation());
    this.root.addEventListener('wheel', (e) => e.stopPropagation());
    this.root.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
        if (e.code !== 'Tab' && e.code !== 'Escape') e.stopPropagation();
      }
    });

    const panel = document.createElement('div');
    panel.className = 'daw-panel';

    // =========================================================================
    // HEADER TABS + QUICK ACTIONS
    // =========================================================================
    const headBar = document.createElement('div');
    headBar.className = 'daw-bar daw-tabs-bar';

    this.tabBtns = {};
    for (const [id, label] of [
      ['studio', '01 STUDIO'],
      ['inspector', '02 INSPECTOR'],
      ['vm', '03 VM // HEX'],
      ['morph', '04 MORPH'],
    ]) {
      const b = this.makeBtn(label, () => this.setTab(id), 'daw-tab-btn');
      this.tabBtns[id] = b;
      headBar.appendChild(b);
    }

    this.statusLbl = document.createElement('span');
    this.statusLbl.className = 'daw-status-lbl';
    this.statusLbl.textContent = 'READY';

    this.lockTrackBtn = this.makeBtn('TRACK:FREE', () => {
      this.cb.onToggleCompositionLock?.();
    });
    this.lockTrackBtn.title = 'Lock current sound & groove while moving across sectors';
    this.qualBtn = this.makeBtn('GFX:AUTO', () => this.cb.onCycleQuality?.());
    this.shareBtn = this.makeBtn('SHARE URL', () => {
      const ok = this.cb.onCopyShareUrl?.();
      this.flashStatus(ok ? 'PATCH URL COPIED' : 'URL UPDATED');
    });

    const socials = document.createElement('div');
    socials.className = 'daw-socials';
    socials.setAttribute('aria-label', 'Disorientor social links');
    for (const [label, href, title] of [
      ['X', 'https://x.com/disorientor', 'X (@disorientor)'],
      ['TT', 'https://www.tiktok.com/@disorientor', 'TikTok (@disorientor)'],
      ['YT', 'https://www.youtube.com/@disorientor_environments', 'YouTube (@disorientor_environments)'],
      ['BC', 'https://disorientor.bandcamp.com', 'Bandcamp (disorientor)'],
    ]) {
      const a = document.createElement('a');
      a.className = 'daw-social-link';
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = label;
      a.title = title;
      socials.appendChild(a);
    }

    this.closeBtn = this.makeBtn('CLOSE [TAB]', () => this.setOpen(false));

    headBar.append(this.statusLbl, socials, this.lockTrackBtn, this.qualBtn, this.shareBtn, this.closeBtn);
    panel.appendChild(headBar);

    // =========================================================================
    // VIEW 1: STUDIO DAW
    // =========================================================================
    this.studioView = document.createElement('div');
    this.studioView.className = 'daw-view';

    const topBar = document.createElement('div');
    topBar.className = 'daw-bar';
    this.playBtn = this.makeBtn('PLAY', () => this.cb.onTogglePlay?.());
    this.bpmLockBtn = this.makeBtn('BPM:FREE', () => this.cb.onToggleBpmLock?.());
    this.bpmLockBtn.title = 'Pin or unpin BPM across sectors';
    this.bpmDownBtn = this.makeBtn('-', () => this.cb.onNudgeBpm?.(-4));
    this.bpmUpBtn = this.makeBtn('+', () => this.cb.onNudgeBpm?.(4));
    this.tapBtn = this.makeBtn('TAP', () => this.cb.onTapTempo?.());
    this.breakBtn = this.makeBtn('BRK:AUTO', () => this.cb.onCycleBreak?.());
    this.kitBtn = this.makeBtn('KIT:AUTO', () => this.cb.onCycleKit?.());
    this.recBtn = this.makeBtn('', () => this.cb.onToggleRec?.(), 'daw-btn-rec');
    this.recDotEl = document.createElement('span');
    this.recDotEl.className = 'rec-dot';
    this.recDotEl.setAttribute('aria-hidden', 'true');
    this.recLblEl = document.createElement('span');
    this.recLblEl.textContent = 'REC WAV [V]';
    this.recBtn.append(this.recDotEl, this.recLblEl);
    this.clipRecBtn = this.makeBtn('REC CLIP', () => this.cb.onToggleClipRec?.());
    this.clipRecBtn.title = 'Record 15s synced video + audio clip [Shift+V]';
    this.micOrbBtn = this.makeBtn('MIC ORB [M]', () => this.cb.onToggleMicOrb?.());
    this.micOrbBtn.title = 'Record mic into 3D shootable orb (or drag-drop .wav/.mp3)';
    this.stemsRecBtn = this.makeBtn('MODE:MIX', () => this.cb.onToggleRecStems?.());
    this.saveSetBtn = this.makeBtn('SAVE SET', () => {
      this.cb.onSaveSet?.();
      this.flashStatus('STUDIO SET SAVED');
    });
    topBar.append(
      this.playBtn, this.bpmLockBtn, this.bpmDownBtn, this.bpmUpBtn,
      this.tapBtn, this.breakBtn, this.kitBtn, this.recBtn, this.clipRecBtn, this.micOrbBtn, this.stemsRecBtn, this.saveSetBtn
    );
    this.studioView.appendChild(topBar);

    // Performance FX Deck
    const perfBox = document.createElement('div');
    perfBox.className = 'daw-section daw-perf-bar';
    const perfRow = document.createElement('div');
    perfRow.className = 'daw-bar';
    const perfTitle = document.createElement('span');
    perfTitle.className = 'daw-sec-title';
    perfTitle.textContent = 'PERF FX';

    this.tapeStopBtn = this.makeHoldBtn('TAPE STOP [7]',
      () => this.cb.onPerfFx?.({ tapeStop: true }),
      () => this.cb.onPerfFx?.({ tapeStop: false })
    );
    this.rep8Btn = this.makeHoldBtn('REP 1/8',
      () => this.cb.onPerfFx?.({ beatRepeatDiv: 8 }),
      () => this.cb.onPerfFx?.({ beatRepeatDiv: 0 })
    );
    this.rep16Btn = this.makeHoldBtn('REP 1/16 [8]',
      () => this.cb.onPerfFx?.({ beatRepeatDiv: 16 }),
      () => this.cb.onPerfFx?.({ beatRepeatDiv: 0 })
    );
    this.rep32Btn = this.makeHoldBtn('REP 1/32',
      () => this.cb.onPerfFx?.({ beatRepeatDiv: 32 }),
      () => this.cb.onPerfFx?.({ beatRepeatDiv: 0 })
    );
    this.freezeBtn = this.makeBtn('FREEZE [9]', () => this.cb.onToggleFreeze?.());

    const filtLbl = document.createElement('span');
    filtLbl.className = 'daw-stem-lbl';
    filtLbl.textContent = 'DJ FLT';
    this.djFilterSlider = document.createElement('input');
    this.djFilterSlider.type = 'range';
    this.djFilterSlider.min = '-1';
    this.djFilterSlider.max = '1';
    this.djFilterSlider.step = '0.02';
    this.djFilterSlider.value = '0';
    this.djFilterSlider.className = 'daw-slider daw-filter-slider';
    this.djFilterSlider.addEventListener('input', () => {
      this.cb.onPerfFx?.({ djFilter: parseFloat(this.djFilterSlider.value) });
    });
    const filtZeroBtn = this.makeBtn('0', () => {
      this.djFilterSlider.value = '0';
      this.cb.onPerfFx?.({ djFilter: 0 });
    }, 'daw-mini');

    perfRow.append(
      perfTitle, this.tapeStopBtn, this.rep8Btn, this.rep16Btn, this.rep32Btn,
      this.freezeBtn, filtLbl, this.djFilterSlider, filtZeroBtn
    );
    perfBox.appendChild(perfRow);
    this.studioView.appendChild(perfBox);

    // Middle Row: 6-Channel Independent Stem Mixer + Full 9x16 Velocity Step Sequencer
    const midRow = document.createElement('div');
    midRow.className = 'daw-mid';

    const mixBox = document.createElement('div');
    mixBox.className = 'daw-section daw-mixer';
    const mixTitle = document.createElement('div');
    mixTitle.className = 'daw-sec-title';
    mixTitle.textContent = '6-CH MIXER (CLICK TO EDIT)';
    mixBox.appendChild(mixTitle);

    for (const src of SOUND_SOURCES) {
      const row = document.createElement('div');
      row.className = 'daw-stem-row';

      const lblBtn = document.createElement('button');
      lblBtn.type = 'button';
      lblBtn.className = 'daw-stem-link';
      lblBtn.style.color = src.color;
      lblBtn.textContent = src.label;
      lblBtn.title = `Open ${src.label} Inspector`;
      lblBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        lblBtn.blur();
        this.openInspectorFor(src.id);
      });

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '0';
      slider.max = '1.15';
      slider.step = '0.02';
      slider.value = '0.6';
      slider.className = 'daw-slider';
      slider.addEventListener('input', () => {
        this.cb.onStemGain?.(src.id, parseFloat(slider.value));
      });

      const muteBtn = this.makeBtn('M', () => this.cb.onStemMute?.(src.id), 'daw-mini');
      const soloBtn = this.makeBtn('S', () => this.cb.onStemSolo?.(src.id), 'daw-mini');

      row.append(lblBtn, slider, muteBtn, soloBtn);
      mixBox.appendChild(row);
      this.stemEls[src.id] = { lblBtn, slider, muteBtn, soloBtn };
    }
    midRow.appendChild(mixBox);

    // 9x16 Velocity Step Sequencer (LMB cycles Ghost/Mid/Accent, RMB clears)
    const seqBox = document.createElement('div');
    seqBox.className = 'daw-section daw-seq';
    const seqHead = document.createElement('div');
    seqHead.className = 'daw-sec-head';
    const seqTitle = document.createElement('span');
    seqTitle.className = 'daw-sec-title';
    seqTitle.textContent = '9-LANE SEQUENCER (CLICK/DRAG:PAINT · SHIFT:VEL · RMB:ERASE · E:EUCLID)';
    const clrAllBtn = this.makeBtn('CLEAR ALL', () => this.cb.onClearAllLanes?.(), 'daw-mini');
    const rstSeqBtn = this.makeBtn('AUTO GROOVE', () => this.cb.onClearSteps?.(), 'daw-mini');
    const seqBtns = document.createElement('div');
    seqBtns.className = 'daw-bar';
    seqBtns.append(clrAllBtn, rstSeqBtn);
    seqHead.append(seqTitle, seqBtns);
    seqBox.appendChild(seqHead);

    const endSeqDrag = () => { this.seqDrag = null; };
    window.addEventListener('pointerup', endSeqDrag);
    window.addEventListener('pointercancel', endSeqDrag);
    window.addEventListener('blur', endSeqDrag);

    const paintCell = (laneId, stepIdx, paintOn) => {
      const val = paintOn ? (laneId === 'kick' ? 2 : 0.92) : 0;
      this.cb.onSetStepCell?.(laneId, stepIdx, val);
    };

    for (const lane of PATTERN_LANES) {
      const row = document.createElement('div');
      row.className = 'daw-step-row daw-step-row-9';
      const lbl = document.createElement('span');
      lbl.className = 'daw-lane-lbl';
      lbl.textContent = lane.label;
      row.appendChild(lbl);

      this.cellEls[lane.id] = [];
      this.eucIdx[lane.id] = 0;
      for (let s = 0; s < STEP_COUNT; s++) {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'daw-cell' + ((s % 4 === 0) ? ' is-beat' : '');
        cell.dataset.laneId = lane.id;
        cell.dataset.stepIdx = String(s);
        cell.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          cell.blur();
          if (e.button === 2) {
            this.seqDrag = { paintOn: false, painted: new Set([`${lane.id}:${s}`]) };
            paintCell(lane.id, s, false);
            return;
          }
          if (e.button !== 0) return;
          if (e.shiftKey) {
            this.cb.onCycleStepVel?.(lane.id, s);
            return;
          }
          const isOn = cell.classList.contains('is-ghost')
            || cell.classList.contains('is-active')
            || cell.classList.contains('is-accent');
          const paintOn = !isOn;
          this.seqDrag = { paintOn, painted: new Set([`${lane.id}:${s}`]) };
          paintCell(lane.id, s, paintOn);
        });
        cell.addEventListener('pointerenter', () => {
          if (!this.seqDrag) return;
          const key = `${lane.id}:${s}`;
          if (this.seqDrag.painted.has(key)) return;
          this.seqDrag.painted.add(key);
          paintCell(lane.id, s, this.seqDrag.paintOn);
        });
        cell.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
        });
        row.appendChild(cell);
        this.cellEls[lane.id].push(cell);
      }

      // Per-lane Euclidean + Shift + Clear mini buttons
      const eucBtn = this.makeBtn('E', () => {
        const hits = EUC_PRESETS[this.eucIdx[lane.id] % EUC_PRESETS.length];
        this.eucIdx[lane.id]++;
        this.cb.onEuclideanLane?.(lane.id, hits);
        this.flashStatus(`${lane.label} EUCLID ${hits}/16`);
      }, 'daw-tiny');
      const shL = this.makeBtn('<', () => this.cb.onShiftLane?.(lane.id, -1), 'daw-tiny');
      const shR = this.makeBtn('>', () => this.cb.onShiftLane?.(lane.id, 1), 'daw-tiny');
      const clrL = this.makeBtn('×', () => this.cb.onClearLane?.(lane.id), 'daw-tiny');
      row.append(eucBtn, shL, shR, clrL);

      seqBox.appendChild(row);
    }
    midRow.appendChild(seqBox);
    this.studioView.appendChild(midRow);

    // Bottom Row: 8 Quantized Scene Banks + Spatial 3D DAW
    const botRow = document.createElement('div');
    botRow.className = 'daw-bot';

    const sceneBox = document.createElement('div');
    sceneBox.className = 'daw-section daw-scenes';
    const sceneHead = document.createElement('div');
    sceneHead.className = 'daw-sec-head';
    const sceneTitle = document.createElement('span');
    sceneTitle.className = 'daw-sec-title';
    sceneTitle.textContent = 'QUANTIZED SCENE BANKS [SHIFT+1..8]';
    this.saveModeBtn = this.makeBtn('SAVE MODE', () => {
      this.saveMode = !this.saveMode;
      this.saveModeBtn.classList.toggle('is-warn', this.saveMode);
    }, 'daw-mini');
    sceneHead.append(sceneTitle, this.saveModeBtn);
    sceneBox.appendChild(sceneHead);

    const pads = document.createElement('div');
    pads.className = 'daw-scene-pads';
    for (let i = 0; i < SCENE_SLOTS; i++) {
      const pad = this.makeBtn(`S${i + 1}`, (e) => {
        const forceSave = this.saveMode || e.shiftKey;
        this.cb.onScenePad?.(i, forceSave);
        if (this.saveMode) {
          this.saveMode = false;
          this.saveModeBtn.classList.remove('is-warn');
        }
      }, 'daw-scene-btn');
      pads.appendChild(pad);
      this.sceneBtns.push(pad);
    }
    sceneBox.appendChild(pads);
    botRow.appendChild(sceneBox);

    const spatialBox = document.createElement('div');
    spatialBox.className = 'daw-section daw-spatial';
    const spTitle = document.createElement('div');
    spTitle.className = 'daw-sec-title';
    spTitle.textContent = 'SPATIAL 3D DAW';
    spatialBox.appendChild(spTitle);

    const spBtns = document.createElement('div');
    spBtns.className = 'daw-spatial-btns';
    this.nodesVisBtn = this.makeBtn('3D NODES', () => this.cb.onToggleSoundNodes?.());
    this.stepRingBtn = this.makeBtn('STEP RING [O]', () => this.cb.onToggleStepRing?.());
    this.pathBtn = this.makeBtn('PATH [T]', () => this.cb.onTogglePath?.());
    this.clrPathBtn = this.makeBtn('CLR PATH', () => this.cb.onClearPath?.());
    this.totemBtn = this.makeBtn('TOTEM [Y]', () => this.cb.onDropTotem?.());
    this.clrTotemBtn = this.makeBtn('CLR TTM', () => this.cb.onClearTotems?.());
    this.sonarBtn = this.makeBtn('SONAR [I]', () => this.cb.onTriggerSonar?.());
    this.portalBtn = this.makeBtn('PORTAL', () => this.cb.onSpawnPortal?.());
    spBtns.append(this.nodesVisBtn, this.stepRingBtn, this.pathBtn, this.clrPathBtn, this.totemBtn, this.clrTotemBtn, this.sonarBtn, this.portalBtn);
    spatialBox.appendChild(spBtns);
    botRow.appendChild(spatialBox);
    this.studioView.appendChild(botRow);

    // =========================================================================
    // VIEW 2: DEEP SOUND SOURCE INSPECTOR (CHANNEL STRIP PER 3D AUDIO ENGINE)
    // =========================================================================
    this.inspectorView = document.createElement('div');
    this.inspectorView.className = 'daw-view';

    const srcBar = document.createElement('div');
    srcBar.className = 'daw-bar';
    for (const src of SOUND_SOURCES) {
      const b = this.makeBtn(src.label, () => this.selectInspectorSource(src.id));
      b.style.borderBottom = `2px solid ${src.color}`;
      this.srcTabBtns[src.id] = b;
      srcBar.appendChild(b);
    }
    this.inspResetBtn = this.makeBtn('RESET TO AUTO', () => {
      this.cb.onResetSourceOverrides?.(this.activeSourceId);
      this.flashStatus(`${this.activeSourceId.toUpperCase()} RESET`);
    }, 'daw-mini');
    this.inspAuditionBtn = this.makeBtn('AUDITION', () => {
      this.cb.onAuditionSource?.(this.activeSourceId);
    }, 'daw-mini');
    srcBar.append(this.inspResetBtn, this.inspAuditionBtn);
    this.inspectorView.appendChild(srcBar);

    this.inspBody = document.createElement('div');
    this.inspBody.className = 'daw-section daw-insp-body';
    this.buildInspectorPanes();
    this.inspectorView.appendChild(this.inspBody);

    // =========================================================================
    // VIEW 3: VM // HEX LIVE-CODER (32 INSTRUCTIONS x 4 BYTES)
    // =========================================================================
    this.vmView = document.createElement('div');
    this.vmView.className = 'daw-view';

    const vmBar = document.createElement('div');
    vmBar.className = 'daw-bar';
    for (let p = 0; p < CHAMBER_PRESETS.length; p++) {
      vmBar.appendChild(this.makeBtn(`P${p + 1}`, () => {
        this.cb.onLoadPreset?.(p);
        this.flashStatus(`LOADED ${CHAMBER_PRESETS[p].name}`);
      }, 'daw-mini'));
    }
    vmBar.appendChild(this.makeBtn('RAND SAFE', () => {
      this.cb.onRandomizeChamber?.();
      this.flashStatus('CHAMBER RANDOMIZED');
    }, 'daw-mini'));
    vmBar.appendChild(this.makeBtn('COPY HEX', () => {
      this.cb.onCopyTapeHex?.();
      this.flashStatus('128B HEX COPIED');
    }, 'daw-mini'));
    this.hexInput = document.createElement('input');
    this.hexInput.type = 'text';
    this.hexInput.placeholder = 'PASTE 128B HEX...';
    this.hexInput.className = 'daw-hex-input';
    const pasteBtn = this.makeBtn('LOAD HEX', () => {
      const ok = this.cb.onLoadTapeHex?.(this.hexInput.value);
      this.flashStatus(ok ? 'HEX TAPE LOADED' : 'INVALID HEX');
      if (ok) this.hexInput.value = '';
    }, 'daw-mini');
    vmBar.append(this.hexInput, pasteBtn);
    this.vmView.appendChild(vmBar);

    const vmGrid = document.createElement('div');
    vmGrid.className = 'daw-vm-grid';
    for (let i = 0; i < INST_COUNT; i++) {
      const row = document.createElement('div');
      row.className = 'daw-vm-row';
      const addr = document.createElement('span');
      addr.className = 'daw-vm-addr';
      addr.textContent = hex2(i * 4);

      const opBtn = document.createElement('button');
      opBtn.type = 'button';
      opBtn.className = 'daw-btn daw-mini daw-vm-op';
      opBtn.textContent = 'NOP';
      opBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        opBtn.blur();
        this.cb.onVmCycleOp?.(i, 1);
      });
      opBtn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.cb.onVmCycleOp?.(i, -1);
      });

      const params = [];
      for (let slot = 1; slot <= 3; slot++) {
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.min = '0';
        inp.max = '255';
        inp.value = '0';
        inp.className = 'daw-vm-byte';
        inp.addEventListener('input', () => {
          const val = Math.max(0, Math.min(255, parseInt(inp.value, 10) || 0));
          this.cb.onVmSetByte?.(i, slot, val);
        });
        inp.addEventListener('wheel', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const cur = parseInt(inp.value, 10) || 0;
          const next = Math.max(0, Math.min(255, cur + (e.deltaY < 0 ? 4 : -4)));
          inp.value = String(next);
          this.cb.onVmSetByte?.(i, slot, next);
        }, { passive: false });
        params.push(inp);
      }

      const dis = document.createElement('span');
      dis.className = 'daw-vm-dis';
      dis.textContent = 'NOP';

      row.append(addr, opBtn, ...params, dis);
      vmGrid.appendChild(row);
      this.vmRows.push({ row, addr, opBtn, params, dis });
    }
    this.vmView.appendChild(vmGrid);

    // =========================================================================
    // VIEW 4: MORPH // AUTO // MIDI
    // =========================================================================
    this.morphView = document.createElement('div');
    this.morphView.className = 'daw-view';

    const morphBox = document.createElement('div');
    morphBox.className = 'daw-section';
    const morphHead = document.createElement('div');
    morphHead.className = 'daw-sec-head';
    const morphTitle = document.createElement('span');
    morphTitle.className = 'daw-sec-title';
    morphTitle.textContent = 'DUAL-CHAMBER A/B MORPH CROSSFADER';
    this.morphLfoBtn = this.makeBtn('AUTO-LFO: OFF', () => this.cb.onToggleMorphLfo?.(), 'daw-mini');
    morphHead.append(morphTitle, this.morphLfoBtn);
    morphBox.appendChild(morphHead);

    const morphRow = document.createElement('div');
    morphRow.className = 'daw-morph-row';
    this.capABtn = this.makeBtn('CAP DECK A', () => {
      this.cb.onCaptureMorph?.('A');
      this.flashStatus('CAPTURED DECK A');
    });
    this.morphSlider = document.createElement('input');
    this.morphSlider.type = 'range';
    this.morphSlider.min = '0';
    this.morphSlider.max = '1';
    this.morphSlider.step = '0.005';
    this.morphSlider.value = '0';
    this.morphSlider.className = 'daw-slider daw-morph-slider';
    this.morphSlider.addEventListener('input', () => {
      this.cb.onMorphMix?.(parseFloat(this.morphSlider.value));
    });
    this.capBBtn = this.makeBtn('CAP DECK B', () => {
      this.cb.onCaptureMorph?.('B');
      this.flashStatus('CAPTURED DECK B');
    });
    morphRow.append(this.capABtn, this.morphSlider, this.capBBtn);
    morphBox.appendChild(morphRow);
    this.morphView.appendChild(morphBox);

    const autoBox = document.createElement('div');
    autoBox.className = 'daw-section';
    const autoTitle = document.createElement('div');
    autoTitle.className = 'daw-sec-title';
    autoTitle.textContent = 'AUTONOMOUS CINEMA // GENERATIVE AUTOPILOT [H]';
    autoBox.appendChild(autoTitle);

    const autoRow = document.createElement('div');
    autoRow.className = 'daw-bar';
    this.cinemaBtn = this.makeBtn('CINEMA: OFF [H]', () => this.cb.onToggleCinema?.());
    this.cinemaMutBtn = this.makeBtn('AUTO-MUTATE: ON', () => this.cb.onToggleCinemaMutate?.());
    autoRow.append(this.cinemaBtn, this.cinemaMutBtn);
    autoBox.appendChild(autoRow);
    this.morphView.appendChild(autoBox);

    const hwBox = document.createElement('div');
    hwBox.className = 'daw-section';
    const hwTitle = document.createElement('div');
    hwTitle.className = 'daw-sec-title';
    hwTitle.textContent = 'WEBMIDI / GAMEPAD / STUDIO SET I/O';
    hwBox.appendChild(hwTitle);

    const hwRow = document.createElement('div');
    hwRow.className = 'daw-bar';
    this.midiBtn = this.makeBtn('CONNECT WEBMIDI', () => this.cb.onConnectMidi?.());
    this.midiInfo = document.createElement('span');
    this.midiInfo.className = 'daw-stem-lbl';
    this.midiInfo.textContent = 'MIDI: IDLE | PAD: NONE';

    this.expSetBtn = this.makeBtn('EXPORT .JSON', () => this.cb.onExportSetJson?.());
    this.impFileInput = document.createElement('input');
    this.impFileInput.type = 'file';
    this.impFileInput.accept = '.json,application/json';
    this.impFileInput.style.display = 'none';
    this.impFileInput.addEventListener('change', async () => {
      const f = this.impFileInput.files?.[0];
      if (!f) return;
      try {
        const text = await f.text();
        const ok = this.cb.onImportSetJson?.(text);
        this.flashStatus(ok ? 'SET IMPORTED' : 'IMPORT FAILED');
      } catch (_) {
        this.flashStatus('IMPORT FAILED');
      }
      this.impFileInput.value = '';
    });
    this.impSetBtn = this.makeBtn('IMPORT .JSON', () => this.impFileInput.click());

    hwRow.append(this.midiBtn, this.midiInfo, this.expSetBtn, this.impSetBtn, this.impFileInput);
    hwBox.appendChild(hwRow);
    this.morphView.appendChild(hwBox);

    panel.append(this.studioView, this.inspectorView, this.vmView, this.morphView);
    this.root.appendChild(panel);
    this.setTab('studio');
    this.selectInspectorSource('kick');
  }

  makeSliderControl(parent, key, label, min, max, step, onChange) {
    const row = document.createElement('div');
    row.className = 'daw-insp-row';
    const lbl = document.createElement('span');
    lbl.className = 'daw-stem-lbl';
    lbl.textContent = label;
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String(step);
    slider.value = String(min);
    slider.className = 'daw-slider';
    const valEl = document.createElement('span');
    valEl.className = 'daw-insp-val';
    valEl.textContent = '0';
    slider.addEventListener('input', () => {
      onChange(parseFloat(slider.value));
    });
    row.append(lbl, slider, valEl);
    parent.appendChild(row);
    this.inspCtrl[key] = { slider, valEl };
  }

  makeCyclerControl(parent, key, label, onPrev, onNext) {
    const row = document.createElement('div');
    row.className = 'daw-insp-row';
    const lbl = document.createElement('span');
    lbl.className = 'daw-stem-lbl';
    lbl.textContent = label;
    const ctrl = document.createElement('div');
    ctrl.className = 'daw-bar';
    const prev = this.makeBtn('<', onPrev, 'daw-mini');
    const nameEl = document.createElement('span');
    nameEl.className = 'daw-insp-name';
    nameEl.textContent = '--';
    const next = this.makeBtn('>', onNext, 'daw-mini');
    ctrl.append(prev, nameEl, next);
    row.append(lbl, ctrl);
    parent.appendChild(row);
    this.inspCtrl[key] = { nameEl };
  }

  buildInspectorPanes() {
    this.inspPanes = {};

    // --- KICK PANE ---
    const pKick = document.createElement('div');
    pKick.className = 'daw-insp-grid';
    this.makeCyclerControl(pKick, 'kickRecipe', 'RECIPE',
      () => this.cb.onStepOverrideChoice?.('kickRecipe', -1, 8),
      () => this.cb.onStepOverrideChoice?.('kickRecipe', 1, 8)
    );
    this.makeSliderControl(pKick, 'kickPitchMidi', 'PITCH NOTE', 22, 56, 1, (v) => this.cb.onSetSoundOverride?.('kickPitchMidi', v));
    this.makeSliderControl(pKick, 'kickDecayMs', 'DECAY MS', 80, 950, 10, (v) => this.cb.onSetSoundOverride?.('kickDecayMs', v));
    this.makeSliderControl(pKick, 'kickSub', 'SUB BODY', 0, 1.25, 0.02, (v) => this.cb.onSetSoundOverride?.('kickSub', v));
    this.makeSliderControl(pKick, 'kickDrive', 'DRIVE', 0, 1.0, 0.02, (v) => this.cb.onSetSoundOverride?.('kickDrive', v));
    this.makeSliderControl(pKick, 'kickClick', 'CLICK PUNCH', 0, 1.4, 0.02, (v) => this.cb.onSetSoundOverride?.('kickClick', v));
    this.inspPanes.kick = pKick;

    // --- BREAK / DRUMS PANE ---
    const pDrum = document.createElement('div');
    pDrum.className = 'daw-insp-grid';
    this.makeCyclerControl(pDrum, 'kitIndex', 'DRUM KIT',
      () => this.cb.onStepOverrideChoice?.('kitIndex', -1, 12),
      () => this.cb.onStepOverrideChoice?.('kitIndex', 1, 12)
    );
    this.makeCyclerControl(pDrum, 'breakChoice', 'BREAK GROOVE',
      () => this.cb.onCycleBreakDir?.(-1),
      () => this.cb.onCycleBreakDir?.(1)
    );
    this.makeSliderControl(pDrum, 'drumPitchShift', 'PITCH (ST)', -12, 12, 0.5, (v) => this.cb.onSetSoundOverride?.('drumPitchShift', v));
    this.inspPanes.drum = pDrum;

    // --- IDM PANE ---
    const pIdm = document.createElement('div');
    pIdm.className = 'daw-insp-grid';
    this.makeCyclerControl(pIdm, 'idmModel', 'IDM MODEL',
      () => this.cb.onStepOverrideChoice?.('idmModel', -1, 7),
      () => this.cb.onStepOverrideChoice?.('idmModel', 1, 7)
    );
    this.makeSliderControl(pIdm, 'idmWet', 'IDM WET', 0, 1, 0.02, (v) => this.cb.onSetSoundOverride?.('idmWet', v));
    this.makeSliderControl(pIdm, 'idmAmount', 'STUTTER AMT', 0, 1, 0.02, (v) => this.cb.onSetSoundOverride?.('idmAmount', v));
    this.inspPanes.idm = pIdm;

    // --- SYNTH (UNSTABLE + PAD) PANE ---
    const pSynth = document.createElement('div');
    pSynth.className = 'daw-insp-grid';
    this.makeCyclerControl(pSynth, 'routingIndex', 'DSP ROUTING',
      () => this.cb.onStepOverrideChoice?.('routingIndex', -1, 8),
      () => this.cb.onStepOverrideChoice?.('routingIndex', 1, 8)
    );
    this.makeSliderControl(pSynth, 'droneMidi', 'ROOT NOTE', 24, 72, 1, (v) => this.cb.onSetSoundOverride?.('droneMidi', v));
    this.makeSliderControl(pSynth, 'cutoffHz', 'FILTER CUTOFF', 120, 7600, 20, (v) => this.cb.onSetSoundOverride?.('cutoffHz', v));
    this.makeSliderControl(pSynth, 'res', 'RESONANCE', 0.05, 0.92, 0.02, (v) => this.cb.onSetSoundOverride?.('res', v));
    this.makeSliderControl(pSynth, 'fmIndex', 'FM INDEX', 0, 5.5, 0.05, (v) => this.cb.onSetSoundOverride?.('fmIndex', v));
    this.makeSliderControl(pSynth, 'shaperDrive', 'SHAPER DRIVE', 0, 1.0, 0.02, (v) => this.cb.onSetSoundOverride?.('shaperDrive', v));
    this.makeSliderControl(pSynth, 'fbGain', 'FEEDBACK', 0.05, 0.86, 0.02, (v) => this.cb.onSetSoundOverride?.('fbGain', v));
    this.makeSliderControl(pSynth, 'bitDepth', 'BIT DEPTH', 4, 16, 1, (v) => this.cb.onSetSoundOverride?.('bitDepth', v));
    this.makeSliderControl(pSynth, 'srDivider', 'SR DIVIDER', 1, 16, 1, (v) => this.cb.onSetSoundOverride?.('srDivider', v));
    this.inspPanes.unstable = pSynth;

    // --- MASTER FX PANE ---
    const pFx = document.createElement('div');
    pFx.className = 'daw-insp-grid';
    this.makeCyclerControl(pFx, 'glitchModel', 'GLITCH MODEL',
      () => this.cb.onStepOverrideChoice?.('glitchModel', -1, 6),
      () => this.cb.onStepOverrideChoice?.('glitchModel', 1, 6)
    );
    this.makeSliderControl(pFx, 'glitchWet', 'GLITCH WET', 0, 1, 0.02, (v) => this.cb.onSetSoundOverride?.('glitchWet', v));
    this.makeSliderControl(pFx, 'chopWet', 'CHOP/SCREW', 0, 1, 0.02, (v) => this.cb.onSetSoundOverride?.('chopWet', v));
    this.makeSliderControl(pFx, 'chopRate', 'CHOP RATE', 0, 1, 0.02, (v) => this.cb.onSetSoundOverride?.('chopRate', v));
    this.makeCyclerControl(pFx, 'artifactModel', 'ARTIFACT',
      () => this.cb.onStepOverrideChoice?.('artifactModel', -1, 4),
      () => this.cb.onStepOverrideChoice?.('artifactModel', 1, 4)
    );
    this.makeSliderControl(pFx, 'artifactWet', 'ARTIFACT WET', 0, 1, 0.02, (v) => this.cb.onSetSoundOverride?.('artifactWet', v));
    this.makeCyclerControl(pFx, 'psychoModel', 'PSYCHO 3D',
      () => this.cb.onStepOverrideChoice?.('psychoModel', -1, 5),
      () => this.cb.onStepOverrideChoice?.('psychoModel', 1, 5)
    );
    this.makeSliderControl(pFx, 'psychoWet', 'PSYCHO WET', 0, 1, 0.02, (v) => this.cb.onSetSoundOverride?.('psychoWet', v));
    this.inspPanes.fx = pFx;

    // --- ROOM & 3D SOUND TOTEMS PANE ---
    const pRoom = document.createElement('div');
    pRoom.className = 'daw-view';
    const roomBtns = document.createElement('div');
    roomBtns.className = 'daw-bar';
    this.inspFreezeBtn = this.makeBtn('CHAMBER FREEZE', () => this.cb.onToggleFreeze?.());
    this.inspErodeBtn = this.makeBtn('AUTO-ERODE: ON', () => this.cb.onToggleAutoErode?.());
    const dropTtm = this.makeBtn('+ DROP 3D TOTEM [Y]', () => this.cb.onDropTotem?.());
    roomBtns.append(this.inspFreezeBtn, this.inspErodeBtn, dropTtm);
    pRoom.appendChild(roomBtns);

    this.totemListEl = document.createElement('div');
    this.totemListEl.className = 'daw-totem-list';
    pRoom.appendChild(this.totemListEl);
    this.inspPanes.chamber = pRoom;

    for (const pane of Object.values(this.inspPanes)) {
      this.inspBody.appendChild(pane);
    }
  }

  selectInspectorSource(sourceId) {
    if (!this.inspPanes[sourceId]) return;
    this.activeSourceId = sourceId;
    for (const [id, pane] of Object.entries(this.inspPanes)) {
      pane.style.display = id === sourceId ? '' : 'none';
    }
    for (const [id, btn] of Object.entries(this.srcTabBtns)) {
      btn.classList.toggle('is-on', id === sourceId);
    }
    this.cb.onSelectSource?.(sourceId);
  }

  openInspectorFor(sourceId) {
    this.setOpen(true);
    this.setTab('inspector');
    this.selectInspectorSource(sourceId);
  }

  setTab(tabId) {
    this.activeTab = tabId;
    this.studioView.style.display = tabId === 'studio' ? 'flex' : 'none';
    this.inspectorView.style.display = tabId === 'inspector' ? 'flex' : 'none';
    this.vmView.style.display = tabId === 'vm' ? 'flex' : 'none';
    this.morphView.style.display = tabId === 'morph' ? 'flex' : 'none';
    for (const [id, btn] of Object.entries(this.tabBtns)) {
      btn.classList.toggle('is-on', id === tabId);
    }
  }

  flashStatus(text) {
    if (!this.statusLbl) return;
    this.statusLbl.textContent = text;
    this.statusLbl.classList.add('is-flash');
    clearTimeout(this.statusFlashTimer);
    this.statusFlashTimer = setTimeout(() => {
      this.statusLbl.classList.remove('is-flash');
      this.statusLbl.textContent = 'READY';
    }, 1800);
  }

  makeBtn(label, onClick, extraClass = '') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'daw-btn' + (extraClass ? ` ${extraClass}` : '');
    b.textContent = label;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      b.blur();
      onClick?.(e);
    });
    return b;
  }

  makeHoldBtn(label, onDown, onUp, extraClass = '') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'daw-btn' + (extraClass ? ` ${extraClass}` : '');
    b.textContent = label;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      b.blur();
      onDown?.(e);
    });
    const rel = (e) => {
      e.stopPropagation();
      onUp?.(e);
    };
    b.addEventListener('pointerup', rel);
    b.addEventListener('pointercancel', rel);
    b.addEventListener('pointerleave', rel);
    return b;
  }

  setOpen(open) {
    this.isOpen = !!open;
    if (!this.root) return;
    this.root.classList.toggle('is-open', this.isOpen);
    this.root.setAttribute('aria-hidden', this.isOpen ? 'false' : 'true');
    if (this.isOpen) {
      if (document.pointerLockElement) document.exitPointerLock?.();
    }
  }

  toggle() {
    this.setOpen(!this.isOpen);
    return this.isOpen;
  }

  syncSlider(key, val, fmt) {
    const c = this.inspCtrl[key];
    if (!c) return;
    if (document.activeElement !== c.slider) c.slider.value = String(val);
    c.valEl.textContent = fmt ? fmt(val) : String(val);
  }

  sync(state) {
    if (!this.isOpen || !this.root) return;
    const {
      daw, playing, breakCycleIdx, kitIndex, recording, recSec, recStems,
      clipRecording, clipSec, micRecording, sampleActive,
      breakName, qualityMode, tape, hoverInst, writeInst, rayInstSet,
      cinemaMode, cinemaMutate, morphLfo, midiCtrl, frame, autoErode,
    } = state;

    this.qualBtn.textContent = `GFX:${String(qualityMode || 'auto').toUpperCase()}`;
    this.lockTrackBtn.textContent = daw.compositionLock ? 'TRACK:LOCK' : 'TRACK:FREE';
    this.lockTrackBtn.classList.toggle('is-warn', !!daw.compositionLock);

    if (this.activeTab === 'studio') {
      this.playBtn.textContent = playing ? 'STOP' : 'PLAY';
      this.playBtn.classList.toggle('is-on', !!playing);

      this.bpmLockBtn.textContent = daw.bpmLock !== null ? `BPM:${daw.bpmLock} [PIN]` : `BPM:${daw.currentBpm}`;
      this.bpmLockBtn.classList.toggle('is-on', daw.bpmLock !== null);

      const bLabel = breakCycleIdx >= 0 ? HAECCEITY_BREAKS[breakCycleIdx]?.name : (breakName || 'AUTO');
      this.breakBtn.textContent = `BRK:${String(bLabel).slice(0, 16).toUpperCase()}`;

      const kName = (DRUM_KIT_NAMES[kitIndex] || `KIT ${kitIndex}`).replace(/^\d+\s+/, '');
      this.kitBtn.textContent = `KIT:${kName.slice(0, 10)}`;

      if (recording) {
        const mins = Math.floor(recSec / 60);
        const secs = (recSec % 60).toFixed(1).padStart(4, '0');
        this.recLblEl.textContent = `REC ${String(mins).padStart(2, '0')}:${secs} [V]`;
      } else {
        this.recLblEl.textContent = 'REC WAV [V]';
      }
      this.recBtn.classList.toggle('is-rec', !!recording);
      if (this.clipRecBtn) {
        this.clipRecBtn.textContent = clipRecording ? `CLIP ${(clipSec || 0).toFixed(1)}s` : 'REC CLIP';
        this.clipRecBtn.classList.toggle('is-rec', !!clipRecording);
      }
      if (this.micOrbBtn) {
        this.micOrbBtn.textContent = micRecording ? 'MIC:REC...' : (sampleActive ? 'ORB:LIVE [M]' : 'MIC ORB [M]');
        this.micOrbBtn.classList.toggle('is-rec', !!micRecording);
        this.micOrbBtn.classList.toggle('is-on', !micRecording && !!sampleActive);
      }
      this.stemsRecBtn.textContent = recStems ? 'MODE:STEMS' : 'MODE:MIX';
      this.stemsRecBtn.classList.toggle('is-on', !!recStems);

      this.tapeStopBtn.classList.toggle('is-rec', !!daw.perfFx.tapeStop);
      this.rep8Btn.classList.toggle('is-warn', daw.perfFx.beatRepeatDiv === 8);
      this.rep16Btn.classList.toggle('is-warn', daw.perfFx.beatRepeatDiv === 16);
      this.rep32Btn.classList.toggle('is-warn', daw.perfFx.beatRepeatDiv === 32);
      this.freezeBtn.classList.toggle('is-on', !!daw.perfFx.freeze);
      if (document.activeElement !== this.djFilterSlider) {
        this.djFilterSlider.value = String(daw.perfFx.djFilter || 0);
      }

      for (const [id, els] of Object.entries(this.stemEls)) {
        const ch = daw.mixer[id];
        if (!ch) continue;
        if (document.activeElement !== els.slider) els.slider.value = String(ch.gain);
        els.muteBtn.classList.toggle('is-warn', ch.mute);
        els.soloBtn.classList.toggle('is-on', ch.solo);
      }

      for (const lane of PATTERN_LANES) {
        const cells = this.cellEls[lane.id];
        const vals = daw.effectivePattern[lane.id];
        if (!cells || !vals) continue;
        for (let s = 0; s < STEP_COUNT; s++) {
          const c = cells[s];
          const v = vals[s] || 0;
          const isGhost = lane.id !== 'kick' && v > 0.05 && v < 0.55;
          const isMid = lane.id === 'kick' ? (v === 1) : (v >= 0.55 && v < 0.88);
          const isAcc = lane.id === 'kick' ? (v >= 2) : (v >= 0.88);
          c.classList.toggle('is-ghost', isGhost);
          c.classList.toggle('is-active', isMid);
          c.classList.toggle('is-accent', isAcc);
          c.classList.toggle('is-now', playing && s === daw.currentStep);
        }
      }

      for (let i = 0; i < SCENE_SLOTS; i++) {
        const btn = this.sceneBtns[i];
        const sc = daw.scenes[i];
        btn.classList.toggle('is-filled', !!sc);
        btn.classList.toggle('is-on', daw.activeSceneSlot === i);
        btn.classList.toggle('is-queued', daw.queuedSceneSlot === i);
        btn.textContent = daw.queuedSceneSlot === i ? `S${i + 1}*` : (sc ? `S${i + 1}` : `·${i + 1}`);
      }

      this.nodesVisBtn.classList.toggle('is-on', !!daw.showSoundNodes);
      this.stepRingBtn.textContent = daw.stepRing.active ? 'STEP RING:ON [O]' : 'STEP RING [O]';
      this.stepRingBtn.classList.toggle('is-on', daw.stepRing.active);
      const pm = daw.pathLooper.mode;
      this.pathBtn.textContent = pm === 'recording' ? 'PATH:REC' : (pm === 'playing' ? 'PATH:LOOP' : 'PATH [T]');
      this.pathBtn.classList.toggle('is-rec', pm === 'recording');
      this.pathBtn.classList.toggle('is-on', pm === 'playing');
      this.totemBtn.textContent = `TOTEM(${daw.totems.length}/4) [Y]`;
      this.totemBtn.classList.toggle('is-on', daw.totems.length > 0);
    } else if (this.activeTab === 'inspector' && frame) {
      const ov = daw.soundOverrides;
      // Kick
      const kRec = ov.kickRecipe ?? frame.kick?.recipe ?? 0;
      if (this.inspCtrl.kickRecipe) this.inspCtrl.kickRecipe.nameEl.textContent = KICK_RECIPE_NAMES[kRec] || String(kRec);
      this.syncSlider('kickPitchMidi', ov.kickPitchMidi ?? frame.kick?.pitchMidi ?? 34, (v) => midiToName(v));
      this.syncSlider('kickDecayMs', ov.kickDecayMs ?? frame.kick?.decayMs ?? 300, (v) => `${Math.round(v)}ms`);
      this.syncSlider('kickSub', ov.kickSub ?? frame.kick?.sub ?? 0.72, (v) => `${Math.round(v * 100)}%`);
      this.syncSlider('kickDrive', ov.kickDrive ?? frame.kick?.drive1 ?? 0.45, (v) => `${Math.round(v * 100)}%`);
      this.syncSlider('kickClick', ov.kickClick ?? frame.kick?.click ?? 0.9, (v) => `${Math.round(v * 100)}%`);

      // Break / Drums
      const kIdx = ov.kitIndex ?? frame.kitIndex ?? 0;
      if (this.inspCtrl.kitIndex) this.inspCtrl.kitIndex.nameEl.textContent = DRUM_KIT_NAMES[kIdx] || String(kIdx);
      if (this.inspCtrl.breakChoice) {
        const bName = breakCycleIdx >= 0 ? HAECCEITY_BREAKS[breakCycleIdx]?.name : `${breakName || 'AUTO'} (AUTO)`;
        this.inspCtrl.breakChoice.nameEl.textContent = String(bName).toUpperCase();
      }
      this.syncSlider('drumPitchShift', ov.drumPitchShift ?? frame.drumPitchShift ?? 0, (v) => `${v > 0 ? '+' : ''}${Number(v).toFixed(1)}st`);

      // IDM
      const idmM = ov.idmModel ?? frame.idm?.model ?? 0;
      if (this.inspCtrl.idmModel) this.inspCtrl.idmModel.nameEl.textContent = IDM_MODEL_NAMES[idmM] || String(idmM);
      this.syncSlider('idmWet', ov.idmWet ?? frame.idm?.wet ?? 0, (v) => `${Math.round(v * 100)}%`);
      this.syncSlider('idmAmount', ov.idmAmount ?? frame.idm?.amount ?? 0.3, (v) => `${Math.round(v * 100)}%`);

      // Synth
      const rt = ov.routingIndex ?? frame.unstableDsp?.routingIndex ?? 0;
      if (this.inspCtrl.routingIndex) this.inspCtrl.routingIndex.nameEl.textContent = DSP_ROUTINGS[rt] || `R${rt}`;
      const dMidi = ov.droneMidi ?? hzToMidi(frame.unstableDsp?.droneBaseHz ?? 55);
      this.syncSlider('droneMidi', dMidi, (v) => `${midiToName(v)} (${Math.round(frame.unstableDsp?.droneBaseHz ?? 55)}Hz)`);
      this.syncSlider('cutoffHz', ov.cutoffHz ?? frame.unstableDsp?.ambientPreset?.cutoff ?? 1600, (v) => `${Math.round(v)}Hz`);
      this.syncSlider('res', ov.res ?? frame.unstableDsp?.ambientPreset?.res ?? 0.25, (v) => `${Math.round(v * 100)}%`);
      this.syncSlider('fmIndex', ov.fmIndex ?? frame.unstableParams?.fmIndex ?? 0.8, (v) => Number(v).toFixed(2));
      this.syncSlider('shaperDrive', ov.shaperDrive ?? frame.unstableParams?.shaperDrive ?? 0.3, (v) => `${Math.round(v * 100)}%`);
      this.syncSlider('fbGain', ov.fbGain ?? frame.unstableParams?.fbGain ?? 0.25, (v) => `${Math.round(v * 100)}%`);
      this.syncSlider('bitDepth', ov.bitDepth ?? frame.unstableDsp?.bitDepth ?? 16, (v) => `${Math.round(v)}b`);
      this.syncSlider('srDivider', ov.srDivider ?? frame.unstableDsp?.srDivider ?? 1, (v) => `${Math.round(v)}x`);

      // FX
      const glM = ov.glitchModel ?? frame.glitch?.model ?? 0;
      if (this.inspCtrl.glitchModel) this.inspCtrl.glitchModel.nameEl.textContent = GLITCH_FX_MODELS[glM] || String(glM);
      this.syncSlider('glitchWet', ov.glitchWet ?? frame.glitch?.wet ?? 0, (v) => `${Math.round(v * 100)}%`);
      this.syncSlider('chopWet', ov.chopWet ?? frame.chopScrew?.wet ?? 0, (v) => `${Math.round(v * 100)}%`);
      this.syncSlider('chopRate', ov.chopRate ?? frame.chopScrew?.p0 ?? 0.3, (v) => `${Math.round(v * 100)}%`);
      const artM = ov.artifactModel ?? frame.artifact?.model ?? 0;
      if (this.inspCtrl.artifactModel) this.inspCtrl.artifactModel.nameEl.textContent = ARTIFACT_MODELS[artM] || String(artM);
      this.syncSlider('artifactWet', ov.artifactWet ?? frame.artifact?.wet ?? 0, (v) => `${Math.round(v * 100)}%`);
      const psyM = ov.psychoModel ?? frame.psychoacoustics?.model ?? 0;
      if (this.inspCtrl.psychoModel) this.inspCtrl.psychoModel.nameEl.textContent = PSYCHO_MODELS[psyM] || String(psyM);
      this.syncSlider('psychoWet', ov.psychoWet ?? frame.psychoacoustics?.wet ?? 0, (v) => `${Math.round(v * 100)}%`);

      // Room & Totems
      this.inspFreezeBtn.classList.toggle('is-on', !!daw.perfFx.freeze);
      this.inspErodeBtn.textContent = autoErode ? 'AUTO-ERODE: ON' : 'AUTO-ERODE: OFF';
      this.inspErodeBtn.classList.toggle('is-on', !!autoErode);
      this.syncTotemList(daw.totems);
    } else if (this.activeTab === 'vm' && tape) {
      for (let i = 0; i < INST_COUNT; i++) {
        const r = this.vmRows[i];
        const off = i * 4;
        const op = tape[off] & 0x0f;
        r.opBtn.textContent = OPCODE_META[op]?.name || 'NOP';
        r.row.classList.toggle('is-hover-inst', i === hoverInst);
        r.row.classList.toggle('is-ray-inst', !!rayInstSet?.has(i));
        r.row.classList.toggle('is-write-inst', i === writeInst);
        r.row.classList.toggle('is-nop-inst', op === 0);
        for (let s = 0; s < 3; s++) {
          const inp = r.params[s];
          if (document.activeElement !== inp) inp.value = String(tape[off + 1 + s]);
        }
        r.dis.textContent = disassembleInstruction(tape, i);
      }
    } else if (this.activeTab === 'morph') {
      this.capABtn.classList.toggle('is-on', !!daw.morph.deckA);
      this.capBBtn.classList.toggle('is-on', !!daw.morph.deckB);
      this.capABtn.textContent = daw.morph.deckA ? 'DECK A: OK' : 'CAP DECK A';
      this.capBBtn.textContent = daw.morph.deckB ? 'DECK B: OK' : 'CAP DECK B';
      if (document.activeElement !== this.morphSlider) {
        this.morphSlider.value = String(daw.morph.mix || 0);
      }
      this.morphLfoBtn.textContent = morphLfo ? 'AUTO-LFO: ON' : 'AUTO-LFO: OFF';
      this.morphLfoBtn.classList.toggle('is-on', !!morphLfo);
      this.cinemaBtn.textContent = cinemaMode ? 'CINEMA: ON [H]' : 'CINEMA: OFF [H]';
      this.cinemaBtn.classList.toggle('is-on', !!cinemaMode);
      this.cinemaMutBtn.textContent = cinemaMutate ? 'AUTO-MUTATE: ON' : 'AUTO-MUTATE: OFF';
      this.cinemaMutBtn.classList.toggle('is-on', !!cinemaMutate);
      if (midiCtrl) {
        const padStr = midiCtrl.gamepadConnected ? midiCtrl.gamepadName : 'NONE';
        const lastStr = midiCtrl.lastMidiMsg ? ` (${midiCtrl.lastMidiMsg})` : '';
        this.midiInfo.textContent = `MIDI: ${midiCtrl.midiStatus}${lastStr} | PAD: ${padStr}`;
      }
    }
  }

  syncTotemList(totems) {
    if (!this.totemListEl) return;
    const sig = totems.map((t) => `${t.type}:${t.pitch.toFixed(2)}`).join('|');
    if (this._lastTotemSig === sig) return;
    this._lastTotemSig = sig;
    this.totemListEl.innerHTML = '';
    if (totems.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'daw-stem-lbl';
      empty.textContent = 'NO 3D SOUND TOTEMS PLACED YET — PRESS [Y] IN WORLD TO DROP ONE!';
      this.totemListEl.appendChild(empty);
      return;
    }
    totems.forEach((tm, idx) => {
      const row = document.createElement('div');
      row.className = 'daw-insp-row';
      const lbl = document.createElement('span');
      lbl.className = 'daw-stem-lbl';
      lbl.textContent = `T${idx + 1} · ${TOTEM_NAMES[tm.type] || 'VOICE'}`;

      const voiceBtn = this.makeBtn('VOICE', () => this.cb.onEditTotem?.(idx, 'mutate'), 'daw-mini');
      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '0';
      slider.max = '1';
      slider.step = '0.02';
      slider.value = String(tm.pitch);
      slider.className = 'daw-slider';
      slider.addEventListener('input', () => {
        this.cb.onSetTotemPitch?.(idx, parseFloat(slider.value));
      });
      const delBtn = this.makeBtn('DEL', () => this.cb.onEditTotem?.(idx, 'nop'), 'daw-mini');
      row.append(lbl, slider, voiceBtn, delBtn);
      this.totemListEl.appendChild(row);
    });
  }
}
