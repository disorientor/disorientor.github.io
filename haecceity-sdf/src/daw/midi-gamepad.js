/**
 * WebMIDI + HTML5 Gamepad Hardware Bridge (`midi-gamepad.js`)
 *
 * Zero-dependency hardware controller integration for Haecceity // SDF:
 *  - WebMIDI (optional, user-triggered or auto-attached when permitted):
 *      * Notes 36..43 -> Quantized Scene Banks 1..8
 *      * Note 44      -> Tape Stop (hold)
 *      * Note 45      -> Beat Repeat 1/16 (hold)
 *      * Note 46      -> Chamber Freeze (toggle)
 *      * Note 47      -> Reroll Haecceity Scene
 *      * Notes 48..53 -> Select Weapons 1..6
 *      * CC 1 / 74    -> DJ Bipolar Filter (-1..+1)
 *      * CC 7 / 16..19-> 4-Stem Mixer Gains (Kick, Break, Synth, Room)
 *      * CC 20        -> Dual-Chamber A/B Morph Crossfader (0..1)
 *  - HTML5 Gamepad API:
 *      * Left Stick   -> Move (WASD)
 *      * Right Stick  -> Look (Yaw/Pitch)
 *      * RT / A       -> Fire / Jump (Double-Jump & Wall-Bounce)
 *      * LT / B       -> Alt-Fire / Beat-Synced Dash
 *      * Y            -> Ground-Slam (airborne) / Deploy Totem (grounded)
 *      * LB / RB      -> Prev / Next Weapon
 */

function deadzone(v, dz = 0.16) {
  if (Math.abs(v) < dz) return 0;
  return ((Math.abs(v) - dz) / (1 - dz)) * Math.sign(v);
}

export class MidiGamepadController {
  constructor(callbacks = {}) {
    this.cb = callbacks;
    this.midiAccess = null;
    this.midiInputs = [];
    this.midiStatus = 'IDLE';
    this.lastMidiMsg = '';

    this.prevButtons = new Uint8Array(20);
    this.gamepadName = '';
    this.gamepadConnected = false;
  }

  async connectMidi() {
    if (typeof navigator === 'undefined' || !navigator.requestMIDIAccess) {
      this.midiStatus = 'UNAVAILABLE';
      return false;
    }
    try {
      this.midiAccess = await navigator.requestMIDIAccess({ sysex: false });
      this.attachMidiInputs();
      this.midiAccess.onstatechange = () => this.attachMidiInputs();
      return true;
    } catch (_) {
      this.midiStatus = 'DENIED';
      return false;
    }
  }

  attachMidiInputs() {
    if (!this.midiAccess) return;
    this.midiInputs = [];
    for (const input of this.midiAccess.inputs.values()) {
      input.onmidimessage = (e) => this.handleMidiMessage(e.data);
      this.midiInputs.push(input.name || 'MIDI IN');
    }
    this.midiStatus = this.midiInputs.length > 0
      ? `CONNECTED (${this.midiInputs.length})`
      : 'NO DEVICES';
  }

  handleMidiMessage(data) {
    if (!data || data.length < 2) return;
    const status = data[0] & 0xf0;
    const d1 = data[1] & 0x7f;
    const d2 = (data[2] ?? 0) & 0x7f;

    if (status === 0x90 && d2 > 0) {
      this.lastMidiMsg = `NOTE ON ${d1}`;
      if (d1 >= 36 && d1 <= 43) {
        this.cb.onScenePad?.(d1 - 36, false);
      } else if (d1 === 44) {
        this.cb.onPerfFx?.({ tapeStop: true });
      } else if (d1 === 45) {
        this.cb.onPerfFx?.({ beatRepeatDiv: 16 });
      } else if (d1 === 46) {
        this.cb.onToggleFreeze?.();
      } else if (d1 === 47) {
        this.cb.onReroll?.();
      } else if (d1 >= 48 && d1 <= 53) {
        this.cb.onSelectWeaponIdx?.(d1 - 48);
      }
    } else if (status === 0x80 || (status === 0x90 && d2 === 0)) {
      if (d1 === 44) this.cb.onPerfFx?.({ tapeStop: false });
      else if (d1 === 45) this.cb.onPerfFx?.({ beatRepeatDiv: 0 });
    } else if (status === 0xb0) {
      const norm = d2 / 127;
      this.lastMidiMsg = `CC ${d1}=${d2}`;
      if (d1 === 1 || d1 === 74) {
        this.cb.onPerfFx?.({ djFilter: norm * 2 - 1 });
      } else if (d1 === 7 || d1 === 16) {
        this.cb.onStemGain?.('kick', norm * 1.15);
      } else if (d1 === 17) {
        this.cb.onStemGain?.('drum', norm * 1.15);
      } else if (d1 === 18) {
        this.cb.onStemGain?.('unstable', norm * 1.15);
      } else if (d1 === 19) {
        this.cb.onStemGain?.('chamber', norm * 0.85);
      } else if (d1 === 20) {
        this.cb.onMorphMix?.(norm);
      }
    }
  }

  pollGamepad() {
    const empty = {
      connected: false,
      fwd: 0,
      strafe: 0,
      lookX: 0,
      lookY: 0,
      jump: false,
      jumpPressed: false,
      firePressed: false,
      altPressed: false,
      dashPressed: false,
      slamPressed: false,
      nextWeapon: false,
      prevWeapon: false,
    };
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return empty;
    const pads = navigator.getGamepads();
    let pad = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) {
        pad = pads[i];
        break;
      }
    }
    if (!pad) {
      this.gamepadConnected = false;
      this.gamepadName = '';
      return empty;
    }

    this.gamepadConnected = true;
    this.gamepadName = (pad.id || 'GAMEPAD').slice(0, 22);

    const btn = (idx) => !!(pad.buttons[idx] && (pad.buttons[idx].pressed || pad.buttons[idx].value > 0.45));
    const rising = (idx) => {
      const cur = btn(idx) ? 1 : 0;
      const was = this.prevButtons[idx] || 0;
      this.prevButtons[idx] = cur;
      return cur === 1 && was === 0;
    };

    const strafe = deadzone(pad.axes[0] || 0);
    const fwd = -deadzone(pad.axes[1] || 0);
    const lookX = deadzone(pad.axes[2] || 0);
    const lookY = deadzone(pad.axes[3] || 0);

    const jumpPressed = rising(0);  // A / Cross
    const dashPressed = rising(1);  // B / Circle
    const slamPressed = rising(3);  // Y / Triangle
    const prevWeapon = rising(4);   // LB / L1
    const nextWeapon = rising(5);   // RB / R1
    const altPressed = rising(6);   // LT / L2
    const firePressed = rising(7);  // RT / R2

    return {
      connected: true,
      fwd,
      strafe,
      lookX,
      lookY,
      jump: btn(0),
      jumpPressed,
      firePressed,
      altPressed,
      dashPressed,
      slamPressed,
      nextWeapon,
      prevWeapon,
    };
  }
}
