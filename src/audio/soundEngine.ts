import type { SimEvent } from '../types';
import { AmbientAudio } from './ambient';
import {
  playBlock,
  playCreditsGain,
  playDash,
  playDropImpact,
  playElectrocute,
  playEnergyReady,
  playExplosion,
  playGodActivate,
  playGodBlast,
  playGodSwing,
  playHit,
  playPurchase,
  playRimPowerDown,
  playRimPowerUp,
  playRingOut,
  playScrapDump,
  playSell,
  playUpgrade,
} from './sfx';

/**
 * Shared audio graph primitives and master bus context passed to ambient & SFX modules.
 */
export interface AudioBus {
  readonly ctx: AudioContext;
  readonly output: AudioNode;
  readonly noiseBuffer: AudioBuffer | null;
  playElectricSnap(intensity: number, startOffset?: number): void;
  scheduleScrapClank(startTime: number, peakGain: number, baseFreq: number): void;
  playNoiseBurst(opts: NoiseBurstOptions): void;
}

export interface NoiseBurstOptions {
  startTime: number;
  duration: number;
  filterType: BiquadFilterType;
  freqStart: number;
  freqMid?: { value: number; at: number };
  freqEnd?: number;
  q?: number;
  gainPeak: number;
  gainEnd?: number;
  stopPadding?: number;
  offsetMax?: number;
}

