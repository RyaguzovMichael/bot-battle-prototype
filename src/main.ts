import './styles/index.css';
import { SoundEngine } from './audio/soundEngine';
import {
  ARENA_RADIUS,
  BASE_GAME_SPEED,
  EDGE_DANGER_THRESHOLD,
  MAX_ENERGY,
  SIM_DT,
} from './config';
import { InputController } from './input/inputController';
import { Renderer } from './render/renderer';
import { BrainEngine } from './sim/brain/engine';
import { createDefaultBrainLoadout, grantAchievementChip } from './sim/brain/loadout';
import {
  AchievementId,
  ChipId,
  type BrainCellTriggerInfo,
} from './sim/brain/types';
import {
  cloneSimState,
  createInitialSimState,
  resetRound,
  stepSim,
} from './sim/match';
import { loadGameData, saveGameData } from './storage';
import type { DebugSettings, SimEvent } from './types';
import { Hud } from './ui/hud';
import { initI18n } from './ui/i18n';
import { initWindowControls } from './ui/windowControls';

const canvas = document.querySelector<HTMLCanvasElement>('#arena-canvas');
if (!canvas) {
  throw new Error('Canvas #arena-canvas not found');
}

const renderer = new Renderer(canvas);
const input = new InputController();
const sound = new SoundEngine();

renderer.setAudioCallbacks({
  onRimPowerDown: () => sound.playRimPowerDown(),
  onRimPowerUp: () => sound.playRimPowerUp(),
  onScrapDump: () => sound.playScrapDump(),
});

function logBlueBrainTrigger(info: BrainCellTriggerInfo): void {
  const conds = info.conditionChipIds.join(' + ');
  const mods =
    info.modifierChipIds.length > 0 ? ` [${info.modifierChipIds.join(', ')}]` : '';
  console.log(
    `[BRAIN][UNIT-01] ${info.cellId} (#${info.cellIndex}): (${conds}) -> ${info.actionChipId}${mods} | ability=${info.ability} | cd=${info.cellCooldown.toFixed(2)}s | chance=${Math.round(info.effectiveChance * 100)}% | streak=${info.consecutiveTriggers}`,
  );
}

const savedGameData = loadGameData();
const botBlue = new BrainEngine(savedGameData.brain, {
  fighterId: 'blue',
  onTrigger: logBlueBrainTrigger,
});
const botRed = new BrainEngine(createDefaultBrainLoadout(), {
  fighterId: 'red',
});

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

function resetRoundControllers(seamlessNextRound = false): void {
  prevState = cloneSimState(currState);
  botBlue.reset();
  botRed.reset();
  input.resetInput();
  if (seamlessNextRound) {
    renderer.beginNextRound(currState.blue.dropTimer > 0, currState.red.dropTimer > 0);
    hud.clearElectrocution();
  } else {
    renderer.resetVisuals();
    hud.resetEffects();
  }
}

function handleRestartRound(resetScores = false): void {
  resetRound(currState, resetScores);
  resetRoundControllers();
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

initI18n();
initWindowControls({
  isDebugMode: IS_DEBUG_MODE,
  isMuted: () => debug.muted,
  onToggleMute: () => {
    debug.muted = !debug.muted;
    sound.setMuted(debug.muted);
  },
  onResetMatch: () => handleRestartRound(true),
  onRestartRound: () => handleRestartRound(false),
  onTogglePause: () => {
    debug.paused = !debug.paused;
  },
  onDeviceModeChange: (isMobile) => {
    renderer.setMobileMode(isMobile);
    hud.setMobileMode(isMobile);
  },
  onResize: () => renderer.resize(),
  onFlushSave: () => persistEnergy(true),
});

function processSimEvents(events: SimEvent[]): void {
  renderer.ingestEvents(events);
  hud.ingestEvents(events);
  sound.ingestEvents(events);

  for (const ev of events) {
    if (
      ev.type === 'energy_gain' ||
      ev.type === 'energy_full' ||
      ev.type === 'god_activate_start'
    ) {
      persistEnergy(true);
    } else if (ev.type === 'god_mode_end') {
      const unlocked = grantAchievementChip(
        savedGameData,
        AchievementId.FirstGodModeUsed,
        ChipId.ModEnergySiphon,
      );
      savedGameData.energy = Math.round(currState.energy * 100) / 100;
      lastSavedEnergyCents = Math.round(currState.energy * 100);
      saveGameData(savedGameData);
      if (unlocked) {
        console.log(
          `[BRAIN][UNLOCK] Первый чип-модификатор получен: ${ChipId.ModEnergySiphon}`,
          { inventory: { ...savedGameData.inventory } },
        );
      }
    } else if (ev.type === 'god_enemy_respawn') {
      botRed.reset();
    }
  }
}

function computeEdgeIntensity(): number {
  if (currState.roundOver) return 0;
  let maxDist = 0;
  for (const f of [currState.blue, currState.red]) {
    if (!f.ringOut && f.hp > 0 && f.dropTimer <= 0) {
      maxDist = Math.max(maxDist, Math.hypot(f.x, f.y));
    }
  }
  if (maxDist <= EDGE_DANGER_THRESHOLD) return 0;
  return Math.min(
    1,
    (maxDist - EDGE_DANGER_THRESHOLD) / (ARENA_RADIUS - EDGE_DANGER_THRESHOLD),
  );
}

let accumulator = 0;
let lastFrameTime = performance.now();

function frame(now: number): void {
  const rawDt = Math.min(0.1, Math.max(0, (now - lastFrameTime) / 1000));
  lastFrameTime = now;

  if (!debug.paused) {
    if (renderer.hitstopTimer > 0) {
      renderer.hitstopTimer = Math.max(0, renderer.hitstopTimer - rawDt);
    } else {
      const scaledDt = rawDt * BASE_GAME_SPEED * debug.gameSpeed;
      input.updateTimers(scaledDt, currState.roundOver);

      accumulator += scaledDt;
      while (accumulator >= SIM_DT) {
        const roundBefore = currState.roundNumber;
        prevState = cloneSimState(currState);

        const events: SimEvent[] = [];
        const blueCmd = input.buildBlueCommand(currState, botBlue, events);
        const redCmd = botRed.decide(
          currState.red,
          currState.blue,
          !currState.roundOver,
          events,
        );

        stepSim(currState, blueCmd, redCmd, events);
        processSimEvents(events);

        if (currState.roundNumber !== roundBefore) {
          resetRoundControllers(true);
        }

        accumulator -= SIM_DT;
      }

      renderer.updateVisuals(scaledDt, currState);
    }
  }

  sound.updateAmbient(rawDt, computeEdgeIntensity(), debug.paused, currState.roundOver);

  if (energySaveCooldown > 0) {
    energySaveCooldown = Math.max(0, energySaveCooldown - rawDt);
  }
  persistEnergy(false);

  const alpha = debug.paused ? 1 : accumulator / SIM_DT;
  renderer.render(prevState, currState, alpha, currState.energy, currState.godMode);
  hud.update(currState, input, debug);

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
