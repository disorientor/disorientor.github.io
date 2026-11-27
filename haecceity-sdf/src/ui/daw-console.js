/**
 * Hidden Tab-Toggleable Studio DAW Console (`daw-console.js`)
 *
 * Zero pixels on screen until the user presses `Tab`.
 * Provides full tactile DAW control without cluttering the 3D world:
 *  - Transport + BPM Lock + Tap Tempo + Break/Kit Cyclers + Lossless WAV Recorder
 *  - 4-Channel Stem Mixer (KICK, BREAK, SYNTH, ROOM) with Faders + Mute + Solo
 *  - 5-Lane x 16-Step Pattern Grid (synced 2-way with 3D Step Pillars)
 *  - 8 Quantized Scene Bank Pads (Save / Bar-Quantized Recall)
 *  - Spatial DAW Toggles (3D Step Ring [O], 3D Automation Path Looper [T])
 */

import { HAECCEITY_BREAKS } from '../audio/haecceity-breaks.js';
import { PATTERN_LANES, SCENE_SLOTS, STEP_COUNT } from '../daw/daw-engine.js';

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
    this.saveMode = false;
    this.cellEls = {};
    this.sceneBtns = [];
    this.stemEls = {};
    this.lastStepRendered = -1;

    if (this.root) this.buildDom();
  }

  buildDom() {
    this.root.innerHTML = '';
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.addEventListener('click', (e) => e.stopPropagation());
    this.root.addEventListener('wheel', (e) => e.stopPropagation());

    const panel = document.createElement('div');
    panel.className = 'daw-panel';

    // 1. TOP TRANSPORT / TEMPO / BREAK / WAV REC BAR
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
    this.closeBtn = this.makeBtn('CLOSE [TAB]', () => this.setOpen(false));

    topBar.append(
      this.playBtn, this.bpmLockBtn, this.bpmDownBtn, this.bpmUpBtn,
      this.tapBtn, this.breakBtn, this.kitBtn, this.recBtn, this.closeBtn
    );
    panel.appendChild(topBar);

    // 2. MIDDLE ROW: 4-CHANNEL STEM MIXER + 16-STEP PATTERN GRID
    const midRow = document.createElement('div');
    midRow.className = 'daw-mid';

    // 2A. 4-Channel Stem Mixer
    const mixBox = document.createElement('div');
    mixBox.className = 'daw-section daw-mixer';
    const mixTitle = document.createElement('div');
    mixTitle.className = 'daw-sec-title';
    mixTitle.textContent = 'STEM MIXER';
    mixBox.appendChild(mixTitle);

    const stems = [
      { id: 'kick', label: 'KICK' },
      { id: 'drum', label: 'BREAK' },
      { id: 'unstable', label: 'SYNTH' },
      { id: 'chamber', label: 'ROOM' },
    ];
    for (const st of stems) {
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

    // 2B. 5x16 Step Sequencer Grid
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
    panel.appendChild(midRow);

    // 3. BOTTOM ROW: 8 QUANTIZED SCENE BANKS + SPATIAL DAW CONTROLS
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
    this.stepRingBtn = this.makeBtn('3D STEP RING [O]', () => this.cb.onToggleStepRing?.());
    this.pathBtn = this.makeBtn('PATH LOOP [T]', () => this.cb.onTogglePath?.());
    this.clrPathBtn = this.makeBtn('CLR PATH', () => this.cb.onClearPath?.());
    spBtns.append(this.stepRingBtn, this.pathBtn, this.clrPathBtn);
    spatialBox.appendChild(spBtns);
    botRow.appendChild(spatialBox);

    panel.appendChild(botRow);
    this.root.appendChild(panel);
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
    const { daw, playing, breakCycleIdx, kitIndex, recording, recSec, breakName } = state;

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
    this.pathBtn.textContent = pm === 'recording' ? 'PATH:REC' : (pm === 'playing' ? 'PATH:LOOP' : 'PATH LOOP [T]');
    this.pathBtn.classList.toggle('is-rec', pm === 'recording');
    this.pathBtn.classList.toggle('is-on', pm === 'playing');
  }
}
