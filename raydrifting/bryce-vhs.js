// ============================================================================
// PHASE//FIELD — BRYCE//VHS: Liminal 1988–1994 Raytracer & Memory Vague Post
// Harnessed from BRYCE//GL for Oneohtrix Point Never's "The Fall Into Time"
// aesthetic:
//   - Pass 1 (480×360 retro FBO): Stark analytical/SDF Bryce primitives
//     (chrome spheres, refractive glass tori, marble slabs, curved corridors,
//     low-poly wireframe horizons, infinite checkerboard & rippling water),
//     crisp Phong speculars, single-bounce mirror reflections, simple distance
//     fog, and artificial twilight/peach/teal/amber gradient skies.
//   - Pass 2 (Full-viewport FBO with ping-pong CCD lag): Analog scene transitions
//     (luma-key dissolves, focus washes, subtle VCR blue-screen / rolling sync),
//     true NTSC RGB->YIQ horizontal chroma smear, temporal CCD highlight trails,
//     soft phosphor halation, and syrupy midrange audio-density reactivity.
// ============================================================================
(function (global) {
  'use strict';

  const MAX_OBJECTS = 8;
  const TERRAIN_RES = 256; // Lightweight low-poly terrain heightmap
  const CORE_W = 480;      // Authentic 1991 retro core render resolution (4:3)
  const CORE_H = 360;

  const VERT_SRC = `#version 300 es
  precision highp float;
  out vec2 vUv;
  void main() {
    vec2 pos = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    vUv = pos;
    gl_Position = vec4(pos * 2.0 - 1.0, 0.0, 1.0);
  }`;

  // ==========================================================================
  // PASS 1: LIMINAL 1991 BRYCE / SCULPT-3D RAYTRACER (480x360)
  // ==========================================================================
  const SCENE_FRAG_SRC = `#version 300 es
  precision highp float;

  in vec2 vUv;
  out vec4 fragColor;

  uniform vec2 uResolution;
  uniform float uAspect;
  uniform float uTime;

  // Camera
  uniform vec3 uCamPos;
  uniform vec3 uCamTarget;
  uniform float uFov;

  // Terrain (low-poly wireframe or sculptural Bryce ridge)
  uniform sampler2D uTerrainTex;
  uniform float uTerrainExtent;
  uniform float uTerrainHeight;
  uniform int uTerrainMat; // 0:Wireframe, 1:Lunar/Stone, 2:Obsidian, 3:Chrome
  uniform int uTerrainEnabled;

  // Water & Infinite Ground
  uniform int uWaterEnabled;
  uniform float uWaterLevel;
  uniform vec3 uWaterColor;
  uniform float uWaterWave;
  uniform int uGroundEnabled;
  uniform int uGroundStyle; // 0:Checkerboard, 1:MonochromeGrid, 2:ReflectiveMarble
  uniform vec3 uGroundColA;
  uniform vec3 uGroundColB;
  uniform float uGroundReflect;

  // Curved Corridor / Alcove backdrop (optional architectural shell)
  uniform int uCorridorEnabled;
  uniform float uCorridorRadius;
  uniform vec3 uCorridorColor;

  // Sky & Atmosphere
  uniform vec3 uSunDir;
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyHorizon;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uStars;
  uniform float uSunGlow;

  // Syrupy Audio Modulators (all heavily smoothed in JS!)
  uniform float uGlassIOR;    // ~1.34 - 1.62 modulated by midrange shimmer
  uniform float uHueDrift;    // subtle horizon hue warmth from 250-800Hz
  uniform float uShimmer;     // 800-2200Hz harmonic shimmer

  // Stark Primitives (up to ${MAX_OBJECTS})
  // Types: 0:Sphere, 1:Slab/Box, 2:Cone, 3:Cylinder, 4:Torus, 5:Pyramid, 6:Archway, 7:Capsule
  // Mats:  0:Chrome, 1:Glass, 2:Marble, 3:Obsidian, 4:MattePlaster, 5:BrushedGold, 6:WireGrid
  uniform int uObjCount;
  uniform int uObjType[${MAX_OBJECTS}];
  uniform int uObjMat[${MAX_OBJECTS}];
  uniform vec3 uObjPos[${MAX_OBJECTS}];
  uniform vec3 uObjRot[${MAX_OBJECTS}];
  uniform vec3 uObjScale[${MAX_OBJECTS}];
  uniform vec3 uObjColor[${MAX_OBJECTS}];
  uniform float uObjSpin[${MAX_OBJECTS}];

  mat3 rotEuler(vec3 r) {
    vec3 c = cos(r), s = sin(r);
    mat3 rx = mat3(1.0, 0.0, 0.0,  0.0, c.x, -s.x,  0.0, s.x, c.x);
    mat3 ry = mat3(c.y, 0.0, s.y,  0.0, 1.0, 0.0,  -s.y, 0.0, c.y);
    mat3 rz = mat3(c.z, -s.z, 0.0, s.z, c.z, 0.0,  0.0, 0.0, 1.0);
    return rz * ry * rx;
  }

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float hash13(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
      mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm2(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 3; i++) {
      v += a * noise2(p);
      p = m * p * 2.02;
      a *= 0.5;
    }
    return v;
  }

  vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
  }

  // Terrain Heightfield
  float getTerrainHeight(vec2 xz) {
    if (uTerrainEnabled == 0) return -100.0;
    vec2 uv = xz / (2.0 * uTerrainExtent) + 0.5;
    if (uv.x <= 0.004 || uv.x >= 0.996 || uv.y <= 0.004 || uv.y >= 0.996) return -0.6;
    vec2 edge = smoothstep(0.0, 0.09, uv) * (1.0 - smoothstep(0.91, 1.0, uv));
    float h = texture(uTerrainTex, uv).r;
    return mix(-0.6, h * uTerrainHeight, edge.x * edge.y);
  }

  vec3 getTerrainNormal(vec2 xz) {
    float e = (2.0 * uTerrainExtent) / 140.0;
    float hL = getTerrainHeight(xz - vec2(e, 0.0));
    float hR = getTerrainHeight(xz + vec2(e, 0.0));
    float hD = getTerrainHeight(xz - vec2(0.0, e));
    float hU = getTerrainHeight(xz + vec2(0.0, e));
    return normalize(vec3(hL - hR, 2.0 * e, hD - hU));
  }

  // Stark 1991 Primitive SDFs
  float sdSphere(vec3 p, float r) { return length(p) - r; }

  float sdBox(vec3 p, vec3 b) {
    vec3 q = abs(p) - b;
    return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
  }

  float sdCone(vec3 p, float r, float h) {
    vec2 q = vec2(length(p.xz), p.y - h * 0.5);
    vec2 k2 = vec2(r, -h);
    vec2 ca = vec2(q.x - min(q.x, (q.y < 0.0) ? r : 0.0), abs(q.y) - h);
    vec2 cb = q - k2 * clamp(dot(q, k2) / dot(k2, k2), 0.0, 1.0);
    float s = (cb.x < 0.0 && ca.y < 0.0) ? -1.0 : 1.0;
    return s * sqrt(min(dot(ca, ca), dot(cb, cb)));
  }

  float sdCylinder(vec3 p, float r, float h) {
    vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h);
    return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));
  }

  float sdTorus(vec3 p, vec2 t) {
    vec2 q = vec2(length(p.xz) - t.x, p.y);
    return length(q) - t.y;
  }

  float sdPyramid(vec3 p, float h) {
    float m2 = h * h + 0.25;
    p.y += h * 0.5;
    p.xz = abs(p.xz);
    p.xz = (p.z > p.x) ? p.zx : p.xz;
    p.xz -= 0.5;
    vec3 q = vec3(p.z, h * p.y - 0.5 * p.x, h * p.x + 0.5 * p.y);
    float s = max(-q.x, 0.0);
    float t = clamp((q.y - 0.5 * p.z) / (m2 + 0.25), 0.0, 1.0);
    float a = m2 * (q.x + s) * (q.x + s) + q.y * q.y;
    float b = m2 * (q.x + 0.5 * t) * (q.x + 0.5 * t) + (q.y - m2 * t) * (q.y - m2 * t);
    float d2 = min(q.y, -q.x * m2 - q.y * 0.5) > 0.0 ? 0.0 : min(a, b);
    return sqrt((d2 + q.z * q.z) / m2) * sign(max(q.z, -p.y));
  }

  float sdArchway(vec3 p) {
    float outer = sdBox(p, vec3(1.0, 1.15, 0.42)) - 0.02;
    float hole = min(
      sdBox(p + vec3(0.0, 0.35, 0.0), vec3(0.56, 0.85, 0.6)),
      length(vec2(p.x, p.y - 0.25)) - 0.56
    );
    return max(outer, -hole);
  }

  float evalPrim(int type, vec3 p) {
    if (type == 0) return sdSphere(p, 1.0);
    if (type == 1) return sdBox(p, vec3(0.95)) - 0.025;
    if (type == 2) return sdCone(p + vec3(0.0, 0.5, 0.0), 1.0, 2.0);
    if (type == 3) return sdCylinder(p, 0.78, 1.0);
    if (type == 4) return sdTorus(p, vec2(0.86, 0.27));
    if (type == 5) return sdPyramid(p, 1.45);
    if (type == 6) return sdArchway(p);
    // 7: Capsule
    vec3 pa = p - vec3(0.0, -0.65, 0.0);
    float h = clamp(pa.y / 1.3, 0.0, 1.0);
    return length(pa - vec3(0.0, 1.3 * h, 0.0)) - 0.48;
  }

  // Optional liminal curved corridor / repeating vaulted arches
  float sdCorridor(vec3 p) {
    // Gently bends horizontally as z recedes
    vec3 q = p;
    q.x -= sin(q.z * 0.085) * 1.45;
    // Repeating vaulted ribs along z
    float rz = mod(q.z + 3.2, 6.4) - 3.2;
    vec3 rp = vec3(q.x, q.y - 2.4, rz);
    float outer = sdBox(rp, vec3(uCorridorRadius + 0.75, 3.1, 0.42));
    float inner = min(
      sdBox(rp + vec3(0.0, 0.9, 0.0), vec3(uCorridorRadius, 2.2, 0.7)),
      length(vec2(rp.x, rp.y - 0.55)) - uCorridorRadius
    );
    float rib = max(outer, -inner);
    // Subtle curved side colonnade rails
    float railL = sdBox(vec3(q.x + uCorridorRadius + 0.35, q.y - 0.35, 0.0), vec3(0.28, 0.36, 90.0));
    float railR = sdBox(vec3(q.x - uCorridorRadius - 0.35, q.y - 0.35, 0.0), vec3(0.28, 0.36, 90.0));
    return min(rib, min(railL, railR));
  }

  struct HitInfo {
    float d;
    int mat;
    vec3 color;
    vec3 localPos;
  };

  HitInfo mapObjects(vec3 p) {
    HitInfo res;
    res.d = 1e5;
    res.mat = 0;
    res.color = vec3(1.0);
    res.localPos = vec3(0.0);

    for (int i = 0; i < ${MAX_OBJECTS}; i++) {
      if (i >= uObjCount) break;
      vec3 lp = p - uObjPos[i];
      vec3 rot = uObjRot[i] + vec3(0.0, uObjSpin[i] * uTime, uObjSpin[i] * 0.28 * uTime);
      lp = transpose(rotEuler(rot)) * lp;
      vec3 sc = max(uObjScale[i], vec3(0.05));
      float minSc = min(sc.x, min(sc.y, sc.z));
      vec3 uvw = lp / sc;
      float d = evalPrim(uObjType[i], uvw) * minSc;
      if (d < res.d) {
        res.d = d;
        res.mat = uObjMat[i];
        res.color = uObjColor[i];
        res.localPos = uvw;
      }
    }

    if (uCorridorEnabled == 1) {
      float dc = sdCorridor(p);
      if (dc < res.d) {
        res.d = dc;
        res.mat = 4; // Matte plaster / stone architecture
        res.color = uCorridorColor;
        res.localPos = p * 0.25;
      }
    }

    return res;
  }

  vec3 calcObjNormal(vec3 p) {
    vec2 e = vec2(0.003, 0.0);
    return normalize(vec3(
      mapObjects(p + e.xyy).d - mapObjects(p - e.xyy).d,
      mapObjects(p + e.yxy).d - mapObjects(p - e.yxy).d,
      mapObjects(p + e.yyx).d - mapObjects(p - e.yyx).d
    ));
  }

  // Classic 1991 Artificial Gradient Sky
  vec3 renderSky(vec3 rd) {
    float y = clamp(rd.y, 0.0, 1.0);
    vec3 hor = hueShift(uSkyHorizon, uHueDrift * 0.26);
    vec3 zen = hueShift(uSkyZenith, uHueDrift * 0.14);
    vec3 sky = mix(hor, zen, pow(y, 0.52));

    // Faint horizon band (classic Bryce/Amiga sky banding feel)
    float band = exp(-abs(rd.y - 0.05) * 14.0);
    sky += hor * band * (0.20 + uShimmer * 0.16);

    // Sparse crisp stars for nocturnal scenes
    if (uStars > 0.01 && rd.y > 0.02) {
      vec3 sp = floor(rd * 260.0);
      float h = hash13(sp);
      if (h > 0.9968) {
        float tw = 0.72 + 0.28 * sin(uTime * 1.4 + h * 90.0);
        sky += vec3(0.85, 0.92, 1.0) * uStars * tw * smoothstep(0.02, 0.28, rd.y);
      }
    }

    // Crisp classic sun disc + subtle halo
    float sunAmt = max(dot(rd, uSunDir), 0.0);
    sky += mix(hor, vec3(1.0, 0.92, 0.80), 0.55) * pow(sunAmt, 14.0) * 0.34 * uSunGlow;
    sky += vec3(1.0, 0.96, 0.90) * pow(sunAmt, 240.0) * 1.15 * uSunGlow;
    sky += vec3(1.0, 0.99, 0.95) * smoothstep(0.9990, 0.9996, sunAmt) * 2.0 * uSunGlow;

    // Simple horizon fog seam
    float horiz = exp(-abs(rd.y) * 8.5);
    sky = mix(sky, hueShift(uFogColor, uHueDrift * 0.18), horiz * 0.60);
    return sky;
  }

  // Fast classic raytraced hard/soft shadow (16 steps)
  float calcShadow(vec3 ro, vec3 rd) {
    float res = 1.0;
    float t = 0.08;
    for (int i = 0; i < 16; i++) {
      float h = mapObjects(ro + rd * t).d;
      if (h < 0.004) return 0.12;
      res = min(res, 9.0 * h / t);
      t += clamp(h, 0.08, 1.8);
      if (t > 36.0) break;
    }
    return clamp(res, 0.12, 1.0);
  }

  struct RayHit {
    float t;
    int kind; // 0:sky, 1:obj, 2:terrain, 3:water, 4:ground
    int mat;
    vec3 pos;
    vec3 normal;
    vec3 color;
    vec3 localPos;
  };

  RayHit traceScene(vec3 ro, vec3 rd, bool includeWater, float maxDist, int maxSteps) {
    RayHit hit;
    hit.t = maxDist;
    hit.kind = 0;
    hit.mat = 0;
    hit.pos = ro + rd * maxDist;
    hit.normal = vec3(0.0, 1.0, 0.0);
    hit.color = vec3(0.0);
    hit.localPos = vec3(0.0);

    float tWater = 1e6;
    if (includeWater && uWaterEnabled == 1 && abs(rd.y) > 0.0001) {
      float tw = (uWaterLevel - ro.y) / rd.y;
      if (tw > 0.02 && tw < maxDist) tWater = tw;
    }

    float tGround = 1e6;
    if (uGroundEnabled == 1 && abs(rd.y) > 0.0001) {
      float tg = (-0.02 - ro.y) / rd.y;
      if (tg > 0.02 && tg < maxDist) tGround = tg;
    }

    float t = 0.03;
    float limit = min(maxDist, min(tWater, tGround));

    for (int i = 0; i < 72; i++) {
      if (i >= maxSteps || t > limit) break;
      vec3 p = ro + rd * t;
      HitInfo oh = mapObjects(p);
      float dTerrain = 1e5;
      if (uTerrainEnabled == 1) {
        if (!(p.y > uTerrainHeight + 0.4 && rd.y >= 0.0)) {
          float th = getTerrainHeight(p.xz);
          dTerrain = (p.y - th) * 0.50;
        }
      }
      float d = min(oh.d, dTerrain);
      float eps = 0.003 * (1.0 + t * 0.025);
      if (d < eps) {
        if (dTerrain < oh.d) {
          hit.t = t;
          hit.pos = p;
          hit.normal = getTerrainNormal(p.xz);
          hit.kind = 2;
        } else {
          hit.t = t;
          hit.pos = p;
          hit.normal = calcObjNormal(p);
          hit.kind = 1;
          hit.mat = oh.mat;
          hit.color = oh.color;
          hit.localPos = oh.localPos;
        }
        return hit;
      }
      t += max(d * 0.90, 0.008);
    }

    if (tWater < tGround && tWater < maxDist) {
      hit.t = tWater;
      hit.pos = ro + rd * tWater;
      hit.kind = 3;
      // Syrupy harmonic shimmer gently ripples the water reflections
      float waveAmp = uWaterWave * (0.75 + uShimmer * 0.95);
      vec2 wp = hit.pos.xz * 1.15;
      float tFlow = uTime * 0.22;
      float w0 = fbm2(wp + vec2(tFlow, tFlow * 0.45));
      float eps = 0.08;
      float wx = fbm2((hit.pos.xz + vec2(eps, 0.0)) * 1.15 + vec2(tFlow, tFlow * 0.45)) - w0;
      float wz = fbm2((hit.pos.xz + vec2(0.0, eps)) * 1.15 + vec2(tFlow, tFlow * 0.45)) - w0;
      hit.normal = normalize(vec3(-wx * waveAmp * 0.20 / eps, 1.0, -wz * waveAmp * 0.20 / eps));
      return hit;
    }

    if (tGround < maxDist) {
      hit.t = tGround;
      hit.pos = ro + rd * tGround;
      hit.normal = vec3(0.0, 1.0, 0.0);
      hit.kind = 4;
      return hit;
    }

    return hit;
  }

  vec3 applyFog(vec3 col, float dist) {
    vec3 fc = hueShift(uFogColor, uHueDrift * 0.18);
    float fog = 1.0 - exp(-dist * uFogDensity * 0.024);
    return mix(col, fc, clamp(fog, 0.0, 1.0));
  }

  vec3 shadeTerrain(vec3 p, vec3 n, float shadow) {
    float diff = max(dot(n, uSunDir), 0.0);
    if (uTerrainMat == 0) {
      // Sculpt 3D / SGI 1990 Low-Poly Wireframe Horizon
      vec2 gp = p.xz * 0.55;
      vec2 g = abs(fract(gp - 0.5) - 0.5) / max(fwidth(gp), vec2(0.002));
      float grid = 1.0 - min(min(g.x, g.y), 1.0);
      float diag = abs(fract((gp.x + gp.y) - 0.5) - 0.5) / max(fwidth(gp.x + gp.y), 0.002);
      float triLine = 1.0 - min(diag, 1.0);
      float line = max(grid, triLine * 0.55);
      vec3 darkFill = mix(uSkyZenith * 0.16, uFogColor * 0.22, clamp(p.y / max(uTerrainHeight, 0.1), 0.0, 1.0));
      vec3 wireCol = mix(uSkyHorizon * 1.15, vec3(0.68, 0.92, 0.98), 0.55);
      return mix(darkFill * (0.5 + 0.5 * diff), wireCol * (0.78 + 0.35 * uShimmer), line * 0.88);
    } else if (uTerrainMat == 1) {
      // Pale Lunar / Sculpted Limestone
      float g = fbm2(p.xz * 0.7);
      vec3 alb = mix(vec3(0.24, 0.25, 0.28), vec3(0.46, 0.44, 0.42), g);
      return alb * (diff * shadow * 0.9 + 0.26 * uSkyHorizon);
    } else if (uTerrainMat == 2) {
      // Dark Obsidian Ridge
      vec3 hVec = normalize(uSunDir - normalize(p - uCamPos));
      float spec = pow(max(dot(n, hVec), 0.0), 48.0) * shadow * 0.65;
      return vec3(0.06, 0.07, 0.10) * (diff * shadow + 0.35) + vec3(spec);
    }
    // Matte silver-grey
    return vec3(0.55, 0.58, 0.62) * (diff * shadow + 0.28);
  }

  vec3 shadeGround(vec3 p, vec3 n, float shadow) {
    vec3 albedo = uGroundColA;
    if (uGroundStyle == 0) {
      // Classic infinite 1991 raytracer checkerboard (distance-antialiased!)
      vec2 cp = p.xz * 0.58;
      vec2 w = fwidth(cp) + 0.001;
      vec2 i = 2.0 * (abs(fract((cp - 0.5 * w) * 0.5) - 0.5) - abs(fract((cp + 0.5 * w) * 0.5) - 0.5)) / w;
      float chk = 0.5 - 0.5 * i.x * i.y;
      albedo = mix(uGroundColA, uGroundColB, clamp(chk, 0.0, 1.0));
    } else if (uGroundStyle == 1) {
      // Minimalist perspective grid plane
      vec2 gp = p.xz * 0.48;
      vec2 g = abs(fract(gp - 0.5) - 0.5) / max(fwidth(gp), vec2(0.002));
      float line = 1.0 - min(min(g.x, g.y), 1.0);
      albedo = mix(uGroundColA, uGroundColB, line * 0.85);
    } else {
      // Veined stone / pale terrace
      float v = sin(p.x * 0.6 + fbm2(p.xz * 0.35) * 4.5);
      albedo = mix(uGroundColA, uGroundColB, smoothstep(-0.3, 0.75, v));
    }
    float diff = max(dot(n, uSunDir), 0.0);
    return albedo * (diff * shadow * 0.88 + 0.30 * mix(uSkyHorizon, vec3(0.55), 0.5));
  }

  // Secondary bounce shading (classic single-bounce raytracer!)
  vec3 shadeBounce(RayHit hit, vec3 rd) {
    if (hit.kind == 0) return renderSky(rd);
    if (hit.kind == 2) return applyFog(shadeTerrain(hit.pos, hit.normal, 0.85), hit.t);
    if (hit.kind == 4) return applyFog(shadeGround(hit.pos, hit.normal, 0.85), hit.t);
    if (hit.kind == 3) return applyFog(mix(uWaterColor, renderSky(reflect(rd, hit.normal)), 0.55), hit.t);

    float diff = max(dot(hit.normal, uSunDir), 0.0);
    vec3 base = hit.color;
    if (hit.mat == 2) {
      float vein = sin(hit.pos.x * 2.8 + fbm2(hit.pos.xz * 1.9 + hit.pos.y) * 5.2);
      base = mix(hit.color, vec3(0.95, 0.94, 0.90), smoothstep(0.25, 0.85, vein));
    } else if (hit.mat == 0) {
      base = mix(hit.color * 0.4, renderSky(reflect(rd, hit.normal)), 0.78);
    }
    vec3 hVec = normalize(uSunDir - rd);
    float spec = pow(max(dot(hit.normal, hVec), 0.0), 80.0) * 0.75;
    return applyFog(base * (diff * 0.85 + 0.25) + vec3(spec), hit.t);
  }

  void main() {
    vec2 uv = vec2((vUv.x - 0.5) * uAspect, vUv.y - 0.5);

    vec3 fwd = normalize(uCamTarget - uCamPos);
    vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
    vec3 up = cross(right, fwd);
    float fovScale = tan(radians(uFov) * 0.5);
    vec3 rd = normalize(fwd + (uv.x * right + uv.y * up) * fovScale);

    RayHit hit = traceScene(uCamPos, rd, true, 95.0, 72);
    vec3 col = vec3(0.0);

    if (hit.kind == 0) {
      col = renderSky(rd);
    } else if (hit.kind == 2) {
      float sh = calcShadow(hit.pos + hit.normal * 0.02, uSunDir);
      col = applyFog(shadeTerrain(hit.pos, hit.normal, sh), hit.t);
    } else if (hit.kind == 3) {
      // Classic Bryce Reflective Rippling Water
      vec3 reflDir = reflect(rd, hit.normal);
      RayHit rHit = traceScene(hit.pos + hit.normal * 0.03, reflDir, false, 65.0, 40);
      vec3 reflCol = shadeBounce(rHit, reflDir);
      float ndv = max(dot(-rd, hit.normal), 0.0);
      float fres = 0.08 + 0.90 * pow(1.0 - ndv, 3.8);
      vec3 hVec = normalize(uSunDir - rd);
      float spec = pow(max(dot(hit.normal, hVec), 0.0), 160.0) * 1.9 * uSunGlow;
      col = mix(uWaterColor * 0.75, reflCol, clamp(fres, 0.0, 0.94)) + vec3(1.0, 0.95, 0.88) * spec;
      col = applyFog(col, hit.t);
    } else if (hit.kind == 4) {
      // Infinite Checkerboard / Grid / Marble Plane with optional crisp mirror reflection!
      float sh = calcShadow(hit.pos + hit.normal * 0.02, uSunDir);
      vec3 base = shadeGround(hit.pos, hit.normal, sh);
      if (uGroundReflect > 0.02) {
        vec3 reflDir = reflect(rd, hit.normal);
        RayHit rHit = traceScene(hit.pos + hit.normal * 0.03, reflDir, false, 58.0, 38);
        vec3 rCol = shadeBounce(rHit, reflDir);
        float ndv = max(dot(-rd, hit.normal), 0.0);
        float fres = uGroundReflect * (0.35 + 0.65 * pow(1.0 - ndv, 3.0));
        base = mix(base, rCol, clamp(fres, 0.0, 0.75));
      }
      col = applyFog(base, hit.t);
    } else {
      // Stark 1991 Primitives with Crisp Phong Highlights & Single-Bounce Reflections
      float sh = calcShadow(hit.pos + hit.normal * 0.02, uSunDir);
      float diff = max(dot(hit.normal, uSunDir), 0.0);
      vec3 hVec = normalize(uSunDir - rd);
      float ndv = max(dot(-rd, hit.normal), 0.0);
      int m = hit.mat;

      if (m == 0) {
        // Pure 1991 Raytraced Mirror Chrome
        vec3 reflDir = reflect(rd, hit.normal);
        RayHit rHit = traceScene(hit.pos + hit.normal * 0.03, reflDir, true, 65.0, 42);
        vec3 rCol = shadeBounce(rHit, reflDir);
        float fres = 0.72 + 0.28 * pow(1.0 - ndv, 2.5);
        float spec = pow(max(dot(hit.normal, hVec), 0.0), 190.0) * sh * 2.1;
        col = mix(hit.color * 0.18, rCol * hit.color, fres) + vec3(spec);
      } else if (m == 1) {
        // Translucent Refractive Glass (IOR modulated by midrange shimmer!)
        vec3 reflDir = reflect(rd, hit.normal);
        RayHit rHit = traceScene(hit.pos + hit.normal * 0.03, reflDir, true, 60.0, 38);
        vec3 reflCol = shadeBounce(rHit, reflDir);

        vec3 refrDir = refract(rd, hit.normal, 1.0 / max(uGlassIOR, 1.05));
        if (length(refrDir) < 0.001) refrDir = reflDir;
        RayHit tHit = traceScene(hit.pos - hit.normal * 0.06, refrDir, true, 60.0, 38);
        vec3 refrCol = shadeBounce(tHit, refrDir) * mix(vec3(1.0), hit.color, 0.38);

        float fres = 0.09 + 0.91 * pow(1.0 - ndv, 3.6);
        float spec = pow(max(dot(hit.normal, hVec), 0.0), 220.0) * sh * 2.2;
        col = mix(refrCol, reflCol, fres) + vec3(spec);
      } else if (m == 2) {
        // Floating Veined Marble Slab
        float vein = sin(hit.pos.x * 2.6 + hit.pos.y * 1.4 + fbm2(hit.pos.xz * 1.8 + hit.pos.y) * 5.6);
        vec3 base = mix(hit.color, vec3(0.95, 0.94, 0.90), smoothstep(0.22, 0.84, vein));
        float spec = pow(max(dot(hit.normal, hVec), 0.0), 56.0) * 0.55 * sh;
        col = base * (diff * sh * 0.85 + 0.30 * mix(uSkyHorizon, vec3(0.6), 0.5)) + vec3(spec);
      } else if (m == 3) {
        // Glossy Dark Obsidian
        vec3 reflDir = reflect(rd, hit.normal);
        RayHit rHit = traceScene(hit.pos + hit.normal * 0.03, reflDir, true, 55.0, 36);
        vec3 rCol = shadeBounce(rHit, reflDir);
        float fres = 0.14 + 0.68 * pow(1.0 - ndv, 3.5);
        float spec = pow(max(dot(hit.normal, hVec), 0.0), 140.0) * sh * 1.4;
        col = mix(hit.color * 0.10 * (diff * sh + 0.32), rCol, fres) + vec3(spec);
      } else if (m == 5) {
        // Brushed Warm Metal / Brass
        vec3 reflDir = reflect(rd, hit.normal);
        RayHit rHit = traceScene(hit.pos + hit.normal * 0.03, reflDir, true, 55.0, 36);
        vec3 rCol = shadeBounce(rHit, reflDir);
        vec3 tint = hit.color * vec3(1.0, 0.88, 0.64);
        float spec = pow(max(dot(hit.normal, hVec), 0.0), 110.0) * sh * 1.3;
        col = mix(tint * (diff * sh + 0.25), rCol * tint, 0.68) + tint * spec;
      } else if (m == 6) {
        // Translucent Wireframe Cage
        vec3 gp = abs(fract(hit.localPos * 3.0 - 0.5) - 0.5);
        float w = 1.0 - smoothstep(0.02, 0.06, min(min(gp.x, gp.y), gp.z));
        float rim = pow(1.0 - ndv, 2.2);
        col = hit.color * (0.28 + 0.95 * w + 0.65 * rim);
      } else {
        // Matte Architectural Plaster / Stone (for curved corridors & monoliths)
        float spec = pow(max(dot(hit.normal, hVec), 0.0), 28.0) * 0.18 * sh;
        col = hit.color * (diff * sh * 0.82 + 0.32 * mix(uSkyHorizon, vec3(0.45), 0.5)) + vec3(spec);
      }
      col = applyFog(col, hit.t);
    }

    fragColor = vec4(max(col, vec3(0.0)), 1.0);
  }`;

  // ==========================================================================
  // PASS 2: "MEMORY VAGUE" FULL-RES NTSC / YIQ + CCD LAG + ANALOG TRANSITION
  // ==========================================================================
  const POST_FRAG_SRC = `#version 300 es
  precision highp float;

  in vec2 vUv;
  out vec4 fragColor;

  uniform sampler2D uSceneA;
  uniform sampler2D uSceneB;
  uniform sampler2D uPrevFrame;

  uniform vec2 uResolution;    // Full viewport resolution
  uniform vec2 uCoreRes;       // Retro 480x360 core resolution
  uniform float uTime;

  // Analog Scene Transition
  // uTransMode: 0=LumaKeyDissolve, 1=FocusWash, 2=SignalDropout
  uniform int uTransMode;
  uniform float uTransProg;    // 0.0 = pure Scene A, 1.0 = pure Scene B

  // Syrupy Audio-Driven Analog Degradation (mapped from 3-5s wash envelope!)
  // Low wash -> cold glassy digital isolation; High wash -> warm bloomy VHS bleed
  uniform float uWash;         // 0..1 slow harmonic wash density
  uniform float uShimmer;      // 0..1 midrange shimmer

  // RGB <-> NTSC YIQ Matrices
  vec3 rgb2yiq(vec3 c) {
    return vec3(
      dot(c, vec3(0.299,  0.587,  0.114)),
      dot(c, vec3(0.5957, -0.2744, -0.3212)),
      dot(c, vec3(0.2115, -0.5226,  0.3111))
    );
  }

  vec3 yiq2rgb(vec3 yiq) {
    return vec3(
      yiq.x + 0.9563 * yiq.y + 0.6210 * yiq.z,
      yiq.x - 0.2721 * yiq.y - 0.6474 * yiq.z,
      yiq.x - 1.1070 * yiq.y + 1.7046 * yiq.z
    );
  }

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  // Sample blended raw scene (with analog transition baked cleanly before NTSC pass!)
  vec3 sampleSceneRaw(vec2 uv, float extraBlur) {
    vec2 coreTexel = 1.0 / uCoreRes;

    vec3 a = texture(uSceneA, uv).rgb;
    if (extraBlur > 0.01) {
      // Soft optical focus wash
      vec3 ab = a * 0.28;
      float r = extraBlur * 3.8;
      ab += texture(uSceneA, clamp(uv + vec2( r,  0.0) * coreTexel, 0.002, 0.998)).rgb * 0.12;
      ab += texture(uSceneA, clamp(uv + vec2(-r,  0.0) * coreTexel, 0.002, 0.998)).rgb * 0.12;
      ab += texture(uSceneA, clamp(uv + vec2( 0.0,  r) * coreTexel, 0.002, 0.998)).rgb * 0.12;
      ab += texture(uSceneA, clamp(uv + vec2( 0.0, -r) * coreTexel, 0.002, 0.998)).rgb * 0.12;
      ab += texture(uSceneA, clamp(uv + vec2( r,  r) * coreTexel * 0.7, 0.002, 0.998)).rgb * 0.06;
      ab += texture(uSceneA, clamp(uv + vec2(-r,  r) * coreTexel * 0.7, 0.002, 0.998)).rgb * 0.06;
      ab += texture(uSceneA, clamp(uv + vec2( r, -r) * coreTexel * 0.7, 0.002, 0.998)).rgb * 0.06;
      ab += texture(uSceneA, clamp(uv + vec2(-r, -r) * coreTexel * 0.7, 0.002, 0.998)).rgb * 0.06;
      a = mix(a, ab, clamp(extraBlur, 0.0, 1.0));
    }

    if (uTransProg <= 0.0005) return a;

    vec3 b = texture(uSceneB, uv).rgb;
    if (extraBlur > 0.01) {
      vec3 bb = b * 0.28;
      float r = extraBlur * 3.8;
      bb += texture(uSceneB, clamp(uv + vec2( r,  0.0) * coreTexel, 0.002, 0.998)).rgb * 0.12;
      bb += texture(uSceneB, clamp(uv + vec2(-r,  0.0) * coreTexel, 0.002, 0.998)).rgb * 0.12;
      bb += texture(uSceneB, clamp(uv + vec2( 0.0,  r) * coreTexel, 0.002, 0.998)).rgb * 0.12;
      bb += texture(uSceneB, clamp(uv + vec2( 0.0, -r) * coreTexel, 0.002, 0.998)).rgb * 0.12;
      bb += texture(uSceneB, clamp(uv + vec2( r,  r) * coreTexel * 0.7, 0.002, 0.998)).rgb * 0.06;
      bb += texture(uSceneB, clamp(uv + vec2(-r,  r) * coreTexel * 0.7, 0.002, 0.998)).rgb * 0.06;
      bb += texture(uSceneB, clamp(uv + vec2( r, -r) * coreTexel * 0.7, 0.002, 0.998)).rgb * 0.06;
      bb += texture(uSceneB, clamp(uv + vec2(-r, -r) * coreTexel * 0.7, 0.002, 0.998)).rgb * 0.06;
      b = mix(b, bb, clamp(extraBlur, 0.0, 1.0));
    }

    if (uTransMode == 0) {
      // Luma-key dissolve: brightest chrome speculars & horizon glows of Scene B bleed through FIRST!
      float lumB = dot(b, vec3(0.299, 0.587, 0.114));
      float thresh = 1.0 - uTransProg * 1.25;
      float mask = smoothstep(thresh - 0.28, thresh + 0.18, lumB);
      // Guarantee clean completion at ends
      mask = mix(mask, uTransProg, smoothstep(0.75, 1.0, uTransProg));
      mask *= smoothstep(0.0, 0.08, uTransProg);
      return mix(a, b, clamp(mask, 0.0, 1.0));
    } else if (uTransMode == 1) {
      // Slow optical focus / blur wash dissolve
      float p = smoothstep(0.0, 1.0, uTransProg);
      return mix(a, b, p);
    } else {
      // Subtle 1991 VCR signal-loss dropout (muted cobalt blue-screen + soft rolling sync)
      float p = uTransProg;
      vec3 vcrBlue = vec3(0.045, 0.105, 0.34);
      if (p < 0.36) {
        float k = smoothstep(0.18, 0.36, p);
        return mix(a, vcrBlue, k);
      } else if (p < 0.64) {
        return vcrBlue;
      } else {
        float k = smoothstep(0.64, 0.86, p);
        return mix(vcrBlue, b, k);
      }
    }
  }

  void main() {
    vec2 uv = vUv;
    vec2 texel = 1.0 / max(uResolution, vec2(1.0));
    vec2 coreTexel = 1.0 / uCoreRes;

    // 1. Restrained VHS horizontal scanline wobble (atmospheric, NOT noisy glitch!)
    float wobbleAmt = mix(0.00025, 0.00105, uWash);
    float slowWave = sin(uv.y * 14.0 + uTime * 1.1) * 0.55 + sin(uv.y * 47.0 - uTime * 2.3) * 0.45;
    float lineHash = (hash12(vec2(floor(uv.y * 240.0), floor(uTime * 12.0))) - 0.5);
    float hShift = (slowWave * 0.72 + lineHash * 0.28) * wobbleAmt;

    // Subtle rolling vertical sync ONLY during SignalDropout transition
    float vRoll = 0.0;
    float extraFocusBlur = 0.0;
    if (uTransProg > 0.001 && uTransProg < 0.999) {
      if (uTransMode == 1) {
        extraFocusBlur = sin(uTransProg * 3.14159265) * 1.15;
      } else if (uTransMode == 2) {
        float dropEnv = sin(uTransProg * 3.14159265);
        vRoll = fract(uTransProg * 1.15) * 0.08 * dropEnv;
        hShift += sin(uv.y * 28.0 + uTime * 18.0) * 0.006 * dropEnv;
      }
    }

    vec2 sampleUv = vec2(clamp(uv.x + hShift, 0.002, 0.998), fract(uv.y + vRoll));
    // Soft ambient focus increases slightly when synth washes saturate; crisp when sparse
    float baseFocusBlur = uWash * 0.42 + extraFocusBlur;

    // 2. TRUE NTSC / YIQ CHROMA SMEAR
    //    Keep luminance (Y) relatively crisp; horizontally smear chroma (I & Q)
    //    with slight horizontal VHS phase lag!
    vec3 centerRgb = sampleSceneRaw(sampleUv, baseFocusBlur);
    vec3 centerYiq = rgb2yiq(centerRgb);
    float Y = centerYiq.x;

    // Subtle luma ringing (authentic composite video edge softness)
    float lumaSoft = mix(0.10, 0.32, uWash);
    float Yl = rgb2yiq(sampleSceneRaw(clamp(sampleUv - vec2(coreTexel.x * 0.8, 0.0), 0.002, 0.998), 0.0)).x;
    float Yr = rgb2yiq(sampleSceneRaw(clamp(sampleUv + vec2(coreTexel.x * 0.8, 0.0), 0.002, 0.998), 0.0)).x;
    Y = mix(Y, (Yl + Y * 2.0 + Yr) * 0.25, lumaSoft);

    // Horizontal low-pass filter on I and Q chroma channels (9 taps, slight rightward VHS bleed!)
    float chromaSpan = coreTexel.x * mix(1.35, 3.85, uWash);
    float chromaLag  = coreTexel.x * mix(0.65, 1.85, uWash);
    vec2 IQ = vec2(0.0);
    float wSum = 0.0;
    for (int i = -4; i <= 4; i++) {
      float fi = float(i);
      float w = exp(-fi * fi * 0.18);
      vec2 cuv = clamp(sampleUv + vec2(fi * chromaSpan + chromaLag, 0.0), 0.002, 0.998);
      vec3 yiq = rgb2yiq(sampleSceneRaw(cuv, baseFocusBlur * 0.5));
      IQ += yiq.yz * w;
      wSum += w;
    }
    IQ /= wSum;
    // Slight NTSC chroma boost so twilight indigo, oxidized teal, peach & amber skies bleed warmly
    IQ *= mix(1.12, 1.34, uWash);
    vec3 col = max(yiq2rgb(vec3(Y, IQ)), vec3(0.0));

    // 3. Soft Phosphor Halation around bright chrome/glass speculars (12 taps)
    float bloomAmt = mix(0.16, 0.58, uWash) + uShimmer * 0.14;
    vec3 halo = vec3(0.0);
    for (int i = 0; i < 12; i++) {
      float ang = float(i) * 0.52359877;
      vec2 dir = vec2(cos(ang), sin(ang));
      vec2 hUv = clamp(sampleUv + dir * coreTexel * mix(2.2, 4.8, uWash), 0.002, 0.998);
      vec3 s = sampleSceneRaw(hUv, 0.0);
      float lum = dot(s, vec3(0.299, 0.587, 0.114));
      halo += s * smoothstep(0.42, 1.15, lum);
    }
    halo /= 12.0;
    col += halo * vec3(1.04, 0.98, 0.92) * bloomAmt;

    // 4. Filmic CRT Tone Map + Warm Charcoal Black Floor
    col = col / (1.0 + col * 0.36);
    col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.15));
    float lift = mix(0.014, 0.036, uWash);
    col = col * (1.0 - lift) + vec3(lift * 1.04, lift * 0.98, lift * 0.94);

    // 5. TEMPORAL GHOSTING (CCD LAG) — 12% to 22% previous frame feedback
    //    with tiny vertical + slight chroma offset so bright chrome speculars leave dreamy trails!
    vec2 lagUv = clamp(uv + vec2(texel.x * 0.45, texel.y * 0.65), 0.001, 0.999);
    vec3 prevR = texture(uPrevFrame, clamp(lagUv + vec2(texel.x * 0.7, 0.0), 0.001, 0.999)).rgb;
    vec3 prevC = texture(uPrevFrame, lagUv).rgb;
    vec3 prevCol = vec3(prevR.r, prevC.g, prevC.b);
    float prevLum = dot(prevCol, vec3(0.299, 0.587, 0.114));
    float baseLag = mix(0.11, 0.20, uWash);
    // Specular highlights linger a touch longer (classic 1991 tube/CCD persistence!)
    float lagAmt = clamp(baseLag + smoothstep(0.45, 0.95, prevLum) * 0.13, 0.0, 0.34);
    // Clear ghosting softly during dropout blue-screen
    if (uTransMode == 2 && uTransProg > 0.32 && uTransProg < 0.68) lagAmt *= 0.25;
    col = mix(col, max(prevCol * 0.985, col * 0.85), lagAmt);

    // 6. Subtle Scanlines (authentic ~270p CRT field lines, whisper-quiet)
    float scan = 0.935 + 0.065 * sin(uv.y * 360.0 * 3.14159265);
    col *= mix(1.0, scan, mix(0.45, 0.78, uWash));

    // 7. Gentle Magnetic Tape Grain (atmospheric, never noisy!)
    float grainAmt = mix(0.014, 0.032, uWash);
    float grain = (hash12(uv * uResolution * 0.75 + fract(uTime * 19.3) * 113.0) - 0.5) * grainAmt;
    col += grain;

    // 8. Soft CRT Tube Vignette
    vec2 q = uv - 0.5;
    col *= 1.0 - dot(q, q) * 0.48;

    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }`;

  const BLIT_FRAG_SRC = `#version 300 es
  precision highp float;
  in vec2 vUv;
  out vec4 fragColor;
  uniform sampler2D uTex;
  void main() {
    fragColor = texture(uTex, vUv);
  }`;

  // ==========================================================================
  // LOW-POLY PROCEDURAL HEIGHTMAP (256x256, fast & faceted!)
  // ==========================================================================
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeHeightmap(seed, mode, scale) {
    const rng = mulberry32(seed || 1991);
    const perm = new Uint8Array(512);
    const vals = new Float32Array(256);
    for (let i = 0; i < 256; i++) { perm[i] = i; vals[i] = rng(); }
    for (let i = 255; i > 0; i--) {
      const j = (rng() * (i + 1)) | 0;
      const tmp = perm[i]; perm[i] = perm[j]; perm[j] = tmp;
    }
    for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];

    const n2 = (x, y) => {
      const xi = Math.floor(x) & 255, yi = Math.floor(y) & 255;
      const xf = x - Math.floor(x), yf = y - Math.floor(y);
      const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      const aa = vals[perm[perm[xi] + yi]];
      const ba = vals[perm[perm[xi + 1] + yi]];
      const ab = vals[perm[perm[xi] + yi + 1]];
      const bb = vals[perm[perm[xi + 1] + yi + 1]];
      return (aa + u * (ba - aa)) + v * ((ab + u * (bb - ab)) - (aa + u * (ba - aa)));
    };

    const res = TERRAIN_RES;
    const rgba = new Float32Array(res * res * 4);
    for (let y = 0; y < res; y++) {
      const ny = (y / res - 0.5) * 2.0;
      for (let x = 0; x < res; x++) {
        const nx = (x / res - 0.5) * 2.0;
        let h = 0, amp = 0.55, freq = 1.0;
        for (let o = 0; o < 4; o++) {
          const v = n2(nx * scale * freq + 7.3, ny * scale * freq + 13.1);
          h += amp * (mode === 'ridge' ? (1.0 - Math.abs(v * 2.0 - 1.0)) : v);
          freq *= 2.05;
          amp *= 0.48;
        }
        if (mode === 'island') {
          const d = Math.hypot(nx, ny);
          h *= Math.max(0, 1.0 - Math.pow(d * 1.15, 2.4));
        } else if (mode === 'valley') {
          const ridge = Math.min(1.0, Math.pow(Math.abs(nx) * 1.35, 1.6));
          h *= (0.15 + 0.85 * ridge);
        }
        const idx = (y * res + x) * 4;
        rgba[idx] = Math.max(0, Math.min(1, h));
        rgba[idx + 3] = 1.0;
      }
    }
    return rgba;
  }

  // ==========================================================================
  // 8 CURATED "THE FALL INTO TIME" / 1988–1994 LIMINAL BRYCE DIORAMAS
  // Huge negative space, stark naive primitives, detached screensaver cameras!
  // ==========================================================================
  const DIORAMAS = [
    {
      id: 'chrome_checker',
      title: 'CHROME SPHERE // CHECKERBOARD',
      seed: '1991-04A',
      camera: { mode: 'orbit', radius: 12.8, height: 2.6, target: [0, 1.5, 0], speed: 0.036, fov: 48 },
      sky: {
        zenith: [0.03, 0.06, 0.28],
        horizon: [0.46, 0.44, 0.72],
        fogColor: [0.22, 0.24, 0.44],
        fogDensity: 0.92,
        azimuth: 34, elevation: 14,
        stars: 0.65, sunGlow: 1.0,
      },
      ground: { enabled: true, style: 0, colA: [0.06, 0.07, 0.10], colB: [0.64, 0.68, 0.74], reflect: 0.42 },
      water: { enabled: false, level: 0, color: [0.08, 0.16, 0.22], wave: 0.3 },
      terrain: { enabled: false },
      corridor: { enabled: false },
      objects: [
        // Solitary hovering mirror-chrome sphere
        { type: 0, mat: 0, pos: [0.0, 2.05, 0.0], rot: [0, 0, 0], scale: [1.55, 1.55, 1.55], color: [0.95, 0.97, 1.0], spin: 0.0, bob: [0.16, 0.24] },
        // Distant stark monolith slab in the mist
        { type: 1, mat: 3, pos: [-5.8, 2.1, -6.5], rot: [0, 22, 0], scale: [0.65, 2.4, 0.22], color: [0.35, 0.38, 0.48], spin: 0.0 },
      ],
    },
    {
      id: 'glass_torus_teal',
      title: 'CURVED OBJECTS // OXIDIZED TEAL',
      seed: '1989-11C',
      camera: { mode: 'static', pos: [0.5, 2.3, 12.2], target: [0, 1.5, 0], drift: 0.28, fov: 46 },
      sky: {
        zenith: [0.05, 0.28, 0.34],
        horizon: [0.96, 0.64, 0.50], // Oxidized teal -> rich bleached peach horizon
        fogColor: [0.64, 0.54, 0.48],
        fogDensity: 0.85,
        azimuth: 18, elevation: 9,
        stars: 0.0, sunGlow: 1.25,
      },
      ground: { enabled: false },
      water: { enabled: true, level: 0.0, color: [0.07, 0.20, 0.22], wave: 0.46 },
      terrain: { enabled: false },
      corridor: { enabled: false },
      objects: [
        // Translucent refractive glass torus hovering over rippling water
        { type: 4, mat: 1, pos: [0.0, 2.15, 0.0], rot: [62, 18, 12], scale: [1.75, 1.75, 1.75], color: [0.82, 0.96, 0.95], spin: 0.14, bob: [0.14, 0.20] },
        // Small silent chrome orb orbiting lazily behind it
        { type: 0, mat: 0, pos: [2.8, 1.35, -2.2], rot: [0, 0, 0], scale: [0.58, 0.58, 0.58], color: [0.98, 0.95, 0.92], spin: 0.0, orbit: [3.2, 0.09, 1.4] },
      ],
    },
    {
      id: 'amber_corridor',
      title: 'MELANCHOLY CORRIDOR // AMBER',
      seed: '1992-07B',
      camera: { mode: 'lateral', basePos: [0.0, 2.0, 12.0], targetOffset: [0, 1.85, -8.0], speed: 0.32, fov: 48 },
      sky: {
        zenith: [0.14, 0.09, 0.07],
        horizon: [0.86, 0.54, 0.26], // Sodium-vapor amber
        fogColor: [0.58, 0.36, 0.20],
        fogDensity: 1.55,
        azimuth: 6, elevation: 11,
        stars: 0.0, sunGlow: 1.10,
      },
      ground: { enabled: false },
      water: { enabled: true, level: 0.0, color: [0.14, 0.09, 0.06], wave: 0.22 },
      terrain: { enabled: false },
      corridor: { enabled: true, radius: 3.1, color: [0.76, 0.68, 0.58] },
      objects: [
        // Floating chrome sphere suspended down the curved hall
        { type: 0, mat: 0, pos: [0.2, 2.1, -2.0], rot: [0, 0, 0], scale: [0.92, 0.92, 0.92], color: [1.0, 0.92, 0.80], spin: 0.0, bob: [0.18, 0.22] },
        { type: 4, mat: 5, pos: [-0.3, 2.1, -9.0], rot: [90, 0, 0], scale: [1.25, 1.25, 1.25], color: [0.96, 0.84, 0.62], spin: 0.11 },
      ],
    },
    {
      id: 'sculpt_wireframe',
      title: 'SCULPT 3D // WIREFRAME HORIZON',
      seed: '1988-03F',
      camera: { mode: 'static', pos: [0.0, 3.6, 13.5], target: [0, 1.9, -2.0], drift: 0.20, fov: 45 },
      sky: {
        zenith: [0.04, 0.06, 0.18],
        horizon: [0.20, 0.42, 0.54],
        fogColor: [0.10, 0.18, 0.28],
        fogDensity: 1.10,
        azimuth: -24, elevation: 16,
        stars: 0.72, sunGlow: 0.80,
      },
      ground: { enabled: false },
      water: { enabled: true, level: 0.35, color: [0.04, 0.10, 0.16], wave: 0.18 },
      terrain: { enabled: true, seed: 1988, mode: 'valley', scale: 2.2, extent: 26, height: 5.2, mat: 0 },
      corridor: { enabled: false },
      objects: [
        // Hovering chrome ellipsoid + translucent glass pyramid
        { type: 0, mat: 0, pos: [-2.1, 3.3, 0.8], rot: [0, 0, 14], scale: [1.35, 0.82, 0.82], color: [0.90, 0.96, 1.0], spin: 0.10, bob: [0.18, 0.18] },
        { type: 5, mat: 1, pos: [2.4, 2.75, -1.6], rot: [0, 28, 0], scale: [1.35, 1.65, 1.35], color: [0.76, 0.94, 1.0], spin: -0.08, bob: [0.12, 0.24] },
      ],
    },
    {
      id: 'marble_slabs_peach',
      title: 'MARBLE SLABS // BLEACHED PEACH',
      seed: '1990-09D',
      camera: { mode: 'orbit', radius: 14.8, height: 3.1, target: [0, 1.75, 0], speed: -0.032, fov: 48 },
      sky: {
        zenith: [0.24, 0.22, 0.44],
        horizon: [0.98, 0.72, 0.56], // Richer bleached peach & twilight mauve
        fogColor: [0.76, 0.60, 0.54],
        fogDensity: 0.78,
        azimuth: -38, elevation: 16,
        stars: 0.0, sunGlow: 1.20,
      },
      ground: { enabled: true, style: 2, colA: [0.44, 0.38, 0.42], colB: [0.74, 0.66, 0.62], reflect: 0.44 },
      water: { enabled: false },
      terrain: { enabled: false },
      corridor: { enabled: false },
      objects: [
        // Floating marble slabs poised in huge negative space
        { type: 1, mat: 2, pos: [-2.4, 2.25, -0.8], rot: [6, 18, -4], scale: [1.35, 2.15, 0.24], color: [0.86, 0.82, 0.78], spin: 0.0, bob: [0.10, 0.16] },
        { type: 1, mat: 2, pos: [2.7, 1.65, 1.2], rot: [-4, -26, 3], scale: [1.65, 1.25, 0.22], color: [0.80, 0.76, 0.74], spin: 0.0, bob: [0.12, 0.14] },
        { type: 0, mat: 3, pos: [0.1, 1.85, 0.0], rot: [0, 0, 0], scale: [1.02, 1.02, 1.02], color: [0.22, 0.20, 0.26], spin: 0.0, bob: [0.15, 0.22] },
      ],
    },
    {
      id: 'glass_cylinder_nocturne',
      title: 'GLASS CYLINDER // NOCTURNAL SEA',
      seed: '1993-01E',
      camera: { mode: 'orbit', radius: 13.4, height: 2.2, target: [0, 1.75, 0], speed: 0.028, fov: 48 },
      sky: {
        zenith: [0.02, 0.04, 0.12],
        horizon: [0.18, 0.26, 0.44], // Deep twilight indigo
        fogColor: [0.10, 0.15, 0.26],
        fogDensity: 1.02,
        azimuth: 10, elevation: 7,
        stars: 0.85, sunGlow: 1.05,
      },
      ground: { enabled: false },
      water: { enabled: true, level: 0.0, color: [0.03, 0.06, 0.12], wave: 0.42 },
      terrain: { enabled: false },
      corridor: { enabled: false },
      objects: [
        // Tall refractive glass column emerging from dark reflective sea
        { type: 3, mat: 1, pos: [0.0, 2.0, 0.0], rot: [0, 0, 0], scale: [1.05, 2.35, 1.05], color: [0.76, 0.88, 1.0], spin: 0.06 },
        // Orbiting silver chrome sphere
        { type: 0, mat: 0, pos: [2.6, 2.1, 0.0], rot: [0, 0, 0], scale: [0.64, 0.64, 0.64], color: [0.95, 0.97, 1.0], spin: 0.0, orbit: [2.85, 0.14, 2.2] },
      ],
    },
    {
      id: 'minds_eye_island',
      title: 'THE MIND\'S EYE // MONOLITH BAY',
      seed: '1991-12G',
      camera: { mode: 'orbit', radius: 13.5, height: 3.1, target: [0, 1.8, 0], speed: 0.028, fov: 44 },
      sky: {
        zenith: [0.08, 0.22, 0.28],
        horizon: [0.84, 0.66, 0.42], // Oxidized teal -> sodium gold
        fogColor: [0.46, 0.44, 0.38],
        fogDensity: 0.86,
        azimuth: 42, elevation: 12,
        stars: 0.15, sunGlow: 1.35,
      },
      ground: { enabled: false },
      water: { enabled: true, level: 0.55, color: [0.06, 0.16, 0.18], wave: 0.38 },
      terrain: { enabled: true, seed: 1991, mode: 'island', scale: 2.6, extent: 22, height: 4.4, mat: 1 },
      corridor: { enabled: false },
      objects: [
        // Chrome torus suspended above sculpted Bryce island
        { type: 4, mat: 0, pos: [0.0, 4.45, 0.0], rot: [76, 0, 0], scale: [1.65, 1.65, 1.65], color: [1.0, 0.96, 0.90], spin: 0.12, bob: [0.15, 0.20] },
        // Distant stone archway on shore
        { type: 6, mat: 2, pos: [-3.4, 2.1, 2.5], rot: [0, 35, 0], scale: [1.15, 1.35, 1.0], color: [0.78, 0.75, 0.70], spin: 0.0 },
      ],
    },
    {
      id: 'memory_vague_alcove',
      title: 'EMPTY OFFICE 3AM // MEMORY VAGUE',
      seed: '1994-05H',
      camera: { mode: 'static', pos: [0.0, 2.35, 13.2], target: [0, 1.65, 0], drift: 0.18, fov: 46 },
      sky: {
        zenith: [0.12, 0.18, 0.28],
        horizon: [0.70, 0.68, 0.64], // Cold steel blue & tungsten haze
        fogColor: [0.54, 0.56, 0.60],
        fogDensity: 1.18,
        azimuth: -18, elevation: 15,
        stars: 0.0, sunGlow: 0.75,
      },
      ground: { enabled: true, style: 1, colA: [0.14, 0.17, 0.22], colB: [0.46, 0.54, 0.62], reflect: 0.34 },
      water: { enabled: false },
      terrain: { enabled: false },
      corridor: { enabled: false },
      objects: [
        // Minimalist framing archway + paired chrome & glass spheres
        { type: 6, mat: 4, pos: [0.0, 2.35, -3.2], rot: [0, 0, 0], scale: [2.8, 2.4, 1.1], color: [0.74, 0.76, 0.80], spin: 0.0 },
        { type: 0, mat: 0, pos: [-1.15, 1.45, 0.6], rot: [0, 0, 0], scale: [0.92, 0.92, 0.92], color: [0.94, 0.96, 1.0], spin: 0.0, bob: [0.12, 0.19] },
        { type: 0, mat: 1, pos: [1.35, 1.95, -0.4], rot: [0, 0, 0], scale: [1.08, 1.08, 1.08], color: [0.84, 0.92, 1.0], spin: 0.0, bob: [0.16, 0.15] },
      ],
    },
  ];

  // ==========================================================================
  // WEBGL2 BRYCE//VHS RENDERER CLASS
  // ==========================================================================
  class BryceVHSRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl2', {
        antialias: false,
        alpha: false,
        depth: false,
        stencil: false,
        powerPreference: 'default',
      });
      if (!gl) throw new Error('WebGL2 is required.');
      this.gl = gl;

      this.hasColorFloat = !!gl.getExtension('EXT_color_buffer_float');
      this.sceneProg = this._createProgram(VERT_SRC, SCENE_FRAG_SRC);
      this.postProg = this._createProgram(VERT_SRC, POST_FRAG_SRC);
      this.blitProg = this._createProgram(VERT_SRC, BLIT_FRAG_SRC);
      this.vao = gl.createVertexArray();

      // Core 480x360 Scene FBOs (A = active, B = incoming during analog transition)
      this.sceneAFbo = gl.createFramebuffer();
      this.sceneATex = this._makeTex(CORE_W, CORE_H, true);
      this._attachFbo(this.sceneAFbo, this.sceneATex);

      this.sceneBFbo = gl.createFramebuffer();
      this.sceneBTex = this._makeTex(CORE_W, CORE_H, true);
      this._attachFbo(this.sceneBFbo, this.sceneBTex);

      // Terrain textures (one per active diorama slot)
      this.terrainTexA = gl.createTexture();
      this.terrainTexB = gl.createTexture();
      this._uploadDummyTerrain(this.terrainTexA);
      this._uploadDummyTerrain(this.terrainTexB);

      // Ping-pong full-res FBOs for CCD Temporal Ghosting
      this.pingFbo = [gl.createFramebuffer(), gl.createFramebuffer()];
      this.pingTex = [gl.createTexture(), gl.createTexture()];
      this.pingIdx = 0;
      this.vpW = 0;
      this.vpH = 0;

      this._cacheUniforms();

      // Director state
      this.dioramas = DIORAMAS;
      this.curIdx = 0;
      this.nextIdx = -1;
      this.transMode = 0; // 0:LumaKey, 1:FocusWash, 2:SignalDropout
      this.transProg = 0;
      this.transDur = 7.5;
      this.transActive = false;
      this.sceneElapsed = 0;
      this.nextAutoSwitch = 115 + Math.random() * 35; // Fallback auto-switch (~2 min) if audio is paused
      this.totalTime = 0;
      this.lastTransMode = -1;

      // Syrupy audio-reactive envelopes (all smoothed asynchronously in update)
      this.audioEnv = {
        warmth: 0.15,  // 250-800Hz -> horizon hue warmth
        shimmer: 0.12, // 800-2200Hz -> water ripples & glass IOR
        air: 0.10,     // 2200-4000Hz -> subtle halo lift
        wash: 0.28,    // slow 4-5s density -> bloom, chroma smear, focus, CCD lag
      };

      // Interactive camera orbit & object spin physics (syrupy inertia!)
      this.userYaw = 0;
      this.userPitch = 0;
      this.userYawVel = 0;
      this.userPitchVel = 0;
      this.isDragging = false;
      this.objSpinAngle = new Float32Array(MAX_OBJECTS);
      this.objSpinVel = new Float32Array(MAX_OBJECTS);
      this.objNudge = new Float32Array(MAX_OBJECTS);
      this.objNudgeVel = new Float32Array(MAX_OBJECTS);

      this.onDioramaChange = null;
      this.loadDioramaImmediate(Math.floor(Math.random() * DIORAMAS.length));
    }

    _resetObjectPhysics() {
      this.objSpinAngle.fill(0);
      this.objSpinVel.fill(0);
      this.objNudge.fill(0);
      this.objNudgeVel.fill(0);
    }

    // Drag the landscape around the objects (mouse or touch)
    addCameraDrag(deltaYaw, deltaPitch) {
      this.userYaw += deltaYaw;
      this.userPitch = Math.max(-0.24, Math.min(0.62, this.userPitch + deltaPitch));
      // Impart gentle viscous angular velocity for smooth release glide
      this.userYawVel = deltaYaw * 18.0;
      this.userPitchVel = deltaPitch * 14.0;
    }

    _computeObjectPos(o, i, t, applyInteractive) {
      let px = o.pos[0], py = o.pos[1], pz = o.pos[2];
      if (o.bob) {
        py += Math.sin(t * o.bob[1] + i * 1.9) * o.bob[0];
      }
      if (o.orbit) {
        const ang = t * o.orbit[1] + i * 2.1;
        px = Math.cos(ang) * o.orbit[0];
        pz = Math.sin(ang) * o.orbit[0];
        py = o.orbit[2] + Math.sin(t * 0.22 + i) * 0.16;
      }
      if (applyInteractive) {
        py += this.objNudge[i];
        // Subtle lateral wobble for spheres when spun so mirror chrome shows tactile motion!
        if (o.type === 0 && Math.abs(this.objSpinVel[i]) > 0.02) {
          px += Math.sin(this.objSpinAngle[i] * 1.5) * Math.min(0.22, Math.abs(this.objSpinVel[i]) * 0.045);
          pz += Math.cos(this.objSpinAngle[i] * 1.5) * Math.min(0.22, Math.abs(this.objSpinVel[i]) * 0.045);
        }
      }
      return [px, py, pz];
    }

    // Exact 3D ray-object intersection from normalized screen coords (0..1, top-left origin)
    // Clicking/tapping an object gives it a smooth tactile spin + buoyant nudge!
    spinObjectAt(normX, normY) {
      const d = DIORAMAS[this.curIdx];
      if (!d || !d.objects || !d.objects.length) return -1;
      const cam = this._computeCamera(d, this.totalTime, true);

      const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const norm = v => {
        const l = Math.hypot(v[0], v[1], v[2]) || 1;
        return [v[0] / l, v[1] / l, v[2] / l];
      };
      const cross = (a, b) => [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
      ];

      const fwd = norm(sub(cam.target, cam.pos));
      const right = norm(cross(fwd, [0, 1, 0]));
      const up = cross(right, fwd);
      const aspect = this.vpW / Math.max(1, this.vpH);
      const fovScale = Math.tan((cam.fov * Math.PI / 180) * 0.5);

      const uvX = (normX - 0.5) * aspect;
      const uvY = (1.0 - normY) - 0.5;
      const rd = norm([
        fwd[0] + (uvX * right[0] + uvY * up[0]) * fovScale,
        fwd[1] + (uvX * right[1] + uvY * up[1]) * fovScale,
        fwd[2] + (uvX * right[2] + uvY * up[2]) * fovScale,
      ]);

      let bestIdx = -1;
      let bestT = 1e9;
      let bestHit = null;
      let bestCenter = null;

      for (let i = 0; i < Math.min(d.objects.length, MAX_OBJECTS); i++) {
        const o = d.objects[i];
        const center = this._computeObjectPos(o, i, this.totalTime, true);
        const radius = Math.max(o.scale[0], o.scale[1], o.scale[2]) * 1.28;
        const oc = sub(cam.pos, center);
        const b = dot(oc, rd);
        const c = dot(oc, oc) - radius * radius;
        const disc = b * b - c;
        if (disc >= 0) {
          const sq = Math.sqrt(disc);
          const tHit = -b - sq > 0.05 ? -b - sq : -b + sq;
          if (tHit > 0.05 && tHit < bestT) {
            bestT = tHit;
            bestIdx = i;
            bestCenter = center;
            bestHit = [
              cam.pos[0] + rd[0] * tHit,
              cam.pos[1] + rd[1] * tHit,
              cam.pos[2] + rd[2] * tHit,
            ];
          }
        }
      }

      if (bestIdx >= 0) {
        // Spin direction matches which side of the object was clicked!
        const rel = sub(bestHit, bestCenter);
        const side = dot(rel, right) >= 0 ? -1 : 1;
        this.objSpinVel[bestIdx] += side * (4.4 + Math.random() * 1.8);
        this.objNudgeVel[bestIdx] += 0.68;
      }
      return bestIdx;
    }

    _compile(type, src) {
      const gl = this.gl;
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error('GLSL compile error: ' + log);
      }
      return sh;
    }

    _createProgram(vs, fs) {
      const gl = this.gl;
      const v = this._compile(gl.VERTEX_SHADER, vs);
      const f = this._compile(gl.FRAGMENT_SHADER, fs);
      const p = gl.createProgram();
      gl.attachShader(p, v);
      gl.attachShader(p, f);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error('GLSL link error: ' + gl.getProgramInfoLog(p));
      }
      return p;
    }

    _makeTex(w, h, useFloat) {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (useFloat && this.hasColorFloat) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      return tex;
    }

    _attachFbo(fbo, tex) {
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    _uploadDummyTerrain(tex) {
      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 2, 2, 0, gl.RGBA, gl.FLOAT, new Float32Array(16));
    }

    _uploadTerrainForDiorama(tex, d) {
      if (!d.terrain || !d.terrain.enabled) return;
      const gl = this.gl;
      const rgba = makeHeightmap(d.terrain.seed, d.terrain.mode, d.terrain.scale);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, TERRAIN_RES, TERRAIN_RES, 0, gl.RGBA, gl.FLOAT, rgba);
    }

    _ensureViewport(w, h) {
      if (this.vpW === w && this.vpH === h) return;
      const gl = this.gl;
      this.vpW = w;
      this.vpH = h;
      this.canvas.width = w;
      this.canvas.height = h;
      for (let i = 0; i < 2; i++) {
        gl.bindTexture(gl.TEXTURE_2D, this.pingTex[i]);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        this._attachFbo(this.pingFbo[i], this.pingTex[i]);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.pingFbo[i]);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    _cacheUniforms() {
      const gl = this.gl;
      this.su = {};
      const sNames = [
        'uResolution', 'uAspect', 'uTime', 'uCamPos', 'uCamTarget', 'uFov',
        'uTerrainTex', 'uTerrainExtent', 'uTerrainHeight', 'uTerrainMat', 'uTerrainEnabled',
        'uWaterEnabled', 'uWaterLevel', 'uWaterColor', 'uWaterWave',
        'uGroundEnabled', 'uGroundStyle', 'uGroundColA', 'uGroundColB', 'uGroundReflect',
        'uCorridorEnabled', 'uCorridorRadius', 'uCorridorColor',
        'uSunDir', 'uSkyZenith', 'uSkyHorizon', 'uFogColor', 'uFogDensity', 'uStars', 'uSunGlow',
        'uGlassIOR', 'uHueDrift', 'uShimmer', 'uObjCount',
      ];
      for (const n of sNames) this.su[n] = gl.getUniformLocation(this.sceneProg, n);
      for (const n of ['uObjType', 'uObjMat', 'uObjPos', 'uObjRot', 'uObjScale', 'uObjColor', 'uObjSpin']) {
        this.su[n] = [];
        for (let i = 0; i < MAX_OBJECTS; i++) {
          this.su[n][i] = gl.getUniformLocation(this.sceneProg, `${n}[${i}]`);
        }
      }

      this.pu = {};
      const pNames = [
        'uSceneA', 'uSceneB', 'uPrevFrame', 'uResolution', 'uCoreRes', 'uTime',
        'uTransMode', 'uTransProg', 'uWash', 'uShimmer',
      ];
      for (const n of pNames) this.pu[n] = gl.getUniformLocation(this.postProg, n);
      this.buTex = gl.getUniformLocation(this.blitProg, 'uTex');
    }

    loadDioramaImmediate(idx) {
      this.curIdx = ((idx % DIORAMAS.length) + DIORAMAS.length) % DIORAMAS.length;
      this.nextIdx = -1;
      this.transActive = false;
      this.transProg = 0;
      this.sceneElapsed = 0;
      this._uploadTerrainForDiorama(this.terrainTexA, DIORAMAS[this.curIdx]);
      if (this.onDioramaChange) this.onDioramaChange(DIORAMAS[this.curIdx], this.curIdx, 'CUT');
    }

    triggerTransition(targetIdx, forcedMode) {
      if (this.transActive) return;
      let next = targetIdx;
      if (next === undefined || next === null || next === this.curIdx) {
        const pool = DIORAMAS.map((_, i) => i).filter(i => i !== this.curIdx);
        next = pool[Math.floor(Math.random() * pool.length)];
      }
      this.nextIdx = ((next % DIORAMAS.length) + DIORAMAS.length) % DIORAMAS.length;
      this._uploadTerrainForDiorama(this.terrainTexB, DIORAMAS[this.nextIdx]);

      // Favor silky Luma-Key Dissolve (0) & Optical Focus Wash (1), with rare gentle VCR Sync (2)
      let mode = forcedMode;
      if (mode === undefined || mode === null) {
        const r = Math.random();
        mode = r < 0.52 ? 0 : (r < 0.86 ? 1 : 2);
        if (mode === this.lastTransMode) mode = (mode + 1) % 2;
      }
      this.transMode = mode;
      this.lastTransMode = mode;
      this.transDur = mode === 2 ? 3.2 : (mode === 1 ? 7.2 : 8.2);
      this.transProg = 0.001;
      this.transActive = true;
      this.sceneElapsed = 0;
    }

    getCurrentDiorama() {
      return DIORAMAS[this.curIdx];
    }

    // Update syrupy audio envelopes (gentle attack ~0.45s, long 3.4s - 4.8s syrupy decay!)
    updateAudio(dt, rawBands) {
      const asym = (cur, target, tauAtt, tauDec) => {
        const tau = target > cur ? tauAtt : tauDec;
        const a = 1 - Math.exp(-dt / Math.max(0.05, tau));
        return cur + (target - cur) * a;
      };
      this.audioEnv.warmth  = asym(this.audioEnv.warmth,  rawBands.warmth,  0.55, 3.6);
      this.audioEnv.shimmer = asym(this.audioEnv.shimmer, rawBands.shimmer, 0.40, 3.2);
      this.audioEnv.air     = asym(this.audioEnv.air,     rawBands.air,     0.45, 3.4);
      this.audioEnv.wash    = asym(this.audioEnv.wash,    rawBands.wash,    0.85, 4.8);
    }

    _computeCamera(d, t, applyUser = true) {
      const c = d.camera;
      let pos, target, fov;
      if (c.mode === 'orbit') {
        const ang = t * c.speed + 0.4;
        const r = c.radius;
        const y = c.height + Math.sin(t * 0.09) * 0.22;
        pos = [Math.sin(ang) * r, y, Math.cos(ang) * r];
        target = c.target;
        fov = c.fov;
      } else if (c.mode === 'lateral') {
        const zOff = -((t * c.speed) % 6.4);
        const sway = Math.sin(t * 0.14) * 0.35;
        pos = [c.basePos[0] + sway, c.basePos[1] + Math.sin(t * 0.09) * 0.12, c.basePos[2] + zOff];
        target = [c.targetOffset[0] + sway * 0.4, c.targetOffset[1], c.targetOffset[2] + zOff];
        fov = c.fov;
      } else {
        const dr = c.drift || 0.18;
        pos = [
          c.pos[0] + Math.sin(t * 0.08) * dr,
          c.pos[1] + Math.cos(t * 0.06) * dr * 0.45,
          c.pos[2] + Math.sin(t * 0.05) * dr * 0.35,
        ];
        target = c.target;
        fov = c.fov;
      }

      if (applyUser && (Math.abs(this.userYaw) > 1e-4 || Math.abs(this.userPitch) > 1e-4)) {
        // Orbit camera cleanly around the scene target using spherical offsets
        const vx = pos[0] - target[0];
        const vy = pos[1] - target[1];
        const vz = pos[2] - target[2];
        const dist = Math.hypot(vx, vy, vz) || 1;
        const baseYaw = Math.atan2(vx, vz);
        const basePitch = Math.asin(Math.max(-0.98, Math.min(0.98, vy / dist)));
        const yaw = baseYaw + this.userYaw;
        const pitch = Math.max(-0.08, Math.min(0.85, basePitch + this.userPitch));
        const cp = Math.cos(pitch);
        const minY = (d.water && d.water.enabled ? (d.water.level || 0) : 0) + 0.52;
        pos = [
          target[0] + Math.sin(yaw) * cp * dist,
          Math.max(minY, target[1] + Math.sin(pitch) * dist),
          target[2] + Math.cos(yaw) * cp * dist,
        ];
      }

      return { pos, target, fov };
    }

    _renderDioramaToFbo(d, fbo, terrainTex, t, isPrimary = true) {
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, CORE_W, CORE_H);
      gl.useProgram(this.sceneProg);
      gl.bindVertexArray(this.vao);

      const u = this.su;
      const cam = this._computeCamera(d, t, isPrimary);

      gl.uniform2f(u.uResolution, CORE_W, CORE_H);
      gl.uniform1f(u.uAspect, this.vpW / Math.max(1, this.vpH));
      gl.uniform1f(u.uTime, t);
      gl.uniform3fv(u.uCamPos, cam.pos);
      gl.uniform3fv(u.uCamTarget, cam.target);
      gl.uniform1f(u.uFov, cam.fov);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, terrainTex);
      gl.uniform1i(u.uTerrainTex, 0);
      const ter = d.terrain || { enabled: false };
      gl.uniform1i(u.uTerrainEnabled, ter.enabled ? 1 : 0);
      gl.uniform1f(u.uTerrainExtent, ter.extent || 22);
      gl.uniform1f(u.uTerrainHeight, ter.height || 4.0);
      gl.uniform1i(u.uTerrainMat, ter.mat || 0);

      const wat = d.water || { enabled: false };
      gl.uniform1i(u.uWaterEnabled, wat.enabled ? 1 : 0);
      gl.uniform1f(u.uWaterLevel, wat.level !== undefined ? wat.level : 0);
      gl.uniform3fv(u.uWaterColor, wat.color || [0.06, 0.16, 0.20]);
      gl.uniform1f(u.uWaterWave, wat.wave !== undefined ? wat.wave : 0.35);

      const gnd = d.ground || { enabled: false };
      gl.uniform1i(u.uGroundEnabled, gnd.enabled ? 1 : 0);
      gl.uniform1i(u.uGroundStyle, gnd.style || 0);
      gl.uniform3fv(u.uGroundColA, gnd.colA || [0.08, 0.08, 0.10]);
      gl.uniform3fv(u.uGroundColB, gnd.colB || [0.65, 0.68, 0.72]);
      gl.uniform1f(u.uGroundReflect, gnd.reflect || 0.0);

      const cor = d.corridor || { enabled: false };
      gl.uniform1i(u.uCorridorEnabled, cor.enabled ? 1 : 0);
      gl.uniform1f(u.uCorridorRadius, cor.radius || 3.1);
      gl.uniform3fv(u.uCorridorColor, cor.color || [0.75, 0.68, 0.60]);

      const sky = d.sky;
      // Glacial sun azimuth drift
      const az = ((sky.azimuth + Math.sin(t * 0.025) * 8.0) * Math.PI) / 180;
      const el = ((sky.elevation + Math.cos(t * 0.02) * 2.2) * Math.PI) / 180;
      gl.uniform3f(u.uSunDir, Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
      gl.uniform3fv(u.uSkyZenith, sky.zenith);
      gl.uniform3fv(u.uSkyHorizon, sky.horizon);
      gl.uniform3fv(u.uFogColor, sky.fogColor);
      gl.uniform1f(u.uFogDensity, sky.fogDensity);
      gl.uniform1f(u.uStars, sky.stars || 0);
      gl.uniform1f(u.uSunGlow, sky.sunGlow || 1.0);

      // Syrupy midrange audio modulation
      gl.uniform1f(u.uGlassIOR, 1.36 + this.audioEnv.shimmer * 0.28);
      gl.uniform1f(u.uHueDrift, (this.audioEnv.warmth - 0.25) * 0.85 + Math.sin(t * 0.04) * 0.12);
      gl.uniform1f(u.uShimmer, this.audioEnv.shimmer);

      const objs = d.objects || [];
      const count = Math.min(objs.length, MAX_OBJECTS);
      gl.uniform1i(u.uObjCount, count);
      for (let i = 0; i < count; i++) {
        const o = objs[i];
        const [px, py, pz] = this._computeObjectPos(o, i, t, isPrimary);
        const spinExtra = isPrimary ? this.objSpinAngle[i] : 0;
        gl.uniform1i(u.uObjType[i], o.type);
        gl.uniform1i(u.uObjMat[i], o.mat);
        gl.uniform3f(u.uObjPos[i], px, py, pz);
        gl.uniform3f(
          u.uObjRot[i],
          (o.rot[0] * Math.PI) / 180 + spinExtra * 0.18,
          (o.rot[1] * Math.PI) / 180 + spinExtra,
          (o.rot[2] * Math.PI) / 180 + spinExtra * 0.32
        );
        gl.uniform3fv(u.uObjScale[i], o.scale);
        gl.uniform3fv(u.uObjColor[i], o.color);
        gl.uniform1f(u.uObjSpin[i], o.spin || 0);
      }

      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    render(dt, vpW, vpH) {
      const gl = this.gl;
      this._ensureViewport(vpW, vpH);

      this.totalTime += dt;
      this.sceneElapsed += dt;

      // Integrate syrupy camera inertia & object spin/buoyancy physics
      if (!this.isDragging) {
        this.userYaw += this.userYawVel * dt;
        this.userPitch = Math.max(-0.24, Math.min(0.62, this.userPitch + this.userPitchVel * dt));
        const camDamp = Math.exp(-dt * 2.5);
        this.userYawVel *= camDamp;
        this.userPitchVel *= camDamp;
      }
      const spinDamp = Math.exp(-dt * 0.85);
      for (let i = 0; i < MAX_OBJECTS; i++) {
        this.objSpinAngle[i] += this.objSpinVel[i] * dt;
        this.objSpinVel[i] *= spinDamp;
        // Soft damped spring for vertical buoyant float nudge
        this.objNudgeVel[i] += (-this.objNudge[i] * 7.5 - this.objNudgeVel[i] * 2.8) * dt;
        this.objNudge[i] += this.objNudgeVel[i] * dt;
      }

      // Fallback visual auto-director (audio song transitions trigger this in sync!)
      if (!this.transActive && this.sceneElapsed >= this.nextAutoSwitch) {
        this.triggerTransition();
        this.nextAutoSwitch = 110 + Math.random() * 40;
      }

      // Advance active analog transition
      if (this.transActive) {
        this.transProg += dt / this.transDur;
        if (this.transProg >= 1.0) {
          this.curIdx = this.nextIdx;
          this.nextIdx = -1;
          this.transActive = false;
          this.transProg = 0;
          this.sceneElapsed = 0;
          this._resetObjectPhysics();
          this.userPitch *= 0.25;
          // Swap terrain texture handles so A holds the settled diorama's terrain!
          const tmp = this.terrainTexA;
          this.terrainTexA = this.terrainTexB;
          this.terrainTexB = tmp;
          if (this.onDioramaChange) {
            const modeName = this.transMode === 0 ? 'LUMA' : (this.transMode === 1 ? 'WASH' : 'SYNC');
            this.onDioramaChange(DIORAMAS[this.curIdx], this.curIdx, modeName);
          }
        }
      }

      // PASS 1: Render 480x360 retro Bryce core (and Scene B only while transitioning)
      this._renderDioramaToFbo(DIORAMAS[this.curIdx], this.sceneAFbo, this.terrainTexA, this.totalTime, true);
      if (this.transActive && this.nextIdx >= 0) {
        this._renderDioramaToFbo(DIORAMAS[this.nextIdx], this.sceneBFbo, this.terrainTexB, this.totalTime + 37.0, false);
      }

      // PASS 2: Full-res NTSC/YIQ Chroma Smear + CCD Temporal Ghosting -> pingFbo[writeIdx]
      const readIdx = this.pingIdx;
      const writeIdx = 1 - this.pingIdx;

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.pingFbo[writeIdx]);
      gl.viewport(0, 0, vpW, vpH);
      gl.useProgram(this.postProg);
      gl.bindVertexArray(this.vao);

      const pu = this.pu;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneATex);
      gl.uniform1i(pu.uSceneA, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.transActive ? this.sceneBTex : this.sceneATex);
      gl.uniform1i(pu.uSceneB, 1);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.pingTex[readIdx]);
      gl.uniform1i(pu.uPrevFrame, 2);

      gl.uniform2f(pu.uResolution, vpW, vpH);
      gl.uniform2f(pu.uCoreRes, CORE_W, CORE_H);
      gl.uniform1f(pu.uTime, this.totalTime);
      gl.uniform1i(pu.uTransMode, this.transMode);
      gl.uniform1f(pu.uTransProg, this.transActive ? Math.min(1.0, this.transProg) : 0.0);
      gl.uniform1f(pu.uWash, this.audioEnv.wash);
      gl.uniform1f(pu.uShimmer, this.audioEnv.shimmer);

      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // PASS 3: Present pingFbo[writeIdx] to screen
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, vpW, vpH);
      gl.useProgram(this.blitProg);
      gl.bindVertexArray(this.vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.pingTex[writeIdx]);
      gl.uniform1i(this.buTex, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      this.pingIdx = writeIdx;
    }
  }

  BryceVHSRenderer.DIORAMAS = DIORAMAS;
  global.BryceVHSRenderer = BryceVHSRenderer;
})(window);
