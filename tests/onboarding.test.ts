import assert from 'node:assert/strict';
import test from 'node:test';

import { CHIP_BASE_GRADES, CHIP_REGISTRY, getBaseChipIds } from '../src/sim/brain/chips';
import { buyChip, createDefaultPlayerState, equipChipInSlot, STARTER_UNLOCKED_CHIP_IDS } from '../src/sim/brain/loadout';
import { upgradeBrainSlot } from '../src/sim/brain/economy';
import {
  ACHIEVEMENT_SPECS,
  getAchievementSpecById,
  processOnboardingAndAchievementsOnEvents,
  SHOP_UNLOCK_CREDITS_THRESHOLD,
  syncOnboardingAfterBrainOrEconomyMutation,
} from '../src/sim/brain/onboarding';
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

test('chip base grades are distributed as 12 G0, 10 G1, and 7 G2 chips', () => {
  const baseIds = getBaseChipIds(CHIP_REGISTRY);
  assert.equal(baseIds.length, 29);

  let g0 = 0;
  let g1 = 0;
  let g2 = 0;
  for (const id of baseIds) {
    const grade = CHIP_BASE_GRADES[id as keyof typeof CHIP_BASE_GRADES];
    if (grade === 0) g0 += 1;
    else if (grade === 1) g1 += 1;
    else if (grade === 2) g2 += 1;
  }

  assert.equal(g0, 12);
  assert.equal(g1, 10);
  assert.equal(g2, 7);
});

test('starter unlocked chips include exactly 9 equipped chips plus cond_enemy_not_blocking and mod_extended_reach', () => {
  assert.equal(STARTER_UNLOCKED_CHIP_IDS.length, 11);
  assert.equal(STARTER_UNLOCKED_CHIP_IDS.includes(ChipId.CondEnemyNotBlocking), true);
  assert.equal(STARTER_UNLOCKED_CHIP_IDS.includes(ChipId.ModExtendedReach), true);
  assert.equal(STARTER_UNLOCKED_CHIP_IDS.includes(ChipId.ModEnergySiphon), false);
});

test('achievements cover every non-starter chip exactly once plus 3 tier milestones', () => {
  assert.equal(ACHIEVEMENT_SPECS.length, 21);
  const chipSpecs = ACHIEVEMENT_SPECS.filter((s) => s.rewardChipId !== null);
  const rewardIds = new Set(chipSpecs.map((s) => s.rewardChipId));
  assert.equal(chipSpecs.length, 18);
  assert.equal(rewardIds.size, 18);
  for (const id of STARTER_UNLOCKED_CHIP_IDS) {
    assert.equal(rewardIds.has(id), false);
  }
});

test('credits and combat stats do not accrue before first God Mode ends', () => {
  const player = createDefaultPlayerState();
  const state = createInitialSimState();

  const res = processOnboardingAndAchievementsOnEvents(player, state, [
    { type: 'enemy_destroyed', cause: 'ko', x: 0, y: 0, inGodMode: true },
    {
      type: 'hit',
      attacker: 'blue',
      target: 'red',
      ability: 'jab',
      damage: 1,
      dirX: 1,
      dirY: 0,
      x: 0,
      y: 0,
      heavy: false,
    },
  ]);

  assert.equal(res.creditsEarned, 0);
  assert.equal(player.credits, 0);
  assert.equal(player.onboarding.creditsUnlocked, false);
  assert.equal(player.onboarding.shopUnlocked, false);
  assert.equal(player.stats.totalKills, 0);
  assert.equal(player.stats.jabHits, 0);
});

