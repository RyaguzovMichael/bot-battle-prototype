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
import { computeBrainLoadoutCost } from './sim/brain/economy';
import {
  getEnemyProfileForLadder,
  recordLadderRoundResult,
  rotateEnemyVariantInCurrentStep,
} from './sim/brain/enemies';
import { BrainEngine } from './sim/brain/engine';
import { unlockAllDebug } from './sim/brain/loadout';
import { BrainRoundStatsTracker } from './sim/brain/roundStats';
import {
  processOnboardingAndAchievementsOnEvents,
  syncOnboardingAfterBrainOrEconomyMutation,
} from './sim/brain/onboarding';
import {
  type BrainCellTriggerInfo,
} from './sim/brain/types';
import {
  cloneSimState,
  createInitialSimState,
  resetRound,
  stepSim,
} from './sim/match';
import { GameDataSaver, loadGameData, resetGameData } from './storage';
import type { DebugSettings, SimEvent } from './types';
import { Hud } from './ui/hud';
import { BrainUi } from './ui/brainUi';
import { EnemyBrainModal } from './ui/enemyBrainModal';
import { initI18n } from './ui/i18n';
import { initUiTheme, onUiThemeChange } from './ui/uiTheme';
import { initWindowControls } from './ui/windowControls';

const canvas = document.querySelector<HTMLCanvasElement>('#arena-canvas');
if (!canvas) {
  throw new Error('Canvas #arena-canvas not found');
}

initUiTheme();

document.addEventListener('selectstart', (e) => {
  e.preventDefault();
});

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
  const actionLabel = info.activateGodMode ? 'god_mode' : (info.ability ?? 'none');
  console.log(
    `[BRAIN][UNIT-01] ${info.cellId} (#${info.cellIndex}): (${conds}) -> ${info.actionChipId}${mods} | ability=${actionLabel} | cd=${info.cellCooldown.toFixed(2)}s | chance=${Math.round(info.effectiveChance * 100)}% | streak=${info.consecutiveTriggers}`,
  );
}

const savedGameData = loadGameData();
const gameSaver = new GameDataSaver(() => savedGameData);
const botBlue = new BrainEngine(savedGameData.brain, {
  fighterId: 'blue',
  onTrigger: logBlueBrainTrigger,
});
const blueRoundStats = new BrainRoundStatsTracker();
let currentEnemy = getEnemyProfileForLadder(savedGameData.enemyLadder);
const botRed = new BrainEngine(currentEnemy.loadout, {
  fighterId: 'red',
});

const currState = createInitialSimState();
currState.energy = savedGameData.energy;
let prevState = cloneSimState(currState);

let lastSyncedEnergyCents = Math.round(currState.energy * 100);

function syncEnergyToSaveData(immediate = false): void {
  const cents = Math.round(currState.energy * 100);
  if (cents !== lastSyncedEnergyCents) {
    lastSyncedEnergyCents = cents;
    savedGameData.energy = cents / 100;
    if (immediate) {
      gameSaver.scheduleImmediate();
    } else {
      gameSaver.markDirty();
    }
  } else if (immediate) {
    gameSaver.scheduleImmediate();
  }
}

const debug: DebugSettings = {
  paused: false,
  gameSpeed: 1.0,
  muted: false,
};

function resetRoundControllers(seamlessNextRound = false): void {
  prevState = cloneSimState(currState);
  botBlue.reset();
  currentEnemy = getEnemyProfileForLadder(savedGameData.enemyLadder);
  botRed.setLoadout(currentEnemy.loadout);
  enemyBrainModal.setEnemy(currentEnemy, savedGameData.enemyLadder);
  input.resetInput();
  if (seamlessNextRound) {
    renderer.beginNextRound(currState.blue.dropTimer > 0, currState.red.dropTimer > 0);
    hud.clearElectrocution();
  } else {
    renderer.resetVisuals();
    hud.resetEffects();
  }
}

