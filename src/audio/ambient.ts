import { clamp } from '../types';
import type { AudioBus } from './soundEngine';

/**
 * Continuous procedural ambient soundscape:
 * - Rising arena-edge high-voltage transformer hum, sizzle, and snap crackles
 * - Reactive chanting scrapyard robot crowd bed, vocal bursts, metal clanks, and victory cheer
 */
export class AmbientAudio {
  private initialized = false;

  private edgeMasterGain: GainNode | null = null;
  private edgeOsc1: OscillatorNode | null = null;
  private edgeOsc2: OscillatorNode | null = null;
  private edgeHumFilter: BiquadFilterNode | null = null;
  private edgeSizzleFilter: BiquadFilterNode | null = null;
  private edgeSizzleGain: GainNode | null = null;
  private edgeCrackleTimer = 0.08;

  private crowdMasterGain: GainNode | null = null;
  private crowdBedFilter: BiquadFilterNode | null = null;
  private crowdExcitement = 0;
  private chantPhase = 0;
  private chantVoiceTimer = 0.35;

  init(ctx: AudioContext, masterGain: GainNode, noiseBuffer: AudioBuffer): void {
    if (this.initialized) return;
    this.initialized = true;
    const now = ctx.currentTime;

    // 1. Rising edge electricity bus
    const edgeMaster = ctx.createGain();
    edgeMaster.gain.setValueAtTime(0.0001, now);
    edgeMaster.connect(masterGain);

    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.setValueAtTime(260, now);
    humFilter.Q.setValueAtTime(2.2, now);

    const humGain = ctx.createGain();
    humGain.gain.setValueAtTime(0.38, now);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(58, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(119, now);

    osc1.connect(humFilter);
    osc2.connect(humFilter);
    humFilter.connect(humGain);
    humGain.connect(edgeMaster);
    osc1.start(now);
    osc2.start(now);

    const sizzleSrc = ctx.createBufferSource();
    sizzleSrc.buffer = noiseBuffer;
    sizzleSrc.loop = true;

    const sizzleFilter = ctx.createBiquadFilter();
    sizzleFilter.type = 'bandpass';
    sizzleFilter.frequency.setValueAtTime(2200, now);
    sizzleFilter.Q.setValueAtTime(2.4, now);

    const sizzleGain = ctx.createGain();
    sizzleGain.gain.setValueAtTime(0.0001, now);

    sizzleSrc.connect(sizzleFilter);
    sizzleFilter.connect(sizzleGain);
    sizzleGain.connect(edgeMaster);
    sizzleSrc.start(now);

    this.edgeMasterGain = edgeMaster;
    this.edgeOsc1 = osc1;
    this.edgeOsc2 = osc2;
    this.edgeHumFilter = humFilter;
    this.edgeSizzleFilter = sizzleFilter;
    this.edgeSizzleGain = sizzleGain;

    // 2. Electronic chanting scrapyard crowd bed
    const crowdMaster = ctx.createGain();
    crowdMaster.gain.setValueAtTime(0.0001, now);
    crowdMaster.connect(masterGain);

    const crowdBedSrc = ctx.createBufferSource();
    crowdBedSrc.buffer = noiseBuffer;
    crowdBedSrc.loop = true;

    const crowdBedFilter = ctx.createBiquadFilter();
    crowdBedFilter.type = 'bandpass';
    crowdBedFilter.frequency.setValueAtTime(520, now);
    crowdBedFilter.Q.setValueAtTime(1.6, now);

    crowdBedSrc.connect(crowdBedFilter);
    crowdBedFilter.connect(crowdMaster);
    crowdBedSrc.start(now, 0.7);

    this.crowdMasterGain = crowdMaster;
    this.crowdBedFilter = crowdBedFilter;
  }

  boostCrowdExcitement(amount: number): void {
    this.crowdExcitement = Math.min(1, Math.max(this.crowdExcitement, amount));
  }

  update(
    bus: AudioBus,
    dt: number,
    edgeIntensity: number,
    paused: boolean,
    roundOver: boolean,
    muted: boolean,
  ): void {
    if (!this.initialized) return;

    const now = bus.ctx.currentTime;
    const e = paused || roundOver || muted ? 0 : clamp(edgeIntensity, 0, 1);

    if (
      this.edgeMasterGain &&
      this.edgeOsc1 &&
      this.edgeOsc2 &&
      this.edgeHumFilter &&
      this.edgeSizzleFilter &&
      this.edgeSizzleGain
    ) {
      const targetEdgeGain = e > 0.005 ? 0.025 + Math.pow(e, 1.35) * 0.16 : 0.0001;
      this.edgeMasterGain.gain.setTargetAtTime(targetEdgeGain, now, 0.055);
      this.edgeOsc1.frequency.setTargetAtTime(56 + e * 38, now, 0.055);
      this.edgeOsc2.frequency.setTargetAtTime(115 + e * 78, now, 0.055);
      this.edgeHumFilter.frequency.setTargetAtTime(220 + e * 1450, now, 0.055);
      this.edgeSizzleFilter.frequency.setTargetAtTime(1800 + e * 2400, now, 0.055);
      this.edgeSizzleGain.gain.setTargetAtTime(0.08 + e * e * 0.52, now, 0.055);
    }

    if (e > 0.12) {
      this.edgeCrackleTimer -= dt;
      if (this.edgeCrackleTimer <= 0) {
        bus.playElectricSnap(e);
        const rate = 4 + e * 12;
        this.edgeCrackleTimer = (0.55 + Math.random() * 0.9) / rate;
      }
    } else {
      this.edgeCrackleTimer = 0.05;
    }

    this.crowdExcitement = Math.max(0, this.crowdExcitement - dt * 0.6);
    const tension = clamp(
      Math.max(roundOver ? 0 : edgeIntensity, this.crowdExcitement),
      0,
      1,
    );

    this.chantPhase += dt * (1.75 + tension * 1.45) * Math.PI * 2;
    const wave = 0.5 + 0.5 * Math.sin(this.chantPhase);
    const chantPulse = 0.55 + 0.45 * wave * wave;

    if (this.crowdMasterGain && this.crowdBedFilter) {
      const targetCrowdGain =
        paused || muted ? 0.0001 : (0.022 + tension * 0.06) * chantPulse;
      this.crowdMasterGain.gain.setTargetAtTime(targetCrowdGain, now, 0.06);
      this.crowdBedFilter.frequency.setTargetAtTime(480 + tension * 680, now, 0.06);
    }

    if (!paused && !roundOver && !muted) {
      this.chantVoiceTimer -= dt * (1 + tension * 1.85);
      if (this.chantVoiceTimer <= 0) {
        this.playCrowdChantBurst(bus, tension);
        if (Math.random() < 0.35 + tension * 0.45) {
          bus.scheduleScrapClank(
            now + 0.03,
            0.02 + tension * 0.032,
            380 + Math.random() * 420,
          );
        }
        this.chantVoiceTimer = 0.45 + Math.random() * 0.45;
      }
    }
  }

  private playCrowdChantBurst(bus: AudioBus, tension: number): void {
    const { ctx, output } = bus;
    const now = ctx.currentTime;
    const syllables = tension > 0.45 ? 3 : 2;
    const baseFreq = 260 + Math.random() * 180 + tension * 95;
    const peak = 0.015 + tension * 0.028;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1050 + tension * 420, now);
    lp.connect(output);

    for (let i = 0; i < syllables; i++) {
      const t0 = now + i * (0.085 + Math.random() * 0.02);
      const dur = 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';

      const f0 = baseFreq * (i === syllables - 1 ? 1.12 : 1.0);
      osc.frequency.setValueAtTime(f0, t0);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.15, t0 + dur);

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(peak, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

      osc.connect(gain);
      gain.connect(lp);
      osc.start(t0);
      osc.stop(t0 + dur + 0.01);
    }
  }

