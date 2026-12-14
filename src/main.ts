import './style.css';
import { SoundEngine } from './audio';
import { BotAI } from './botAi';
import { detectMobileDevice } from './device';
import { Hud } from './hud';
import { initI18n, onLocaleChange, t } from './i18n';
import { InputController } from './input';
import { Renderer } from './renderer';
import {
  cloneSimState,
  createInitialSimState,
  resetRound,
  stepSim,
} from './sim';
import { loadGameData, saveGameData } from './storage';
import {
  ARENA_RADIUS,
  BASE_GAME_SPEED,
  DebugSettings,
  EDGE_DANGER_THRESHOLD,
  MAX_ENERGY,
  SIM_DT,
  SimEvent,
} from './types';

const canvas = document.querySelector<HTMLCanvasElement>('#arena-canvas');
if (!canvas) {
  throw new Error('Canvas #arena-canvas not found');
}

const renderer = new Renderer(canvas);
const input = new InputController();
const sound = new SoundEngine();

const botBlue = new BotAI(0);
const botRed = new BotAI(1);

const savedGameData = loadGameData();
const currState = createInitialSimState();
currState.energy = savedGameData.energy;
let prevState = cloneSimState(currState);

let lastSavedEnergyCents = Math.round(currState.energy * 100);
let energySaveCooldown = 0;

function persistEnergy(force = false): void {
  const cents = Math.round(currState.energy * 100);
  if (cents === lastSavedEnergyCents) return;
  if (!force && energySaveCooldown > 0) return;

  lastSavedEnergyCents = cents;
  energySaveCooldown = 0.25;
  savedGameData.energy = cents / 100;
  saveGameData(savedGameData);
}

const debug: DebugSettings = {
  paused: false,
  gameSpeed: 1.0,
  muted: false,
};

function handleRestartRound(resetScores = false): void {
  resetRound(currState, resetScores);
  prevState = cloneSimState(currState);
  botBlue.reset();
  botRed.reset();
  input.resetInput();
  renderer.resetVisuals();
  hud.resetEffects();
  if (resetScores) {
    persistEnergy(true);
  }
}

const IS_DEBUG_MODE = import.meta.env.DEV;

const hud = new Hud(
  {
    onTogglePause: () => {
      debug.paused = !debug.paused;
    },
    onToggleSlowMo: () => {
      debug.gameSpeed = Math.abs(debug.gameSpeed - 0.25) < 0.01 ? 1.0 : 0.25;
    },
    onSetGameSpeed: (speed) => {
      debug.paused = false;
      debug.gameSpeed = Math.max(0.25, Math.min(3.0, Math.round(speed * 20) / 20));
    },
    onFillEnergy: () => {
      currState.energy = MAX_ENERGY;
      persistEnergy(true);
    },
  },
  IS_DEBUG_MODE,
);

const fullscreenBtn = document.querySelector<HTMLButtonElement>('#btn-fullscreen');
const mobileMenuBtn = document.querySelector<HTMLButtonElement>('#btn-mobile-menu');
const mobileMenuPopover = document.querySelector<HTMLElement>('#mobile-menu-popover');
const toggleMuteBtn = document.querySelector<HTMLButtonElement>('#btn-toggle-mute');
const muteBtnText = document.querySelector<HTMLElement>('#mute-btn-text');
const resetMatchBtn = document.querySelector<HTMLButtonElement>('#btn-reset-match');

function isFullscreenSupported(): boolean {
  return Boolean(
    document.fullscreenEnabled &&
      typeof document.documentElement.requestFullscreen === 'function',
  );
}

function isStandaloneDisplay(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    nav.standalone === true
  );
}