function handleRestartRound(): void {
  blueRoundStats.clearCurrentRound();
  resetRound(currState, false);
  resetRoundControllers();
}

function handleResetProgress(): void {
  gameSaver.resetDirty();
  blueRoundStats.resetAll();
  const fresh = resetGameData();
  for (const key of Object.keys(savedGameData)) {
    delete savedGameData[key];
  }
  Object.assign(savedGameData, fresh);

  currState.energy = savedGameData.energy;
  lastSyncedEnergyCents = Math.round(currState.energy * 100);

  botBlue.setLoadout(savedGameData.brain);
  resetRound(currState, true);
  resetRoundControllers(false);
  hud.setSpeedSwitcherVisible(savedGameData.onboarding.speedControlUnlocked);
  hud.updateLadderResults(savedGameData.enemyLadder.recentResults);
  hud.updatePlayerBrainCost(computeBrainLoadoutCost(savedGameData.brain));
  syncBrainInspectUnlock();
  brainUi.setLastRoundCellStats(blueRoundStats.getLastRoundSnapshot());
  brainUi.resetUiState();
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
      syncEnergyToSaveData(true);
    },
    onUnlockAllChips: () => {
      const unlockedCount = unlockAllDebug(savedGameData);
      syncEnergyToSaveData(true);
      hud.setSpeedSwitcherVisible(savedGameData.onboarding.speedControlUnlocked);
      syncBrainInspectUnlock();
      brainUi.notifyStateUpdated();
      console.log(`[BRAIN][DEBUG] Все чипы и этапы онбординга открыты (+${unlockedCount})`, {
        unlockedChipIds: [...savedGameData.unlockedChipIds],
      });
    },
    onAddCredits: () => {
      savedGameData.credits = Math.max(0, Math.floor(savedGameData.credits) + 500);
      savedGameData.onboarding.creditsUnlocked = true;
      const unlocked = syncOnboardingAfterBrainOrEconomyMutation(savedGameData);
      syncEnergyToSaveData(true);
      brainUi.notifyCreditsEarned(500);
      if (unlocked.length > 0) {
        brainUi.handleAchievementsUnlocked(unlocked);
      }
      sound.playCreditsGain();
    },
  },
  IS_DEBUG_MODE,
);

initI18n();
hud.setSpeedSwitcherVisible(savedGameData.onboarding.speedControlUnlocked);
hud.updateLadderResults(savedGameData.enemyLadder.recentResults);
hud.updatePlayerBrainCost(computeBrainLoadoutCost(savedGameData.brain));
const enemyBrainModal = new EnemyBrainModal(
  currentEnemy,
  savedGameData.enemyLadder,
  savedGameData.onboarding.enemyInspectUnlocked,
);

function syncBrainInspectUnlock(): void {
  const unlocked = savedGameData.onboarding.enemyInspectUnlocked;
  hud.setPlayerBrainCostVisible(unlocked);
  enemyBrainModal.setUnlocked(unlocked);
}

syncBrainInspectUnlock();

const brainUi = new BrainUi(savedGameData, {
  onStateChanged: (mutationKind) => {
    const unlocked = syncOnboardingAfterBrainOrEconomyMutation(savedGameData, mutationKind);
    botBlue.setLoadout(savedGameData.brain, { preserveCooldowns: true });
    hud.setSpeedSwitcherVisible(savedGameData.onboarding.speedControlUnlocked);
    hud.updatePlayerBrainCost(computeBrainLoadoutCost(savedGameData.brain));
    syncEnergyToSaveData(true);
    if (unlocked.length > 0) {
      brainUi.handleAchievementsUnlocked(unlocked);
    }
  },
  onSaveDirty: () => {
    gameSaver.markDirty();
  },
  onLayoutInsetsChanged: (insets) => {
    renderer.setViewportInsets(insets);
  },
  onPurchaseSfx: () => sound.playPurchase(),
  onUpgradeSfx: () => sound.playUpgrade(),
  onSellSfx: () => sound.playSell(),
  onAchievementSfx: () => sound.playUpgrade(),
  onInspectEnemyBrain: () => enemyBrainModal.open(),
});