test('first god_mode_end unlocks brain, achievements, speed control, and grants mod_energy_siphon as NEW in inventory', () => {
  const player = createDefaultPlayerState();
  const state = createInitialSimState();

  const res = processOnboardingAndAchievementsOnEvents(player, state, [
    { type: 'god_mode_end' },
  ]);

  assert.equal(res.unlockedAchievements.length, 1);
  assert.equal(res.unlockedAchievements[0].rewardChipId, ChipId.ModEnergySiphon);
  assert.equal(res.unlockedAchievements[0].grantedFreeCopy, true);
  assert.equal(player.inventory[ChipId.ModEnergySiphon], 1);
  assert.equal(player.onboarding.brainUnlocked, true);
  assert.equal(player.onboarding.achievementsUnlocked, true);
  assert.equal(player.onboarding.creditsUnlocked, false);
  assert.equal(player.onboarding.speedControlUnlocked, true);
  assert.equal(player.onboarding.brainAttentionPending, true);
  assert.equal(player.onboarding.inventoryAttentionPending, true);
  assert.deepEqual(player.onboarding.newInventoryChipIds, [ChipId.ModEnergySiphon]);
  assert.equal(player.onboarding.pendingBanners.includes('chips_intro'), true);
});

test('equipping mod_energy_siphon completes Stage 3 and clears brainAttentionPending', () => {
  const player = createDefaultPlayerState();
  processOnboardingAndAchievementsOnEvents(player, createInitialSimState(), [
    { type: 'god_mode_end' },
  ]);

  assert.equal(
    equipChipInSlot(player, { kind: 'modifier', cellIndex: 3 }, ChipId.ModEnergySiphon),
    true,
  );
  syncOnboardingAfterBrainOrEconomyMutation(player, 'equip');

  assert.equal(player.onboarding.firstChipEquipped, true);
  assert.equal(player.onboarding.creditsUnlocked, false);
  assert.equal(player.onboarding.brainAttentionPending, false);
});

test('first kill after first God Mode ends accrues credits and unlocks credits pill even before firstChipEquipped', () => {
  const player = createDefaultPlayerState();
  player.onboarding.brainUnlocked = true;

  const res = processOnboardingAndAchievementsOnEvents(player, createInitialSimState(), [
    { type: 'enemy_destroyed', cause: 'ko', x: 10, y: 20, inGodMode: false },
  ]);

  assert.ok(res.creditsEarned > 0);
  assert.equal(player.credits, res.creditsEarned);
  assert.equal(player.onboarding.creditsUnlocked, true);
  assert.equal(player.onboarding.shopUnlocked, false);
  assert.equal(player.stats.totalKills, 0);
});

test('first kill after firstChipEquipped accrues credits and unlocks credits pill without opening shop before threshold', () => {
  const player = createDefaultPlayerState();
  player.onboarding.brainUnlocked = true;
  player.onboarding.firstChipEquipped = true;

  const res = processOnboardingAndAchievementsOnEvents(player, createInitialSimState(), [
    { type: 'enemy_destroyed', cause: 'ko', x: 10, y: 20, inGodMode: false },
  ]);

  assert.ok(res.creditsEarned > 0 && res.creditsEarned < SHOP_UNLOCK_CREDITS_THRESHOLD);
  assert.equal(player.credits, res.creditsEarned);
  assert.equal(player.onboarding.creditsUnlocked, true);
  assert.equal(player.onboarding.shopUnlocked, false);
});

test('reaching SHOP_UNLOCK_CREDITS_THRESHOLD unlocks shop panel', () => {
  const player = createDefaultPlayerState();
  player.onboarding.brainUnlocked = true;
  player.onboarding.firstChipEquipped = true;
  player.onboarding.creditsUnlocked = true;
  player.credits = SHOP_UNLOCK_CREDITS_THRESHOLD - 10;

  processOnboardingAndAchievementsOnEvents(player, createInitialSimState(), [
    { type: 'enemy_destroyed', cause: 'ko', x: 0, y: 0, inGodMode: false },
  ]);

  assert.ok(player.credits >= SHOP_UNLOCK_CREDITS_THRESHOLD);
  assert.equal(player.onboarding.shopUnlocked, true);
  assert.equal(player.onboarding.shopAttentionPending, true);
});

