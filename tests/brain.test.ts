import assert from 'node:assert/strict';
import test from 'node:test';

import { ABILITY_SPECS, ARENA_RADIUS, MAX_ENERGY, SIM_DT } from '../src/config';
import { InputLogic } from '../src/input/inputLogic';
import { CHIP_REGISTRY, getBaseChipIds, getChipById } from '../src/sim/brain/chips';
import {
  BrainEngine,
  CELL_FATIGUE_RESET_SEC,
  computeEffectiveCellChance,
} from '../src/sim/brain/engine';
import { BrainCellRunner } from '../src/sim/brain/slots';
import {
  GOD_MODE_ACTIVATIONS_FOR_COND_UNLOCK,
  GOD_MODE_KILLS_FOR_ACT_UNLOCK,
  buyChip,
  canEquipChipInSlot,
  createBrainCellConfig,
  createDefaultBrainLoadout,
  createDefaultPlayerState,
  equipChipInSlot,
  getFreeChipCount,
  grantAchievementChip,
  moveOrSwapBrainChip,
  recordGodModeActivation,
  recordGodModeKill,
  reorderBrainCell,
  sellChip,
  toggleCellConditionOperator,
  unlockAllChips,
} from '../src/sim/brain/loadout';
import { sortChipIds } from '../src/ui/chipCatalog';
import {
  AchievementId,
  ChipId,
  type BrainCellTriggerInfo,
  type BrainLoadout,
  type ChipDefinition,
  type ConditionChip,
  type ModifierChip,
  type MovementChip,
} from '../src/sim/brain/types';
import { resolveAbilitySpecWithModifiers } from '../src/sim/combat';
import { createInitialSimState, stepSim } from '../src/sim/match';
import type { SimEvent } from '../src/types';
import { groundFighters, positionCloseForDuel } from './helpers';

function makeAlwaysTrueCond(
  id: string,
  grade = 0,
  rerollCooldown = 0.25,
  cooldownCost = 0,
  baseChance = 0.8,
): ConditionChip {
  return {
    id,
    kind: 'condition',
    grade,
    cooldownCost,
    baseChance,
    rerollCooldown,
    canEquip: (slotCtx) =>
      slotCtx.slotKind === 'condition' &&
      grade <= slotCtx.slotGrade &&
      !slotCtx.currentChipIds.includes(id),
    evaluate: () => true,
  };
}

function makeAlwaysFalseCond(id: string, grade = 0, baseChance = 0.8): ConditionChip {
  return {
    id,
    kind: 'condition',
    grade,
    cooldownCost: 0,
    baseChance,
    rerollCooldown: 0.25,
    canEquip: (slotCtx) =>
      slotCtx.slotKind === 'condition' &&
      grade <= slotCtx.slotGrade &&
      !slotCtx.currentChipIds.includes(id),
    evaluate: () => false,
  };
}

test('starter player state has 4 grade-0 cells, grade-0 movement slot, and zero free copies', () => {
  const player = createDefaultPlayerState();

  assert.equal(player.brain.movementSlot.grade, 0);
  assert.deepEqual(player.brain.movementSlot.chipIds, [ChipId.MoveDefault]);
  assert.equal(player.brain.cells.length, 4);
  for (const cell of player.brain.cells) {
    assert.equal(cell.grade, 0);
    assert.equal(cell.conditionSlot.grade, 0);
    assert.equal(cell.actionSlot.grade, 0);
    assert.equal(cell.modifierSlot.grade, 0);
    assert.deepEqual(cell.modifierSlot.chipIds, [null]);
  }
  assert.equal(getFreeChipCount(player, ChipId.ActJab), 0);
  assert.equal(getFreeChipCount(player, ChipId.CondNearEdge), 0);
});

test('BrainEngine evaluates cells strictly top-to-bottom by priority', () => {
  const loadout = createDefaultBrainLoadout();
  const engine = new BrainEngine(loadout, { rng: () => 0.0 });
  const state = createInitialSimState();
  groundFighters(state);

  // Near edge AND enemy stunned AND enemy in range: Cell 1 (near edge -> dash) must win
  state.blue.x = ARENA_RADIUS - 15;
  state.blue.y = 0;
  state.red.x = ARENA_RADIUS - 65;
  state.red.y = 0;
  state.red.hitstun = 0.8;

  const cmd = engine.decide(state.blue, state.red, true);
  assert.equal(cmd.ability, 'dash');
});

test('BrainEngine falls through to lower-priority cell when higher cell is on cooldown', () => {
  const loadout = createDefaultBrainLoadout();
  const engine = new BrainEngine(loadout, { rng: () => 0.0 });
  const state = createInitialSimState();
  positionCloseForDuel(state, 50);
  state.red.hitstun = 0.8;

  const first = engine.decide(state.blue, state.red, true);
  assert.equal(first.ability, 'push');

  // Next tick: Cell 3 (push) is on cooldown, so Cell 4 (enemy in range -> jab) should fire
  const second = engine.decide(state.blue, state.red, true);
  assert.equal(second.ability, 'jab');
});

test('BrainCell cooldown equals sum of cooldownCost of all equipped chips including mod_energy_siphon (+100ms)', () => {
  const loadout = createDefaultBrainLoadout();
  loadout.cells[3].modifierSlot.chipIds[0] = ChipId.ModEnergySiphon;
  const engine = new BrainEngine(loadout, { rng: () => 0.0 });
  const state = createInitialSimState();
  positionCloseForDuel(state, 50);

  const cmd = engine.decide(state.blue, state.red, true);
  assert.equal(cmd.ability, 'jab');
  assert.deepEqual(cmd.actionModifierIds, [ChipId.ModEnergySiphon]);

  const cellRuntime = engine.getCellRuntimes()[3];
  const expectedCd = ABILITY_SPECS.jab.cooldown + 0.1;
  assert.ok(Math.abs(cellRuntime.cooldownRemaining - expectedCd) < 1e-9);
});

test('computeEffectiveCellChance decays on consecutive triggers of the same cell', () => {
  assert.ok(Math.abs(computeEffectiveCellChance(0.8, 0) - 0.8) < 1e-9);
  assert.ok(Math.abs(computeEffectiveCellChance(0.8, 1) - 0.5) < 1e-9);
  assert.ok(Math.abs(computeEffectiveCellChance(0.8, 2) - 0.25) < 1e-9);
  assert.ok(Math.abs(computeEffectiveCellChance(0.8, 3) - 0.1) < 1e-9);
  assert.ok(Math.abs(computeEffectiveCellChance(0.8, 10) - 0.1) < 1e-9);
});

test('baseChance >= 1.0 bypasses consecutive-trigger fatigue decay', () => {
  assert.equal(computeEffectiveCellChance(1.0, 0), 1.0);
  assert.equal(computeEffectiveCellChance(1.0, 5), 1.0);
});

test('consecutive-trigger fatigue resets when a different cell fires', () => {
  const loadout = createDefaultBrainLoadout();
  const engine = new BrainEngine(loadout, { rng: () => 0.0 });
  const state = createInitialSimState();
  positionCloseForDuel(state, 50);

  // Trigger Cell 4 (jab) once
  engine.decide(state.blue, state.red, true);
  assert.equal(engine.getCellRuntimes()[3].consecutiveTriggers, 1);

  // Trigger Cell 3 (enemy stunned -> push): should reset Cell 4 streak to 0
  state.red.hitstun = 0.8;
  const cmd = engine.decide(state.blue, state.red, true);
  assert.equal(cmd.ability, 'push');
  assert.equal(engine.getCellRuntimes()[2].consecutiveTriggers, 1);
  assert.equal(engine.getCellRuntimes()[3].consecutiveTriggers, 0);
});

