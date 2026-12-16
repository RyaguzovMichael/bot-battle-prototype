import type { AudioBus } from './soundEngine';

/**
 * Procedural one-shot combat, physics impact, and God Mode SFX synthesizers.
 */

export function playHit(bus: AudioBus, heavy: boolean, godMode = false): void {
  const { ctx, output } = bus;
  const now = ctx.currentTime;
  const pVar = 0.94 + Math.random() * 0.12;

  // Layer 1: Weighty low mechanical thud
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
  subGain.connect(output);
  subOsc.start(now);
  subOsc.stop(now + subDur + 0.01);

  // Layer 2: Metallic clang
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
  metalFilter.connect(output);

  const ratios = [1.0, 1.48, 2.17];
  const weights = [0.55, 0.32, 0.18];
  const metalDur = godMode ? (heavy ? 0.20 : 0.14) : heavy ? 0.14 : 0.09;
  const metalGainTotal = godMode ? (heavy ? 0.23 : 0.17) : heavy ? 0.13 : 0.095;

  for (let i = 0; i < ratios.length; i++) {
    const mOsc = ctx.createOscillator();
    const mGain = ctx.createGain();
    mOsc.type = i === 0 ? 'triangle' : 'sine';
    mOsc.frequency.setValueAtTime(metalBase * ratios[i], now);
    mOsc.frequency.exponentialRampToValueAtTime(metalBase * ratios[i] * 0.92, now + metalDur);
    mGain.gain.setValueAtTime(metalGainTotal * weights[i], now);
    mGain.gain.exponentialRampToValueAtTime(0.001, now + metalDur);
    mOsc.connect(mGain);
    mGain.connect(metalFilter);
    mOsc.start(now);
    mOsc.stop(now + metalDur + 0.01);
  }

  // Layer 3: Impact transient crunch
  bus.playNoiseBurst({
    startTime: now,
    duration: godMode ? 0.10 : 0.065,
    filterType: 'bandpass',
    freqStart: godMode ? (heavy ? 1150 : 1500) : heavy ? 680 : 950,
    q: 1.2,
    gainPeak: godMode ? (heavy ? 0.32 : 0.23) : heavy ? 0.20 : 0.13,
    stopPadding: 0.045,
  });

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
    zapGain.connect(output);
    zapOsc.start(now);
    zapOsc.stop(now + zapDur + 0.01);

    bus.playElectricSnap(heavy ? 1.0 : 0.78, 0);
    if (heavy) {
      bus.playElectricSnap(0.85, 0.025);
    }
  }
}

export function playGodSwing(bus: AudioBus, heavy: boolean): void {
  const now = bus.ctx.currentTime;
  const dur = heavy ? 0.11 : 0.075;
  bus.playNoiseBurst({
    startTime: now,
    duration: dur,
    filterType: 'bandpass',
    freqStart: heavy ? 2400 : 3000,
    freqEnd: heavy ? 700 : 1100,
    q: 2.2,
    gainPeak: heavy ? 0.11 : 0.075,
    offsetMax: 1.4,
  });
  bus.playElectricSnap(heavy ? 0.65 : 0.45, 0);
}

export function playBlock(bus: AudioBus): void {
  const { ctx, output } = bus;
  const now = ctx.currentTime;

  // Layer 1: Resonant plasma barrier with FM wobble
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
  cGain.connect(output);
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
  subGain.connect(output);
  sub.start(now);
  sub.stop(now + 0.12);

  // Layer 3: Energy dispersion shimmer
  bus.playNoiseBurst({
    startTime: now,
    duration: 0.15,
    filterType: 'bandpass',
    freqStart: 1100,
    freqEnd: 420,
    q: 2.0,
    gainPeak: 0.12,
  });
}

export function playDash(bus: AudioBus): void {
  bus.playNoiseBurst({
    startTime: bus.ctx.currentTime,
    duration: 0.16,
    filterType: 'bandpass',
    freqStart: 360,
    freqMid: { value: 1550, at: 0.07 },
    freqEnd: 420,
    q: 1.8,
    gainPeak: 0.16,
  });
}

export function playRingOut(bus: AudioBus): void {
  const { ctx, output } = bus;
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
  gain.connect(output);
  osc.start(now);
  osc.stop(now + 0.45);
}

export function playExplosion(bus: AudioBus): void {
  const { ctx, output } = bus;
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(140, now);
  osc.frequency.exponentialRampToValueAtTime(28, now + 0.36);
  gain.gain.setValueAtTime(0.32, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
  osc.connect(gain);
  gain.connect(output);
  osc.start(now);
  osc.stop(now + 0.39);

  bus.playNoiseBurst({
    startTime: now,
    duration: 0.24,
    filterType: 'bandpass',
    freqStart: 650,
    q: 0.8,
    gainPeak: 0.28,
  });
}

export function playElectrocute(bus: AudioBus): void {
  const { ctx, output } = bus;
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
    gain.connect(output);
    osc.start(t0);
    osc.stop(t0 + 0.11);
  }
}

export function playEnergyReady(bus: AudioBus): void {
  const { ctx, output } = bus;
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
    gain.connect(output);
    osc.start(t0);
    osc.stop(t0 + n.dur + 0.01);
  }
}