test('buying an extra condition chip unlocks multi-sockets layout and queues its banner', () => {
  const player = createDefaultPlayerState();
  player.onboarding.brainUnlocked = true;
  player.onboarding.firstChipEquipped = true;
  player.onboarding.shopUnlocked = true;
  player.credits = 200;

  assert.equal(buyChip(player, ChipId.CondEnemyNotBlocking), true);
  syncOnboardingAfterBrainOrEconomyMutation(player, 'buy_chip');

  assert.equal(player.onboarding.multiSocketsUnlocked, true);
  assert.equal(player.onboarding.pendingBanners.includes('multi_sockets'), true);
});

test('cell reorder unlocks on its dedicated step after buying and equipping a chip', () => {
  const player = createDefaultPlayerState();
  player.onboarding.brainUnlocked = true;
  player.onboarding.firstChipEquipped = true;
  player.onboarding.shopUnlocked = true;
  player.credits = 200;

  assert.equal(buyChip(player, ChipId.ModExtendedReach), true);
  syncOnboardingAfterBrainOrEconomyMutation(player, 'buy_chip');
  assert.equal(player.onboarding.cellReorderUnlocked, false);

  syncOnboardingAfterBrainOrEconomyMutation(player, 'equip');
  assert.equal(player.onboarding.cellReorderUnlocked, true);
  assert.equal(player.onboarding.pendingBanners.includes('cell_reorder'), true);
});

test('first G1 achievement grants a free copy to inventory, unlocks slot upgrades, and keeps chip upgrades locked', () => {
  const player = createDefaultPlayerState();
  player.onboarding.brainUnlocked = true;
  player.onboarding.firstChipEquipped = true;
  player.onboarding.shopUnlocked = true;
  player.enemyLadder.highestStepIndex = 12; // Tier 5 reached (G1 unlocked)
  player.completedAchievements.push(AchievementId.ReachTier5);
  player.stats.pushHits = (getAchievementSpecById(AchievementId.PushHits10)?.target ?? 3) - 1;

  const res = processOnboardingAndAchievementsOnEvents(player, createInitialSimState(), [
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
      heavy: false,
    },
  ]);

  assert.equal(res.unlockedAchievements.length, 1);
  assert.equal(res.unlockedAchievements[0].achievementId, AchievementId.PushHits10);
  assert.equal(res.unlockedAchievements[0].isFirstG1Drop, true);
  assert.equal(player.inventory[ChipId.ModHeavyImpact], 1);
  assert.equal(player.onboarding.newInventoryChipIds.includes(ChipId.ModHeavyImpact), true);
  assert.equal(player.onboarding.slotUpgradesUnlocked, true);
  assert.equal(player.onboarding.chipUpgradesUnlocked, false);
});

test('upgrading a brain slot unlocks chip upgrades and completes slot_upgraded_1 achievement', () => {
  const player = createDefaultPlayerState();
  player.onboarding.brainUnlocked = true;
  player.onboarding.firstChipEquipped = true;
  player.onboarding.shopUnlocked = true;
  player.onboarding.firstG1GrantedFree = true;
  player.onboarding.slotUpgradesUnlocked = true;
  player.enemyLadder.highestStepIndex = 12; // Tier 5 reached (G1 unlocked)
  player.credits = 500;

  assert.equal(upgradeBrainSlot(player, { kind: 'modifier', cellIndex: 3, socketIndex: 0 }).ok, true);
  const unlocked = syncOnboardingAfterBrainOrEconomyMutation(player, 'upgrade_slot');

  assert.equal(player.onboarding.chipUpgradesUnlocked, true);
  assert.equal(player.onboarding.pendingBanners.includes('chip_upgrades'), true);
  assert.equal(unlocked.some((u) => u.achievementId === AchievementId.SlotUpgraded1), true);
});