test('consecutive-trigger fatigue resets after CELL_FATIGUE_RESET_SEC of inactivity', () => {
  const triggers: BrainCellTriggerInfo[] = [];
  const loadout = createDefaultBrainLoadout();
  const engine = new BrainEngine(loadout, {
    rng: () => 0.0,
    onTrigger: (info) => triggers.push(info),
  });
  const state = createInitialSimState();
  positionCloseForDuel(state, 50);

  engine.decide(state.blue, state.red, true);
  assert.equal(triggers[0].effectiveChance, 0.8);

  // Advance past fatigue reset window without triggering abilities
  const idleTicks = Math.ceil(CELL_FATIGUE_RESET_SEC / SIM_DT) + 1;
  for (let i = 0; i < idleTicks; i++) {
    engine.decide(state.blue, state.red, false);
  }

  engine.decide(state.blue, state.red, true);
  assert.equal(triggers[1].effectiveChance, 0.8);
  assert.equal(triggers[1].consecutiveTriggers, 1);
});

test('failed chance roll puts cell on condition chip rerollCooldown and falls through to next cell', () => {
  const customRegistry: Record<string, ChipDefinition> = {
    ...CHIP_REGISTRY,
    cond_test_a: makeAlwaysTrueCond('cond_test_a', 0, 0.3),
    cond_test_b: makeAlwaysTrueCond('cond_test_b', 0, 0.2),
  };
  const loadout: BrainLoadout = {
    movementSlot: {
      id: 'movement',
      kind: 'movement',
      grade: 0,
      chipIds: [ChipId.MoveDefault],
    },
    cells: [
      createBrainCellConfig('cell-1', 'cond_test_a', ChipId.ActPush),
      createBrainCellConfig('cell-2', 'cond_test_b', ChipId.ActJab),
    ],
  };

  // First roll (cell-1) fails (>= 0.8), second roll (cell-2) succeeds (< 0.8)
  const rolls = [0.95, 0.1, 0.0, 0.0];
  let rollIdx = 0;
  const engine = new BrainEngine(loadout, {
    registry: customRegistry,
    rng: () => rolls[Math.min(rollIdx++, rolls.length - 1)],
  });
  const state = createInitialSimState();
  positionCloseForDuel(state, 50);

  const first = engine.decide(state.blue, state.red, true);
  assert.equal(first.ability, 'jab');

  // On the very next tick cell-1 is still in its 0.3s rerollCooldown, so it does not fire even with roll=0.0
  const second = engine.decide(state.blue, state.red, true);
  assert.equal(second.ability, null);

  // After 0.3s (6 ticks) rerollCooldown expires and cell-1 fires
  let firedPush = false;
  for (let i = 0; i < 6; i++) {
    const cmd = engine.decide(state.blue, state.red, true);
    if (cmd.ability === 'push') {
      firedPush = true;
      break;
    }
  }
  assert.equal(firedPush, true);
});

test('grade-1 ConditionSlot evaluates 2 conditions with AND operator', () => {
  const registry: Record<string, ChipDefinition> = {
    ...CHIP_REGISTRY,
    cond_t: makeAlwaysTrueCond('cond_t'),
    cond_f: makeAlwaysFalseCond('cond_f'),
  };
  const cell = createBrainCellConfig('cell-1', 'cond_t', ChipId.ActJab, null, 1);
  cell.conditionSlot.chipIds = ['cond_t', 'cond_f'];
  cell.conditionSlot.operator = 'AND';

  const loadout: BrainLoadout = {
    movementSlot: createDefaultBrainLoadout().movementSlot,
    cells: [cell],
  };
  const engine = new BrainEngine(loadout, { registry, rng: () => 0.0 });
  const state = createInitialSimState();
  positionCloseForDuel(state, 50);

  const cmd = engine.decide(state.blue, state.red, true);
  assert.equal(cmd.ability, null);
});

test('grade-1 ConditionSlot evaluates 2 conditions with OR operator', () => {
  const registry: Record<string, ChipDefinition> = {
    ...CHIP_REGISTRY,
    cond_t: makeAlwaysTrueCond('cond_t'),
    cond_f: makeAlwaysFalseCond('cond_f'),
  };
  const cell = createBrainCellConfig('cell-1', 'cond_t', ChipId.ActJab, null, 1);
  cell.conditionSlot.chipIds = ['cond_f', 'cond_t'];
  cell.conditionSlot.operator = 'OR';

  const loadout: BrainLoadout = {
    movementSlot: createDefaultBrainLoadout().movementSlot,
    cells: [cell],
  };
  const engine = new BrainEngine(loadout, { registry, rng: () => 0.0 });
  const state = createInitialSimState();
  positionCloseForDuel(state, 50);

  const cmd = engine.decide(state.blue, state.red, true);
  assert.equal(cmd.ability, 'jab');
});

test('grade-2 ConditionSlot supports 3 conditions with a single uniform operator', () => {
  const registry: Record<string, ChipDefinition> = {
    ...CHIP_REGISTRY,
    cond_1: makeAlwaysTrueCond('cond_1'),
    cond_2: makeAlwaysTrueCond('cond_2'),
    cond_3: makeAlwaysTrueCond('cond_3'),
  };
  const cell = createBrainCellConfig('cell-1', 'cond_1', ChipId.ActJab, null, 2);
  assert.equal(cell.conditionSlot.chipIds.length, 3);
  cell.conditionSlot.chipIds = ['cond_1', 'cond_2', 'cond_3'];
  cell.conditionSlot.operator = 'AND';

  const loadout: BrainLoadout = {
    movementSlot: createDefaultBrainLoadout().movementSlot,
    cells: [cell],
  };
  const engine = new BrainEngine(loadout, { registry, rng: () => 0.0 });
  const state = createInitialSimState();
  positionCloseForDuel(state, 50);

  const cmd = engine.decide(state.blue, state.red, true);
  assert.equal(cmd.ability, 'jab');
});

test('grade-1 ModifierSlot applies multiple modifiers in sequence and sums cooldown costs', () => {
  const modDir: ModifierChip = {
    id: 'mod_dir_right',
    kind: 'modifier',
    grade: 0,
    cooldownCost: 0.15,
    canEquip: (slotCtx) => slotCtx.slotKind === 'modifier',
    modifyExecution: (_scene, _ctx, res) => ({
      ...res,
      moveOverride: { x: 1, y: 2 },
    }),
  };
  const modFlip: ModifierChip = {
    id: 'mod_dir_flip',
    kind: 'modifier',
    grade: 0,
    cooldownCost: 0.05,
    canEquip: (slotCtx) => slotCtx.slotKind === 'modifier',
    modifyExecution: (_scene, _ctx, res) => ({
      ...res,
      moveOverride: res.moveOverride
        ? { x: -res.moveOverride.x, y: -res.moveOverride.y }
        : { x: 0, y: 1 },
    }),
  };
  const registry: Record<string, ChipDefinition> = {
    ...CHIP_REGISTRY,
    cond_always: makeAlwaysTrueCond('cond_always'),
    mod_dir_right: modDir,
    mod_dir_flip: modFlip,
  };

  const cell = createBrainCellConfig('cell-1', 'cond_always', ChipId.ActDash, null, 1);
  cell.actionSlot.grade = 0;
  assert.equal(cell.modifierSlot.chipIds.length, 2);
  cell.modifierSlot.chipIds = ['mod_dir_right', 'mod_dir_flip'];

  const loadout: BrainLoadout = {
    movementSlot: createDefaultBrainLoadout().movementSlot,
    cells: [cell],
  };
  const engine = new BrainEngine(loadout, { registry, rng: () => 0.0 });
  const state = createInitialSimState();
  positionCloseForDuel(state, 50);

  const cmd = engine.decide(state.blue, state.red, true);
  assert.equal(cmd.ability, 'dash');
  assert.equal(cmd.moveX, -1);
  assert.equal(cmd.moveY, -2);
  assert.deepEqual(cmd.actionModifierIds, ['mod_dir_right', 'mod_dir_flip']);

  const expectedCd = ABILITY_SPECS.dash.cooldown + 0.15 + 0.05;
  assert.ok(Math.abs(engine.getCellRuntimes()[0].cooldownRemaining - expectedCd) < 1e-9);
});

