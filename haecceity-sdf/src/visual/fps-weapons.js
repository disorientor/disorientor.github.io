/**
 * 3D FPS Weapon Physics, Uniform Driver & 3D-Anchored Impact Particle System
 *
 * The weapons and volumetric beams themselves are now RAYMARCHED IN TRUE 3D SDF
 * inside WebGL2 (`sdf-renderer.js`). This module drives:
 *  - Smooth 3D walk bob, mouse-look sway inertia, recoil kickback, weapon equip dip/rise
 *  - Exact 3D world-space barrel muzzle calculation for 3D volumetric beams
 *  - Crisp 3D-anchored surface impact sparks, rings, & hex glyphs
 */

export const WEAPON_DEFS = {
  mutate:  { idx: 1, code: '01:MUT', name: 'STEP-LASER',    twoWord: 'STEP LASER',    color: '#3ad8e8', rgb: [0.23, 0.85, 0.91], accent: '#96f7be', accentRgb: [0.59, 0.97, 0.75], recoil: 0.95 },
  carve:   { idx: 2, code: '02:SUB', name: 'BREAK-SHOTGUN', twoWord: 'BREAK SHOTGUN', color: '#ff5436', rgb: [1.00, 0.33, 0.21], accent: '#ffba52', accentRgb: [1.00, 0.73, 0.32], recoil: 1.55 },
  stretch: { idx: 3, code: '03:±P',  name: 'GRAVITY-GRAB',  twoWord: 'GRAVITY GRAB',  color: '#ece535', rgb: [0.93, 0.90, 0.21], accent: '#ffffff', accentRgb: [1.00, 1.00, 1.00], recoil: 0.65 },
  warp:    { idx: 4, code: '04:WRP', name: 'BLACK-HOLE',    twoWord: 'BLACK HOLE',    color: '#b47cff', rgb: [0.71, 0.49, 1.00], accent: '#3ad8e8', accentRgb: [0.23, 0.85, 0.91], recoil: 1.25 },
  xor:     { idx: 5, code: '05:XOR', name: 'ALU-SCATTER',   twoWord: 'BIT GLITCH',    color: '#a8ff3e', rgb: [0.66, 1.00, 0.24], accent: '#ff48c4', accentRgb: [1.00, 0.28, 0.77], recoil: 1.35 },
  nop:     { idx: 6, code: '06:NUL', name: 'EXCISION-RAIL', twoWord: 'ERASE NODE',    color: '#e4eeeb', rgb: [0.89, 0.93, 0.92], accent: '#ff5436', accentRgb: [1.00, 0.33, 0.21], recoil: 1.22 },
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class FpsWeaponSystem {
  constructor() {
    this.activeTool = 'mutate';
    this.displayTool = 'mutate';
    this.swapPhase = 1.0;
    this.swappingTo = null;

    this.recoil = 0;
    this.muzzleFlash = 0;
    this.chargeHeat = 0;
    this.walkPhase = 0;
    this.walkAmp = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.jumpDip = 0;
    this.time = 0;

    this.sustainBeam = null; // { toolId, target3D, alt, progress }
    this.activeShot = null;  // { toolId, alt, target3D, age, dur }

    this.particles3D = [];
    this.rings3D = [];
  }

  selectWeapon(toolId) {
    if (!WEAPON_DEFS[toolId] || toolId === this.activeTool) return;
    this.activeTool = toolId;
    this.swappingTo = toolId;
    this.sustainBeam = null;
  }

  addLookSway(dx, dy) {
    this.swayX = clamp(this.swayX - dx * 0.42, -22, 22);
    this.swayY = clamp(this.swayY - dy * 0.34, -16, 16);
  }

  setSustainBeam(beam) {
    this.sustainBeam = beam;
    if (beam) {
      this.chargeHeat = Math.min(1.0, Math.max(this.chargeHeat, 0.35 + (beam.progress || 0) * 0.65));
    }
  }

  update(dt, { moveSpeed = 0, velY = 0 } = {}) {
    this.time += dt;
    const targetAmp = clamp(moveSpeed * 0.30, 0, 1);
    this.walkAmp += (targetAmp - this.walkAmp) * Math.min(1, dt * 10);
    this.walkPhase += dt * (2.6 + targetAmp * 8.4);
    this.jumpDip += (clamp(-velY * 0.14, -1.2, 1.2) - this.jumpDip) * Math.min(1, dt * 12);

    this.swayX *= Math.pow(0.04, dt);
    this.swayY *= Math.pow(0.04, dt);
    this.recoil *= Math.pow(0.0014, dt);
    this.muzzleFlash *= Math.pow(0.00025, dt);
    if (!this.sustainBeam) this.chargeHeat *= Math.pow(0.22, dt);

    if (this.swappingTo) {
      this.swapPhase -= dt * 7.2;
      if (this.swapPhase <= 0) {
        this.swapPhase = 0;
        this.displayTool = this.swappingTo;
        this.swappingTo = null;
      }
    } else if (this.swapPhase < 1) {
      this.swapPhase = Math.min(1, this.swapPhase + dt * 6.4);
    }

    if (this.activeShot) {
      this.activeShot.age += dt / this.activeShot.dur;
      if (this.activeShot.age >= 1) this.activeShot = null;
    }

    for (let i = this.particles3D.length - 1; i >= 0; i--) {
      const p = this.particles3D[i];
      p.age += dt / p.dur;
      if (p.age >= 1) {
        this.particles3D.splice(i, 1);
        continue;
      }
      if (p.implode) {
        p.pos[0] += (p.target[0] - p.pos[0]) * Math.min(1, dt * 7.0);
        p.pos[1] += (p.target[1] - p.pos[1]) * Math.min(1, dt * 7.0);
        p.pos[2] += (p.target[2] - p.pos[2]) * Math.min(1, dt * 7.0);
      } else if (p.swirl) {
        const ang = dt * 8.2;
        const rx = p.pos[0] - p.target[0];
        const rz = p.pos[2] - p.target[2];
        const cs = Math.cos(ang), sn = Math.sin(ang);
        p.pos[0] = p.target[0] + (rx * cs - rz * sn) * (1 + dt * 0.85);
        p.pos[2] = p.target[2] + (rx * sn + rz * cs) * (1 + dt * 0.85);
        p.pos[1] += p.vel[1] * dt;
      } else {
        p.pos[0] += p.vel[0] * dt;
        p.pos[1] += p.vel[1] * dt;
        p.pos[2] += p.vel[2] * dt;
        p.vel[1] += (p.gravity ?? -2.4) * dt;
      }
    }

    for (let i = this.rings3D.length - 1; i >= 0; i--) {
      this.rings3D[i].age += dt / this.rings3D[i].dur;
      if (this.rings3D[i].age >= 1) this.rings3D.splice(i, 1);
    }
  }

  /**
   * Compute exact WebGL2 uniforms for the true 3D raymarched FPS weapon & 3D volumetric beam!
   */
  getShaderUniforms(basis, isFps, { hoveredByte = 128, targetIntegrity = 1.0, aspect = 1.6 } = {}) {
    const def = WEAPON_DEFS[this.displayTool] || WEAPON_DEFS.mutate;
    const bobX = Math.sin(this.walkPhase) * this.walkAmp;
    const bobY = Math.abs(Math.cos(this.walkPhase)) * this.walkAmp + this.jumpDip;
    const wScaleX = clamp(aspect / 1.45, 0.56, 1.0);

    // Exact 3D world-space muzzle tip matching the 3D SDF weapon's 3/4 view-space anchor!
    const muzzleDist = 1.02 - this.recoil * 0.092;
    const mRight = (isFps ? 0.25 * wScaleX : 0.40 * wScaleX) + bobX * 0.017 + this.swayX * 0.0020;
    const mUp = (isFps ? -0.19 : -0.30) + bobY * 0.015 + this.swayY * 0.0018;
    const muzzleWorld = [
      basis.ro[0] + basis.forward[0] * muzzleDist + basis.right[0] * mRight + basis.up[0] * mUp,
      basis.ro[1] + basis.forward[1] * muzzleDist + basis.right[1] * mRight + basis.up[1] * mUp,
      basis.ro[2] + basis.forward[2] * muzzleDist + basis.right[2] * mRight + basis.up[2] * mUp,
    ];

    const weaponState = {
      visible: isFps,
      idx: def.idx,
      recoil: this.recoil,
      flash: this.muzzleFlash,
      heat: this.sustainBeam?.toolId === 'nop' ? (this.sustainBeam.progress || 0) : this.chargeHeat,
      swap: this.swapPhase,
      bob: [bobX, bobY, this.walkAmp],
      sway: [this.swayX, this.swayY],
      param: this.displayTool === 'nop' ? targetIntegrity : (hoveredByte / 255.0),
      color: def.rgb,
      accent: def.accentRgb,
    };

    let beamState = { type: 0, alt: 0, age: 0, intensity: 0, start: muzzleWorld, end: muzzleWorld };
    if (this.sustainBeam && this.sustainBeam.target3D) {
      const sbDef = WEAPON_DEFS[this.sustainBeam.toolId] || def;
      beamState = {
        type: sbDef.idx,
        alt: this.sustainBeam.alt ? 1 : 0,
        age: -(this.sustainBeam.progress || 0), // negative = sustained beam mode
        intensity: 1.0,
        start: muzzleWorld,
        end: this.sustainBeam.target3D,
      };
    } else if (this.activeShot && this.activeShot.target3D) {
      const shDef = WEAPON_DEFS[this.activeShot.toolId] || def;
      beamState = {
        type: shDef.idx,
        alt: this.activeShot.alt ? 1 : 0,
        age: this.activeShot.age,
        intensity: clamp(1.0 - this.activeShot.age * 0.92, 0, 1),
        start: muzzleWorld,
        end: this.activeShot.target3D,
      };
    }

    return { weaponState, beamState };
  }

  fire(toolId, hitPos3D, { alt = false, scrubOnly = false, addrHex = '00', excisionComplete = false } = {}) {
    const def = WEAPON_DEFS[toolId] || WEAPON_DEFS.mutate;
    this.recoil = Math.min(1.65, this.recoil + (scrubOnly ? 0.32 : def.recoil));
    this.muzzleFlash = scrubOnly ? 0.45 : 1.0;
    this.chargeHeat = Math.min(1.0, this.chargeHeat + (scrubOnly ? 0.22 : 0.72));

    if (!hitPos3D) return;

    this.activeShot = {
      toolId,
      alt: !!alt,
      target3D: [...hitPos3D],
      age: 0,
      dur: scrubOnly ? 0.16 : (toolId === 'mutate' ? 0.38 : toolId === 'carve' ? 0.34 : toolId === 'warp' ? 0.40 : 0.30),
    };

    if (toolId === 'mutate') {
      this.rings3D.push({ pos: [...hitPos3D], age: 0, dur: 0.56, style: 'hex', color: alt ? def.accent : def.color, maxR: 56 });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        this.particles3D.push({
          pos: [...hitPos3D], target: [...hitPos3D],
          vel: [Math.cos(a) * 2.4, (Math.random() - 0.5) * 2.0, Math.sin(a) * 2.4],
          gravity: 0, age: 0, dur: 0.44 + Math.random() * 0.18,
          color: i % 2 === 0 ? def.color : def.accent, shape: 'diamond', size: 3.5,
        });
      }
    } else if (toolId === 'carve') {
      this.rings3D.push({ pos: [...hitPos3D], age: 0, dur: 0.50, style: alt ? 'hex' : 'implode', color: alt ? '#3ad8e8' : def.color, maxR: 72 });
      for (let i = 0; i < 16; i++) {
        const ox = (Math.random() - 0.5) * 1.4, oy = (Math.random() - 0.5) * 1.4, oz = (Math.random() - 0.5) * 1.4;
        this.particles3D.push({
          pos: alt ? [...hitPos3D] : [hitPos3D[0] + ox, hitPos3D[1] + oy, hitPos3D[2] + oz],
          target: [...hitPos3D],
          vel: alt ? [ox * 2.1, oy * 2.1, oz * 2.1] : [0, 0, 0],
          implode: !alt, gravity: alt ? -1.5 : 0,
          age: 0, dur: 0.36 + Math.random() * 0.2,
          color: alt ? '#96f7be' : (i % 3 === 0 ? '#ffffff' : def.color), shape: 'square', size: 4,
        });
      }
    } else if (toolId === 'stretch') {
      this.rings3D.push({ pos: [...hitPos3D], age: 0, dur: 0.34, style: 'caliper', color: def.color, maxR: 48 });
    } else if (toolId === 'warp') {
      this.rings3D.push({ pos: [...hitPos3D], age: 0, dur: 0.62, style: 'spiral', color: alt ? '#96f7be' : def.color, maxR: 66 });
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const r = 0.25 + (i % 3) * 0.15;
        this.particles3D.push({
          pos: [hitPos3D[0] + Math.cos(a) * r, hitPos3D[1] + (Math.random() - 0.5) * 0.4, hitPos3D[2] + Math.sin(a) * r],
          target: [...hitPos3D], vel: [0, (Math.random() - 0.5) * 2.0, 0], swirl: true,
          age: 0, dur: 0.52 + Math.random() * 0.2,
          color: i % 2 === 0 ? def.color : def.accent, shape: 'diamond', size: 3.5,
        });
      }
    } else if (toolId === 'xor') {
      this.rings3D.push({ pos: [...hitPos3D], age: 0, dur: 0.46, style: 'glitch', color: def.color, accent: def.accent, maxR: 62 });
      for (let i = 0; i < 16; i++) {
        this.particles3D.push({
          pos: [...hitPos3D], target: [...hitPos3D],
          vel: [(Math.random() - 0.5) * 5.0, 0.9 + Math.random() * 2.6, (Math.random() - 0.5) * 5.0],
          gravity: -3.2, age: 0, dur: 0.52 + Math.random() * 0.22,
          color: i % 3 === 0 ? def.accent : def.color,
          shape: i % 2 === 0 ? 'voxel' : 'square', size: 4.5,
        });
      }
    } else if (toolId === 'nop') {
      const isRepair = alt && !excisionComplete;
      this.rings3D.push({
        pos: [...hitPos3D], age: 0, dur: excisionComplete ? 0.72 : 0.44,
        style: isRepair ? 'hex' : 'dissolve',
        color: isRepair ? '#96f7be' : '#ff5436',
        maxR: excisionComplete ? 92 : 52,
      });
      const count = excisionComplete ? 28 : 10;
      for (let i = 0; i < count; i++) {
        this.particles3D.push({
          pos: [
            hitPos3D[0] + (Math.random() - 0.5) * (excisionComplete ? 1.3 : 0.6),
            hitPos3D[1] + (Math.random() - 0.5) * (excisionComplete ? 1.3 : 0.6),
            hitPos3D[2] + (Math.random() - 0.5) * (excisionComplete ? 1.3 : 0.6),
          ],
          target: [...hitPos3D],
          vel: [(Math.random() - 0.5) * 2.2, 0.8 + Math.random() * 2.6, (Math.random() - 0.5) * 2.2],
          implode: isRepair, gravity: isRepair ? 0 : 0.5,
          age: 0, dur: 0.52 + Math.random() * 0.35,
          color: isRepair ? '#96f7be' : (i % 3 === 0 ? '#ff5436' : '#e4eeeb'),
          shape: i % 3 === 0 ? 'diamond' : 'voxel',
          size: 4.5,
        });
      }
    }
  }

  /**
   * Breakcore Shotgun multi-pellet blast + brass shell ejection across 3D step pillars or architecture!
   */
  fireShotgunBlast(centerPos, pelletPositions = [], camBasis = null) {
    this.fire('carve', centerPos, { alt: false });
    this.recoil = 1.65;
    this.muzzleFlash = 1.0;

    // Eject 2 tumbling red/brass 12-gauge shells out the right side of the receiver!
    if (camBasis && camBasis.ro && camBasis.right && camBasis.up && camBasis.forward) {
      for (let s = 0; s < 2; s++) {
        const origin = [
          camBasis.ro[0] + camBasis.forward[0] * 0.72 + camBasis.right[0] * 0.34 - camBasis.up[0] * 0.18,
          camBasis.ro[1] + camBasis.forward[1] * 0.72 + camBasis.right[1] * 0.34 - camBasis.up[1] * 0.18,
          camBasis.ro[2] + camBasis.forward[2] * 0.72 + camBasis.right[2] * 0.34 - camBasis.up[2] * 0.18,
        ];
        this.particles3D.push({
          pos: origin,
          target: origin,
          vel: [
            camBasis.right[0] * (2.6 + s * 0.8) + camBasis.up[0] * (1.8 + s * 0.4),
            camBasis.right[1] * (2.6 + s * 0.8) + camBasis.up[1] * (1.8 + s * 0.4),
            camBasis.right[2] * (2.6 + s * 0.8) + camBasis.up[2] * (1.8 + s * 0.4),
          ],
          gravity: -7.8,
          age: 0,
          dur: 0.58 + s * 0.12,
          color: s === 0 ? '#ff3b30' : '#ffba52',
          shape: 'voxel',
          size: 6.5,
        });
      }
    }

    const targets = pelletPositions.length > 0 ? pelletPositions : (centerPos ? [centerPos] : []);
    for (const pos of targets) {
      if (!pos) continue;
      this.rings3D.push({ pos: [...pos], age: 0, dur: 0.42, style: 'hex', color: '#ffba52', maxR: 54 });
      for (let i = 0; i < 6; i++) {
        this.particles3D.push({
          pos: [...pos],
          target: [...pos],
          vel: [(Math.random() - 0.5) * 6.5, 1.4 + Math.random() * 3.4, (Math.random() - 0.5) * 6.5],
          gravity: -5.2,
          age: 0,
          dur: 0.36 + Math.random() * 0.22,
          color: i % 2 === 0 ? '#ff5436' : '#ffba52',
          shape: 'square',
          size: 4.5,
        });
      }
    }
  }

  /**
   * Black-Hole Freeze Grenade implosion vortex!
   */
  fireBlackHole(hitPos3D) {
    this.fire('warp', hitPos3D, { alt: false });
    if (!hitPos3D) return;
    this.rings3D.push({ pos: [...hitPos3D], age: 0, dur: 1.35, style: 'implode', color: '#b47cff', maxR: 120 });
    this.rings3D.push({ pos: [...hitPos3D], age: 0, dur: 1.25, style: 'spiral', color: '#3ad8e8', maxR: 96 });
    for (let i = 0; i < 28; i++) {
      const ox = (Math.random() - 0.5) * 3.2;
      const oy = (Math.random() - 0.5) * 2.4;
      const oz = (Math.random() - 0.5) * 3.2;
      this.particles3D.push({
        pos: [hitPos3D[0] + ox, hitPos3D[1] + oy, hitPos3D[2] + oz],
        target: [...hitPos3D],
        vel: [0, 0, 0],
        implode: true,
        gravity: 0,
        age: 0,
        dur: 0.9 + Math.random() * 0.55,
        color: i % 3 === 0 ? '#ffffff' : (i % 2 === 0 ? '#b47cff' : '#3ad8e8'),
        shape: 'diamond',
        size: 4.2,
      });
    }
  }

  /**
   * Render ONLY crisp 3D-anchored surface impact sparks & shockwaves (weapon + beam are pure 3D WebGL2!).
   */
  renderImpactSparks(ctx, project3D) {
    for (const ring of this.rings3D) {
      const p = project3D(ring.pos);
      if (!p) continue;
      const a = 1 - ring.age;
      const scale = clamp(3.5 / Math.max(0.8, p.z), 0.35, 1.8);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(p.x, p.y);
      if (ring.style === 'hex') {
        const r = (10 + ring.age * ring.maxR) * scale;
        ctx.strokeStyle = ring.color; ctx.lineWidth = 1.8; ctx.rotate(ring.age * 1.8);
        ctx.beginPath();
        for (let k = 0; k <= 6; k++) {
          const ang = (k / 6) * Math.PI * 2;
          if (k === 0) ctx.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
          else ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
        }
        ctx.stroke();
      } else if (ring.style === 'implode') {
        const r = Math.max(4, (1 - ring.age) * ring.maxR * scale);
        ctx.strokeStyle = ring.color; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
      } else if (ring.style === 'caliper') {
        const r = (12 + ring.age * ring.maxR) * scale;
        ctx.strokeStyle = ring.color; ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-r, -8); ctx.lineTo(-r, 8);
        ctx.moveTo(r, -8); ctx.lineTo(r, 8);
        ctx.stroke();
      } else if (ring.style === 'spiral') {
        ctx.strokeStyle = ring.color; ctx.lineWidth = 1.6; ctx.rotate(ring.age * 7);
        ctx.beginPath();
        for (let i = 0; i < 24; i++) {
          const t = i / 23;
          const rad = t * ring.maxR * (0.4 + ring.age * 0.8) * scale;
          const ang = t * Math.PI * 4;
          if (i === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
          else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        }
        ctx.stroke();
      } else if (ring.style === 'glitch') {
        const r = (14 + ring.age * ring.maxR) * scale;
        ctx.strokeStyle = ring.color; ctx.lineWidth = 1.4;
        ctx.strokeRect(-r, -r * 0.6, r * 2, r * 1.2);
        if (ring.accent) { ctx.strokeStyle = ring.accent; ctx.strokeRect(-r * 0.7 + 5, -r * 0.8 - 3, r * 1.4, r * 1.6); }
      } else {
        const r = (8 + ring.age * ring.maxR) * scale;
        ctx.strokeStyle = ring.color; ctx.lineWidth = 1.8; ctx.setLineDash([5, 5]);
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    for (const pt of this.particles3D) {
      const p = project3D(pt.pos);
      if (!p) continue;
      const a = 1 - pt.age;
      const sc = clamp(3.2 / Math.max(0.7, p.z), 0.4, 1.7);
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      ctx.strokeStyle = pt.color;
      if (pt.shape === 'diamond') {
        const s = pt.size * sc;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s); ctx.lineTo(p.x + s, p.y);
        ctx.lineTo(p.x, p.y + s); ctx.lineTo(p.x - s, p.y);
        ctx.closePath(); ctx.fill();
      } else if (pt.shape === 'voxel') {
        const s = Math.max(2, 5 * sc * (1 - pt.age * 0.35));
        ctx.lineWidth = 1.2;
        ctx.strokeRect(p.x - s * 0.5, p.y - s * 0.5, s, s);
      } else {
        const s = pt.size * sc;
        ctx.fillRect(p.x - s * 0.5, p.y - s * 0.5, s, s);
      }
    }
    ctx.restore();
  }
}