/**
 * Procedural Web Audio API sound engine: manages AudioContext lifecycle,
 * master compressor bus, shared noise/electric/metal primitives, continuous ambient,
 * and one-shot combat / God Mode SFX routing.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private ambient = new AmbientAudio();
  private lastScrapDumpTime = 0;

  constructor() {
    const unlock = () => {
      this.ensureBus();
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.03);
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 2.0);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private buildBus(ctx: AudioContext, output: AudioNode): AudioBus {
    return {
      ctx,
      output,
      noiseBuffer: this.noiseBuffer,
      playElectricSnap: (intensity, startOffset = 0) =>
        this.playElectricSnap(ctx, output, intensity, startOffset),
      scheduleScrapClank: (startTime, peakGain, baseFreq) =>
        this.scheduleScrapClank(ctx, output, startTime, peakGain, baseFreq),
      playNoiseBurst: (opts) => this.playNoiseBurst(ctx, output, opts),
    };
  }

  private ensureBus(): AudioBus | null {
    if (!this.ctx && this.muted) return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();
      this.ctx = ctx;
      this.noiseBuffer = this.createNoiseBuffer(ctx);

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 1;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 12;
      comp.ratio.value = 4;
      comp.attack.value = 0.005;
      comp.release.value = 0.12;

      master.connect(comp);
      comp.connect(ctx.destination);

      this.masterGain = master;
      this.compressor = comp;
      this.ambient.init(ctx, master, this.noiseBuffer);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (this.muted) return null;
    const out = this.masterGain ?? this.compressor;
    if (!out) return null;
    return this.buildBus(this.ctx, out);
  }

  private playNoiseBurst(
    ctx: AudioContext,
    out: AudioNode,
    opts: NoiseBurstOptions,
  ): void {
    if (!this.noiseBuffer) return;

    const {
      startTime,
      duration,
      filterType,
      freqStart,
      freqMid,
      freqEnd,
      q,
      gainPeak,
      gainEnd = 0.001,
      stopPadding = 0.01,
      offsetMax = 1.5,
    } = opts;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqStart, startTime);
    if (freqMid) {
      filter.frequency.exponentialRampToValueAtTime(freqMid.value, startTime + freqMid.at);
    }
    if (freqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(freqEnd, startTime + duration);
    }
    if (q !== undefined) {
      filter.Q.setValueAtTime(q, startTime);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, startTime);
    gain.gain.exponentialRampToValueAtTime(gainEnd, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(startTime, Math.random() * offsetMax, duration + stopPadding);
    src.stop(startTime + duration + stopPadding);
  }

  private playElectricSnap(
    ctx: AudioContext,
    out: AudioNode,
    intensity: number,
    startOffset = 0,
  ): void {
    if (!this.noiseBuffer || this.muted) return;

    const now = ctx.currentTime + startOffset;
    const dur = 0.016 + Math.random() * 0.012;

    this.playNoiseBurst(ctx, out, {
      startTime: now,
      duration: dur,
      filterType: 'bandpass',
      freqStart: 2400 + Math.random() * 2400,
      q: 2.6,
      gainPeak: 0.025 + intensity * 0.055,
      offsetMax: 1.6,
    });

    const osc = ctx.createOscillator();
    const zGain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520 + Math.random() * 540, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + dur);
    zGain.gain.setValueAtTime(0.014 + intensity * 0.028, now);
    zGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(zGain);
    zGain.connect(out);
    osc.start(now);
    osc.stop(now + dur + 0.005);
  }

  private scheduleScrapClank(
    ctx: AudioContext,
    out: AudioNode,
    startTime: number,
    peakGain: number,
    baseFreq: number,
  ): void {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2100, startTime);
    filter.Q.setValueAtTime(1.5, startTime);
    filter.connect(out);

    const ratios = [1.0, 1.56, 2.31];
    const weights = [0.65, 0.45, 0.28];
    const decay = 0.07 + Math.random() * 0.045;

    for (let i = 0; i < ratios.length; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(baseFreq * ratios[i], startTime);
      osc.frequency.exponentialRampToValueAtTime(
        baseFreq * ratios[i] * 0.94,
        startTime + decay,
      );
      g.gain.setValueAtTime(peakGain * weights[i], startTime);
      g.gain.exponentialRampToValueAtTime(0.001, startTime + decay);
      osc.connect(g);
      g.connect(filter);
      osc.start(startTime);
      osc.stop(startTime + decay + 0.01);
    }

    this.playNoiseBurst(ctx, out, {
      startTime,
      duration: 0.025,
      filterType: 'bandpass',
      freqStart: 1600,
      q: 1.8,
      gainPeak: peakGain * 0.65,
      stopPadding: 0.005,
    });
  }

  boostCrowdExcitement(amount: number): void {
    this.ambient.boostCrowdExcitement(amount);
  }

  playRimPowerDown(): void {
    const bus = this.ensureBus();
    if (bus) playRimPowerDown(bus);
  }

  playRimPowerUp(): void {
    const bus = this.ensureBus();
    if (bus) playRimPowerUp(bus);
  }

  playScrapDump(): void {
    const bus = this.ensureBus();
    if (!bus) return;
    const now = bus.ctx.currentTime;
    if (now - this.lastScrapDumpTime < 0.12) return;
    this.lastScrapDumpTime = now;
    playScrapDump(bus);
  }

  updateAmbient(
    dt: number,
    edgeIntensity: number,
    paused: boolean,
    roundOver: boolean,
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const out = this.masterGain ?? this.compressor;
    if (!out) return;
    this.ambient.update(
      this.buildBus(this.ctx, out),
      dt,
      edgeIntensity,
      paused,
      roundOver,
      this.muted,
    );
  }

  playCreditsGain(): void {
    const bus = this.ensureBus();
    if (bus) playCreditsGain(bus);
  }

  playPurchase(): void {
    const bus = this.ensureBus();
    if (bus) playPurchase(bus);
  }

  playUpgrade(): void {
    const bus = this.ensureBus();
    if (bus) playUpgrade(bus);
  }

  playSell(): void {
    const bus = this.ensureBus();
    if (bus) playSell(bus);
  }

  ingestEvents(events: SimEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'hit': {
          const bus = this.ensureBus();
          if (bus) playHit(bus, ev.heavy, Boolean(ev.godMode));
          this.boostCrowdExcitement(ev.godMode ? 0.72 : ev.heavy ? 0.55 : 0.3);
          break;
        }
        case 'jab_active':
          if (ev.godMode) {
            const bus = this.ensureBus();
            if (bus) playGodSwing(bus, false);
          }
          break;
        case 'push_active':
          if (ev.godMode) {
            const bus = this.ensureBus();
            if (bus) playGodSwing(bus, true);
          }
          break;
        case 'blocked_hit': {
          const bus = this.ensureBus();
          if (bus) playBlock(bus);
          this.boostCrowdExcitement(0.35);
          break;
        }
        case 'dash_start': {
          const bus = this.ensureBus();
          if (bus) playDash(bus);
          break;
        }
        case 'ring_out': {
          const bus = this.ensureBus();
          if (bus) {
            playElectrocute(bus);
            playRingOut(bus);
          }
          break;
        }
        case 'ko_explode': {
          const bus = this.ensureBus();
          if (bus) playExplosion(bus);
          break;
        }
        case 'round_end': {
          const bus = this.ensureBus();
          if (bus) this.ambient.playCrowdVictory(bus, ev.winner === 'draw');
          break;
        }
        case 'energy_full': {
          const bus = this.ensureBus();
          if (bus) playEnergyReady(bus);
          break;
        }
        case 'god_activate_start': {
          const bus = this.ensureBus();
          if (bus) playGodActivate(bus);
          break;
        }
        case 'god_blast': {
          const bus = this.ensureBus();
          if (bus) {
            this.boostCrowdExcitement(0.85);
            playGodBlast(bus);
          }
          break;
        }
        case 'drop_land': {
          const bus = this.ensureBus();
          if (bus) playDropImpact(bus);
          break;
        }
        default:
          break;
      }
    }
  }
}
