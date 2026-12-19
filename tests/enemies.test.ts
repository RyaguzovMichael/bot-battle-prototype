import assert from 'node:assert/strict';
import test from 'node:test';

import { getChipById } from '../src/sim/brain/chips';
import {
  computeBrainLoadoutCost,
  getSlotUpgradeCostToGrade,
  getSlotUpgradePrice,
  upgradeBrainSlotToGrade,
} from '../src/sim/brain/economy';
import {
  ALL_ENEMY_BOTS,
  ENEMY_BOTS_PER_STEP,
  ENEMY_LADDER_STEP_COUNT,
  ENEMY_TIER_COUNT,
  createDefaultEnemyLadderState,
  getEnemyBotsForStep,
  getEnemyProfileForLadder,
  getMaxAllowedGradeForTier,
  recordLadderRoundResult,
  rotateEnemyVariantInCurrentStep,
} from '../src/sim/brain/enemies';
import {
  canEquipChipAfterSlotUpgrade,
  createDefaultBrainLoadout,
  createDefaultPlayerState,
} from '../src/sim/brain/loadout';
import {
  ENEMY_INSPECT_LOSSES_THRESHOLD,
  LADDER_PANEL_WINS_THRESHOLD,
  getAchievementSpecById,
  isAchievementVisible,
  processOnboardingAndAchievementsOnEvents,
} from '../src/sim/brain/onboarding';
import { BrainRoundStatsTracker } from '../src/sim/brain/roundStats';
import { getSocketGrade } from '../src/sim/brain/slots';
import { AchievementId, ChipId } from '../src/sim/brain/types';
import { createInitialSimState } from '../src/sim/match';
import {
  CURRENT_SAVE_VERSION,
  GAME_DATA_STORAGE_KEY,
  loadGameData,
  type StorageLike,
} from '../src/storage';

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, val) => {
      store.set(key, val);
    },
  };
}

test('enemy roster contains 20 tiers across 60 steps with 3 bots per step', () => {
  assert.equal(ENEMY_TIER_COUNT, 20);
  assert.equal(ENEMY_LADDER_STEP_COUNT, 60);
  assert.equal(ALL_ENEMY_BOTS.length, 180);
  for (let step = 0; step < ENEMY_LADDER_STEP_COUNT; step++) {
    assert.equal(getEnemyBotsForStep(step).length, ENEMY_BOTS_PER_STEP);
  }
});

test('every curated enemy bot hydrated loadout matches its recorded credit cost', () => {
  for (const bot of ALL_ENEMY_BOTS) {
    assert.equal(computeBrainLoadoutCost(bot.loadout), bot.cost);
  }
});

test('computeBrainLoadoutCost returns 425 credits for the starter brain loadout', () => {
  const starter = createDefaultBrainLoadout();
  assert.equal(computeBrainLoadoutCost(starter), 425);
});

test('computeBrainLoadoutCost ignores empty extra cells, empty extra sockets, and upgrades on empty sockets', () => {
  const loadout = createDefaultBrainLoadout();
  const baseCost = computeBrainLoadoutCost(loadout);

  // Add an empty 5th cell with an unlocked extra modifier socket and an upgraded empty socket
  loadout.cells.push({
    id: 'cell_4',
    grade: 1,
    conditionSlot: { kind: 'condition', grade: 1, chipIds: [null], socketGrades: [1] },
    actionSlot: { kind: 'action', grade: 1, chipIds: [null], socketGrades: [1] },
    modifierSlot: { kind: 'modifier', grade: 0, chipIds: [null, null], socketGrades: [0, 0] },
  });

  // Also add an empty extra condition socket to cell 0
  loadout.cells[0].conditionSlot.chipIds.push(null);
  loadout.cells[0].conditionSlot.socketGrades = [0, 1];

  assert.equal(computeBrainLoadoutCost(loadout), baseCost);
});

test('recordLadderRoundResult promotes after 3 consecutive player wins', () => {
  const ladder = createDefaultEnemyLadderState();
  recordLadderRoundResult(ladder, 'blue', false);
  recordLadderRoundResult(ladder, 'blue', false);
  const third = recordLadderRoundResult(ladder, 'blue', false);

  assert.equal(third.promoted, true);
  assert.equal(ladder.stepIndex, 1);
  assert.equal(ladder.variantPool.length, ENEMY_BOTS_PER_STEP - 1);
  assert.equal(ladder.variantPool.includes(ladder.botVariantIndex), false);
  assert.deepEqual(ladder.recentResults, []);
});