onUiThemeChange((theme) => {
  hud.setUiTheme(theme);
  brainUi.notifyStateUpdated();
});

initWindowControls({
  isDebugMode: IS_DEBUG_MODE,
  isMuted: () => debug.muted,
  onToggleMute: () => {
    debug.muted = !debug.muted;
    sound.setMuted(debug.muted);
  },
  onResetProgress: () => handleResetProgress(),
  onRestartRound: () => handleRestartRound(),
  onTogglePause: () => {
    debug.paused = !debug.paused;
  },
  onResize: () => {
    renderer.resize();
    brainUi.handleResize();
  },
  onFlushSave: () => {
    syncEnergyToSaveData(false);
    gameSaver.flushSync();
  },
});

function processSimEvents(events: SimEvent[]): void {
  renderer.ingestEvents(events);
  hud.ingestEvents(events);
  sound.ingestEvents(events);

  if (blueRoundStats.ingestEvents(events, currState.blue.action)) {
    brainUi.setLastRoundCellStats(blueRoundStats.getLastRoundSnapshot());
  }

  // Update enemy ladder BEFORE evaluating achievements so Tier 5/10/15 milestones fire immediately
  let ladderUpdated = false;
  for (const ev of events) {
    if (ev.type === 'round_end') {
      const ladderUpdate = recordLadderRoundResult(
        savedGameData.enemyLadder,
        ev.winner,
        currState.godMode,
      );
      if (ladderUpdate.changed || ev.winner === 'blue' || ev.winner === 'red') {
        ladderUpdated = true;
      }
    }
  }

  const result = processOnboardingAndAchievementsOnEvents(savedGameData, currState, events);
  if (result.creditsEarned > 0) {
    gameSaver.markDirty();
    brainUi.notifyCreditsEarned(result.creditsEarned);
    const creditsTarget = brainUi.getCreditsPillCenter();
    for (const p of result.creditPopups) {
      renderer.spawnCreditPopup(p.x, p.y, p.amount, creditsTarget);
    }
    sound.playCreditsGain();
  }
  if (result.unlockedAchievements.length > 0) {
    hud.setSpeedSwitcherVisible(savedGameData.onboarding.speedControlUnlocked);
    syncEnergyToSaveData(true);
    brainUi.handleAchievementsUnlocked(result.unlockedAchievements);
  }
  if (result.progressedAchievements.length > 0) {
    gameSaver.markDirty();
    brainUi.notifyAchievementsProgressed(result.progressedAchievements);
  }

  if (ladderUpdated) {
    hud.updateLadderResults(savedGameData.enemyLadder.recentResults);
    syncBrainInspectUnlock();
    enemyBrainModal.setEnemy(currentEnemy, savedGameData.enemyLadder);
    gameSaver.markDirty();
    brainUi.notifyStateUpdated();
  }

  for (const ev of events) {
    if (ev.type === 'brain_cell_triggered' && ev.fighter === 'blue') {
      brainUi.flashTriggeredCell(ev);
    } else if (ev.type === 'god_enemy_respawn') {
      currentEnemy = rotateEnemyVariantInCurrentStep(savedGameData.enemyLadder);
      botRed.setLoadout(currentEnemy.loadout);
      enemyBrainModal.setEnemy(currentEnemy, savedGameData.enemyLadder);
    } else if (ev.type === 'god_activate_start' || ev.type === 'enemy_destroyed') {
      gameSaver.markDirty();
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

  syncEnergyToSaveData(false);

  const alpha = debug.paused ? 1 : accumulator / SIM_DT;
  renderer.updateCameraLayout(rawDt);
  renderer.render(prevState, currState, alpha, currState.energy, currState.godMode);
  hud.update(currState, input, debug);
  brainUi.updateRuntimes(botBlue.getCellRuntimes());

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
