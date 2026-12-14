import { clamp } from './types';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  // Continuous ambient graph nodes
  private ambientInitialized = false;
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

  constructor() {
    const unlock = () => {
      this.ensureContext();
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : 1,
        this.ctx.currentTime,
        0.03,
      );
    }
  }

  private ensureContext(): AudioContext | null {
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
      this.initAmbientNodes(ctx);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (this.muted) return null;
    return this.ctx;
  }

  private get output(): AudioNode | null {
    return this.masterGain ?? this.compressor;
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

  private initAmbientNodes(ctx: AudioContext): void {
    if (this.ambientInitialized || !this.masterGain || !this.noiseBuffer) return;
    this.ambientInitialized = true;
    const now = ctx.currentTime;

    // 1. Rising edge electricity bus (low transformer hum + high voltage sizzle)
    const edgeMaster = ctx.createGain();
    edgeMaster.gain.setValueAtTime(0.0001, now);
    edgeMaster.connect(this.masterGain);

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
    sizzleSrc.buffer = this.noiseBuffer;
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
    crowdMaster.connect(this.masterGain);

    const crowdBedSrc = ctx.createBufferSource();
    crowdBedSrc.buffer = this.noiseBuffer;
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

  updateAmbient(
    dt: number,
    edgeIntensity: number,
    paused: boolean,
    roundOver: boolean,
  ): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.ambientInitialized) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 1. Edge electricity hum & crackles
    const e = paused || roundOver || this.muted ? 0 : clamp(edgeIntensity, 0, 1);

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
        this.playElectricSnap(e);
        const rate = 4 + e * 12; // ~4/s up to ~16/s
        this.edgeCrackleTimer = (0.55 + Math.random() * 0.9) / rate;
      }
    } else {
      this.edgeCrackleTimer = 0.05;
    }

    // 2. Electronic chanting scrapyard crowd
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
        paused || this.muted ? 0.0001 : (0.022 + tension * 0.06) * chantPulse;
      this.crowdMasterGain.gain.setTargetAtTime(targetCrowdGain, now, 0.06);
      this.crowdBedFilter.frequency.setTargetAtTime(480 + tension * 680, now, 0.06);
    }

    if (!paused && !roundOver && !this.muted) {
      this.chantVoiceTimer -= dt * (1 + tension * 1.85);
      if (this.chantVoiceTimer <= 0) {
        this.playCrowdChantBurst(tension);
        if (Math.random() < 0.35 + tension * 0.45) {
          this.scheduleScrapClank(
            ctx,
            now + 0.03,
            0.02 + tension * 0.032,
            380 + Math.random() * 420,
          );
        }
        this.chantVoiceTimer = 0.45 + Math.random() * 0.45;
      }
    }
  }

  private playElectricSnap(intensity: number, startOffset = 0): void {
    const ctx = this.ctx;
    const out = this.output;
    if (!ctx || !out || !this.noiseBuffer || this.muted) return;

    const now = ctx.currentTime + startOffset;
    const dur = 0.016 + Math.random() * 0.012;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2400 + Math.random() * 2400, now);
    filter.Q.setValueAtTime(2.6, now);

    const gain = ctx.createGain();
    const peak = 0.025 + intensity * 0.055;
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(now, Math.random() * 1.6, dur + 0.01);
    src.stop(now + dur + 0.01);

    // Subtle sharp micro-zap pulse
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

  private playCrowdChantBurst(tension: number): void {
    const ctx = this.ctx;
    const out = this.output;
    if (!ctx || !out || this.muted) return;

    const now = ctx.currentTime;
    const syllables = tension > 0.45 ? 3 : 2;
    const baseFreq = 260 + Math.random() * 180 + tension * 95;
    const peak = 0.015 + tension * 0.028;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1050 + tension * 420, now);
    lp.connect(out);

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

  private scheduleScrapClank(
    ctx: AudioContext,
    startTime: number,
    peakGain: number,
    baseFreq: number,
  ): void {
    const out = this.output;
    if (!out) return;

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

    if (this.noiseBuffer) {
      const click = ctx.createBufferSource();
      click.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1600, startTime);
      bp.Q.setValueAtTime(1.8, startTime);

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(peakGain * 0.65, startTime);
      ng.gain.exponentialRampToValueAtTime(0.001, startTime + 0.025);

      click.connect(bp);
      bp.connect(ng);
      ng.connect(out);
      click.start(startTime, Math.random() * 1.5, 0.03);
      click.stop(startTime + 0.03);
    }
  }

  playCrowdVictory(isDraw: boolean): void {
    const ctx = this.ensureContext();
    const out = this.output;
    if (!ctx || !out) return;

    this.crowdExcitement = 1.0;
    const now = ctx.currentTime;

    // 1. Electronic crowd roar swell
    if (this.noiseBuffer) {
      const swell = ctx.createBufferSource();
      swell.buffer = this.noiseBuffer;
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
      sGain.connect(out);
      swell.start(now, 0.2);
      swell.stop(now + 1.38);
    }

    // 2. Flurry of robotic beeps & chirps ("пиликанье")
    const beepCount = isDraw ? 5 : 13;
    const beepLp = ctx.createBiquadFilter();
    beepLp.type = 'lowpass';
    beepLp.frequency.setValueAtTime(2200, now);
    beepLp.connect(out);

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

    // 3. Flurry of banging scrap metal ("стук железяк")
    const clankCount = isDraw ? 4 : 11;
    for (let i = 0; i < clankCount; i++) {
      const t0 = now + 0.04 + (i / clankCount) * 1.15 + Math.random() * 0.11;
      const freq = 320 + Math.random() * 560;
      const peak = 0.05 + Math.random() * 0.045;
      this.scheduleScrapClank(ctx, t0, peak, freq);
    }
  }

  playHit(heavy: boolean, godMode = false): void {
    const ctx = this.ensureContext();
    const out = this.output;
    if (!ctx || !out) return;

    const now = ctx.currentTime;
    const pVar = 0.94 + Math.random() * 0.12;

    // Layer 1: Weighty low mechanical thud (deeper & heavier in God Mode)
    const subDur = godMode ? (heavy ? 0.28 : 0.20) : heavy ? 0.18 : 0.12;
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(
      (godMode ? (heavy ? 128 : 158) : heavy ? 115 : 145) * pVar,
      now,
    );
    subOsc.frequency.exponentialRampToValueAtTime(
      (godMode ? (heavy ? 24 : 30) : heavy ? 32 : 44) * pVar,
      now + subDur,
    );

    subGain.gain.setValueAtTime(
      godMode ? (heavy ? 0.56 : 0.42) : heavy ? 0.36 : 0.25,
      now,
    );
    subGain.gain.exponentialRampToValueAtTime(0.001, now + subDur);

    subOsc.connect(subGain);
    subGain.connect(out);
    subOsc.start(now);
    subOsc.stop(now + subDur + 0.01);

    // Layer 2: Metallic clang (brighter & punchier in God Mode)
    const metalBase = (heavy ? 245 : 330) * pVar;
    const metalFilter = ctx.createBiquadFilter();
    metalFilter.type = 'lowpass';
    metalFilter.Q.setValueAtTime(godMode ? 2.4 : 1.8, now);
    metalFilter.frequency.setValueAtTime(
      godMode ? (heavy ? 2200 : 2700) : heavy ? 1050 : 1350,
      now,
    );
    metalFilter.frequency.exponentialRampToValueAtTime(
      godMode ? 620 : 420,
      now + (godMode ? (heavy ? 0.22 : 0.15) : heavy ? 0.15 : 0.10),
    );
    metalFilter.connect(out);

    const ratios = [1.0, 1.48, 2.17];
    const weights = [0.55, 0.32, 0.18];
    const metalDur = godMode ? (heavy ? 0.20 : 0.14) : heavy ? 0.14 : 0.09;
    const metalGainTotal = godMode ? (heavy ? 0.23 : 0.17) : heavy ? 0.13 : 0.095;

    for (let i = 0; i < ratios.length; i++) {
      const mOsc = ctx.createOscillator();
      const mGain = ctx.createGain();
      mOsc.type = i === 0 ? 'triangle' : 'sine';
      mOsc.frequency.setValueAtTime(metalBase * ratios[i], now);
      mOsc.frequency.exponentialRampToValueAtTime(
        metalBase * ratios[i] * 0.92,
        now + metalDur,
      );

      mGain.gain.setValueAtTime(metalGainTotal * weights[i], now);
      mGain.gain.exponentialRampToValueAtTime(0.001, now + metalDur);

      mOsc.connect(mGain);
      mGain.connect(metalFilter);
      mOsc.start(now);
      mOsc.stop(now + metalDur + 0.01);
    }

    // Layer 3: Impact transient crunch
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(
        godMode ? (heavy ? 1150 : 1500) : heavy ? 680 : 950,
        now,
      );
      filter.Q.setValueAtTime(1.2, now);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(
        godMode ? (heavy ? 0.32 : 0.23) : heavy ? 0.20 : 0.13,
        now,
      );
      nGain.gain.exponentialRampToValueAtTime(0.001, now + (godMode ? 0.10 : 0.065));

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(out);
      noise.start(now, Math.random() * 1.5, 0.11);
      noise.stop(now + 0.11);
    }

    // Layer 4 (God Mode only): High-voltage electric thunder crack
    if (godMode) {
      const zapDur = heavy ? 0.14 : 0.095;
      const zapOsc = ctx.createOscillator();
      const zapGain = ctx.createGain();
      zapOsc.type = 'sawtooth';
      zapOsc.frequency.setValueAtTime((heavy ? 880 : 1080) * pVar, now);
      zapOsc.frequency.exponentialRampToValueAtTime((heavy ? 110 : 150) * pVar, now + zapDur);

      const zapFilter = ctx.createBiquadFilter();
      zapFilter.type = 'bandpass';
      zapFilter.frequency.setValueAtTime(heavy ? 1800 : 2400, now);
      zapFilter.Q.setValueAtTime(1.6, now);

      zapGain.gain.setValueAtTime(heavy ? 0.18 : 0.13, now);
      zapGain.gain.exponentialRampToValueAtTime(0.001, now + zapDur);

      zapOsc.connect(zapFilter);
      zapFilter.connect(zapGain);
      zapGain.connect(out);
      zapOsc.start(now);
      zapOsc.stop(now + zapDur + 0.01);

      this.playElectricSnap(heavy ? 1.0 : 0.78, 0);
      if (heavy) {
        this.playElectricSnap(0.85, 0.025);
      }
    }
  }

  playGodSwing(heavy: boolean): void {
    const ctx = this.ensureContext();
    const out = this.output;
    if (!ctx || !out || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const dur = heavy ? 0.11 : 0.075;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(2.2, now);
    bp.frequency.setValueAtTime(heavy ? 2400 : 3000, now);
    bp.frequency.exponentialRampToValueAtTime(heavy ? 700 : 1100, now + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(heavy ? 0.11 : 0.075, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(out);
    src.start(now, Math.random() * 1.4, dur + 0.01);
    src.stop(now + dur + 0.01);

    this.playElectricSnap(heavy ? 0.65 : 0.45, 0);
  }

  playBlock(): void {
    const ctx = this.ensureContext();
    const out = this.output;
    if (!ctx || !out) return;

    const now = ctx.currentTime;

    // Layer 1: Resonant plasma barrier "vwomp" with FM wobble
    const carrier = ctx.createOscillator();
    carrier.type = 'triangle';
    carrier.frequency.setValueAtTime(210, now);
    carrier.frequency.exponentialRampToValueAtTime(95, now + 0.18);

    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(42, now);
    const modGain = ctx.createGain();
    modGain.gain.setValueAtTime(36, now);
    mod.connect(modGain);
    modGain.connect(carrier.frequency);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(5.2, now);
    lp.frequency.setValueAtTime(1150, now);
    lp.frequency.exponentialRampToValueAtTime(230, now + 0.19);

    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.24, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

    carrier.connect(lp);
    lp.connect(cGain);
    cGain.connect(out);
    carrier.start(now);
    mod.start(now);
    carrier.stop(now + 0.2);
    mod.stop(now + 0.2);

    // Layer 2: Low shield absorb cushion
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(130, now);
    sub.frequency.exponentialRampToValueAtTime(62, now + 0.11);
    subGain.gain.setValueAtTime(0.14, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    sub.connect(subGain);
    subGain.connect(out);
    sub.start(now);
    sub.stop(now + 0.12);

    // Layer 3: Energy dispersion shimmer
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(2.0, now);
      bp.frequency.setValueAtTime(1100, now);
      bp.frequency.exponentialRampToValueAtTime(420, now + 0.15);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.12, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(out);
      noise.start(now, Math.random() * 1.5, 0.16);
      noise.stop(now + 0.16);
    }
  }

  playDash(): void {
    const ctx = this.ensureContext();
    const out = this.output;
    if (!ctx || !out || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.8;
    filter.frequency.setValueAtTime(360, now);
    filter.frequency.exponentialRampToValueAtTime(1550, now + 0.07);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.15);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(now, Math.random() * 1.5, 0.17);
    noise.stop(now + 0.17);
  }

  playRingOut(): void {
    const ctx = this.ensureContext();
    const out = this.output;
    if (!ctx || !out) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.42);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.42);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  playExplosion(): void {
    const ctx = this.ensureContext();
    const out = this.output;
    if (!ctx || !out) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.36);

    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.39);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(650, now);
      filter.Q.value = 0.8;

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.28, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(out);
      noise.start(now, Math.random() * 1.5, 0.25);
      noise.stop(now + 0.25);
    }
  }

  playElectrocute(): void {
    const ctx = this.ensureContext();
    const out = this.output;
    if (!ctx || !out) return;

    const now = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t0 = now + i * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(210 + i * 95, t0);
      osc.frequency.linearRampToValueAtTime(140, t0 + 0.09);

      gain.gain.setValueAtTime(0.11, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.1);

      osc.connect(gain);
      gain.connect(out);
      osc.start(t0);
      osc.stop(t0 + 0.11);
    }
  }

  playEnergyReady(): void {
    const ctx = this.ensureContext();
    const out = this.output;
    if (!ctx || !out) return;

    const now = ctx.currentTime;
    const notes = [
      { delay: 0, f0: 660, f1: 880, dur: 0.12, type: 'triangle' as OscillatorType, gain: 0.12 },
      { delay: 0.065, f0: 990, f1: 1320, dur: 0.18, type: 'sine' as OscillatorType, gain: 0.14 },
    ];

    for (const n of notes) {
      const t0 = now + n.delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = n.type;
      osc.frequency.setValueAtTime(n.f0, t0);
      osc.frequency.exponentialRampToValueAtTime(n.f1, t0 + 0.05);

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(n.gain, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + n.dur);

      osc.connect(gain);
      gain.connect(out);
      osc.start(t0);
      osc.stop(t0 + n.dur + 0.01);
    }
  }

  playGodActivate(): void {
    const ctx = this.ensureContext();
    const out = this.output;
    if (!ctx || !out) return;

    const now = ctx.currentTime;
    const dur = 0.5;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(3.2, now);
    filter.frequency.setValueAtTime(360, now);
    filter.frequency.exponentialRampToValueAtTime(3400, now + dur);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, now);
    master.gain.linearRampToValueAtTime(0.14, now + dur * 0.88);
    master.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.02);

    filter.connect(master);
    master.connect(out);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(95, now);
    osc1.frequency.exponentialRampToValueAtTime(640, now + dur);
    osc1.connect(filter);
    osc1.start(now);
    osc1.stop(now + dur + 0.03);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(190, now);
    osc2.frequency.exponentialRampToValueAtTime(1280, now + dur);
    osc2.connect(filter);
    osc2.start(now);
    osc2.stop(now + dur + 0.03);

    const snapOffsets = [0.04, 0.16, 0.29, 0.41];
    for (let i = 0; i < snapOffsets.length; i++) {
      this.playElectricSnap(0.45 + i * 0.18, snapOffsets[i]);
    }
  }

  playGodBlast(): void {
    const ctx = this.ensureContext();
    const out = this.output;
    if (!ctx || !out) return;

    this.boostCrowdExcitement(0.85);
    const now = ctx.currentTime;

    // Deep sub-bass plasma drop
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(150, now);
    subOsc.frequency.exponentialRampToValueAtTime(28, now + 0.42);
    subGain.gain.setValueAtTime(0.38, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.43);
    subOsc.connect(subGain);
    subGain.connect(out);
    subOsc.start(now);
    subOsc.stop(now + 0.44);

    // Sawtooth plasma punch
    const punchOsc = ctx.createOscillator();
    const punchFilter = ctx.createBiquadFilter();
    const punchGain = ctx.createGain();
    punchOsc.type = 'sawtooth';
    punchOsc.frequency.setValueAtTime(240, now);
    punchOsc.frequency.exponentialRampToValueAtTime(48, now + 0.26);
    punchFilter.type = 'lowpass';
    punchFilter.frequency.setValueAtTime(1800, now);
    punchFilter.frequency.exponentialRampToValueAtTime(220, now + 0.26);
    punchGain.gain.setValueAtTime(0.20, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
    punchOsc.connect(punchFilter);
    punchFilter.connect(punchGain);
    punchGain.connect(out);
    punchOsc.start(now);
    punchOsc.stop(now + 0.28);

    // Thunderous electric shockwave crack
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(1.1, now);
      bp.frequency.setValueAtTime(1600, now);
      bp.frequency.exponentialRampToValueAtTime(320, now + 0.30);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.32, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(out);
      noise.start(now, Math.random() * 1.3, 0.34);
      noise.stop(now + 0.34);
    }

    this.playElectricSnap(1.0, 0);
  }

  playDropImpact(): void {
    const ctx = this.ensureContext();
    const out = this.output;
    if (!ctx || !out) return;

    const now = ctx.currentTime;

    // Heavy steel-platform sub-bass thud
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(125, now);
    subOsc.frequency.exponentialRampToValueAtTime(30, now + 0.24);
    subGain.gain.setValueAtTime(0.32, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    subOsc.connect(subGain);
    subGain.connect(out);
    subOsc.start(now);
    subOsc.stop(now + 0.27);

    // Metallic deck clang
    this.scheduleScrapClank(ctx, now, 0.14, 235 + Math.random() * 55);

    // Filtered dust & gravel crunch
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1100, now);
      lp.frequency.exponentialRampToValueAtTime(180, now + 0.18);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.22, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

      noise.connect(lp);
      lp.connect(nGain);
      nGain.connect(out);
      noise.start(now, Math.random() * 1.4, 0.20);
      noise.stop(now + 0.20);
    }
  }
}