function updateFullscreenButton(isMobile: boolean): void {
  if (!fullscreenBtn) return;
  const inFullscreen = Boolean(document.fullscreenElement);
  const show =
    isMobile &&
    isFullscreenSupported() &&
    (inFullscreen || !isStandaloneDisplay());
  fullscreenBtn.classList.toggle('visible', show);
  fullscreenBtn.classList.toggle('is-fullscreen', inFullscreen);
  const label = inFullscreen ? t('fullscreen.exit') : t('fullscreen.enter');
  fullscreenBtn.title = label;
  fullscreenBtn.setAttribute('aria-label', label);
}

function tryEnterFullscreen(): void {
  if (!detectMobileDevice() || isStandaloneDisplay() || !isFullscreenSupported()) {
    return;
  }
  if (document.fullscreenElement) return;
  document.documentElement
    .requestFullscreen({ navigationUI: 'hide' })
    .catch(() => {});
}

function toggleFullscreen(): void {
  if (!isFullscreenSupported()) return;
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  } else {
    document.documentElement
      .requestFullscreen({ navigationUI: 'hide' })
      .catch(() => {});
  }
}

function updateMuteButton(): void {
  if (!toggleMuteBtn) return;
  toggleMuteBtn.classList.toggle('is-on', !debug.muted);
  toggleMuteBtn.classList.toggle('is-muted', debug.muted);
  toggleMuteBtn.setAttribute('aria-pressed', debug.muted ? 'true' : 'false');
  if (muteBtnText) {
    muteBtnText.textContent = debug.muted ? t('menu.soundOff') : t('menu.soundOn');
  }
}

function setMobileMenuOpen(open: boolean): void {
  if (!mobileMenuPopover || !mobileMenuBtn) return;
  mobileMenuPopover.hidden = !open;
  mobileMenuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function syncDeviceMode(): void {
  const isMobile = detectMobileDevice();
  document.documentElement.classList.toggle('is-mobile', isMobile);
  renderer.setMobileMode(isMobile);
  hud.setMobileMode(isMobile);
  updateFullscreenButton(isMobile);
}

initI18n();
syncDeviceMode();
updateMuteButton();

onLocaleChange(() => {
  updateFullscreenButton(detectMobileDevice());
  updateMuteButton();
});

fullscreenBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleFullscreen();
});

mobileMenuBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  const isOpen = mobileMenuPopover ? !mobileMenuPopover.hidden : false;
  setMobileMenuOpen(!isOpen);
});

toggleMuteBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  debug.muted = !debug.muted;
  sound.setMuted(debug.muted);
  updateMuteButton();
});

resetMatchBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  handleRestartRound(true);
  setMobileMenuOpen(false);
});

window.addEventListener('pointerdown', (e) => {
  if (mobileMenuPopover && !mobileMenuPopover.hidden) {
    const target = e.target as Node | null;
    if (
      target &&
      !mobileMenuPopover.contains(target) &&
      !mobileMenuBtn?.contains(target)
    ) {
      setMobileMenuOpen(false);
    }
  }
});

window.addEventListener(
  'pointerdown',
  (e) => {
    const target = e.target as Node | null;
    if (target && fullscreenBtn?.contains(target)) return;
    tryEnterFullscreen();
  },
  { once: true, capture: true },
);

document.addEventListener('fullscreenchange', () => {
  updateFullscreenButton(detectMobileDevice());
  renderer.resize();
});

window.addEventListener('resize', () => {
  syncDeviceMode();
  renderer.resize();
});

window.addEventListener('orientationchange', () => {
  syncDeviceMode();
  renderer.resize();
});

window.addEventListener('pagehide', () => {
  persistEnergy(true);
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    persistEnergy(true);
  }
});

if (IS_DEBUG_MODE) {
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.code === 'KeyP') {
      debug.paused = !debug.paused;
    } else if (e.code === 'Backspace') {
      handleRestartRound();
    }
  });
}

let accumulator = 0;
let lastFrameTime = performance.now();

