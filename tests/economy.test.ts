import assert from 'node:assert/strict';
import test from 'node:test';

import { ABILITY_SPECS, ARENA_RADIUS, ECONOMY_CONFIG, MAX_ENERGY } from '../src/config';
import { getGradedChipId } from '../src/sim/brain/chips';
import {
  buyBrainCell,
  buyLeafSocket,
  computeKillReward,
  getChipBuyPrice,
  getChipSellPrice,
  getChipUpgradeInfo,
  getNewBrainCellPrice,
  getSlotUpgradeInfo,
  getUnlockSocketPrice,
  grantKillCredits,
  upgradeBrainSlot,
  upgradeChip,
} from '../src/sim/brain/economy';
import { BrainEngine } from '../src/sim/brain/engine';
import {
  buyChip,
  canEquipChipInSlot,
  createDefaultPlayerState,
  equipChipInSlot,
  getFreeChipCount,
  sellChip,
  unlockAllChips,
} from '../src/sim/brain/loadout';
import { AchievementId, ChipId } from '../src/sim/brain/types';
import { resolveAbilitySpecWithModifiers } from '../src/sim/combat';
import { createInitialSimState, stepSim } from '../src/sim/match';
import { updateFighterStep } from '../src/sim/physics';
import type { ControlCommand, SimEvent } from '../src/types';
import { activateGodModeImmediately, groundFighters, positionCloseForDuel } from './helpers';

const IDLE_CMD: ControlCommand = { moveX: 0, moveY: 0, lookAngle: 0, ability: null };

test('computeKillReward grants ring-out bonus and keeps full reward in God Mode', () => {
  const { killBase, koBonus, ringOutBonus, godModeKillMult } = ECONOMY_CONFIG.rewards;

  assert.equal(koBonus, 0);
  assert.ok(ringOutBonus > 0);
  assert.equal(godModeKillMult, 1.0);
  assert.equal(computeKillReward('ko', false), killBase);
  assert.equal(computeKillReward('ring_out', false), killBase + ringOutBonus);
  assert.equal(computeKillReward('ko', true), computeKillReward('ko', false));
  assert.equal(computeKillReward('ring_out', true), computeKillReward('ring_out', false));
});

test('grantKillCredits adds computed reward to player credits', () => {
  const player = createDefaultPlayerState();
  const reward = grantKillCredits(player, 'ko', false);

  assert.equal(reward, computeKillReward('ko', false));
  assert.equal(player.credits, ECONOMY_CONFIG.startingCredits + reward);
});

test('stepSim emits enemy_destroyed on Red KO in normal round', () => {
  const state = createInitialSimState();
  groundFighters(state);
  state.red.hp = 0;
  const events: SimEvent[] = [];

  stepSim(state, IDLE_CMD, IDLE_CMD, events);

  const destroyed = events.find((e) => e.type === 'enemy_destroyed');
  assert.ok(destroyed && destroyed.type === 'enemy_destroyed');
  assert.equal(destroyed.cause, 'ko');
  assert.equal(destroyed.inGodMode, false);
});

test('stepSim emits enemy_destroyed on Red ring-out during God Mode', () => {
  const state = createInitialSimState();
  groundFighters(state);
  activateGodModeImmediately(state);
  state.red.x = ARENA_RADIUS + 5;
  state.red.y = 0;
  const events: SimEvent[] = [];

  stepSim(state, IDLE_CMD, IDLE_CMD, events);

  const destroyed = events.find((e) => e.type === 'enemy_destroyed');
  assert.ok(destroyed && destroyed.type === 'enemy_destroyed');
  assert.equal(destroyed.cause, 'ring_out');
  assert.equal(destroyed.inGodMode, true);
});

test('stepSim does not emit enemy_destroyed on timeout win', () => {
  const state = createInitialSimState();
  groundFighters(state);
  state.red.hp = 4;
  state.timeLeft = 0.01;
  const events: SimEvent[] = [];

  stepSim(state, IDLE_CMD, IDLE_CMD, events);

  assert.equal(events.some((e) => e.type === 'enemy_destroyed'), false);
});

test('buyChip deducts credits and rejects purchase when balance is too low', () => {
  const player = createDefaultPlayerState();
  const price = getChipBuyPrice(ChipId.ActJab);

  player.credits = price - 1;
  assert.equal(buyChip(player, ChipId.ActJab), false);
  assert.equal(player.credits, price - 1);

  player.credits = price;
  assert.equal(buyChip(player, ChipId.ActJab), true);
  assert.equal(player.credits, 0);
  assert.equal(player.inventory[ChipId.ActJab], 2);
});

