/**
 * Synced WebGL2 + HUD + Master WebAudio Clip Recorder (`clip-recorder.js`)
 *
 * Composites the live WebGL2 SDF world canvas + 2D HUD overlay canvas + subtle
 * `haecceity//sdf · disorientor.dev` corner stamp onto an offscreen canvas and records
 * a synced .webm clip (up to 15s default, or click anytime to stop & download) with zero OBS needed.
 */

export class ClipRecorder {
  constructor({ maxDurationSec = 15.0 } = {}) {
    this.maxDurationSec = maxDurationSec;
    this.recording = false;
    this.startedAtMs = 0;
    this.canvas = null;
    this.ctx = null;
    this.mediaRecorder = null;
    this.chunks = [];
    this.stream = null;
    this.onAutoStop = null;
  }

  isSupported() {
    return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined';
  }

  start({ glCanvas, hudCanvas, audioStream = null, onAutoStop = null } = {}) {
    if (this.recording) return true;
    if (!this.isSupported() || !glCanvas) return false;

    const srcW = Math.max(640, glCanvas.width || glCanvas.clientWidth || 1280);
    const srcH = Math.max(360, glCanvas.height || glCanvas.clientHeight || 720);
    // Cap recording resolution cleanly at 1280px wide for smooth 60fps raymarching during capture
    const scale = srcW > 1280 ? (1280 / srcW) : 1.0;
    const outW = Math.max(320, Math.round((srcW * scale) / 2) * 2);
    const outH = Math.max(240, Math.round((srcH * scale) / 2) * 2);

    this.canvas = document.createElement('canvas');
    this.canvas.width = outW;
    this.canvas.height = outH;
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.onAutoStop = onAutoStop;

    // Draw initial frame before captureStream starts
    this.captureFrame(glCanvas, hudCanvas);

    const videoStream = this.canvas.captureStream(30);
    const tracks = [...videoStream.getVideoTracks()];
    if (audioStream) {
      for (const at of audioStream.getAudioTracks()) tracks.push(at);
    }
    this.stream = new MediaStream(tracks);
    this.chunks = [];

    const mimeCandidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ];
    let mimeType = '';
    if (MediaRecorder.isTypeSupported) {
      for (const m of mimeCandidates) {
        if (MediaRecorder.isTypeSupported(m)) { mimeType = m; break; }
      }
    }

    try {
      this.mediaRecorder = mimeType
        ? new MediaRecorder(this.stream, { mimeType, videoBitsPerSecond: 4_500_000, audioBitsPerSecond: 192_000 })
        : new MediaRecorder(this.stream);
    } catch (_) {
      this.mediaRecorder = new MediaRecorder(this.stream);
    }

    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };

    this.recording = true;
    this.startedAtMs = performance.now();
    this.mediaRecorder.start(200);
    return true;
  }

  captureFrame(glCanvas, hudCanvas) {
    if (!this.recording || !this.ctx || !this.canvas) return;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const ctx = this.ctx;

    try {
      if (glCanvas && glCanvas.width > 0 && glCanvas.height > 0) {
        ctx.drawImage(glCanvas, 0, 0, w, h);
      }
      if (hudCanvas && hudCanvas.width > 0 && hudCanvas.height > 0) {
        ctx.drawImage(hudCanvas, 0, 0, w, h);
      }
    } catch (_) {}

    // Crisp subtle bottom-right attribution stamp for X / TikTok / Discord shares
    ctx.save();
    ctx.font = '600 14px "Departure Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    const stamp = 'haecceity//sdf · disorientor.dev';
    const tw = ctx.measureText(stamp).width + 18;
    const x = w - tw - 16;
    const y = h - 38;
    ctx.fillStyle = 'rgba(4, 7, 11, 0.68)';
    ctx.fillRect(x, y, tw, 24);
    ctx.strokeStyle = 'rgba(58, 216, 232, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, tw - 1, 23);
    ctx.fillStyle = '#d7f7f4';
    ctx.textBaseline = 'middle';
    ctx.fillText(stamp, x + 9, y + 12.5);
    ctx.restore();

    if (this.maxDurationSec > 0 && this.getDurationSec() >= this.maxDurationSec) {
      if (this.onAutoStop) this.onAutoStop();
    }
  }

  getDurationSec() {
    if (!this.recording || !this.startedAtMs) return 0;
    return Math.max(0, (performance.now() - this.startedAtMs) / 1000);
  }

  async stopAndDownload(prefix = 'haecceity-sdf-clip') {
    if (!this.recording || !this.mediaRecorder) return false;
    this.recording = false;
    const rec = this.mediaRecorder;
    this.mediaRecorder = null;

    const blob = await new Promise((resolve) => {
      rec.onstop = () => resolve(new Blob(this.chunks, { type: rec.mimeType || 'video/webm' }));
      try { rec.stop(); } catch (_) { resolve(null); }
    });

    if (this.stream) {
      for (const tr of this.stream.getVideoTracks()) tr.stop();
      this.stream = null;
    }
    this.chunks = [];
    this.canvas = null;
    this.ctx = null;

    if (!blob || blob.size < 256) return false;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    a.href = url;
    a.download = `${prefix}-${stamp}.webm`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return true;
  }
}
