// ============================================================================
// KEYGEN//SID — Combinatorial Generative C64 PAL Demoscene Engine (384x272)
// Huge procedural source-material bank (16 64x64 C64 textures, 12 Colodore
// ramps, 8 3D meshes + 4D tesseract + torus knots + DNA helix, 6 sprite shapes,
// 32 PETSCII/ASCII/Zalgo glitch glyphs — ZERO readable text!) combined across
// 4 emergent layers + symmetry/tech-tech post-FX + open-border VIC-II rasters.
// ============================================================================
(() => {
  'use strict';

  const SW = 320, SH = 200;
  const BX = 32, BY = 36;
  const FW = SW + BX * 2; // 384
  const FH = SH + BY * 2; // 272

  // Exact Colodore C64 16-color palette (packed 0xAABBGGRR)
  const COLODORE_RGB = [
    [0x00, 0x00, 0x00], // 0  Black
    [0xFF, 0xFF, 0xFF], // 1  White
    [0x81, 0x33, 0x38], // 2  Red
    [0x75, 0xCE, 0xC8], // 3  Cyan
    [0x8E, 0x3C, 0x97], // 4  Purple
    [0x56, 0xAC, 0x4D], // 5  Green
    [0x2E, 0x2C, 0x9B], // 6  Blue
    [0xED, 0xF1, 0x71], // 7  Yellow
    [0x8E, 0x50, 0x29], // 8  Orange
    [0x55, 0x38, 0x00], // 9  Brown
    [0xC4, 0x6C, 0x71], // 10 Light Red
    [0x4A, 0x4A, 0x4A], // 11 Dark Grey
    [0x7B, 0x7B, 0x7B], // 12 Medium Grey
    [0xA9, 0xFF, 0x9F], // 13 Light Green
    [0x70, 0x6D, 0xEB], // 14 Light Blue
    [0xB2, 0xB2, 0xB2], // 15 Light Grey
  ];

  const PAL = new Uint32Array(16);
  for (let i = 0; i < 16; i++) {
    const [r, g, b] = COLODORE_RGB[i];
    PAL[i] = (0xFF << 24) | (b << 16) | (g << 8) | r;
  }

  // 12 Curated C64 Colodore Color Ramps (dark -> bright)
  const RAMPS = [
    [0, 6, 14, 3, 1],             // 0: Cyber Cyan
    [0, 9, 2, 8, 10, 7, 1],       // 1: Sunset Fire
    [0, 6, 4, 10, 3, 1],          // 2: Vapor Purple/Cyan
    [0, 11, 5, 13, 7, 1],         // 3: Acid Phosphor
    [0, 11, 6, 14, 15, 1],        // 4: Steel Chrome
    [0, 2, 4, 14, 3, 7, 1],       // 5: Rainbow IRQ
    [0, 9, 2, 10, 15, 1],         // 6: Blood Ruby
    [0, 6, 5, 3, 13, 1],          // 7: Deep Ocean
    [0, 9, 8, 7, 1],              // 8: Amber CRT
    [0, 4, 2, 10, 7, 1],          // 9: Poison Magenta
    [0, 11, 12, 15, 1],           // 10: Ghost Mono
    [0, 9, 11, 8, 12, 15, 1],     // 11: Copper Rust
  ];

  const BAYER4 = [
     0,  8,  2, 10,
    12,  4, 14,  6,
     3, 11,  1,  9,
    15,  7, 13,  5,
  ];

  // Crisp 5x7 C64 PETSCII Font (strictly for authentic scrolling 6502 ASM / BASIC code!)
  const CODE_FONT = {
    'A':[14,17,17,31,17,17,17],'B':[30,17,17,30,17,17,30],'C':[14,17,16,16,16,17,14],'D':[30,17,17,17,17,17,30],
    'E':[31,16,16,30,16,16,31],'F':[31,16,16,30,16,16,16],'G':[14,17,16,23,17,17,15],'H':[17,17,17,31,17,17,17],
    'I':[14,4,4,4,4,4,14],'J':[7,2,2,2,18,18,12],'K':[17,18,20,24,20,18,17],'L':[16,16,16,16,16,16,31],
    'M':[17,27,21,21,17,17,17],'N':[17,25,21,19,17,17,17],'O':[14,17,17,17,17,17,14],'P':[30,17,17,30,16,16,16],
    'Q':[14,17,17,17,21,18,13],'R':[30,17,17,30,20,18,17],'S':[15,16,16,14,1,1,30],'T':[31,4,4,4,4,4,4],
    'U':[17,17,17,17,17,17,14],'V':[17,17,17,17,17,10,4],'W':[17,17,17,21,21,27,17],'X':[17,17,10,4,10,17,17],
    'Y':[17,17,10,4,4,4,4],'Z':[31,1,2,4,8,16,31],'0':[14,17,19,21,25,17,14],'1':[4,12,4,4,4,4,14],
    '2':[14,17,1,6,8,16,31],'3':[30,1,1,14,1,1,30],'4':[2,6,10,18,31,2,2],'5':[31,16,30,1,1,17,14],
    '6':[14,16,30,17,17,17,14],'7':[31,1,2,4,8,8,8],'8':[14,17,17,14,17,17,14],'9':[14,17,17,15,1,1,14],
    '$':[4,15,20,14,5,30,4],'#':[10,31,10,10,31,10,0],',':[0,0,0,0,0,4,8],':':[0,12,12,0,12,12,0],
    ';':[0,4,4,0,4,4,8],'+':[0,4,4,31,4,4,0],'-':[0,0,0,31,0,0,0],'=':[0,0,31,0,31,0,0],
    '(':[2,4,8,8,8,4,2],')':[8,4,2,2,2,4,8],'*':[0,21,14,31,14,21,0],'/':[1,2,2,4,8,8,16],
    '.':[0,0,0,0,0,12,12],' ':[0,0,0,0,0,0,0],'{':[2,4,4,8,4,4,2],'}':[8,4,4,2,4,4,8],
    '[':[14,8,8,8,8,8,14],']':[14,2,2,2,2,2,14],'<':[2,4,8,16,8,4,2],'>':[8,4,2,1,2,4,8],
    '_':[0,0,0,0,0,0,31],"'":[4,4,8,0,0,0,0],'?':[14,17,1,6,4,0,4],'|':[4,4,4,4,4,4,4],
    '&':[12,18,20,8,21,18,13],'%':[25,25,2,4,8,19,19],'!':[4,4,4,4,4,0,4],'"':[10,10,0,0,0,0,0],
  };

  // Build live JS source-code lines directly from the actual running browser functions!
  function buildLiveJsLines() {
    const raw = [];
    const grab = fn => {
      if (!fn) return;
      const lines = fn.toString().split('\n');
      for (const ln of lines) {
        const clean = ln.trim().replace(/\s+/g, ' ').toUpperCase();
        if (clean.length >= 6 && !clean.startsWith('//')) raw.push(clean.slice(0, 50));
      }
    };
    if (window.SIDEngine) grab(window.SIDEngine.prototype.playNote);
    if (window.KeygenComposer) grab(window.KeygenComposer.prototype.scheduleStep);
    grab(C64DemoRenderer.prototype.render);
    return raw.length ? raw : ['CONST STEPDUR = 60 / THIS.BPM / 4;', 'OSC.FREQUENCY.EXPONENTIALRAMPTOVALUEATTIME(HZ, AT);'];
  }

  // 4 Procedural 16x16 C64 Hardware Sprites (Cyber-Eye, Skull, Starfighter, Totem)
  const HW_SPRITES = [
    [0x0000,0x07E0,0x1FF8,0x3C3C,0x700E,0xE187,0xE3C7,0xE7E7,0xE7E7,0xE3C7,0xE187,0x700E,0x3C3C,0x1FF8,0x07E0,0x0000],
    [0x07E0,0x1FF8,0x3FFC,0x7FFE,0x7FFE,0x73CE,0x73CE,0x7FFE,0x3E7C,0x3FFC,0x1FF8,0x1558,0x1558,0x0FF0,0x0000,0x0000],
    [0x0180,0x0180,0x03C0,0x03C0,0x07E0,0x0FF0,0x1FF8,0x3FFC,0x7FFE,0xFFFF,0xDBDB,0x9999,0x1818,0x3C3C,0x2424,0x0000],
    [0xFFFF,0x8001,0xBFF1,0xA005,0xA7E5,0xA425,0xA5A5,0xA5A5,0xA425,0xA7E5,0xA005,0xBFF1,0x8001,0xFFFF,0x1818,0x3C3C],
  ];

  // ==========================================================================
  // SOURCE MATERIAL BANK 1: 16 Procedural 64x64 C64 Tile Textures (0..1 floats)
  // ==========================================================================
  const TEX_SIZE = 64;
  const TEX_BANK = [];
  for (let id = 0; id < 16; id++) {
    const buf = new Float32Array(TEX_SIZE * TEX_SIZE);
    for (let y = 0; y < TEX_SIZE; y++) {
      for (let x = 0; x < TEX_SIZE; x++) {
        const u = x / TEX_SIZE, v = y / TEX_SIZE;
        const cx = x - 32, cy = y - 32;
        const r = Math.hypot(cx, cy);
        const a = Math.atan2(cy, cx);
        let val = 0;
        switch (id) {
          case 0: // Classic C64 beveled checkerboard
            val = (((x >> 3) ^ (y >> 3)) & 1) ? (0.55 + ((x & 7) + (y & 7)) * 0.03) : 0.16; break;
          case 1: // Circuit board traces
            val = ((x & 7) === 0 || (y & 7) === 0) ? 0.85 : (((x ^ y) & 15) === 3 ? 0.65 : 0.12); break;
          case 2: // Herringbone / chevron
            val = ((((x + ((y & 16) ? y : -y)) >> 3) & 1) ? 0.88 : 0.20); break;
          case 3: // Concentric rings
            val = Math.sin(r * 0.55) * 0.45 + 0.52; break;
          case 4: // Sierpinski XOR fractal
            val = ((x & y) === 0) ? 0.96 : (((x ^ y) & 31) / 48); break;
          case 5: // Honeycomb / hex interference
            val = (Math.cos(u * 12.566) + Math.cos((u * 0.5 + v * 0.866) * 12.566) + Math.cos((u * 0.5 - v * 0.866) * 12.566)) / 6 + 0.5; break;
          case 6: // Diamond lattice
            val = (Math.abs((x & 15) - 8) + Math.abs((y & 15) - 8)) / 16; break;
          case 7: // Brick / maze wall
            val = (y & 7) === 0 || ((x + ((y & 8) ? 8 : 0)) & 15) === 0 ? 0.12 : (0.45 + ((x * 7 + y * 13) & 15) / 30); break;
          case 8: // Radial star-burst
            val = (Math.sin(a * 8) * 0.4 + Math.cos(r * 0.35) * 0.35) + 0.5; break;
          case 9: // Sine interference grid
            val = (Math.sin(u * 18.85) * Math.cos(v * 18.85)) * 0.48 + 0.5; break;
          case 10: // Truchet quarter-arc tiles
            {
              const tx = x & 15, ty = y & 15;
              const flip = ((x >> 4) ^ (y >> 4)) & 1;
              const dA = Math.hypot(tx, ty), dB = Math.hypot(16 - tx, 16 - ty);
              const d = flip ? Math.min(Math.hypot(16 - tx, ty), Math.hypot(tx, 16 - ty)) : Math.min(dA, dB);
              val = Math.abs(d - 8) < 2.4 ? 0.95 : 0.18;
            } break;
          case 11: // PETSCII diagonal wedge mosaic
            val = ((x & 7) > (y & 7)) ^ (((x >> 3) + (y >> 3)) & 1) ? 0.86 : 0.22; break;
          case 12: // Corrupted C64 char-RAM scan blocks
            val = (((x * 3 ^ y * 5) & 7) === 0) ? 0.95 : ((((x >> 3) * 11 + (y >> 3) * 7) & 3) * 0.22); break;
          case 13: // Diagonal plasma ribbons
            val = Math.sin((x + y) * 0.294) * 0.45 + Math.cos((x - y) * 0.196) * 0.25 + 0.5; break;
          case 14: // Crosshatch weave
            val = ((x & 3) === 0 ? 0.5 : 0) + ((y & 3) === 0 ? 0.5 : 0) + (((x ^ y) & 8) ? 0.15 : 0); break;
          case 15: // Zalgo slashed vertical noise strips
            val = (((x * 17 ^ (y >> 1) * 31) & 15) < 4) ? 0.94 : (((y & 3) === 0) ? 0.42 : 0.10); break;
        }
        buf[y * TEX_SIZE + x] = Math.max(0, Math.min(1, val));
      }
    }
    TEX_BANK.push(buf);
  }

  // ==========================================================================
  // SOURCE MATERIAL BANK 2: 32 Pure PETSCII / ASCII / Zalgo 8x8 Glitch Glyphs
  // (ZERO readable English words — pure geometric, box, and zalgo symbols!)
  // ==========================================================================
  const GLYPHS = [
    [0xFF,0x81,0x81,0x81,0x81,0x81,0x81,0xFF], // box
    [0xAA,0x55,0xAA,0x55,0xAA,0x55,0xAA,0x55], // dither 50%
    [0xF0,0xF0,0xF0,0xF0,0x0F,0x0F,0x0F,0x0F], // quad checker
    [0x80,0xC0,0xE0,0xF0,0xF8,0xFC,0xFE,0xFF], // diag wedge
    [0x01,0x03,0x07,0x0F,0x1F,0x3F,0x7F,0xFF], // rev wedge
    [0x18,0x18,0x18,0xFF,0xFF,0x18,0x18,0x18], // cross
    [0x81,0x42,0x24,0x18,0x18,0x24,0x42,0x81], // X slash
    [0x3C,0x66,0xC3,0x81,0x81,0xC3,0x66,0x3C], // hollow ring
    [0x18,0x3C,0x7E,0xFF,0xFF,0x7E,0x3C,0x18], // filled diamond
    [0xFF,0x00,0xFF,0x00,0xFF,0x00,0xFF,0x00], // horiz bars
    [0xAA,0xAA,0xAA,0xAA,0xAA,0xAA,0xAA,0xAA], // vert bars
    [0x18,0x18,0x18,0x1F,0x1F,0x00,0x00,0x00], // corner L
    [0x00,0x00,0x00,0xF8,0xF8,0x18,0x18,0x18], // corner 7
    [0xDB,0xDB,0x00,0xFF,0xFF,0x00,0xDB,0xDB], // zalgo double rail
    [0x55,0xFF,0x18,0x3C,0x18,0xFF,0x55,0x00], // zalgo rune 1
    [0x81,0xBD,0xA5,0x99,0x99,0xA5,0xBD,0x81], // nested square
    [0x08,0x14,0x2A,0x55,0xAA,0x54,0x28,0x10], // zig-zag glitch
    [0xE7,0xC3,0x81,0x00,0x00,0x81,0xC3,0xE7], // inverse diamond
    [0x3C,0x42,0x99,0xA5,0xA5,0x99,0x42,0x3C], // eye rune
    [0xF0,0x80,0x9F,0x91,0x91,0xF9,0x01,0x0F], // circuit glyph
    [0x24,0xFF,0x24,0x24,0xFF,0x24,0x24,0xFF], // hash grid
    [0x66,0x99,0x99,0x66,0x66,0x99,0x99,0x66], // wave chain
    [0x01,0x02,0x04,0x08,0x10,0x20,0x40,0x80], // slash
    [0x80,0x40,0x20,0x10,0x08,0x04,0x02,0x01], // backslash
    [0xFF,0x80,0xBE,0xA2,0xBA,0x82,0xFE,0x00], // spiral glyph
    [0x10,0x38,0x54,0x92,0x10,0x10,0x10,0x10], // arrow spire
    [0xAA,0x00,0x55,0x00,0xAA,0xFF,0x55,0x00], // zalgo static 1
    [0xDB,0x24,0xDB,0x24,0xFF,0x42,0x24,0xDB], // zalgo static 2
    [0x18,0x66,0x81,0xBD,0xBD,0x81,0x66,0x18], // target glyph
    [0xCC,0x33,0xCC,0x33,0xFF,0x00,0xCC,0x33], // corrupted char
    [0x00,0x7E,0x42,0x5A,0x5A,0x42,0x7E,0x00], // chip socket
    [0x92,0x54,0x38,0xFE,0x38,0x54,0x92,0x00], // 8-star burst
  ];

  // ==========================================================================
  // SOURCE MATERIAL BANK 3: Procedural 3D Polyhedra + 4D Tesseract Meshes
  // ==========================================================================
  const norm3 = ([x, y, z]) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
  const PHI = (1 + Math.sqrt(5)) / 2;

  const ICO_V = [
    [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
    [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
    [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
  ].map(norm3);
  const ICO_F = [
    [0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],
    [1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
    [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],
    [4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1],
  ];

  // Build spiky stellated icosahedron (extrude each face center outward!)
  const STAR_V = ICO_V.slice();
  const STAR_F = [];
  for (const [a, b, c] of ICO_F) {
    const cx = (ICO_V[a][0] + ICO_V[b][0] + ICO_V[c][0]) / 3;
    const cy = (ICO_V[a][1] + ICO_V[b][1] + ICO_V[c][1]) / 3;
    const cz = (ICO_V[a][2] + ICO_V[b][2] + ICO_V[c][2]) / 3;
    const tip = norm3([cx, cy, cz]).map(v => v * 1.48);
    const ti = STAR_V.length;
    STAR_V.push(tip);
    STAR_F.push([a, b, ti], [b, c, ti], [c, a, ti]);
  }

  const OCT_V = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
  const OCT_F = [[0,2,4],[4,2,1],[1,2,5],[5,2,0],[4,3,0],[1,3,4],[5,3,1],[0,3,5]];

  const CUBE_V = [
    [-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],
    [-1,-1, 1],[1,-1, 1],[1,1, 1],[-1,1, 1],
  ].map(norm3);
  const CUBE_F = [
    [0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],
    [2,3,7],[2,7,6],[0,4,7],[0,7,3],[1,2,6],[1,6,5],
  ];

  // Twisted 8-sided crystal prism
  const PRISM_V = [];
  const PRISM_F = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    PRISM_V.push(norm3([Math.cos(a), -0.85, Math.sin(a)]));
    PRISM_V.push(norm3([Math.cos(a + 0.45), 0.85, Math.sin(a + 0.45)]));
  }
  const topC = PRISM_V.length; PRISM_V.push([0, 1.15, 0]);
  const botC = PRISM_V.length; PRISM_V.push([0, -1.15, 0]);
  for (let i = 0; i < 8; i++) {
    const b0 = i * 2, t0 = i * 2 + 1;
    const b1 = ((i + 1) % 8) * 2, t1 = ((i + 1) % 8) * 2 + 1;
    PRISM_F.push([b0, b1, t1], [b0, t1, t0], [t0, t1, topC], [b1, b0, botC]);
  }

  const MESHES = [
    { v: ICO_V, f: ICO_F },
    { v: STAR_V, f: STAR_F },
    { v: OCT_V, f: OCT_F },
    { v: CUBE_V, f: CUBE_F },
    { v: PRISM_V, f: PRISM_F },
  ];

  // 4D Tesseract (16 vertices, 32 edges)
  const TESS_V = [];
  for (let i = 0; i < 16; i++) {
    TESS_V.push([
      (i & 1) ? 1 : -1,
      (i & 2) ? 1 : -1,
      (i & 4) ? 1 : -1,
      (i & 8) ? 1 : -1,
    ]);
  }
  const TESS_E = [];
  for (let i = 0; i < 16; i++) {
    for (let b = 0; b < 4; b++) {
      const j = i ^ (1 << b);
      if (j > i) TESS_E.push([i, j]);
    }
  }

  const CUBE_EDGES = [
    [0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7],
  ];

  const ri = n => Math.floor(Math.random() * n);
  const pick = arr => arr[ri(arr.length)];

  class C64DemoRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });

      this.fbCanvas = document.createElement('canvas');
      this.fbCanvas.width = FW;
      this.fbCanvas.height = FH;
      this.fbCtx = this.fbCanvas.getContext('2d', { alpha: false });
      this.imgData = this.fbCtx.createImageData(FW, FH);
      this.pix = new Uint32Array(this.imgData.data.buffer);
      this.prevPix = new Uint32Array(FW * FH);
      this.trailPix = new Uint32Array(FW * FH);  // Persistent feedback/trail buffer!
      this.splitPix = new Uint32Array(FW * FH);  // Split-screen / PiP secondary buffer!
      this.scratchRow = new Uint32Array(SW);

      this.time = 0;
      this.wipeT = 1.0;
      this.wipeMode = 0;
      this.basicWarpT = 1.0;
      this.splashActive = false;
      this.splashT = 0;
      this.splashDoneCb = null;
      this.userYaw = 0;
      this.userPitch = 0;
      this.yawVel = 0;
      this.pitchVel = 0;
      this.spinBoost = 0;
      this.isDragging = false;

      this.viz = {
        kick: 0, snare: 0, hat: 0, leadGate: 0, leadPitch: 0.5,
        leadBend: 0, lead2Gate: 0, bassHit: 0, arpEnergy: 0, energy: 0, sectionPulse: 0,
      };
      this.regs = new Uint8Array(25);
      this.timeBuf = null;

      // Precompute Tunnel LUTs (320x200)
      this.tunDist = new Float32Array(SW * SH);
      this.tunAng = new Float32Array(SW * SH);
      this.tunSqDist = new Float32Array(SW * SH);
      for (let y = 0; y < SH; y++) {
        for (let x = 0; x < SW; x++) {
          const dx = x - SW * 0.5;
          const dy = y - SH * 0.5;
          const d = Math.hypot(dx, dy);
          const sq = Math.max(Math.abs(dx), Math.abs(dy));
          this.tunDist[y * SW + x] = d > 1 ? (190.0 / d) : 190.0;
          this.tunSqDist[y * SW + x] = sq > 1 ? (170.0 / sq) : 170.0;
          this.tunAng[y * SW + x] = Math.atan2(dy, dx) / Math.PI;
        }
      }

      // 200 3D Stars
      this.stars = [];
      for (let i = 0; i < 200; i++) {
        this.stars.push({ x: (Math.random() - 0.5) * 2.5, y: (Math.random() - 0.5) * 1.9, z: Math.random() + 0.05 });
      }

      // Random Zalgo glyph stream seed buffer
      this.zalgoStream = new Uint8Array(128);
      for (let i = 0; i < 128; i++) this.zalgoStream[i] = ri(GLYPHS.length);

      // Simulation buffers for Demoscene Fire (160x100), Water Ripples (160x100),
      // Cyclic Cellular Automaton (80x50), and Voxel Heightmap (128x128)
      this.simW = 160; this.simH = 100;
      this.fireBuf = new Float32Array(this.simW * this.simH);
      this.ripA = new Float32Array(this.simW * this.simH);
      this.ripB = new Float32Array(this.simW * this.simH);
      this.caW = 80; this.caH = 50;
      this.caA = new Uint8Array(this.caW * this.caH);
      this.caB = new Uint8Array(this.caW * this.caH);
      for (let i = 0; i < this.caA.length; i++) this.caA[i] = ri(8);

      this.voxMap = new Float32Array(128 * 128);
      for (let y = 0; y < 128; y++) {
        for (let x = 0; x < 128; x++) {
          const a = (x / 128) * Math.PI * 2, b = (y / 128) * Math.PI * 2;
          const h = Math.sin(a * 2) * Math.cos(b * 2) * 0.45
                  + Math.sin(a * 5 + b * 3) * 0.25
                  + Math.cos(a * 3 - b * 6) * 0.20 + 0.5;
          this.voxMap[y * 128 + x] = Math.max(0.05, Math.min(1, h));
        }
      }

      // Precompute 144 morphing 3D dot-cloud shapes (Sphere, Cube, Torus, Pyramid, Helix)
      this.morphShapes = [[], [], [], [], []];
      for (let i = 0; i < 144; i++) {
        const u = (i / 144) * Math.PI * 2;
        const v = Math.acos(1 - 2 * ((i + 0.5) / 144));
        const phi = i * 2.3999632;
        // 0: Sphere
        this.morphShapes[0].push([Math.sin(v) * Math.cos(phi), Math.cos(v), Math.sin(v) * Math.sin(phi)]);
        // 1: Cube grid (6x6x4)
        const cx = ((i % 6) / 5 - 0.5) * 1.7, cy = ((Math.floor(i / 6) % 6) / 5 - 0.5) * 1.7, cz = (Math.floor(i / 36) / 3 - 0.5) * 1.7;
        this.morphShapes[1].push([cx, cy, cz]);
        // 2: Torus
        const tu = (i % 18) / 18 * Math.PI * 2, tv = Math.floor(i / 18) / 8 * Math.PI * 2;
        this.morphShapes[2].push([(0.85 + 0.36 * Math.cos(tv)) * Math.cos(tu), 0.36 * Math.sin(tv), (0.85 + 0.36 * Math.cos(tv)) * Math.sin(tu)]);
        // 3: Pyramid
        const py = (i / 144) * 1.8 - 0.9, pr = (1 - (i / 144)) * 1.15;
        this.morphShapes[3].push([Math.cos(i * 1.5708) * pr, py, Math.sin(i * 1.5708) * pr]);
        // 4: Helix
        this.morphShapes[4].push([Math.cos(u * 4) * 0.8, (i / 144) * 1.9 - 0.95, Math.sin(u * 4) * 0.8]);
      }

      // 48 Autonomous Flocking Boids
      this.boids = [];
      for (let i = 0; i < 48; i++) {
        this.boids.push({
          x: Math.random() * SW, y: Math.random() * SH,
          vx: (Math.random() - 0.5) * 90, vy: (Math.random() - 0.5) * 90,
        });
      }

      this.recipe = this.makeRandomRecipe();
      this.liveCodeLines = buildLiveJsLines();
      this.liveTelemetry = null;
    }

    // Start the 3-second Disorientor Environments splash screen!
    startSplash(onComplete) {
      this.splashActive = true;
      this.splashT = 0;
      this.splashDoneCb = onComplete || null;
    }

    // Generate a bold, miasma-free, anchored combinatorial visual recipe!
    // Strict Figure-Ground Rule:
    //   'anchor'    -> Concrete C64/CRT artifact (Live JS, Live SID Hex, Test Card, Radar, Op-Art)
    //   'monument'  -> 1 massive crisp 3D hero on calm dark negative space (no noisy backdrop!)
    //   'spectacle' -> 1 full-bleed demoscene environment (no floating 3D clutter on top!)
    makeRandomRecipe(forceClass = null) {
      const sceneClass = forceClass || pick(['anchor', 'monument', 'monument', 'spectacle', 'spectacle']);
      // Unified editorial palette: one cohesive primary ramp + crisp highlight!
      const rampBg = ri(RAMPS.length);
      const rampHero = rampBg;
      const rampFx = (rampBg + 1) % RAMPS.length;

      // Cap overlays to 0 or 1 clean intentional element (zero soup!)
      const ov = { scope: 0, regs: 0, zalgo: 0, rasters: 0, glitch: Math.random() < 0.35 };
      if (sceneClass === 'monument' && Math.random() < 0.40) {
        const pickOv = ri(3);
        if (pickOv === 0) ov.scope = 1 + ri(2);
        else if (pickOv === 1) ov.regs = 1;
        else ov.zalgo = 1;
      }

      // Rich dark architectural grounds for Monumental Heroes (NEVER plain empty black!):
      //   22 = Perspective Horizon Floor + Deep Starfield
      //   23 = Receding Concentric 3D Depth Rings
      //   24 = Parallax C64 Cyber Skyline + Twinkling Stars
      //   5  = High-Speed 3D Warp Starfield Streaks
      const calmBg = pick([22, 22, 23, 24, 5]);
      // Full-bleed spectacle environments (rich, clean, no hero on top!)
      const specBg = pick([0, 1, 4, 6, 7, 11, 12, 13, 14, 15, 16, 17, 18, 21]);
      // Bold monumental heroes
      const monHero = pick([0, 1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 14, 15, 17]);

      const layoutMode = (sceneClass === 'spectacle' && Math.random() < 0.34) ? pick([1, 2, 3]) : 0;
      const feedbackMode = (sceneClass === 'monument' && Math.random() < 0.35) ? pick([1, 3]) : 0;
      const renderStyle = (sceneClass !== 'anchor' && Math.random() < 0.24) ? pick([1, 2, 3]) : 0;

      return {
        sceneClass,
        anchorType: ri(5), // 0=Live JS Blue, 1=Live SID Hex Monitor, 2=Broadcast Test Card, 3=Vector Radar, 4=Op-Art Blocks
        bgType: sceneClass === 'monument' ? calmBg : specBg,
        bgType2: pick([0, 4, 11, 16, 20, 21]),
        texId: ri(TEX_BANK.length),
        texId2: ri(TEX_BANK.length),
        tunnelShape: ri(3),
        bgSpeed: 0.8 + Math.random() * 0.9,
        bgScale: 0.85 + Math.random() * 0.9,
        moireCenters: 2 + ri(2),
        plasmaFreq: 0.02 + Math.random() * 0.03,
        polySides: 3 + ri(6),
        kaleidoFolds: 4 + ri(7),

        heroType: sceneClass === 'monument' ? monHero : 8, // 8 = no floating hero!
        meshId: ri(MESHES.length),
        spriteId: ri(6),
        hwSpriteId: ri(HW_SPRITES.length),
        knotP: pick([2, 3, 4, 5]),
        knotQ: pick([2, 3, 5]),
        twisterCols: 1 + ri(2),
        wireOverlay: Math.random() < 0.5,
        heroOffX: layoutMode === 3 ? (Math.random() < 0.5 ? -44 : 44) : 0,

        ov,
        layoutMode,
        feedbackMode,
        renderStyle,
        mirrorMode: (sceneClass === 'spectacle' && layoutMode === 0 && Math.random() < 0.24) ? pick([1, 3]) : 0,
        techTech: false,
        borderMode: sceneClass === 'anchor' ? 0 : ri(4),

        rampBg,
        rampHero,
        rampFx,
      };
    }

    // Mutate cleanly without breaking the strict figure-ground rule!
    mutateRecipe(changes = 1) {
      const r = this.recipe;
      for (let c = 0; c < changes; c++) {
        if (r.sceneClass === 'anchor') {
          r.anchorType = (r.anchorType + 1 + ri(4)) % 5;
          r.rampBg = r.rampHero = ri(RAMPS.length);
        } else if (r.sceneClass === 'monument') {
          const s = pick(['hero', 'palette', 'feedback', 'style']);
          if (s === 'hero') { r.heroType = pick([0,1,2,3,4,5,6,9,10,11,12,13,14,15,17]); r.meshId = ri(MESHES.length); r.hwSpriteId = ri(HW_SPRITES.length); }
          else if (s === 'palette') { r.rampBg = r.rampHero = ri(RAMPS.length); r.rampFx = (r.rampBg + 1) % RAMPS.length; }
          else if (s === 'feedback') { r.feedbackMode = Math.random() < 0.4 ? pick([1, 3]) : 0; }
          else { r.renderStyle = Math.random() < 0.35 ? pick([1, 2, 3]) : 0; }
        } else {
          const s = pick(['bg', 'tex', 'palette', 'layout', 'mirror']);
          if (s === 'bg') { r.bgType = pick([0,1,4,6,7,11,12,13,14,15,16,17,18,21]); }
          else if (s === 'tex') { r.texId = ri(TEX_BANK.length); }
          else if (s === 'palette') { r.rampBg = r.rampHero = ri(RAMPS.length); r.rampFx = (r.rampBg + 1) % RAMPS.length; }
          else if (s === 'layout') { r.layoutMode = Math.random() < 0.35 ? pick([1, 2, 3]) : 0; }
          else { r.mirrorMode = Math.random() < 0.3 ? pick([1, 3]) : 0; }
        }
      }
      this.spinBoost = 1.1;
    }

    triggerBasicWarp(nextClass = 'spectacle') {
      this.basicWarpT = 0.0;
      this.recipe = this.makeRandomRecipe(nextClass);
      this.spinBoost = 1.6;
    }

    randomizeScene(withWipe = true, forceClass = null) {
      if (withWipe && Math.random() < 0.22) {
        this.triggerBasicWarp(forceClass || 'spectacle');
        return;
      }
      if (withWipe) {
        this.prevPix.set(this.pix);
        this.wipeT = 0.0;
        this.wipeMode = ri(5);
      }
      this.recipe = this.makeRandomRecipe(forceClass);
      this.spinBoost = 1.8;
    }

    // Mid-section escalation on Bar 4 of every 8-bar section so visuals NEVER sit static!
    onBarPulse(barInSection) {
      if (barInSection === 4) {
        const r = this.recipe;
        this.spinBoost = 1.4;
        this.viz.sectionPulse = 0.55;
        if (r.sceneClass === 'anchor') {
          // Shift anchor sub-intensity / brief accent ramp change
          r.rampFx = (r.rampFx + 2) % RAMPS.length;
          if (Math.random() < 0.45) r.techTech = true;
        } else if (r.sceneClass === 'monument') {
          // Bring in a clean oscilloscope or swap architectural depth ground on bar 4!
          r.bgType = pick([22, 23, 24, 5]);
          if (!r.ov.scope) r.ov.scope = pick([1, 3]);
          r.rampBg = r.rampHero = (r.rampBg + 1) % RAMPS.length;
        } else {
          // Spectacle bar-4 escalation: toggle split/mirror or swap texture!
          r.texId = ri(TEX_BANK.length);
          if (Math.random() < 0.5) r.mirrorMode = r.mirrorMode ? 0 : pick([1, 3]);
          r.rampBg = r.rampHero = (r.rampBg + 2) % RAMPS.length;
        }
      }
    }

    // Musical Anchor -> Warp -> Spectacle -> Anchor Pacing!
    onJourneyEvent(ev) {
      if (!ev) return;
      if (ev.type === 'basic_warp') {
        this.triggerBasicWarp('spectacle');
      } else if (ev.type === 'metric_shift') {
        // Einstein 3/4 roll warps straight into intense spectacle!
        this.randomizeScene(true, 'spectacle');
        this.recipe.techTech = true;
        this.recipe.mirrorMode = 3;
      } else if (ev.type === 'climax_wipe') {
        this.randomizeScene(true, Math.random() < 0.65 ? 'spectacle' : 'monument');
      } else if (ev.type === 'chapter' || ev.type === 'key_prepare') {
        // Re-anchor cleanly on a bold C64/CRT anchor or monumental single hero!
        this.randomizeScene(true, Math.random() < 0.55 ? 'anchor' : 'monument');
      } else if (ev.intensity != null && ev.intensity < 0.45) {
        this.randomizeScene(true, Math.random() < 0.5 ? 'anchor' : 'monument');
      } else {
        this.mutateRecipe(1);
      }
    }

    addDrag(dx, dy) {
      this.yawVel += dx * 2.2;
      this.pitchVel += dy * 2.2;
    }

    pulseClick() {
      this.spinBoost = 2.0;
      this.viz.sectionPulse = 0.85;
      this.mutateRecipe(1);
    }

    updateAudio(viz, regs, timeBuf) {
      if (viz) this.viz = viz;
      if (regs) this.regs = regs;
      this.timeBuf = timeBuf || null;
    }

    ditherRamp(ramp, v, x, y) {
      const clamped = v < 0 ? 0 : (v > 1 ? 1 : v);
      const scaled = clamped * (ramp.length - 1);
      const lo = scaled | 0;
      const hi = lo + 1 < ramp.length ? lo + 1 : lo;
      const frac = scaled - lo;
      const thresh = (BAYER4[((y & 3) << 2) | (x & 3)] + 0.5) / 16;
      return PAL[frac > thresh ? ramp[hi] : ramp[lo]];
    }

    pset(x, y, col) {
      x |= 0; y |= 0;
      if (x < 0 || x >= SW || y < 0 || y >= SH) return;
      this.pix[(y + BY) * FW + (x + BX)] = col;
    }

    line(x0, y0, x1, y1, col) {
      x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
      let dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
      let dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      for (;;) {
        if (x0 >= 0 && x0 < SW && y0 >= 0 && y0 < SH) this.pix[(y0 + BY) * FW + (x0 + BX)] = col;
        if (x0 === x1 && y0 === y1) break;
        const e2 = err << 1;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
    }

    fillTri(x0, y0, x1, y1, x2, y2, ramp, shade) {
      if (y1 < y0) { [x0, x1] = [x1, x0]; [y0, y1] = [y1, y0]; }
      if (y2 < y0) { [x0, x2] = [x2, x0]; [y0, y2] = [y2, y0]; }
      if (y2 < y1) { [x1, x2] = [x2, x1]; [y1, y2] = [y2, y1]; }
      const minY = Math.max(0, Math.ceil(y0));
      const maxY = Math.min(SH - 1, Math.floor(y2));
      const totalH = Math.max(1e-4, y2 - y0);
      for (let y = minY; y <= maxY; y++) {
        const secondHalf = y > y1 || y1 === y0;
        const segH = secondHalf ? Math.max(1e-4, y2 - y1) : Math.max(1e-4, y1 - y0);
        const alpha = (y - y0) / totalH;
        const beta = secondHalf ? (y - y1) / segH : (y - y0) / segH;
        let ax = x0 + (x2 - x0) * alpha;
        let bx = secondHalf ? x1 + (x2 - x1) * beta : x0 + (x1 - x0) * beta;
        if (ax > bx) { const tmp = ax; ax = bx; bx = tmp; }
        const sx = Math.max(0, Math.ceil(ax));
        const ex = Math.min(SW - 1, Math.floor(bx));
        const rowOff = (y + BY) * FW + BX;
        for (let x = sx; x <= ex; x++) this.pix[rowOff + x] = this.ditherRamp(ramp, shade, x, y);
      }
    }

    // Render any of 6 procedural C64 sprite / bob shapes!
    drawSprite(shapeId, cx, cy, r, ramp) {
      const minX = Math.max(0, Math.floor(cx - r));
      const maxX = Math.min(SW - 1, Math.ceil(cx + r));
      const minY = Math.max(0, Math.floor(cy - r));
      const maxY = Math.min(SH - 1, Math.ceil(cy + r));
      if (shapeId === 4) {
        // Flickering PETSCII/Zalgo 8x8 glyph block sprite!
        const g = GLYPHS[((cx + cy + ((this.time * 18) | 0)) & 31)];
        const col = PAL[ramp[ramp.length - 1]];
        const col2 = PAL[ramp[Math.max(1, ramp.length - 2)]];
        const x0 = (cx - 4) | 0, y0 = (cy - 4) | 0;
        for (let row = 0; row < 8; row++) {
          const bits = g[row];
          for (let b = 0; b < 8; b++) {
            if (bits & (128 >> b)) this.pset(x0 + b, y0 + row, (row & 1) ? col : col2);
          }
        }
        return;
      }
      for (let y = minY; y <= maxY; y++) {
        const dy = (y - cy) / r;
        const rowOff = (y + BY) * FW + BX;
        for (let x = minX; x <= maxX; x++) {
          const dx = (x - cx) / r;
          const d2 = dx * dx + dy * dy;
          if (shapeId === 0) {
            if (d2 > 1) continue;
            const nz = Math.sqrt(1 - d2);
            this.pix[rowOff + x] = this.ditherRamp(ramp, Math.max(0.1, Math.min(1, nz * 0.65 - dx * 0.35 - dy * 0.35 + 0.25)), x, y);
          } else if (shapeId === 1) {
            if (d2 > 1 || d2 < 0.42) continue;
            this.pix[rowOff + x] = this.ditherRamp(ramp, 1 - Math.abs(Math.sqrt(d2) - 0.82) * 3.5, x, y);
          } else if (shapeId === 2) {
            const manh = Math.abs(dx) + Math.abs(dy);
            if (manh > 1) continue;
            this.pix[rowOff + x] = this.ditherRamp(ramp, 1 - manh * 0.75 + (dx < 0 ? 0.15 : -0.1), x, y);
          } else if (shapeId === 3) {
            if (Math.min(Math.abs(dx), Math.abs(dy)) > 0.24 && Math.abs(Math.abs(dx) - Math.abs(dy)) > 0.20) continue;
            if (d2 > 1) continue;
            this.pix[rowOff + x] = this.ditherRamp(ramp, 1 - Math.sqrt(d2) * 0.65, x, y);
          } else {
            if (d2 > 1) continue;
            const ring = Math.sin(Math.sqrt(d2) * 10 - this.time * 6) * 0.4 + 0.6;
            this.pix[rowOff + x] = this.ditherRamp(ramp, ring, x, y);
          }
        }
      }
    }

    clearScreen(colIdx = 0) {
      const c = PAL[colIdx];
      for (let y = 0; y < SH; y++) {
        const off = (y + BY) * FW + BX;
        this.pix.fill(c, off, off + SW);
      }
    }

    // ========================================================================
    // LAYER 1: 11 GENERATIVE BACKDROPS (fed by 16 procedural C64 textures!)
    // ========================================================================
    renderBackdrop() {
      const r = this.recipe;
      const ramp = RAMPS[r.rampBg];
      const ramp2 = RAMPS[r.rampHero];
      const tex = TEX_BANK[r.texId];
      const t = this.time * r.bgSpeed;
      const kick = this.viz.kick;

      switch (r.bgType) {
        case 0: { // Polar / Square / Star Tunnel with any of 16 textures!
          const distLut = r.tunnelShape === 1 ? this.tunSqDist : this.tunDist;
          const spd = t * 14 + kick * 3;
          const tw = t * 8 + this.userYaw * 12 + this.viz.leadBend * 6;
          for (let y = 0; y < SH; y++) {
            const rowOff = (y + BY) * FW + BX;
            const lRow = y * SW;
            for (let x = 0; x < SW; x++) {
              let d = distLut[lRow + x];
              const a = this.tunAng[lRow + x];
              if (r.tunnelShape === 2) d *= (1 + 0.22 * Math.sin(a * Math.PI * 5 + t));
              const u = ((d * 3.2 + spd) | 0) & 63;
              const v = (((a * 32 + tw + Math.sin(d * 0.2 + t) * 4) | 0) & 63);
              const fog = Math.max(0, Math.min(1, 1.35 - d * 0.08));
              this.pix[rowOff + x] = this.ditherRamp(ramp, tex[v * 64 + u] * fog + kick * 0.12, x, y);
            }
          }
          break;
        }
        case 1: { // Rotozoomer with any of 16 textures + sine wave wobble!
          const ang = t * 0.75 + this.userYaw;
          const zoom = (0.75 + Math.sin(t * 1.1) * 0.35 - kick * 0.12) * r.bgScale;
          const ca = Math.cos(ang) * zoom, sa = Math.sin(ang) * zoom;
          for (let y = 0; y < SH; y++) {
            const dy = y - SH * 0.5;
            const rowOff = (y + BY) * FW + BX;
            for (let x = 0; x < SW; x++) {
              const dx = x - SW * 0.5;
              const u = ((dx * ca - dy * sa) | 0) & 63;
              const v = ((dx * sa + dy * ca) | 0) & 63;
              this.pix[rowOff + x] = this.ditherRamp(ramp, tex[v * 64 + u] * 0.82, x, y);
            }
          }
          break;
        }
        case 2: { // Char-mode multi-sine plasma
          const f = r.plasmaFreq;
          for (let y = 0; y < SH; y += 2) {
            const sy1 = Math.sin(y * f * 1.3 + t * 2.1);
            const sy2 = Math.cos(y * f * 0.7 - t * 1.5);
            const r0 = (y + BY) * FW + BX, r1 = (y + 1 + BY) * FW + BX;
            for (let x = 0; x < SW; x += 2) {
              const v = (sy1 + Math.sin(x * f + t * 1.7) + Math.sin((x + y) * f * 0.8 - t * 2.2) + sy2) * 0.125 + 0.5;
              const col = this.ditherRamp(ramp, v * 0.78, x, y);
              this.pix[r0 + x] = this.pix[r0 + x + 1] = this.pix[r1 + x] = this.pix[r1 + x + 1] = col;
            }
          }
          break;
        }
        case 3: { // Multi-center circular interference moiré (2-4 centers!)
          const n = r.moireCenters;
          const cx = new Float32Array(n), cy = new Float32Array(n);
          for (let i = 0; i < n; i++) {
            cx[i] = SW * 0.5 + Math.cos(t * (0.8 + i * 0.3) + i * 1.7) * 86;
            cy[i] = SH * 0.5 + Math.sin(t * (1.1 + i * 0.25) + i * 2.1) * 56;
          }
          for (let y = 0; y < SH; y += 2) {
            const r0 = (y + BY) * FW + BX, r1 = (y + 1 + BY) * FW + BX;
            for (let x = 0; x < SW; x += 2) {
              let sum = 0;
              for (let i = 0; i < n; i++) sum += Math.sin(Math.hypot(x - cx[i], y - cy[i]) * 0.17 - t * 4.0);
              const col = this.ditherRamp(ramp, (sum / n) * 0.45 + 0.45, x, y);
              this.pix[r0 + x] = this.pix[r0 + x + 1] = this.pix[r1 + x] = this.pix[r1 + x + 1] = col;
            }
          }
          break;
        }
        case 4: { // Perspective Infinite Floor + Ceiling with any of 16 textures!
          const horizon = (SH * 0.5 + Math.sin(t * 1.2) * 14) | 0;
          const camZ = t * 24, camX = Math.sin(t * 0.9) * 18 + this.userYaw * 22;
          const tex2 = TEX_BANK[r.texId2];
          for (let y = 0; y < SH; y++) {
            const dy = Math.abs(y - horizon);
            const isFloor = y >= horizon;
            const rowOff = (y + BY) * FW + BX;
            if (dy < 3) {
              this.pix.fill(PAL[dy === 0 ? 1 : ramp[ramp.length - 2]], rowOff, rowOff + SW);
              continue;
            }
            const z = 540.0 / (dy + 2);
            const fog = Math.min(1, dy / (SH * 0.42));
            const curTex = isFloor ? tex : tex2;
            const curRamp = isFloor ? ramp : ramp2;
            for (let x = 0; x < SW; x++) {
              const u = (((x - SW * 0.5) * z * 0.015 + camX) | 0) & 63;
              const v = ((z + camZ) | 0) & 63;
              this.pix[rowOff + x] = this.ditherRamp(curRamp, curTex[v * 64 + u] * fog, x, y);
            }
          }
          break;
        }
        case 5: { // 3D Warp Starfield / Hyperspace Streaks
          this.clearScreen(0);
          const spd = 0.014 + kick * 0.025 + this.viz.energy * 0.018;
          for (let i = 0; i < this.stars.length; i++) {
            const st = this.stars[i];
            const prevZ = st.z;
            st.z -= spd;
            if (st.z <= 0.04) { st.x = (Math.random() - 0.5) * 2.5; st.y = (Math.random() - 0.5) * 1.9; st.z = 1.0; continue; }
            const sx = (st.x / st.z) * 135 + SW * 0.5, sy = (st.y / st.z) * 100 + SH * 0.5;
            const px = (st.x / prevZ) * 135 + SW * 0.5, py = (st.y / prevZ) * 100 + SH * 0.5;
            const br = Math.max(0, Math.min(1, 1.15 - st.z));
            this.line(px, py, sx, sy, PAL[ramp[Math.min(ramp.length - 1, Math.floor(br * ramp.length))]]);
          }
          break;
        }
        case 6: { // Wireframe Cyber-Terrain Flythrough + Striped Raster Sun
          const horizon = 82;
          for (let y = 0; y < SH; y++) {
            const off = (y + BY) * FW + BX;
            if (y < horizon) {
              for (let x = 0; x < SW; x++) this.pix[off + x] = this.ditherRamp(ramp, (y / horizon) * 0.45, x, y);
            } else this.pix.fill(PAL[0], off, off + SW);
          }
          const sunX = SW * 0.5 + Math.sin(t * 0.4) * 32, sunY = horizon - 8, sunR = 38 + kick * 6;
          const sunRamp = RAMPS[1];
          for (let y = Math.max(0, (sunY - sunR) | 0); y < horizon; y++) {
            if (y > sunY - 4 && (((y + ((t * 14) | 0)) & 5) === 0)) continue;
            const dxM = Math.sqrt(Math.max(0, sunR * sunR - (y - sunY) * (y - sunY)));
            const col = PAL[sunRamp[Math.min(sunRamp.length - 1, Math.floor((1 - (y - (sunY - sunR)) / (sunR * 1.4)) * sunRamp.length))]];
            const off = (y + BY) * FW + BX;
            this.pix.fill(col, off + Math.max(0, (sunX - dxM) | 0), off + Math.min(SW - 1, (sunX + dxM) | 0) + 1);
          }
          const cols = 18, rows = 15, flyZ = t * 5.0, steer = Math.sin(t * 0.5) * 2.0 + this.userYaw * 2.2;
          const px = new Float32Array(cols), py = new Float32Array(cols);
          for (let row = rows - 1; row >= 0; row--) {
            const z = 1.6 + row * 0.72 - (flyZ % 0.72);
            const wz = Math.floor(flyZ / 0.72) * 0.72 + row * 0.72;
            const persp = 122 / z;
            const dCol = PAL[ramp[Math.min(ramp.length - 1, Math.max(1, ramp.length - 1 - (row >> 2)))]];
            for (let c = 0; c < cols; c++) {
              const wx = (c - (cols - 1) * 0.5) * 1.0 + steer;
              const valley = Math.min(1.6, Math.abs(wx - steer) * 0.34);
              const h = (Math.sin(wx * 0.85 + wz * 0.45) * 0.65 + Math.cos(wx * 0.42 - wz * 0.7) * 0.55) * valley + valley * (0.6 + this.viz.leadPitch * 0.35);
              const sx = SW * 0.5 + (wx - steer) * persp * 0.9, sy = horizon + (1.45 - h) * persp * 0.52;
              if (c > 0) this.line(px[c - 1], py[c - 1], sx, sy, dCol);
              if (row < rows - 1) this.line(px[c], py[c], sx, sy, dCol);
              px[c] = sx; py[c] = sy;
            }
          }
          break;
        }
        case 7: { // Liquid C64 Metaballs
          const bx = new Float32Array(6), by = new Float32Array(6), br = new Float32Array(6);
          for (let i = 0; i < 6; i++) {
            const a = t * (0.85 + i * 0.22) + i * 1.15 + this.userYaw;
            bx[i] = SW * 0.5 + Math.cos(a * 1.1) * (88 + (i & 1) * 26);
            by[i] = SH * 0.5 + Math.sin(a * 1.35 + i) * (54 + this.viz.leadPitch * 16);
            br[i] = 390 + (i === 0 ? kick * 340 : this.viz.leadGate * 200);
          }
          for (let y = 0; y < SH; y += 2) {
            const r0 = (y + BY) * FW + BX, r1 = (y + 1 + BY) * FW + BX;
            for (let x = 0; x < SW; x += 2) {
              let sum = 0;
              for (let i = 0; i < 6; i++) sum += br[i] / ((x - bx[i]) * (x - bx[i]) + (y - by[i]) * (y - by[i]) + 22);
              const col = this.ditherRamp(ramp, Math.min(1, Math.max(0, (sum - 0.55) * 0.62)), x, y);
              this.pix[r0 + x] = this.pix[r0 + x + 1] = this.pix[r1 + x] = this.pix[r1 + x + 1] = col;
            }
          }
          break;
        }
        case 8: { // Bitwise XOR / Sierpinski Fractal Zoomer
          const z = 0.65 + Math.sin(t * 0.7) * 0.35;
          const ox = t * 28, oy = t * 19;
          for (let y = 0; y < SH; y += 2) {
            const r0 = (y + BY) * FW + BX, r1 = (y + 1 + BY) * FW + BX;
            const wy = ((y - SH * 0.5) * z + oy) | 0;
            for (let x = 0; x < SW; x += 2) {
              const wx = ((x - SW * 0.5) * z + ox) | 0;
              const v = (((wx ^ wy) & 63) / 63) * ((((wx & wy) & 15) === 0) ? 1.0 : 0.58);
              const col = this.ditherRamp(ramp, v, x, y);
              this.pix[r0 + x] = this.pix[r0 + x + 1] = this.pix[r1 + x] = this.pix[r1 + x + 1] = col;
            }
          }
          break;
        }
        case 9: { // Hyperbolic Flowing Wave Interference
          for (let y = 0; y < SH; y += 2) {
            const dy = (y - SH * 0.5) * 0.04;
            const r0 = (y + BY) * FW + BX, r1 = (y + 1 + BY) * FW + BX;
            for (let x = 0; x < SW; x += 2) {
              const dx = (x - SW * 0.5) * 0.04;
              const v = Math.sin(dx * dy * 1.4 + t * 2.8) * 0.35 + Math.cos(Math.hypot(dx, dy) * 2.5 - t * 3.2) * 0.35 + 0.45;
              const col = this.ditherRamp(ramp, v, x, y);
              this.pix[r0 + x] = this.pix[r0 + x + 1] = this.pix[r1 + x] = this.pix[r1 + x + 1] = col;
            }
          }
          break;
        }
        case 10: { // Corrupted C64 PETSCII / Zalgo Char-RAM Matrix!
          this.clearScreen(0);
          const scroll = (t * 8) | 0;
          for (let cy = 0; cy < 25; cy++) {
            for (let cx = 0; cx < 40; cx++) {
              const h = (cx * 13 + (cy + scroll) * 7 + ((this.regs[(cx + cy) % 25] >> 3))) & 31;
              const g = GLYPHS[h];
              const bright = ((cx ^ (cy + scroll)) & 7) / 7;
              const col = PAL[ramp[Math.min(ramp.length - 1, 1 + Math.floor(bright * (ramp.length - 2)))]];
              const x0 = cx * 8, y0 = cy * 8;
              for (let row = 0; row < 8; row++) {
                const bits = g[row];
                if (!bits) continue;
                const off = (y0 + row + BY) * FW + BX + x0;
                for (let b = 0; b < 8; b++) if (bits & (128 >> b)) this.pix[off + b] = col;
              }
            }
          }
          break;
        }
        case 11: { // Classic Demoscene Cellular Fire Effect!
          const w = this.simW, h = this.simH, fb = this.fireBuf;
          const fuel = 0.65 + kick * 0.45 + this.viz.leadGate * 0.25;
          for (let x = 0; x < w; x++) {
            fb[(h - 1) * w + x] = Math.random() < 0.68 ? Math.min(1, fuel * (0.6 + Math.random() * 0.6)) : 0.15;
          }
          for (let y = 0; y < h - 1; y++) {
            const rOff = y * w, nOff = (y + 1) * w;
            const p0 = (y * 2 + BY) * FW + BX, p1 = (y * 2 + 1 + BY) * FW + BX;
            for (let x = 0; x < w; x++) {
              const xl = x > 0 ? x - 1 : w - 1, xr = x + 1 < w ? x + 1 : 0;
              const avg = (fb[nOff + xl] + fb[nOff + x] + fb[nOff + xr] + fb[Math.min(h - 1, y + 2) * w + x]) * 0.244;
              const v = avg > 0.01 ? avg - 0.008 : 0;
              fb[rOff + x] = v;
              const col = this.ditherRamp(ramp, v, x * 2, y * 2);
              this.pix[p0 + x * 2] = this.pix[p0 + x * 2 + 1] = this.pix[p1 + x * 2] = this.pix[p1 + x * 2 + 1] = col;
            }
          }
          break;
        }
        case 12: { // 2D Wave-Equation Water Ripples refracting source texture!
          const w = this.simW, h = this.simH;
          if (kick > 0.45 || this.viz.snare > 0.45 || Math.random() < 0.14) {
            const rx = 4 + ri(w - 8), ry = 4 + ri(h - 8);
            this.ripA[ry * w + rx] = 2.6;
          }
          const a = this.ripA, b = this.ripB;
          for (let y = 1; y < h - 1; y++) {
            const row = y * w;
            const p0 = (y * 2 + BY) * FW + BX, p1 = (y * 2 + 1 + BY) * FW + BX;
            for (let x = 1; x < w - 1; x++) {
              const nv = ((a[row + x - 1] + a[row + x + 1] + a[row - w + x] + a[row + w + x]) * 0.5 - b[row + x]) * 0.965;
              b[row + x] = nv;
              const dx = (a[row + x + 1] - a[row + x - 1]) * 18;
              const dy = (a[row + w + x] - a[row - w + x]) * 18;
              const u = ((x + dx + t * 6) | 0) & 63, v = ((y + dy) | 0) & 63;
              const shade = Math.min(1, Math.max(0, tex[v * 64 + u] * 0.8 + nv * 0.45));
              const col = this.ditherRamp(ramp, shade, x * 2, y * 2);
              this.pix[p0 + x * 2] = this.pix[p0 + x * 2 + 1] = this.pix[p1 + x * 2] = this.pix[p1 + x * 2 + 1] = col;
            }
          }
          this.ripA = b; this.ripB = a;
          break;
        }
        case 13: { // Real-Time Animated Julia Set Fractal!
          const cr = -0.74 + Math.cos(t * 0.55) * 0.18 + this.viz.leadPitch * 0.08;
          const ci = 0.18 + Math.sin(t * 0.65) * 0.22;
          const zoom = 1.45 - Math.sin(t * 0.4) * 0.45 - kick * 0.08;
          for (let y = 0; y < SH; y += 2) {
            const zy0 = ((y - SH * 0.5) / (SH * 0.5)) * zoom;
            const r0 = (y + BY) * FW + BX, r1 = (y + 1 + BY) * FW + BX;
            for (let x = 0; x < SW; x += 2) {
              let zx = ((x - SW * 0.5) / (SH * 0.5)) * zoom, zy = zy0;
              let it = 0;
              while (it < 16 && zx * zx + zy * zy < 4.0) {
                const nx = zx * zx - zy * zy + cr;
                zy = 2 * zx * zy + ci;
                zx = nx;
                it++;
              }
              const col = this.ditherRamp(ramp, it === 16 ? 0.06 : (it / 16), x, y);
              this.pix[r0 + x] = this.pix[r0 + x + 1] = this.pix[r1 + x] = this.pix[r1 + x + 1] = col;
            }
          }
          break;
        }
        case 14: { // Voxel Space Canyon Flythrough (Comanche-style column raymarch!)
          for (let y = 0; y < SH; y++) {
            const off = (y + BY) * FW + BX;
            const col = y < 64 ? this.ditherRamp(ramp2, (y / 64) * 0.55, 0, y) : PAL[0];
            this.pix.fill(col, off, off + SW);
          }
          const camX = t * 14 + Math.sin(t * 0.5) * 20;
          const camY = t * 22;
          const camAng = Math.sin(t * 0.45) * 0.55 + this.userYaw * 0.7;
          const camH = 1.15 + this.viz.leadPitch * 0.35;
          const vm = this.voxMap;
          for (let x = 0; x < SW; x += 2) {
            const rayA = camAng + ((x - SW * 0.5) / SW) * 1.05;
            const dx = Math.cos(rayA), dy = Math.sin(rayA);
            let maxY = SH;
            for (let d = 2; d < 64; d += 1.4) {
              const mx = ((camX + dx * d) | 0) & 127;
              const my = ((camY + dy * d) | 0) & 127;
              const hVal = vm[my * 128 + mx];
              const sy = Math.floor(((camH - hVal) / d) * 150 + 54);
              if (sy < maxY) {
                const yStart = Math.max(0, sy);
                const fog = Math.max(0.12, 1 - d / 68);
                const shade = Math.min(1, hVal * 0.85 * fog + 0.12);
                for (let y = yStart; y < maxY; y++) {
                  const col = this.ditherRamp(ramp, shade, x, y);
                  const off = (y + BY) * FW + BX + x;
                  this.pix[off] = this.pix[off + 1] = col;
                }
                maxY = yStart;
                if (maxY <= 0) break;
              }
            }
          }
          break;
        }
        case 15: { // Zooming Concentric Rotating Polygons Tunnel!
          const sides = r.polySides;
          const angOff = t * 0.85 + this.userYaw;
          for (let y = 0; y < SH; y += 2) {
            const dy = y - SH * 0.5;
            const r0 = (y + BY) * FW + BX, r1 = (y + 1 + BY) * FW + BX;
            for (let x = 0; x < SW; x += 2) {
              const dx = x - SW * 0.5;
              const a = Math.atan2(dy, dx) + angOff;
              const sector = (Math.PI * 2) / sides;
              const fa = ((a % sector) + sector) % sector - sector * 0.5;
              const dist = Math.hypot(dx, dy) * Math.cos(fa);
              const wave = Math.sin(dist * 0.16 - t * 6.5) * 0.5 + 0.5;
              const band = (((dist * 0.09 - t * 2.5) | 0) & 1) ? 0.92 : 0.25;
              const col = this.ditherRamp(ramp, wave * 0.55 + band * 0.45 + kick * 0.1, x, y);
              this.pix[r0 + x] = this.pix[r0 + x + 1] = this.pix[r1 + x] = this.pix[r1 + x + 1] = col;
            }
          }
          break;
        }
        case 16: { // 5-Layer Parallax Copper Raster Hills!
          for (let y = 0; y < SH; y++) {
            const off = (y + BY) * FW + BX;
            const skyV = Math.min(1, (y / SH) * 0.72 + kick * 0.08);
            const col = this.ditherRamp(ramp2, skyV, 0, y);
            this.pix.fill(col, off, off + SW);
          }
          for (let layer = 0; layer < 5; layer++) {
            const base = 76 + layer * 24;
            const spd = t * (16 + layer * 18);
            const amp = 14 + layer * 4 + this.viz.leadGate * 6;
            const shade = 0.20 + layer * 0.18;
            for (let x = 0; x < SW; x++) {
              const h = base + Math.sin((x + spd) * (0.014 + layer * 0.005)) * amp + Math.cos((x - spd * 0.5) * 0.031 + layer) * (amp * 0.4);
              const y0 = Math.max(0, Math.min(SH - 1, h | 0));
              for (let y = y0; y < SH; y++) {
                const col = y === y0 ? PAL[1] : this.ditherRamp(ramp, shade, x, y);
                this.pix[(y + BY) * FW + BX + x] = col;
              }
            }
          }
          break;
        }
        case 17: { // Animated Voronoi / Stained-Glass Crystal Field!
          const N = 8;
          const vx = new Float32Array(N), vy = new Float32Array(N);
          for (let i = 0; i < N; i++) {
            vx[i] = SW * 0.5 + Math.cos(t * (0.6 + i * 0.19) + i * 1.7) * (105 + (i & 1) * 28);
            vy[i] = SH * 0.5 + Math.sin(t * (0.8 + i * 0.17) + i * 2.3) * (66 + (i & 1) * 18);
          }
          for (let y = 0; y < SH; y += 2) {
            const r0 = (y + BY) * FW + BX, r1 = (y + 1 + BY) * FW + BX;
            for (let x = 0; x < SW; x += 2) {
              let d1 = 1e9, d2 = 1e9;
              for (let i = 0; i < N; i++) {
                const dd = (x - vx[i]) * (x - vx[i]) + (y - vy[i]) * (y - vy[i]);
                if (dd < d1) { d2 = d1; d1 = dd; }
                else if (dd < d2) d2 = dd;
              }
              const edge = Math.min(1, (Math.sqrt(d2) - Math.sqrt(d1)) * 0.045);
              const col = this.ditherRamp(ramp, (1 - edge) * 0.92 + kick * 0.12, x, y);
              this.pix[r0 + x] = this.pix[r0 + x + 1] = this.pix[r1 + x] = this.pix[r1 + x + 1] = col;
            }
          }
          break;
        }
        case 18: { // Polar Kaleidoscope Flower Warp (folds any of 16 textures!)
          const folds = r.kaleidoFolds;
          const sector = (Math.PI * 2) / folds;
          const rot = t * 0.7 + this.userYaw;
          for (let y = 0; y < SH; y += 2) {
            const dy = y - SH * 0.5;
            const r0 = (y + BY) * FW + BX, r1 = (y + 1 + BY) * FW + BX;
            for (let x = 0; x < SW; x += 2) {
              const dx = x - SW * 0.5;
              const rad = Math.hypot(dx, dy);
              let a = Math.atan2(dy, dx) + rot;
              a = ((a % sector) + sector) % sector;
              if (a > sector * 0.5) a = sector - a;
              const u = ((Math.cos(a) * rad * 0.55 + t * 18) | 0) & 63;
              const v = ((Math.sin(a) * rad * 0.55 + t * 14) | 0) & 63;
              const col = this.ditherRamp(ramp, tex[v * 64 + u] * 0.9 + kick * 0.1, x, y);
              this.pix[r0 + x] = this.pix[r0 + x + 1] = this.pix[r1 + x] = this.pix[r1 + x + 1] = col;
            }
          }
          break;
        }
        case 19: { // Cyclic Cellular Automaton Reaction Spirals (80x50 -> 4x4 crisp cells!)
          const cw = this.caW, ch = this.caH, caA = this.caA, caB = this.caB;
          if (kick > 0.6) {
            const sx = 2 + ri(cw - 4), sy = 2 + ri(ch - 4);
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) caA[(sy + dy) * cw + (sx + dx)] = ri(8);
          }
          for (let y = 0; y < ch; y++) {
            const ym = y > 0 ? y - 1 : ch - 1, yp = y + 1 < ch ? y + 1 : 0;
            for (let x = 0; x < cw; x++) {
              const xm = x > 0 ? x - 1 : cw - 1, xp = x + 1 < cw ? x + 1 : 0;
              const cur = caA[y * cw + x];
              const nxt = (cur + 1) & 7;
              const hit = (caA[ym * cw + x] === nxt || caA[yp * cw + x] === nxt || caA[y * cw + xm] === nxt || caA[y * cw + xp] === nxt);
              const val = hit ? nxt : cur;
              caB[y * cw + x] = val;
              const col = PAL[ramp[Math.min(ramp.length - 1, Math.floor((val / 7) * (ramp.length - 1)))]];
              for (let py = 0; py < 4; py++) {
                const off = (y * 4 + py + BY) * FW + BX + x * 4;
                this.pix[off] = this.pix[off + 1] = this.pix[off + 2] = this.pix[off + 3] = col;
              }
            }
          }
          this.caA = caB; this.caB = caA;
          break;
        }
        case 20: { // C64 BASIC V2 Blue Screen with Rapidly Scrolling Live JS!
          this.drawBasicCodeScreen(PAL[6], PAL[14], 68);
          break;
        }
        case 22: { // Architectural Depth Ground A: Perspective Horizon Grid + Deep Starfield!
          this.clearScreen(0);
          const horizon = 128;
          const dim = PAL[ramp[1]], mid = PAL[ramp[Math.min(ramp.length - 1, 2)]];
          // Twinkling deep sky stars
          for (let i = 0; i < 90; i++) {
            const st = this.stars[i];
            const sx = ((st.x * 160 + SW * 0.5 + t * 8 * st.z) % SW + SW) % SW;
            const sy = ((st.y * 64 + horizon * 0.5) % horizon + horizon) % horizon;
            this.pset(sx, sy, (i & 3) === 0 ? PAL[1] : mid);
          }
          // Glowing horizon line
          const hOff = (horizon + BY) * FW + BX;
          this.pix.fill(mid, hOff, hOff + SW);
          // Scrolling perspective grid below horizon
          for (let row = 0; row < SH - horizon; row++) {
            const z = 14.0 / (row + 3);
            const y = horizon + row;
            if (((z + t * 4.2) % 1.0) < 0.14) {
              const rOff = (y + BY) * FW + BX;
              this.pix.fill(row > 28 ? mid : dim, rOff, rOff + SW);
            }
          }
          for (let gx = -9; gx <= 9; gx++) {
            const sway = Math.sin(t * 0.6) * 24 + this.userYaw * 30;
            this.line(SW * 0.5 + gx * 6, horizon, SW * 0.5 + gx * 38 + sway, SH - 1, dim);
          }
          break;
        }
        case 23: { // Architectural Depth Ground B: Receding 3D Perspective Tunnel Rings!
          this.clearScreen(0);
          const dim = PAL[ramp[1]], mid = PAL[ramp[Math.min(ramp.length - 1, 2)]];
          const sides = 6 + (r.polySides % 3);
          for (let k = 0; k < 9; k++) {
            const prog = ((k / 9) + (t * 0.38)) % 1.0;
            const rad = 14 + prog * prog * 175 + kick * 8;
            const rot = t * 0.35 + prog * 0.5;
            const col = prog > 0.65 ? mid : dim;
            let lx = 0, ly = 0;
            for (let i = 0; i <= sides; i++) {
              const a = (i / sides) * Math.PI * 2 + rot;
              const sx = SW * 0.5 + Math.cos(a) * rad, sy = SH * 0.5 + Math.sin(a) * rad * 0.72;
              if (i > 0) this.line(lx, ly, sx, sy, col);
              lx = sx; ly = sy;
            }
          }
          break;
        }
        case 24: { // Architectural Depth Ground C: Parallax C64 Cyber Skyline + Stars!
          this.clearScreen(0);
          const dim = PAL[ramp[1]], mid = PAL[ramp[Math.min(ramp.length - 1, 2)]];
          for (let i = 0; i < 70; i++) {
            const st = this.stars[i];
            const sx = ((st.x * 160 + SW * 0.5) % SW + SW) % SW;
            const sy = ((st.y * 70 + 55) % 115 + 115) % 115;
            this.pset(sx, sy, (i & 3) === 0 ? mid : dim);
          }
          // 2 Parallax Scrolling Brutalist City Skyline Silhouettes
          for (let layer = 0; layer < 2; layer++) {
            const spd = (t * (18 + layer * 22)) | 0;
            const bw = layer === 0 ? 18 : 26;
            const col = layer === 0 ? dim : mid;
            for (let x = 0; x < SW; x++) {
              const bIdx = Math.floor((x + spd) / bw);
              const bh = 28 + (((bIdx * 37 + layer * 19) & 31) * (layer === 0 ? 1.4 : 1.9));
              const topY = Math.max(80, (SH - bh) | 0);
              this.pset(x, topY, col);
              if (((x + spd) % bw) === 0) {
                for (let y = topY; y < SH; y += 2) this.pset(x, y, col);
              }
              // Lit C64 building windows
              if (layer === 1 && ((x + spd) % bw) > 3 && ((x + spd) % bw) < bw - 3 && (((x + spd) & 3) === 0)) {
                for (let y = topY + 6; y < SH - 4; y += 8) {
                  if (((bIdx * 13 + y) & 3) === 0) this.pset(x, y, dim);
                }
              }
            }
          }
          break;
        }
        default: { // Rutt-Etra / Joy Division Audio-Reactive Scanline Terrain!
          this.clearScreen(0);
          const rows = 22;
          const tb = this.timeBuf;
          for (let rIdx = 0; rIdx < rows; rIdx++) {
            const baseY = 24 + rIdx * 7.8;
            const col = PAL[ramp[Math.min(ramp.length - 1, 1 + ((rIdx * 2) % (ramp.length - 1)))]];
            let lx = 0, ly = baseY;
            for (let x = 0; x < SW; x += 4) {
              const centerEnv = Math.exp(-Math.pow((x - SW * 0.5) / 92, 2));
              const wave = Math.sin(x * 0.045 + t * 2.8 + rIdx * 0.55) * 10
                         + Math.cos(x * 0.09 - t * 3.5 + rIdx * 0.9) * 6;
              const aud = tb ? ((tb[((x + rIdx * 11) % tb.length)] - 128) / 128) * 26 : 0;
              const y = Math.max(4, Math.min(SH - 4, baseY - Math.abs(wave + aud) * centerEnv - kick * 8 * centerEnv));
              // Occlude lines behind this ridge for crisp 3D Rutt-Etra depth!
              for (let fy = (y | 0) + 1; fy < Math.min(SH, (baseY + 8) | 0); fy++) {
                const off = (fy + BY) * FW + BX + x;
                this.pix[off] = this.pix[off + 1] = this.pix[off + 2] = this.pix[off + 3] = PAL[0];
              }
              if (x > 0) this.line(lx, ly, x, y, col);
              lx = x; ly = y;
            }
          }
          break;
        }
      }
    }

    // Render actual live JS source code + runtime telemetry on C64 BASIC blue screen!
    drawBasicCodeScreen(bgCol, fgCol, scrollSpeed = 85, xMin = 4, xMax = SW - 4, yMin = 4, yMax = SH - 4) {
      for (let y = yMin; y < yMax; y++) {
        const off = (y + BY) * FW + BX;
        this.pix.fill(bgCol, off + xMin, off + xMax);
      }
      const lines = this.liveCodeLines;
      const lineH = 9;
      const scrollPx = (this.time * scrollSpeed) | 0;
      const firstLine = Math.floor(scrollPx / lineH);
      const fracY = scrollPx % lineH;
      const totalLines = Math.ceil((yMax - yMin) / lineH) + 2;

      for (let i = 0; i < totalLines; i++) {
        const idx = (firstLine + i) % lines.length;
        let lineStr = lines[idx];
        // Inject live runtime JS telemetry every 8th line!
        if ((firstLine + i) % 8 === 0 && this.liveTelemetry) {
          const lt = this.liveTelemetry;
          lineStr = `BPM=${lt.bpm} STATE=${lt.state} BG=${this.recipe.bgType} H=${this.recipe.heroType} CUT=${lt.cut}`;
        }
        const gy = yMin + i * lineH - fracY;
        if (gy < yMin - 7 || gy >= yMax) continue;
        for (let c = 0; c < lineStr.length; c++) {
          const gx = xMin + 4 + c * 6;
          if (gx + 5 >= xMax) break;
          const glyph = CODE_FONT[lineStr[c]] || CODE_FONT[' '];
          for (let row = 0; row < 7; row++) {
            const py = gy + row;
            if (py < yMin || py >= yMax) continue;
            const bits = glyph[row];
            if (!bits) continue;
            const off = (py + BY) * FW + BX + gx;
            for (let b = 0; b < 5; b++) if (bits & (16 >> b)) this.pix[off + b] = fgCol;
          }
        }
      }
      if (((this.time * 4) | 0) & 1) {
        const cy = Math.max(yMin, yMax - 12);
        for (let dy = 0; dy < 7; dy++) {
          const off = (cy + dy + BY) * FW + BX + xMin + 4;
          this.pix.fill(fgCol, off, off + 6);
        }
      }
    }

    // Helper: draw crisp 5x7 string (supports bold double-strike!)
    drawStr(str, x0, y0, col, bold = false) {
      const s = str.toUpperCase();
      for (let i = 0; i < s.length; i++) {
        const g = CODE_FONT[s[i]] || CODE_FONT[' '];
        const gx = x0 + i * 6;
        for (let row = 0; row < 7; row++) {
          const bits = g[row];
          if (!bits) continue;
          for (let b = 0; b < 5; b++) {
            if (bits & (16 >> b)) {
              this.pset(gx + b, y0 + row, col);
              if (bold) this.pset(gx + b + 1, y0 + row, col);
            }
          }
        }
      }
    }

    // ========================================================================
    // 5 BOLD, KINETIC, RICHLY ALIVE C64/CRT ANCHORS (Zero static dullness!)
    // ========================================================================
    renderAnchor() {
      const r = this.recipe;
      const t = this.time;
      const kick = this.viz.kick;
      const snare = this.viz.snare;
      const ramp = RAMPS[r.rampBg];

      if (r.anchorType === 0) {
        // ANCHOR 0: Live Running JS Blue Screen + Live SID Waveform/Register Dock!
        this.drawBasicCodeScreen(PAL[6], PAL[14], 78, 4, SW - 4, 4, 152);
        // Kick-reactive highlighted scanline bar behind active code
        const hiY = 12 + (((t * 50) | 0) % 130);
        if (kick > 0.4) {
          const hOff = (hiY + BY) * FW + BX;
          for (let x = 4; x < SW - 4; x++) {
            if (this.pix[hOff + x] === PAL[6]) this.pix[hOff + x] = PAL[0];
          }
        }
        // Crisp Light-Blue Horizontal Divider + Live Bottom SID Scope & Register Strip!
        const sepOff = (154 + BY) * FW + BX;
        this.pix.fill(PAL[14], sepOff, sepOff + SW);
        for (let y = 156; y < SH; y++) {
          const off = (y + BY) * FW + BX;
          this.pix.fill(PAL[6], off, off + SW);
        }
        // Left half of dock: live SID oscilloscope in white/light-blue
        if (this.timeBuf) {
          const len = this.timeBuf.length;
          let py = 178;
          for (let x = 6; x < 164; x++) {
            const v = (this.timeBuf[((x - 6) * len / 158) | 0] - 128) / 128;
            const y = Math.max(158, Math.min(196, (178 + v * 20) | 0));
            if (x > 6) this.line(x - 1, py, x, y, PAL[1]);
            py = y;
          }
        }
        // Right half of dock: live 25-byte $D400-$D418 bar graph
        for (let i = 0; i < 25; i++) {
          const h = Math.max(2, ((this.regs[i] / 255) * 34) | 0);
          const x0 = 172 + i * 5;
          for (let dy = 0; dy < h; dy++) {
            const y = 196 - dy;
            const off = (y + BY) * FW + BX + x0;
            this.pix.fill(dy === h - 1 ? PAL[1] : PAL[14], off, off + 3);
          }
        }
      } else if (r.anchorType === 1) {
        // ANCHOR 1: Live SID $D400-$D418 Hex & Bit Monitor + Giant Bottom Spectrum Analyzer!
        this.clearScreen(0);
        const hi = PAL[1], mid = PAL[ramp[Math.max(1, ramp.length - 2)]], dim = PAL[11];
        for (let i = 0; i < 25; i++) {
          const colIdx = i % 5, rowIdx = (i / 5) | 0;
          const x = 14 + colIdx * 60, y = 8 + rowIdx * 26;
          const v = this.regs[i];
          const addr = `$D4${i.toString(16).toUpperCase().padStart(2, '0')}`;
          const hex = v.toString(16).toUpperCase().padStart(2, '0');
          this.drawStr(addr, x, y, dim, false);
          this.drawStr(hex, x + 32, y, v > 128 ? hi : mid, v > 140);
          for (let b = 0; b < 8; b++) {
            const on = (v & (128 >> b)) !== 0;
            const bx = x + b * 6, by = y + 10;
            for (let dy = 0; dy < 5; dy++) {
              const off = (by + dy + BY) * FW + BX + bx;
              this.pix.fill(on ? (b < 2 ? hi : mid) : PAL[0], off, off + 4);
            }
          }
        }
        // Crisp separator + giant live oscilloscope & kick-pulsing VU strip at bottom!
        const sepOff = (142 + BY) * FW + BX;
        this.pix.fill(mid, sepOff, sepOff + SW);
        if (this.timeBuf) {
          const len = this.timeBuf.length;
          let py = 170;
          for (let x = 8; x < SW - 8; x++) {
            const v = (this.timeBuf[((x - 8) * len / (SW - 16)) | 0] - 128) / 128;
            const y = Math.max(146, Math.min(196, (170 + v * 26) | 0));
            if (x > 8) this.line(x - 1, py, x, y, hi);
            py = y;
          }
        }
      } else if (r.anchorType === 2) {
        // ANCHOR 2: Living, Glitching C64 Broadcast Test Card (SMPTE / Philips PM5544!)
        const barCols = [1, 7, 3, 5, 4, 2, 6, 0];
        const bw = SW / 8;
        const shiftCol = ((t * 0.6) | 0);
        for (let y = 0; y < 142; y++) {
          const off = (y + BY) * FW + BX;
          // Subtle VHS/PAL raster jitter on snares
          const jitter = snare > 0.45 ? (((Math.sin(y * 0.4 + t * 40) * 14) | 0)) : 0;
          for (let b = 0; b < 8; b++) {
            const c = PAL[barCols[(b + (kick > 0.65 ? 1 : 0)) & 7]];
            const sx = Math.max(0, ((b * bw + jitter) | 0));
            const ex = Math.min(SW, (((b + 1) * bw + jitter) | 0));
            if (ex > sx) this.pix.fill(c, off + sx, off + ex);
          }
        }
        // Animated high-frequency checker calibration band + grayscale steps
        const greyCols = [0, 11, 12, 15, 1, 6, 14, 3];
        for (let y = 142; y < SH; y++) {
          const off = (y + BY) * FW + BX;
          if (y >= 142 && y < 158) {
            for (let x = 0; x < SW; x++) {
              const freq = (x >> 5) + 1;
              this.pix[off + x] = PAL[(((x + ((t * 36) | 0)) >> (4 - Math.min(3, freq >> 1))) & 1) ? 1 : 0];
            }
          } else {
            for (let b = 0; b < 8; b++) {
              this.pix.fill(PAL[greyCols[(b + shiftCol) & 7]], off + ((b * bw) | 0), off + (((b + 1) * bw) | 0));
            }
          }
        }
        // Center pulsing Philips target circle with dark inner CRT + live SID waveform!
        const rad = 52 + kick * 12;
        const r2 = rad * rad;
        for (let dy = -Math.ceil(rad); dy <= Math.ceil(rad); dy++) {
          const y = (SH * 0.5 + dy) | 0;
          if (y < 0 || y >= SH) continue;
          const dxM = Math.sqrt(Math.max(0, r2 - dy * dy)) | 0;
          const off = (y + BY) * FW + BX;
          // Dark inner calibration scope window
          this.pix.fill(PAL[0], off + Math.max(0, 160 - dxM), off + Math.min(SW, 160 + dxM));
          this.pset(160 - dxM, y, PAL[1]);
          this.pset(160 + dxM, y, PAL[1]);
        }
        // Rotating calibration cross + live SID oscilloscope INSIDE the test card circle!
        const a0 = t * 1.4;
        this.line(160 - Math.cos(a0) * rad, 100 - Math.sin(a0) * rad, 160 + Math.cos(a0) * rad, 100 + Math.sin(a0) * rad, PAL[11]);
        this.line(160 + Math.sin(a0) * rad, 100 - Math.cos(a0) * rad, 160 - Math.sin(a0) * rad, 100 + Math.cos(a0) * rad, PAL[11]);
        if (this.timeBuf) {
          const len = this.timeBuf.length;
          let py = 100;
          const span = (rad * 1.8) | 0;
          for (let i = 0; i < span; i++) {
            const x = 160 - (span >> 1) + i;
            const v = (this.timeBuf[(i * len / span) | 0] - 128) / 128;
            const y = (100 + v * (rad * 0.72)) | 0;
            if (i > 0) this.line(x - 1, py, x, y, PAL[3]);
            py = y;
          }
        }
      } else if (r.anchorType === 3) {
        // ANCHOR 3: Full C64 Vector Radar Command Deck + 3D Wireframe Target + Dual Scope!
        this.clearScreen(0);
        const dim = PAL[ramp[1]], bright = PAL[1], accent = PAL[ramp[ramp.length - 2]];
        // Animated scrolling coordinate grid
        const gxOff = ((t * 12) | 0) % 24;
        for (let x = gxOff; x < SW; x += 24) for (let y = 0; y < SH; y += 4) this.pset(x, y, dim);
        for (let y = gxOff; y < SH; y += 24) for (let x = 0; x < SW; x += 4) this.pset(x, y, dim);
        // Concentric radar rings + sweeping phosphor wedge!
        for (let ring = 24; ring <= 88; ring += 21) {
          let lx = 0, ly = 0;
          for (let i = 0; i <= 40; i++) {
            const a = (i / 40) * Math.PI * 2;
            const sx = 160 + Math.cos(a) * ring, sy = 100 + Math.sin(a) * ring;
            if (i > 0) this.line(lx, ly, sx, sy, ring === 87 ? accent : dim);
            lx = sx; ly = sy;
          }
        }
        // Trailing phosphor radar sweep lines
        for (let trail = 0; trail < 8; trail++) {
          const sa = t * 2.6 - trail * 0.06;
          this.line(160, 100, 160 + Math.cos(sa) * 88, 100 + Math.sin(sa) * 88, trail === 0 ? bright : (trail < 3 ? accent : dim));
        }
        // Rotating 3D wireframe octahedron locked in center of radar!
        const ry = t * 1.5, rx = t * 0.9;
        const sc = 36 + kick * 12;
        const ov = OCT_V.map(([x, y, z]) => {
          const y1 = y * Math.cos(rx) - z * Math.sin(rx), z1 = y * Math.sin(rx) + z * Math.cos(rx);
          const x2 = x * Math.cos(ry) + z1 * Math.sin(ry), z2 = -x * Math.sin(ry) + z1 * Math.cos(ry);
          const p = 2.4 / (3.2 - z2);
          return [160 + x2 * sc * p, 100 + y1 * sc * p];
        });
        for (const [a, b, c] of OCT_F) {
          this.line(ov[a][0], ov[a][1], ov[b][0], ov[b][1], bright);
          this.line(ov[b][0], ov[b][1], ov[c][0], ov[c][1], bright);
        }
        // Dual mirrored live SID oscilloscope waveforms!
        if (this.timeBuf) {
          const len = this.timeBuf.length;
          let py = 100;
          for (let x = 0; x < SW; x++) {
            const v = (this.timeBuf[(x * len / SW) | 0] - 128) / 128;
            const y = (100 + v * 58) | 0;
            if (x > 0) {
              this.line(x - 1, py, x, y, accent);
              this.line(x - 1, 200 - py, x, 200 - y, dim);
            }
            py = y;
          }
        }
      } else {
        // ANCHOR 4: Kinetic Multi-Scale Vasarely Op-Art Aperture & Counter-Chevrons!
        const c1 = PAL[1], c2 = PAL[ramp[ramp.length - 2]], c3 = PAL[ramp[1]];
        const phase = t * 2.2;
        const kickPulse = kick * 14;
        for (let y = 0; y < SH; y++) {
          const dy = y - 100;
          const off = (y + BY) * FW + BX;
          for (let x = 0; x < SW; x++) {
            const dx = x - 160;
            const dist = Math.hypot(dx, dy);
            const ang = Math.atan2(dy, dx);
            // Inner hypnotic kinetic Op-Art vortex vs outer counter-scrolling architectural chevrons!
            if (dist < 68 + kickPulse) {
              const rings = Math.floor(dist * 0.16 - phase * 2.4);
              const spokes = Math.floor((ang + Math.PI) / (Math.PI / 6) + phase * 0.8);
              const cell = (rings ^ spokes) & 1;
              this.pix[off + x] = cell ? c1 : ((rings & 2) ? c2 : PAL[0]);
            } else {
              const chev = Math.floor((Math.abs(dx) + (dy > 0 ? dy : -dy) + phase * 32) / 16);
              const band = (chev & 3);
              this.pix[off + x] = band === 0 ? c1 : (band === 1 ? c2 : (band === 2 ? c3 : PAL[0]));
            }
          }
        }
      }
    }

    // ========================================================================
    // 3-SECOND DISORIENTOR ENVIRONMENTS STARTUP SPLASH SCREEN!
    //   0.00-1.22s: Black screen fills L->R, T->B with diagonal offset
    //               "disorientor" (every 2nd word BOLD!)
    //   1.22-2.22s: Low-res 80x80 disorientor logo Bayer-dithers in over top
    //   2.22-3.05s: "DISORIENTOR ENVIRONMENTS" snaps in underneath (steel chime)
    // ========================================================================
    renderSplashFrame(dt) {
      this.splashT += dt;
      const st = this.splashT;
      this.pix.fill(PAL[0]); // Pure black including borders!

      const word = 'DISORIENTOR';
      const wLen = word.length; // 11
      const cols = 53, rows = 25;
      const totalChars = cols * rows;
      const revealChars = Math.min(totalChars, Math.floor((st / 1.22) * totalChars));

      // 1. Diagonal offset "disorientordisorientor..." fill (every 2nd word BOLD!)
      for (let r = 0; r < rows; r++) {
        const y0 = 2 + r * 8;
        const rowShift = r * 3; // Diagonal offset angle!
        for (let c = 0; c < cols; c++) {
          if (r * cols + c >= revealChars) break;
          const streamIdx = r * cols + c + rowShift;
          const wordIdx = Math.floor(streamIdx / wLen);
          const charInWord = streamIdx % wLen;
          const isBold = (wordIdx % 2 === 0);
          const ch = word[charInWord];
          const g = CODE_FONT[ch];
          if (!g) continue;
          const x0 = 1 + c * 6;
          // Dim slightly once the logo dithers in so the logo pops boldly!
          const dimLogo = st > 1.22;
          const col = isBold ? (dimLogo ? PAL[12] : PAL[1]) : (dimLogo ? PAL[11] : PAL[12]);
          for (let row = 0; row < 7; row++) {
            const bits = g[row];
            if (!bits) continue;
            for (let b = 0; b < 5; b++) {
              if (bits & (16 >> b)) {
                this.pset(x0 + b, y0 + row, col);
                if (isBold) this.pset(x0 + b + 1, y0 + row, col);
              }
            }
          }
        }
      }

      // 2. Low-res 80x80 Disorientor Logo Bayer-dithering in over top (1.22s -> 2.22s)
      if (st >= 1.22 && window.DISORIENTOR_LOGO_80) {
        const dp = Math.min(1, (st - 1.22) / 0.96);
        const thresh = Math.floor(dp * 16);
        const lx0 = 120, ly0 = 40;
        const rowsHex = window.DISORIENTOR_LOGO_80;
        // Soft circular dark knockout halo behind logo so it reads ultra-cleanly
        for (let dy = -6; dy < 86; dy++) {
          for (let dx = -6; dx < 86; dx++) {
            const dist = Math.hypot(dx - 40, dy - 40);
            if (dist < 44) {
              const bx = (lx0 + dx) & 3, by = (ly0 + dy) & 3;
              if (BAYER4[(by << 2) | bx] < thresh) this.pset(lx0 + dx, ly0 + dy, PAL[0]);
            }
          }
        }
        // Dither in the exact 80x80 emblem!
        for (let y = 0; y < 80; y++) {
          const hex = rowsHex[y];
          const by = ((ly0 + y) & 3) << 2;
          for (let nibIdx = 0; nibIdx < 20; nibIdx++) {
            const nib = parseInt(hex[nibIdx], 16);
            if (!nib) continue;
            for (let b = 0; b < 4; b++) {
              if (nib & (8 >> b)) {
                const px = lx0 + nibIdx * 4 + b;
                const py = ly0 + y;
                if (BAYER4[by | (px & 3)] < thresh) {
                  this.pset(px, py, PAL[1]);
                }
              }
            }
          }
        }
      }

      // 3. "DISORIENTOR ENVIRONMENTS" appears crisply underneath (2.22s -> 3.05s)
      if (st >= 2.22) {
        const sub = 'DISORIENTOR ENVIRONMENTS';
        const sx = ((SW - sub.length * 6) >> 1);
        const sy = 136;
        // Clean black backing bar for razor-sharp legibility
        for (let dy = -3; dy < 10; dy++) {
          const off = (sy + dy + BY) * FW + BX;
          this.pix.fill(PAL[0], off + sx - 6, off + sx + sub.length * 6 + 6);
        }
        const flashSteel = (st - 2.22) < 0.14;
        this.drawStr(sub, sx, sy, flashSteel ? PAL[3] : PAL[1], true);
      }

      if (st >= 3.08) {
        this.splashActive = false;
        this.prevPix.set(this.pix);
        this.wipeT = 0.0;
        this.wipeMode = 0;
        this.recipe = this.makeRandomRecipe('anchor');
        if (this.splashDoneCb) {
          const cb = this.splashDoneCb;
          this.splashDoneCb = null;
          cb();
        }
      }
    }

    // ========================================================================
    // LAYER 2: 9 EMERGENT 3D / VECTOR / SPRITE / TWISTER HEROES
    // ========================================================================
    renderHero() {
      const r = this.recipe;
      const ramp = RAMPS[r.rampHero];
      const ramp2 = RAMPS[r.rampFx];
      const t = this.time;
      const kick = this.viz.kick;

      if (r.heroType === 8) return; // Pure backdrop focus

      if (r.heroType === 0) { // Bayer-Shaded 3D Polyhedron (any of 5 meshes!)
        const mesh = MESHES[r.meshId];
        const rx = t * 1.1 + this.userPitch, ry = t * 1.45 + this.userYaw + this.spinBoost, rz = t * 0.6;
        const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
        const sc = 56 + kick * 16 + this.viz.leadGate * 10;
        const rv = mesh.v.map(([x, y, z]) => {
          const y1 = y * cx - z * sx, z1 = y * sx + z * cx;
          const x2 = x * cy + z1 * sy, z2 = -x * sy + z1 * cy;
          return [x2 * cz - y1 * sz, x2 * sz + y1 * cz, z2];
        });
        const proj = rv.map(([x, y, z]) => {
          const p = 2.8 / (3.3 - z);
          return [SW * 0.5 + x * sc * p, SH * 0.5 + y * sc * p, z];
        });
        const faces = [];
        for (let i = 0; i < mesh.f.length; i++) {
          const [a, b, c] = mesh.f[i];
          const va = rv[a], vb = rv[b], vc = rv[c];
          const nx = (vb[1] - va[1]) * (vc[2] - va[2]) - (vb[2] - va[2]) * (vc[1] - va[1]);
          const ny = (vb[2] - va[2]) * (vc[0] - va[0]) - (vb[0] - va[0]) * (vc[2] - va[2]);
          const nz = (vb[0] - va[0]) * (vc[1] - va[1]) - (vb[1] - va[1]) * (vc[0] - va[0]);
          if (nz < 0) continue;
          const nl = Math.hypot(nx, ny, nz) || 1;
          const light = Math.max(0.14, Math.min(1, (nx * -0.35 + ny * -0.45 + nz * 0.82) / nl * 0.9 + 0.18));
          faces.push({ a, b, c, z: (va[2] + vb[2] + vc[2]) / 3, light, i });
        }
        faces.sort((p, q) => p.z - q.z);
        for (const f of faces) {
          this.fillTri(proj[f.a][0], proj[f.a][1], proj[f.b][0], proj[f.b][1], proj[f.c][0], proj[f.c][1], (f.i & 1) ? ramp : ramp2, f.light);
        }
        if (r.wireOverlay) {
          const cSc = 72 + this.viz.snare * 12;
          const crv = CUBE_V.map(([x, y, z]) => {
            const a = -ry * 0.7, b = -rx * 0.8;
            const y1 = y * Math.cos(b) - z * Math.sin(b), z1 = y * Math.sin(b) + z * Math.cos(b);
            const x2 = x * Math.cos(a) + z1 * Math.sin(a), z2 = -x * Math.sin(a) + z1 * Math.cos(a);
            const p = 2.6 / (3.8 - z2);
            return [SW * 0.5 + x2 * cSc * p, SH * 0.5 + y1 * cSc * p];
          });
          for (const [i0, i1] of CUBE_EDGES) this.line(crv[i0][0], crv[i0][1], crv[i1][0], crv[i1][1], PAL[1]);
        }
      } else if (r.heroType === 1) { // 4D Projected Rotating Hypercube (Tesseract!)
        const a1 = t * 0.9 + this.userYaw, a2 = t * 0.65 + this.userPitch, a3 = t * 1.15 + this.spinBoost;
        const c1 = Math.cos(a1), s1 = Math.sin(a1), c2 = Math.cos(a2), s2 = Math.sin(a2), c3 = Math.cos(a3), s3 = Math.sin(a3);
        const sc = 76 + kick * 16 + this.viz.leadGate * 10;
        const pts = TESS_V.map(([x, y, z, w]) => {
          // 4D XW + ZW + XY rotations!
          let x1 = x * c1 - w * s1, w1 = x * s1 + w * c1;
          let z1 = z * c2 - w1 * s2, w2 = z * s2 + w1 * c2;
          let x2 = x1 * c3 - y * s3, y2 = x1 * s3 + y * c3;
          const p4 = 2.0 / (3.1 - w2);
          const x3 = x2 * p4, y3 = y2 * p4, z3 = z1 * p4;
          const p3 = 2.4 / (3.6 - z3);
          return [SW * 0.5 + x3 * sc * p3, SH * 0.5 + y3 * sc * p3, w2];
        });
        const colA = PAL[1], colB = PAL[ramp[ramp.length - 2]];
        for (let i = 0; i < TESS_E.length; i++) {
          const [a, b] = TESS_E[i];
          this.line(pts[a][0], pts[a][1], pts[b][0], pts[b][1], (pts[a][2] + pts[b][2]) > 0 ? colA : colB);
        }
        for (const p of pts) this.drawSprite(r.spriteId, p[0], p[1], 4 + (p[2] + 1) * 2, ramp);
      } else if (r.heroType === 2) { // 3D Torus Knot (p,q) of Multiplexed Sprites
        const rx = t * 0.85 + this.userPitch, ry = t * 1.25 + this.userYaw + this.spinBoost;
        const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
        const pts = [], N = 64, kp = r.knotP, kq = r.knotQ;
        for (let i = 0; i < N; i++) {
          const u = (i / N) * Math.PI * 2 + t * 0.7;
          const rad = Math.cos(kp * u) + 2.1;
          const x0 = rad * Math.cos(kq * u) * 0.40, y0 = rad * Math.sin(kq * u) * 0.40, z0 = -Math.sin(kp * u) * 0.48;
          const y1 = y0 * cx - z0 * sx, z1 = y0 * sx + z0 * cx;
          const x2 = x0 * cy + z1 * sy, z2 = -x0 * sy + z1 * cy;
          const p = 2.6 / (3.4 - z2);
          pts.push({ x: SW * 0.5 + x2 * (64 + kick * 14) * p, y: SH * 0.5 + y1 * (56 + kick * 14) * p, z: z2, r: 4.5 + p * 4.2, i });
        }
        pts.sort((a, b) => a.z - b.z);
        for (const pt of pts) this.drawSprite(r.spriteId, pt.x, pt.y, pt.r, (pt.i % 3 === 0) ? ramp2 : ramp);
      } else if (r.heroType === 3) { // 32-Sprite Lissajous Bob Snake / Swarm
        const bobs = [];
        for (let i = 0; i < 32; i++) {
          const ph = t * 1.85 - i * 0.16;
          const x3 = Math.sin(ph * 1.5 + this.userYaw) * 1.15;
          const y3 = Math.sin(ph * 2.0 + 0.6 + this.userPitch) * 0.85;
          const z3 = Math.cos(ph * 1.25);
          const p = 2.4 / (3.2 - z3);
          bobs.push({ x: SW * 0.5 + x3 * 84 * p, y: SH * 0.5 + y3 * 68 * p, r: (5.5 + p * 6) * (1 + this.viz.leadGate * 0.2), z: z3, i });
        }
        bobs.sort((a, b) => a.z - b.z);
        for (const b of bobs) this.drawSprite(r.spriteId, b.x, b.y, b.r, (b.i & 1) ? ramp2 : ramp);
      } else if (r.heroType === 4) { // 1-3 Vertical FLI Raster Twister Columns!
        const cols = r.twisterCols;
        for (let c = 0; c < cols; c++) {
          const baseX = (SW / (cols + 1)) * (c + 1) + Math.sin(t * 1.4 + c * 2.1) * 18;
          const twW = 24 + this.viz.leadGate * 8;
          for (let y = 0; y < SH; y++) {
            const ang = t * 2.8 + c * 1.3 + y * (0.022 + Math.sin(t * 0.8 + c) * 0.012) + this.viz.leadPitch * 1.6;
            const rowOff = (y + BY) * FW + BX;
            for (let face = 0; face < 4; face++) {
              const x0 = Math.sin(ang + face * 1.5708), x1 = Math.sin(ang + (face + 1) * 1.5708);
              if (x1 > x0) {
                const sx = Math.max(0, (baseX + x0 * twW) | 0), ex = Math.min(SW - 1, (baseX + x1 * twW) | 0);
                const fRamp = (face & 1) ? ramp2 : ramp;
                const fw = (x1 - x0) * 0.72;
                for (let x = sx; x <= ex; x++) {
                  const u = (x - sx) / Math.max(1, ex - sx);
                  this.pix[rowOff + x] = this.ditherRamp(fRamp, Math.min(1, 0.2 + fw * 0.8 + Math.sin(u * Math.PI) * 0.25), x, y);
                }
              }
            }
          }
        }
      } else if (r.heroType === 5) { // 3D Rotating DNA Double Helix!
        const items = [];
        for (let i = 0; i < 28; i++) {
          const yN = (i / 27) * 2 - 1;
          const a = t * 2.2 + i * 0.34 + this.userYaw;
          const x1 = Math.cos(a), z1 = Math.sin(a);
          const x2 = -x1, z2 = -z1;
          const p1 = 2.4 / (3.3 - z1), p2 = 2.4 / (3.3 - z2);
          const sx1 = SW * 0.5 + x1 * 56 * p1, sy1 = SH * 0.5 + yN * 82 * p1;
          const sx2 = SW * 0.5 + x2 * 56 * p2, sy2 = SH * 0.5 + yN * 82 * p2;
          if ((i & 1) === 0) this.line(sx1, sy1, sx2, sy2, PAL[ramp[2]]);
          items.push({ x: sx1, y: sy1, z: z1, r: 4.5 + p1 * 3.5, ramp });
          items.push({ x: sx2, y: sy2, z: z2, r: 4.5 + p2 * 3.5, ramp: ramp2 });
        }
        items.sort((a, b) => a.z - b.z);
        for (const it of items) this.drawSprite(r.spriteId, it.x, it.y, it.r, it.ramp);
      } else if (r.heroType === 6) { // Audio-Reactive Geometric Gyroscope Rings
        for (let ring = 0; ring < 4; ring++) {
          const rad = 26 + ring * 20 + kick * 10;
          const tiltX = t * (0.9 + ring * 0.35) + this.userPitch;
          const tiltY = t * (1.1 - ring * 0.28) + this.userYaw;
          const col = PAL[ramp[Math.min(ramp.length - 1, ring + 1)]];
          let lx = 0, ly = 0;
          for (let i = 0; i <= 24; i++) {
            const a = (i / 24) * Math.PI * 2;
            let x = Math.cos(a), y = Math.sin(a), z = 0;
            const y1 = y * Math.cos(tiltX) - z * Math.sin(tiltX), z1 = y * Math.sin(tiltX) + z * Math.cos(tiltX);
            const x2 = x * Math.cos(tiltY) + z1 * Math.sin(tiltY), z2 = -x * Math.sin(tiltY) + z1 * Math.cos(tiltY);
            const p = 2.4 / (3.2 - z2);
            const sx = SW * 0.5 + x2 * rad * p, sy = SH * 0.5 + y1 * rad * p;
            if (i > 0) this.line(lx, ly, sx, sy, col);
            lx = sx; ly = sy;
          }
        }
      } else if (r.heroType === 7) { // 64-Sprite 3D Galaxy Spiral
        const pts = [];
        for (let i = 0; i < 64; i++) {
          const arm = (i % 4) * (Math.PI * 0.5);
          const dist = ((i / 64) + (t * 0.22)) % 1.0;
          const ang = arm + dist * 4.5 + t * 1.1 + this.userYaw;
          const x3 = Math.cos(ang) * dist * 1.45, z3 = Math.sin(ang) * dist * 1.45;
          const y3 = Math.sin(dist * 6 - t * 3) * 0.25 + this.userPitch * 0.4;
          const p = 2.5 / (3.2 - z3);
          pts.push({ x: SW * 0.5 + x3 * 88 * p, y: SH * 0.5 + y3 * 70 * p, z: z3, r: 3.5 + (1 - dist) * 5.5 + kick * 2, i });
        }
        pts.sort((a, b) => a.z - b.z);
        for (const pt of pts) this.drawSprite(r.spriteId, pt.x, pt.y, pt.r, (pt.i & 1) ? ramp : ramp2);
      } else if (r.heroType === 9) { // 3D Filled & Bayer-Shaded Rotating Torus (Donut!)
        const segU = 14, segV = 8, R = 0.88, rr = 0.36;
        const rx = t * 1.0 + this.userPitch, ry = t * 1.35 + this.userYaw + this.spinBoost;
        const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
        const sc = 64 + kick * 14 + this.viz.leadGate * 8;
        const grid = [];
        for (let iu = 0; iu < segU; iu++) {
          const u = (iu / segU) * Math.PI * 2, cu = Math.cos(u), su = Math.sin(u);
          const row = [];
          for (let iv = 0; iv < segV; iv++) {
            const v = (iv / segV) * Math.PI * 2;
            const x0 = (R + rr * Math.cos(v)) * cu, y0 = rr * Math.sin(v), z0 = (R + rr * Math.cos(v)) * su;
            const y1 = y0 * cx - z0 * sx, z1 = y0 * sx + z0 * cx;
            const x2 = x0 * cy + z1 * sy, z2 = -x0 * sy + z1 * cy;
            const p = 2.7 / (3.5 - z2);
            row.push([SW * 0.5 + x2 * sc * p, SH * 0.5 + y1 * sc * p, z2, x2, y1, z2]);
          }
          grid.push(row);
        }
        const quads = [];
        for (let iu = 0; iu < segU; iu++) {
          const niu = (iu + 1) % segU;
          for (let iv = 0; iv < segV; iv++) {
            const niv = (iv + 1) % segV;
            const a = grid[iu][iv], b = grid[niu][iv], c = grid[niu][niv], d = grid[iu][niv];
            const nz = (b[3] - a[3]) * (c[4] - a[4]) - (b[4] - a[4]) * (c[3] - a[3]);
            if (nz > 0) continue;
            quads.push({ a, b, c, d, z: (a[2] + b[2] + c[2] + d[2]) * 0.25, chk: (iu ^ iv) & 1, light: Math.max(0.16, Math.min(1, 0.55 + (a[2] + 1) * 0.3)) });
          }
        }
        quads.sort((p, q) => p.z - q.z);
        for (const q of quads) {
          const fRamp = q.chk ? ramp : ramp2;
          this.fillTri(q.a[0], q.a[1], q.b[0], q.b[1], q.c[0], q.c[1], fRamp, q.light);
          this.fillTri(q.a[0], q.a[1], q.c[0], q.c[1], q.d[0], q.d[1], fRamp, q.light);
        }
      } else if (r.heroType === 10) { // Morphing 3D Vector-Dot Cloud (Sphere<->Cube<->Torus<->Pyramid<->Helix!)
        const phase = t * 0.35;
        const sA = Math.floor(phase) % this.morphShapes.length;
        const sB = (sA + 1) % this.morphShapes.length;
        const frac = phase - Math.floor(phase);
        const blend = frac * frac * (3 - 2 * frac);
        const rx = t * 0.9 + this.userPitch, ry = t * 1.2 + this.userYaw + this.spinBoost;
        const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
        const sc = 66 + kick * 16;
        const pts = [];
        for (let i = 0; i < 144; i++) {
          const a = this.morphShapes[sA][i], b = this.morphShapes[sB][i];
          const x0 = a[0] + (b[0] - a[0]) * blend;
          const y0 = a[1] + (b[1] - a[1]) * blend;
          const z0 = a[2] + (b[2] - a[2]) * blend;
          const y1 = y0 * cx - z0 * sx, z1 = y0 * sx + z0 * cx;
          const x2 = x0 * cy + z1 * sy, z2 = -x0 * sy + z1 * cy;
          const p = 2.6 / (3.4 - z2);
          pts.push({ x: SW * 0.5 + x2 * sc * p, y: SH * 0.5 + y1 * sc * p, z: z2, i });
        }
        pts.sort((p, q) => p.z - q.z);
        for (const pt of pts) {
          const rad = Math.max(1.5, 2.2 + (pt.z + 1.2) * 1.8);
          this.drawSprite(r.spriteId, pt.x, pt.y, rad, (pt.i & 1) ? ramp : ramp2);
        }
      } else if (r.heroType === 11) { // Authentic Kefrens Vertical Braided Raster Snake!
        for (let y = 0; y < SH; y++) {
          const rowOff = (y + BY) * FW + BX;
          for (let b = 0; b < 3; b++) {
            const cx = SW * 0.5 + Math.sin(t * 2.6 + y * 0.032 + b * 2.094) * (58 + this.viz.leadGate * 18)
                     + Math.cos(t * 1.4 + y * 0.015) * 24;
            const halfW = 14 + kick * 6;
            const bRamp = (b === 0) ? ramp : (b === 1 ? ramp2 : RAMPS[r.rampBg]);
            const sx = Math.max(0, (cx - halfW) | 0), ex = Math.min(SW - 1, (cx + halfW) | 0);
            for (let x = sx; x <= ex; x++) {
              const v = 1 - Math.abs(x - cx) / halfW;
              this.pix[rowOff + x] = PAL[bRamp[Math.min(bRamp.length - 1, Math.floor(v * bRamp.length))]];
            }
          }
        }
      } else if (r.heroType === 12) { // Infinite Recursive Droste Wireframe Frames!
        const sides = r.polySides;
        for (let k = 0; k < 10; k++) {
          const prog = ((k / 10) + (t * 0.45)) % 1.0;
          const rad = 10 + prog * prog * 150 + kick * 10;
          const rot = prog * 1.6 + t * 0.7 + this.userYaw;
          const col = PAL[ramp[Math.min(ramp.length - 1, 1 + Math.floor(prog * (ramp.length - 1)))]];
          let lx = 0, ly = 0;
          for (let i = 0; i <= sides; i++) {
            const a = (i / sides) * Math.PI * 2 + rot;
            const sx = SW * 0.5 + Math.cos(a) * rad, sy = SH * 0.5 + Math.sin(a) * rad * 0.78;
            if (i > 0) this.line(lx, ly, sx, sy, col);
            lx = sx; ly = sy;
          }
        }
      } else if (r.heroType === 13) { // 3D Glowing Lissajous Neon Spline Ribbon (3 echo trails!)
        for (let echo = 2; echo >= 0; echo--) {
          const col = PAL[echo === 0 ? 1 : (echo === 1 ? ramp[ramp.length - 2] : ramp2[ramp2.length - 2])];
          let lx = 0, ly = 0;
          const N = 56;
          for (let i = 0; i < N; i++) {
            const ph = t * 2.1 - echo * 0.14 - i * 0.08;
            const x3 = Math.sin(ph * 1.5 + this.userYaw) * 1.25;
            const y3 = Math.sin(ph * 2.3 + this.userPitch) * 0.92;
            const z3 = Math.cos(ph * 1.7);
            const p = 2.4 / (3.2 - z3);
            const sx = SW * 0.5 + x3 * (80 + kick * 14) * p, sy = SH * 0.5 + y3 * (66 + kick * 14) * p;
            if (i > 0) this.line(lx, ly, sx, sy, col);
            lx = sx; ly = sy;
          }
        }
      } else if (r.heroType === 14) { // 3D Rotating Geodesic Globe + Orbiting Moons!
        const rad = 58 + kick * 12;
        const ry = t * 1.2 + this.userYaw + this.spinBoost, rx = 0.42 + Math.sin(t * 0.6) * 0.3 + this.userPitch;
        const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
        const proj3 = (x, y, z) => {
          const y1 = y * cx - z * sx, z1 = y * sx + z * cx;
          const x2 = x * cy + z1 * sy, z2 = -x * sy + z1 * cy;
          const p = 2.5 / (3.3 - z2);
          return [SW * 0.5 + x2 * rad * p, SH * 0.5 + y1 * rad * p, z2];
        };
        // Latitude rings
        for (let lat = -3; lat <= 3; lat++) {
          const phi = (lat / 4) * (Math.PI * 0.5);
          const rLat = Math.cos(phi), yLat = Math.sin(phi);
          let lx = 0, ly = 0, lz = 0;
          for (let i = 0; i <= 20; i++) {
            const a = (i / 20) * Math.PI * 2;
            const [sx2, sy2, sz2] = proj3(Math.cos(a) * rLat, yLat, Math.sin(a) * rLat);
            if (i > 0 && (sz2 > -0.25 || lz > -0.25)) this.line(lx, ly, sx2, sy2, PAL[ramp[sz2 > 0 ? ramp.length - 1 : 2]]);
            lx = sx2; ly = sy2; lz = sz2;
          }
        }
        // Longitude meridians
        for (let lon = 0; lon < 8; lon++) {
          const a = (lon / 8) * Math.PI * 2;
          let lx = 0, ly = 0, lz = 0;
          for (let i = 0; i <= 16; i++) {
            const phi = (i / 16) * Math.PI - Math.PI * 0.5;
            const [sx2, sy2, sz2] = proj3(Math.cos(phi) * Math.cos(a), Math.sin(phi), Math.cos(phi) * Math.sin(a));
            if (i > 0 && (sz2 > -0.25 || lz > -0.25)) this.line(lx, ly, sx2, sy2, PAL[ramp2[sz2 > 0 ? ramp2.length - 1 : 2]]);
            lx = sx2; ly = sy2; lz = sz2;
          }
        }
        // 3 Orbiting moons!
        for (let m = 0; m < 3; m++) {
          const ma = t * (1.8 + m * 0.5) + m * 2.1;
          const [mx, my, mz] = proj3(Math.cos(ma) * 1.45, Math.sin(ma * 1.3) * 0.55, Math.sin(ma) * 1.45);
          this.drawSprite(r.spriteId, mx, my, 5.5 + (mz + 1) * 2.5, ramp2);
        }
      } else if (r.heroType === 15) { // Branching Electric Lightning / L-System Plasma Arcs!
        const nodes = [];
        for (let i = 0; i < 5; i++) {
          const a = t * (1.1 + i * 0.35) + i * 1.25 + this.userYaw;
          nodes.push([SW * 0.5 + Math.cos(a) * (90 + kick * 24), SH * 0.5 + Math.sin(a * 1.3) * (62 + this.viz.leadGate * 18)]);
        }
        const bolt = (x0, y0, x1, y1, depth, col) => {
          if (depth <= 0) { this.line(x0, y0, x1, y1, col); return; }
          const mx = (x0 + x1) * 0.5 + (Math.random() - 0.5) * (depth * 14);
          const my = (y0 + y1) * 0.5 + (Math.random() - 0.5) * (depth * 14);
          bolt(x0, y0, mx, my, depth - 1, col);
          bolt(mx, my, x1, y1, depth - 1, col);
        };
        for (let i = 0; i < nodes.length; i++) {
          const n0 = nodes[i], n1 = nodes[(i + 1) % nodes.length];
          bolt(n0[0], n0[1], n1[0], n1[1], 3, PAL[1]);
          bolt(SW * 0.5, SH * 0.5, n0[0], n0[1], 2, PAL[ramp[ramp.length - 2]]);
          this.drawSprite(1, n0[0], n0[1], 6 + kick * 4, ramp2);
        }
      } else if (r.heroType === 16) { // 48 Autonomous Flocking Boids Swarm!
        const dt = 0.022;
        const targetX = SW * 0.5 + Math.cos(t * 1.3 + this.userYaw) * 95;
        const targetY = SH * 0.5 + Math.sin(t * 1.7 + this.userPitch) * 62;
        const scatter = this.viz.snare > 0.45 ? -1.8 : 1.0;
        for (let i = 0; i < this.boids.length; i++) {
          const b = this.boids[i];
          const dx = targetX - b.x, dy = targetY - b.y;
          b.vx += dx * 0.45 * scatter * dt;
          b.vy += dy * 0.45 * scatter * dt;
          // Mild separation from neighbors
          const nb = this.boids[(i + 1) % this.boids.length];
          const sdx = b.x - nb.x, sdy = b.y - nb.y;
          const sd2 = sdx * sdx + sdy * sdy;
          if (sd2 < 260 && sd2 > 1) { b.vx += sdx * 6 * dt; b.vy += sdy * 6 * dt; }
          const spd = Math.hypot(b.vx, b.vy) || 1;
          const maxSpd = 120 + kick * 50;
          if (spd > maxSpd) { b.vx = (b.vx / spd) * maxSpd; b.vy = (b.vy / spd) * maxSpd; }
          b.x = (b.x + b.vx * dt + SW) % SW;
          b.y = (b.y + b.vy * dt + SH) % SH;
          this.line(b.x, b.y, b.x - b.vx * 0.07, b.y - b.vy * 0.07, PAL[ramp[ramp.length - 1]]);
          this.drawSprite(r.spriteId, b.x, b.y, 3.2 + kick * 1.5, (i & 1) ? ramp : ramp2);
        }
      } else if (r.heroType === 17) { // Procedural 16x16 C64 Hardware Sprites (Eye/Skull/Ship/Totem) in 3D Orbit!
        const spr = HW_SPRITES[r.hwSpriteId];
        for (let k = 0; k < 5; k++) {
          const a = t * 1.4 + k * (Math.PI * 2 / 5) + this.userYaw;
          const z = Math.cos(a);
          const sc = (k === 0 ? 4 : (2 + ((z + 1) | 0)));
          const cx = (k === 0 ? SW * 0.5 + r.heroOffX : SW * 0.5 + Math.sin(a) * 96);
          const cy = (k === 0 ? SH * 0.5 + Math.sin(t * 2.6) * 14 : SH * 0.5 + Math.sin(a * 2) * 44);
          const col = PAL[(k === 0 ? ramp : ramp2)[(k === 0 ? ramp : ramp2).length - 1]];
          const shCol = PAL[0];
          const x0 = (cx - 8 * sc) | 0, y0 = (cy - 8 * sc) | 0;
          for (let row = 0; row < 16; row++) {
            const bits = spr[row];
            if (!bits) continue;
            for (let colB = 0; colB < 16; colB++) {
              if (!(bits & (32768 >> colB))) continue;
              const px = x0 + colB * sc, py = y0 + row * sc;
              for (let sy = 0; sy < sc; sy++) {
                for (let sx = 0; sx < sc; sx++) {
                  this.pset(px + sx + 2, py + sy + 2, shCol);
                  this.pset(px + sx, py + sy, col);
                }
              }
            }
          }
        }
      }
    }

    // ========================================================================
    // LAYER 3: EMERGENT OVERLAYS (Scopes, $D400-$D418, Pure ASCII/Zalgo, Rasters)
    // ========================================================================
    renderOverlays() {
      const r = this.recipe;
      const ov = r.ov;
      const rampFx = RAMPS[r.rampFx];
      const t = this.time;

      // 1. Floating Kefrens Copper Raster Bars
      if (ov.rasters > 0) {
        for (let b = 0; b < ov.rasters; b++) {
          const cy = SH * 0.5 + Math.sin(t * 2.4 + b * 0.85) * 68;
          const halfH = 6 + this.viz.kick * 4;
          const bRamp = RAMPS[(r.rampFx + b) % RAMPS.length];
          for (let y = Math.max(0, (cy - halfH) | 0); y <= Math.min(SH - 1, (cy + halfH) | 0); y++) {
            const col = PAL[bRamp[Math.min(bRamp.length - 1, Math.floor((1 - Math.abs(y - cy) / halfH) * bRamp.length))]];
            const off = (y + BY) * FW + BX;
            // Semi-transparent scanline interleave so hero stays visible!
            if ((y & 1) === 0) this.pix.fill(col, off, off + SW);
          }
        }
      }

      // 2. Pure ASCII / PETSCII / Zalgo Glitch Ribbon or Rain (ZERO readable text!)
      if (ov.zalgo === 1) {
        // Corrupted Zalgo sine ribbon with vertical glitch diacritic spikes!
        const speed = t * 48;
        const baseY = 166;
        for (let i = 0; i < 28; i++) {
          const gx = ((i * 12 - (speed % 12)) | 0);
          const idx = (i + ((speed / 12) | 0)) & 127;
          const g = GLYPHS[(this.zalgoStream[idx] + ((this.viz.snare > 0.4 ? i : 0))) & 31];
          const wy = (baseY + Math.sin(t * 4.5 + i * 0.42) * (12 + this.viz.leadBend * 10)) | 0;
          const col = PAL[rampFx[rampFx.length - 1]];
          const zCol = PAL[rampFx[Math.max(1, rampFx.length - 2)]];
          // Draw glyph + zalgo vertical corruption ticks above/below!
          for (let row = 0; row < 8; row++) {
            const bits = g[row];
            for (let b = 0; b < 8; b++) {
              if (bits & (128 >> b)) {
                this.pset(gx + b + 1, wy + row + 1, PAL[0]);
                this.pset(gx + b, wy + row, col);
              }
            }
          }
          // Zalgo stacked glitch diacritics above/below random glyphs
          if (((idx * 7 + ((t * 14) | 0)) & 3) === 0) {
            const spikeH = 4 + ((idx * 11) % 14) + ((this.viz.leadGate * 10) | 0);
            for (let dy = 1; dy < spikeH; dy += 2) {
              this.pset(gx + (idx & 7), wy - dy, zCol);
              this.pset(gx + ((idx + 3) & 7), wy + 8 + dy, zCol);
            }
          }
        }
      } else if (ov.zalgo === 2) {
        // Falling Zalgo / PETSCII corruption columns along screen edges
        for (let c = 0; c < 10; c++) {
          const cx = (c < 5 ? (6 + c * 10) : (SW - 14 - (c - 5) * 10));
          const drop = ((t * (22 + (c % 3) * 12) + c * 37) | 0) % (SH + 40);
          for (let k = 0; k < 5; k++) {
            const gy = drop - k * 10;
            if (gy < 0 || gy >= SH - 8) continue;
            const g = GLYPHS[(c * 5 + k + ((t * 12) | 0)) & 31];
            const col = PAL[rampFx[Math.max(1, rampFx.length - 1 - k)]];
            for (let row = 0; row < 8; row++) {
              const bits = g[row];
              for (let b = 0; b < 8; b++) if (bits & (128 >> b)) this.pset(cx + b, gy + row, col);
            }
          }
        }
      }

      // 3. Live SID Oscilloscope (Wave, Dual Mirror, or Radial Ring!)
      if (ov.scope > 0 && this.timeBuf) {
        const len = this.timeBuf.length;
        const col = PAL[1], col2 = PAL[rampFx[rampFx.length - 2]];
        if (ov.scope === 1 || ov.scope === 2) {
          let py = SH * 0.5;
          for (let x = 0; x < SW; x++) {
            const s = (this.timeBuf[(x * len / SW) | 0] - 128) / 128;
            const y = (SH * 0.5 + s * 44) | 0;
            if (x > 0) this.line(x - 1, py, x, y, col);
            if (ov.scope === 2 && x > 0) this.line(x - 1, SH - py, x, SH - y, col2);
            py = y;
          }
        } else {
          // Circular Radial SID Oscilloscope!
          let lx = 0, ly = 0;
          const N = 64;
          for (let i = 0; i <= N; i++) {
            const a = (i / N) * Math.PI * 2 + t * 0.6;
            const s = (this.timeBuf[((i % N) * len / N) | 0] - 128) / 128;
            const rad = 54 + s * 32 + this.viz.kick * 10;
            const sx = SW * 0.5 + Math.cos(a) * rad, sy = SH * 0.5 + Math.sin(a) * rad;
            if (i > 0) this.line(lx, ly, sx, sy, col);
            lx = sx; ly = sy;
          }
        }
      }

      // 4. Live $D400-$D418 25-Register Spectrum Bars
      if (ov.regs > 0) {
        const barW = 10, startX = (SW - 25 * (barW + 2)) >> 1;
        for (let i = 0; i < 25; i++) {
          const h = Math.max(2, ((this.regs[i] / 255) * 28) | 0);
          const x0 = startX + i * (barW + 2);
          const col = PAL[rampFx[Math.min(rampFx.length - 1, 2 + (i % (rampFx.length - 2)))]];
          for (let dy = 0; dy < h; dy++) {
            const yB = SH - 4 - dy;
            this.pix.fill(dy === h - 1 ? PAL[1] : col, (yB + BY) * FW + BX + x0, (yB + BY) * FW + BX + x0 + barW);
            if (ov.regs === 2) {
              const yT = 4 + dy;
              this.pix.fill(dy === h - 1 ? PAL[1] : col, (yT + BY) * FW + BX + x0, (yT + BY) * FW + BX + x0 + barW);
            }
          }
        }
      }

      // 5. Snare / Bend-Triggered C64 Scanline Tear Glitches!
      if (ov.glitch && (this.viz.snare > 0.45 || this.viz.leadBend > 0.65)) {
        const bands = 3 + ri(4);
        for (let b = 0; b < bands; b++) {
          const y0 = ri(SH - 8), h = 2 + ri(6);
          const shift = ((Math.random() - 0.5) * 32) | 0;
          for (let y = y0; y < Math.min(SH, y0 + h); y++) {
            const off = (y + BY) * FW + BX;
            this.scratchRow.set(this.pix.subarray(off, off + SW));
            for (let x = 0; x < SW; x++) {
              this.pix[off + x] = this.scratchRow[(x + shift + SW) % SW];
            }
          }
        }
      }
    }

    // ========================================================================
    // LAYER 4: POST-FX (Tech-Tech Sine Rippler + Kaleidoscope Mirror Symmetry!)
    // ========================================================================
    applyPostFx() {
      const r = this.recipe;
      const t = this.time;

      if (r.techTech) {
        const amp = 6 + this.viz.leadBend * 10 + this.viz.kick * 6;
        for (let y = 0; y < SH; y++) {
          const shift = Math.round(Math.sin(y * 0.09 + t * 6.5) * amp);
          if (!shift) continue;
          const off = (y + BY) * FW + BX;
          this.scratchRow.set(this.pix.subarray(off, off + SW));
          for (let x = 0; x < SW; x++) this.pix[off + x] = this.scratchRow[(x + shift + SW) % SW];
        }
      }

      if (r.mirrorMode === 1 || r.mirrorMode === 3) {
        // Horizontal mirror (left -> right)
        for (let y = 0; y < SH; y++) {
          const off = (y + BY) * FW + BX;
          for (let x = 0; x < (SW >> 1); x++) this.pix[off + SW - 1 - x] = this.pix[off + x];
        }
      }
      if (r.mirrorMode === 2 || r.mirrorMode === 3) {
        for (let y = 0; y < (SH >> 1); y++) {
          const src = (y + BY) * FW + BX;
          const dst = (SH - 1 - y + BY) * FW + BX;
          this.pix.set(this.pix.subarray(src, src + SW), dst);
        }
      }

      // 6. Persistent Feedback / Trail Buffer (Zoom Smear, Vertical Melt, Ghost Echo!)
      if (r.feedbackMode === 1) {
        // Feedback Zoom Smear (previous frame zooms outward & interleaves with current!)
        for (let y = 0; y < SH; y++) {
          const sy = Math.max(0, Math.min(SH - 1, ((y - SH * 0.5) * 0.96 + SH * 0.5) | 0));
          const dst = (y + BY) * FW + BX;
          const src = (sy + BY) * FW + BX;
          for (let x = 0; x < SW; x++) {
            if (((x + y + ((t * 30) | 0)) & 3) === 0) {
              const sx = Math.max(0, Math.min(SW - 1, ((x - SW * 0.5) * 0.96 + SW * 0.5) | 0));
              this.pix[dst + x] = this.trailPix[src + sx];
            }
          }
        }
      } else if (r.feedbackMode === 2) {
        // Vertical Pixel Melt / Drip!
        const drip = 1 + ((this.viz.kick * 3) | 0);
        for (let y = SH - 1; y >= drip; y--) {
          const dst = (y + BY) * FW + BX, src = (y - drip + BY) * FW + BX;
          for (let x = 0; x < SW; x++) {
            if (this.pix[dst + x] === PAL[0] && (((x * 7 + y) & 3) !== 0)) {
              this.pix[dst + x] = this.trailPix[src + x];
            }
          }
        }
      } else if (r.feedbackMode === 3) {
        // High-contrast Ghost Echo Trails on black areas!
        for (let y = 0; y < SH; y++) {
          const off = (y + BY) * FW + BX;
          for (let x = 0; x < SW; x++) {
            if (this.pix[off + x] === PAL[0] && (((x ^ y) & 1) === 0)) {
              this.pix[off + x] = this.trailPix[off + x];
            }
          }
        }
      }
      this.trailPix.set(this.pix);

      // 7. Extreme Contrast & Rendering Styles (1-Bit Mono, BASIC Blue, Chunky 160x200, Palette Cycle!)
      if (r.renderStyle === 1) {
        // Stark 1-Bit High-Contrast Monochrome!
        const ink = PAL[RAMPS[r.rampFx][RAMPS[r.rampFx].length - 2]];
        for (let y = 0; y < SH; y++) {
          const off = (y + BY) * FW + BX;
          for (let x = 0; x < SW; x++) {
            const p = this.pix[off + x];
            const lum = (p & 0xFF) + ((p >> 8) & 0xFF) + ((p >> 16) & 0xFF);
            this.pix[off + x] = lum > 310 ? ink : PAL[0];
          }
        }
      } else if (r.renderStyle === 2) {
        // Classic C64 BASIC Blue Monochrome!
        for (let y = 0; y < SH; y++) {
          const off = (y + BY) * FW + BX;
          for (let x = 0; x < SW; x++) {
            const p = this.pix[off + x];
            const lum = (p & 0xFF) + ((p >> 8) & 0xFF) + ((p >> 16) & 0xFF);
            this.pix[off + x] = lum > 460 ? PAL[1] : (lum > 220 ? PAL[14] : PAL[6]);
          }
        }
      } else if (r.renderStyle === 3) {
        // Authentic C64 160x200 Fat Multicolor Double-Wide Pixels!
        for (let y = 0; y < SH; y++) {
          const off = (y + BY) * FW + BX;
          for (let x = 0; x < SW; x += 2) this.pix[off + x + 1] = this.pix[off + x];
        }
      }
    }

    // C64 BASIC Blue Screen Rapid-Code -> Warping into Visualization sequence!
    applyBasicCodeWarp() {
      if (this.basicWarpT >= 1.0) return;
      const p = this.basicWarpT;
      // Save live visualization into splitPix, render C64 BASIC scrolling code into pix, then warp!
      this.splitPix.set(this.pix);
      this.drawBasicCodeScreen(PAL[6], PAL[14], 105 + p * 180);

      // Authentic C64 BASIC light-blue border that melts into live IRQ border as p -> 1!
      for (let y = 0; y < FH; y++) {
        const isTB = (y < BY || y >= BY + SH);
        const rowOff = y * FW;
        if (p < 0.45) {
          if (isTB) this.pix.fill(PAL[14], rowOff, rowOff + FW);
          else { this.pix.fill(PAL[14], rowOff, rowOff + BX); this.pix.fill(PAL[14], rowOff + BX + SW, rowOff + FW); }
        }
      }

      // Phase 2 (p > 0.35): Scanlines start waving wildly & zooming/melting into the live visualization!
      if (p > 0.35) {
        const wp = (p - 0.35) / 0.65; // 0..1 warp intensity
        const waveAmp = wp * wp * 48;
        const thresh = Math.floor(wp * 16);
        for (let y = 0; y < SH; y++) {
          const off = (y + BY) * FW + BX;
          const shift = Math.round(Math.sin(y * 0.11 + this.time * 14) * waveAmp);
          this.scratchRow.set(this.pix.subarray(off, off + SW));
          const by = (y & 3) << 2;
          for (let x = 0; x < SW; x++) {
            const distFromCenter = Math.hypot((x - SW * 0.5) / 160, (y - SH * 0.5) / 100);
            const reveal = wp * 1.45 - distFromCenter * 0.55;
            if (reveal > (BAYER4[by | (x & 3)] / 16) || BAYER4[by | (x & 3)] < thresh - 3) {
              this.pix[off + x] = this.splitPix[off + x];
            } else {
              this.pix[off + x] = this.scratchRow[(x + shift + SW) % SW];
            }
          }
        }
      }
    }

    // Open-border VIC-II IRQ rasters (5 distinct generative border modes)
    drawOpenBorders() {
      const r = this.recipe;
      const ramp = RAMPS[r.rampBg];
      const kick = this.viz.kick, snare = this.viz.snare, flash = this.viz.sectionPulse;
      const t = this.time;

      for (let y = 0; y < FH; y++) {
        const isTB = (y < BY || y >= BY + SH);
        let col = PAL[0];
        if (flash > 0.35 || r.borderMode === 1) {
          const stripe = ((y * 0.42 + t * (flash > 0.35 ? 60 : 22)) | 0) % ramp.length;
          col = PAL[ramp[stripe < 0 ? 0 : stripe]];
        } else if (r.borderMode === 2) {
          const v = this.regs[y % 25] / 255;
          col = PAL[ramp[Math.min(ramp.length - 1, Math.floor(v * ramp.length))]];
        } else if (r.borderMode === 3) {
          col = (((y * 13 + ((t * 40) | 0)) & 7) === 0 && (kick > 0.25 || snare > 0.25)) ? PAL[ramp[ramp.length - 2]] : PAL[0];
        } else {
          const barY1 = Math.sin(t * 2.6) * 10 + 18;
          const barY2 = FH - 18 - Math.cos(t * 2.2) * 10;
          const d = Math.min(Math.abs(y - barY1), Math.abs(y - barY2));
          const thick = 4 + kick * 8 + this.viz.leadBend * 5;
          if (d < thick) col = PAL[ramp[Math.min(ramp.length - 1, Math.floor((1 - d / thick) * ramp.length))]];
          else col = (r.borderMode === 4 && (y & 1)) ? PAL[ramp[1]] : PAL[0];
        }
        const rowOff = y * FW;
        if (isTB) this.pix.fill(col, rowOff, rowOff + FW);
        else {
          this.pix.fill(col, rowOff, rowOff + BX);
          this.pix.fill(col, rowOff + BX + SW, rowOff + FW);
        }
      }
    }

    applyWipe() {
      if (this.wipeT >= 1.0) return;
      const p = this.wipeT;
      if (this.wipeMode === 0) {
        const cutY = (p * FH) | 0;
        for (let y = cutY; y < FH; y++) this.pix.set(this.prevPix.subarray(y * FW, (y + 1) * FW), y * FW);
        if (cutY >= 0 && cutY < FH) this.pix.fill(PAL[1], cutY * FW, (cutY + 1) * FW);
      } else if (this.wipeMode === 1) {
        const h = (p * 16) | 0;
        for (let y = 0; y < FH; y++) if ((y & 15) >= h) this.pix.set(this.prevPix.subarray(y * FW, (y + 1) * FW), y * FW);
      } else if (this.wipeMode === 2) {
        const r2 = (p * Math.hypot(FW * 0.5, FH * 0.5)) ** 2;
        for (let y = 0; y < FH; y++) {
          const dy = y - FH * 0.5, off = y * FW;
          for (let x = 0; x < FW; x++) if ((x - FW * 0.5) ** 2 + dy * dy > r2) this.pix[off + x] = this.prevPix[off + x];
        }
      } else if (this.wipeMode === 3) {
        const thresh = (p * 16) | 0;
        for (let y = 0; y < FH; y++) {
          const off = y * FW, by = (y & 3) << 2;
          for (let x = 0; x < FW; x++) if (BAYER4[by | (x & 3)] >= thresh) this.pix[off + x] = this.prevPix[off + x];
        }
      } else {
        // Horizontal glitch-strip wipe!
        const cutX = (p * FW) | 0;
        for (let y = 0; y < FH; y++) {
          const jit = Math.min(FW, Math.max(0, cutX + (((y * 17) & 31) - 16)));
          const off = y * FW;
          if (jit < FW) this.pix.set(this.prevPix.subarray(off + jit, off + FW), off + jit);
        }
      }
    }

    render(dt, vpW, vpH) {
      this.time += dt;
      this.userYaw += this.yawVel * dt;
      this.userPitch += this.pitchVel * dt;
      this.yawVel *= Math.exp(-dt * 4.5);
      this.pitchVel *= Math.exp(-dt * 4.5);
      this.spinBoost *= Math.exp(-dt * 2.8);
      if (this.wipeT < 1.0) this.wipeT = Math.min(1.0, this.wipeT + dt * 1.45);
      if (this.basicWarpT < 1.0) this.basicWarpT = Math.min(1.0, this.basicWarpT + dt * 0.24);
      if (this.recipe.renderStyle === 4 && ((this.time * 8) | 0) !== (((this.time - dt) * 8) | 0)) {
        this.recipe.rampBg = (this.recipe.rampBg + 1) % RAMPS.length;
      }

      if (this.splashActive) {
        this.renderSplashFrame(dt);
      } else if (this.recipe.sceneClass === 'anchor') {
        this.renderAnchor();
        this.drawOpenBorders();
        this.applyBasicCodeWarp();
        this.applyWipe();
      } else {
        // Monumental Hero OR Full-Bleed Spectacle (clean figure-ground separation!)
        if (this.recipe.layoutMode === 1) {
          const savedBg = this.recipe.bgType;
          this.recipe.bgType = this.recipe.bgType2;
          this.renderBackdrop();
          this.splitPix.set(this.pix);
          this.recipe.bgType = savedBg;
          this.renderBackdrop();
          this.renderHero();
          const splitY = (SH * 0.58 + Math.sin(this.time * 1.6) * 10) | 0;
          for (let y = splitY; y < SH; y++) {
            const off = (y + BY) * FW + BX;
            this.pix.set(this.splitPix.subarray(off, off + SW), off);
          }
          for (let dy = -2; dy <= 2; dy++) {
            const ry = splitY + dy;
            if (ry >= 0 && ry < SH) {
              const off = (ry + BY) * FW + BX;
              this.pix.fill(dy === 0 ? PAL[1] : PAL[RAMPS[this.recipe.rampFx][2]], off, off + SW);
            }
          }
        } else {
          this.renderBackdrop();
          this.renderHero();
          if (this.recipe.layoutMode === 2) {
            const wx = (SW * 0.5 - 66 + Math.sin(this.time * 1.1) * 76) | 0;
            const wy = (SH * 0.5 - 42 + Math.cos(this.time * 1.4) * 44) | 0;
            const ww = 132, wh = 84;
            for (let y = wy - 2; y <= wy + wh + 1; y++) {
              if (y < 0 || y >= SH) continue;
              const off = (y + BY) * FW + BX;
              this.pix.fill(PAL[14], off + Math.max(0, wx - 2), off + Math.min(SW, wx + ww + 2));
            }
            this.drawBasicCodeScreen(PAL[6], PAL[14], 95, Math.max(0, wx), Math.min(SW, wx + ww), Math.max(0, wy), Math.min(SH, wy + wh));
          } else if (this.recipe.layoutMode === 3) {
            const onLeft = this.recipe.heroOffX > 0;
            const x0 = onLeft ? 0 : SW - 108, x1 = onLeft ? 108 : SW;
            this.drawBasicCodeScreen(PAL[6], PAL[14], 90, x0, x1, 0, SH);
            const seam = onLeft ? 108 : SW - 109;
            for (let y = 0; y < SH; y++) this.pset(seam, y, PAL[1]);
          }
        }

        this.renderOverlays();
        this.applyPostFx();
        this.drawOpenBorders();
        this.applyBasicCodeWarp();
        this.applyWipe();
      }

      this.fbCtx.putImageData(this.imgData, 0, 0);

      if (this.canvas.width !== vpW || this.canvas.height !== vpH) {
        this.canvas.width = vpW;
        this.canvas.height = vpH;
      }
      const ctx = this.ctx;
      ctx.imageSmoothingEnabled = false;

      const scale = Math.max(vpW / FW, vpH / FH);
      const drawW = Math.ceil(FW * scale), drawH = Math.ceil(FH * scale);
      const dx = Math.floor((vpW - drawW) * 0.5), dy = Math.floor((vpH - drawH) * 0.5);
      ctx.drawImage(this.fbCanvas, dx, dy, drawW, drawH);

      // Subtle Commodore 1702 CRT scanlines
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      const scanStep = Math.max(2, Math.round(scale));
      for (let y = 0; y < vpH; y += scanStep) ctx.fillRect(0, y, vpW, Math.max(1, scanStep >> 1));

      // Subtle CRT phosphor vignette
      const vig = ctx.createRadialGradient(vpW * 0.5, vpH * 0.5, Math.min(vpW, vpH) * 0.38, vpW * 0.5, vpH * 0.5, Math.hypot(vpW, vpH) * 0.62);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.46)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, vpW, vpH);
    }
  }

  window.C64DemoRenderer = C64DemoRenderer;
})();