test('canEquip rejects a higher-grade chip in a lower-grade slot', () => {
  const highGradeCond = makeAlwaysTrueCond('cond_grade_2', 2);
  const registry: Record<string, ChipDefinition> = {
    ...CHIP_REGISTRY,
    cond_grade_2: highGradeCond,
  };
  const loadout = createDefaultBrainLoadout();

  assert.equal(
    canEquipChipInSlot(loadout, { kind: 'condition', cellIndex: 0 }, 'cond_grade_2', registry),
    false,
  );

  loadout.cells[0].conditionSlot.grade = 2;
  loadout.cells[0].conditionSlot.socketGrades = [2];
  assert.equal(
    canEquipChipInSlot(loadout, { kind: 'condition', cellIndex: 0 }, 'cond_grade_2', registry),
    true,
  );
});

test('mod_energy_siphon can be equipped in grade-0 modifier slot for jab, push, and block', () => {
  const loadout = createDefaultBrainLoadout();

  // Cell 1 = dash, Cell 2 = block, Cell 3 = push, Cell 4 = jab (all grade 0)
  assert.equal(
    canEquipChipInSlot(loadout, { kind: 'modifier', cellIndex: 1 }, ChipId.ModEnergySiphon),
    true,
  );
  assert.equal(
    canEquipChipInSlot(loadout, { kind: 'modifier', cellIndex: 2 }, ChipId.ModEnergySiphon),
    true,
  );
  assert.equal(
    canEquipChipInSlot(loadout, { kind: 'modifier', cellIndex: 3 }, ChipId.ModEnergySiphon),
    true,
  );
});

test('mod_energy_siphon cannot be equipped when linked action is dash or empty', () => {
  const loadout = createDefaultBrainLoadout();

  assert.equal(
    canEquipChipInSlot(loadout, { kind: 'modifier', cellIndex: 0 }, ChipId.ModEnergySiphon),
    false,
  );

  loadout.cells[3].actionSlot.chipIds[0] = null;
  assert.equal(
    canEquipChipInSlot(loadout, { kind: 'modifier', cellIndex: 3 }, ChipId.ModEnergySiphon),
    false,
  );
});

test('changing cell action unequips now-incompatible modifier back to free inventory', () => {
  const player = createDefaultPlayerState();
  grantAchievementChip(player, AchievementId.FirstGodModeUsed, ChipId.ModEnergySiphon);
  assert.equal(getFreeChipCount(player, ChipId.ModEnergySiphon), 1);

  const equipped = equipChipInSlot(
    player,
    { kind: 'modifier', cellIndex: 3 },
    ChipId.ModEnergySiphon,
  );
  assert.equal(equipped, true);
  assert.equal(getFreeChipCount(player, ChipId.ModEnergySiphon), 0);

  // Removing jab from cell 3 makes mod_energy_siphon incompatible -> auto-unequipped
  const cleared = equipChipInSlot(player, { kind: 'action', cellIndex: 3 }, null);
  assert.equal(cleared, true);
  assert.equal(player.brain.cells[3].modifierSlot.chipIds[0], null);
  assert.equal(getFreeChipCount(player, ChipId.ModEnergySiphon), 1);
});

test('cond_prev_cell_on_cooldown cannot be equipped in topmost cell 0', () => {
  const loadout = createDefaultBrainLoadout();
  loadout.cells[0].conditionSlot.grade = 2;
  loadout.cells[0].conditionSlot.socketGrades = [2];
  loadout.cells[1].conditionSlot.grade = 2;
  loadout.cells[1].conditionSlot.socketGrades = [2];

  assert.equal(
    canEquipChipInSlot(loadout, { kind: 'condition', cellIndex: 0 }, ChipId.CondPrevCellOnCooldown),
    false,
  );
  assert.equal(
    canEquipChipInSlot(loadout, { kind: 'condition', cellIndex: 1 }, ChipId.CondPrevCellOnCooldown),
    true,
  );
});

test('cond_prev_cell_on_cooldown chains cell 1 while cell 0 is on cooldown and stops after recovery', () => {
  const registry: Record<string, ChipDefinition> = {
    ...CHIP_REGISTRY,
    cond_trigger_once: {
      id: 'cond_trigger_once',
      kind: 'condition',
      grade: 0,
      cooldownCost: 0,
      rerollCooldown: 0.2,
      canEquip: (slotCtx) => slotCtx.slotKind === 'condition',
      evaluate: (scene) => scene.tick === 1,
    },
  };
  const loadout: BrainLoadout = {
    movementSlot: createDefaultBrainLoadout().movementSlot,
    cells: [
      createBrainCellConfig('cell-1', 'cond_trigger_once', ChipId.ActJab),
      createBrainCellConfig('cell-2', ChipId.CondPrevCellOnCooldown, ChipId.ActPush),
    ],
  };

  const engine = new BrainEngine(loadout, { registry, rng: () => 0.0 });
  const state = createInitialSimState();
  positionCloseForDuel(state, 50);

  // Tick 1: cell-1 fires jab and enters cooldown
  const first = engine.decide(state.blue, state.red, true);
  assert.equal(first.ability, 'jab');

  // Tick 2: cell-1 is on cooldown, so cell-2 sees prev cell on cooldown and chains push
  const second = engine.decide(state.blue, state.red, true);
  assert.equal(second.ability, 'push');

  // Advance until both cells recover from cooldown
  const recoveryTicks = Math.ceil(ABILITY_SPECS.push.cooldown / SIM_DT) + 2;
  for (let i = 0; i < recoveryTicks; i++) {
    engine.decide(state.blue, state.red, false);
  }

  // Cell 0 is no longer on cooldown -> cell 1 must not trigger
  const afterRecovery = engine.decide(state.blue, state.red, true);
  assert.equal(afterRecovery.ability, null);
});

test('replacing MovementChip in movementSlot changes base movement vector', () => {
  const customMove: MovementChip = {
    id: 'move_always_north',
    kind: 'movement',
    grade: 0,
    cooldownCost: 0,
    canEquip: (slotCtx) => slotCtx.slotKind === 'movement',
    computeMove: () => ({ moveX: 0, moveY: -1 }),
  };
  const registry: Record<string, ChipDefinition> = {
    ...CHIP_REGISTRY,
    move_always_north: customMove,
  };
  const loadout = createDefaultBrainLoadout();
  loadout.movementSlot.chipIds = ['move_always_north'];

  const engine = new BrainEngine(loadout, { registry, rng: () => 0.0 });
  const state = createInitialSimState();
  positionCloseForDuel(state, 100);

  const cmd = engine.decide(state.blue, state.red, false);
  assert.equal(cmd.moveX, 0);
  assert.equal(cmd.moveY, -1);
});

test('BrainEngine.decide emits brain_cell_triggered event with cell and chip metadata', () => {
  const loadout = createDefaultBrainLoadout();
  const engine = new BrainEngine(loadout, { fighterId: 'blue', rng: () => 0.0 });
  const state = createInitialSimState();
  positionCloseForDuel(state, 50);
  const events: SimEvent[] = [];

  engine.decide(state.blue, state.red, true, events);

  const ev = events.find((e) => e.type === 'brain_cell_triggered');
  assert.ok(ev && ev.type === 'brain_cell_triggered');
  assert.equal(ev.fighter, 'blue');
  assert.equal(ev.cellId, 'cell-4');
  assert.equal(ev.cellIndex, 3);
  assert.deepEqual(ev.conditionChipIds, [ChipId.CondEnemyInRange]);
  assert.equal(ev.actionChipId, ChipId.ActJab);
  assert.equal(ev.ability, 'jab');
});

