/**
 * Chained Web Audio Bridge for Haecceity // SDF
 *
 * Boots and chains TWO sample-accurate AudioWorkletNodes synchronously in one render quantum:
 *   [haecceity-processor] (verbatim Haecceity DSP core)
 *             │
 *             ▼
 *   [sdf-chamber-processor] (8-Ray Hadamard FDN + 128-Byte Tape Synth + Audio-Erode Monitor)
 *             │
 *             ▼
 *   [AudioContext.destination]
 *
 * Preserves Haecceity's synchronous iOS/Safari gesture audio unlock.
 */

export class SdfHaecceityAudioBridge {
  constructor({ onHaecceityTelemetry, onChamberTelemetry, onAudioWrite, onRecChunk } = {}) {
    this.ctx = null;
    this.haecceityNode = null;
    this.chamberNode = null;
    this.ready = false;
    this.initPromise = null;
    this.silentBuffer = null;

    this.onHaecceityTelemetry = onHaecceityTelemetry;
    this.onChamberTelemetry = onChamberTelemetry;
    this.onAudioWrite = onAudioWrite;
    this.onRecChunk = onRecChunk;

    this.pendingHaecceity = [];
    this.pendingChamber = [];
  }

  ensureAudioSession() {
    try {
      if ('audioSession' in navigator && navigator.audioSession && navigator.audioSession.type !== 'playback') {
        navigator.audioSession.type = 'playback';
      }
    } catch (_) {}
  }

  ensureContext() {
    this.ensureAudioSession();
    if (this.ctx && this.ctx.state !== 'closed') return this.ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
    } catch (_) {
      this.ctx = new AudioCtx();
    }
    this.silentBuffer = null;
    return this.ctx;
  }

  unlock() {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state === 'closed') return;
    if (ctx.state !== 'running') {
      ctx.resume().catch(() => {});
      try {
        if (!this.silentBuffer) {
          this.silentBuffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
        }
        const src = ctx.createBufferSource();
        src.buffer = this.silentBuffer;
        src.connect(ctx.destination);
        src.start(0);
      } catch (_) {}
    }
  }

  async init() {
    this.unlock();
    if (this.ready) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        const ctx = this.ensureContext();
        if (!ctx) throw new Error('Web Audio API unavailable');
        if (!ctx.audioWorklet || !window.AudioWorkletNode) {
          throw new Error('AudioWorklet unavailable');
        }

        const haecceityUrl = new URL('../../../haecceity/src/audio/haecceity-worklet.js?v=9', import.meta.url).href;
        const chamberUrl = new URL('./sdf-chamber-worklet.js?v=9', import.meta.url).href;

        await Promise.all([
          ctx.audioWorklet.addModule(haecceityUrl),
          ctx.audioWorklet.addModule(chamberUrl),
        ]);

        this.haecceityNode = new AudioWorkletNode(ctx, 'haecceity-processor', {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
        });

        this.chamberNode = new AudioWorkletNode(ctx, 'sdf-chamber-processor', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [2],
        });

        this.haecceityNode.onprocessorerror = (err) => {
          console.error('Haecceity core worklet error:', err);
        };
        this.chamberNode.onprocessorerror = (err) => {
          console.error('SDF Chamber worklet error:', err);
        };

        this.haecceityNode.port.onmessage = (e) => {
          if (e.data?.type === 'telemetry' && this.onHaecceityTelemetry) {
            this.onHaecceityTelemetry(e.data);
          }
        };

        this.chamberNode.port.onmessage = (e) => {
          const d = e.data;
          if (!d) return;
          if (d.type === 'chamberTelemetry' && this.onChamberTelemetry) {
            this.onChamberTelemetry(d);
          } else if (d.type === 'audioWrite' && this.onAudioWrite) {
            this.onAudioWrite(d);
          } else if (d.type === 'recChunk' && this.onRecChunk) {
            this.onRecChunk(d);
          }
        };

        // Route Haecceity Web via a unity-gain dry bypass gate PLUS parallel 3D SDF acoustic chamber send
        // into a transparent peak safety limiter before ctx.destination so dry+wet summing never hard-clips!
        // When Tape Stop / Beat Repeat / DJ Filter is engaged, dryGainNode smoothly dips to 0 in 8ms.
        this.dryGainNode = ctx.createGain();
        this.dryGainNode.gain.value = 1.0;

        this.masterLimiter = ctx.createDynamicsCompressor();
        this.masterLimiter.threshold.value = -1.0;
        this.masterLimiter.knee.value = 2.0;
        this.masterLimiter.ratio.value = 16.0;
        this.masterLimiter.attack.value = 0.002;
        this.masterLimiter.release.value = 0.06;

        this.haecceityNode.connect(this.dryGainNode);
        this.dryGainNode.connect(this.masterLimiter);
        this.haecceityNode.connect(this.chamberNode);
        this.chamberNode.connect(this.masterLimiter);
        this.masterLimiter.connect(ctx.destination);

        this.captureDest = null;
        this.ready = true;

        for (const msg of this.pendingHaecceity) {
          this.haecceityNode.port.postMessage(msg);
        }
        this.pendingHaecceity.length = 0;

        for (const msg of this.pendingChamber) {
          this.chamberNode.port.postMessage(msg);
        }
        this.pendingChamber.length = 0;

        if (ctx.state !== 'running' && ctx.state !== 'closed') {
          ctx.resume().catch(() => {});
        }
      } catch (err) {
        this.initPromise = null;
        throw err;
      }
    })();

    return this.initPromise;
  }

  sendHaecceity(msg) {
    if (this.ready && this.haecceityNode) {
      this.haecceityNode.port.postMessage(msg);
    } else {
      this.pendingHaecceity.push(msg);
    }
  }

  sendChamber(msg) {
    if (this.ready && this.chamberNode) {
      this.chamberNode.port.postMessage(msg);
    } else {
      this.pendingChamber.push(msg);
    }
  }

  getMasterBus() {
    return this.masterLimiter || this.ctx?.destination || null;
  }

  getMasterCaptureStream() {
    if (!this.ctx || !this.masterLimiter || typeof this.ctx.createMediaStreamDestination !== 'function') {
      return null;
    }
    if (!this.captureDest) {
      this.captureDest = this.ctx.createMediaStreamDestination();
      this.masterLimiter.connect(this.captureDest);
    }
    return this.captureDest.stream;
  }

  setPerfBypassDry(bypass) {
    if (!this.ctx || !this.dryGainNode) return;
    const now = this.ctx.currentTime;
    const target = bypass ? 0.0 : 1.0;
    try {
      this.dryGainNode.gain.cancelScheduledValues(now);
      this.dryGainNode.gain.setTargetAtTime(target, now, 0.008);
    } catch (_) {
      this.dryGainNode.gain.value = target;
    }
  }
}
