/**
 * World Entities Manager (`world-entities.js`)
 *
 * Manages all interactive 3D SDF gameplay elements per sector within a strict
 * fixed uniform budget (guaranteed 60fps raymarching):
 *  - MAX_ENEMIES = 6 active SDF entities per sector:
 *      1: Clock-Leech   — fast orbiting polyhedron, hijacks IDM stutter/hat-mute when close
 *      2: Tape-Worm     — serpentine metaball worm, actively erodes the 128-byte sector tape
 *      3: Sub-Warden    — heavy hovering monolith, fires jumpable kick-synced SDF shockwaves
 *      4: Boss Core     — Convergence Boss reactor (spawns in Convergence Sectors)
 *      5: Boss Limb     — 4 orbiting stem-limbs (Kick, Break/Drums, Unstable, FX)
 *  - MAX_PADS = 2 kick-synced Jump Pads per sector for verticality & mid-air combat
 *  - Distant Convergence Sky Beacon pointing toward the nearest undefeated Boss sector
 *
 * Weapon-specific combat reactions (zero floating HP bars — damage reads directly from SDF!):
 *  - 1:MUT -> mutates enemy timbre/orbit + moderate damage + triggers drum fill
 *  - 2:SUB -> carves chunks out of the enemy's SDF (`carveAmt`) + thins its audio intrusion
 *  - 3:±P  -> shrinks/stretches enemy radius (shrinking makes it fragile)
 *  - 4:WRP -> twists & stuns enemy in place for 2.5s (interrupts Worm erosion / Warden charge)
 *  - 5:XOR -> bit-scatter burst damage + glitch stagger
 *  - 6:NULL -> sustained containment drain / instant execute -> 2.5s Overclock Amen break drop!
 */

import { SECTOR_SIZE, applyAudioErosion, computeCameraBasis, sectorHash16 } from '../sdf/sdf-vm.js';

export const MAX_ENEMIES = 6;
export const MAX_PADS = 2;