test('grantAchievementChip unlocks mod_energy_siphon and grants one free copy only once', () => {
  const player = createDefaultPlayerState();

  const first = grantAchievementChip(
    player,
    AchievementId.FirstGodModeUsed,
    ChipId.ModEnergySiphon,
  );
  assert.equal(first, true);
  assert.equal(player.inventory[ChipId.ModEnergySiphon], 1);
  assert.equal(player.unlockedChipIds.includes(ChipId.ModEnergySiphon), true);
  assert.equal(player.completedAchievements.includes(AchievementId.FirstGodModeUsed), true);

  const second = grantAchievementChip(
    player,
    AchievementId.FirstGodModeUsed,
    ChipId.ModEnergySiphon,
  );
  assert.equal(second, false);
  assert.equal(player.inventory[ChipId.ModEnergySiphon], 1);
});

test('resolveAbilitySpecWithModifiers applies modifier modifyAbilitySpec delegate in normal mode', () => {
  const modHeavy: ModifierChip = {
    id: 'mod_heavy',
    kind: 'modifier',
    grade: 0,
    cooldownCost: 0.2,
    canEquip: (slotCtx) => slotCtx.slotKind === 'modifier',
    modifyAbilitySpec: (spec) => ({ ...spec, damage: spec.damage + 2 }),
  };
  const registry: Record<string, ChipDefinition> = {
    ...CHIP_REGISTRY,
    mod_heavy: modHeavy,
  };

  const modified = resolveAbilitySpecWithModifiers('jab', false, ['mod_heavy'], registry);
  assert.equal(modified.damage, ABILITY_SPECS.jab.damage + 2);
});

test('move_default backs away from opponent when closer than personal space threshold', () => {
  const loadout = createDefaultBrainLoadout();
  const engine = new BrainEngine(loadout, { rng: () => 0.0 });
  const state = createInitialSimState();
  // Place fighters at exact physical body-collision distance (48px)
  positionCloseForDuel(state, 48);

  const cmd = engine.decide(state.blue, state.red, false);
  // Enemy is in +X direction -> Blue must have negative X component (backing off, not pressing in)
  assert.ok(cmd.moveX < -0.5);
});

test('move_default steps back to footsies range when jab is on cooldown', () => {
  const loadout = createDefaultBrainLoadout();
  const engine = new BrainEngine(loadout, { rng: () => 0.0 });
  const state = createInitialSimState();
  positionCloseForDuel(state, 58);
  state.blue.cooldowns.jab = 0.4;

  const cmd = engine.decide(state.blue, state.red, false);
  assert.ok(cmd.moveX < -0.4);
});

test('act_block has no chance multiplier penalty and triggers whenever its condition passes', () => {
  const state = createInitialSimState();
  positionCloseForDuel(state, 55);
  state.red.action = 'jab';
  state.red.actionPhase = 'windup';
  state.red.actionElapsed = ABILITY_SPECS.jab.windup - 0.1;

  // cond_enemy_windup at G0 has 80% baseChance; rng=0.79 passes while rng=0.81 misses
  const passEngine = new BrainEngine(createDefaultBrainLoadout(), { rng: () => 0.79 });
  assert.equal(passEngine.decide(state.blue, state.red, true).ability, 'block');

  const missEngine = new BrainEngine(createDefaultBrainLoadout(), { rng: () => 0.81 });
  assert.notEqual(missEngine.decide(state.blue, state.red, true).ability, 'block');
});

test('moveOrSwapBrainChip moves a single-copy chip into an empty compatible slot', () => {
  const player = createDefaultPlayerState();
  // Unequip cell 0 action so it becomes empty while player only owns 1 copy of act_jab (equipped in cell 3)
  assert.equal(equipChipInSlot(player, { kind: 'action', cellIndex: 0 }, null), true);
  assert.equal(getFreeChipCount(player, ChipId.ActJab), 0);

  const ok = moveOrSwapBrainChip(
    player,
    { kind: 'action', cellIndex: 3 },
    { kind: 'action', cellIndex: 0 },
  );

  assert.equal(ok, true);
  assert.equal(player.brain.cells[0].actionSlot.chipIds[0], ChipId.ActJab);
  assert.equal(player.brain.cells[3].actionSlot.chipIds[0], null);
});

test('moveOrSwapBrainChip swaps two equipped chips between compatible slots', () => {
  const player = createDefaultPlayerState();

  const ok = moveOrSwapBrainChip(
    player,
    { kind: 'action', cellIndex: 0 },
    { kind: 'action', cellIndex: 3 },
  );

  assert.equal(ok, true);
  assert.equal(player.brain.cells[0].actionSlot.chipIds[0], ChipId.ActJab);
  assert.equal(player.brain.cells[3].actionSlot.chipIds[0], ChipId.ActDash);
});

test('moveOrSwapBrainChip unlinks incompatible modifier when swapping dash onto a siphon cell', () => {
  const player = createDefaultPlayerState();
  grantAchievementChip(player, AchievementId.FirstGodModeUsed, ChipId.ModEnergySiphon);
  assert.equal(
    equipChipInSlot(player, { kind: 'modifier', cellIndex: 3 }, ChipId.ModEnergySiphon),
    true,
  );

  const ok = moveOrSwapBrainChip(
    player,
    { kind: 'action', cellIndex: 0 },
    { kind: 'action', cellIndex: 3 },
  );

  assert.equal(ok, true);
  assert.equal(player.brain.cells[3].actionSlot.chipIds[0], ChipId.ActDash);
  assert.equal(player.brain.cells[3].modifierSlot.chipIds[0], null);
  assert.equal(getFreeChipCount(player, ChipId.ModEnergySiphon), 1);
});

test('moveOrSwapBrainChip returns displaced chip to inventory if it cannot equip in the source slot', () => {
  const player = createDefaultPlayerState();
  player.brain.cells[0].conditionSlot.grade = 2;
  player.brain.cells[0].conditionSlot.socketGrades = [2];
  player.brain.cells[1].conditionSlot.grade = 2;
  player.brain.cells[1].conditionSlot.socketGrades = [2];
  player.unlockedChipIds.push(ChipId.CondPrevCellOnCooldown);
  player.inventory[ChipId.CondPrevCellOnCooldown] = 1;
  assert.equal(
    equipChipInSlot(player, { kind: 'condition', cellIndex: 1 }, ChipId.CondPrevCellOnCooldown),
    true,
  );

  // Move cond_near_edge from cell 0 onto cell 1 (cond_prev_cell_on_cooldown cannot sit in cell 0)
  const ok = moveOrSwapBrainChip(
    player,
    { kind: 'condition', cellIndex: 0 },
    { kind: 'condition', cellIndex: 1 },
  );

  assert.equal(ok, true);
  assert.equal(player.brain.cells[1].conditionSlot.chipIds[0], ChipId.CondNearEdge);
  assert.equal(player.brain.cells[0].conditionSlot.chipIds[0], null);
  assert.equal(getFreeChipCount(player, ChipId.CondPrevCellOnCooldown), 1);
});

test('buyChip adds one copy to inventory for unlocked chips', () => {
  const player = createDefaultPlayerState();
  player.credits = 500;
  const before = player.inventory[ChipId.ActJab] ?? 0;

  assert.equal(buyChip(player, ChipId.ActJab), true);
  assert.equal(player.inventory[ChipId.ActJab], before + 1);
});

test('buyChip rejects locked chips that are not unlocked yet', () => {
  const player = createDefaultPlayerState();

  assert.equal(buyChip(player, ChipId.ModEnergySiphon), false);
  assert.equal(player.inventory[ChipId.ModEnergySiphon], undefined);
});

test('sellChip removes one free copy from inventory and deletes key at zero', () => {
  const player = createDefaultPlayerState();
  grantAchievementChip(player, AchievementId.FirstGodModeUsed, ChipId.ModEnergySiphon);

  assert.equal(sellChip(player, ChipId.ModEnergySiphon), true);
  assert.equal(player.inventory[ChipId.ModEnergySiphon], undefined);
});

test('sellChip refuses to sell when all copies are equipped and no slot is specified', () => {
  const player = createDefaultPlayerState();

  assert.equal(sellChip(player, ChipId.ActJab), false);
  assert.equal(player.inventory[ChipId.ActJab], 1);
});