test('completing a movement achievement unlocks movement row and queues its banner', () => {
  const player = createDefaultPlayerState();
  player.onboarding.brainUnlocked = true;
  player.onboarding.firstChipEquipped = true;
  player.onboarding.shopUnlocked = true;
  player.onboarding.firstG1GrantedFree = true;
  player.enemyLadder.highestStepIndex = 27; // Tier 10 reached (G2 unlocked)
  player.stats.totalKills = (getAchievementSpecById(AchievementId.EnemyKills8)?.target ?? 15) - 1;

  const res = processOnboardingAndAchievementsOnEvents(player, createInitialSimState(), [
    { type: 'enemy_destroyed', cause: 'ko', x: 0, y: 0, inGodMode: false },
  ]);

  assert.equal(res.unlockedAchievements.some((u) => u.achievementId === AchievementId.EnemyKills8), true);
  assert.equal(player.onboarding.movementUnlocked, true);
  assert.equal(player.onboarding.pendingBanners.includes('movement'), true);
});

test('v7 to v8 migration remaps promoted G1 and G2 chip IDs and unlocks veteran onboarding', () => {
  const storage = createMemoryStorage();
  const v7 = createDefaultPlayerState();
  v7.credits = 150;
  v7.inventory[`${ChipId.MoveSumo}_g1`] = 1;
  v7.inventory[`${ChipId.ActHeavySmash}_g1`] = 1;
  v7.inventory[`${ChipId.MoveBrawler}_g2`] = 1;
  v7.brain.movementSlot.grade = 1;
  v7.brain.movementSlot.socketGrades = [1];
  v7.brain.movementSlot.chipIds = [`${ChipId.MoveSumo}_g1`];
  delete (v7 as Record<string, unknown>).onboarding;

  storage.setItem(GAME_DATA_STORAGE_KEY, JSON.stringify({ ver: 7, data: v7 }));
  const loaded = loadGameData(storage);

  assert.equal(loaded.inventory[ChipId.MoveSumo], 1);
  assert.equal(loaded.inventory[ChipId.ActHeavySmash], 1);
  assert.equal(loaded.inventory[ChipId.MoveBrawler], 1);
  assert.equal(loaded.brain.movementSlot.chipIds[0], ChipId.MoveSumo);
  assert.equal(loaded.onboarding.brainUnlocked, true);
  assert.equal(loaded.onboarding.shopUnlocked, true);
  assert.equal(JSON.parse(storage.getItem(GAME_DATA_STORAGE_KEY) ?? '{}').ver, CURRENT_SAVE_VERSION);
});

test('v7 to v8 migration keeps untouched save at onboarding Stage 0', () => {
  const storage = createMemoryStorage();
  const v7 = createDefaultPlayerState();
  delete (v7 as Record<string, unknown>).onboarding;

  storage.setItem(GAME_DATA_STORAGE_KEY, JSON.stringify({ ver: 7, data: v7 }));
  const loaded = loadGameData(storage);

  assert.equal(loaded.onboarding.brainUnlocked, false);
  assert.equal(loaded.onboarding.shopUnlocked, false);
  assert.equal(loaded.onboarding.firstChipEquipped, false);
});

test('processOnboardingAndAchievementsOnEvents reports incremental achievement progress on each hit', () => {
  const player = createDefaultPlayerState();
  player.onboarding.brainUnlocked = true;
  player.onboarding.firstChipEquipped = true;
  player.enemyLadder.highestStepIndex = 27; // Tier 10 reached (G2 jabHits unlocked)

  const res = processOnboardingAndAchievementsOnEvents(player, createInitialSimState(), [
    {
      type: 'hit',
      attacker: 'blue',
      target: 'red',
      ability: 'jab',
      damage: 1,
      dirX: 1,
      dirY: 0,
      x: 0,
      y: 0,
      heavy: false,
    },
  ]);

  assert.deepEqual(res.progressedAchievements, [
    { id: AchievementId.JabHits15, delta: 1 },
  ]);
});