test('buyChip rejects buying upgraded chip IDs directly from shop', () => {
  const player = createDefaultPlayerState();
  player.credits = 1000;
  const jabG1 = getGradedChipId(ChipId.ActJab, 1);

  assert.equal(buyChip(player, jabG1), false);
  assert.equal(player.credits, 1000);
});

test('sellChip refunds credits proportional to invested grade value', () => {
  const player = createDefaultPlayerState();
  const jabG1 = getGradedChipId(ChipId.ActJab, 1);
  player.credits = 0;
  player.inventory[jabG1] = 1;

  const expectedRefund = getChipSellPrice(jabG1);
  assert.ok(expectedRefund > getChipSellPrice(ChipId.ActJab));
  assert.equal(sellChip(player, jabG1), true);
  assert.equal(player.credits, expectedRefund);
  assert.equal(player.inventory[jabG1], undefined);
});

test('buyBrainCell deducts progressive price and appends an empty grade-0 cell', () => {
  const player = createDefaultPlayerState();
  const firstPrice = getNewBrainCellPrice(player);
  assert.ok(firstPrice !== null);

  player.credits = firstPrice;
  const res = buyBrainCell(player);
  assert.equal(res.ok, true);
  assert.equal(res.spent, firstPrice);
  assert.equal(player.credits, 0);
  assert.equal(player.brain.cells.length, 5);
  assert.deepEqual(player.brain.cells[4].conditionSlot.chipIds, [null]);
  assert.deepEqual(player.brain.cells[4].actionSlot.chipIds, [null]);
  assert.deepEqual(player.brain.cells[4].modifierSlot.chipIds, [null]);

  const secondPrice = getNewBrainCellPrice(player);
  assert.ok(secondPrice !== null && secondPrice > firstPrice);
});

test('buyBrainCell rejects purchase once maxCells limit is reached', () => {
  const player = createDefaultPlayerState();
  player.credits = 10000;

  while (player.brain.cells.length < ECONOMY_CONFIG.brainCells.maxCells) {
    assert.equal(buyBrainCell(player).ok, true);
  }

  assert.equal(getNewBrainCellPrice(player), null);
  const res = buyBrainCell(player);
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'max_cells');
});

test('buyLeafSocket unlocks 2nd and 3rd condition sockets at G0 up to maxLeafSockets', () => {
  const player = createDefaultPlayerState();
  player.credits = 2000;
  const target = { kind: 'condition' as const, cellIndex: 0 };

  assert.equal(getUnlockSocketPrice('condition', 1), ECONOMY_CONFIG.slots.conditionSocketPrices[0]);
  assert.equal(buyLeafSocket(player, target).ok, true);
  assert.equal(player.brain.cells[0].conditionSlot.chipIds.length, 2);
  assert.deepEqual(player.brain.cells[0].conditionSlot.socketGrades, [0, 0]);

  assert.equal(buyLeafSocket(player, target).ok, true);
  assert.equal(player.brain.cells[0].conditionSlot.chipIds.length, 3);
  assert.deepEqual(player.brain.cells[0].conditionSlot.socketGrades, [0, 0, 0]);

  const atMax = buyLeafSocket(player, target);
  assert.equal(atMax.ok, false);
  assert.equal(atMax.reason, 'max_sockets');
});

test('upgradeBrainSlot upgrades individual condition sockets independently without adding new sockets', () => {
  const player = createDefaultPlayerState();
  player.credits = 5000;

  // Upgrade socket 0 all the way to G3 while keeping only 1 socket
  assert.equal(upgradeBrainSlot(player, { kind: 'condition', cellIndex: 0, socketIndex: 0 }).ok, true);
  assert.equal(upgradeBrainSlot(player, { kind: 'condition', cellIndex: 0, socketIndex: 0 }).ok, true);
  assert.equal(upgradeBrainSlot(player, { kind: 'condition', cellIndex: 0, socketIndex: 0 }).ok, true);
  assert.equal(player.brain.cells[0].conditionSlot.chipIds.length, 1);
  assert.deepEqual(player.brain.cells[0].conditionSlot.socketGrades, [3]);

  const atMax = upgradeBrainSlot(player, { kind: 'condition', cellIndex: 0, socketIndex: 0 });
  assert.equal(atMax.ok, false);
  assert.equal(atMax.reason, 'max_grade');

  // Unlocking 2nd socket adds a G0 socket alongside G3 socket 0, and socket 1 can upgrade to G1 independently
  assert.equal(buyLeafSocket(player, { kind: 'condition', cellIndex: 0 }).ok, true);
  assert.deepEqual(player.brain.cells[0].conditionSlot.socketGrades, [3, 0]);
  assert.equal(upgradeBrainSlot(player, { kind: 'condition', cellIndex: 0, socketIndex: 1 }).ok, true);
  assert.deepEqual(player.brain.cells[0].conditionSlot.socketGrades, [3, 1]);
});