test('sellChip unequips from specified brain slot and cascades modifier removal', () => {
  const player = createDefaultPlayerState();
  grantAchievementChip(player, AchievementId.FirstGodModeUsed, ChipId.ModEnergySiphon);
  assert.equal(
    equipChipInSlot(player, { kind: 'modifier', cellIndex: 3 }, ChipId.ModEnergySiphon),
    true,
  );

  assert.equal(sellChip(player, ChipId.ActJab, { kind: 'action', cellIndex: 3 }), true);
  assert.equal(player.brain.cells[3].actionSlot.chipIds[0], null);
  assert.equal(player.brain.cells[3].modifierSlot.chipIds[0], null);
  assert.equal(player.inventory[ChipId.ActJab], undefined);
  assert.equal(getFreeChipCount(player, ChipId.ModEnergySiphon), 1);
});

test('toggleCellConditionOperator switches AND and OR on multi-socket cells only', () => {
  const player = createDefaultPlayerState();
  assert.equal(toggleCellConditionOperator(player, 0), null);

  player.brain.cells[0] = createBrainCellConfig(
    'cell-1',
    ChipId.CondNearEdge,
    ChipId.ActDash,
    null,
    1,
  );
  assert.equal(toggleCellConditionOperator(player, 0), 'OR');
  assert.equal(player.brain.cells[0].conditionSlot.operator, 'OR');
  assert.equal(toggleCellConditionOperator(player, 0), 'AND');
});

test('BrainEngine tracks cooldownTotal and preserves active cooldowns on live setLoadout', () => {
  const state = createInitialSimState();
  groundFighters(state);
  positionCloseForDuel(state, 55);

  const loadout = createDefaultBrainLoadout();
  const engine = new BrainEngine(loadout, { rng: () => 0 });
  const cmd = engine.decide(state.blue, state.red, true);
  assert.equal(cmd.ability, 'jab');

  const rtBefore = engine.getCellRuntimes()[3];
  assert.ok(rtBefore.cooldownRemaining > 0);
  assert.equal(rtBefore.cooldownTotal, ABILITY_SPECS.jab.cooldown);

  engine.setLoadout(loadout, { preserveCooldowns: true });
  const rtAfter = engine.getCellRuntimes()[3];
  assert.equal(rtAfter.cooldownRemaining, rtBefore.cooldownRemaining);
  assert.equal(rtAfter.cooldownTotal, rtBefore.cooldownTotal);
});

test('sortChipIds sorts by chip type then grade ascending', () => {
  const customRegistry: Record<string, ChipDefinition> = {
    ...CHIP_REGISTRY,
    cond_g2: makeAlwaysTrueCond('cond_g2', 2),
    cond_g1: makeAlwaysTrueCond('cond_g1', 1),
  };

  const sorted = sortChipIds(
    [
      ChipId.ModEnergySiphon,
      'cond_g2',
      ChipId.ActJab,
      ChipId.MoveDefault,
      'cond_g1',
      ChipId.CondNearEdge,
    ],
    customRegistry,
  );

  assert.deepEqual(sorted, [
    ChipId.MoveDefault,
    ChipId.CondNearEdge,
    'cond_g1',
    'cond_g2',
    ChipId.ActJab,
    ChipId.ModEnergySiphon,
  ]);
});

test('reorderBrainCell moves cell to target priority index', () => {
  const player = createDefaultPlayerState();
  const originalFirstId = player.brain.cells[0].id;
  const originalLastId = player.brain.cells[3].id;

  assert.equal(reorderBrainCell(player, 3, 0), true);
  assert.equal(player.brain.cells[0].id, originalLastId);
  assert.equal(player.brain.cells[1].id, originalFirstId);
});

test('reorderBrainCell unequips cond_prev_cell_on_cooldown when moved to top cell 0', () => {
  const player = createDefaultPlayerState();
  player.brain.cells[1].conditionSlot.grade = 2;
  player.brain.cells[1].conditionSlot.socketGrades = [2];
  player.unlockedChipIds.push(ChipId.CondPrevCellOnCooldown);
  player.inventory[ChipId.CondPrevCellOnCooldown] = 1;
  assert.equal(
    equipChipInSlot(player, { kind: 'condition', cellIndex: 1 }, ChipId.CondPrevCellOnCooldown),
    true,
  );

  assert.equal(reorderBrainCell(player, 1, 0), true);
  assert.equal(player.brain.cells[0].conditionSlot.chipIds[0], null);
  assert.equal(getFreeChipCount(player, ChipId.CondPrevCellOnCooldown), 1);
});

test('act_god_mode can only be equipped in a cell that has cond_god_ready', () => {
  const player = createDefaultPlayerState();
  player.credits = 1000;
  player.brain.cells[0].conditionSlot.grade = 1;
  player.brain.cells[0].conditionSlot.socketGrades = [1];
  player.brain.cells[0].actionSlot.grade = 2;
  player.brain.cells[0].actionSlot.socketGrades = [2];
  unlockAllChips(player);
  buyChip(player, ChipId.CondGodReady);
  buyChip(player, ChipId.ActGodMode);

  // Rejected when cell 0 still has cond_near_edge
  assert.equal(
    canEquipChipInSlot(player.brain, { kind: 'action', cellIndex: 0 }, ChipId.ActGodMode),
    false,
  );
  assert.equal(
    equipChipInSlot(player, { kind: 'action', cellIndex: 0 }, ChipId.ActGodMode),
    false,
  );

  // Allowed once cond_god_ready is installed in cell 0
  assert.equal(
    equipChipInSlot(player, { kind: 'condition', cellIndex: 0 }, ChipId.CondGodReady),
    true,
  );
  assert.equal(
    canEquipChipInSlot(player.brain, { kind: 'action', cellIndex: 0 }, ChipId.ActGodMode),
    true,
  );
  assert.equal(
    equipChipInSlot(player, { kind: 'action', cellIndex: 0 }, ChipId.ActGodMode),
    true,
  );
});

test('removing cond_god_ready cascades and unequips act_god_mode back to inventory', () => {
  const player = createDefaultPlayerState();
  player.credits = 1000;
  player.brain.cells[0].conditionSlot.grade = 1;
  player.brain.cells[0].conditionSlot.socketGrades = [1];
  player.brain.cells[0].actionSlot.grade = 2;
  player.brain.cells[0].actionSlot.socketGrades = [2];
  unlockAllChips(player);
  buyChip(player, ChipId.CondGodReady);
  buyChip(player, ChipId.ActGodMode);

  assert.equal(
    equipChipInSlot(player, { kind: 'condition', cellIndex: 0 }, ChipId.CondGodReady),
    true,
  );
  assert.equal(
    equipChipInSlot(player, { kind: 'action', cellIndex: 0 }, ChipId.ActGodMode),
    true,
  );

  assert.equal(equipChipInSlot(player, { kind: 'condition', cellIndex: 0 }, null), true);
  assert.equal(player.brain.cells[0].actionSlot.chipIds[0], null);
  assert.equal(getFreeChipCount(player, ChipId.ActGodMode), 1);
});