export const ENEMY_TYPE = {
  LEECH: 1,
  WORM: 2,
  WARDEN: 3,
  BOSS_CORE: 4,
  BOSS_LIMB: 5,
  SIREN: 6,
  WRAITH: 7,
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function hash01(seed, salt) {
  let h = (Math.imul(seed ^ (salt * 0x9e3779b1), 0x85ebca6b) >>> 0);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Deterministic check: is (sx, sz) a Convergence Boss sector?
 * Never spawns at origin (0,0); spawns on a sparse diamond lattice ~2-3 sectors out.
 */
export function isConvergenceSector(sx, sz) {
  if (sx === 0 && sz === 0) return false;
  const dist = Math.abs(sx) + Math.abs(sz);
  if (dist < 2) return false;
  return (((sx * 3 + sz * 5) % 4) + 4) % 4 === 0 && (Math.abs(sx) % 2 === 0 || Math.abs(sz) % 2 === 0);
}

/**
 * Find the nearest undefeated Convergence Boss sector for the Sky Beacon.
 */
export function findNearestBeaconSector(sx, sz, defeatedKeys) {
  let best = null;
  let bestD2 = Infinity;
  for (let dx = -4; dx <= 4; dx++) {
    for (let dz = -4; dz <= 4; dz++) {
      const cx = sx + dx;
      const cz = sz + dz;
      if (!isConvergenceSector(cx, cz)) continue;
      const key = `${cx},${cz}`;
      if (defeatedKeys.has(key)) continue;
      const d2 = dx * dx + dz * dz;
      if (d2 > 0 && d2 < bestD2) {
        bestD2 = d2;
        best = { sx: cx, sz: cz, key, worldX: cx * SECTOR_SIZE, worldZ: cz * SECTOR_SIZE };
      }
    }
  }
  return best;
}

export class WorldEntityManager {
  constructor() {
    this.sectorEntities = new Map();
    this.sectorPads = new Map();
    this.defeatedBosses = new Set();

    this.activeSectorKey = '0,0';
    this.activeOrigin = [0, 0, 0];
    this.activeEntities = [];
    this.activePads = [];
    this.beacon = null;

    // Active expanding jumpable shockwave ring (from Sub-Warden, Boss, or Player Ground-Slam!)
    this.shockwave = {
      active: false,
      x: 0,
      z: 0,
      radius: 0,
      maxRadius: 9.5,
      speed: 5.4,
      intensity: 0,
      hitPlayer: false,
      isPlayer: false,
    };

    // Dimensional Portal Rift spawned when a Convergence Boss is defeated
    this.sectorPortals = new Map();
    this.activePortal = null;
    this.portalCooldown = 0;

    // Rhythm-synced Combo Escalation (0..12)
    this.combo = 0;
    this.comboTimer = 0;

    // Live combat audio state fed into `applyHaecceityBreakToFrame`
    this.combatState = {
      hasEnemies: false,
      leechThreat: 0,
      wormThreat: 0,
      wardenCharge: 0,
      sirenThreat: 0,
      wraithThreat: 0,
      overclock: 0,
      hitFlash: 0,
      combo: 0,
      bossLimbs: null,
      isBossSector: false,
    };

    // Pre-allocated uniform arrays for WebGL2 renderer
    this.entPosR = new Float32Array(MAX_ENEMIES * 4);
    this.entMeta = new Float32Array(MAX_ENEMIES * 4);
    this.padPos = new Float32Array(MAX_PADS * 4);
    this.shockwaveVec = new Float32Array(4);
    this.beaconVec = new Float32Array(4);
    this.portalVec = new Float32Array(4); // (x, y, z, radius/active)

    this.padCooldown = 0;
    this.knockbackVel = [0, 0, 0];
    this.screenShake = 0;
  }

  resetAll() {
    this.sectorEntities.clear();
    this.sectorPads.clear();
    this.sectorPortals.clear();
    this.defeatedBosses.clear();
    this.activePortal = null;
    this.shockwave.active = false;
    this.shockwave.intensity = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.combatState.overclock = 0;
    this.combatState.hitFlash = 0;
    this.combatState.combo = 0;
  }

  enterSector(sx, sz, worldSeed, floorH = -1.65) {
    const key = `${sx},${sz}`;
    this.activeSectorKey = key;
    this.activeOrigin = [sx * SECTOR_SIZE, 0, sz * SECTOR_SIZE];
    const seed = sectorHash16(worldSeed, sx, sz);

    // 1. Spawn or retrieve Kick-Synced Jump Pads (2 per sector)
    if (!this.sectorPads.has(key)) {
      const pads = [];
      for (let i = 0; i < MAX_PADS; i++) {
        const ang = hash01(seed, 11 + i * 7) * Math.PI * 2;
        const rad = 2.6 + hash01(seed, 19 + i * 13) * 2.5;
        pads.push({
          x: this.activeOrigin[0] + Math.cos(ang) * rad,
          y: floorH + 0.04,
          z: this.activeOrigin[2] + Math.sin(ang) * rad,
          radius: 0.72,
          boost: 8.6 + i * 1.1,
        });
      }
      this.sectorPads.set(key, pads);
    }
    this.activePads = this.sectorPads.get(key);

    // 2. Spawn or retrieve Sector Enemies / Convergence Boss
    if (!this.sectorEntities.has(key)) {
      const ents = [];
      const isBoss = isConvergenceSector(sx, sz) && !this.defeatedBosses.has(key);

      if (isBoss) {
        // Convergence Boss Core (slot 0) + 4 Stem Limbs (slots 1..4)
        ents.push({
          id: `${key}:boss`,
          type: ENEMY_TYPE.BOSS_CORE,
          alive: true,
          x: this.activeOrigin[0],
          y: floorH + 2.4,
          z: this.activeOrigin[2],
          baseRadius: 1.05,
          radius: 1.05,
          hp: 10.0,
          maxHp: 10.0,
          flash: 0,
          stun: 0,
          carveAmt: 0,
          phase: 0,
          charge: 0,
          stemIdx: -1,
        });
        for (let limb = 0; limb < 4; limb++) {
          const ang = (limb / 4) * Math.PI * 2;
          ents.push({
            id: `${key}:limb:${limb}`,
            type: ENEMY_TYPE.BOSS_LIMB,
            alive: true,
            x: this.activeOrigin[0] + Math.cos(ang) * 2.35,
            y: floorH + 2.25,
            z: this.activeOrigin[2] + Math.sin(ang) * 2.35,
            baseRadius: 0.56,
            radius: 0.56,
            hp: 3.4,
            maxHp: 3.4,
            flash: 0,
            stun: 0,
            carveAmt: 0,
            phase: ang,
            charge: 0,
            stemIdx: limb, // 0=Kick, 1=Drums/Break, 2=Unstable, 3=FX
          });
        }
      } else {
        // Normal sector: 2-4 varied musical parasites!
        // Origin sector (0,0) starts with 1 Leech + 1 Sub-Warden so combat is immediately discoverable
        const isOrigin = sx === 0 && sz === 0;
        const count = isOrigin ? 2 : 2 + Math.floor(hash01(seed, 31) * 3); // 2..4
        for (let i = 0; i < count && i < MAX_ENEMIES; i++) {
          let type = ENEMY_TYPE.LEECH;
          if (isOrigin) {
            type = i === 0 ? ENEMY_TYPE.LEECH : ENEMY_TYPE.WARDEN;
          } else {
            const r = hash01(seed, 41 + i * 17);
            if (r < 0.28) type = ENEMY_TYPE.LEECH;
            else if (r < 0.48) type = ENEMY_TYPE.WORM;
            else if (r < 0.68) type = ENEMY_TYPE.WARDEN;
            else if (r < 0.85) type = ENEMY_TYPE.SIREN;
            else type = ENEMY_TYPE.WRAITH;
          }

          const ang = hash01(seed, 71 + i * 23) * Math.PI * 2;
          const dist = isOrigin ? (i === 0 ? 3.8 : 4.8) : (2.4 + hash01(seed, 89 + i * 11) * 3.1);
          const baseY = type === ENEMY_TYPE.WORM
            ? floorH + 0.55
            : type === ENEMY_TYPE.WARDEN
              ? floorH + 1.65
              : type === ENEMY_TYPE.SIREN
                ? floorH + 2.35
                : floorH + 1.45 + hash01(seed, 101 + i) * 0.9;
          const baseRadius = type === ENEMY_TYPE.WARDEN ? 0.74
            : type === ENEMY_TYPE.WORM ? 0.62
              : type === ENEMY_TYPE.SIREN ? 0.58
                : type === ENEMY_TYPE.WRAITH ? 0.52
                  : 0.46;
          const maxHp = type === ENEMY_TYPE.WARDEN ? 4.8
            : type === ENEMY_TYPE.SIREN ? 3.4
              : type === ENEMY_TYPE.WORM ? 3.2
                : type === ENEMY_TYPE.WRAITH ? 2.8
                  : 2.0;

          ents.push({
            id: `${key}:e:${i}`,
            type,
            alive: true,
            x: this.activeOrigin[0] + Math.cos(ang) * dist,
            y: baseY,
            z: this.activeOrigin[2] + Math.sin(ang) * dist,
            homeX: this.activeOrigin[0] + Math.cos(ang) * dist,
            homeY: baseY,
            homeZ: this.activeOrigin[2] + Math.sin(ang) * dist,
            baseRadius,
            radius: baseRadius,
            hp: maxHp,
            maxHp,
            flash: 0,
            stun: 0,
            carveAmt: 0,
            phase: hash01(seed, 131 + i) * Math.PI * 2,
            charge: hash01(seed, 151 + i) * 0.4,
            erodeTimer: 2.2 + hash01(seed, 171 + i) * 2.5,
            mutated: false,
          });
        }
      }

      this.sectorEntities.set(key, ents);
    }

    this.activeEntities = this.sectorEntities.get(key);
    this.activePortal = this.sectorPortals.get(key) || null;
    this.beacon = findNearestBeaconSector(sx, sz, this.defeatedBosses);
    this.shockwave.active = false;
    this.shockwave.intensity = 0;
    this.packUniforms(0);
  }

  /**
   * Ray-sphere pick against all alive enemies in the current sector.
   */
  pickEnemyAtNdc(cam, ndcX, ndcY, aspect) {
    const basis = computeCameraBasis(cam);
    const ux = ndcX * aspect;
    const uy = ndcY;
    let rdx = basis.forward[0] * basis.fovScale + basis.right[0] * ux + basis.up[0] * uy;
    let rdy = basis.forward[1] * basis.fovScale + basis.right[1] * ux + basis.up[1] * uy;
    let rdz = basis.forward[2] * basis.fovScale + basis.right[2] * ux + basis.up[2] * uy;
    const inv = 1 / Math.max(1e-6, Math.hypot(rdx, rdy, rdz));
    rdx *= inv; rdy *= inv; rdz *= inv;

    const rox = basis.ro[0], roy = basis.ro[1], roz = basis.ro[2];
    let bestT = Infinity;
    let bestEnt = null;

    for (let i = 0; i < this.activeEntities.length; i++) {
      const e = this.activeEntities[i];
      if (!e.alive) continue;
      const ocx = rox - e.x;
      const ocy = roy - e.y;
      const ocz = roz - e.z;
      const b = ocx * rdx + ocy * rdy + ocz * rdz;
      const hitR = e.radius * 1.24; // generous reticle magnetism for kinetic FPS feel
      const c = ocx * ocx + ocy * ocy + ocz * ocz - hitR * hitR;
      const disc = b * b - c;
      if (disc < 0) continue;
      const t = -b - Math.sqrt(disc);
      if (t > 0.25 && t < bestT) {
        bestT = t;
        bestEnt = e;
      }
    }

    if (!bestEnt) return null;
    return {
      hit: true,
      entity: bestEnt,
      t: bestT,
      pos: [rox + rdx * bestT, roy + rdy * bestT, roz + rdz * bestT],
    };
  }

  /**
   * Apply a weapon shot to a targeted enemy with weapon-specific mechanics & On-Beat Crit Combos!
   */
  hitEnemy(entity, toolId, { alt = false, dt = 0, onBeat = false } = {}) {
    if (!entity || !entity.alive) return { killed: false, dmg: 0 };

    // Boss core takes reduced damage while stem limbs are still intact
    let dmgMult = 1.0;
    if (entity.type === ENEMY_TYPE.BOSS_CORE) {
      const limbsAlive = this.activeEntities.filter((e) => e.type === ENEMY_TYPE.BOSS_LIMB && e.alive).length;
      if (limbsAlive > 0) dmgMult = 0.28;
    }

    const onBeatCrit = !!onBeat && dt === 0;
    if (onBeatCrit) {
      dmgMult *= 1.55;
      this.combo = Math.min(12, this.combo + 1);
      this.comboTimer = 5.5;
    }

    let dmg = 1.0;
    let eventKind = 'hit';

    if (toolId === 'mutate') {
      dmg = alt ? 0.75 : 0.95;
      entity.mutated = !entity.mutated;
      entity.phase += 1.4;
      eventKind = 'mutate';
    } else if (toolId === 'carve') {
      dmg = alt ? 1.25 : 1.45;
      entity.carveAmt = clamp(entity.carveAmt + 0.34, 0, 1.0);
      entity.radius = Math.max(entity.baseRadius * 0.55, entity.radius * 0.90);
      eventKind = 'carve';
    } else if (toolId === 'stretch') {
      const step = dt > 0 ? dt * 2.2 : 0.65;
      dmg = step;
      if (alt) {
        entity.radius = Math.max(entity.baseRadius * 0.48, entity.radius - step * 0.16);
      } else {
        entity.radius = Math.min(entity.baseRadius * 1.38, entity.radius + step * 0.10);
      }
      eventKind = 'stretch';
    } else if (toolId === 'warp') {
      dmg = 0.85;
      entity.stun = Math.max(entity.stun, 2.6);
      entity.charge = Math.max(0, entity.charge - 0.55);
      eventKind = 'stun';
    } else if (toolId === 'xor') {
      dmg = 1.75;
      entity.stun = Math.max(entity.stun, 0.55);
      eventKind = 'xor';
    } else if (toolId === 'nop') {
      dmg = dt > 0 ? dt * 3.1 : (entity.hp <= 1.6 ? entity.hp + 0.1 : 1.15);
      eventKind = 'banish';
    }

    entity.hp -= dmg * dmgMult;
    entity.flash = 1.0;
    this.combatState.hitFlash = Math.max(this.combatState.hitFlash, 0.85);

    // Mirror-Wraith blinks to a flanking angle on hit unless stunned with 4:WRP!
    if (entity.type === ENEMY_TYPE.WRAITH && entity.hp > 0 && entity.stun <= 0.1 && dt === 0) {
      const blinkAng = entity.phase + 2.1;
      entity.x = clamp(this.activeOrigin[0] + Math.cos(blinkAng) * 3.8, this.activeOrigin[0] - 5.2, this.activeOrigin[0] + 5.2);
      entity.z = clamp(this.activeOrigin[2] + Math.sin(blinkAng) * 3.8, this.activeOrigin[2] - 5.2, this.activeOrigin[2] + 5.2);
      entity.phase += 1.9;
    }

    if (entity.hp <= 0) {
      entity.alive = false;
      entity.hp = 0;
      this.combatState.overclock = 1.0;
      this.combo = Math.min(12, this.combo + 2);
      this.comboTimer = 6.5;
      this.screenShake = Math.max(this.screenShake, 0.52);

      let limbKilled = false;
      let limbIdx = -1;
      if (entity.type === ENEMY_TYPE.BOSS_LIMB) {
        limbKilled = true;
        limbIdx = entity.stemIdx;
        this.screenShake = Math.max(this.screenShake, 0.85);
        this.fireShockwave(this.activeOrigin[0], this.activeOrigin[2], 10.5, 5.6, false);
      }

      // If Boss Core dies, banish any remaining limbs, mark cleared, and open a Dimensional Portal Rift!
      let portalOpened = false;
      if (entity.type === ENEMY_TYPE.BOSS_CORE) {
        for (const e of this.activeEntities) {
          if (e.type === ENEMY_TYPE.BOSS_LIMB) e.alive = false;
        }
        this.defeatedBosses.add(this.activeSectorKey);
        const [sx, sz] = this.activeSectorKey.split(',').map(Number);
        this.beacon = findNearestBeaconSector(sx, sz, this.defeatedBosses);
        const portal = {
          x: this.activeOrigin[0],
          y: entity.y - 0.9,
          z: this.activeOrigin[2],
          radius: 1.15,
          targetSx: sx + (sx >= 0 ? 4 : -4),
          targetSz: sz + (sz >= 0 ? 4 : -4),
        };
        this.sectorPortals.set(this.activeSectorKey, portal);
        this.activePortal = portal;
        this.portalCooldown = 1.6;
        portalOpened = true;
        this.screenShake = 1.0;
        this.packUniforms();
      }
      return {
        killed: true,
        bossKilled: entity.type === ENEMY_TYPE.BOSS_CORE,
        limbKilled,
        limbIdx,
        portalOpened,
        onBeatCrit,
        combo: this.combo,
        eventKind,
        entity,
      };
    }

    return { killed: false, bossKilled: false, limbKilled: false, limbIdx: -1, portalOpened: false, onBeatCrit, combo: this.combo, eventKind, entity };
  }

  /**
   * Player Ground-Slam: fires a friendly seismic shockwave that damages & stuns nearby enemies!
   */
  triggerPlayerSlam(x, z, floorH = -1.5625) {
    this.fireShockwave(x, z, 7.6, 8.8, true);
    this.screenShake = Math.max(this.screenShake, 0.78);
    let hits = 0;
    let kills = 0;
    for (let i = 0; i < this.activeEntities.length; i++) {
      const e = this.activeEntities[i];
      if (!e.alive) continue;
      const dist = Math.hypot(e.x - x, e.z - z);
      if (dist <= 6.2) {
        hits++;
        e.stun = Math.max(e.stun, 1.9);
        const res = this.hitEnemy(e, 'carve', { onBeat: true });
        if (res.killed) kills++;
      }
    }
    this.packUniforms();
    return { hits, kills, pos: [x, floorH + 0.15, z] };
  }

  spawnManualPortal(x, y, z, sx, sz) {
    const portal = {
      x,
      y,
      z,
      radius: 1.05,
      targetSx: sx + 3,
      targetSz: sz - 3,
    };
    this.sectorPortals.set(this.activeSectorKey, portal);
    this.activePortal = portal;
    this.portalCooldown = 1.4;
    this.packUniforms();
    return portal;
  }

  /**
   * Advance all enemies, shockwaves, jump pads, and spatial audio cues each frame.
   */
  update(dt, timeSec, cam, { kickEnv = 0, floorH = -1.65, tape = null, onWormErode = null, onJumpPad = null, onShockwaveFire = null, onPlayerHit = null, onPortalWarp = null } = {}) {
    this.combatState.overclock = Math.max(0, this.combatState.overclock - dt * 0.40);
    this.combatState.hitFlash = Math.max(0, this.combatState.hitFlash - dt * 2.2);
    this.padCooldown = Math.max(0, this.padCooldown - dt);
    this.portalCooldown = Math.max(0, this.portalCooldown - dt);
    this.screenShake = Math.max(0, this.screenShake - dt * 3.2);

    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0 && this.combo > 0) this.combo = 0;
    }

    // Apply decaying shockwave knockback to FPS player
    if (cam.mode === 'fps' && (Math.abs(this.knockbackVel[0]) > 0.02 || Math.abs(this.knockbackVel[2]) > 0.02)) {
      cam.pos[0] += this.knockbackVel[0] * dt;
      cam.pos[2] += this.knockbackVel[2] * dt;
      const damp = Math.exp(-dt * 7.5);
      this.knockbackVel[0] *= damp;
      this.knockbackVel[2] *= damp;
    }

    // 1. Check Kick-Synced Jump Pads
    if (cam.mode === 'fps' && this.padCooldown <= 0) {
      for (let i = 0; i < this.activePads.length; i++) {
        const p = this.activePads[i];
        const dx = cam.pos[0] - p.x;
        const dz = cam.pos[2] - p.z;
        const dy = Math.abs((cam.pos[1] - 0.92) - p.y);
        if (dx * dx + dz * dz < (p.radius * p.radius) && dy < 0.72) {
          cam.velY = p.boost + kickEnv * 1.4;
          this.padCooldown = 0.55;
          this.screenShake = Math.max(this.screenShake, 0.25);
          if (onJumpPad) onJumpPad(p);
          break;
        }
      }
    }

    // 1b. Check Dimensional Portal Rift warp trigger
    if (cam.mode === 'fps' && this.activePortal && this.portalCooldown <= 0) {
      const pr = this.activePortal;
      const dPortal = Math.hypot(cam.pos[0] - pr.x, cam.pos[1] - pr.y, cam.pos[2] - pr.z);
      if (dPortal < pr.radius * 1.05) {
        this.portalCooldown = 2.0;
        if (onPortalWarp) onPortalWarp(pr);
      }
    }

    // 2. Update Entities
    let aliveCount = 0;
    let maxLeech = 0;
    let maxWorm = 0;
    let maxWarden = 0;
    let maxSiren = 0;
    let maxWraith = 0;
    let bossCore = null;
    const bossLimbs = [false, false, false, false];
    let hasBoss = false;

    const spatialCues = [];
    const camRightX = Math.cos(cam.yaw || 0);
    const camRightZ = Math.sin(cam.yaw || 0);

    for (let i = 0; i < this.activeEntities.length; i++) {
      const e = this.activeEntities[i];
      if (!e.alive) continue;
      aliveCount++;

      e.flash = Math.max(0, e.flash - dt * 3.4);
      e.stun = Math.max(0, e.stun - dt);
      const stunned = e.stun > 0.05;
      const speedMul = stunned ? 0.12 : 1.0;
      e.phase += dt * (e.type === ENEMY_TYPE.LEECH ? 2.6 : 1.15) * speedMul;

      const dx = cam.pos[0] - e.x;
      const dz = cam.pos[2] - e.z;
      const distXZ = Math.hypot(dx, dz) || 0.001;

      if (e.type === ENEMY_TYPE.LEECH) {
        // Orbit & weave around player at ~2.8-4.5m range
        const orbitR = 3.1 + Math.sin(e.phase * 0.7) * 0.9;
        const targetX = clamp(cam.pos[0] + Math.cos(e.phase) * orbitR, this.activeOrigin[0] - 5.4, this.activeOrigin[0] + 5.4);
        const targetZ = clamp(cam.pos[2] + Math.sin(e.phase) * orbitR, this.activeOrigin[2] - 5.4, this.activeOrigin[2] + 5.4);
        const targetY = floorH + 1.55 + Math.sin(e.phase * 2.1) * 0.42 + kickEnv * 0.18;
        e.x += (targetX - e.x) * Math.min(1, dt * 1.9 * speedMul);
        e.y += (targetY - e.y) * Math.min(1, dt * 3.0);
        e.z += (targetZ - e.z) * Math.min(1, dt * 1.9 * speedMul);

        const threat = clamp(1.0 - (distXZ - 1.5) / 5.5, 0, 1) * (1.0 - e.carveAmt * 0.45) * (stunned ? 0.2 : 1.0);
        maxLeech = Math.max(maxLeech, threat);
      } else if (e.type === ENEMY_TYPE.WORM) {
        // Serpentine floor crawler that erodes the 128-byte SDF tape!
        const roamX = this.activeOrigin[0] + Math.sin(e.phase * 0.65) * 4.2;
        const roamZ = this.activeOrigin[2] + Math.cos(e.phase * 0.48) * 4.2;
        e.x += (roamX - e.x) * Math.min(1, dt * 0.85 * speedMul);
        e.z += (roamZ - e.z) * Math.min(1, dt * 0.85 * speedMul);
        e.y = floorH + 0.48 + Math.abs(Math.sin(e.phase * 2.4)) * 0.28;

        const threat = clamp(1.0 - distXZ / 8.5, 0.2, 1.0) * (1.0 - e.carveAmt * 0.4) * (stunned ? 0.15 : 1.0);
        maxWorm = Math.max(maxWorm, threat);

        if (!stunned && tape) {
          e.erodeTimer -= dt;
          if (e.erodeTimer <= 0) {
            e.erodeTimer = 3.8;
            const res = applyAudioErosion(tape, -1, 0.55, 0.65);
            if (res && onWormErode) onWormErode(e, res);
          }
        }
      } else if (e.type === ENEMY_TYPE.WARDEN) {
        // Hovering monolith that charges on kicks and fires jumpable shockwave rings!
        e.x = e.homeX + Math.sin(e.phase * 0.4) * 0.9;
        e.z = e.homeZ + Math.cos(e.phase * 0.35) * 0.9;
        e.y = floorH + 1.65 + Math.sin(e.phase * 1.2) * 0.22;

        if (!stunned) {
          e.charge += dt * (0.24 + kickEnv * 0.65);
          if (e.charge >= 1.0 && !this.shockwave.active && distXZ < 10.5) {
            e.charge = 0;
            this.fireShockwave(e.x, e.z, 9.2, 5.2);
            if (onShockwaveFire) onShockwaveFire(e);
          }
        }
        maxWarden = Math.max(maxWarden, clamp(e.charge, 0, 1));
      } else if (e.type === ENEMY_TYPE.BOSS_CORE) {
        hasBoss = true;
        bossCore = e;
        e.y = floorH + 2.45 + Math.sin(e.phase * 1.1) * 0.25 + kickEnv * 0.2;
        if (!stunned) {
          e.charge += dt * (0.22 + kickEnv * 0.58);
          if (e.charge >= 1.0 && !this.shockwave.active) {
            e.charge = 0;
            this.fireShockwave(e.x, e.z, 11.0, 5.8);
            if (onShockwaveFire) onShockwaveFire(e);
          }
        }
        maxWarden = Math.max(maxWarden, clamp(e.charge, 0, 1));
      } else if (e.type === ENEMY_TYPE.BOSS_LIMB) {
        hasBoss = true;
        if (e.stemIdx >= 0 && e.stemIdx < 4) bossLimbs[e.stemIdx] = true;
        const cx = bossCore ? bossCore.x : this.activeOrigin[0];
        const cz = bossCore ? bossCore.z : this.activeOrigin[2];
        const ang = e.phase * 0.9 + e.stemIdx * (Math.PI * 0.5);
        e.x = cx + Math.cos(ang) * 2.45;
        e.z = cz + Math.sin(ang) * 2.45;
        e.y = floorH + 2.15 + Math.sin(timeSec * 2.4 + e.stemIdx * 1.5) * 0.45;
      } else if (e.type === ENEMY_TYPE.SIREN) {
        // Phase-Siren: high hovering dual-ring resonator that sweeps harmonic pitch & filter!
        const r = 3.6;
        e.x = this.activeOrigin[0] + Math.cos(e.phase * 0.55) * r;
        e.z = this.activeOrigin[2] + Math.sin(e.phase * 0.55) * r;
        e.y = floorH + 2.45 + Math.sin(e.phase * 1.8) * 0.38;
        e.charge = stunned ? Math.max(0, e.charge - dt * 1.4) : (0.5 + 0.5 * Math.sin(timeSec * 2.6 + e.phase));
        const threat = clamp(1.0 - distXZ / 9.5, 0.15, 1.0) * (1.0 - e.carveAmt * 0.5) * (stunned ? 0.1 : 1.0);
        maxSiren = Math.max(maxSiren, threat);
      } else if (e.type === ENEMY_TYPE.WRAITH) {
        // Mirror-Wraith: fast jagged flanking prism that glides erratically
        const orbitR = 3.2 + Math.cos(e.phase * 1.4) * 1.1;
        const tx = clamp(cam.pos[0] + Math.sin(e.phase * 1.35) * orbitR, this.activeOrigin[0] - 5.2, this.activeOrigin[0] + 5.2);
        const tz = clamp(cam.pos[2] + Math.cos(e.phase * 1.15) * orbitR, this.activeOrigin[2] - 5.2, this.activeOrigin[2] + 5.2);
        e.x += (tx - e.x) * Math.min(1, dt * 2.4 * speedMul);
        e.z += (tz - e.z) * Math.min(1, dt * 2.4 * speedMul);
        e.y = floorH + 1.45 + Math.sin(e.phase * 3.0) * 0.55;
        const threat = clamp(1.0 - distXZ / 7.5, 0, 1) * (stunned ? 0.15 : 1.0);
        maxWraith = Math.max(maxWraith, threat);
      }

      // Compute 3D stereo pan relative to camera right vector for spatial audio cues
      const relX = e.x - cam.pos[0];
      const relZ = e.z - cam.pos[2];
      const pan = clamp((relX * camRightX + relZ * camRightZ) / Math.max(1.2, distXZ), -1, 1);
      spatialCues.push({
        type: e.type,
        pan,
        dist: distXZ,
        charge: e.charge || 0,
        stun: stunned ? 1 : 0,
      });
    }

    // 3. Update Expanding Jumpable Shockwave Ring
    if (this.shockwave.active) {
      this.shockwave.radius += this.shockwave.speed * dt;
      const prog = this.shockwave.radius / this.shockwave.maxRadius;
      this.shockwave.intensity = clamp(1.0 - prog * prog, 0, 1);

      if (cam.mode === 'fps' && !this.shockwave.hitPlayer && !this.shockwave.isPlayer) {
        const pdx = cam.pos[0] - this.shockwave.x;
        const pdz = cam.pos[2] - this.shockwave.z;
        const pDist = Math.hypot(pdx, pdz) || 0.001;
        const feetAboveFloor = (cam.pos[1] - 0.92) - floorH;
        // Player can JUMP over the ring (feetAboveFloor > 0.42 clears it cleanly!)
        if (Math.abs(pDist - this.shockwave.radius) < 0.42 && feetAboveFloor < 0.42) {
          this.shockwave.hitPlayer = true;
          this.knockbackVel[0] = (pdx / pDist) * 6.2;
          this.knockbackVel[2] = (pdz / pDist) * 6.2;
          cam.velY = Math.max(cam.velY || 0, 3.2);
          this.screenShake = 1.0;
          if (onPlayerHit) onPlayerHit();
        }
      }

      if (this.shockwave.radius >= this.shockwave.maxRadius) {
        this.shockwave.active = false;
        this.shockwave.intensity = 0;
      }
    }

    this.combatState.hasEnemies = aliveCount > 0;
    this.combatState.leechThreat = maxLeech;
    this.combatState.wormThreat = maxWorm;
    this.combatState.wardenCharge = maxWarden;
    this.combatState.sirenThreat = maxSiren;
    this.combatState.wraithThreat = maxWraith;
    this.combatState.combo = this.combo;
    this.combatState.isBossSector = hasBoss;
    this.combatState.bossLimbs = hasBoss ? bossLimbs : null;

    this.packUniforms(timeSec);
    return { spatialCues, combatState: this.combatState };
  }

  fireShockwave(x, z, maxRadius = 9.5, speed = 5.4, isPlayer = false) {
    this.shockwave.active = true;
    this.shockwave.x = x;
    this.shockwave.z = z;
    this.shockwave.radius = 0.45;
    this.shockwave.maxRadius = maxRadius;
    this.shockwave.speed = speed;
    this.shockwave.intensity = 1.0;
    this.shockwave.hitPlayer = false;
    this.shockwave.isPlayer = !!isPlayer;
  }

  packUniforms(timeSec = 0) {
    this.entPosR.fill(0);
    this.entMeta.fill(0);
    for (let i = 0; i < MAX_ENEMIES && i < this.activeEntities.length; i++) {
      const e = this.activeEntities[i];
      if (!e.alive) continue;
      const o = i * 4;
      this.entPosR[o] = e.x;
      this.entPosR[o + 1] = e.y;
      this.entPosR[o + 2] = e.z;
      this.entPosR[o + 3] = e.radius;

      const dmg = clamp(1.0 - e.hp / Math.max(0.01, e.maxHp), 0, 1);
      this.entMeta[o] = e.type;
      this.entMeta[o + 1] = dmg;
      this.entMeta[o + 2] = Math.max(e.flash, e.stun > 0.05 ? 0.55 : 0);
      this.entMeta[o + 3] = e.type === ENEMY_TYPE.WARDEN || e.type === ENEMY_TYPE.BOSS_CORE
        ? (e.charge || 0)
        : (e.carveAmt || (e.stemIdx >= 0 ? e.stemIdx * 0.25 : 0));
    }

    this.padPos.fill(0);
    for (let i = 0; i < MAX_PADS && i < this.activePads.length; i++) {
      const p = this.activePads[i];
      const o = i * 4;
      this.padPos[o] = p.x;
      this.padPos[o + 1] = p.y;
      this.padPos[o + 2] = p.z;
      this.padPos[o + 3] = p.radius;
    }

    this.shockwaveVec[0] = this.shockwave.x;
    this.shockwaveVec[1] = this.shockwave.radius;
    this.shockwaveVec[2] = this.shockwave.z;
    // Negative w signals a friendly cyan/gold player ground-slam wave; positive w = enemy crimson wave!
    this.shockwaveVec[3] = this.shockwave.active
      ? (this.shockwave.isPlayer ? -this.shockwave.intensity : this.shockwave.intensity)
      : 0;

    if (this.beacon) {
      this.beaconVec[0] = this.beacon.worldX;
      this.beaconVec[1] = 1.0;
      this.beaconVec[2] = this.beacon.worldZ;
      this.beaconVec[3] = 0.5 + 0.5 * Math.sin(timeSec * 3.0);
    } else {
      this.beaconVec[1] = 0.0;
      this.beaconVec[3] = 0.0;
    }

    if (this.activePortal) {
      this.portalVec[0] = this.activePortal.x;
      this.portalVec[1] = this.activePortal.y;
      this.portalVec[2] = this.activePortal.z;
      this.portalVec[3] = this.activePortal.radius;
    } else {
      this.portalVec[3] = 0.0;
    }
  }
}
