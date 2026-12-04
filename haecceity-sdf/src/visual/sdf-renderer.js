/**
 * WebGL2 Live SDF-VM Raymarcher + True 3D Raymarched FPS Weapons + Skybox-Routed Haecceity Suite
 *
 * Clean, highly legible 4-pass architecture:
 *  Pass 0 (Skybox):   Haecceity's 51 Backgrounds + 13 Foreground Fields render into `skyFbo`
 *                     BEHIND the 3D architecture — visible through sky, horizon, carved SUB
 *                     portals, and subtle metallic reflections without obscuring the 3D space!
 *  Pass 1 (3D World + 3D SDF FPS Weapon + 3D Volumetric Beams):
 *                     Raymarches the live 128-byte SDF-VM chamber + distant horizon scapes,
 *                     analytical depth-occluded 3D volumetric beams/wave-packets, AND true 3D
 *                     view-space raymarched SDF FPS weapons (all 6 with distinct beveled geometry,
 *                     real 3D lighting/AO/specular, moving pistons/jaws/gimbals/fins & Bayer dither).
 *  Pass 2 (Optional FG Overlay): Only if user explicitly switches `fgLayer: 'overlay'` in SUITE.
 *  Pass 3 (Tasteful Camera Finish): Subtle ~26% wet blend of clean optical/CRT Haecceity shaders
 *                     by default (`camFxMix`), keeping spatial readability razor-sharp while still
 *                     unlocking all 40 glitch shaders & 100% FULL mode in SUITE.
 */

import { QUAD_VERT_SRC } from '../../../haecceity/src/visual/gdshader-transpiler.js';
import { computeCameraBasis } from '../sdf/sdf-vm.js';
import { HaecceityVisualSuite } from './haecceity-suite.js';

// Tasteful optical/CRT Haecceity glitch shader indices (chromatic, NTSC, CRT bloom, tape wow, dither, risograph)
const TASTEFUL_GLITCH_IDS = new Set([
  '01_chromatic_aberration',
  '08_ntsc_composite',
  '16_crt_phosphor_bloom',
  '17_tape_wow_flutter',
  '31_ordered_dither_palette',
  '34_risograph_print_glow',
]);

const BLIT_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_tex;
uniform float u_alpha;
void main() {
  vec4 c = texture(u_tex, v_uv);
  outColor = vec4(c.rgb, c.a * u_alpha);
}`;

const MIX_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform sampler2D u_clean;
uniform sampler2D u_fx;
uniform float u_mix;
void main() {
  vec3 a = texture(u_clean, v_uv).rgb;
  vec3 b = texture(u_fx, v_uv).rgb;
  outColor = vec4(mix(a, b, clamp(u_mix, 0.0, 1.0)), 1.0);
}`;

const SDF_RAYMARCH_FRAG_SRC = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
out vec4 outColor;

uniform vec2 u_resolution;
uniform float u_time;
uniform ivec4 u_progOp[32];
uniform vec4 u_progP[32];
uniform ivec4 u_progOpB[32];
uniform vec4 u_progPB[32];

uniform sampler2D u_bgTex;
uniform float u_bgMix;

uniform vec3 u_camPos;
uniform vec3 u_camFwd;
uniform vec3 u_camRight;
uniform vec3 u_camUp;
uniform float u_fovScale;

uniform vec3 u_sectorOrigin;
uniform vec3 u_sectorOriginB;
uniform int u_hasB;
uniform float u_floorH;
uniform float u_worldSeed;
uniform float u_sectorPulse;

uniform int u_hoverInst;
uniform int u_writeInst;
uniform float u_writeFlash;
uniform int u_driftInst;

uniform int u_fxInst;
uniform int u_fxType;
uniform float u_fxAmt;
uniform vec3 u_fxPos;

uniform int u_nopInst;
uniform float u_nopAmt;

// True 3D View-Space Raymarched FPS Weapon uniforms
uniform int u_weaponVisible;
uniform int u_weaponIdx;      // 1..6
uniform float u_weaponRecoil;
uniform float u_weaponFlash;
uniform float u_weaponHeat;
uniform float u_weaponSwap;   // 0=holstered, 1=raised
uniform vec3 u_weaponBob;     // (bobX, bobY, walkAmp)
uniform vec2 u_weaponSway;    // (swayX, swayY)
uniform float u_weaponParam;  // 0..1 target byte / integrity for live mechanical parts
uniform vec3 u_weaponColor;
uniform vec3 u_weaponAccent;

// True 3D Volumetric Weapon Beam / Projectile uniforms
uniform int u_beamType;       // 0=none, 1..6 weapon beam
uniform int u_beamAlt;        // 0=primary, 1=alt
uniform float u_beamAge;      // 0..1 one-shot progress (or negative = sustained beam, -progress)
uniform float u_beamIntensity;
uniform vec3 u_beamStart;     // 3D world muzzle position
uniform vec3 u_beamEnd;       // 3D world impact position

// Fixed-pool 3D SDF Entities (Clock-Leech, Tape-Worm, Sub-Warden, Boss, Siren, Wraith), Jump Pads, Shockwave, Beacon & Portal
uniform vec4 u_entPosR[6];    // xyz = world pos, w = radius (<= 0 inactive)
uniform vec4 u_entMeta[6];    // x = type (1..7), y = dmg (0..1), z = flash/stun, w = charge/carve
uniform vec4 u_padPos[2];     // xyz = world pos, w = radius
uniform vec4 u_shockwave;     // xz = center, y = radius, w = intensity (>0 enemy, <0 player slam)
uniform vec4 u_beacon;        // xz = world center, y = active (0/1), w = pulse
uniform vec4 u_portal;        // xyz = portal center, w = radius (>0 active)

// Spatial DAW uniforms (3D 16-Step Sequencer Arc + 3D Automation Path Looper + 4 Placeable Sound Totems)
uniform vec4 u_stepRingOrigin; // xyz = anchor (floorH), w = active (0/1)
uniform vec4 u_stepRingMeta;   // x = yaw, y = currentStep (0..15), z = radius
uniform float u_stepHeights[16];
uniform vec4 u_pathOrb;        // xyz = orb pos, w = mode (0=off, 1=rec, 2=play)
uniform vec4 u_pathNodes[8];   // xyz = spline node pos, w = active
uniform vec4 u_totemPosType[4];// xyz = world pos, w = active ? (type+1) : 0
uniform vec4 u_totemMeta[4];   // x = pitch (0..1), y = beatPhase (0..1)
uniform vec4 u_soundNodesPos[6];   // xyz = world pos, w = radius (>0 active)
uniform vec4 u_soundNodesState[6]; // x = peakLevel, y = muted, z = hovered/selected, w = soloed

// Dynamic Colored 3D Point Lights + Audio/Gameplay Atmosphere
uniform vec4 u_dynLight0;      // xyz = pos, w = intensity (muzzle/impact/slam)
uniform vec3 u_dynLight0Col;
uniform vec4 u_dynLight1;      // xyz = pos, w = intensity (nearest enemy/boss/portal/totem)
uniform vec3 u_dynLight1Col;
uniform float u_beatPhase;     // 0..1 quarter-note phase
uniform float u_comboNorm;     // 0..1 combo escalation
uniform float u_dashFx;        // 0..1 dash streak / speed warp
uniform float u_freezeFx;      // 0..1 chamber freeze crystalline sheen
uniform float u_sonarAge;      // 0..1 acoustic sonar ping wave
uniform vec3 u_sonarOrigin;
uniform int u_qualityTier;     // 0=retro (fast), 1=auto/balanced, 2=crisp (full shadows+reflections)

uniform vec3 u_colBg;
uniform vec3 u_colMain;
uniform vec3 u_colAccent;

uniform float u_kickEnv;
uniform float u_chamberEnv;
uniform float u_mumbleEnv;
uniform float u_ditherAmt;

const float TAU = 6.28318530718;
const float INV_SQRT3 = 0.57735027;

vec2 rot2(vec2 v, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
}

float hash3(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float sdBox(vec3 p, vec3 b) {
  vec3 v = abs(p) - b;
  return length(max(v, 0.0)) + min(max(v.x, max(v.y, v.z)), 0.0);
}

float sdRoundBox(vec3 p, vec3 b, float r) {
  return sdBox(p, b - vec3(r)) - r;
}

float sdCylZ(vec3 p, float r, float h) {
  vec2 d = abs(vec2(length(p.xy), p.z)) - vec2(r, h);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));
}

float sdCylY(vec3 p, float r, float h) {
  vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));
}

float sdTorusXY(vec3 p, vec2 t) {
  vec2 q = vec2(length(p.xy) - t.x, p.z);
  return length(q) - t.y;
}