test('cond_god_ready is grade-1 and act_god_mode is grade-2 base chip rejected in lower slots', () => {
  const condDef = getChipById(ChipId.CondGodReady);
  const actDef = getChipById(ChipId.ActGodMode);
  assert.equal(condDef?.grade, 1);
  assert.equal(actDef?.grade, 2);
  assert.equal(getChipById(`${ChipId.CondGodReady}_g1`), null);
  assert.equal(getChipById(`${ChipId.ActGodMode}_g1`), null);
  assert.equal(getChipById(`${ChipId.ActGodMode}_g2`), null);

  const player = createDefaultPlayerState();
  player.credits = 1000;
  unlockAllChips(player);
  buyChip(player, ChipId.CondGodReady);
  buyChip(player, ChipId.ActGodMode);

  assert.equal(
    canEquipChipInSlot(player.brain, { kind: 'condition', cellIndex: 0 }, ChipId.CondGodReady),
    false,
  );
  player.brain.cells[0].conditionSlot.grade = 1;
  player.brain.cells[0].conditionSlot.socketGrades = [1];
  assert.equal(
    equipChipInSlot(player, { kind: 'condition', cellIndex: 0 }, ChipId.CondGodReady),
    true,
  );
  player.brain.cells[0].actionSlot.grade = 1;
  player.brain.cells[0].actionSlot.socketGrades = [1];
  assert.equal(
    canEquipChipInSlot(player.brain, { kind: 'action', cellIndex: 0 }, ChipId.ActGodMode),
    false,
  );
  player.brain.cells[0].actionSlot.grade = 2;
  player.brain.cells[0].actionSlot.socketGrades = [2];
  assert.equal(
    canEquipChipInSlot(player.brain, { kind: 'action', cellIndex: 0 }, ChipId.ActGodMode),
    true,
  );
});

test('recordGodModeActivation does not unlock cond_god_ready before 5 activations', () => {
  const player = createDefaultPlayerState();
  for (let i = 0; i < GOD_MODE_ACTIVATIONS_FOR_COND_UNLOCK - 1; i++) {
    assert.equal(recordGodModeActivation(player), false);
  }
  assert.equal(player.stats.godModeActivations, GOD_MODE_ACTIVATIONS_FOR_COND_UNLOCK - 1);
  assert.equal(player.unlockedChipIds.includes(ChipId.CondGodReady), false);
  assert.equal(player.inventory[ChipId.CondGodReady], undefined);
});

test('recordGodModeActivation unlocks cond_god_ready and grants one free copy on the 5th activation', () => {
  const player = createDefaultPlayerState();
  player.stats.godModeActivations = GOD_MODE_ACTIVATIONS_FOR_COND_UNLOCK - 1;

  assert.equal(recordGodModeActivation(player), true);
  assert.equal(player.stats.godModeActivations, GOD_MODE_ACTIVATIONS_FOR_COND_UNLOCK);
  assert.equal(player.unlockedChipIds.includes(ChipId.CondGodReady), true);
  assert.equal(player.completedAchievements.includes(AchievementId.GodModeActivations5), true);
  assert.equal(player.inventory[ChipId.CondGodReady], 1);
});

test('recordGodModeActivation is idempotent after cond_god_ready is unlocked', () => {
  const player = createDefaultPlayerState();
  player.stats.godModeActivations = GOD_MODE_ACTIVATIONS_FOR_COND_UNLOCK - 1;

  assert.equal(recordGodModeActivation(player), true);
  assert.equal(recordGodModeActivation(player), false);
  assert.equal(player.stats.godModeActivations, GOD_MODE_ACTIVATIONS_FOR_COND_UNLOCK + 1);
  assert.equal(player.inventory[ChipId.CondGodReady], 1);
});

test('recordGodModeKill does not unlock act_god_mode before 50 God Mode kills', () => {
  const player = createDefaultPlayerState();
  for (let i = 0; i < GOD_MODE_KILLS_FOR_ACT_UNLOCK - 1; i++) {
    assert.equal(recordGodModeKill(player), false);
  }
  assert.equal(player.stats.godModeKills, GOD_MODE_KILLS_FOR_ACT_UNLOCK - 1);
  assert.equal(player.unlockedChipIds.includes(ChipId.ActGodMode), false);
  assert.equal(player.inventory[ChipId.ActGodMode], undefined);
});

test('recordGodModeKill unlocks act_god_mode and grants one free copy on the 50th God Mode kill', () => {
  const player = createDefaultPlayerState();
  player.stats.godModeKills = GOD_MODE_KILLS_FOR_ACT_UNLOCK - 1;

  assert.equal(recordGodModeKill(player), true);
  assert.equal(player.stats.godModeKills, GOD_MODE_KILLS_FOR_ACT_UNLOCK);
  assert.equal(player.unlockedChipIds.includes(ChipId.ActGodMode), true);
  assert.equal(player.completedAchievements.includes(AchievementId.GodModeKills50), true);
  assert.equal(player.inventory[ChipId.ActGodMode], 1);
});

test('recordGodModeKill is idempotent after act_god_mode is unlocked', () => {
  const player = createDefaultPlayerState();
  player.stats.godModeKills = GOD_MODE_KILLS_FOR_ACT_UNLOCK - 1;

  assert.equal(recordGodModeKill(player), true);
  assert.equal(recordGodModeKill(player), false);
  assert.equal(player.stats.godModeKills, GOD_MODE_KILLS_FOR_ACT_UNLOCK + 1);
  assert.equal(player.inventory[ChipId.ActGodMode], 1);
});

test('cond_god_ready and act_god_mode automatically activate God Mode at full energy', () => {
  const loadout: BrainLoadout = {
    movementSlot: createDefaultBrainLoadout().movementSlot,
    cells: [
      createBrainCellConfig('cell-god', ChipId.CondGodReady, ChipId.ActGodMode),
    ],
  };
  const state = createInitialSimState();
  groundFighters(state);
  state.energy = MAX_ENERGY;

  const input = new InputLogic();
  const botBlue = new BrainEngine(loadout, { rng: () => 0 });
  const events: SimEvent[] = [];
  const blueCmd = input.buildBlueCommand(state, botBlue, events);

  assert.equal(blueCmd.activateGodMode, true);
  assert.equal(blueCmd.ability, null);
  assert.ok(events.some((ev) => ev.type === 'brain_cell_triggered' && ev.activateGodMode === true));

  const simEvents: SimEvent[] = [];
  stepSim(
    state,
    blueCmd,
    { moveX: 0, moveY: 0, lookAngle: Math.PI, ability: null },
    simEvents,
  );
  assert.equal(state.godMode, true);
  assert.ok(simEvents.some((ev) => ev.type === 'god_activate_start'));
});

test('cond_god_ready does not trigger when energy is below MAX_ENERGY or God Mode is already active', () => {
  const loadout: BrainLoadout = {
    movementSlot: createDefaultBrainLoadout().movementSlot,
    cells: [
      createBrainCellConfig('cell-god', ChipId.CondGodReady, ChipId.ActGodMode),
    ],
  };
  const state = createInitialSimState();
  groundFighters(state);

  const bot = new BrainEngine(loadout, { rng: () => 0 });

  const lowEnergyCmd = bot.decide(state.blue, state.red, true, undefined, {
    energy: MAX_ENERGY - 1,
    godMode: false,
  });
  assert.notEqual(lowEnergyCmd.activateGodMode, true);

  const alreadyGodCmd = bot.decide(state.blue, state.red, true, undefined, {
    energy: MAX_ENERGY,
    godMode: true,
  });
  assert.notEqual(alreadyGodCmd.activateGodMode, true);
});

test('unlockAllChips unlocks every registered chip without duplicates', () => {
  const player = createDefaultPlayerState();
  const totalBaseChips = getBaseChipIds(CHIP_REGISTRY).length;
  assert.ok(player.unlockedChipIds.length < totalBaseChips);

  const firstAdded = unlockAllChips(player);
  assert.ok(firstAdded > 0);
  assert.equal(player.unlockedChipIds.length, totalBaseChips);
  assert.ok(player.unlockedChipIds.includes(ChipId.CondGodReady));
  assert.ok(player.unlockedChipIds.includes(ChipId.ActGodMode));
  assert.ok(player.unlockedChipIds.includes(ChipId.ModEnergySiphon));

  const secondAdded = unlockAllChips(player);
  assert.equal(secondAdded, 0);
  assert.equal(player.unlockedChipIds.length, totalBaseChips);
});

