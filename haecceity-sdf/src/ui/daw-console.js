/**
 * Hidden Tab-Toggleable Studio DAW + SDF-VM Live-Coder + A/B Morph Console (`daw-console.js`)
 *
 * Strictly zero pixels on screen until the user presses `Tab`.
 * Three compact studio tabs inside the hidden console:
 *  1. STUDIO: Transport, BPM Lock, Tap, Break/Kit, Quality, Master/Stem WAV Rec,
 *             DJ/Breakcore Performance FX (Tape Stop, Beat Repeat, Freeze, Bipolar Filter),
 *             4-Stem Mixer, 5x16 Step Grid, 8 Quantized Scene Banks, Spatial DAW (Step Ring,
 *             Path Looper, 3D Sound Totems, Sonar Ping, Portal Rift), Save Set & Share URL.
 *  2. VM // HEX: Live 32-instruction 128-byte SDF-VM bytecode disassembler & live-coder with
 *             live Crosshair / 8-Acoustic-Ray / Audio-Erosion highlights, Preset loaders,
 *             and 256-char Hex Tape Copy/Paste!
 *  3. MORPH // AUTO: Dual-Chamber A/B Morph Crossfader (with 4-bar Auto-LFO), Autonomous
 *             Cinema/Autopilot performance mode, WebMIDI & Gamepad status, and JSON Set I/O.
 */

import { HAECCEITY_BREAKS } from '../audio/haecceity-breaks.js';
import { PATTERN_LANES, SCENE_SLOTS, STEP_COUNT } from '../daw/daw-engine.js';
import { CHAMBER_PRESETS, INST_COUNT, OPCODE_META, disassembleInstruction, hex2 } from '../sdf/sdf-vm.js';

const KIT_NAMES = [
  'BINARY RASTER', 'HYDRAULIC PISTON', 'WIRE RITUAL', 'CRATE DUST',
  'SURGICAL BLADES', 'IRON FOUNDRY', 'GABBER CHOP', 'MICROSOUND',
  'LOWERCASE FOLEY', 'COMB NEEDLE', 'AMEN VAULT', 'BONE ROOM',
];