function processSimEvents(events: SimEvent[]): void {
  renderer.ingestEvents(events);
  hud.ingestEvents(events);

  for (const ev of events) {
    if (ev.type === 'hit') {
      sound.playHit(ev.heavy, Boolean(ev.godMode));
      sound.boostCrowdExcitement(ev.godMode ? 0.72 : ev.heavy ? 0.55 : 0.3);
    } else if (ev.type === 'jab_active' && ev.godMode) {
      sound.playGodSwing(false);
    } else if (ev.type === 'push_active' && ev.godMode) {
      sound.playGodSwing(true);
    } else if (ev.type === 'blocked_hit') {
      sound.playBlock();
      sound.boostCrowdExcitement(0.35);
    } else if (ev.type === 'dash_start') {
      sound.playDash();
    } else if (ev.type === 'ring_out') {
      sound.playElectrocute();
      sound.playRingOut();
    } else if (ev.type === 'ko_explode') {
      sound.playExplosion();
    } else if (ev.type === 'round_end') {
      sound.playCrowdVictory(ev.winner === 'draw');
    } else if (ev.type === 'energy_gain') {
      persistEnergy(true);
    } else if (ev.type === 'energy_full') {
      sound.playEnergyReady();
      persistEnergy(true);
    } else if (ev.type === 'god_activate_start') {
      sound.playGodActivate();
      persistEnergy(true);
    } else if (ev.type === 'god_mode_end') {
      persistEnergy(true);
    } else if (ev.type === 'god_blast') {
      sound.playGodBlast();
    } else if (ev.type === 'drop_land') {
      sound.playDropImpact();
    } else if (ev.type === 'god_enemy_respawn') {
      botRed.reset();
    }
  }
}

function frame(now: number): void {
  const rawDt = Math.min(0.1, Math.max(0, (now - lastFrameTime) / 1000));
  lastFrameTime = now;

  if (!debug.paused) {
    if (renderer.hitstopTimer > 0) {
      renderer.hitstopTimer = Math.max(0, renderer.hitstopTimer - rawDt);
    } else {
      const timeScale = BASE_GAME_SPEED * debug.gameSpeed;
      const scaledDt = rawDt * timeScale;

      input.updateTimers(scaledDt, currState.roundOver);

      accumulator += scaledDt;
      while (accumulator >= SIM_DT) {
        const roundBefore = currState.roundNumber;
        prevState = cloneSimState(currState);

        const blueCmd = input.buildBlueCommand(currState, botBlue);
        const redCmd = botRed.decide(currState.red, currState.blue);

        const events: SimEvent[] = [];
        stepSim(currState, blueCmd, redCmd, events);
        processSimEvents(events);

        // If round auto-restarted on this tick, sync prevState & reset round controllers
        if (currState.roundNumber !== roundBefore) {
          prevState = cloneSimState(currState);
          botBlue.reset();
          botRed.reset();
          input.resetInput();
          renderer.resetVisuals();
          hud.resetEffects();
        }

        accumulator -= SIM_DT;
      }

      renderer.updateVisuals(scaledDt, currState);
    }
  }

  let edgeIntensity = 0;
  if (!currState.roundOver) {
    let maxDist = 0;
    for (const f of [currState.blue, currState.red]) {
      if (!f.ringOut && f.hp > 0 && f.dropTimer <= 0) {
        maxDist = Math.max(maxDist, Math.hypot(f.x, f.y));
      }
    }
    if (maxDist > EDGE_DANGER_THRESHOLD) {
      edgeIntensity = Math.min(
        1,
        (maxDist - EDGE_DANGER_THRESHOLD) / (ARENA_RADIUS - EDGE_DANGER_THRESHOLD),
      );
    }
  }
  sound.updateAmbient(rawDt, edgeIntensity, debug.paused, currState.roundOver);

  if (energySaveCooldown > 0) {
    energySaveCooldown = Math.max(0, energySaveCooldown - rawDt);
  }
  persistEnergy(false);

  const alpha = debug.paused ? 1 : accumulator / SIM_DT;
  renderer.render(
    prevState,
    currState,
    alpha,
    currState.energy,
    currState.godMode,
  );
  hud.update(currState, input, debug);

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