test('conditionSocketReady stays true on a matching cell even while that cell is on cooldown', () => {
  const state = createInitialSimState();
  groundFighters(state);
  positionCloseForDuel(state, 55);

  const engine = new BrainEngine(createDefaultBrainLoadout(), { rng: () => 0 });
  // Tick 1: cell 3 (cond_enemy_in_range -> act_jab) fires and enters cooldown
  const cmd1 = engine.decide(state.blue, state.red, true);
  assert.equal(cmd1.ability, 'jab');
  assert.ok(engine.getCellRuntimes()[3].cooldownRemaining > 0);
  assert.deepEqual(engine.getCellRuntimes()[3].conditionSocketReady, [true]);

  // Tick 2: cell 3 is still on cooldown, yet cond_enemy_in_range still evaluates ready
  const cmd2 = engine.decide(state.blue, state.red, true);
  assert.equal(cmd2.ability, null);
  assert.ok(engine.getCellRuntimes()[3].cooldownRemaining > 0);
  assert.deepEqual(engine.getCellRuntimes()[3].conditionSocketReady, [true]);
});

test('conditionSocketReady evaluates lower-priority cells even when a higher-priority cell triggers', () => {
  const state = createInitialSimState();
  groundFighters(state);
  positionCloseForDuel(state, 55);
  state.red.hitstun = 0.6; // both cell 2 (enemy stunned) and cell 3 (enemy in range) are true

  const engine = new BrainEngine(createDefaultBrainLoadout(), { rng: () => 0 });
  const cmd = engine.decide(state.blue, state.red, true);

  assert.equal(cmd.ability, 'push');
  const runtimes = engine.getCellRuntimes();
  assert.deepEqual(runtimes[2].conditionSocketReady, [true]);
  assert.deepEqual(runtimes[3].conditionSocketReady, [true]);
});

test('conditionSocketReady reports individual readiness per socket on multi-condition cells', () => {
  const registry: Record<string, ChipDefinition> = {
    ...CHIP_REGISTRY,
    cond_t: makeAlwaysTrueCond('cond_t'),
    cond_f: makeAlwaysFalseCond('cond_f'),
  };
  const cell = createBrainCellConfig('cell-1', 'cond_t', ChipId.ActJab, null, 1);
  cell.conditionSlot.chipIds = ['cond_t', 'cond_f'];
  cell.conditionSlot.operator = 'AND';

  const loadout: BrainLoadout = {
    movementSlot: createDefaultBrainLoadout().movementSlot,
    cells: [cell],
  };
  const engine = new BrainEngine(loadout, { registry, rng: () => 0 });
  const state = createInitialSimState();
  groundFighters(state);
  positionCloseForDuel(state, 55);

  const cmd = engine.decide(state.blue, state.red, true);
  assert.equal(cmd.ability, null);
  assert.deepEqual(engine.getCellRuntimes()[0].conditionSocketReady, [true, false]);
});

test('cond_enemy_in_range triggers solely on distance even while enemy is blocking', () => {
  const loadout: BrainLoadout = {
    movementSlot: createDefaultBrainLoadout().movementSlot,
    cells: [createBrainCellConfig('cell-1', ChipId.CondEnemyInRange, ChipId.ActJab)],
  };
  const state = createInitialSimState();
  groundFighters(state);
  positionCloseForDuel(state, 55);
  state.red.action = 'block';
  state.red.actionPhase = 'active';

  const engine = new BrainEngine(loadout, { rng: () => 0 });
  const cmd = engine.decide(state.blue, state.red, true);
  assert.equal(cmd.ability, 'jab');
});

test('cond_enemy_not_blocking evaluates false during active enemy block and true otherwise', () => {
  const loadout: BrainLoadout = {
    movementSlot: createDefaultBrainLoadout().movementSlot,
    cells: [createBrainCellConfig('cell-1', ChipId.CondEnemyNotBlocking, ChipId.ActJab)],
  };
  const state = createInitialSimState();
  groundFighters(state);
  positionCloseForDuel(state, 55);

  const engine = new BrainEngine(loadout, { rng: () => 0 });
  state.red.action = 'block';
  state.red.actionPhase = 'active';
  assert.equal(engine.decide(state.blue, state.red, true).ability, null);

  state.red.action = null;
  state.red.actionPhase = null;
  assert.equal(engine.decide(state.blue, state.red, true).ability, 'jab');
});

test('cond_enemy_in_range paired with cond_enemy_not_blocking via AND skips attack while enemy blocks', () => {
  const cell = createBrainCellConfig('cell-1', ChipId.CondEnemyInRange, ChipId.ActJab, null, 1);
  cell.conditionSlot.chipIds = [ChipId.CondEnemyInRange, ChipId.CondEnemyNotBlocking];
  cell.conditionSlot.operator = 'AND';
  const loadout: BrainLoadout = {
    movementSlot: createDefaultBrainLoadout().movementSlot,
    cells: [cell],
  };
  const state = createInitialSimState();
  groundFighters(state);
  positionCloseForDuel(state, 55);
  state.red.action = 'block';
  state.red.actionPhase = 'active';

  const engine = new BrainEngine(loadout, { rng: () => 0 });
  assert.equal(engine.decide(state.blue, state.red, true).ability, null);
  assert.deepEqual(engine.getCellRuntimes()[0].conditionSocketReady, [true, false]);
});

test('OR condition slot with one 100% chip always triggers regardless of rng', () => {
  const registry: Record<string, ChipDefinition> = {
    ...CHIP_REGISTRY,
    cond_100: makeAlwaysTrueCond('cond_100', 0, 0.25, 0, 1.0),
    cond_80: makeAlwaysTrueCond('cond_80', 0, 0.25, 0, 0.8),
  };
  const cell = createBrainCellConfig('cell-1', 'cond_80', ChipId.ActJab, null, 1);
  cell.conditionSlot.chipIds = ['cond_80', 'cond_100'];
  cell.conditionSlot.operator = 'OR';
  const loadout: BrainLoadout = {
    movementSlot: createDefaultBrainLoadout().movementSlot,
    cells: [cell],
  };
  const state = createInitialSimState();
  groundFighters(state);
  positionCloseForDuel(state, 55);

  const engine = new BrainEngine(loadout, { registry, rng: () => 0.99 });
  assert.equal(engine.decide(state.blue, state.red, true).ability, 'jab');
});

test('AND condition slot with 100% and 80% chips uses highest chip chance (100%) without penalty', () => {
  const registry: Record<string, ChipDefinition> = {
    ...CHIP_REGISTRY,
    cond_100: makeAlwaysTrueCond('cond_100', 0, 0.25, 0, 1.0),
    cond_80: makeAlwaysTrueCond('cond_80', 0, 0.25, 0, 0.8),
  };
  const cell = createBrainCellConfig('cell-1', 'cond_100', ChipId.ActJab, null, 1);
  cell.conditionSlot.chipIds = ['cond_100', 'cond_80'];
  cell.conditionSlot.operator = 'AND';
  const loadout: BrainLoadout = {
    movementSlot: createDefaultBrainLoadout().movementSlot,
    cells: [cell],
  };
  const state = createInitialSimState();
  groundFighters(state);
  positionCloseForDuel(state, 55);

  const events: SimEvent[] = [];
  const engine = new BrainEngine(loadout, { registry, rng: () => 0.99 });
  assert.equal(engine.decide(state.blue, state.red, true, events).ability, 'jab');
  const trigger = events.find((e) => e.type === 'brain_cell_triggered');
  assert.ok(trigger && trigger.type === 'brain_cell_triggered');
  assert.ok(Math.abs(trigger.effectiveChance - 1.0) < 1e-6);
});