test('recordLadderRoundResult promotes after 4 wins in a 5-round window', () => {
  const ladder = createDefaultEnemyLadderState();
  recordLadderRoundResult(ladder, 'blue', false);
  recordLadderRoundResult(ladder, 'blue', false);
  recordLadderRoundResult(ladder, 'red', false);
  recordLadderRoundResult(ladder, 'blue', false);
  const fifth = recordLadderRoundResult(ladder, 'blue', false);

  assert.equal(fifth.promoted, true);
  assert.equal(ladder.stepIndex, 1);
});

test('recordLadderRoundResult demotes by 1 step within the same tier after 4 losses in a 5-round window', () => {
  const ladder = createDefaultEnemyLadderState();
  ladder.stepIndex = 4;
  recordLadderRoundResult(ladder, 'red', false);
  recordLadderRoundResult(ladder, 'blue', false);
  recordLadderRoundResult(ladder, 'red', false);
  recordLadderRoundResult(ladder, 'red', false);
  const fifth = recordLadderRoundResult(ladder, 'red', false);

  assert.equal(fifth.demoted, true);
  assert.equal(ladder.stepIndex, 3);
  assert.deepEqual(ladder.recentResults, []);
});

test('recordLadderRoundResult does not demote to a lower tier from the weak band floor', () => {
  const ladder = createDefaultEnemyLadderState();
  ladder.stepIndex = 18; // T7 Weak (floor of T7)
  recordLadderRoundResult(ladder, 'red', false);
  recordLadderRoundResult(ladder, 'red', false);
  recordLadderRoundResult(ladder, 'red', false);
  recordLadderRoundResult(ladder, 'red', false);
  const fifth = recordLadderRoundResult(ladder, 'red', false);

  assert.equal(fifth.demoted, false);
  assert.equal(ladder.stepIndex, 18);
});

test('recordLadderRoundResult ignores draws and God Mode rounds', () => {
  const ladder = createDefaultEnemyLadderState();
  const drawRes = recordLadderRoundResult(ladder, 'draw', false);
  const godRes = recordLadderRoundResult(ladder, 'blue', true);

  assert.equal(drawRes.changed, false);
  assert.equal(godRes.changed, false);
  assert.equal(ladder.stepIndex, 0);
  assert.deepEqual(ladder.recentResults, []);
});

test('recordLadderRoundResult rotates bot variant within the current step on a non-promoting win', () => {
  const ladder = createDefaultEnemyLadderState();
  const firstId = getEnemyProfileForLadder(ladder).id;
  recordLadderRoundResult(ladder, 'blue', false);
  const secondId = getEnemyProfileForLadder(ladder).id;

  assert.notEqual(secondId, firstId);
  assert.equal(ladder.stepIndex, 0);
});

test('recordLadderRoundResult keeps the same bot variant on a non-demoting loss for a rematch', () => {
  const ladder = createDefaultEnemyLadderState();
  const firstId = getEnemyProfileForLadder(ladder).id;
  recordLadderRoundResult(ladder, 'red', false);
  const secondId = getEnemyProfileForLadder(ladder).id;

  assert.equal(secondId, firstId);
  assert.equal(ladder.stepIndex, 0);
});

test('rotateEnemyVariantInCurrentStep cycles through all 3 bots in the active step without repeats', () => {
  const ladder = createDefaultEnemyLadderState();
  const ids = new Set<string>([getEnemyProfileForLadder(ladder).id]);
  ids.add(rotateEnemyVariantInCurrentStep(ladder).id);
  ids.add(rotateEnemyVariantInCurrentStep(ladder).id);

  assert.equal(ids.size, 3);
});

test('refilling an exhausted variant pool never produces the same opponent twice in a row', () => {
  const ladder = createDefaultEnemyLadderState();
  let prevId = getEnemyProfileForLadder(ladder).id;

  // Run 30 consecutive draws (10 full pool refills) with biased RNGs
  for (let i = 0; i < 30; i++) {
    const next = rotateEnemyVariantInCurrentStep(ladder, () => (i % 2 === 0 ? 0 : 0.99));
    assert.notEqual(next.id, prevId);
    prevId = next.id;
  }
});