test('canEquipChipInSlot enforces per-socket grade limits independently within the same cell', () => {
  const player = createDefaultPlayerState();
  player.credits = 2000;
  assert.equal(buyLeafSocket(player, { kind: 'condition', cellIndex: 0 }).ok, true);
  assert.equal(upgradeBrainSlot(player, { kind: 'condition', cellIndex: 0, socketIndex: 0 }).ok, true);
  // Socket 0 is G1, Socket 1 is G0
  const nearEdgeG1 = getGradedChipId(ChipId.CondNearEdge, 1);
  assert.equal(
    canEquipChipInSlot(player.brain, { kind: 'condition', cellIndex: 0, socketIndex: 0 }, nearEdgeG1),
    true,
  );
  assert.equal(
    canEquipChipInSlot(player.brain, { kind: 'condition', cellIndex: 0, socketIndex: 1 }, nearEdgeG1),
    false,
  );
});

test('upgradeBrainSlot upgrades actionSlot independently and reduces cell cooldown in BrainEngine', () => {
  const player = createDefaultPlayerState();
  player.credits = 2000;
  const target = { kind: 'action' as const, cellIndex: 3 };

  assert.equal(upgradeBrainSlot(player, target).ok, true);
  assert.equal(player.brain.cells[3].actionSlot.grade, 1);
  assert.equal(player.brain.cells[3].conditionSlot.grade, 0);
  assert.equal(player.brain.cells[3].modifierSlot.grade, 0);

  const engine = new BrainEngine(player.brain, { rng: () => 0.0 });
  const state = createInitialSimState();
  groundFighters(state);
  positionCloseForDuel(state, 55);

  const events: SimEvent[] = [];
  engine.decide(state.blue, state.red, true, events);
  const trigger = events.find((e) => e.type === 'brain_cell_triggered');
  assert.ok(trigger && trigger.type === 'brain_cell_triggered');
  const expectedCd =
    Math.round(ABILITY_SPECS.jab.cooldown * ECONOMY_CONFIG.slots.actionCooldownMultByGrade[1] * 1000) /
    1000;
  assert.equal(trigger.cellCooldown, expectedCd);
});

test('upgradeBrainSlot upgrades movementSlot grade to allow upgraded movement chips', () => {
  const player = createDefaultPlayerState();
  const info = getSlotUpgradeInfo(player.brain, { kind: 'movement' });
  assert.ok(info !== null);

  player.credits = info.price;
  const res = upgradeBrainSlot(player, { kind: 'movement' });
  assert.equal(res.ok, true);
  assert.equal(player.credits, 0);
  assert.equal(player.brain.movementSlot.grade, 1);
});

test('upgradeChip upgrades a single free copy in inventory without affecting equipped copies', () => {
  const player = createDefaultPlayerState();
  player.credits = 500;
  assert.equal(buyChip(player, ChipId.ActJab), true);

  const info = getChipUpgradeInfo(ChipId.ActJab);
  assert.ok(info !== null);
  const creditsBefore = player.credits;

  const res = upgradeChip(player, ChipId.ActJab);
  assert.equal(res.ok, true);
  assert.equal(res.nextChipId, getGradedChipId(ChipId.ActJab, 1));
  assert.equal(player.credits, creditsBefore - info.price);
  assert.equal(player.inventory[ChipId.ActJab], 1);
  assert.equal(player.inventory[getGradedChipId(ChipId.ActJab, 1)], 1);
  assert.equal(player.brain.cells[3].actionSlot.chipIds[0], ChipId.ActJab);
});

test('upgradeChip refuses in-place upgrade when brain slot grade is lower than next chip grade', () => {
  const player = createDefaultPlayerState();
  player.credits = 500;

  const res = upgradeChip(player, ChipId.ActJab, { kind: 'action', cellIndex: 3, socketIndex: 0 });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'slot_grade_too_low');
  assert.equal(res.requiredGrade, 1);
  assert.equal(player.credits, 500);
});