test('AND condition slot with two 80% chips preserves 80% trigger chance without multiplying penalty', () => {
  const registry: Record<string, ChipDefinition> = {
    ...CHIP_REGISTRY,
    cond_a: makeAlwaysTrueCond('cond_a', 0, 0.25, 0, 0.8),
    cond_b: makeAlwaysTrueCond('cond_b', 0, 0.25, 0, 0.8),
  };
  const cell = createBrainCellConfig('cell-1', 'cond_a', ChipId.ActJab, null, 1);
  cell.conditionSlot.chipIds = ['cond_a', 'cond_b'];
  cell.conditionSlot.operator = 'AND';
  const loadout: BrainLoadout = {
    movementSlot: createDefaultBrainLoadout().movementSlot,
    cells: [cell],
  };
  const state = createInitialSimState();
  groundFighters(state);
  positionCloseForDuel(state, 55);

  const failEngine = new BrainEngine(loadout, { registry, rng: () => 0.85 });
  assert.equal(failEngine.decide(state.blue, state.red, true).ability, null);

  const events: SimEvent[] = [];
  const passEngine = new BrainEngine(loadout, { registry, rng: () => 0.79 });
  assert.equal(passEngine.decide(state.blue, state.red, true, events).ability, 'jab');
  const trigger = events.find((e) => e.type === 'brain_cell_triggered');
  assert.ok(trigger && trigger.type === 'brain_cell_triggered');
  assert.ok(Math.abs(trigger.effectiveChance - 0.8) < 1e-6);
});

test('mod_overclock unconditionally cuts cell cooldown and ability cooldown', () => {
  const cell = createBrainCellConfig(
    'cell-1',
    ChipId.CondAlways,
    ChipId.ActJab,
    ChipId.ModOverclock,
    0,
  );
  const runner = new BrainCellRunner(cell, 0);
  const baseCell = createBrainCellConfig('cell-base', ChipId.CondAlways, ChipId.ActJab, null, 0);
  const baseRunner = new BrainCellRunner(baseCell, 0);

  assert.ok(runner.computeTotalCooldown() < baseRunner.computeTotalCooldown());
  const spec = resolveAbilitySpecWithModifiers('jab', false, [ChipId.ModOverclock]);
  assert.ok(spec.cooldown < ABILITY_SPECS.jab.cooldown);
});

test('mod_nano_patch repairs a cracked HP block on successful block and decreases cooldown penalty with grades', () => {
  const modG0 = CHIP_REGISTRY[ChipId.ModNanoPatch];
  const modG3 = CHIP_REGISTRY[`${ChipId.ModNanoPatch}_g3`];
  assert.equal(modG0.kind, 'modifier');
  assert.equal(modG3.kind, 'modifier');
  assert.ok(modG0.cooldownCost > modG3.cooldownCost);

  const state = createInitialSimState();
  groundFighters(state);
  state.blue.hp = 7; // cracked top block (odd HP)
  modG0.onActionOutcome?.({
    state,
    actor: state.blue,
    opponent: state.red,
    ability: 'block',
    outcome: 'success',
    events: [],
  });
  assert.equal(state.blue.hp, 8);
});

test('mod_nano_patch does not heal when top HP block is intact (even HP)', () => {
  const modG0 = CHIP_REGISTRY[ChipId.ModNanoPatch];
  assert.equal(modG0.kind, 'modifier');

  const state = createInitialSimState();
  groundFighters(state);
  state.blue.hp = 8; // intact blocks (even HP)
  modG0.onActionOutcome?.({
    state,
    actor: state.blue,
    opponent: state.red,
    ability: 'block',
    outcome: 'success',
    events: [],
  });
  assert.equal(state.blue.hp, 8);
});

test('mod_god_resonance at G3 removes passive God Mode energy drain while keeping action energy cost', () => {
  const cell = createBrainCellConfig(
    'cell-1',
    ChipId.CondGodReady,
    ChipId.ActGodMode,
    `${ChipId.ModGodResonance}_g3`,
    3,
  );
  const loadout: BrainLoadout = {
    movementSlot: createDefaultBrainLoadout().movementSlot,
    cells: [cell],
  };
  const state = createInitialSimState();
  groundFighters(state);
  state.energy = MAX_ENERGY;

  const engine = new BrainEngine(loadout, { rng: () => 0 });
  const cmd = engine.decide(state.blue, state.red, true, [], {
    energy: state.energy,
    godMode: false,
  });
  assert.equal(cmd.activateGodMode, true);
  assert.equal(cmd.godPassiveDrainMult, 0);

  // Activate and advance past activation freeze
  const events: SimEvent[] = [];
  stepSim(state, cmd, { moveX: 0, moveY: 0, lookAngle: Math.PI, ability: null }, events);
  for (let i = 0; i < 15; i++) {
    stepSim(
      state,
      { moveX: 0, moveY: 0, lookAngle: 0, ability: null },
      { moveX: 0, moveY: 0, lookAngle: Math.PI, ability: null },
      events,
    );
  }
  assert.equal(state.godMode, true);
  assert.equal(state.godActivationTimer, 0);
  // Idle ticks in God Mode should drain 0 passive energy at G3
  assert.equal(state.energy, MAX_ENERGY);

  // Starting an ability still spends action energy cost
  stepSim(
    state,
    { moveX: 0, moveY: 0, lookAngle: 0, ability: 'jab' },
    { moveX: 0, moveY: 0, lookAngle: Math.PI, ability: null },
    events,
  );
  assert.ok(state.energy < MAX_ENERGY);
});

test('mod_heavy_impact, mod_extended_reach, and mod_shock_capacitor boost attack stats', () => {
  const baseJab = ABILITY_SPECS.jab;
  const heavySpec = resolveAbilitySpecWithModifiers('jab', false, [ChipId.ModHeavyImpact]);
  const reachSpec = resolveAbilitySpecWithModifiers('jab', false, [ChipId.ModExtendedReach]);
  const shockSpec = resolveAbilitySpecWithModifiers('jab', false, [ChipId.ModShockCapacitor]);

  assert.ok(heavySpec.knockback > baseJab.knockback);
  assert.ok(reachSpec.reach > baseJab.reach);
  assert.ok(shockSpec.hitstun > baseJab.hitstun);
});

test('act_quick_jab (G2) and act_heavy_smash (G2) have distinct windup, damage, and knockback', () => {
  assert.equal(CHIP_REGISTRY[ChipId.ActQuickJab].grade, 2);
  assert.equal(CHIP_REGISTRY[ChipId.ActHeavySmash].grade, 2);

  const quickSpec = resolveAbilitySpecWithModifiers('jab', false, [], CHIP_REGISTRY, ChipId.ActQuickJab);
  assert.ok(quickSpec.windup < ABILITY_SPECS.jab.windup);
  assert.ok(quickSpec.cooldown < ABILITY_SPECS.jab.cooldown);
  assert.ok(quickSpec.knockback < ABILITY_SPECS.jab.knockback);

  const heavySpec = resolveAbilitySpecWithModifiers('push', false, [], CHIP_REGISTRY, ChipId.ActHeavySmash);
  assert.ok(heavySpec.windup > ABILITY_SPECS.push.windup);
  assert.ok(heavySpec.damage >= 2);
  assert.ok(heavySpec.knockback > ABILITY_SPECS.push.knockback);
});

test('new condition chips evaluate enemy near edge, enemy far, low HP, enemy low HP, and always', () => {
  const state = createInitialSimState();
  groundFighters(state);
  state.blue.x = 0;
  state.blue.y = 0;
  state.red.x = ARENA_RADIUS - 18;
  state.red.y = 0;
  state.blue.hp = 4;
  state.red.hp = 2;

  const evalCond = (id: string): boolean => {
    const loadout: BrainLoadout = {
      movementSlot: createDefaultBrainLoadout().movementSlot,
      cells: [createBrainCellConfig('cell-1', id, ChipId.ActDash)],
    };
    const engine = new BrainEngine(loadout, { rng: () => 0 });
    return engine.decide(state.blue, state.red, true).ability === 'dash';
  };

  assert.equal(evalCond(ChipId.CondEnemyNearEdge), true);
  assert.equal(evalCond(ChipId.CondEnemyFar), true);
  assert.equal(evalCond(ChipId.CondLowHp), true);
  assert.equal(evalCond(ChipId.CondEnemyLowHp), true);
  assert.equal(evalCond(ChipId.CondAlways), true);
});