export class DawConsoleUI {
  constructor(rootEl, callbacks) {
    this.root = rootEl;
    this.cb = callbacks || {};
    this.isOpen = false;
    this.activeTab = 'studio'; // 'studio' | 'vm' | 'morph'
    this.saveMode = false;
    this.cellEls = {};
    this.sceneBtns = [];
    this.stemEls = {};
    this.vmRows = [];
    this.statusFlashTimer = null;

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
    for (const [id, label] of [['studio', '01 STUDIO DAW'], ['vm', '02 VM // HEX'], ['morph', '03 MORPH // AUTO']]) {
      const b = this.makeBtn(label, () => this.setTab(id), 'daw-tab-btn');
      this.tabBtns[id] = b;
      headBar.appendChild(b);
    }

    this.statusLbl = document.createElement('span');
    this.statusLbl.className = 'daw-status-lbl';
    this.statusLbl.textContent = 'READY';

    this.qualBtn = this.makeBtn('GFX:AUTO', () => this.cb.onCycleQuality?.());
    this.shareBtn = this.makeBtn('SHARE URL', () => {
      const ok = this.cb.onCopyShareUrl?.();
      this.flashStatus(ok ? 'PATCH URL COPIED' : 'URL UPDATED');
    });
    this.closeBtn = this.makeBtn('CLOSE [TAB]', () => this.setOpen(false));

    headBar.append(this.statusLbl, this.qualBtn, this.shareBtn, this.closeBtn);
    panel.appendChild(headBar);

    // =========================================================================
    // VIEW 1: STUDIO DAW
    // =========================================================================
    this.studioView = document.createElement('div');
    this.studioView.className = 'daw-view';

    // 1A. Transport / Tempo / Break / Kit / Recording
    const topBar = document.createElement('div');
    topBar.className = 'daw-bar';
    this.playBtn = this.makeBtn('PLAY', () => this.cb.onTogglePlay?.());
    this.bpmLockBtn = this.makeBtn('BPM:FREE', () => this.cb.onToggleBpmLock?.());
    this.bpmDownBtn = this.makeBtn('-', () => this.cb.onNudgeBpm?.(-4));
    this.bpmUpBtn = this.makeBtn('+', () => this.cb.onNudgeBpm?.(4));
    this.tapBtn = this.makeBtn('TAP', () => this.cb.onTapTempo?.());
    this.breakBtn = this.makeBtn('BRK:AUTO', () => this.cb.onCycleBreak?.());
    this.kitBtn = this.makeBtn('KIT:AUTO', () => this.cb.onCycleKit?.());
    this.recBtn = this.makeBtn('REC WAV [V]', () => this.cb.onToggleRec?.(), 'daw-btn-rec');
    this.stemsRecBtn = this.makeBtn('MODE:MIX', () => this.cb.onToggleRecStems?.());
    this.saveSetBtn = this.makeBtn('SAVE SET', () => {
      this.cb.onSaveSet?.();
      this.flashStatus('STUDIO SET SAVED');
    });
    topBar.append(
      this.playBtn, this.bpmLockBtn, this.bpmDownBtn, this.bpmUpBtn,
      this.tapBtn, this.breakBtn, this.kitBtn, this.recBtn, this.stemsRecBtn, this.saveSetBtn
    );
    this.studioView.appendChild(topBar);

    // 1B. DJ / Breakcore Performance FX Deck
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

    // 1C. Middle Row: 4-Channel Stem Mixer + 5x16 Step Sequencer
    const midRow = document.createElement('div');
    midRow.className = 'daw-mid';

    const mixBox = document.createElement('div');
    mixBox.className = 'daw-section daw-mixer';
    const mixTitle = document.createElement('div');
    mixTitle.className = 'daw-sec-title';
    mixTitle.textContent = 'STEM MIXER';
    mixBox.appendChild(mixTitle);

    for (const st of [
      { id: 'kick', label: 'KICK' },
      { id: 'drum', label: 'BREAK' },
      { id: 'unstable', label: 'SYNTH' },
      { id: 'chamber', label: 'ROOM' },
    ]) {
      const row = document.createElement('div');
      row.className = 'daw-stem-row';
      const lbl = document.createElement('span');
      lbl.className = 'daw-stem-lbl';
      lbl.textContent = st.label;

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '0';
      slider.max = '1.15';
      slider.step = '0.02';
      slider.value = '0.6';
      slider.className = 'daw-slider';
      slider.addEventListener('input', () => {
        this.cb.onStemGain?.(st.id, parseFloat(slider.value));
      });

      const muteBtn = this.makeBtn('M', () => this.cb.onStemMute?.(st.id), 'daw-mini');
      const soloBtn = this.makeBtn('S', () => this.cb.onStemSolo?.(st.id), 'daw-mini');

      row.append(lbl, slider, muteBtn, soloBtn);
      mixBox.appendChild(row);
      this.stemEls[st.id] = { slider, muteBtn, soloBtn };
    }
    midRow.appendChild(mixBox);

    const seqBox = document.createElement('div');
    seqBox.className = 'daw-section daw-seq';
    const seqHead = document.createElement('div');
    seqHead.className = 'daw-sec-head';
    const seqTitle = document.createElement('span');
    seqTitle.className = 'daw-sec-title';
    seqTitle.textContent = '16-STEP BREAK SEQUENCER';
    const clrSeqBtn = this.makeBtn('RESET GRID', () => this.cb.onClearSteps?.(), 'daw-mini');
    seqHead.append(seqTitle, clrSeqBtn);
    seqBox.appendChild(seqHead);

    for (const lane of PATTERN_LANES) {
      const row = document.createElement('div');
      row.className = 'daw-step-row';
      const lbl = document.createElement('span');
      lbl.className = 'daw-lane-lbl';
      lbl.textContent = lane.label;
      row.appendChild(lbl);

      this.cellEls[lane.id] = [];
      for (let s = 0; s < STEP_COUNT; s++) {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'daw-cell' + ((s % 4 === 0) ? ' is-beat' : '');
        cell.addEventListener('click', () => {
          cell.blur();
          this.cb.onToggleStep?.(lane.id, s);
        });
        row.appendChild(cell);
        this.cellEls[lane.id].push(cell);
      }
      seqBox.appendChild(row);
    }
    midRow.appendChild(seqBox);
    this.studioView.appendChild(midRow);

    // 1D. Bottom Row: 8 Quantized Scene Banks + Spatial 3D DAW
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
    this.stepRingBtn = this.makeBtn('STEP RING [O]', () => this.cb.onToggleStepRing?.());
    this.pathBtn = this.makeBtn('PATH [T]', () => this.cb.onTogglePath?.());
    this.clrPathBtn = this.makeBtn('CLR PATH', () => this.cb.onClearPath?.());
    this.totemBtn = this.makeBtn('TOTEM [Y]', () => this.cb.onDropTotem?.());
    this.clrTotemBtn = this.makeBtn('CLR TTM', () => this.cb.onClearTotems?.());
    this.sonarBtn = this.makeBtn('SONAR [I]', () => this.cb.onTriggerSonar?.());
    this.portalBtn = this.makeBtn('PORTAL', () => this.cb.onSpawnPortal?.());
    spBtns.append(this.stepRingBtn, this.pathBtn, this.clrPathBtn, this.totemBtn, this.clrTotemBtn, this.sonarBtn, this.portalBtn);
    spatialBox.appendChild(spBtns);
    botRow.appendChild(spatialBox);
    this.studioView.appendChild(botRow);

    // =========================================================================
    // VIEW 2: VM // HEX LIVE-CODER (32 INSTRUCTIONS x 4 BYTES)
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
    // VIEW 3: MORPH // AUTO // MIDI
    // =========================================================================
    this.morphView = document.createElement('div');
    this.morphView.className = 'daw-view';

    // 3A. Dual-Chamber A/B Morph Crossfader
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

    // 3B. Autonomous Cinema / Autopilot Mode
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

    // 3C. Hardware MIDI + Gamepad + JSON Set Export/Import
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

    panel.append(this.studioView, this.vmView, this.morphView);
    this.root.appendChild(panel);
    this.setTab('studio');
  }

