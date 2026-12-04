/**
 * Minimal Zero-Text Geometric HUD Overlay for Haecceity // SDF
 *
 * Strictly zero text, zero menus, zero labels on screen. Renders only:
 *  - Crisp 3D-anchored geometric weapon impact sparks & shockwaves
 *  - Subtle audio-erosion ripple ring & 3D Acoustic Sonar ray bounce nodes
 *  - Minimal weapon-colored geometric crosshair with beat-sync crit pulse,
 *    Combo Overclock pips, Dash charge ticks, and 6:NULL excision progress arc
 */

import { computeCameraBasis } from '../sdf/sdf-vm.js';
import { FpsWeaponSystem, WEAPON_DEFS } from './fps-weapons.js?v=2';

function project3D(pt, basis, vw, vh) {
  const dx = pt[0] - basis.ro[0];
  const dy = pt[1] - basis.ro[1];
  const dz = pt[2] - basis.ro[2];
  const z = dx * basis.forward[0] + dy * basis.forward[1] + dz * basis.forward[2];
  if (z <= 0.15) return null;
  const x = dx * basis.right[0] + dy * basis.right[1] + dz * basis.right[2];
  const y = dx * basis.up[0] + dy * basis.up[1] + dz * basis.up[2];
  const aspect = vw / Math.max(1, vh);
  const ndcX = (x * basis.fovScale) / (z * aspect);
  const ndcY = (y * basis.fovScale) / z;
  return {
    x: (ndcX * 0.5 + 0.5) * vw,
    y: (0.5 - ndcY * 0.5) * vh,
    z,
  };
}

export class SdfHudOverlay {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.pointerLocked = false;
    this.cursor = { x: -100, y: -100, inside: false };
    this.hoverHit = null;
    this.writeRing = null;
    this.sonarNodes = [];
    this.sonarAge = 0;
    this.targetIntegrity = 1.0;

    // Diegetic rhythmic & kinetic indicators + visible 3D sound source tags
    this.beatPhase = 0;
    this.onBeatNow = false;
    this.critFlash = 0;
    this.combo = 0;
    this.dashCharges = 2;
    this.cinemaMode = false;
    this.soundMarkers = []; // [{ id, label, color, pos, peak, muted, solo, hovered, summary }]
    this.hoveredStepPillar = null; // { step, pos, summary }