test('upgradeChip upgrades an equipped chip in place once its slot meets the required grade', () => {
  const player = createDefaultPlayerState();
  player.credits = 1000;
  const slotAddr = { kind: 'action' as const, cellIndex: 3, socketIndex: 0 };

  assert.equal(upgradeBrainSlot(player, slotAddr).ok, true);
  const res = upgradeChip(player, ChipId.ActJab, slotAddr);

  assert.equal(res.ok, true);
  assert.equal(res.nextChipId, getGradedChipId(ChipId.ActJab, 1));
  assert.equal(player.brain.cells[3].actionSlot.chipIds[0], getGradedChipId(ChipId.ActJab, 1));
  assert.equal(player.inventory[ChipId.ActJab], undefined);
  assert.equal(player.inventory[getGradedChipId(ChipId.ActJab, 1)], 1);
});

test('upgraded family chips remain compatible across linked slots and block same-family duplicates', () => {
  const player = createDefaultPlayerState();
  player.credits = 5000;
  unlockAllChips(player);

  // Upgrade cell 3 slots to G1
  assert.equal(buyLeafSocket(player, { kind: 'condition', cellIndex: 3 }).ok, true);
  assert.equal(upgradeBrainSlot(player, { kind: 'condition', cellIndex: 3, socketIndex: 0 }).ok, true);
  assert.equal(upgradeBrainSlot(player, { kind: 'condition', cellIndex: 3, socketIndex: 1 }).ok, true);
  assert.equal(upgradeBrainSlot(player, { kind: 'action', cellIndex: 3 }).ok, true);
  assert.equal(upgradeBrainSlot(player, { kind: 'modifier', cellIndex: 3 }).ok, true);

  // Upgrade act_jab in place to G1
  assert.equal(
    upgradeChip(player, ChipId.ActJab, { kind: 'action', cellIndex: 3, socketIndex: 0 }).ok,
    true,
  );

  // Buy and upgrade mod_energy_siphon to G1, then equip alongside act_jab_g1
  assert.equal(buyChip(player, ChipId.ModEnergySiphon), true);
  assert.equal(upgradeChip(player, ChipId.ModEnergySiphon).ok, true);
  const siphonG1 = getGradedChipId(ChipId.ModEnergySiphon, 1);
  assert.equal(
    equipChipInSlot(player, { kind: 'modifier', cellIndex: 3, socketIndex: 0 }, siphonG1),
    true,
  );

  // Buying and upgrading cond_enemy_in_range to G1 cannot be equipped in second socket of cell 3 (already has G0)
  assert.equal(buyChip(player, ChipId.CondEnemyInRange), true);
  assert.equal(upgradeChip(player, ChipId.CondEnemyInRange).ok, true);
  const inRangeG1 = getGradedChipId(ChipId.CondEnemyInRange, 1);
  assert.equal(
    canEquipChipInSlot(player.brain, { kind: 'condition', cellIndex: 3, socketIndex: 1 }, inRangeG1),
    false,
  );
  assert.equal(getFreeChipCount(player, inRangeG1), 1);
});

test('act_jab_g3 deals 2 damage and extends reach and knockback in combat spec resolution', () => {
  const baseSpec = resolveAbilitySpecWithModifiers('jab', false, [], undefined, ChipId.ActJab);
  const g3Spec = resolveAbilitySpecWithModifiers(
    'jab',
    false,
    [],
    undefined,
    getGradedChipId(ChipId.ActJab, 3),
  );

  assert.equal(baseSpec.damage, 1);
  assert.equal(g3Spec.damage, 2);
  assert.ok(g3Spec.reach > baseSpec.reach);
  assert.ok(g3Spec.knockback > baseSpec.knockback);
  assert.ok(g3Spec.cooldown < baseSpec.cooldown);
});

test('move_default_g3 increases fighter movement speed during auto-mode physics step', () => {
  const stateG0 = createInitialSimState();
  const stateG3 = createInitialSimState();
  groundFighters(stateG0);
  groundFighters(stateG3);

  const g3Mult = ECONOMY_CONFIG.chips.gradeScaling.moveSpeedMult[3];
  for (let i = 0; i < 6; i++) {
    updateFighterStep(stateG0.blue, { moveX: 1, moveY: 0, lookAngle: 0, ability: null, moveSpeedMult: 1 }, []);
    updateFighterStep(stateG3.blue, { moveX: 1, moveY: 0, lookAngle: 0, ability: null, moveSpeedMult: g3Mult }, []);
  }

  assert.ok(stateG3.blue.vx > stateG0.blue.vx * 1.12);
});

