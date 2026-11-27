/**
 * Minimal Zero-Text Geometric HUD Overlay for Haecceity // SDF
 *
 * Zero text, zero menus, zero labels on screen. Renders only:
 *  - Crisp 3D-anchored geometric weapon impact sparks & shockwaves
 *  - Subtle audio-erosion ripple ring
 *  - Minimal weapon-colored geometric crosshair + circular 6:NULL excision progress arc
 */

import { computeCameraBasis } from '../sdf/sdf-vm.js';
import { FpsWeaponSystem, WEAPON_DEFS } from './fps-weapons.js';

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
    this.targetIntegrity = 1.0;

    this.weapons = new FpsWeaponSystem();
  }

  setState({ hoverHit, pointerLocked, targetIntegrity }) {
    if (hoverHit !== undefined) this.hoverHit = hoverHit;
    if (typeof pointerLocked === 'boolean') this.pointerLocked = pointerLocked;
    if (typeof targetIntegrity === 'number') this.targetIntegrity = targetIntegrity;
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
    const basis = computeCameraBasis(cam);
    const hoverInst = this.hoverHit?.hit ? this.hoverHit.inst : -1;
    const hoveredByte = (hoverInst >= 0 && tape) ? tape[hoverInst * 4 + 1] : 128;
    const vw = Math.max(320, this.canvas.clientWidth || window.innerWidth);
    const vh = Math.max(200, this.canvas.clientHeight || window.innerHeight);
    return this.weapons.getShaderUniforms(basis, cam.mode === 'fps', {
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

    // 3. Minimal geometric weapon-colored reticle + circular 6:NULL excision progress arc
    if (isFps) {
      const mx = vw * 0.5;
      const my = vh * 0.5;
      const locked = this.hoverHit && this.hoverHit.hit && this.hoverHit.inst >= 0;
      const gap = 4 + this.weapons.recoil * 8;
      const arm = 6;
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