test('Tier 1 enemy bots use only 2 active brain cells so starter player feels early advantage', () => {
  const tier1Weak = getEnemyBotsForStep(0);
  for (const bot of tier1Weak) {
    const activeCells = bot.loadout.cells.filter(
      (c) => c.conditionSlot.chipIds.some(Boolean) && c.actionSlot.chipIds.some(Boolean),
    );
    assert.equal(activeCells.length, 2);
  }
});

test('enemy brain inspection stays locked before 10 losses and unlocks on the 10th loss', () => {
  const player = createDefaultPlayerState();
  const state = createInitialSimState();

  assert.equal(player.onboarding.enemyInspectUnlocked, false);
  for (let i = 0; i < ENEMY_INSPECT_LOSSES_THRESHOLD - 1; i++) {
    processOnboardingAndAchievementsOnEvents(player, state, [
      { type: 'round_end', winner: 'red', reason: 'ko' },
    ]);
  }
  assert.equal(player.stats.roundLosses, ENEMY_INSPECT_LOSSES_THRESHOLD - 1);
  assert.equal(player.onboarding.enemyInspectUnlocked, false);

  processOnboardingAndAchievementsOnEvents(player, state, [
    { type: 'round_end', winner: 'red', reason: 'ko' },
  ]);
  assert.equal(player.stats.roundLosses, ENEMY_INSPECT_LOSSES_THRESHOLD);
  assert.equal(player.onboarding.enemyInspectUnlocked, true);
});

test('tiers ladder menu stays locked before 20 wins and unlocks on the 20th win', () => {
  const player = createDefaultPlayerState();
  const state = createInitialSimState();

  assert.equal(player.onboarding.ladderPanelUnlocked, false);
  for (let i = 0; i < LADDER_PANEL_WINS_THRESHOLD - 1; i++) {
    processOnboardingAndAchievementsOnEvents(player, state, [
      { type: 'round_end', winner: 'blue', reason: 'ko' },
    ]);
  }
  assert.equal(player.stats.roundWins, LADDER_PANEL_WINS_THRESHOLD - 1);
  assert.equal(player.onboarding.ladderPanelUnlocked, false);

  processOnboardingAndAchievementsOnEvents(player, state, [
    { type: 'round_end', winner: 'blue', reason: 'ko' },
  ]);
  assert.equal(player.stats.roundWins, LADDER_PANEL_WINS_THRESHOLD);
  assert.equal(player.onboarding.ladderPanelUnlocked, true);
  assert.equal(player.onboarding.ladderAttentionPending, true);
});

test('enemy bots never use chips or sockets above their tier max grade (T1-4 G0, T5-9 G1, T10-14 G2, T15-20 G3)', () => {
  for (const bot of ALL_ENEMY_BOTS) {
    const maxGrade = getMaxAllowedGradeForTier(bot.tier);
    const checkSlot = (slot: typeof bot.loadout.movementSlot) => {
      for (let i = 0; i < slot.chipIds.length; i++) {
        assert.ok(
          getSocketGrade(slot, i) <= maxGrade,
          `${bot.id} (T${bot.tier}) socket grade exceeds G${maxGrade}`,
        );
        const cid = slot.chipIds[i];
        if (cid) {
          const def = getChipById(cid);
          assert.ok(def && def.grade <= maxGrade, `${bot.id} (T${bot.tier}) chip ${cid} exceeds G${maxGrade}`);
        }
      }
    };
    checkSlot(bot.loadout.movementSlot);
    for (const cell of bot.loadout.cells) {
      checkSlot(cell.conditionSlot);
      checkSlot(cell.actionSlot);
      checkSlot(cell.modifierSlot);
    }
  }
});