float sdTorusXZ(vec3 p, vec2 t) {
  vec2 q = vec2(length(p.xz) - t.x, p.y);
  return length(q) - t.y;
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

// ============================================================================
// TRUE 3D RAYMARCHED SDF FPS WEAPONS (VIEW-SPACE: +X right, +Y up, +Z forward)
// Returns vec2(distance, partMat):
//   1.0 = satin obsidian carbon chassis (micro panel grooves)
//   2.0 = machined brushed titanium / tungsten alloy (reflects skybox)
//   3.0 = warm industrial copper / brass resonant acoustic coils
//   4.0 = weapon primary emissive energy conduit (audio + firing pulse)
//   5.0 = white-hot crystalline / plasma core
// ============================================================================
vec2 opU2(vec2 a, vec2 b) { return a.x < b.x ? a : b; }

vec2 mapWeaponSDF(vec3 vp) {
  // Iconic 3/4 sculptural framing in lower-right view-space (adapts cleanly to narrow split-pane viewports!)
  float aspect = u_resolution.x / max(1.0, u_resolution.y);
  float wScaleX = clamp(aspect / 1.45, 0.56, 1.0);
  float swapDrop = (1.0 - u_weaponSwap) * 0.44;
  vec3 anchor = vec3(
    0.31 * wScaleX + u_weaponBob.x * 0.017 + u_weaponSway.x * 0.0020,
    -0.22 + u_weaponBob.y * 0.015 + u_weaponSway.y * 0.0018 - swapDrop - u_weaponRecoil * 0.022,
    0.72 - u_weaponRecoil * 0.092
  );
  vec3 p = vp - anchor;

  // True 3D recoil kick-up + inward aim cant + subtle top-deck reveal tilt
  p.yz = rot2(p.yz, 0.075 - u_weaponRecoil * 0.24 - (1.0 - u_weaponSwap) * 0.58);
  p.xy = rot2(p.xy, -u_weaponSway.x * 0.008 - u_weaponBob.x * 0.028);
  p.xz = rot2(p.xz, 0.24);

  vec2 res = vec2(10.0, 0.0);

  if (u_weaponIdx == 1) {
    // 01: TRANS-FORK — Sculpted acoustic harmonic emitter with copper induction neck, curved fork & levitating crystal!
    float spread = 0.062 + u_weaponRecoil * 0.036 + u_kickEnv * 0.012;
    // Tapered chamfered carbon grip + sculpted breech
    vec3 bp = p - vec3(0.0, -0.026, -0.08);
    float body = sdRoundBox(bp, vec3(0.056 - max(0.0, bp.y) * 0.35, 0.046, 0.145), 0.014);
    float spine = sdRoundBox(p - vec3(0.0, 0.024, -0.05), vec3(0.034, 0.016, 0.125), 0.006);
    float chassis = smin(body, spine, 0.012);
    float vents = sdBox(vec3(abs(p.x) - 0.054, p.y + 0.014, mod(p.z + 0.06, 0.036) - 0.018), vec3(0.015, 0.018, 0.006));
    chassis = max(chassis, -vents);
    res = opU2(res, vec2(chassis, 1.0));

    // Warm copper resonant induction rings wrapped around the neck
    vec3 cpNeck = vec3(p.x, p.y - 0.004, mod(p.z - 0.02, 0.028) - 0.014);
    float coils = max(sdTorusXY(cpNeck, vec2(0.044, 0.0075)), abs(p.z - 0.045) - 0.045);
    res = opU2(res, vec2(coils, 3.0));

    // Sculpted parabolic brushed-titanium tuning-fork prongs sweeping forward & slightly flared
    float flare = smoothstep(0.04, 0.30, p.z) * 0.022;
    vec3 pp = vec3(abs(p.x) - (spread + flare), p.y - 0.014, p.z - 0.20);
    float tine = sdRoundBox(pp, vec3(0.015, 0.022, 0.175), 0.006);
    float notch = sdBox(pp - vec3(0.0, 0.024, 0.04), vec3(0.028, 0.014, 0.12));
    res = opU2(res, vec2(max(tine, -notch), 2.0));

    // Glowing cyan energy bus along upper spine & inside prongs + orbital emitter halo!
    float topBus = sdBox(p - vec3(0.0, 0.042, -0.04), vec3(0.008, 0.005, 0.105));
    float rail = sdBox(vec3(abs(p.x) - (spread + flare - 0.014), p.y - 0.014, p.z - 0.21), vec3(0.004, 0.007, 0.155));
    vec3 haloP = p - vec3(0.0, 0.018, 0.24);
    haloP.xz = rot2(haloP.xz, -u_time * 1.8);
    float halo = sdTorusXY(haloP, vec2(0.056 + u_weaponRecoil * 0.015, 0.0045));
    res = opU2(res, vec2(min(min(topBus, rail), halo), 4.0));

    // Large spinning faceted octahedron phase crystal suspended between the tines!
    vec3 crP = p - vec3(0.0, 0.018, 0.24);
    crP.xz = rot2(crP.xz, u_time * 3.1 + u_weaponHeat * 5.0);
    crP.yz = rot2(crP.yz, u_time * 2.0);
    float cryst = (abs(crP.x) + abs(crP.y) + abs(crP.z) - (0.044 + u_weaponFlash * 0.018)) * INV_SQRT3;
    res = opU2(res, vec2(cryst, 5.0));
  } else if (u_weaponIdx == 2) {
    // 02: BREAK SHOTGUN — Beefy Classic FPS 12-Gauge Double-Barrel Pump Shotgun!
    // Anchored further down-and-right in lower-right viewport, scaled 1.45x bigger,
    // and canted INWARD (-0.26 rad in XZ) so the twin barrels point cleanly toward the center reticle!
    vec3 sgAnchor = vec3(
      0.43 * wScaleX + u_weaponBob.x * 0.017 + u_weaponSway.x * 0.0020,
      -0.31 + u_weaponBob.y * 0.015 + u_weaponSway.y * 0.0018 - swapDrop - u_weaponRecoil * 0.026,
      0.62 - u_weaponRecoil * 0.095
    );
    vec3 sp = vp - sgAnchor;
    // Negative XZ rotation aims local +Z barrels INWARD (-X) toward the center crosshair!
    sp.yz = rot2(sp.yz, 0.14 - u_weaponRecoil * 0.24 - (1.0 - u_weaponSwap) * 0.58);
    sp.xy = rot2(sp.xy, -u_weaponSway.x * 0.008 - u_weaponBob.x * 0.028);
    sp.xz = rot2(sp.xz, -0.28);

    float sgScale = 1.42;
    sp /= sgScale;
    float pumpSlide = sin(clamp(u_weaponRecoil * 2.1, 0.0, 3.14159)) * 0.095;

    // 1. Classic walnut/copper wooden shotgun stock sweeping down-and-back into bottom-right corner (mat 3.0)
    vec3 stkP = sp - vec3(0.0, -0.042, -0.175);
    stkP.yz = rot2(stkP.yz, -0.26);
    float stock = sdRoundBox(stkP, vec3(0.020, 0.030, 0.130), 0.010);

    // 2. Slim flat-sided blued-steel shotgun receiver with side ejection port & trigger guard (mat 1.0)
    float receiver = sdRoundBox(sp - vec3(0.0, 0.002, -0.025), vec3(0.026, 0.034, 0.108), 0.006);
    float ejPort = sdBox(sp - vec3(-0.022, 0.010, 0.005), vec3(0.014, 0.011, 0.032));
    float trigRing = max(sdTorusXY(sp.zyx - vec3(-0.025, -0.038, 0.0), vec2(0.018, 0.004)), abs(sp.x) - 0.008);
    float steelBody = min(max(receiver, -ejPort), trigRing);
    float muzzleClamp = sdRoundBox(sp - vec3(0.0, 0.002, 0.275), vec3(0.038, 0.030, 0.012), 0.003);
    res = opU2(res, vec2(min(steelBody, muzzleClamp) * sgScale, 1.0));

    // Exposed brass 12-gauge shell glint visible inside the ejection port
    float brassShell = sdCylZ(sp - vec3(-0.013, 0.010, 0.005 - pumpSlide * 0.3), 0.0095, 0.024);

    // 3. Punchy sawn-off / tactical twin side-by-side 12-gauge steel shotgun barrels (mat 2.0)!
    vec3 bPair = vec3(abs(sp.x) - 0.0185, sp.y - 0.018, sp.z - 0.195);
    float twinBarrels = sdCylZ(bPair, 0.0165, 0.150);
    float twinBores = sdCylZ(bPair - vec3(0.0, 0.0, 0.018), 0.0105, 0.160);
    float magTube = sdCylZ(sp - vec3(0.0, -0.014, 0.175), 0.014, 0.125);
    float rib = sdBox(sp - vec3(0.0, 0.033, 0.195), vec3(0.0045, 0.0035, 0.145));
    float barrels = min(min(max(twinBarrels, -twinBores), magTube), rib);
    res = opU2(res, vec2(barrels * sgScale, 2.0));

    // 4. Chunky ribbed wooden pump-action forend wrapping visibly around the lower sides (mat 3.0)!
    vec3 pmpP = sp - vec3(0.0, -0.014, 0.168 - pumpSlide);
    float pmpCore = sdRoundBox(pmpP, vec3(0.034, 0.023, 0.068), 0.011);
    float pmpRibs = sdBox(vec3(pmpP.x, pmpP.y, mod(pmpP.z + 0.011, 0.022) - 0.011), vec3(0.044, 0.032, 0.004));
    float forend = max(pmpCore, -pmpRibs);
    res = opU2(res, vec2(min(min(stock, forend), brassShell) * sgScale, 3.0));

    // 5. Crisp glowing front iron bead sight at muzzle tip + fiery twin-barrel blast on fire (mat 5.0)!
    float beadSight = length(sp - vec3(0.0, 0.042, 0.338)) - 0.007;
    res = opU2(res, vec2(beadSight * sgScale, 5.0));
    if (u_weaponFlash > 0.06) {
      vec3 mfP = vec3(abs(sp.x) - 0.0185, sp.y - 0.018, sp.z - (0.365 + u_weaponFlash * 0.042));
      float blast = length(mfP * vec3(1.0, 1.0, 0.5)) - (0.018 + u_weaponFlash * 0.044);
      res = opU2(res, vec2(blast * sgScale, 5.0));
    }
  } else if (u_weaponIdx == 3) {
    // 03: CALIPER-BEAM — Precision optical vernier caliper rig with sliding 3D jaws & spinning brass thumbwheel!
    float jawGap = 0.044 + u_weaponParam * 0.068 + u_weaponRecoil * 0.022;
    float base = sdRoundBox(p - vec3(0.0, -0.026, -0.08), vec3(0.058, 0.044, 0.14), 0.012);
    float rail = sdRoundBox(p - vec3(0.0, 0.010, 0.13), vec3(0.015, 0.014, 0.21), 0.004);
    res = opU2(res, vec2(min(base, rail), 1.0));

    // Wide cantilevered titanium vernier guide bridge + sliding L-shaped precision claws!
    float bridge = sdRoundBox(p - vec3(0.0, 0.012, 0.05), vec3(0.125, 0.016, 0.022), 0.005);
    vec3 jp = vec3(abs(p.x) - jawGap, p.y - 0.014, p.z - 0.18);
    float jawArm = sdRoundBox(jp, vec3(0.013, 0.024, 0.155), 0.004);
    float jawTip = sdRoundBox(jp - vec3(-0.016, 0.0, 0.145), vec3(0.024, 0.018, 0.018), 0.004);
    res = opU2(res, vec2(min(bridge, min(jawArm, jawTip)), 2.0));

    // Spinning brass micrometer thumbwheel on the left flank
    vec3 whP = p - vec3(-0.062, 0.012, -0.01);
    whP.yz = rot2(whP.yz, u_weaponParam * 12.0 + u_time * (0.6 + u_weaponHeat * 8.0));
    float wheel = sdCylY(whP.yxz, 0.026, 0.010);
    res = opU2(res, vec2(wheel, 3.0));

    // Glowing yellow telemetry rail + prism tips
    float emBar = sdBox(p - vec3(0.0, 0.026, 0.15), vec3(0.006, 0.005, 0.18));
    float tipGlow = sdBox(vec3(abs(p.x) - (jawGap - 0.032), p.y - 0.014, p.z - 0.325), vec3(0.006, 0.011, 0.010));
    res = opU2(res, vec2(emBar, 4.0));
    res = opU2(res, vec2(tipGlow, 5.0));
  } else if (u_weaponIdx == 4) {
    // 04: TORSION-COIL — Open magnetic yoke cradling THREE massive counter-rotating 3D torus gimbals + singularity orb!
    float yokeBase = sdRoundBox(p - vec3(0.0, -0.095, -0.05), vec3(0.046, 0.032, 0.115), 0.011);
    vec3 armP = vec3(abs(p.x) - 0.074, p.y + 0.014, p.z - 0.06);
    armP.xy = rot2(armP.xy, -0.26);
    float yokeArms = sdRoundBox(armP, vec3(0.012, 0.070, 0.028), 0.005);
    res = opU2(res, vec2(smin(yokeBase, yokeArms, 0.014), 1.0));

    // Copper induction ribs along the yoke spine
    vec3 yRibP = vec3(p.x, p.y + 0.064, mod(p.z + 0.05, 0.032) - 0.016);
    float yRibs = max(sdBox(yRibP, vec3(0.048, 0.008, 0.006)), abs(p.z + 0.05) - 0.095);
    res = opU2(res, vec2(yRibs, 3.0));

    // 3 Nested counter-rotating 3D torus gimbals floating boldly in front of the yoke!
    vec3 gp = p - vec3(0.0, 0.032, 0.16);
    float spin = u_time * (2.2 + u_weaponHeat * 12.0);
    vec3 r1 = gp; r1.xz = rot2(r1.xz, spin); r1.yz = rot2(r1.yz, 0.58);
    float ring1 = sdTorusXZ(r1, vec2(0.106, 0.011));
    vec3 r2 = gp; r2.xy = rot2(r2.xy, -spin * 1.48); r2.xz = rot2(r2.xz, 0.92);
    float ring2 = sdTorusXY(r2, vec2(0.076, 0.0095));
    vec3 r3 = gp; r3.yz = rot2(r3.yz, spin * 2.15); r3.xy = rot2(r3.xy, 0.45);
    float ring3 = sdTorusXZ(r3, vec2(0.050, 0.0075));

    res = opU2(res, vec2(ring1, 2.0));
    res = opU2(res, vec2(ring2, 3.0));
    res = opU2(res, vec2(ring3, 4.0));

    // Levitating pulsing singularity core
    float orb = length(gp) - (0.028 + u_weaponFlash * 0.015 + u_kickEnv * 0.006);
    res = opU2(res, vec2(orb, 5.0));
  } else if (u_weaponIdx == 5) {
    // 05: ALU-SCATTER — Staggered 2x2 quad-barrel logic pulse cannon with stepped collars & twin binary bus bars!
    float body = sdRoundBox(p - vec3(0.0, -0.024, -0.07), vec3(0.076, 0.054, 0.15), 0.012);
    float deck = sdRoundBox(p - vec3(0.0, 0.032, -0.04), vec3(0.062, 0.015, 0.125), 0.005);
    res = opU2(res, vec2(min(body, deck), 1.0));

    // 4 staggered cylindrical barrels with stepped cooling rings & asynchronous firing kickback!
    for (int b = 0; b < 4; b++) {
      float bx = ((b & 1) == 0 ? -0.036 : 0.036);
      float by = (b < 2) ? 0.026 : -0.016;
      float blen = 0.165 + float((b + 1) & 1) * 0.042;
      float kick = u_weaponRecoil * (0.04 + float((b + (b >> 1)) & 1) * 0.045);
      vec3 bp = p - vec3(bx, by, 0.16 + blen * 0.25 - kick);
      float tube = sdCylZ(bp, 0.017, blen);
      float bore = sdCylZ(bp - vec3(0.0, 0.0, 0.04), 0.009, blen);
      float tipCollar = sdCylZ(bp - vec3(0.0, 0.0, blen - 0.024), 0.022, 0.014);
      res = opU2(res, vec2(max(tube, -bore), 2.0));
      res = opU2(res, vec2(max(tipCollar, -bore), 3.0));
    }
    // Dual animated binary register rails glowing along top deck!
    float bitMask = step(0.35, sin(p.z * 62.0 - u_time * 18.0));
    float busL = sdBox(p - vec3(-0.028, 0.050, -0.03), vec3(0.013, 0.005, 0.10));
    float busR = sdBox(p - vec3( 0.028, 0.050, -0.03), vec3(0.013, 0.005, 0.10));
    res = opU2(res, vec2(busL, bitMask > 0.5 ? 4.0 : 3.0));
    res = opU2(res, vec2(busR, bitMask < 0.5 ? 5.0 : 4.0));
  } else {
    // 06: EXCISION-RAIL — Sleek matte-titanium twin-blade rail accelerator with glowing plasma trench & heat fins!
    float bolt = u_weaponRecoil * 0.065 + u_weaponHeat * 0.04;
    float chassis = sdRoundBox(p - vec3(0.0, -0.022, -0.07), vec3(0.052, 0.050, 0.165), 0.012);
    float breech = sdRoundBox(p - vec3(0.0, 0.026, -0.03 - bolt), vec3(0.028, 0.020, 0.046), 0.006);
    res = opU2(res, vec2(min(chassis, breech), 1.0));

    // Long razor-chamfered twin accelerator blades stretching forward
    vec3 rp = vec3(abs(p.x) - 0.034, p.y - 0.014, p.z - 0.23);
    float rails = sdRoundBox(rp, vec3(0.012, 0.020, 0.245), 0.004);
    res = opU2(res, vec2(rails, 2.0));

    // Cantilevered heat-sink fins along upper spine — copper when cool, flaring crimson-white when charging excision!
    vec3 fp = vec3(p.x, p.y - 0.044, mod(p.z - 0.04, 0.036) - 0.018);
    float fins = max(sdBox(fp, vec3(0.048, 0.013, 0.0055)), abs(p.z - 0.18) - 0.155);
    res = opU2(res, vec2(fins, u_weaponHeat > 0.20 ? 5.0 : 3.0));

    // Open containment plasma filament pulsing right down the centerline between the twin rails!
    float filament = sdBox(p - vec3(0.0, 0.014, 0.23), vec3(0.005 + u_weaponHeat * 0.007, 0.006, 0.225));
    res = opU2(res, vec2(filament, u_weaponHeat > 0.45 ? 5.0 : 4.0));
  }

  return res;
}

vec3 calcWeaponNormal(vec3 vp) {
  const vec2 e = vec2(0.0022, -0.0022);
  return normalize(
    e.xyy * mapWeaponSDF(vp + e.xyy).x +
    e.yyx * mapWeaponSDF(vp + e.yyx).x +
    e.yxy * mapWeaponSDF(vp + e.yxy).x +
    e.xxx * mapWeaponSDF(vp + e.xxx).x
  );
}

// ============================================================================
// TRUE 3D VOLUMETRIC WEAPON BEAMS & TRAVELING ENERGY PACKETS (OCCLUDED BY 3D DEPTH)
// ============================================================================
vec3 evalVolumetricBeam(vec3 ro, vec3 rd, float maxT) {
  if (u_beamType <= 0 || u_beamIntensity <= 0.01) return vec3(0.0);

  vec3 a = u_beamStart;
  vec3 b = u_beamEnd;
  vec3 ab = b - a;
  float abLen = max(0.05, length(ab));
  vec3 abDir = ab / abLen;

  // Analytical closest approach between camera ray (ro + rd*tr) and 3D beam segment (a + ab*tb)
  vec3 w0 = ro - a;
  float dotRA = dot(rd, abDir);
  float denom = max(1e-4, 1.0 - dotRA * dotRA);
  float tr = clamp((dotRA * dot(w0, abDir) - dot(w0, rd)) / denom, 0.05, maxT);
  float tb = clamp((dot(w0, abDir) - dotRA * dot(w0, rd)) / denom, 0.0, abLen);
  float u = tb / abLen;

  vec3 pRay = ro + rd * tr;
  vec3 pSeg = a + abDir * tb;
  vec3 perp = pRay - pSeg;
  float dist = length(perp);

  // Build orthogonal basis around 3D beam axis for helical / ring effects
  vec3 upRef = abs(abDir.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 bX = normalize(cross(abDir, upRef));
  vec3 bY = cross(abDir, bX);
  float ang = atan(dot(perp, bY), dot(perp, bX));

  vec3 c1 = u_weaponColor;
  vec3 c2 = u_weaponAccent;
  float age = abs(u_beamAge);
  bool sustained = u_beamAge < 0.0;
  vec3 glow = vec3(0.0);

  if (u_beamType == 1) {
    // 1:MUT — 4 traveling 3D standing-wave acoustic phase-rings flying along the 3D ray!
    for (int k = 0; k < 4; k++) {
      float ringU = clamp(age * 1.55 - float(k) * 0.16, 0.02, 0.98);
      float ringRad = 0.08 + ringU * 0.34;
      float dz = abs(u - ringU) * abLen;
      float dr = abs(dist - ringRad);
      float torusDist = length(vec2(dz, dr));
      float ringGlow = exp(-torusDist * 28.0) * (1.0 - age * 0.7);
      glow += mix(c1, c2, float(k & 1)) * ringGlow * 1.65;
    }
    // Delicate inner standing-wave filament
    float waveOff = sin(u * 26.0 - u_time * 38.0) * 0.045 * sin(u * 3.14159);
    glow += c2 * exp(-abs(dist - abs(waveOff)) * 42.0) * 0.55 * (1.0 - age);
  } else if (u_beamType == 2) {
    // 2:BREAK SHOTGUN — 7 diverging 12-gauge buckshot pellet tracers fanning out in a real shotgun cone!
    if (u_beamAlt == 1) {
      // Alt-fire seal pulse (cool cyan surgical beam)
      float core = exp(-dist * 36.0) * (1.0 - age * 0.7);
      glow += vec3(0.24, 0.92, 0.96) * core * 1.6;
    } else {
      float pelletU = clamp(age * 2.8, 0.0, 1.0);
      float streakMask = smoothstep(pelletU - 0.42, pelletU, u) * (1.0 - smoothstep(pelletU, pelletU + 0.06, u));
      float coneSpread = 0.02 + u * 0.44;
      // Center slug + 6 radial buckshot pellets fanning outward!
      float minPelletD = dist;
      for (int k = 0; k < 6; k++) {
        float ang = float(k) * 1.0471975 + 0.25;
        vec3 pOff = (bX * cos(ang) + bY * sin(ang)) * coneSpread * (0.72 + 0.28 * float(k & 1));
        minPelletD = min(minPelletD, length(perp - pOff));
      }
      float tracers = exp(-minPelletD * 52.0) * (0.28 + streakMask * 2.2);
      float muzzleFlashCone = exp(-u * 9.0) * exp(-dist * 10.0) * (1.0 - age) * 1.8;
      glow += mix(c1, c2, 0.55) * (tracers * 1.45 + muzzleFlashCone) + vec3(1.0, 0.95, 0.85) * exp(-minPelletD * 95.0) * streakMask * 1.9;
    }
  } else if (u_beamType == 3) {
    // 3:±P — Twin parallel 3D vernier caliper rails with animated sliding pulse ticks!
    float dirSign = (u_beamAlt == 1) ? -1.0 : 1.0;
    vec3 col = (u_beamAlt == 1) ? vec3(0.55, 0.98, 0.76) : c1;
    float sep = mix(0.06, 0.025, u);
    float dRail1 = length(perp - bX * sep);
    float dRail2 = length(perp + bX * sep);
    float rails = exp(-min(dRail1, dRail2) * 65.0);
    float ticks = smoothstep(0.65, 0.96, sin(tb * 10.0 - u_time * 22.0 * dirSign)) * exp(-dist * 24.0);
    glow += col * (rails * 1.3 + ticks * 1.2) + vec3(1.0) * rails * 0.5;
  } else if (u_beamType == 4) {
    // 4:WRP — Dual counter-rotating 3D twisting helical plasma ribbons!
    vec3 col = (u_beamAlt == 1) ? vec3(0.58, 0.98, 0.78) : c1;
    float rHelix = (0.04 + 0.16 * sin(u * 3.14159));
    float ph1 = tb * 5.2 - u_time * 26.0;
    float ph2 = -tb * 5.2 + u_time * 26.0;
    vec3 h1 = bX * cos(ph1) * rHelix + bY * sin(ph1) * rHelix;
    vec3 h2 = bX * cos(ph2) * rHelix + bY * sin(ph2) * rHelix;
    float g1 = exp(-length(perp - h1) * 44.0);
    float g2 = exp(-length(perp - h2) * 48.0);
    glow += col * g1 * 1.5 + c2 * g2 * 1.3 + vec3(1.0) * max(g1, g2) * 0.45;
  } else if (u_beamType == 5) {
    // 5:XOR — Quantized jagged 3D bit-scatter streaks!
    float cell = floor(tb * 7.0 + floor(u_time * 24.0));
    float jx = (hash3(vec3(cell, 1.3, 4.7)) - 0.5) * 0.24 * sin(u * 3.14159);
    float jy = (hash3(vec3(cell, 8.1, 2.9)) - 0.5) * 0.24 * sin(u * 3.14159);
    float dJ = length(perp - bX * jx - bY * jy);
    float dJ2 = length(perp + bX * jx * 1.4 - bY * jy * 0.8);
    float g1 = exp(-dJ * 52.0);
    float g2 = exp(-dJ2 * 64.0);
    glow += c1 * g1 * 1.5 + c2 * g2 * 1.3;
  } else if (u_beamType == 6) {
    // 6:NULL — Escalating twin-filament containment arc (LMB drain) or phosphor repair beam (RMB)!
    if (u_beamAlt == 1) {
      float lattice = smoothstep(0.5, 0.95, sin(tb * 14.0 - u_time * 18.0));
      glow += vec3(0.58, 0.98, 0.76) * (exp(-dist * 46.0) + lattice * exp(-dist * 18.0));
    } else {
      float prog = sustained ? age : (1.0 - age);
      float jit = sin(tb * 16.0 + u_time * 48.0) * (0.025 + prog * 0.06) * sin(u * 3.14159);
      float f1 = exp(-length(perp - bX * (0.022 + jit)) * (52.0 - prog * 18.0));
      float f2 = exp(-length(perp + bX * (0.022 - jit)) * (52.0 - prog * 18.0));
      float core = exp(-dist * (62.0 - prog * 24.0));
      vec3 hot = mix(vec3(1.0, 0.42, 0.22), vec3(1.0, 0.14, 0.08), prog);
      glow += hot * (f1 + f2) * (1.1 + prog * 1.2) + vec3(1.0) * core * (0.8 + prog * 1.2);
    }
  }

  // Impact flare right at the 3D hit point!
  float hitFlare = exp(-length(pRay - b) * 4.5) * 0.95;
  glow += mix(c1, vec3(1.0), 0.4) * hitFlare;

  return glow * u_beamIntensity;
}

// ============================================================================
// ENDLESS HORIZON NEIGHBOR SCAPES + SEAMLESS DUAL-SECTOR 128-BYTE LIVE SDF-VM
// ============================================================================
vec2 mapHorizonScape(vec3 wp) {
  const float CELL = 14.0;
  vec2 cellId = floor((wp.xz + CELL * 0.5) / CELL);
  vec2 curIdA = floor((u_sectorOrigin.xz + CELL * 0.5) / CELL);
  if (length(cellId - curIdA) < 0.25) return vec2(100.0, 0.0);
  if (u_hasB == 1) {
    vec2 curIdB = floor((u_sectorOriginB.xz + CELL * 0.5) / CELL);
    if (length(cellId - curIdB) < 0.25) return vec2(100.0, 0.0);
  }

  vec3 lp = vec3(wp.x - cellId.x * CELL, wp.y, wp.z - cellId.y * CELL);
  float h1 = hash3(vec3(cellId.x * 1.31 + u_worldSeed * 0.013, cellId.y * 2.17, 7.3));
  float h2 = hash3(vec3(cellId.y * 1.73, cellId.x * 0.91 + u_worldSeed * 0.019, 3.1));
  int archType = int(floor(h1 * 5.0));

  float d = 100.0;
  float mat = 3.0;
  if (archType == 0) {
    vec3 b = abs(lp - vec3(0.0, 0.5, 0.0)) - vec3(2.2 + h2 * 0.9, 1.9 + h1 * 1.1, 2.2 + h2 * 0.9);
    float outer = length(max(b, 0.0)) + min(max(b.x, max(b.y, b.z)), 0.0);
    float bore = max(abs(lp.x) - 1.2, abs(lp.y - 0.3) - 1.3);
    d = max(outer, -bore);
    mat = 3.0;
  } else if (archType == 1) {
    vec3 tp = lp - vec3(0.0, 1.2, 0.0);
    tp.xz = rot2(tp.xz, tp.y * (0.4 + h2 * 0.8));
    vec2 tt = vec2(length(tp.xz) - (1.8 + h1 * 0.9), tp.y);
    d = (length(tt) - 0.55) * 0.78;
    mat = 10.0;
  } else if (archType == 2) {
    vec3 op = abs(lp - vec3(0.0, 1.5 + h2 * 0.8, 0.0));
    float oct = (op.x + op.y + op.z - (2.2 + h1 * 1.1)) * INV_SQRT3;
    float ring = length(vec2(length(lp.xz) - 2.6, lp.y - 0.8)) - 0.25;
    d = min(oct, ring);
    mat = 5.0;
  } else if (archType == 3) {
    vec3 gp = lp - vec3(0.0, 0.9, 0.0);
    float bound = length(gp) - (2.3 + h2 * 0.8);
    float f = 2.0 + h1 * 1.8;
    float g = (abs(dot(sin(gp * f), cos(gp.zxy * f))) / f - 0.16) * 0.72;
    d = max(bound, g);
    mat = 7.0;
  } else {
    vec3 pp = vec3(abs(lp.x) - 1.4, lp.y - 1.2, abs(lp.z) - 1.4);
    vec2 cv = abs(vec2(length(pp.xz), pp.y)) - vec2(0.55, 2.8 + h2 * 1.2);
    d = min(max(cv.x, cv.y), 0.0) + length(max(cv, 0.0));
    mat = 6.0;
  }
  return vec2(d, mat);
}

vec3 evalTapeA(vec3 wp, vec3 worldP) {
  vec3 q = wp;
  float scaleAcc = 1.0;
  int domOp = 0;

  float dStack[8];
  int idStack[8];
  int matStack[8];
  int sp = 0;

  for (int i = 0; i < 32; i++) {
    ivec4 ins = u_progOp[i];
    int op = ins.x & 15;
    if (op == 0 || op == 1) continue; // shared infinite ground plane unifies sectors seamlessly!

    vec4 pf = u_progP[i];
    float a = pf.y;
    float b = pf.z;
    float c = pf.w;

    if (op == 8) {
      q = wp - vec3(a - 128.0, b - 128.0, c - 128.0) * 0.03125;
      scaleAcc = 1.0;
      domOp = 0;
    } else if (op == 9) {
      float ay = (a / 255.0) * TAU;
      float ax = (b / 255.0) * TAU;
      float az = (c / 255.0) * TAU;
      q.xz = rot2(q.xz, ay);
      q.yz = rot2(q.yz, ax);
      q.xy = rot2(q.xy, az);
    } else if (op == 10) {
      float rate = (a - 128.0) / 56.0;
      if (i == u_fxInst && u_fxType == 4 && u_fxAmt > 0.01) {
        rate += sin(u_time * 26.0) * u_fxAmt * 0.65;
      }
      int axis = ins.z - (ins.z / 3) * 3;
      if (axis == 0) q.xz = rot2(q.xz, rate * q.y);
      else if (axis == 1) q.xy = rot2(q.xy, rate * q.z);
      else q.yz = rot2(q.yz, rate * q.x);
      scaleAcc *= (1.0 + 0.35 * abs(rate));
      domOp = 10;
    } else if (op == 11) {
      int iters = 1 + (ins.y & 3);
      float offset = 0.35 + (b / 255.0) * 1.85;
      float sc = 1.15 + (c / 255.0) * 0.85;
      float shift = offset * (sc - 1.0);
      for (int k = 0; k < 4; k++) {
        if (k >= iters) break;
        q = abs(q);
        if (q.x < q.y) q.xy = q.yx;
        if (q.x < q.z) q.xz = q.zx;
        if (q.y < q.z) q.yz = q.zy;
        q = q * sc - vec3(shift);
        scaleAcc *= sc;
      }
      domOp = 11;
    } else if (op == 12) {
      if (ins.y > 0) {
        float per = 1.4 + (a / 255.0) * 6.6;
        q.x = mod(q.x + 0.5 * per, per) - 0.5 * per;
      }
      if (ins.z > 0) {
        float per = 1.4 + (b / 255.0) * 6.6;
        q.y = mod(q.y + 0.5 * per, per) - 0.5 * per;
      }
      if (ins.w > 0) {
        float per = 1.4 + (c / 255.0) * 6.6;
        q.z = mod(q.z + 0.5 * per, per) - 0.5 * per;
      }
      domOp = 12;
    } else if (op >= 1 && op <= 7) {
      float d = 100.0;
      if (op == 1) {
        float h = (a - 128.0) * 0.03125;
        d = (q.y - h) / scaleAcc;
      } else if (op == 2) {
        float r = 0.15 + (a / 255.0) * 2.65;
        d = (length(q) - r) / scaleAcc;
      } else if (op == 3) {
        vec3 bx = vec3(0.12) + vec3(a, b, c) * (2.68 / 255.0);
        vec3 v = abs(q) - bx;
        d = (length(max(v, 0.0)) + min(max(v.x, max(v.y, v.z)), 0.0)) / scaleAcc;
      } else if (op == 4) {
        float R = 0.25 + (a / 255.0) * 2.55;
        float r = 0.06 + (b / 255.0) * 0.78;
        vec2 tt = vec2(length(q.xz) - R, q.y);
        d = (length(tt) - r) / scaleAcc;
      } else if (op == 5) {
        float s = 0.20 + (a / 255.0) * 2.80;
        vec3 ap = abs(q);
        d = ((ap.x + ap.y + ap.z - s) * INV_SQRT3) / scaleAcc;
      } else if (op == 6) {
        float r = 0.10 + (a / 255.0) * 2.00;
        float h = 0.20 + (b / 255.0) * 3.20;
        vec2 v = abs(vec2(length(q.xz), q.y)) - vec2(r, h);
        d = (min(max(v.x, v.y), 0.0) + length(max(v, 0.0))) / scaleAcc;
      } else if (op == 7) {
        float f = 0.8 + (a / 255.0) * 4.2;
        float th = 0.04 + (b / 255.0) * 0.42;
        float R = 0.6 + (c / 255.0) * 3.4;
        vec3 qf = q * f;
        float g = (abs(dot(sin(qf), cos(qf.zxy))) / f - th) * 0.72;
        d = max(g, length(q) - R) / scaleAcc;
      }

      if (i == u_fxInst && u_fxAmt > 0.01) {
        float distHit = length(worldP - u_fxPos);
        if (u_fxType == 1) {
          d += sin(distHit * 18.0 - (1.0 - u_fxAmt) * 22.0) * 0.075 * u_fxAmt;
        } else if (u_fxType == 5) {
          vec3 cell = floor(wp * 7.0 + vec3(floor(u_time * 18.0)));
          float h = hash3(cell) - 0.5;
          d += h * 0.22 * u_fxAmt;
        } else if (u_fxType == 4) {
          d += sin(wp.y * 12.0 + u_time * 24.0) * 0.06 * u_fxAmt;
        }
      }

      if (i == u_nopInst && u_nopAmt > 0.005) {
        float cellNoise = hash3(floor(wp * 8.5));
        float carve = max(0.0, u_nopAmt * 1.45 - cellNoise * 0.55);
        d += carve * 0.65;
      }

      int m = (domOp != 0) ? domOp : op;
      if (sp < 8) {
        dStack[sp] = d;
        idStack[sp] = i;
        matStack[sp] = m;
        sp++;
      } else if (d < dStack[7]) {
        dStack[7] = d;
        idStack[7] = i;
        matStack[7] = m;
      }
    } else if (op == 13 && sp >= 2) {
      float d2 = dStack[sp - 1]; int id2 = idStack[sp - 1]; int m2 = matStack[sp - 1];
      float d1 = dStack[sp - 2];
      sp--;
      if (d2 < d1) {
        dStack[sp - 1] = d2;
        idStack[sp - 1] = id2;
        matStack[sp - 1] = m2;
      }
    } else if (op == 14 && sp >= 2) {
      float d2 = dStack[sp - 1];
      float d1 = dStack[sp - 2];
      sp--;
      float k = 0.02 + (a / 255.0) * 0.48;
      if (i == u_fxInst && u_fxType == 2 && u_fxAmt > 0.01) {
        d2 += sin((1.0 - u_fxAmt) * 9.0) * 0.14 * u_fxAmt;
      }
      float h = clamp(0.5 - 0.5 * (d1 + d2) / k, 0.0, 1.0);
      float d = mix(d1, -d2, h) + k * h * (1.0 - h);
      dStack[sp - 1] = d;
      if (-d2 > d1 - 0.015) {
        idStack[sp - 1] = i;
        matStack[sp - 1] = 14;
      }
    } else if (op == 15 && sp >= 2) {
      float d2 = dStack[sp - 1]; int id2 = idStack[sp - 1]; int m2 = matStack[sp - 1];
      float d1 = dStack[sp - 2]; int id1 = idStack[sp - 2]; int m1 = matStack[sp - 2];
      sp--;
      float k = 0.05 + (a / 255.0) * 1.15;
      if (ins.z < 128) {
        float h = clamp(0.5 + 0.5 * (d2 - d1) / k, 0.0, 1.0);
        float d = mix(d2, d1, h) - k * h * (1.0 - h);
        dStack[sp - 1] = d;
        idStack[sp - 1] = (d2 < d1) ? id2 : id1;
        matStack[sp - 1] = (h > 0.22 && h < 0.78) ? 15 : (d2 < d1 ? m2 : m1);
      } else if (ins.z < 192) {
        float h = clamp(0.5 - 0.5 * (d2 - d1) / k, 0.0, 1.0);
        float d = mix(d2, d1, h) + k * h * (1.0 - h);
        dStack[sp - 1] = d;
        idStack[sp - 1] = (d2 > d1) ? id2 : id1;
        matStack[sp - 1] = (h > 0.22 && h < 0.78) ? 15 : (d2 > d1 ? m2 : m1);
      } else {
        float h = clamp(0.5 + 0.5 * (d2 - d1) / k, 0.0, 1.0);
        float u = mix(d2, d1, h) - k * h * (1.0 - h);
        float shell = 0.04 + (c / 255.0) * 0.22;
        dStack[sp - 1] = abs(u) - shell;
        idStack[sp - 1] = i;
        matStack[sp - 1] = 15;
      }
    }
  }

  if (sp == 0) return vec3(100.0, -1.0, 0.0);

  float bestD = dStack[0];
  int bestId = idStack[0];
  int bestMat = matStack[0];
  for (int k = 1; k < 8; k++) {
    if (k >= sp) break;
    if (dStack[k] < bestD) {
      bestD = dStack[k];
      bestId = idStack[k];
      bestMat = matStack[k];
    }
  }
  return vec3(bestD, float(bestId), float(bestMat));
}

vec3 evalTapeB(vec3 wp) {
  vec3 q = wp;
  float scaleAcc = 1.0;
  int domOp = 0;

  float dStack[8];
  int idStack[8];
  int matStack[8];
  int sp = 0;

  for (int i = 0; i < 32; i++) {
    ivec4 ins = u_progOpB[i];
    int op = ins.x & 15;
    if (op == 0 || op == 1) continue;

    vec4 pf = u_progPB[i];
    float a = pf.y;
    float b = pf.z;
    float c = pf.w;

    if (op == 8) {
      q = wp - vec3(a - 128.0, b - 128.0, c - 128.0) * 0.03125;
      scaleAcc = 1.0;
      domOp = 0;
    } else if (op == 9) {
      q.xz = rot2(q.xz, (a / 255.0) * TAU);
      q.yz = rot2(q.yz, (b / 255.0) * TAU);
      q.xy = rot2(q.xy, (c / 255.0) * TAU);
    } else if (op == 10) {
      float rate = (a - 128.0) / 56.0;
      int axis = ins.z - (ins.z / 3) * 3;
      if (axis == 0) q.xz = rot2(q.xz, rate * q.y);
      else if (axis == 1) q.xy = rot2(q.xy, rate * q.z);
      else q.yz = rot2(q.yz, rate * q.x);
      scaleAcc *= (1.0 + 0.35 * abs(rate));
      domOp = 10;
    } else if (op == 11) {
      int iters = 1 + (ins.y & 3);
      float offset = 0.35 + (b / 255.0) * 1.85;
      float sc = 1.15 + (c / 255.0) * 0.85;
      float shift = offset * (sc - 1.0);
      for (int k = 0; k < 4; k++) {
        if (k >= iters) break;
        q = abs(q);
        if (q.x < q.y) q.xy = q.yx;
        if (q.x < q.z) q.xz = q.zx;
        if (q.y < q.z) q.yz = q.zy;
        q = q * sc - vec3(shift);
        scaleAcc *= sc;
      }
      domOp = 11;
    } else if (op == 12) {
      if (ins.y > 0) { float per = 1.4 + (a / 255.0) * 6.6; q.x = mod(q.x + 0.5 * per, per) - 0.5 * per; }
      if (ins.z > 0) { float per = 1.4 + (b / 255.0) * 6.6; q.y = mod(q.y + 0.5 * per, per) - 0.5 * per; }
      if (ins.w > 0) { float per = 1.4 + (c / 255.0) * 6.6; q.z = mod(q.z + 0.5 * per, per) - 0.5 * per; }
      domOp = 12;
    } else if (op >= 2 && op <= 7) {
      float d = 100.0;
      if (op == 2) {
        d = (length(q) - (0.15 + (a / 255.0) * 2.65)) / scaleAcc;
      } else if (op == 3) {
        vec3 v = abs(q) - (vec3(0.12) + vec3(a, b, c) * (2.68 / 255.0));
        d = (length(max(v, 0.0)) + min(max(v.x, max(v.y, v.z)), 0.0)) / scaleAcc;
      } else if (op == 4) {
        vec2 tt = vec2(length(q.xz) - (0.25 + (a / 255.0) * 2.55), q.y);
        d = (length(tt) - (0.06 + (b / 255.0) * 0.78)) / scaleAcc;
      } else if (op == 5) {
        vec3 ap = abs(q);
        d = ((ap.x + ap.y + ap.z - (0.20 + (a / 255.0) * 2.80)) * INV_SQRT3) / scaleAcc;
      } else if (op == 6) {
        vec2 v = abs(vec2(length(q.xz), q.y)) - vec2(0.10 + (a / 255.0) * 2.00, 0.20 + (b / 255.0) * 3.20);
        d = (min(max(v.x, v.y), 0.0) + length(max(v, 0.0))) / scaleAcc;
      } else if (op == 7) {
        float f = 0.8 + (a / 255.0) * 4.2;
        float th = 0.04 + (b / 255.0) * 0.42;
        float R = 0.6 + (c / 255.0) * 3.4;
        vec3 qf = q * f;
        float g = (abs(dot(sin(qf), cos(qf.zxy))) / f - th) * 0.72;
        d = max(g, length(q) - R) / scaleAcc;
      }
      int m = (domOp != 0) ? domOp : op;
      if (sp < 8) { dStack[sp] = d; idStack[sp] = i; matStack[sp] = m; sp++; }
      else if (d < dStack[7]) { dStack[7] = d; idStack[7] = i; matStack[7] = m; }
    } else if (op == 13 && sp >= 2) {
      float d2 = dStack[sp - 1]; int id2 = idStack[sp - 1]; int m2 = matStack[sp - 1];
      sp--;
      if (d2 < dStack[sp - 1]) { dStack[sp - 1] = d2; idStack[sp - 1] = id2; matStack[sp - 1] = m2; }
    } else if (op == 14 && sp >= 2) {
      float d2 = dStack[sp - 1]; float d1 = dStack[sp - 2]; sp--;
      float k = 0.02 + (a / 255.0) * 0.48;
      float h = clamp(0.5 - 0.5 * (d1 + d2) / k, 0.0, 1.0);
      dStack[sp - 1] = mix(d1, -d2, h) + k * h * (1.0 - h);
      if (-d2 > d1 - 0.015) { idStack[sp - 1] = i; matStack[sp - 1] = 14; }
    } else if (op == 15 && sp >= 2) {
      float d2 = dStack[sp - 1]; int id2 = idStack[sp - 1]; int m2 = matStack[sp - 1];
      float d1 = dStack[sp - 2]; int id1 = idStack[sp - 2]; int m1 = matStack[sp - 2];
      sp--;
      float k = 0.05 + (a / 255.0) * 1.15;
      if (ins.z < 128) {
        float h = clamp(0.5 + 0.5 * (d2 - d1) / k, 0.0, 1.0);
        dStack[sp - 1] = mix(d2, d1, h) - k * h * (1.0 - h);
        idStack[sp - 1] = (d2 < d1) ? id2 : id1;
        matStack[sp - 1] = (h > 0.22 && h < 0.78) ? 15 : (d2 < d1 ? m2 : m1);
      } else if (ins.z < 192) {
        float h = clamp(0.5 - 0.5 * (d2 - d1) / k, 0.0, 1.0);
        dStack[sp - 1] = mix(d2, d1, h) + k * h * (1.0 - h);
        idStack[sp - 1] = (d2 > d1) ? id2 : id1;
        matStack[sp - 1] = (h > 0.22 && h < 0.78) ? 15 : (d2 > d1 ? m2 : m1);
      } else {
        float h = clamp(0.5 + 0.5 * (d2 - d1) / k, 0.0, 1.0);
        float u = mix(d2, d1, h) - k * h * (1.0 - h);
        dStack[sp - 1] = abs(u) - (0.04 + (c / 255.0) * 0.22);
        idStack[sp - 1] = i; matStack[sp - 1] = 15;
      }
    }
  }

  if (sp == 0) return vec3(100.0, -1.0, 0.0);
  float bestD = dStack[0];
  int bestId = idStack[0];
  int bestMat = matStack[0];
  for (int k = 1; k < 8; k++) {
    if (k >= sp) break;
    if (dStack[k] < bestD) { bestD = dStack[k]; bestId = idStack[k]; bestMat = matStack[k]; }
  }
  return vec3(bestD, float(bestId), float(bestMat));
}

vec3 mapSDF(vec3 worldP) {
  // Continuous infinite architectural ground plane unifying ALL sectors seamlessly!
  float bestD = worldP.y - u_floorH;
  int bestId = 1;
  int bestMat = 1;

  // 1. Active Sector A (real 128-byte SDF-VM)
  vec3 wpA = worldP - u_sectorOrigin;
  float boundA = max(abs(wpA.x) - 6.35, abs(wpA.z) - 6.35);
  if (boundA < 1.2) {
    vec3 resA = evalTapeA(wpA, worldP);
    float dA = max(resA.x, boundA);
    if (dA < bestD) {
      bestD = dA;
      bestId = int(resA.y + 0.5);
      bestMat = int(resA.z + 0.5);
    }
  } else {
    bestD = min(bestD, boundA + 0.15);
  }

  // 2. Adjacent Neighbor Sector B (REAL 128-byte SDF-VM already solid across the border — zero popping!)
  float boundB = 100.0;
  if (u_hasB == 1) {
    vec3 wpB = worldP - u_sectorOriginB;
    boundB = max(abs(wpB.x) - 6.35, abs(wpB.z) - 6.35);
    if (boundB < 1.2) {
      vec3 resB = evalTapeB(wpB);
      float dB = max(resB.x, boundB);
      if (dB < bestD) {
        bestD = dB;
        bestId = -3;
        bestMat = int(resB.z + 0.5);
      }
    } else {
      bestD = min(bestD, boundB + 0.15);
    }
  }

  // 3. Distant horizon silhouettes 2+ sectors away
  if (boundA > 0.35 && boundB > 0.35) {
    vec2 hScape = mapHorizonScape(worldP);
    if (hScape.x < bestD) {
      bestD = hScape.x;
      bestId = -2;
      bestMat = int(hScape.y);
    }
  }

  // 4. Fixed-pool 3D SDF Enemies (cheap bounding-sphere early-out per entity)
  for (int i = 0; i < 6; i++) {
    float r = u_entPosR[i].w;
    if (r <= 0.01) continue;
    vec3 q = worldP - u_entPosR[i].xyz;
    float dBound = length(q) - r * 1.75;
    if (dBound >= bestD) continue;

    int etype = int(u_entMeta[i].x + 0.5);
    float dmg = u_entMeta[i].y;
    float chargeOrCarve = u_entMeta[i].w;
    float dE = 100.0;

    if (etype == 1) {
      // Clock-Leech: spinning bladed octahedron + orbiting beat ring
      vec3 rq = q;
      rq.xz = rot2(rq.xz, u_time * (2.6 + dmg * 4.0) + float(i));
      rq.xy = rot2(rq.xy, u_time * 1.8);
      vec3 ap = abs(rq);
      float oct = (ap.x + ap.y + ap.z - r * 1.15) * INV_SQRT3;
      vec2 tr = vec2(length(rq.xz) - r * 1.18, rq.y);
      float ring = length(tr) - r * 0.14;
      dE = min(oct, ring);
    } else if (etype == 2) {
      // Tape-Worm: 3-segment smooth-blended metaball serpentine body
      float ph = u_time * 3.2 + float(i) * 2.0;
      vec3 q0 = q - vec3(0.0, sin(ph) * 0.12, 0.0);
      vec3 q1 = q - vec3(sin(ph) * r * 0.85, 0.0, cos(ph) * r * 0.85);
      vec3 q2 = q + vec3(sin(ph + 1.1) * r * 0.9, -0.06, cos(ph + 1.1) * r * 0.9);
      float s0 = length(q0) - r * 0.72;
      float s1 = length(q1) - r * 0.58;
      float s2 = length(q2) - r * 0.46;
      dE = smin(smin(s0, s1, 0.24), s2, 0.22);
    } else if (etype == 3) {
      // Sub-Warden: beveled obsidian monolith + kick-charging hovering crown halo
      vec3 mq = q;
      mq.xz = rot2(mq.xz, u_time * 0.6 + float(i));
      vec3 b = abs(mq) - vec3(r * 0.62, r * 1.18, r * 0.62);
      float body = length(max(b, 0.0)) + min(max(b.x, max(b.y, b.z)), 0.0) - 0.06;
      vec3 cq = mq - vec3(0.0, r * (1.05 + chargeOrCarve * 0.28), 0.0);
      float crown = length(vec2(length(cq.xz) - r * (0.78 + chargeOrCarve * 0.25), cq.y)) - r * 0.14;
      dE = min(body, crown);
    } else if (etype == 4) {
      // Convergence Boss Core: towering folded polyhedral reactor + twin gyro rings
      vec3 bq = q;
      bq.xz = rot2(bq.xz, u_time * 0.75);
      bq.yz = rot2(bq.yz, u_time * 0.45);
      vec3 ap = abs(bq);
      float core = (ap.x + ap.y + ap.z - r * 1.28) * INV_SQRT3;
      float r1 = length(vec2(length(bq.xz) - r * 1.38, bq.y)) - r * 0.14;
      float r2 = length(vec2(length(bq.xy) - r * 1.24, bq.z)) - r * 0.11;
      dE = min(core, min(r1, r2));
    } else if (etype == 5) {
      // Boss Stem-Limb: orbiting sculpted resonator pylon
      vec3 lq = q;
      lq.xz = rot2(lq.xz, -u_time * 1.6 + float(i));
      vec3 b = abs(lq) - vec3(r * 0.44, r * 0.96, r * 0.44);
      float pylon = length(max(b, 0.0)) + min(max(b.x, max(b.y, b.z)), 0.0) - 0.05;
      float orb = length(lq - vec3(0.0, r * 0.85, 0.0)) - r * 0.34;
      dE = smin(pylon, orb, 0.14);
    } else if (etype == 6) {
      // Phase-Siren: dual counter-rotating harmonic rings + pulsing orb core
      vec3 sq1 = q;
      sq1.xz = rot2(sq1.xz, u_time * 2.2 + float(i));
      sq1.yz = rot2(sq1.yz, 0.65);
      vec3 sq2 = q;
      sq2.xy = rot2(sq2.xy, -u_time * 2.8);
      float ringA = length(vec2(length(sq1.xz) - r * 1.12, sq1.y)) - r * 0.12;
      float ringB = length(vec2(length(sq2.xy) - r * 0.78, sq2.z)) - r * 0.10;
      float core = length(q) - r * (0.36 + chargeOrCarve * 0.16);
      dE = min(core, min(ringA, ringB));
    } else {
      // Mirror-Wraith: razor-faceted twisted double-prism crystal
      vec3 wq = q;
      wq.xz = rot2(wq.xz, u_time * 3.4 + wq.y * 2.0);
      vec3 ap = abs(wq);
      float shard = (ap.x * 1.15 + ap.y * 0.65 + ap.z * 1.15 - r * 1.25) * INV_SQRT3;
      float halo = length(vec2(length(wq.xz) - r * 0.92, abs(wq.y) - r * 0.35)) - r * 0.09;
      dE = min(shard, halo);
    }

    // SDF damage fracture & 2:SUB carving directly on the enemy silhouette (no HP bars!)
    if (dmg > 0.04) {
      float jit = sin(q.x * 16.0 + u_time * 18.0) * sin(q.y * 16.0 - u_time * 14.0) * sin(q.z * 16.0);
      dE += jit * (0.04 + dmg * 0.11);
    }
    if (etype != 3 && etype != 4 && chargeOrCarve > 0.05) {
      float hole = length(q - vec3(0.18, 0.08, -0.15)) - r * (0.35 + chargeOrCarve * 0.38);
      dE = max(dE, -hole);
    }

    if (dE < bestD) {
      bestD = dE;
      bestId = -10 - i;
      bestMat = 20 + etype;
    }
  }

  // 5. Kick-Synced Jump Pads (2 per sector)
  for (int p = 0; p < 2; p++) {
    float pr = u_padPos[p].w;
    if (pr <= 0.01) continue;
    vec3 pq = worldP - u_padPos[p].xyz;
    float dPadBound = length(pq) - (pr + 0.35);
    if (dPadBound < bestD) {
      vec2 cv = abs(vec2(length(pq.xz), pq.y)) - vec2(pr, 0.09);
      float disc = min(max(cv.x, cv.y), 0.0) + length(max(cv, 0.0)) - 0.03;
      float ring = length(vec2(length(pq.xz) - pr * 0.82, pq.y - 0.09)) - 0.045;
      float dPad = min(disc, ring);
      if (dPad < bestD) {
        bestD = dPad;
        bestId = -20;
        bestMat = 26;
      }
    }
  }

  // 6. Expanding Jumpable Shockwave Ring (positive w = enemy crimson, negative w = player cyan/gold slam!)
  float swAmt = abs(u_shockwave.w);
  if (swAmt > 0.02) {
    vec3 sq = worldP - vec3(u_shockwave.x, u_floorH + 0.24, u_shockwave.z);
    float ringD = length(vec2(length(sq.xz) - u_shockwave.y, sq.y)) - (0.11 + swAmt * 0.07);
    if (ringD < bestD) {
      bestD = ringD;
      bestId = -21;
      bestMat = (u_shockwave.w < 0.0) ? 33 : 27;
    }
  }

  // 7. Spatial DAW: 3D 16-Step Sequencer Arc (spacious ~123° monolith arc — clean gaps & zero wall overlap!)
  if (u_stepRingOrigin.w > 0.5) {
    vec3 rq = worldP - u_stepRingOrigin.xyz;
    float rDist = abs(length(rq.xz) - u_stepRingMeta.z) - 0.30;
    float yDist = abs(rq.y - 0.72) - 0.92;
    if (max(rDist, yDist) < bestD) {
      float curS = u_stepRingMeta.y;
      float hovS = u_stepRingMeta.w;
      for (int s = 0; s < 16; s++) {
        float u = float(s) / 15.0;
        float ang = u_stepRingMeta.x + (u - 0.5) * 2.15;
        vec3 pPos = u_stepRingOrigin.xyz + vec3(sin(ang) * u_stepRingMeta.z, u_stepHeights[s] * 0.5, -cos(ang) * u_stepRingMeta.z);
        vec3 pq = worldP - pPos;
        vec3 b = abs(pq) - vec3(0.085, u_stepHeights[s] * 0.5, 0.085);
        float dPil = length(max(b, 0.0)) + min(max(b.x, max(b.y, b.z)), 0.0) - 0.018;
        if (dPil < bestD) {
          bestD = dPil;
          bestId = -30 - s;
          bestMat = (abs(float(s) - curS) < 0.5 || (hovS >= -0.5 && abs(float(s) - hovS) < 0.5)) ? 29 : 28;
        }
      }
    }
  }

  // 8. Spatial DAW: 3D Automation Path Looper (Playhead Orb + 8 Spline Markers)
  if (u_pathOrb.w > 0.5) {
    float dOrb = length(worldP - u_pathOrb.xyz) - 0.24;
    if (dOrb < bestD) {
      bestD = dOrb;
      bestId = -50;
      bestMat = 30;
    }
    for (int n = 0; n < 8; n++) {
      if (u_pathNodes[n].w <= 0.5) continue;
      float dN = length(worldP - u_pathNodes[n].xyz) - 0.085;
      if (dN < bestD) {
        bestD = dN;
        bestId = -51;
        bestMat = 30;
      }
    }
  }

  // 9. Spatial DAW: Up to 4 Placeable 3D Audio Sound Totems
  for (int ti = 0; ti < 4; ti++) {
    float tType = u_totemPosType[ti].w;
    if (tType < 0.5) continue;
    vec3 tq = worldP - u_totemPosType[ti].xyz;
    if (length(tq) - 0.85 >= bestD) continue;
    tq.xz = rot2(tq.xz, u_time * (1.2 + float(ti) * 0.4));
    float dT = 100.0;
    if (tType < 1.5) {
      // 0: SUB DRONE — monolith + bass ring
      float colD = sdCylY(tq, 0.18, 0.48);
      float ringD = sdTorusXZ(tq - vec3(0.0, sin(u_time * 3.0) * 0.12, 0.0), vec2(0.38, 0.05));
      dT = min(colD, ringD);
    } else if (tType < 2.5) {
      // 1: EUCLID BELL — levitating crystal octahedron + halo
      vec3 ap = abs(tq);
      float oct = (ap.x + ap.y + ap.z - 0.44) * INV_SQRT3;
      float halo = sdTorusXY(tq, vec2(0.42, 0.04));
      dT = min(oct, halo);
    } else if (tType < 3.5) {
      // 2: ACID PULSE — twisted double torus stack
      vec3 aq = tq;
      aq.xz = rot2(aq.xz, aq.y * 4.0);
      float t1 = sdTorusXZ(aq - vec3(0.0, 0.18, 0.0), vec2(0.32, 0.08));
      float t2 = sdTorusXZ(aq + vec3(0.0, 0.18, 0.0), vec2(0.32, 0.08));
      dT = smin(t1, t2, 0.12);
    } else {
      // 3: GRANULAR SHIMMER — floating sphere + orbiting satellites
      float core = length(tq) - 0.24;
      vec3 sq = tq;
      sq.xy = rot2(sq.xy, u_time * 2.5);
      float sat = length(vec3(abs(sq.x) - 0.42, sq.y, sq.z)) - 0.09;
      dT = min(core, sat);
    }
    if (dT < bestD) {
      bestD = dT;
      bestId = -60 - ti;
      bestMat = 31;
    }
  }

  // 10. Dimensional Portal Rift (swirling toroidal gateway opened on Boss defeat!)
  if (u_portal.w > 0.05) {
    vec3 pq = worldP - u_portal.xyz;
    float pR = u_portal.w;
    if (length(pq) - (pR + 0.45) < bestD) {
      vec3 rpq = pq;
      rpq.xz = rot2(rpq.xz, u_time * 0.9);
      float frame = sdTorusXY(rpq, vec2(pR, 0.14 + 0.04 * sin(atan(rpq.y, rpq.x) * 6.0 - u_time * 6.0)));
      float inner = length(vec3(rpq.xy, rpq.z * 3.5)) - pR * 0.72;
      float dPort = min(frame, inner);
      if (dPort < bestD) {
        bestD = dPort;
        bestId = -70;
        bestMat = (frame < inner) ? 32 : 34;
      }
    }
  }

  // 11. 6 Visible 3D Sound Source Beacons (KICK, BREAK, IDM, SYNTH, FX, ROOM) — audio-reactive & editable!
  for (int si = 0; si < 6; si++) {
    float sr = u_soundNodesPos[si].w;
    if (sr <= 0.01) continue;
    vec3 sq = worldP - u_soundNodesPos[si].xyz;
    float peak = u_soundNodesState[si].x;
    float scaleP = 1.0 + peak * 0.28;
    if (length(sq) - (sr * 1.95 * scaleP) >= bestD) continue;
    vec3 rq = sq;
    rq.xz = rot2(rq.xz, u_time * (0.85 + float(si) * 0.22 + peak * 1.4));
    float dS = 100.0;
    if (si == 0) {
      // KICK: heavy beveled bass core + thumping shock ring
      float box = sdRoundBox(rq, vec3(sr * 0.62 * scaleP), 0.06);
      float ring = sdTorusXZ(rq, vec2(sr * (1.05 + peak * 0.35), 0.055));
      dS = min(box, ring);
    } else if (si == 1) {
      // BREAK: stacked percussive twin torus + central striker column
      float t1 = sdTorusXZ(rq - vec3(0.0, 0.14, 0.0), vec2(sr * 0.85 * scaleP, 0.06));
      float t2 = sdTorusXZ(rq + vec3(0.0, 0.14, 0.0), vec2(sr * 0.68, 0.05));
      float col = sdCylY(rq, sr * 0.24, sr * 0.72);
      dS = min(col, min(t1, t2));
    } else if (si == 2) {
      // IDM: jagged spinning stutter octahedron + tilted ring
      vec3 iq = rq;
      iq.xy = rot2(iq.xy, u_time * 2.1);
      vec3 ap = abs(iq);
      float oct = (ap.x + ap.y + ap.z - sr * 1.02 * scaleP) * INV_SQRT3;
      float ring = sdTorusXY(iq, vec2(sr * 1.08, 0.045));
      dS = min(oct, ring);
    } else if (si == 3) {
      // SYNTH: resonant harmonic orb + dual perpendicular orbital halos
      float orb = length(rq) - sr * 0.56 * scaleP;
      float r1 = sdTorusXZ(rq, vec2(sr * 1.05, 0.045));
      vec3 rq2 = rq;
      rq2.yz = rot2(rq2.yz, 1.15);
      float r2 = sdTorusXY(rq2, vec2(sr * 0.92, 0.04));
      dS = min(orb, min(r1, r2));
    } else if (si == 4) {
      // FX: twisted prism + pulsing modulation ring
      vec3 fq = rq;
      fq.xz = rot2(fq.xz, fq.y * 3.5);
      float box = sdRoundBox(fq, vec3(sr * 0.42, sr * 0.72 * scaleP, sr * 0.42), 0.05);
      float halo = sdTorusXY(rq, vec2(sr * 1.02, 0.05));
      dS = min(box, halo);
    } else {
      // ROOM: acoustic dome sphere + wide horizon ring
      float dome = length(rq) - sr * 0.62 * scaleP;
      float ring = sdTorusXZ(rq, vec2(sr * 1.18, 0.05));
      dS = min(dome, ring);
    }
    if (dS < bestD) {
      bestD = dS;
      bestId = -80 - si;
      bestMat = 35;
    }
  }

  return vec3(bestD, float(bestId), float(bestMat));
}

vec3 calcNormal(vec3 p) {
  const vec2 e = vec2(0.0045, -0.0045);
  return normalize(
    e.xyy * mapSDF(p + e.xyy).x +
    e.yyx * mapSDF(p + e.yyx).x +
    e.yxy * mapSDF(p + e.yxy).x +
    e.xxx * mapSDF(p + e.xxx).x
  );
}

float calcAO(vec3 p, vec3 n) {
  float occ = 0.0;
  float sca = 1.0;
  for (int i = 1; i <= 4; i++) {
    float h = 0.06 + 0.18 * float(i);
    float d = mapSDF(p + n * h).x;
    occ += (h - d) * sca;
    sca *= 0.68;
  }
  return clamp(1.0 - 1.35 * occ, 0.14, 1.0);
}

// Fast 12-step soft SDF penumbra shadows along key directional light
float calcSoftShadow(vec3 ro, vec3 rd, float mint, float maxt, float k) {
  if (u_qualityTier == 0) return 1.0;
  float res = 1.0;
  float t = mint;
  for (int i = 0; i < 12; i++) {
    float h = mapSDF(ro + rd * t).x;
    if (h < 0.004) return 0.14;
    res = min(res, k * h / t);
    t += clamp(h, 0.08, 1.15);
    if (t > maxt) break;
  }
  return clamp(res, 0.14, 1.0);
}

vec3 sampleSkyDome(vec3 dir, vec3 voidFog, vec3 voidSky) {
  float skyYaw = atan(dir.x, -dir.z) / TAU + 0.5;
  float skyU = 1.0 - abs(fract(skyYaw * 2.0) * 2.0 - 1.0);
  float skyV = clamp(0.5 + asin(clamp(dir.y, -1.0, 1.0)) / 3.14159265, 0.01, 0.99);
  vec3 skyCol = texture(u_bgTex, vec2(skyU, skyV)).rgb;
  float skyElevMask = smoothstep(-0.04, 0.14, dir.y);
  vec3 gradedSky = mix(voidFog, skyCol * 0.78 + voidSky * 0.16, skyElevMask);
  return mix(voidSky, gradedSky, clamp(u_bgMix, 0.0, 1.0));
}

// Fast 1-bounce glossy reflection ray for reflective brutalist floor, crystals, tori & portals
vec3 traceReflection(vec3 ro, vec3 rd, vec3 voidFog, vec3 voidSky) {
  float t = 0.08;
  for (int i = 0; i < 16; i++) {
    vec3 p = ro + rd * t;
    vec3 r = mapSDF(p);
    if (r.x < 0.015) {
      int m = int(r.z + 0.5);
      vec3 base = mix(vec3(0.14, 0.18, 0.22), u_colMain, 0.55);
      if (m >= 21 && m <= 27) base = mix(u_colAccent, vec3(1.0, 0.35, 0.24), 0.65);
      else if (m == 28 || m == 29 || m == 31 || m == 32 || m == 33) base = mix(u_colMain, vec3(0.95, 0.96, 0.42), 0.55) * 1.4;
      else if (m == 10 || m == 11) base = mix(u_colMain, u_colAccent, 0.65);
      float atten = exp(-0.09 * t);
      return mix(voidFog, base * (0.65 + u_kickEnv * 0.35), atten);
    }
    t += max(0.06, r.x * 1.15);
    if (t > 14.0) break;
  }
  return sampleSkyDome(rd, voidFog, voidSky);
}

float bayer4(vec2 fragCoord) {
  ivec2 p = ivec2(fragCoord) & 3;
  int x = p.x;
  int y = p.y;
  int a = ((x & 1) ^ (y & 1));
  int b = (y & 1);
  int c = (((x >> 1) & 1) ^ ((y >> 1) & 1));
  int d = ((y >> 1) & 1);
  int v = (a << 3) | (b << 2) | (c << 1) | d;
  return (float(v) + 0.5) / 16.0;
}

float bytecodeTexture(vec3 p, int inst, int mat) {
  if (mat == 1) {
    // Crisp high-readability architectural floor grid + 14m sector boundary marker!
    vec2 g1 = abs(fract(p.xz * 0.5 - 0.5) - 0.5) / max(fwidth(p.xz * 0.5), vec2(0.004));
    float majorLine = 1.0 - clamp(min(g1.x, g1.y), 0.0, 1.0);
    vec2 g2 = abs(fract(p.xz * 2.0 - 0.5) - 0.5) / max(fwidth(p.xz * 2.0), vec2(0.004));
    float minorLine = (1.0 - clamp(min(g2.x, g2.y), 0.0, 1.0)) * 0.28;
    // Highlight 14m sector threshold border cleanly on the floor
    vec2 secDist = abs(abs(p.xz - u_sectorOrigin.xz) - vec2(7.0));
    float border = 1.0 - smoothstep(0.0, 0.14, min(secDist.x, secDist.y));
    return 0.12 + majorLine * 0.55 + minorLine + border * 0.75;
  }
  vec3 gp = p * 2.4;
  vec3 cell = abs(fract(gp - 0.5) - 0.5) / max(fwidth(gp), vec3(0.003));
  float wire = 1.0 - clamp(min(min(cell.x, cell.y), cell.z), 0.0, 1.0);
  ivec3 ip = ivec3(floor(p * 3.5));
  float bitGlow = float((ip.x ^ ip.y ^ ip.z ^ inst) & 7) / 7.0;
  if (mat == 14) {
    float diag = smoothstep(0.68, 0.94, abs(sin((p.x + p.y + p.z) * 12.0)));
    return 0.24 + diag * 0.48;
  }
  return 0.16 + wire * 0.30 + bitGlow * 0.18;
}

void main() {
  vec2 ndc = v_uv * 2.0 - 1.0;
  float aspect = u_resolution.x / max(1.0, u_resolution.y);
  vec2 uv = vec2(ndc.x * aspect, ndc.y);

  vec3 ro = u_camPos;
  vec3 rd = normalize(u_camFwd * u_fovScale + u_camRight * uv.x + u_camUp * uv.y);

  float t = 0.02;
  float maxT = 110.0;
  vec3 hit = vec3(100.0, -1.0, 0.0);
  bool didHit = false;
  float stepsNorm = 0.0;

  for (int i = 0; i < 104; i++) {
    vec3 p = ro + rd * t;
    vec3 res = mapSDF(p);
    if (res.x < 0.005 + t * 0.0003) {
      hit = res;
      didHit = true;
      stepsNorm = float(i) / 104.0;
      break;
    }
    t += max(0.012 + t * 0.0012, res.x * 0.92);
    if (t > maxT) break;
  }

  // TRUE 360° WORLD-ANCHORED SKYBOX ONLY: ALL Haecceity shaders (51 BG + 13 FG + 40 Glitch)
  // live strictly on the sky dome BEHIND the 3D world — NEVER transparently blended onto 3D walls or floors!
  vec3 voidFog = u_colBg * 1.15 + u_colMain * 0.06;
  vec3 voidSky = mix(u_colBg * 0.65, u_colBg * 2.2 + u_colMain * 0.12, pow(1.0 - abs(rd.y), 2.2));
  float horizLine = (1.0 - smoothstep(0.0, 0.015, abs(rd.y))) * (0.20 + u_chamberEnv * 0.20);
  voidSky += u_colMain * horizLine;

  float skyYaw = atan(rd.x, -rd.z) / TAU + 0.5;
  float skyU = 1.0 - abs(fract(skyYaw * 2.0) * 2.0 - 1.0); // seamless mirrored 360° wrap
  float skyV = clamp(0.5 + asin(clamp(rd.y, -1.0, 1.0)) / 3.14159265, 0.01, 0.99);
  vec3 skyCol = texture(u_bgTex, vec2(skyU, skyV)).rgb;
  // Ground the skybox cleanly at the horizon so shaders live purely in the sky dome!
  float skyElevMask = smoothstep(-0.04, 0.14, rd.y);
  vec3 gradedSky = mix(voidFog, skyCol * 0.78 + voidSky * 0.16, skyElevMask);
  vec3 bg = mix(voidSky, gradedSky, clamp(u_bgMix, 0.0, 1.0));

  vec3 col = bg;

  if (didHit) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    int inst = int(floor(hit.y + 0.5));
    int mat = int(floor(hit.z + 0.5));

    vec3 l1 = normalize(vec3(0.55, 0.90, 0.45));
    vec3 l2 = normalize(vec3(-0.75, 0.35, -0.55));
    float diff1 = max(dot(n, l1), 0.0);
    float diff2 = max(dot(n, l2), 0.0);
    float sh = (t < 19.0 && diff1 > 0.05) ? calcSoftShadow(p + n * 0.03, l1, 0.08, 12.0, 8.5) : 1.0;
    float ao = calcAO(p, n);
    float rim = pow(clamp(1.0 - max(dot(n, -rd), 0.0), 0.0, 1.0), 2.5);
    float spec = pow(max(dot(reflect(-l1, n), -rd), 0.0), 22.0) * sh;
    float pat = bytecodeTexture(p, inst, mat);

    vec3 surfTint = mix(vec3(0.16, 0.19, 0.21), u_colMain, 0.52);
    if (mat == 1) {
      surfTint = mix(vec3(0.05, 0.07, 0.08), u_colMain * 0.42, 0.38);
    } else if (mat == 10 || mat == 11) {
      surfTint = mix(u_colMain, u_colAccent, 0.65);
    } else if (mat == 14) {
      surfTint = mix(vec3(0.08, 0.05, 0.05), u_colAccent * 0.9, 0.58);
    } else if (mat == 4 || mat == 5) {
      surfTint = mix(u_colMain, vec3(0.94, 0.97, 1.0), 0.42);
    } else if (mat == 7 || mat == 15) {
      surfTint = mix(u_colMain, vec3(0.58, 0.96, 0.72), 0.42);
    }

    float audioPulse = 1.0 + u_kickEnv * 0.38 + u_chamberEnv * 0.25;
    vec3 lit = surfTint * (0.20 + diff1 * 0.96 * sh + diff2 * 0.34) * ao;
    lit += surfTint * pat * (0.28 + u_chamberEnv * 0.18 + u_kickEnv * 0.14);
    lit += vec3(0.95, 0.98, 1.0) * spec * (mat == 1 ? 0.12 : 0.44) * ao;
    lit += mix(u_colMain, u_colAccent, 0.45) * rim * (0.42 + u_kickEnv * 0.45 + u_comboNorm * 0.28) * audioPulse;
    lit += u_colMain * pow(stepsNorm, 2.4) * 0.26;

    // Audio-reactive floor pulse wave synced to quarter-note beatPhase
    if (mat == 1) {
      float radFromSec = length(p.xz - u_sectorOrigin.xz);
      float beatWave = 1.0 - smoothstep(0.0, 0.55, abs(fract(radFromSec * 0.12 - u_beatPhase) - 0.5) * 6.0);
      lit += mix(u_colMain, u_colAccent, u_comboNorm) * beatWave * (0.08 + u_kickEnv * 0.24);
    }

    // Dynamic Colored 3D Point Light #0 (Muzzle Flash / Weapon Impact / Player Ground-Slam)
    if (u_dynLight0.w > 0.02) {
      vec3 toL0 = u_dynLight0.xyz - p;
      float d0 = length(toL0);
      float att0 = u_dynLight0.w / (1.0 + d0 * d0 * 0.22);
      float ndl0 = max(dot(n, toL0 / max(0.001, d0)), 0.15);
      lit += u_dynLight0Col * att0 * ndl0 * 1.15;
    }

    // Dynamic Colored 3D Point Light #1 (Nearest Enemy / Boss Core / Portal / Sound Totem)
    if (u_dynLight1.w > 0.02) {
      vec3 toL1 = u_dynLight1.xyz - p;
      float d1 = length(toL1);
      float att1 = u_dynLight1.w / (1.0 + d1 * d1 * 0.26);
      float ndl1 = max(dot(n, toL1 / max(0.001, d1)), 0.12);
      lit += u_dynLight1Col * att1 * ndl1 * 0.95;
    }

    // 1-Bounce Glossy Reflections on wet brutalist floor, crystal octahedra, tori & totems!
    if (u_qualityTier >= 1 && t < 16.5 && (mat == 1 || mat == 4 || mat == 5 || mat == 31 || mat == 32)) {
      vec3 refDir = reflect(rd, n);
      vec3 refCol = traceReflection(p + n * 0.03, refDir, voidFog, voidSky);
      float fresnel = 0.04 + 0.52 * pow(clamp(1.0 - max(dot(n, -rd), 0.0), 0.0, 1.0), 3.6);
      float refStrength = (mat == 1) ? (0.28 + fresnel * 0.42) : (0.34 + fresnel * 0.55);
      lit = mix(lit, lit + refCol * refStrength, 0.85);
    }

    // Acoustic Sonar Ping Ring (visualizing the 8 FDN acoustic ray probe shell!)
    if (u_sonarAge > 0.005 && u_sonarAge < 1.0) {
      float sDist = length(p - u_sonarOrigin);
      float sRad = u_sonarAge * 13.5;
      float sRing = 1.0 - smoothstep(0.0, 0.42, abs(sDist - sRad));
      lit += vec3(0.32, 0.98, 0.84) * sRing * (1.0 - u_sonarAge) * 1.45;
    }

    // Chamber Freeze crystalline frost sheen!
    if (u_freezeFx > 0.02) {
      float frost = 0.4 + 0.6 * rim;
      lit = mix(lit, lit * vec3(0.75, 0.96, 1.15) + vec3(0.20, 0.65, 0.95) * frost * 0.42, u_freezeFx * 0.55);
    }

    if (inst == u_hoverInst && u_hoverInst >= 0) {
      float scan = 0.5 + 0.5 * sin(gl_FragCoord.y * 1.35 - u_time * 14.0);
      lit = mix(lit, u_weaponColor * (0.65 + 0.45 * scan) + lit * 0.5, 0.38 + rim * 0.32);
    }

    if (inst == u_driftInst && u_driftInst >= 0) {
      float pulse = 0.5 + 0.5 * sin(u_time * 9.0);
      lit += vec3(0.95, 0.90, 0.22) * (0.18 + 0.22 * pulse) * (0.4 + rim);
    }

    float distHit = length(p - u_fxPos);
    if (u_fxAmt > 0.01 && (inst == u_fxInst || distHit < 2.2)) {
      float localMask = (inst == u_fxInst) ? 1.0 : exp(-distHit * 1.4);
      if (u_fxType == 1) {
        float ring = 1.0 - smoothstep(0.0, 0.32, abs(distHit - (1.0 - u_fxAmt) * 2.8));
        float holo = 0.5 + 0.5 * sin(p.y * 28.0 - u_time * 24.0);
        lit = mix(lit, vec3(0.24, 0.96, 0.92) * (0.9 + 0.5 * holo), clamp((ring * 0.85 + localMask * 0.45) * u_fxAmt, 0.0, 0.92));
      } else if (u_fxType == 2) {
        float ember = exp(-distHit * 1.15);
        float impl = 1.0 - smoothstep(0.0, 0.26, abs(distHit - u_fxAmt * 2.4));
        vec3 molten = mix(vec3(1.0, 0.32, 0.16), vec3(1.0, 0.92, 0.55), ember * u_fxAmt);
        lit = mix(lit, molten * 1.45, clamp((ember * 0.75 + impl * 0.9) * u_fxAmt, 0.0, 0.94));
      } else if (u_fxType == 3) {
        float bands = smoothstep(0.76, 0.96, abs(sin((p.x + p.y + p.z) * 11.0 - u_time * 18.0)));
        lit = mix(lit, vec3(0.95, 0.92, 0.24) * 1.3, clamp((bands * 0.85 + 0.22) * localMask * u_fxAmt, 0.0, 0.88));
      } else if (u_fxType == 4) {
        float ang = atan(p.z - u_fxPos.z, p.x - u_fxPos.x);
        float spiral = 0.5 + 0.5 * sin(ang * 5.0 + distHit * 9.0 - u_time * 20.0);
        vec3 warpCol = mix(vec3(0.72, 0.42, 1.0), vec3(0.24, 0.88, 0.95), spiral);
        lit = mix(lit, warpCol * 1.35, clamp((0.35 + spiral * 0.65) * localMask * u_fxAmt, 0.0, 0.9));
      } else if (u_fxType == 5) {
        vec3 blk = floor(p * 6.0 + vec3(floor(u_time * 16.0)));
        float bh = hash3(blk);
        vec3 xorCol = bh > 0.5 ? vec3(0.66, 1.0, 0.24) : vec3(1.0, 0.24, 0.78);
        lit = mix(lit, xorCol * 1.4, clamp(step(0.32, bh) * localMask * u_fxAmt * 0.92, 0.0, 0.95));
      }
    }

    if (inst == u_nopInst && u_nopAmt > 0.005) {
      float edgeGlow = hash3(floor(p * 12.0));
      vec3 burn = mix(vec3(1.0, 0.34, 0.22), vec3(1.0, 1.0, 1.0), u_nopAmt * 0.75 + edgeGlow * 0.25);
      lit = mix(lit, burn * 1.5, clamp(0.35 + u_nopAmt * 0.65, 0.0, 0.98));
    }

    if (inst == u_writeInst && u_writeFlash > 0.01 && u_fxAmt < 0.2) {
      vec3 flashCol = mix(vec3(1.0, 0.33, 0.22), vec3(1.0, 0.95, 0.55), u_writeFlash);
      lit = mix(lit, flashCol * 1.25, clamp(u_writeFlash * 0.65, 0.0, 0.82));
    }

    if (inst == -2) {
      lit = mix(lit, mix(u_colAccent, u_colMain, 0.45) * (0.48 + rim * 1.15), 0.45);
    }

    // Distinct enemy / jump-pad / shockwave / totem / portal shading (zero UI health bars!)
    if (mat >= 21 && mat <= 27 && mat != 26 && mat != 27) {
      int ei = clamp(-10 - inst, 0, 5);
      float dmg = u_entMeta[ei].y;
      float flashStun = u_entMeta[ei].z;
      float charge = u_entMeta[ei].w;
      vec3 eBase = vec3(0.98, 0.26, 0.22); // Clock-Leech crimson
      if (mat == 22) eBase = vec3(0.76, 0.96, 0.22); // Tape-Worm acid lime
      else if (mat == 23) eBase = mix(vec3(0.98, 0.56, 0.16), vec3(1.0, 0.18, 0.12), charge); // Sub-Warden amber->hot
      else if (mat == 24) eBase = vec3(1.0, 0.22, 0.68); // Convergence Boss Core magenta
      else if (mat == 25) eBase = vec3(0.26, 0.92, 1.0); // Boss Stem-Limb cyan
      else if (mat == 26) eBase = vec3(0.74, 0.38, 1.0); // (reserved)
      float crack = smoothstep(0.62 - dmg * 0.45, 0.95, abs(sin(p.x * 22.0 + p.y * 19.0) * cos(p.z * 21.0)));
      lit = mix(vec3(0.08, 0.09, 0.11), eBase, 0.42 + rim * 0.55) * (0.35 + diff1 * 1.1 + diff2 * 0.4) * ao;
      lit += eBase * (rim * (1.25 + u_kickEnv * 0.6) + crack * dmg * 1.6);
      if (mat == 23 || mat == 24) lit += vec3(1.0, 0.48, 0.18) * charge * (0.55 + rim * 0.9);
      if (flashStun > 0.05) lit = mix(lit, vec3(1.0, 0.96, 0.85) * 1.65, clamp(flashStun * 0.78, 0.0, 0.9));
    } else if (mat == 26 && inst <= -10 && inst >= -15) {
      // Phase-Siren (etype == 6 -> mat 26 with enemy inst -10..-15)
      int ei = clamp(-10 - inst, 0, 5);
      float dmg = u_entMeta[ei].y;
      float flashStun = u_entMeta[ei].z;
      float charge = u_entMeta[ei].w;
      vec3 eBase = mix(vec3(0.72, 0.36, 1.0), vec3(0.32, 0.98, 0.96), charge);
      lit = mix(vec3(0.08, 0.08, 0.14), eBase, 0.5 + rim * 0.5) * (0.4 + diff1) * ao + eBase * (rim * 1.45 + dmg * 0.9);
      if (flashStun > 0.05) lit = mix(lit, vec3(1.0), clamp(flashStun * 0.8, 0.0, 0.9));
    } else if (mat == 27 && inst <= -10 && inst >= -15) {
      // Mirror-Wraith (etype == 7 -> mat 27 with enemy inst -10..-15)
      int ei = clamp(-10 - inst, 0, 5);
      float dmg = u_entMeta[ei].y;
      float flashStun = u_entMeta[ei].z;
      vec3 eBase = vec3(0.92, 0.98, 1.0);
      lit = mix(vec3(0.14, 0.18, 0.24), eBase, 0.55 + rim * 0.45) * (0.4 + diff1 * 1.2) + vec3(0.35, 0.95, 1.0) * rim * 1.6 + vec3(1.0, 0.25, 0.7) * dmg * 1.2;
      if (flashStun > 0.05) lit = mix(lit, vec3(1.0, 0.95, 0.4), clamp(flashStun * 0.8, 0.0, 0.9));
    } else if (mat == 26) {
      // Kick-Synced Jump Pad concentric pulsing rings
      float pulse = 0.55 + 0.45 * sin(length(p.xz) * 14.0 - u_time * 12.0);
      vec3 padCol = mix(vec3(0.18, 0.95, 0.86), vec3(0.95, 0.98, 0.35), pulse);
      lit = padCol * (0.65 + u_kickEnv * 0.95 + rim * 0.8);
    } else if (mat == 27) {
      // Expanding Jumpable Enemy Shockwave Ring
      lit = mix(vec3(1.0, 0.28, 0.16), vec3(1.0, 0.95, 0.62), 0.45 + 0.55 * rim) * (1.35 + abs(u_shockwave.w) * 1.2);
    } else if (mat == 33) {
      // Player Ground-Slam Friendly Seismic Shockwave Ring!
      lit = mix(vec3(0.22, 0.94, 1.0), vec3(0.98, 0.95, 0.34), 0.4 + 0.6 * rim) * (1.45 + abs(u_shockwave.w) * 1.3);
    } else if (mat == 28 || mat == 29) {
      // Spatial DAW 16-Step Sequencer Pillars (29 = active playhead step!)
      vec3 pCol = (mat == 29) ? vec3(0.98, 0.94, 0.28) : vec3(0.24, 0.88, 0.96);
      float bars = 0.65 + 0.35 * sin(p.y * 28.0);
      lit = mix(vec3(0.06, 0.10, 0.12), pCol, 0.55 + rim * 0.45) * (0.45 + diff1 * 0.9) * ao;
      lit += pCol * (mat == 29 ? 1.15 : 0.38) * bars;
    } else if (mat == 30) {
      // Spatial DAW 3D Automation Path Orb & Spline Nodes
      vec3 orbCol = (u_pathOrb.w < 1.5) ? vec3(1.0, 0.22, 0.24) : vec3(0.32, 0.98, 0.72);
      lit = orbCol * (1.1 + rim * 1.1 + u_kickEnv * 0.5);
    } else if (mat == 31) {
      // Spatial DAW 3D Placeable Sound Totems (color-coded by voice type!)
      int ti = clamp(-60 - inst, 0, 3);
      float tt = u_totemPosType[ti].w;
      vec3 tCol = vec3(0.22, 0.90, 1.0); // 0: SUB DRONE cyan
      if (tt > 3.5) tCol = vec3(0.84, 0.55, 1.0); // 3: SHIMMER violet
      else if (tt > 2.5) tCol = vec3(0.68, 1.0, 0.26); // 2: ACID PULSE acid-lime
      else if (tt > 1.5) tCol = vec3(1.0, 0.88, 0.28); // 1: EUCLID BELL gold
      float pulse = 0.72 + 0.28 * sin(u_beatPhase * TAU);
      lit = mix(vec3(0.08, 0.10, 0.12), tCol, 0.52 + rim * 0.48) * (0.4 + diff1) * ao + tCol * (0.55 + rim * 1.15) * pulse;
    } else if (mat == 32 || mat == 34) {
      // Dimensional Portal Rift (32 = obsidian-gold torus frame, 34 = swirling plasma vortex!)
      if (mat == 32) {
        lit = mix(vec3(0.12, 0.14, 0.18), vec3(0.32, 0.96, 1.0), rim) * (0.6 + diff1) + vec3(1.0, 0.28, 0.78) * rim * 1.4;
      } else {
        vec3 lp = p - u_portal.xyz;
        float swirl = sin(atan(lp.y, lp.x) * 5.0 - length(lp.xy) * 10.0 - u_time * 8.0);
        lit = mix(vec3(0.22, 0.92, 1.0), vec3(1.0, 0.26, 0.74), 0.5 + 0.5 * swirl) * (1.25 + u_kickEnv * 0.5);
      }
    } else if (mat == 35) {
      // 6 Visible 3D Sound Source Beacons (color-coded by audio engine, pulsing with live stem peak!)
      int si = clamp(-80 - inst, 0, 5);
      float peak = u_soundNodesState[si].x;
      float muted = u_soundNodesState[si].y;
      float hov = u_soundNodesState[si].z;
      float solo = u_soundNodesState[si].w;
      vec3 sCol = vec3(1.00, 0.33, 0.21); // 0: KICK crimson-orange
      if (si == 1) sCol = vec3(0.23, 0.85, 0.91);      // 1: BREAK cyan
      else if (si == 2) sCol = vec3(0.66, 1.00, 0.24); // 2: IDM acid-lime
      else if (si == 3) sCol = vec3(0.77, 0.49, 1.00); // 3: SYNTH violet
      else if (si == 4) sCol = vec3(0.93, 0.90, 0.21); // 4: FX solar yellow
      else if (si == 5) sCol = vec3(0.38, 0.97, 0.78); // 5: ROOM ice mint
      if (muted > 0.5) sCol *= 0.22;
      lit = mix(vec3(0.06, 0.08, 0.10), sCol, 0.48 + rim * 0.52) * (0.38 + diff1 * 1.05 + diff2 * 0.35) * ao;
      lit += sCol * (0.42 + peak * 1.45 + rim * (0.95 + peak * 0.9));
      if (hov > 0.5 || solo > 0.5) {
        lit += vec3(1.0, 0.98, 0.88) * (0.35 + rim * 0.95);
      }
    }

    if (u_sectorPulse > 0.01 && inst >= 0) {
      float wave = 1.0 - smoothstep(0.0, 0.45, abs(length(p.xz - u_sectorOrigin.xz) - (1.0 - u_sectorPulse) * 9.0));
      lit += u_colAccent * wave * u_sectorPulse * 0.7;
    }

    // Solid clean atmospheric distance fog — NEVER bleeds skybox shaders transparently onto 3D walls or floors!
    float fog = 1.0 - exp(-0.0022 * t * t);
    col = mix(lit, voidFog, clamp(fog, 0.0, 0.96));
  }

  // Add true 3D depth-occluded volumetric weapon beam / traveling wave-packets!
  col += evalVolumetricBeam(ro, rd, didHit ? t : maxT);

  // Distant Convergence Boss Sky Beacon (analytical volumetric vertical spire — zero raymarch cost!)
  if (u_beacon.y > 0.5) {
    vec2 toB = u_beacon.xz - ro.xz;
    vec2 rdXZ = rd.xz;
    float rdLen2 = max(dot(rdXZ, rdXZ), 1e-5);
    float tB = dot(toB, rdXZ) / rdLen2;
    if (tB > 2.0 && (!didHit || tB < t + 1.5)) {
      vec2 closestXZ = ro.xz + rdXZ * tB;
      float dAxis = length(closestXZ - u_beacon.xz);
      float hitY = ro.y + rd.y * tB;
      if (hitY > u_floorH - 0.5) {
        float core = exp(-dAxis * 2.2) * 0.95;
        float halo = exp(-dAxis * 0.42) * 0.32;
        float fade = exp(-tB * 0.018) * (0.72 + 0.28 * u_beacon.w);
        col += mix(vec3(1.0, 0.26, 0.72), vec3(0.32, 0.95, 1.0), clamp(hitY * 0.06, 0.0, 1.0)) * (core + halo) * fade;
      }
    }
  }

  // ============================================================================
  // TRUE 3D RAYMARCHED VIEW-SPACE FPS WEAPON PASS (LOWER-RIGHT FRUSTUM BOUND)
  // ============================================================================
  if (u_weaponVisible == 1 && ndc.x > -0.26 && ndc.y < 0.36) {
    vec3 vrd = normalize(vec3(uv.x, uv.y, u_fovScale));
    float wt = 0.16;
    bool wHit = false;
    float wMat = 0.0;
    for (int i = 0; i < 54; i++) {
      vec3 vp = vrd * wt;
      vec2 wRes = mapWeaponSDF(vp);
      if (wRes.x < 0.0012) {
        wHit = true;
        wMat = wRes.y;
        break;
      }
      wt += max(0.0045, wRes.x * 0.88);
      if (wt > 1.85) break;
    }

    if (wHit) {
      vec3 vp = vrd * wt;
      vec3 wn = calcWeaponNormal(vp);
      // Crisp 3-point studio metallic + skybox reflection + muzzle flash lighting
      vec3 wl1 = normalize(vec3(-0.55, 0.85, -0.30));
      vec3 wl2 = normalize(vec3(0.72, 0.25, -0.58));
      vec3 wMuz = vec3(0.26, -0.19, 1.00);
      float wDiff1 = max(dot(wn, wl1), 0.0);
      float wDiff2 = max(dot(wn, wl2), 0.0);
      float wSpec = pow(max(dot(reflect(-wl1, wn), -vrd), 0.0), 38.0);
      float wSpec2 = pow(max(dot(reflect(-wl2, wn), -vrd), 0.0), 20.0);
      float wRim = pow(clamp(1.0 - max(dot(wn, -vrd), 0.0), 0.0, 1.0), 2.4);
      float wFlash = u_weaponFlash / (0.12 + length(vp - wMuz) * 3.0);

      // 3-tap view-space crevice AO for machined mechanical panel depth
      float wAo = clamp(
        1.0 - 1.75 * (max(0.0, 0.018 - mapWeaponSDF(vp + wn * 0.018).x) +
                      max(0.0, 0.048 - mapWeaponSDF(vp + wn * 0.048).x) * 0.7 +
                      max(0.0, 0.095 - mapWeaponSDF(vp + wn * 0.095).x) * 0.4),
        0.22, 1.0
      );

      // Subtle machined micro panel-seam accent along view-space Z
      float seam = smoothstep(0.92, 0.99, abs(sin(vp.z * 90.0)));
      vec3 wCol = vec3(0.0);
      if (wMat < 1.5) {
        // 1.0: Satin obsidian carbon chassis
        vec3 base = vec3(0.09, 0.11, 0.13) * (1.0 - seam * 0.28);
        wCol = base * (0.28 + wDiff1 * 0.98 + wDiff2 * 0.36) * wAo
             + vec3(0.62, 0.72, 0.80) * wSpec * 0.50 * wAo
             + u_weaponColor * wRim * 0.36;
      } else if (wMat < 2.5) {
        // 2.0: Machined brushed titanium / tungsten alloy
        vec3 base = mix(vec3(0.38, 0.42, 0.46), u_colMain, 0.12) * (1.0 - seam * 0.14);
        wCol = base * (0.28 + wDiff1 * 1.12 + wDiff2 * 0.45) * wAo
             + vec3(0.96, 0.98, 1.0) * (wSpec * 0.95 + wSpec2 * 0.35) * wAo
             + skyCol * wRim * (0.42 * u_bgMix)
             + u_weaponColor * wRim * 0.34;
      } else if (wMat < 3.5) {
        // 3.0: Warm brushed copper / brass acoustic induction hardware
        vec3 copper = vec3(0.76, 0.44, 0.24);
        wCol = copper * (0.26 + wDiff1 * 1.18 + wDiff2 * 0.42) * wAo
             + vec3(1.0, 0.82, 0.62) * (wSpec * 1.10 + wSpec2 * 0.35) * wAo
             + skyCol * wRim * (0.24 * u_bgMix);
      } else if (wMat < 4.5) {
        // 4.0: Weapon primary emissive energy bus with traveling wave
        float pulse = 0.85 + 0.25 * sin(vp.z * 38.0 - u_time * 14.0);
        wCol = u_weaponColor * pulse * (1.15 + u_weaponHeat * 0.85 + u_weaponFlash * 0.95 + u_kickEnv * 0.35);
      } else {
        // 5.0: White-hot incandescent crystal / plasma core
        wCol = mix(u_weaponAccent, vec3(1.0), 0.42 + u_weaponFlash * 0.50) * (1.35 + u_weaponHeat * 1.05 + u_kickEnv * 0.3);
      }

      // Muzzle flash wash + Combo Overclock plasma aura across the sculpted metal & copper
      wCol += mix(u_weaponColor, vec3(1.0), 0.45) * wFlash * (0.42 + wDiff1 * 0.65);
      if (u_comboNorm > 0.25) {
        wCol += mix(u_weaponColor, vec3(1.0, 0.92, 0.35), u_comboNorm) * wRim * u_comboNorm * 0.75;
      }
      col = wCol;
    } else if (u_weaponFlash > 0.04) {
      // Soft 3D volumetric muzzle flash bloom right at the barrel tip!
      vec3 muzzleV = vec3(
        0.26 * clamp(aspect / 1.45, 0.56, 1.0) + u_weaponBob.x * 0.017 + u_weaponSway.x * 0.0020,
        -0.19 + u_weaponBob.y * 0.015 + u_weaponSway.y * 0.0018,
        1.02 - u_weaponRecoil * 0.092
      );
      float tM = max(0.05, dot(muzzleV, vrd));
      float dM = length(vrd * tM - muzzleV);
      col += mix(u_weaponColor, vec3(1.0), 0.5) * exp(-dM * 15.0) * u_weaponFlash * 1.3;
    }
  }

  // Beat-Synced Dash radial kinetic speed streaks at viewport edge
  if (u_dashFx > 0.02) {
    float rEdge = smoothstep(0.35, 1.25, length(ndc));
    float ang = atan(ndc.y, ndc.x);
    float rays = smoothstep(0.65, 0.98, sin(ang * 24.0 + u_time * 32.0));
    col += mix(u_weaponColor, vec3(1.0), 0.45) * rEdge * (0.25 + rays * 0.55) * u_dashFx;
  }

  float vig = 1.0 - dot(ndc * 0.44, ndc * 0.44);
  col *= clamp(vig, 0.44, 1.0);

  if (u_ditherAmt > 0.01) {
    float b = bayer4(gl_FragCoord.xy) - 0.5;
    float levels = mix(22.0, 9.0, u_ditherAmt);
    vec3 quant = floor(col * levels + b * 0.85 + 0.5) / levels;
    col = mix(col, quant, clamp(u_ditherAmt, 0.0, 1.0));
  }

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class SdfHaecceityRenderer {
  constructor(canvas, { onManifestReady } = {}) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    }) || canvas.getContext('webgl2');

    this.startTime = performance.now();
    this.lastRenderMs = this.startTime;
    this.frameCount = 0;
    this.fbos = {};
    this.tastefulGlitchIndices = [0];

    // 100% Skybox-Routed Visual Suite by default — ZERO over-camera shaders unless explicitly enabled in SUITE!
    // bgMode: 'scene' | 'void' | number (0..50)
    // fgMode: 'scene' | 'off' | string (13 FG fields)
    // fgLayer: 'skybox' (default — strictly behind 3D world!) | 'overlay'
    // glitchMode: 'scene' | 'clean' | number (0..39)
    // glitchLayer: 'skybox' (default — runs on skybox dome ONLY!) | 'cam-subtle' | 'cam-full' | 'off'
    this.visualCfg = {
      bgMode: 'scene',
      fgMode: 'scene',
      fgLayer: 'skybox',
      glitchMode: 'scene',
      glitchLayer: 'skybox',
      paletteOverride: null,
    };

    this.ditherAmount = 0.28;
    this.progOpInt32 = new Int32Array(128);
    this.progTargetF = new Float32Array(128);
    this.progCurF = new Float32Array(128);
    this.progVelF = new Float32Array(128);
    this.tapeInitialized = false;

    // Neighbor Sector B live 128-byte SDF-VM arrays for seamless zero-pop world walking!
    this.progOpBInt32 = new Int32Array(128);
    this.progPBF = new Float32Array(128);
    this.hasNeighborB = false;
    this.sectorOriginB = [0, 0, -14];
    this.floorH = -1.5625;

    this.entPosR = new Float32Array(24);
    this.entMeta = new Float32Array(24);
    this.padPos = new Float32Array(8);
    this.shockwaveVec = new Float32Array(4);
    this.beaconVec = new Float32Array(4);
    this.portalVec = new Float32Array(4);

    this.stepRingOriginVec = new Float32Array(4);
    this.stepRingMetaVec = new Float32Array(4);
    this.stepHeightsArr = new Float32Array(16);
    this.pathOrbVec = new Float32Array(4);
    this.pathNodesArr = new Float32Array(32);
    this.totemPosTypeArr = new Float32Array(16);
    this.totemMetaArr = new Float32Array(16);
    this.soundNodesPosArr = new Float32Array(24);
    this.soundNodesStateArr = new Float32Array(24);

    // Adaptive Dynamic Resolution & Quality Mode ('retro' | 'auto' | 'crisp')
    this.qualityMode = 'auto';
    this.adaptiveScale = 0.62;
    this.frameTimeEma = 16.6;

    // Extra visual atmosphere & camera punch state
    this.fxState = {
      beatPhase: 0,
      comboNorm: 0,
      dashFx: 0,
      freezeFx: 0,
      screenShake: 0,
      fovBoost: 0,
      sonarAge: 0,
      sonarOrigin: [0, 0, 0],
    };

    this.state = {
      x: 0.5,
      y: 0.5,
      kickEnv: 0,
      peakKick: 0,
      peakIdm: 0,
      peakUnstable: 0,
      peakMumble: 0,
      peakMaster: 0,
      chamberEnv: 0,
      mumbleActive: false,
      mumbleSpeaking: false,
      mumbleText: '',
      mumbleVowel: 0,
      mumbleEnv: 0,
      scope: [],
      visual: null,
      palette: null,
      hoverInst: -1,
      writeInst: -1,
      writeFlash: 0,
      driftInst: -1,
      fxInst: -1,
      fxType: 0,
      fxAmt: 0,
      fxPos: [0, 0, 0],
      nopInst: -1,
      nopAmt: 0,
      sectorOrigin: [0, 0, 0],
      worldSeed: 1,
      sectorPulse: 0,
      weapon: {
        visible: true,
        idx: 1,
        recoil: 0,
        flash: 0,
        heat: 0,
        swap: 1,
        bob: [0, 0, 0],
        sway: [0, 0],
        param: 0.5,
        color: [0.23, 0.85, 0.91],
        accent: [0.59, 0.97, 0.75],
      },
      beam: {
        type: 0,
        alt: 0,
        age: 0,
        intensity: 0,
        start: [0, 0, 0],
        end: [0, 0, -1],
      },
    };

    if (this.gl) {
      this.canvas.dataset.glStatus = 'init';
      this.initCore();
      this.suite = new HaecceityVisualSuite(this.gl, this.quadVao, this.blackTex, (m) => {
        if (m?.glitches) {
          const found = [];
          m.glitches.forEach((g, idx) => {
            if (TASTEFUL_GLITCH_IDS.has(g.id)) found.push(idx);
          });
          if (found.length) this.tastefulGlitchIndices = found;
        }
        if (onManifestReady) onManifestReady(m);
      });
    } else {
      this.canvas.dataset.glStatus = 'no-webgl2';
      console.error('SdfHaecceityRenderer: WebGL2 context unavailable');
    }
  }

  get manifest() {
    return this.suite?.manifest || null;
  }

  initCore() {
    const gl = this.gl;
    this.quadVao = gl.createVertexArray();
    gl.bindVertexArray(this.quadVao);
    const qb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.sdfProg = this.compileRaw(QUAD_VERT_SRC, SDF_RAYMARCH_FRAG_SRC, { a_pos: 0 }, 'sdf');
    this.blitProg = this.compileRaw(QUAD_VERT_SRC, BLIT_FRAG_SRC, { a_pos: 0 }, 'blit');
    this.mixProg = this.compileRaw(QUAD_VERT_SRC, MIX_FRAG_SRC, { a_pos: 0 }, 'mix');
    this.canvas.dataset.glStatus = (this.sdfProg && this.blitProg && this.mixProg) ? 'ok' : 'compile-error';

    this.blackTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.blackTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  }

  compileRaw(vertSrc, fragSrc, attribMap = { a_pos: 0 }, label = 'shader') {
    const gl = this.gl;
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, vertSrc);
    gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(vs);
      console.error(`VS compile error (${label}):`, log);
      this.canvas.dataset.glError = `VS(${label}): ${log}`;
      return null;
    }

    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, fragSrc);
    gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(fs);
      console.error(`FS compile error (${label}):`, log);
      this.canvas.dataset.glError = `FS(${label}): ${log}`;
      return null;
    }

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    for (const [name, loc] of Object.entries(attribMap)) {
      gl.bindAttribLocation(prog, loc, name);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      console.error(`Link error (${label}):`, log);
      this.canvas.dataset.glError = `LINK(${label}): ${log}`;
      return null;
    }
    return { prog, uniforms: new Map() };
  }

  createFbo(name, w, h, { nearest = false } = {}) {
    const gl = this.gl;
    const prev = this.fbos[name];
    if (prev && prev.w === w && prev.h === h && prev.nearest === nearest) return prev;
    if (prev) {
      gl.deleteFramebuffer(prev.fbo);
      gl.deleteTexture(prev.tex);
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const filt = nearest ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const obj = { fbo, tex, w, h, nearest };
    this.fbos[name] = obj;
    return obj;
  }

  uLoc(entry, name) {
    if (!entry.uniforms.has(name)) {
      entry.uniforms.set(name, this.gl.getUniformLocation(entry.prog, name));
    }
    return entry.uniforms.get(name);
  }

  setUniform(entry, name, val) {
    const gl = this.gl;
    const loc = this.uLoc(entry, name);
    if (loc === null) return;
    if (typeof val === 'number') gl.uniform1f(loc, val);
    else if (val.length === 2) gl.uniform2f(loc, val[0], val[1]);
    else if (val.length === 3) gl.uniform3f(loc, val[0], val[1], val[2]);
    else if (val.length === 4) gl.uniform4f(loc, val[0], val[1], val[2], val[3]);
  }

  setInt(entry, name, val) {
    const loc = this.uLoc(entry, name);
    if (loc !== null) this.gl.uniform1i(loc, val | 0);
  }

  bindTex(entry, name, unit, tex) {
    const gl = this.gl;
    const loc = this.uLoc(entry, name);
    if (loc === null) return;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex || this.blackTex);
    gl.uniform1i(loc, unit);
  }

  drawQuad(entry, targetFbo, w, h) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo ? targetFbo.fbo : null);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.useProgram(entry.prog);
    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  setTape(tape, { snap = false } = {}) {
    for (let i = 0; i < 32; i++) {
      const off = i * 4;
      const prevOp = this.progOpInt32[off] & 15;
      const nextOp = tape[off] & 15;
      for (let s = 0; s < 4; s++) {
        const v = tape[off + s];
        this.progOpInt32[off + s] = v;
        this.progTargetF[off + s] = v;
        if (!this.tapeInitialized || snap || (s > 0 && prevOp !== nextOp)) {
          this.progCurF[off + s] = v;
          this.progVelF[off + s] = 0;
        }
      }
    }
    this.tapeInitialized = true;
    if ((tape[4] & 15) === 1) {
      this.floorH = (tape[5] - 128) * 0.03125;
    }
  }

  /**
   * Bind the REAL adjacent 14m neighbor sector's 128-byte SDF-VM tape for seamless dual-sector rendering!
   */
  setNeighborSector(tape, origin) {
    if (!tape || !origin) {
      this.hasNeighborB = false;
      return;
    }
    for (let i = 0; i < 128; i++) {
      this.progOpBInt32[i] = tape[i];
      this.progPBF[i] = tape[i];
    }
    this.sectorOriginB = [...origin];
    this.hasNeighborB = true;
  }

  setWeaponRenderState(weaponState, beamState) {
    if (weaponState) Object.assign(this.state.weapon, weaponState);
    if (beamState) Object.assign(this.state.beam, beamState);
  }

  triggerWeaponReaction({ inst, weaponIdx, hitPos }) {
    this.state.fxInst = inst;
    this.state.fxType = weaponIdx;
    this.state.fxAmt = 1.0;
    if (hitPos) this.state.fxPos = [...hitPos];
  }

  setNopDissolve(inst, amt) {
    this.state.nopInst = inst;
    this.state.nopAmt = clamp(amt, 0, 1);
  }

  setSector(origin, worldSeed, pulse = 0) {
    this.state.sectorOrigin = [...origin];
    this.state.worldSeed = worldSeed;
    if (pulse > 0) this.state.sectorPulse = pulse;
  }

  setWorldEntities(entPosR, entMeta, padPos, shockwaveVec, beaconVec, portalVec = null) {
    if (entPosR) this.entPosR.set(entPosR);
    if (entMeta) this.entMeta.set(entMeta);
    if (padPos) this.padPos.set(padPos);
    if (shockwaveVec) this.shockwaveVec.set(shockwaveVec);
    if (beaconVec) this.beaconVec.set(beaconVec);
    if (portalVec) this.portalVec.set(portalVec);
  }

  setDawVisuals(stepRingOrigin, stepRingMeta, stepHeights, pathOrb, pathNodes, totemPosType = null, totemMeta = null, soundNodesPos = null, soundNodesState = null) {
    if (stepRingOrigin) this.stepRingOriginVec.set(stepRingOrigin);
    if (stepRingMeta) this.stepRingMetaVec.set(stepRingMeta);
    if (stepHeights) this.stepHeightsArr.set(stepHeights);
    if (pathOrb) this.pathOrbVec.set(pathOrb);
    if (pathNodes) this.pathNodesArr.set(pathNodes);
    if (totemPosType) this.totemPosTypeArr.set(totemPosType);
    if (totemMeta) this.totemMetaArr.set(totemMeta);
    if (soundNodesPos) this.soundNodesPosArr.set(soundNodesPos);
    if (soundNodesState) this.soundNodesStateArr.set(soundNodesState);
  }

  setQualityMode(mode) {
    if (mode === 'retro' || mode === 'auto' || mode === 'crisp') {
      this.qualityMode = mode;
      if (mode === 'retro') this.adaptiveScale = 0.46;
      else if (mode === 'crisp') this.adaptiveScale = 0.78;
      else this.adaptiveScale = 0.62;
    }
  }

  setAtmosphere(patch) {
    if (!patch) return;
    if (typeof patch.beatPhase === 'number') this.fxState.beatPhase = patch.beatPhase;
    if (typeof patch.comboNorm === 'number') this.fxState.comboNorm = clamp(patch.comboNorm, 0, 1);
    if (typeof patch.dashFx === 'number') this.fxState.dashFx = clamp(patch.dashFx, 0, 1);
    if (typeof patch.freezeFx === 'number') this.fxState.freezeFx = clamp(patch.freezeFx, 0, 1);
    if (typeof patch.screenShake === 'number') this.fxState.screenShake = clamp(patch.screenShake, 0, 1.2);
    if (typeof patch.fovBoost === 'number') this.fxState.fovBoost = clamp(patch.fovBoost, -0.25, 0.35);
  }

  triggerSonarPing(origin) {
    this.fxState.sonarAge = 0.01;
    if (Array.isArray(origin)) this.fxState.sonarOrigin = [...origin];
  }

  setVisual(visual, x, y) {
    this.state.visual = visual;
    this.state.x = x;
    this.state.y = y;
    this.state.palette = this.visualCfg.paletteOverride || visual?.palette || null;
  }

  setVisualConfig(patch) {
    Object.assign(this.visualCfg, patch);
    if (patch.paletteOverride !== undefined) {
      this.state.palette = this.visualCfg.paletteOverride || this.state.visual?.palette || null;
    }
  }

  resetSimulations() {
    this.suite?.resetSimulations();
  }

  setHighlights({ hoverInst, writeInst, writeFlash, driftInst }) {
    if (typeof hoverInst === 'number') this.state.hoverInst = hoverInst;
    if (typeof writeInst === 'number') this.state.writeInst = writeInst;
    if (typeof writeFlash === 'number') this.state.writeFlash = writeFlash;
    if (typeof driftInst === 'number') this.state.driftInst = driftInst;
  }

  updateHaecceityTelemetry(t) {
    this.state.kickEnv = t.kickEnv ?? 0;
    this.state.peakKick = t.peakKick ?? 0;
    this.state.peakDrum = t.peakDrum ?? 0;
    this.state.peakIdm = t.peakIdm ?? 0;
    this.state.peakUnstable = t.peakUnstable ?? 0;
    this.state.peakMumble = 0;
    this.state.peakMaster = t.peakMaster ?? 0;
    // MumbleSpeak disabled completely in haecceity-sdf (no speech text flash or sky head)
    this.state.mumbleActive = false;
    this.state.mumbleSpeaking = false;
    this.state.mumbleText = '';
    this.state.mumbleVowel = 0;
    this.state.mumbleEnv = 0;
    this.state.scope = t.scope || [];
    this.suite?.onTelemetry({ ...t, mumbleActive: false, mumbleSpeaking: false, mumbleText: '', mumbleEnv: 0 });
  }

  updateChamberTelemetry(t) {
    this.state.chamberEnv = clamp((t.rmsEnv ?? 0) * 1.8, 0, 1.4);
  }

  stepSpringTape(dt) {
    const stiffness = 175.0;
    const damping = 16.5;
    for (let i = 0; i < 32; i++) {
      const off = i * 4;
      this.progCurF[off] = this.progTargetF[off];
      for (let s = 1; s < 4; s++) {
        const idx = off + s;
        const diff = this.progTargetF[idx] - this.progCurF[idx];
        if (Math.abs(diff) < 0.05 && Math.abs(this.progVelF[idx]) < 0.05) {
          this.progCurF[idx] = this.progTargetF[idx];
          this.progVelF[idx] = 0;
          continue;
        }
        const acc = diff * stiffness - this.progVelF[idx] * damping;
        this.progVelF[idx] += acc * dt;
        this.progCurF[idx] = clamp(this.progCurF[idx] + this.progVelF[idx] * dt, 0, 255);
      }
    }
  }

  render(cam) {
    if (!this.gl || !this.sdfProg) return;
    const gl = this.gl;
    const s = this.state;
    const v = s.visual;
    const cfg = this.visualCfg;

    const nowMs = performance.now();
    const rawDtMs = nowMs - this.lastRenderMs;
    const dt = clamp(rawDtMs / 1000.0, 0.004, 0.05);
    this.lastRenderMs = nowMs;

    // Adaptive Dynamic Resolution controller targeting smooth 60fps
    if (rawDtMs > 2 && rawDtMs < 120) {
      this.frameTimeEma = this.frameTimeEma * 0.92 + rawDtMs * 0.08;
    }
    if (this.qualityMode === 'auto' && this.frameCount > 24 && (this.frameCount % 20) === 0) {
      if (this.frameTimeEma > 21.5) this.adaptiveScale = Math.max(0.44, this.adaptiveScale - 0.04);
      else if (this.frameTimeEma < 15.2) this.adaptiveScale = Math.min(0.76, this.adaptiveScale + 0.02);
    }

    this.stepSpringTape(dt);

    const vw = Math.max(320, this.canvas.clientWidth || window.innerWidth);
    const vh = Math.max(200, this.canvas.clientHeight || window.innerHeight);
    const aspect = vw / vh;
    const maxLowW = this.qualityMode === 'crisp' ? 960 : (this.qualityMode === 'retro' ? 540 : 840);
    const lowW = clamp(Math.round(vw * this.adaptiveScale), 380, maxLowW);
    const lowH = clamp(Math.round(lowW / aspect), 220, Math.round(maxLowW / 1.4));

    const qualityTier = this.qualityMode === 'retro' ? 0 : (this.qualityMode === 'crisp' ? 2 : (this.adaptiveScale < 0.48 ? 0 : 1));

    const camFxActive = cfg.glitchMode !== 'clean' && (cfg.glitchLayer === 'cam-subtle' || cfg.glitchLayer === 'cam-full');
    const skyGlitchActive = cfg.glitchMode !== 'clean' && cfg.glitchLayer === 'skybox';
    const fgOverCam = cfg.fgLayer === 'overlay' && cfg.fgMode !== 'off';
    const usePostPass = camFxActive || fgOverCam;
    const outW = usePostPass ? clamp(Math.round(vw * 0.84), 480, 1200) : lowW;
    const outH = usePostPass ? clamp(Math.round(outW / aspect), 270, 720) : lowH;
    if (this.canvas.width !== outW || this.canvas.height !== outH) {
      this.canvas.width = outW;
      this.canvas.height = outH;
    }

    const t = (nowMs - this.startTime) / 1000.0;
    s.kickEnv *= 0.92;
    s.writeFlash *= 0.89;
    s.fxAmt = Math.max(0, s.fxAmt - dt * 1.45);
    s.sectorPulse = Math.max(0, s.sectorPulse - dt * 1.15);
    if (this.fxState.sonarAge > 0) {
      this.fxState.sonarAge += dt * 1.05;
      if (this.fxState.sonarAge >= 1.0) this.fxState.sonarAge = 0;
    }
    this.frameCount++;

    // =========================================================================
    // PASS 0: 100% SKYBOX SUITE (51 BG + 13 FG + 40 GLITCH ALL ON SKY DOME!)
    // ZERO shaders over the camera by default — 3D world & weapons stay 100% sharp!
    // =========================================================================
    let skyTex = this.blackTex;
    let skyMix = 0.0;
    if (this.suite?.ready && (cfg.bgMode !== 'void' || (cfg.fgLayer === 'skybox' && cfg.fgMode !== 'off'))) {
      const skyFbo = this.createFbo('skyFbo', lowW, lowH, { nearest: false });
      let drewSky = false;

      if (cfg.bgMode !== 'void') {
        const bgIdx = typeof cfg.bgMode === 'number' ? cfg.bgMode : (v?.backgroundIndex ?? 0);
        const bgTex = this.suite.renderBackground(bgIdx, s, lowW, lowH, t, this.frameCount);
        if (bgTex) {
          this.suite.blitTo(bgTex, skyFbo, lowW, lowH, 1.0, false);
          drewSky = true;
        }
      }
      if (!drewSky) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, skyFbo.fbo);
        gl.viewport(0, 0, lowW, lowH);
        const palBg = (s.palette || v?.palette)?.a || [0.02, 0.03, 0.04];
        gl.clearColor(palBg[0], palBg[1], palBg[2], 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }

      if (cfg.fgLayer === 'skybox' && cfg.fgMode !== 'off') {
        const fgName = cfg.fgMode === 'scene' ? v?.foregroundFields?.[0] : cfg.fgMode;
        if (fgName) {
          this.suite.renderForegroundField(fgName, skyFbo, s, lowW, lowH, t, this.frameCount, 0.72);
          drewSky = true;
        }
      }

      // Run Haecceity's 40 Glitch Shaders cleanly ON THE SKYBOX DOME (never covering the 3D camera!)
      if (drewSky && skyGlitchActive) {
        const skyGlB = this.createFbo('skyGlB', lowW, lowH, { nearest: false });
        const skyGlPrev = this.createFbo('skyGlPrev', lowW, lowH, { nearest: false });
        const glIdx = typeof cfg.glitchMode === 'number'
          ? cfg.glitchMode
          : (v?.glitchIndices?.[0] ?? this.tastefulGlitchIndices[0]);
        const glOut = this.suite.runGlitchPass(
          [{ index: glIdx, weight: 0.62 }],
          skyFbo, skyGlB, skyGlPrev, s, lowW, lowH, t
        );
        if (glOut !== skyFbo) {
          this.suite.blitTo(glOut.tex, skyFbo, lowW, lowH, 1.0, false);
        }
        this.suite.blitTo(skyFbo.tex, skyGlPrev, lowW, lowH, 1.0, false);
      }

      if (drewSky) {
        skyTex = skyFbo.tex;
        skyMix = 0.92;
      }
    }

    // =========================================================================
    // PASS 1: DUAL-SECTOR 3D SDF-VM WORLD + 3D VOLUMETRIC BEAMS + 3D FPS WEAPONS
    // =========================================================================
    const sdfFbo = this.createFbo('sdfLow', lowW, lowH, { nearest: this.qualityMode === 'retro' });
    const basis = computeCameraBasis(cam);

    // Apply kinetic camera screen-shake + dynamic FOV punch (without mutating gameplay cam!)
    const shake = this.fxState.screenShake || 0;
    const roShaken = shake > 0.01
      ? [
          basis.ro[0] + Math.sin(t * 68.0) * shake * 0.065,
          basis.ro[1] + Math.cos(t * 79.0) * shake * 0.055,
          basis.ro[2] + Math.sin(t * 53.0) * shake * 0.065,
        ]
      : basis.ro;
    const effFov = clamp(basis.fovScale - (this.fxState.fovBoost || 0) - this.fxState.dashFx * 0.22, 0.96, 1.65);

    // Compute real-time Dynamic Colored 3D Point Lights
    // Light 0: Muzzle flash / weapon impact / ground-slam wave
    const wp = s.weapon;
    const bm = s.beam;
    let l0Pos = bm.intensity > 0.05 ? bm.end : roShaken;
    let l0Int = Math.max(wp.flash * 1.55, bm.intensity * 1.35, s.fxAmt * 1.25);
    let l0Col = wp.color;
    if (this.shockwaveVec[3] < -0.05) {
      l0Pos = [this.shockwaveVec[0], this.floorH + 0.8, this.shockwaveVec[2]];
      l0Int = Math.max(l0Int, Math.abs(this.shockwaveVec[3]) * 2.2);
      l0Col = [0.28, 0.96, 1.0];
    }

    // Light 1: Active Portal Rift > Boss Core > Nearest Enemy > Active Sound Totem
    let l1Pos = [s.sectorOrigin[0], this.floorH + 2.0, s.sectorOrigin[2]];
    let l1Int = 0.0;
    let l1Col = [1.0, 0.35, 0.24];
    if (this.portalVec[3] > 0.05) {
      l1Pos = [this.portalVec[0], this.portalVec[1], this.portalVec[2]];
      l1Int = 2.0 + s.kickEnv * 0.8;
      l1Col = [0.85, 0.32, 1.0];
    } else {
      let bestDist2 = Infinity;
      for (let i = 0; i < 6; i++) {
        const er = this.entPosR[i * 4 + 3];
        if (er <= 0.01) continue;
        const ex = this.entPosR[i * 4], ey = this.entPosR[i * 4 + 1], ez = this.entPosR[i * 4 + 2];
        const d2 = (ex - roShaken[0]) ** 2 + (ey - roShaken[1]) ** 2 + (ez - roShaken[2]) ** 2;
        if (d2 < bestDist2) {
          bestDist2 = d2;
          l1Pos = [ex, ey, ez];
          const et = Math.round(this.entMeta[i * 4]);
          l1Int = 1.25 + this.entMeta[i * 4 + 3] * 1.1;
          l1Col = et === 4 ? [1.0, 0.24, 0.70]
            : et === 5 ? [0.26, 0.92, 1.0]
              : et === 2 ? [0.76, 0.96, 0.22]
                : et === 6 ? [0.72, 0.38, 1.0]
                  : [1.0, 0.42, 0.18];
        }
      }
      if (l1Int < 0.05 && this.totemPosTypeArr[3] > 0.5) {
        l1Pos = [this.totemPosTypeArr[0], this.totemPosTypeArr[1], this.totemPosTypeArr[2]];
        l1Int = 1.1 + s.kickEnv * 0.5;
        l1Col = [0.28, 0.92, 1.0];
      }
    }

    const pal = s.palette || v?.palette || {
      a: [0.02, 0.03, 0.04],
      b: [0.28, 0.85, 0.92],
      accent: [0.95, 0.92, 0.20],
    };

    gl.useProgram(this.sdfProg.prog);
    const opLoc = this.uLoc(this.sdfProg, 'u_progOp');
    if (opLoc) gl.uniform4iv(opLoc, this.progOpInt32);
    const pLoc = this.uLoc(this.sdfProg, 'u_progP');
    if (pLoc) gl.uniform4fv(pLoc, this.progCurF);
    const opBLoc = this.uLoc(this.sdfProg, 'u_progOpB');
    if (opBLoc) gl.uniform4iv(opBLoc, this.progOpBInt32);
    const pBLoc = this.uLoc(this.sdfProg, 'u_progPB');
    if (pBLoc) gl.uniform4fv(pBLoc, this.progPBF);

    this.bindTex(this.sdfProg, 'u_bgTex', 0, skyTex);
    this.setUniform(this.sdfProg, 'u_bgMix', skyMix);

    this.setUniform(this.sdfProg, 'u_resolution', [lowW, lowH]);
    this.setUniform(this.sdfProg, 'u_time', t);
    this.setUniform(this.sdfProg, 'u_camPos', roShaken);
    this.setUniform(this.sdfProg, 'u_camFwd', basis.forward);
    this.setUniform(this.sdfProg, 'u_camRight', basis.right);
    this.setUniform(this.sdfProg, 'u_camUp', basis.up);
    this.setUniform(this.sdfProg, 'u_fovScale', effFov);
    this.setUniform(this.sdfProg, 'u_sectorOrigin', s.sectorOrigin);
    this.setUniform(this.sdfProg, 'u_sectorOriginB', this.sectorOriginB);
    this.setInt(this.sdfProg, 'u_hasB', this.hasNeighborB ? 1 : 0);
    this.setUniform(this.sdfProg, 'u_floorH', this.floorH);
    this.setUniform(this.sdfProg, 'u_worldSeed', s.worldSeed);
    this.setUniform(this.sdfProg, 'u_sectorPulse', s.sectorPulse);

    this.setInt(this.sdfProg, 'u_hoverInst', s.hoverInst);
    this.setInt(this.sdfProg, 'u_writeInst', s.writeInst);
    this.setUniform(this.sdfProg, 'u_writeFlash', s.writeFlash);
    this.setInt(this.sdfProg, 'u_driftInst', s.driftInst);

    this.setInt(this.sdfProg, 'u_fxInst', s.fxInst);
    this.setInt(this.sdfProg, 'u_fxType', s.fxType);
    this.setUniform(this.sdfProg, 'u_fxAmt', s.fxAmt);
    this.setUniform(this.sdfProg, 'u_fxPos', s.fxPos);

    this.setInt(this.sdfProg, 'u_nopInst', s.nopInst);
    this.setUniform(this.sdfProg, 'u_nopAmt', s.nopAmt);

    // Bind True 3D View-Space FPS Weapon uniforms
    this.setInt(this.sdfProg, 'u_weaponVisible', wp.visible ? 1 : 0);
    this.setInt(this.sdfProg, 'u_weaponIdx', wp.idx);
    this.setUniform(this.sdfProg, 'u_weaponRecoil', wp.recoil);
    this.setUniform(this.sdfProg, 'u_weaponFlash', wp.flash);
    this.setUniform(this.sdfProg, 'u_weaponHeat', wp.heat);
    this.setUniform(this.sdfProg, 'u_weaponSwap', wp.swap);
    this.setUniform(this.sdfProg, 'u_weaponBob', wp.bob);
    this.setUniform(this.sdfProg, 'u_weaponSway', wp.sway);
    this.setUniform(this.sdfProg, 'u_weaponParam', wp.param);
    this.setUniform(this.sdfProg, 'u_weaponColor', wp.color);
    this.setUniform(this.sdfProg, 'u_weaponAccent', wp.accent);

    // Bind True 3D Volumetric Weapon Beam uniforms
    this.setInt(this.sdfProg, 'u_beamType', bm.type);
    this.setInt(this.sdfProg, 'u_beamAlt', bm.alt);
    this.setUniform(this.sdfProg, 'u_beamAge', bm.age);
    this.setUniform(this.sdfProg, 'u_beamIntensity', bm.intensity);
    this.setUniform(this.sdfProg, 'u_beamStart', bm.start);
    this.setUniform(this.sdfProg, 'u_beamEnd', bm.end);

    // Bind Fixed-Pool 3D SDF Enemies, Jump Pads, Shockwave, Sky Beacon & Portal Rift uniforms
    const ePosLoc = this.uLoc(this.sdfProg, 'u_entPosR');
    if (ePosLoc) gl.uniform4fv(ePosLoc, this.entPosR);
    const eMetaLoc = this.uLoc(this.sdfProg, 'u_entMeta');
    if (eMetaLoc) gl.uniform4fv(eMetaLoc, this.entMeta);
    const padLoc = this.uLoc(this.sdfProg, 'u_padPos');
    if (padLoc) gl.uniform4fv(padLoc, this.padPos);
    this.setUniform(this.sdfProg, 'u_shockwave', this.shockwaveVec);
    this.setUniform(this.sdfProg, 'u_beacon', this.beaconVec);
    this.setUniform(this.sdfProg, 'u_portal', this.portalVec);

    // Bind Spatial DAW uniforms (3D 16-Step Sequencer Arc + Automation Path Looper + 4 Placeable Sound Totems)
    this.setUniform(this.sdfProg, 'u_stepRingOrigin', this.stepRingOriginVec);
    this.setUniform(this.sdfProg, 'u_stepRingMeta', this.stepRingMetaVec);
    const shLoc = this.uLoc(this.sdfProg, 'u_stepHeights');
    if (shLoc) gl.uniform1fv(shLoc, this.stepHeightsArr);
    this.setUniform(this.sdfProg, 'u_pathOrb', this.pathOrbVec);
    const pnLoc = this.uLoc(this.sdfProg, 'u_pathNodes');
    if (pnLoc) gl.uniform4fv(pnLoc, this.pathNodesArr);
    const tmPosLoc = this.uLoc(this.sdfProg, 'u_totemPosType');
    if (tmPosLoc) gl.uniform4fv(tmPosLoc, this.totemPosTypeArr);
    const tmMetaLoc = this.uLoc(this.sdfProg, 'u_totemMeta');
    if (tmMetaLoc) gl.uniform4fv(tmMetaLoc, this.totemMetaArr);
    const snPosLoc = this.uLoc(this.sdfProg, 'u_soundNodesPos');
    if (snPosLoc) gl.uniform4fv(snPosLoc, this.soundNodesPosArr);
    const snStateLoc = this.uLoc(this.sdfProg, 'u_soundNodesState');
    if (snStateLoc) gl.uniform4fv(snStateLoc, this.soundNodesStateArr);

    // Bind Dynamic Colored Point Lights & Atmosphere uniforms
    this.setUniform(this.sdfProg, 'u_dynLight0', [l0Pos[0], l0Pos[1], l0Pos[2], l0Int]);
    this.setUniform(this.sdfProg, 'u_dynLight0Col', l0Col);
    this.setUniform(this.sdfProg, 'u_dynLight1', [l1Pos[0], l1Pos[1], l1Pos[2], l1Int]);
    this.setUniform(this.sdfProg, 'u_dynLight1Col', l1Col);
    this.setUniform(this.sdfProg, 'u_beatPhase', this.fxState.beatPhase);
    this.setUniform(this.sdfProg, 'u_comboNorm', this.fxState.comboNorm);
    this.setUniform(this.sdfProg, 'u_dashFx', this.fxState.dashFx);
    this.setUniform(this.sdfProg, 'u_freezeFx', this.fxState.freezeFx);
    this.setUniform(this.sdfProg, 'u_sonarAge', this.fxState.sonarAge);
    this.setUniform(this.sdfProg, 'u_sonarOrigin', this.fxState.sonarOrigin);
    this.setInt(this.sdfProg, 'u_qualityTier', qualityTier);

    this.setUniform(this.sdfProg, 'u_colBg', pal.a);
    this.setUniform(this.sdfProg, 'u_colMain', pal.b);
    this.setUniform(this.sdfProg, 'u_colAccent', pal.accent);

    this.setUniform(this.sdfProg, 'u_kickEnv', s.kickEnv);
    this.setUniform(this.sdfProg, 'u_chamberEnv', s.chamberEnv);
    this.setUniform(this.sdfProg, 'u_mumbleEnv', s.mumbleEnv);
    this.setUniform(this.sdfProg, 'u_ditherAmt', this.ditherAmount);

    this.drawQuad(this.sdfProg, sdfFbo, lowW, lowH);

    if (!usePostPass || !this.suite?.ready) {
      gl.useProgram(this.blitProg.prog);
      this.bindTex(this.blitProg, 'u_tex', 0, sdfFbo.tex);
      this.setUniform(this.blitProg, 'u_alpha', 1.0);
      this.drawQuad(this.blitProg, null, outW, outH);
      return;
    }

    // =========================================================================
    // PASS 2 & 3: OPTIONAL FOREGROUND OVERLAY + TASTEFUL OVER-CAMERA POST-FX
    // =========================================================================
    const cleanFbo = this.createFbo('cleanFbo', outW, outH, { nearest: false });
    const postA = this.createFbo('postA', outW, outH, { nearest: false });
    const postB = this.createFbo('postB', outW, outH, { nearest: false });
    const prevPost = this.createFbo('prevPost', outW, outH, { nearest: false });

    gl.useProgram(this.blitProg.prog);
    this.bindTex(this.blitProg, 'u_tex', 0, sdfFbo.tex);
    this.setUniform(this.blitProg, 'u_alpha', 1.0);
    this.drawQuad(this.blitProg, cleanFbo, outW, outH);

    if (fgOverCam) {
      const fgName = cfg.fgMode === 'scene' ? v?.foregroundFields?.[0] : cfg.fgMode;
      if (fgName) {
        this.suite.renderForegroundField(fgName, cleanFbo, s, outW, outH, t, this.frameCount, 0.36);
      }
    }

    if (!camFxActive) {
      gl.useProgram(this.blitProg.prog);
      this.bindTex(this.blitProg, 'u_tex', 0, cleanFbo.tex);
      this.setUniform(this.blitProg, 'u_alpha', 1.0);
      this.drawQuad(this.blitProg, null, outW, outH);
      return;
    }

    gl.useProgram(this.blitProg.prog);
    this.bindTex(this.blitProg, 'u_tex', 0, cleanFbo.tex);
    this.setUniform(this.blitProg, 'u_alpha', 1.0);
    this.drawQuad(this.blitProg, postA, outW, outH);

    const glitchList = [];
    if (typeof cfg.glitchMode === 'number') {
      glitchList.push({ index: cfg.glitchMode, weight: cfg.glitchLayer === 'cam-full' ? 0.85 : 0.35 });
    } else if (cfg.glitchMode === 'scene' && v?.glitchIndices?.length) {
      glitchList.push({ index: v.glitchIndices[0], weight: 0.42 });
    } else {
      const pickIdx = this.tastefulGlitchIndices[
        Math.abs((v?.glitchIndices?.[0] ?? 0)) % this.tastefulGlitchIndices.length
      ];
      glitchList.push({ index: pickIdx, weight: 0.30 });
    }

    const fxOut = this.suite.runGlitchPass(glitchList, postA, postB, prevPost, s, outW, outH, t);

    // Only runs when user explicitly switches GLITCH LAYER to CAM SUBTLE (18%) or CAM FULL (85%)!
    const wetBlend = cfg.glitchLayer === 'cam-full' ? 0.85 : 0.18;
    gl.useProgram(this.mixProg.prog);
    this.bindTex(this.mixProg, 'u_clean', 0, cleanFbo.tex);
    this.bindTex(this.mixProg, 'u_fx', 1, fxOut.tex);
    this.setUniform(this.mixProg, 'u_mix', wetBlend);
    this.drawQuad(this.mixProg, prevPost, outW, outH);

    gl.useProgram(this.blitProg.prog);
    this.bindTex(this.blitProg, 'u_tex', 0, prevPost.tex);
    this.setUniform(this.blitProg, 'u_alpha', 1.0);
    this.drawQuad(this.blitProg, null, outW, outH);
  }
}