  playCrowdVictory(bus: AudioBus, isDraw: boolean): void {
    const { ctx, output, noiseBuffer } = bus;
    this.crowdExcitement = 1.0;
    const now = ctx.currentTime;

    // 1. Electronic crowd roar swell
    if (noiseBuffer) {
      const swell = ctx.createBufferSource();
      swell.buffer = noiseBuffer;
      swell.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(1.4, now);
      bp.frequency.setValueAtTime(700, now);
      bp.frequency.linearRampToValueAtTime(1250, now + 0.35);
      bp.frequency.exponentialRampToValueAtTime(500, now + 1.35);

      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(0.001, now);
      sGain.gain.linearRampToValueAtTime(isDraw ? 0.065 : 0.10, now + 0.14);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 1.35);

      swell.connect(bp);
      bp.connect(sGain);
      sGain.connect(output);
      swell.start(now, 0.2);
      swell.stop(now + 1.38);
    }

    // 2. Flurry of robotic beeps & chirps
    const beepCount = isDraw ? 5 : 13;
    const beepLp = ctx.createBiquadFilter();
    beepLp.type = 'lowpass';
    beepLp.frequency.setValueAtTime(2200, now);
    beepLp.connect(output);

    const waveTypes: OscillatorType[] = ['triangle', 'sine', 'square'];
    for (let i = 0; i < beepCount; i++) {
      const t0 = now + 0.02 + (i / beepCount) * 1.08 + Math.random() * 0.15;
      const isTrill = i % 3 === 0;
      const dur = isTrill ? 0.12 : 0.075 + Math.random() * 0.045;
      const pitch = 460 + Math.random() * 820;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = waveTypes[i % waveTypes.length];

      if (isTrill) {
        osc.frequency.setValueAtTime(pitch, t0);
        osc.frequency.setValueAtTime(pitch * 1.25, t0 + 0.055);
      } else {
        osc.frequency.setValueAtTime(pitch, t0);
        osc.frequency.exponentialRampToValueAtTime(
          pitch * (1.18 + Math.random() * 0.25),
          t0 + dur,
        );
      }

      const peak = (osc.type === 'square' ? 0.032 : 0.052) + Math.random() * 0.016;
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(peak, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

      osc.connect(gain);
      gain.connect(beepLp);
      osc.start(t0);
      osc.stop(t0 + dur + 0.01);
    }

    // 3. Flurry of banging scrap metal
    const clankCount = isDraw ? 4 : 11;
    for (let i = 0; i < clankCount; i++) {
      const t0 = now + 0.04 + (i / clankCount) * 1.15 + Math.random() * 0.11;
      bus.scheduleScrapClank(t0, 0.05 + Math.random() * 0.045, 320 + Math.random() * 560);
    }
  }
}
