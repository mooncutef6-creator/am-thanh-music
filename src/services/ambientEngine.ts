import type { AmbientKey } from '../types';

/**
 * Pure Web Audio API ambient sound generator (rain, brown noise, ocean waves, soft fireplace).
 * Runs client-side with zero audio downloads — great for layering under music or sleeping.
 */
class AmbientEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private active = new Map<AmbientKey, { gain: GainNode; cleanup: () => void }>();

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, type: 'white' | 'pink' | 'brown'): AudioBuffer {
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const output = buffer.getChannelData(0);

    if (type === 'white') {
      for (let i = 0; i < length; i++) output[i] = Math.random() * 2 - 1;
    } else if (type === 'pink') {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.08;
        b6 = w * 0.115926;
      }
    } else {
      let lastOut = 0.0;
      for (let i = 0; i < length; i++) {
        const w = Math.random() * 2 - 1;
        output[i] = (lastOut + 0.02 * w) / 1.02;
        lastOut = output[i];
        output[i] *= 2.4;
      }
    }
    return buffer;
  }

  public setLevel(key: AmbientKey, level: number): void {
    const clamped = Math.max(0, Math.min(1, level));
    if (clamped <= 0.005) {
      this.stopChannel(key);
      return;
    }
    const existing = this.active.get(key);
    if (existing && this.ctx) {
      existing.gain.gain.setTargetAtTime(clamped * 0.45, this.ctx.currentTime, 0.08);
      return;
    }
    this.startChannel(key, clamped);
  }

  private startChannel(key: AmbientKey, level: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(this.masterGain);
    gain.gain.setTargetAtTime(level * 0.45, ctx.currentTime, 0.15);

    const nodes: AudioNode[] = [gain];
    const sources: AudioScheduledSourceNode[] = [];
    let intervalId: number | null = null;

    if (key === 'rain') {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, 'pink');
      src.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 380;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;
      src.connect(hp).connect(lp).connect(gain);
      src.start();
      sources.push(src);
      nodes.push(hp, lp);
    } else if (key === 'brown') {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, 'brown');
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 320;
      src.connect(lp).connect(gain);
      src.start();
      sources.push(src);
      nodes.push(lp);
    } else if (key === 'ocean') {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, 'brown');
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 520;
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.11;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 260;
      lfo.connect(lfoGain).connect(lp.frequency);
      src.connect(lp).connect(gain);
      src.start();
      lfo.start();
      sources.push(src, lfo);
      nodes.push(lp, lfoGain);
    } else if (key === 'fire') {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, 'brown');
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.value = 180;
      lp.Q.value = 0.7;
      src.connect(lp).connect(gain);
      src.start();
      sources.push(src);
      nodes.push(lp);

      // Gentle crackle pops
      intervalId = window.setInterval(() => {
        if (!this.ctx || !this.active.has('fire')) return;
        if (Math.random() > 0.35) return;
        const pop = this.ctx.createOscillator();
        const popGain = this.ctx.createGain();
        pop.type = 'triangle';
        pop.frequency.value = 800 + Math.random() * 1600;
        const now = this.ctx.currentTime;
        popGain.gain.setValueAtTime(0.0001, now);
        popGain.gain.linearRampToValueAtTime(0.08 * Math.random(), now + 0.004);
        popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
        pop.connect(popGain).connect(gain);
        pop.start(now);
        pop.stop(now + 0.04);
      }, 220);
    }

    this.active.set(key, {
      gain,
      cleanup: () => {
        if (intervalId !== null) window.clearInterval(intervalId);
        for (const s of sources) {
          try {
            s.stop();
          } catch {
            // Already stopped
          }
        }
        for (const n of nodes) {
          try {
            n.disconnect();
          } catch {
            // Ignore
          }
        }
      },
    });
  }

  public stopChannel(key: AmbientKey): void {
    const entry = this.active.get(key);
    if (!entry) return;
    if (this.ctx) {
      entry.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.06);
      window.setTimeout(() => {
        entry.cleanup();
      }, 180);
    } else {
      entry.cleanup();
    }
    this.active.delete(key);
  }

  public setMasterMultiplier(mult: number): void {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1, mult)), this.ctx.currentTime, 0.08);
    }
  }

  public stopAll(): void {
    Array.from(this.active.keys()).forEach((k) => this.stopChannel(k));
  }
}

export const ambientEngine = new AmbientEngine();
