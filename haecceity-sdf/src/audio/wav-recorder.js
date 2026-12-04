/**
 * Lossless 16-bit PCM Stereo WAV Recorder (`wav-recorder.js`)
 *
 * Captures raw stereo Float32 chunks posted directly from the AudioWorklet render quantum
 * and encodes a standard RIFF WAVE (.wav) Blob with zero codec loss.
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function encodeWavStereo(leftChunks, rightChunks, sampleRate = 48000) {
  let totalFrames = 0;
  for (let i = 0; i < leftChunks.length; i++) {
    totalFrames += leftChunks[i].length;
  }

  const numChannels = 2;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataBytes = totalFrames * blockAlign;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);

  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true);  // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate >>> 0, true);
  view.setUint32(28, (sampleRate * blockAlign) >>> 0, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16-bit
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let off = 44;
  // Deterministic TPDF (±1 LSB) dither prevents 16-bit quantization distortion on quiet ambient tails
  let rng = 0x51a7c3d9;
  const nextTri = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const u1 = rng / 4294967296.0;
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const u2 = rng / 4294967296.0;
    return (u1 - u2);
  };
  for (let c = 0; c < leftChunks.length; c++) {
    const chL = leftChunks[c];
    const chR = rightChunks[c] || chL;
    for (let i = 0; i < chL.length; i++) {
      const l = clamp(chL[i], -1, 1);
      const r = clamp(chR[i], -1, 1);
      const qL = clamp(Math.round(l * 32767.0 + nextTri()), -32768, 32767);
      const qR = clamp(Math.round(r * 32767.0 + nextTri()), -32768, 32767);
      view.setInt16(off, qL, true);
      view.setInt16(off + 2, qR, true);
      off += 4;
    }
  }

  return new Uint8Array(buf);
}

export class WavRecorder {
  constructor() {
    this.recording = false;
    this.startedAtMs = 0;
    this.sampleRate = 48000;
    this.leftChunks = [];
    this.rightChunks = [];
    this.dryLeftChunks = [];
    this.dryRightChunks = [];
    this.wetLeftChunks = [];
    this.wetRightChunks = [];
    this.totalFrames = 0;
  }

  start(sampleRate = 48000) {
    this.sampleRate = sampleRate || 48000;
    this.leftChunks = [];
    this.rightChunks = [];
    this.dryLeftChunks = [];
    this.dryRightChunks = [];
    this.wetLeftChunks = [];
    this.wetRightChunks = [];
    this.totalFrames = 0;
    this.startedAtMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    this.recording = true;
  }

  pushChunk(l, r, { dryL = null, dryR = null, wetL = null, wetR = null } = {}) {
    if (!this.recording || !l || !l.length) return;
    this.leftChunks.push(l instanceof Float32Array ? l : new Float32Array(l));
    this.rightChunks.push(r instanceof Float32Array ? r : new Float32Array(r || l));
    if (dryL && dryL.length) {
      this.dryLeftChunks.push(dryL instanceof Float32Array ? dryL : new Float32Array(dryL));
      this.dryRightChunks.push(dryR instanceof Float32Array ? dryR : new Float32Array(dryR || dryL));
    }
    if (wetL && wetL.length) {
      this.wetLeftChunks.push(wetL instanceof Float32Array ? wetL : new Float32Array(wetL));
      this.wetRightChunks.push(wetR instanceof Float32Array ? wetR : new Float32Array(wetR || wetL));
    }
    this.totalFrames += l.length;
  }

  getDurationSec() {
    if (this.totalFrames > 0) {
      return this.totalFrames / Math.max(1, this.sampleRate);
    }
    if (this.recording && this.startedAtMs > 0) {
      const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      return Math.max(0, (now - this.startedAtMs) / 1000);
    }
    return 0;
  }

  stopAndEncode() {
    this.recording = false;
    this.startedAtMs = 0;
    if (this.totalFrames === 0) return null;
    const bytes = encodeWavStereo(this.leftChunks, this.rightChunks, this.sampleRate);
    this.clearBuffers();
    return bytes;
  }

  stopAndEncodeStems() {
    this.recording = false;
    this.startedAtMs = 0;
    if (this.totalFrames === 0) return null;
    const master = encodeWavStereo(this.leftChunks, this.rightChunks, this.sampleRate);
    const dry = this.dryLeftChunks.length ? encodeWavStereo(this.dryLeftChunks, this.dryRightChunks, this.sampleRate) : null;
    const wet = this.wetLeftChunks.length ? encodeWavStereo(this.wetLeftChunks, this.wetRightChunks, this.sampleRate) : null;
    this.clearBuffers();
    return { master, dry, wet };
  }

  clearBuffers() {
    this.leftChunks = [];
    this.rightChunks = [];
    this.dryLeftChunks = [];
    this.dryRightChunks = [];
    this.wetLeftChunks = [];
    this.wetRightChunks = [];
    this.totalFrames = 0;
  }

  triggerDownload(bytes, prefix = 'haecceity-sdf') {
    if (!bytes || typeof document === 'undefined' || typeof Blob === 'undefined') return false;
    const blob = new Blob([bytes], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    a.href = url;
    a.download = `${prefix}-${stamp}.wav`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  }
}
