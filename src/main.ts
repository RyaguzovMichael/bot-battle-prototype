import './style.css';
import { SoundEngine } from './audio';
import { BotAI } from './botAi';
import { detectMobileDevice } from './device';
import { Hud } from './hud';
import { InputController } from './input';
import { Renderer } from './renderer';
import {
  cloneSimState,
  createInitialSimState,
  resetRound,
  stepSim,
} from './sim';
import {
  ARENA_RADIUS,
  DebugSettings,
  EDGE_DANGER_THRESHOLD,
  SIM_DT,
  SimEvent,
} from './types';

const canvas = document.querySelector<HTMLCanvasElement>('#arena-canvas');
if (!canvas) {
  throw new Error('Canvas #arena-canvas not found');
}

const renderer = new Renderer(canvas);
const input = new InputController(canvas, renderer.screenToWorld);
const sound = new SoundEngine();

const botBlue = new BotAI(0);
const botRed = new BotAI(1);

const currState = createInitialSimState();
let prevState = cloneSimState(currState);

const debug: DebugSettings = {
  paused: false,
  slowMo: false,
  spectatorMode: false,
  fogOfWar: false,
  energyRegen: true,
  muted: false,
};

function handleRestartRound(): void {
  resetRound(currState, false);
  prevState = cloneSimState(currState);
  botBlue.reset();
  botRed.reset();
  input.resetRound();
  renderer.resetVisuals();
}

const IS_DEBUG_MODE = import.meta.env.DEV;

const hud = new Hud(
  {
    onTogglePause: () => {
      debug.paused = !debug.paused;
    },
    onToggleSlowMo: () => {
      debug.slowMo = !debug.slowMo;
    },
    onRestartRound: handleRestartRound,
    onToggleSpectator: () => {
      debug.spectatorMode = !debug.spectatorMode;
    },
    onToggleFogOfWar: (enabled) => {
      debug.fogOfWar = enabled;
    },
    onToggleEnergyRegen: (enabled) => {
      debug.energyRegen = enabled;
    },
    onToggleMute: (muted) => {
      debug.muted = muted;
      sound.setMuted(muted);
    },
  },
  IS_DEBUG_MODE,
);

const fullscreenBtn = document.querySelector<HTMLButtonElement>('#btn-fullscreen');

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
  const show =
    isMobile &&
    !isStandaloneDisplay() &&
    isFullscreenSupported() &&
    !document.fullscreenElement;
  fullscreenBtn.classList.toggle('visible', show);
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

function syncDeviceMode(): void {
  const isMobile = detectMobileDevice();
  document.documentElement.classList.toggle('is-mobile', isMobile);
  input.setMobileMode(isMobile);
  renderer.setMobileMode(isMobile);
  hud.setMobileMode(isMobile);
  updateFullscreenButton(isMobile);
}

syncDeviceMode();

fullscreenBtn?.addEventListener('click', () => {
  tryEnterFullscreen();
});

window.addEventListener(
  'pointerdown',
  () => {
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

  for (const ev of events) {
    if (ev.type === 'hit') {
      sound.playHit(ev.heavy);
      sound.boostCrowdExcitement(ev.heavy ? 0.55 : 0.3);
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
      const timeScale = debug.slowMo ? 0.25 : 1.0;
      const scaledDt = rawDt * timeScale;

      input.updateEnergy(
        scaledDt,
        debug.spectatorMode,
        currState.roundOver,
        debug.energyRegen,
      );

      accumulator += scaledDt;
      while (accumulator >= SIM_DT) {
        const roundBefore = currState.roundNumber;
        prevState = cloneSimState(currState);

        const playerCmd = input.consumePlayerCommand(
          currState.blue,
          currState.red,
        );
        const blueCmd =
          playerCmd ?? botBlue.decide(currState.blue, currState.red);
        const redCmd = botRed.decide(currState.red, currState.blue);

        const events: SimEvent[] = [];
        stepSim(currState, blueCmd, redCmd, events);
        processSimEvents(events);

        // If round auto-restarted on this tick, sync prevState & reset round controllers
        if (currState.roundNumber !== roundBefore) {
          prevState = cloneSimState(currState);
          botBlue.reset();
          botRed.reset();
          input.resetRound();
          renderer.resetVisuals();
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
      if (!f.ringOut && f.hp > 0) {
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

  const alpha = debug.paused ? 1 : accumulator / SIM_DT;
  renderer.render(
    prevState,
    currState,
    alpha,
    input.energy,
    input.overrideActive && !debug.spectatorMode,
    debug.fogOfWar,
  );
  hud.update(
    currState,
    input.energy,
    input.overrideActive && !debug.spectatorMode,
    debug,
  );

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