test('G1 achievements stay hidden and do not accumulate progress before reaching Tier 5', () => {
  const player = createDefaultPlayerState();
  player.onboarding.brainUnlocked = true;
  player.onboarding.firstChipEquipped = true;
  const pushSpec = getAchievementSpecById(AchievementId.PushHits10)!;

  assert.equal(isAchievementVisible(player, pushSpec), false);
  processOnboardingAndAchievementsOnEvents(player, createInitialSimState(), [
    {
      type: 'hit',
      attacker: 'blue',
      target: 'red',
      ability: 'push',
      damage: 0,
      dirX: 1,
      dirY: 0,
      x: 0,
      y: 0,
      heavy: true,
    },
  ]);
  assert.equal(player.stats.pushHits, 0);
});

test('reaching Tier 5 completes reach_tier_5, unlocks slot upgrades, and makes G1 achievements visible', () => {
  const player = createDefaultPlayerState();
  player.onboarding.brainUnlocked = true;
  player.onboarding.firstChipEquipped = true;
  player.enemyLadder.highestStepIndex = 12; // Tier 5

  const res = processOnboardingAndAchievementsOnEvents(player, createInitialSimState(), [
    { type: 'round_end', winner: 'blue', reason: 'ko' },
  ]);

  assert.equal(
    res.unlockedAchievements.some((u) => u.achievementId === AchievementId.ReachTier5),
    true,
  );
  assert.equal(player.onboarding.slotUpgradesUnlocked, true);
  assert.equal(isAchievementVisible(player, getAchievementSpecById(AchievementId.PushHits10)!), true);
  assert.equal(isAchievementVisible(player, getAchievementSpecById(AchievementId.JabHits15)!), false);
});

test('v8 to v9 save migration initializes enemyLadder at step 0', () => {
  const storage = createMemoryStorage();
  const v8 = createDefaultPlayerState();
  delete (v8 as Record<string, unknown>).enemyLadder;

  storage.setItem(GAME_DATA_STORAGE_KEY, JSON.stringify({ ver: 8, data: v8 }));
  const loaded = loadGameData(storage);

  assert.equal(loaded.enemyLadder.stepIndex, 0);
  assert.equal(
    loaded.enemyLadder.botVariantIndex >= 0 &&
      loaded.enemyLadder.botVariantIndex < ENEMY_BOTS_PER_STEP,
    true,
  );
  assert.equal(loaded.enemyLadder.variantPool.length, ENEMY_BOTS_PER_STEP - 1);
  assert.deepEqual(loaded.enemyLadder.recentResults, []);
  assert.equal(
    JSON.parse(storage.getItem(GAME_DATA_STORAGE_KEY) ?? '{}').ver,
    CURRENT_SAVE_VERSION,
  );
});

test('BrainRoundStatsTracker snapshots attack cell triggers and unblocked hits on round_end', () => {
  const tracker = new BrainRoundStatsTracker();

  // Trigger 1: jab hits unblocked
  tracker.ingestEvents(
    [
      {
        type: 'brain_cell_triggered',
        fighter: 'blue',
        cellId: 'cell_jab',
        cellIndex: 2,
        conditionChipIds: ['cond_enemy_in_range'],
        actionChipId: 'act_jab',
        modifierChipIds: [],
        ability: 'jab',
        cellCooldown: 0.7,
        effectiveChance: 0.8,
        consecutiveTriggers: 1,
      },
      {
        type: 'hit',
        attacker: 'blue',
        target: 'red',
        ability: 'jab',
        damage: 10,
        dirX: 1,
        dirY: 0,
        x: 0,
        y: 0,
        heavy: false,
        godMode: false,
        targetWasStunned: false,
      },
    ],
    'jab',
  );
  tracker.ingestEvents([], null);

  // Trigger 2: jab gets blocked (not a success)
  tracker.ingestEvents(
    [
      {
        type: 'brain_cell_triggered',
        fighter: 'blue',
        cellId: 'cell_jab',
        cellIndex: 2,
        conditionChipIds: ['cond_enemy_in_range'],
        actionChipId: 'act_jab',
        modifierChipIds: [],
        ability: 'jab',
        cellCooldown: 0.7,
        effectiveChance: 0.8,
        consecutiveTriggers: 2,
      },
      {
        type: 'blocked_hit',
        attacker: 'blue',
        target: 'red',
        ability: 'jab',
        dirX: 1,
        dirY: 0,
        x: 0,
        y: 0,
      },
    ],
    'jab',
  );

  // Snapshot not yet updated before round_end
  assert.equal(tracker.getLastRoundSnapshot().hasCompletedRound, false);

  const updated = tracker.ingestEvents(
    [{ type: 'round_end', winner: 'blue', reason: 'ko' }],
    null,
  );
  assert.equal(updated, true);

  const snap = tracker.getLastRoundSnapshot();
  assert.equal(snap.hasCompletedRound, true);
  assert.deepEqual(snap.byCellId['cell_jab'], { triggers: 2, successes: 1 });
});