    this.weapons = new FpsWeaponSystem();
  }

  setState({ hoverHit, pointerLocked, targetIntegrity, beatPhase, onBeatNow, combo, dashCharges, cinemaMode, soundMarkers, hoveredStepPillar }) {
    if (hoverHit !== undefined) this.hoverHit = hoverHit;
    if (typeof pointerLocked === 'boolean') this.pointerLocked = pointerLocked;
    if (typeof targetIntegrity === 'number') this.targetIntegrity = targetIntegrity;
    if (typeof beatPhase === 'number') this.beatPhase = beatPhase;
    if (typeof onBeatNow === 'boolean') this.onBeatNow = onBeatNow;
    if (typeof combo === 'number') this.combo = combo;
    if (typeof dashCharges === 'number') this.dashCharges = dashCharges;
    if (typeof cinemaMode === 'boolean') this.cinemaMode = cinemaMode;
    if (Array.isArray(soundMarkers)) this.soundMarkers = soundMarkers;
    if (hoveredStepPillar !== undefined) this.hoveredStepPillar = hoveredStepPillar;
  }

  triggerCritFlash() {
    this.critFlash = 1.0;
  }

  triggerSonarNodes(rays) {
    if (!Array.isArray(rays)) return;
    this.sonarNodes = rays.filter((r) => r.hit && Array.isArray(r.pos)).map((r) => [...r.pos]);
    this.sonarAge = 0.01;
  }

  setCursor(x, y, inside) {
    this.cursor.x = x;
    this.cursor.y = y;
    this.cursor.inside = inside;
  }

  triggerWriteRing(pos3D) {
    if (!pos3D) return;
    this.writeRing = { pos: pos3D, age: 0 };
  }

  stepWeaponsAndGetUniforms(cam, tape, dt, motion) {
    this.weapons.update(dt, motion);
    this.critFlash = Math.max(0, this.critFlash - dt * 4.5);
    if (this.sonarAge > 0) {
      this.sonarAge += dt * 0.85;
      if (this.sonarAge >= 1.0) {
        this.sonarAge = 0;
        this.sonarNodes = [];
      }
    }
    const basis = computeCameraBasis(cam);
    const hoverInst = this.hoverHit?.hit ? this.hoverHit.inst : -1;
    const hoveredByte = (hoverInst >= 0 && tape) ? tape[hoverInst * 4 + 1] : 128;
    const vw = Math.max(320, this.canvas.clientWidth || window.innerWidth);
    const vh = Math.max(200, this.canvas.clientHeight || window.innerHeight);
    return this.weapons.getShaderUniforms(basis, cam.mode === 'fps' && !this.cinemaMode, {
      hoveredByte,
      targetIntegrity: this.targetIntegrity,
      aspect: vw / vh,
    });
  }

  render(cam) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const vw = Math.max(320, this.canvas.clientWidth || window.innerWidth);
    const vh = Math.max(200, this.canvas.clientHeight || window.innerHeight);
    const w = Math.floor(vw * dpr);
    const h = Math.floor(vh * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, vw, vh);

    const basis = computeCameraBasis(cam);
    const proj = (pt) => project3D(pt, basis, vw, vh);
    const isFps = cam.mode === 'fps';
    const wDef = WEAPON_DEFS[this.weapons.activeTool] || WEAPON_DEFS.mutate;

    // 1. Crisp 3D-Anchored Geometric Impact Sparks & Shockwaves
    this.weapons.renderImpactSparks(ctx, proj);

    // 2. Subtle audio-erosion ripple at 3D hit point
    if (this.writeRing) {
      this.writeRing.age += 0.055;
      if (this.writeRing.age >= 1) {
        this.writeRing = null;
      } else {
        const p = proj(this.writeRing.pos);
        if (p) {
          ctx.strokeStyle = `rgba(255, 84, 54, ${(1 - this.writeRing.age) * 0.72})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 5 + this.writeRing.age * 40, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    // 2b. 3D Acoustic Sonar Ray Bounce Nodes (when Sonar Ping [I] is active)
    if (this.sonarAge > 0 && this.sonarNodes.length > 0) {
      const alpha = (1.0 - this.sonarAge) * 0.85;
      ctx.strokeStyle = `rgba(82, 250, 214, ${alpha})`;
      ctx.lineWidth = 1.4;
      for (const pos of this.sonarNodes) {
        const p = proj(pos);
        if (!p) continue;
        const r = 4 + this.sonarAge * 14;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - r);
        ctx.lineTo(p.x + r, p.y);
        ctx.lineTo(p.x, p.y + r);
        ctx.lineTo(p.x - r, p.y);
        ctx.closePath();
        ctx.stroke();
      }
    }

    // 2c. Visible 3D Sound Source Markers (see where every sound comes from + live VU level + edit state!)
    if (!this.cinemaMode && this.soundMarkers.length > 0) {
      ctx.save();
      ctx.font = '10px "Departure Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      for (const m of this.soundMarkers) {
        const p = proj(m.pos);
        if (!p || p.x < -60 || p.x > vw + 60 || p.y < -40 || p.y > vh + 40) continue;
        const alpha = m.muted ? 0.36 : (m.hovered ? 1.0 : 0.78);
        const rad = Math.max(10, Math.min(28, (34 / Math.max(1.2, p.z)) * (1 + (m.peak || 0) * 0.25)));
        ctx.globalAlpha = alpha;

        // Corner ticks bracketing the 3D sound source beacon
        ctx.strokeStyle = m.hovered ? '#ffffff' : m.color;
        ctx.lineWidth = m.hovered ? 1.6 : 1.1;
        const tk = Math.max(4, rad * 0.35);
        ctx.beginPath();
        ctx.moveTo(p.x - rad, p.y - rad + tk); ctx.lineTo(p.x - rad, p.y - rad); ctx.lineTo(p.x - rad + tk, p.y - rad);
        ctx.moveTo(p.x + rad - tk, p.y - rad); ctx.lineTo(p.x + rad, p.y - rad); ctx.lineTo(p.x + rad, p.y - rad + tk);
        ctx.moveTo(p.x - rad, p.y + rad - tk); ctx.lineTo(p.x - rad, p.y + rad); ctx.lineTo(p.x - rad + tk, p.y + rad);
        ctx.moveTo(p.x + rad - tk, p.y + rad); ctx.lineTo(p.x + rad, p.y + rad); ctx.lineTo(p.x + rad, p.y + rad - tk);
        ctx.stroke();

        // Crisp label above beacon
        const tag = m.muted ? `${m.label} [M]` : (m.solo ? `${m.label} [S]` : m.label);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
        const tw = ctx.measureText(tag).width + 8;
        ctx.fillRect(p.x - tw * 0.5, p.y - rad - 15, tw, 12);
        ctx.fillStyle = m.hovered ? '#ffffff' : m.color;
        ctx.fillText(tag, p.x, p.y - rad - 4);

        // Live horizontal VU peak meter right below the label
        const barW = Math.max(26, tw - 4);
        const bx = p.x - barW * 0.5;
        const by = p.y + rad + 4;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.68)';
        ctx.fillRect(bx, by, barW, 3);
        const fillW = Math.min(1, Math.max(0, m.peak || 0)) * barW;
        ctx.fillStyle = m.muted ? 'rgba(180,180,180,0.3)' : m.color;
        ctx.fillRect(bx, by, fillW, 3);

        // Show live parameter summary directly under hovered sound source
        if (m.hovered && m.summary) {
          ctx.font = '9px "Departure Mono", ui-monospace, monospace';
          const sw = ctx.measureText(m.summary).width + 10;
          ctx.fillStyle = 'rgba(5, 8, 12, 0.85)';
          ctx.fillRect(p.x - sw * 0.5, by + 6, sw, 13);
          ctx.fillStyle = '#e4eeeb';
          ctx.fillText(m.summary, p.x, by + 17);
          ctx.font = '10px "Departure Mono", ui-monospace, monospace';
        }
      }
      ctx.restore();
    }

    // 2d. Hovered 3D Step Ring Pillar Target Bracket & Live Step Label!
    if (!this.cinemaMode && this.hoveredStepPillar && this.hoveredStepPillar.pos) {
      const sp = proj(this.hoveredStepPillar.pos);
      if (sp) {
        ctx.save();
        ctx.font = '10px "Departure Mono", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        const rad = 16;
        ctx.strokeStyle = wDef.color;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(sp.x - rad, sp.y - rad + 5); ctx.lineTo(sp.x - rad, sp.y - rad); ctx.lineTo(sp.x - rad + 5, sp.y - rad);
        ctx.moveTo(sp.x + rad - 5, sp.y - rad); ctx.lineTo(sp.x + rad, sp.y - rad); ctx.lineTo(sp.x + rad, sp.y - rad + 5);
        ctx.moveTo(sp.x - rad, sp.y + rad - 5); ctx.lineTo(sp.x - rad, sp.y + rad); ctx.lineTo(sp.x - rad + 5, sp.y + rad);
        ctx.moveTo(sp.x + rad - 5, sp.y + rad); ctx.lineTo(sp.x + rad, sp.y + rad); ctx.lineTo(sp.x + rad, sp.y + rad - 5);
        ctx.stroke();

        const stepNum = String(this.hoveredStepPillar.step + 1).padStart(2, '0');
        const label = `STEP ${stepNum} · ${this.hoveredStepPillar.summary || 'EMPTY'}`;
        const tw = ctx.measureText(label).width + 12;
        ctx.fillStyle = 'rgba(4, 8, 12, 0.88)';
        ctx.fillRect(sp.x - tw * 0.5, sp.y - rad - 18, tw, 15);
        ctx.strokeStyle = wDef.color;
        ctx.lineWidth = 1;
        ctx.strokeRect(sp.x - tw * 0.5, sp.y - rad - 18, tw, 15);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, sp.x, sp.y - rad - 5);
        ctx.restore();
      }
    }

    // 3. Minimal geometric weapon-colored reticle + beat window + combo pips + dash ticks
    if (isFps && !this.cinemaMode) {
      const mx = vw * 0.5;
      const my = vh * 0.5;
      const locked = this.hoverHit && this.hoverHit.hit && this.hoverHit.inst >= 0;
      const gap = 4 + this.weapons.recoil * 8;
      const arm = 6;
      if (this.weapons.activeTool === 'carve') {
        // Wide 12-gauge circular buckshot spread reticle for 2 · BREAK SHOTGUN!
        const spreadR = 24 + this.weapons.recoil * 18;
        ctx.save();
        ctx.strokeStyle = locked ? wDef.color : 'rgba(255, 138, 82, 0.72)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(mx, my, spreadR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(mx - spreadR - 6, my); ctx.lineTo(mx - spreadR + 2, my);
        ctx.moveTo(mx + spreadR - 2, my); ctx.lineTo(mx + spreadR + 6, my);
        ctx.moveTo(mx, my - spreadR - 6); ctx.lineTo(mx, my - spreadR + 2);
        ctx.moveTo(mx, my + spreadR - 2); ctx.lineTo(mx, my + spreadR + 6);
        ctx.stroke();
        ctx.fillStyle = wDef.accent;
        ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
        ctx.restore();
      } else {
        ctx.strokeStyle = locked ? wDef.color : 'rgba(228, 238, 235, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(mx - gap - arm, my); ctx.lineTo(mx - gap, my);
        ctx.moveTo(mx + gap, my); ctx.lineTo(mx + gap + arm, my);
        ctx.moveTo(mx, my - gap - arm); ctx.lineTo(mx, my - gap);
        ctx.moveTo(mx, my + gap); ctx.lineTo(mx, my + gap + arm);
        ctx.stroke();
        ctx.fillStyle = wDef.accent;
        ctx.fillRect(mx - 1, my - 1, 2, 2);
      }

      // Subtle beat-sync converging geometric pulse (shows exact On-Beat Crit window!)
      const beatDist = 1.0 - (this.beatPhase % 1);
      const pulseR = 9 + beatDist * 11;
      ctx.strokeStyle = this.onBeatNow
        ? 'rgba(236, 229, 53, 0.55)'
        : 'rgba(58, 216, 232, 0.16)';
      ctx.lineWidth = this.onBeatNow ? 1.5 : 1.0;
      ctx.beginPath();
      ctx.arc(mx, my, pulseR, 0, Math.PI * 2);
      ctx.stroke();

      // Golden On-Beat Harmonic Crit diamond flash
      if (this.critFlash > 0.02) {
        const cr = 12 + (1 - this.critFlash) * 18;
        ctx.strokeStyle = `rgba(255, 236, 82, ${this.critFlash * 0.92})`;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(mx, my - cr);
        ctx.lineTo(mx + cr, my);
        ctx.lineTo(mx, my + cr);
        ctx.lineTo(mx - cr, my);
        ctx.closePath();
        ctx.stroke();
      }

      // Dash Charge micro-ticks (2 crisp bars flanking reticle)
      for (let d = 0; d < 2; d++) {
        const dx = d === 0 ? -18 : 18;
        const ready = this.dashCharges > d;
        ctx.fillStyle = ready ? 'rgba(58, 216, 232, 0.72)' : 'rgba(228, 238, 235, 0.14)';
        ctx.fillRect(mx + dx - 1, my - 4, 2, 8);
      }

      // Combo Overclock geometric diamond pips under crosshair (zero text!)
      if (this.combo > 0) {
        const pips = Math.min(12, this.combo);
        const span = (pips - 1) * 7;
        for (let k = 0; k < pips; k++) {
          const px = mx - span * 0.5 + k * 7;
          const py = my + 24;
          ctx.fillStyle = this.combo >= 8 ? '#ff487c' : (this.combo >= 4 ? '#ece535' : '#3ad8e8');
          ctx.beginPath();
          ctx.moveTo(px, py - 2.6);
          ctx.lineTo(px + 2.6, py);
          ctx.lineTo(px, py + 2.6);
          ctx.lineTo(px - 2.6, py);
          ctx.closePath();
          ctx.fill();
        }
      }

      if (locked && this.targetIntegrity < 0.99) {
        const intg = Math.max(0, Math.min(1, this.targetIntegrity));
        ctx.strokeStyle = intg < 0.45 ? '#ff5436' : '#e4eeeb';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(mx, my, 15, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * intg);
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}