  setTab(tabId) {
    this.activeTab = tabId;
    this.studioView.style.display = tabId === 'studio' ? 'flex' : 'none';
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

  sync(state) {
    if (!this.isOpen || !this.root) return;
    const {
      daw, playing, breakCycleIdx, kitIndex, recording, recSec, recStems,
      breakName, qualityMode, tape, hoverInst, writeInst, rayInstSet,
      cinemaMode, cinemaMutate, morphLfo, midiCtrl,
    } = state;

    this.qualBtn.textContent = `GFX:${String(qualityMode || 'auto').toUpperCase()}`;

    if (this.activeTab === 'studio') {
      this.playBtn.textContent = playing ? 'STOP' : 'PLAY';
      this.playBtn.classList.toggle('is-on', !!playing);

      this.bpmLockBtn.textContent = daw.bpmLock !== null ? `LOCK:${daw.bpmLock}` : `BPM:${daw.currentBpm}`;
      this.bpmLockBtn.classList.toggle('is-on', daw.bpmLock !== null);

      const bLabel = breakCycleIdx >= 0 ? HAECCEITY_BREAKS[breakCycleIdx]?.name : (breakName || 'AUTO');
      this.breakBtn.textContent = `BRK:${String(bLabel).slice(0, 12).toUpperCase()}`;

      const kName = KIT_NAMES[kitIndex] || `KIT ${kitIndex}`;
      this.kitBtn.textContent = `KIT:${kName.slice(0, 10)}`;

      this.recBtn.textContent = recording ? `REC ${recSec.toFixed(1)}s` : 'REC WAV [V]';
      this.recBtn.classList.toggle('is-rec', !!recording);
      this.stemsRecBtn.textContent = recStems ? 'MODE:STEMS' : 'MODE:MIX';
      this.stemsRecBtn.classList.toggle('is-on', !!recStems);

      // Performance FX
      this.tapeStopBtn.classList.toggle('is-rec', !!daw.perfFx.tapeStop);
      this.rep8Btn.classList.toggle('is-warn', daw.perfFx.beatRepeatDiv === 8);
      this.rep16Btn.classList.toggle('is-warn', daw.perfFx.beatRepeatDiv === 16);
      this.rep32Btn.classList.toggle('is-warn', daw.perfFx.beatRepeatDiv === 32);
      this.freezeBtn.classList.toggle('is-on', !!daw.perfFx.freeze);
      if (document.activeElement !== this.djFilterSlider) {
        this.djFilterSlider.value = String(daw.perfFx.djFilter || 0);
      }

      // Stem Mixer
      for (const [id, els] of Object.entries(this.stemEls)) {
        const ch = daw.mixer[id];
        if (!ch) continue;
        if (document.activeElement !== els.slider) els.slider.value = String(ch.gain);
        els.muteBtn.classList.toggle('is-warn', ch.mute);
        els.soloBtn.classList.toggle('is-on', ch.solo);
      }

      // 5x16 Step Grid
      for (const lane of PATTERN_LANES) {
        const cells = this.cellEls[lane.id];
        const vals = daw.effectivePattern[lane.id];
        if (!cells || !vals) continue;
        for (let s = 0; s < STEP_COUNT; s++) {
          const c = cells[s];
          const v = vals[s] || 0;
          c.classList.toggle('is-active', v > 0.05);
          c.classList.toggle('is-accent', lane.id === 'kick' ? v >= 2 : v >= 0.85);
          c.classList.toggle('is-now', playing && s === daw.currentStep);
        }
      }

      // 8 Scene Banks
      for (let i = 0; i < SCENE_SLOTS; i++) {
        const btn = this.sceneBtns[i];
        const sc = daw.scenes[i];
        btn.classList.toggle('is-filled', !!sc);
        btn.classList.toggle('is-on', daw.activeSceneSlot === i);
        btn.classList.toggle('is-queued', daw.queuedSceneSlot === i);
        btn.textContent = daw.queuedSceneSlot === i ? `S${i + 1}*` : (sc ? `S${i + 1}` : `·${i + 1}`);
      }

      // Spatial DAW buttons
      this.stepRingBtn.classList.toggle('is-on', daw.stepRing.active);
      const pm = daw.pathLooper.mode;
      this.pathBtn.textContent = pm === 'recording' ? 'PATH:REC' : (pm === 'playing' ? 'PATH:LOOP' : 'PATH [T]');
      this.pathBtn.classList.toggle('is-rec', pm === 'recording');
      this.pathBtn.classList.toggle('is-on', pm === 'playing');
      this.totemBtn.textContent = `TOTEM(${daw.totems.length}/4) [Y]`;
      this.totemBtn.classList.toggle('is-on', daw.totems.length > 0);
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
}