test('BrainRoundStatsTracker counts block parries and dash starts as cell successes', () => {
  const tracker = new BrainRoundStatsTracker();

  tracker.ingestEvents(
    [
      {
        type: 'brain_cell_triggered',
        fighter: 'blue',
        cellId: 'cell_block',
        cellIndex: 1,
        conditionChipIds: ['cond_enemy_windup'],
        actionChipId: 'act_block',
        modifierChipIds: [],
        ability: 'block',
        cellCooldown: 0.9,
        effectiveChance: 0.8,
        consecutiveTriggers: 1,
      },
      {
        type: 'blocked_hit',
        attacker: 'red',
        target: 'blue',
        ability: 'jab',
        dirX: -1,
        dirY: 0,
        x: 0,
        y: 0,
      },
      // Second blocked hit during same block trigger should not exceed 1 success per trigger
      {
        type: 'blocked_hit',
        attacker: 'red',
        target: 'blue',
        ability: 'jab',
        dirX: -1,
        dirY: 0,
        x: 0,
        y: 0,
      },
    ],
    'block',
  );
  tracker.ingestEvents([], null);

  tracker.ingestEvents(
    [
      {
        type: 'brain_cell_triggered',
        fighter: 'blue',
        cellId: 'cell_dash',
        cellIndex: 0,
        conditionChipIds: ['cond_near_edge'],
        actionChipId: 'act_dash',
        modifierChipIds: [],
        ability: 'dash',
        cellCooldown: 1.0,
        effectiveChance: 1.0,
        consecutiveTriggers: 1,
      },
      {
        type: 'dash_start',
        fighter: 'blue',
        x: 0,
        y: 0,
        angle: 0,
      },
    ],
    'dash',
  );
  tracker.ingestEvents([{ type: 'round_end', winner: 'blue', reason: 'ko' }], null);

  const snap = tracker.getLastRoundSnapshot();
  assert.deepEqual(snap.byCellId['cell_block'], { triggers: 1, successes: 1 });
  assert.deepEqual(snap.byCellId['cell_dash'], { triggers: 1, successes: 1 });
});

test('canEquipChipAfterSlotUpgrade allows a higher-grade chip on a compatible lower-grade slot', () => {
  const loadout = createDefaultBrainLoadout();
  // act_quick_jab is G2, action slot 0 starts at G0
  assert.equal(
    canEquipChipAfterSlotUpgrade(loadout, { kind: 'action', cellIndex: 0, socketIndex: 0 }, ChipId.ActQuickJab),
    true,
  );
  // Incompatible slot kind (condition slot for an action chip) must remain false
  assert.equal(
    canEquipChipAfterSlotUpgrade(loadout, { kind: 'condition', cellIndex: 0, socketIndex: 0 }, ChipId.ActQuickJab),
    false,
  );
});

test('upgradeBrainSlotToGrade upgrades multiple grades atomically and charges cumulative cost', () => {
  const player = createDefaultPlayerState();
  const expectedCost =
    (getSlotUpgradePrice('action', 0) ?? 0) + (getSlotUpgradePrice('action', 1) ?? 0);
  assert.equal(getSlotUpgradeCostToGrade('action', 0, 2), expectedCost);

  player.credits = expectedCost;
  const res = upgradeBrainSlotToGrade(player, { kind: 'action', cellIndex: 0, socketIndex: 0 }, 2);

  assert.equal(res.ok, true);
  assert.equal(res.spent, expectedCost);
  assert.equal(res.newGrade, 2);
  assert.equal(player.credits, 0);
  assert.equal(getSocketGrade(player.brain.cells[0].actionSlot, 0), 2);
  assert.equal(player.stats.slotsUpgraded, 2);
});