test('mod_energy_siphon_g3 charges more energy per hit and adds zero cooldown penalty', () => {
  const player = createDefaultPlayerState();
  player.credits = 5000;
  player.energy = 0;
  for (let i = 0; i < 3; i++) {
    assert.equal(upgradeBrainSlot(player, { kind: 'modifier', cellIndex: 3 }).ok, true);
  }
  assert.equal(
    equipChipInSlot(player, { kind: 'modifier', cellIndex: 3 }, null),
    true,
  );
  player.completedAchievements = [AchievementId.FirstGodModeUsed];
  player.unlockedChipIds.push(ChipId.ModEnergySiphon);
  player.inventory[ChipId.ModEnergySiphon] = 1;
  assert.equal(upgradeChip(player, ChipId.ModEnergySiphon).ok, true);
  assert.equal(upgradeChip(player, getGradedChipId(ChipId.ModEnergySiphon, 1)).ok, true);
  assert.equal(upgradeChip(player, getGradedChipId(ChipId.ModEnergySiphon, 2)).ok, true);

  const siphonG3 = getGradedChipId(ChipId.ModEnergySiphon, 3);
  assert.equal(
    equipChipInSlot(player, { kind: 'modifier', cellIndex: 3, socketIndex: 0 }, siphonG3),
    true,
  );

  const engine = new BrainEngine(player.brain, { rng: () => 0.0 });
  const state = createInitialSimState();
  groundFighters(state);
  positionCloseForDuel(state, 55);
  state.energy = 0;

  const events: SimEvent[] = [];
  const cmd = engine.decide(state.blue, state.red, true, events, { energy: 0, godMode: false });
  const trigger = events.find((e) => e.type === 'brain_cell_triggered');
  assert.ok(trigger && trigger.type === 'brain_cell_triggered');
  assert.equal(trigger.cellCooldown, ABILITY_SPECS.jab.cooldown);

  // Execute jab until hit lands and verify boosted energy gain
  const hitEvents: SimEvent[] = [];
  stepSim(state, cmd, IDLE_CMD, hitEvents);
  for (let i = 0; i < 10; i++) {
    stepSim(state, IDLE_CMD, IDLE_CMD, hitEvents);
  }
  const energyEv = hitEvents.find((e) => e.type === 'energy_gain');
  assert.ok(energyEv && energyEv.type === 'energy_gain');
  assert.ok(energyEv.amount > 2.5);
  assert.ok(state.energy <= MAX_ENERGY);
});

test('Tier-1 cond_god_ready sells for 50% of its base price and upgrades directly from grade 1 to grade 2', () => {
  const player = createDefaultPlayerState();
  const basePrice = getChipBuyPrice(ChipId.CondGodReady);
  assert.equal(getChipSellPrice(ChipId.CondGodReady), Math.round(basePrice * 0.5));

  const upgradeInfo = getChipUpgradeInfo(ChipId.CondGodReady);
  assert.ok(upgradeInfo);
  assert.equal(upgradeInfo.currentGrade, 1);
  assert.equal(upgradeInfo.nextGrade, 2);
  assert.equal(upgradeInfo.nextChipId, `${ChipId.CondGodReady}_g2`);

  player.credits = 1000;
  player.unlockedChipIds.push(ChipId.CondGodReady);
  player.inventory[ChipId.CondGodReady] = 1;
  const res = upgradeChip(player, ChipId.CondGodReady);
  assert.equal(res.ok, true);
  assert.equal(res.nextChipId, `${ChipId.CondGodReady}_g2`);
  assert.equal(res.newGrade, 2);
});

test('Tier-2 act_god_mode sells for 50% of its base price and upgrades directly from grade 2 to grade 3', () => {
  const basePrice = getChipBuyPrice(ChipId.ActGodMode);
  assert.equal(getChipSellPrice(ChipId.ActGodMode), Math.round(basePrice * 0.5));

  const upgradeInfo = getChipUpgradeInfo(ChipId.ActGodMode);
  assert.ok(upgradeInfo);
  assert.equal(upgradeInfo.currentGrade, 2);
  assert.equal(upgradeInfo.nextGrade, 3);
  assert.equal(upgradeInfo.nextChipId, `${ChipId.ActGodMode}_g3`);
});