export function playGodActivate(bus: AudioBus): void {
  const { ctx, output } = bus;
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
  master.connect(output);

  for (const [type, f0, f1] of [
    ['sawtooth', 95, 640],
    ['triangle', 190, 1280],
  ] as const) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f1, now + dur);
    osc.connect(filter);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  const snapOffsets = [0.04, 0.16, 0.29, 0.41];
  for (let i = 0; i < snapOffsets.length; i++) {
    bus.playElectricSnap(0.45 + i * 0.18, snapOffsets[i]);
  }
}

export function playGodBlast(bus: AudioBus): void {
  const { ctx, output } = bus;
  const now = ctx.currentTime;

  const subOsc = ctx.createOscillator();
  const subGain = ctx.createGain();
  subOsc.type = 'sine';
  subOsc.frequency.setValueAtTime(150, now);
  subOsc.frequency.exponentialRampToValueAtTime(28, now + 0.42);
  subGain.gain.setValueAtTime(0.38, now);
  subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.43);
  subOsc.connect(subGain);
  subGain.connect(output);
  subOsc.start(now);
  subOsc.stop(now + 0.44);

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
  punchGain.connect(output);
  punchOsc.start(now);
  punchOsc.stop(now + 0.28);

  bus.playNoiseBurst({
    startTime: now,
    duration: 0.32,
    filterType: 'bandpass',
    freqStart: 1600,
    freqEnd: 320,
    q: 1.1,
    gainPeak: 0.32,
    stopPadding: 0.02,
    offsetMax: 1.3,
  });

  bus.playElectricSnap(1.0, 0);
}

export function playDropImpact(bus: AudioBus): void {
  const { ctx, output } = bus;
  const now = ctx.currentTime;

  const subOsc = ctx.createOscillator();
  const subGain = ctx.createGain();
  subOsc.type = 'sine';
  subOsc.frequency.setValueAtTime(125, now);
  subOsc.frequency.exponentialRampToValueAtTime(30, now + 0.24);
  subGain.gain.setValueAtTime(0.32, now);
  subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
  subOsc.connect(subGain);
  subGain.connect(output);
  subOsc.start(now);
  subOsc.stop(now + 0.27);

  bus.scheduleScrapClank(now, 0.14, 235 + Math.random() * 55);

  bus.playNoiseBurst({
    startTime: now,
    duration: 0.19,
    filterType: 'lowpass',
    freqStart: 1100,
    freqEnd: 180,
    gainPeak: 0.22,
    offsetMax: 1.4,
  });
}

export function playRimPowerDown(bus: AudioBus): void {
  const { ctx, output } = bus;
  const now = ctx.currentTime;

  // Heavy relay breaker clunk
  bus.scheduleScrapClank(now, 0.09, 190);

  // Descending high-voltage transformer wind-down
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(165, now);
  osc.frequency.exponentialRampToValueAtTime(34, now + 0.34);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(980, now);
  filter.frequency.exponentialRampToValueAtTime(120, now + 0.34);

  gain.gain.setValueAtTime(0.11, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(output);
  osc.start(now);
  osc.stop(now + 0.38);

  bus.playElectricSnap(0.42, 0.02);
}

export function playRimPowerUp(bus: AudioBus): void {
  const { ctx, output } = bus;
  const now = ctx.currentTime;

  // Relay clack + rising capacitor charge
  bus.scheduleScrapClank(now, 0.075, 290);

  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(52, now);
  osc.frequency.exponentialRampToValueAtTime(210, now + 0.28);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(220, now);
  filter.frequency.exponentialRampToValueAtTime(1600, now + 0.28);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.095, now + 0.22);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.31);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(output);
  osc.start(now);
  osc.stop(now + 0.33);

  bus.playElectricSnap(0.65, 0.22);
}

export function playScrapDump(bus: AudioBus): void {
  const now = bus.ctx.currentTime;
  bus.scheduleScrapClank(now, 0.045, 340 + Math.random() * 260);
}

export function playCreditsGain(bus: AudioBus): void {
  const { ctx, output } = bus;
  const now = ctx.currentTime;
  const notes = [880, 1318.5];
  notes.forEach((freq, i) => {
    const start = now + i * 0.055;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(0.08, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
    osc.connect(gain);
    gain.connect(output);
    osc.start(start);
    osc.stop(start + 0.15);
  });
}

export function playPurchase(bus: AudioBus): void {
  const { ctx, output } = bus;
  const now = ctx.currentTime;
  bus.scheduleScrapClank(now, 0.04, 520);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(660, now + 0.02);
  osc.frequency.exponentialRampToValueAtTime(990, now + 0.11);
  gain.gain.setValueAtTime(0.08, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
  osc.connect(gain);
  gain.connect(output);
  osc.start(now + 0.02);
  osc.stop(now + 0.15);
}

export function playUpgrade(bus: AudioBus): void {
  const { ctx, output } = bus;
  const now = ctx.currentTime;
  const notes = [523.25, 659.25, 1046.5];
  notes.forEach((freq, i) => {
    const start = now + i * 0.05;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(0.095, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
    osc.connect(gain);
    gain.connect(output);
    osc.start(start);
    osc.stop(start + 0.19);
  });
}

export function playSell(bus: AudioBus): void {
  const { ctx, output } = bus;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(740, now);
  osc.frequency.exponentialRampToValueAtTime(480, now + 0.11);
  gain.gain.setValueAtTime(0.065, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
  osc.connect(gain);
  gain.connect(output);
  osc.start(now);
  osc.stop(now + 0.13);
}
