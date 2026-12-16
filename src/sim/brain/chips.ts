import {
  ABILITY_SPECS,
  ENERGY_GAIN_BLOCK,
  ENERGY_GAIN_JAB,
  ENERGY_GAIN_PUSH,
  FIGHTER_RADIUS,
  MAX_ENERGY,
  SIM_DT,
} from '../../config';
import { clamp, getEffectiveAbilitySpec } from '../../types';
import type { AbilityType } from '../../types';
import {
  ChipId,
  type ActionChip,
  type BrainSceneContext,
  type BrainSlotContext,
  type ChipDefinition,
  type ChipRuntimeContext,
  type ConditionChip,
  type LeafSlotKind,
  type ModifierChip,
  type MovementChip,
} from './types';

function canEquipStandard(
  slotCtx: BrainSlotContext,
  expectedKind: LeafSlotKind,
  grade: number,
  chipId: string,
): boolean {
  return (
    slotCtx.slotKind === expectedKind &&
    grade <= slotCtx.slotGrade &&
    !slotCtx.currentChipIds.includes(chipId)
  );
}

function canFighterExecuteAbility(scene: BrainSceneContext, ability: AbilityType): boolean {
  return (
    scene.allowAbilities &&
    scene.self.dropTimer <= 0 &&
    scene.enemy.dropTimer <= 0 &&
    scene.self.action === null &&
    scene.self.hitstun <= 0 &&
    scene.self.cooldowns[ability] <= 0
  );
}

function randomRange(min: number, max: number): number {
  return min + Math.random() * Math.max(0, max - min);
}

function ensureDefaultMoveState(chipCtx: ChipRuntimeContext): void {
  if (chipCtx.localState.strafeDir === undefined) {
    chipCtx.localState.strafeDir = Math.random() < 0.5 ? 1 : -1;
  }
  if (chipCtx.localState.strafeTimer === undefined) {
    chipCtx.localState.strafeTimer = randomRange(0.45, 1.05);
  }
  if (chipCtx.localState.preferredRange === undefined) {
    chipCtx.localState.preferredRange = randomRange(64, 74);
  }
  if (chipCtx.localState.retreatTimer === undefined) {
    chipCtx.localState.retreatTimer = 0;
  }
  if (chipCtx.localState.wasAttacking === undefined) {
    chipCtx.localState.wasAttacking = 0;
  }
}

const moveDefaultChip: MovementChip = {
  id: ChipId.MoveDefault,
  kind: 'movement',
  grade: 0,
  cooldownCost: 0,
  canEquip: (slotCtx) =>
    canEquipStandard(slotCtx, 'movement', 0, ChipId.MoveDefault),
  reset: (chipCtx) => {
    chipCtx.localState.strafeDir = Math.random() < 0.5 ? 1 : -1;
    chipCtx.localState.strafeTimer = randomRange(0.45, 1.05);
    chipCtx.localState.preferredRange = randomRange(64, 74);
    chipCtx.localState.retreatTimer = 0;
    chipCtx.localState.wasAttacking = 0;
  },
  computeMove: (scene, chipCtx) => {
    ensureDefaultMoveState(chipCtx);

    chipCtx.localState.strafeTimer -= SIM_DT;
    if (chipCtx.localState.strafeTimer <= 0) {
      chipCtx.localState.strafeDir *= -1;
      chipCtx.localState.strafeTimer = randomRange(0.45, 1.05);
    }

    if (chipCtx.localState.retreatTimer > 0) {
      chipCtx.localState.retreatTimer = Math.max(0, chipCtx.localState.retreatTimer - SIM_DT);
    }

    const isAttacking = scene.self.action === 'jab' || scene.self.action === 'push';
    if (chipCtx.localState.wasAttacking === 1 && !isAttacking) {
      // Brief footsies disengage beat after completing an attack to avoid nose-to-nose sticking
      chipCtx.localState.retreatTimer = randomRange(0.22, 0.38);
      if (Math.random() < 0.5) {
        chipCtx.localState.strafeDir *= -1;
      }
    }
    chipCtx.localState.wasAttacking = isAttacking ? 1 : 0;

    if (scene.self.dropTimer > 0) {
      return { moveX: 0, moveY: 0 };
    }

    const strafeDir = chipCtx.localState.strafeDir;

    // Edge instinct: prioritize returning toward the arena center
    if (scene.distToEdge < 45 && scene.myCenterDist > 0.001) {
      const toCenterX = -scene.self.x / scene.myCenterDist;
      const toCenterY = -scene.self.y / scene.myCenterDist;
      const tangentX = -toCenterY * strafeDir;
      const tangentY = toCenterX * strafeDir;
      const enemyBlocksCenter =
        scene.enemyDist < 72 &&
        scene.dirToEnemyX * toCenterX + scene.dirToEnemyY * toCenterY > 0.4;

      if (enemyBlocksCenter) {
        return {
          moveX: toCenterX * 0.72 + tangentX * 0.69,
          moveY: toCenterY * 0.72 + tangentY * 0.69,
        };
      }
      return {
        moveX: toCenterX * 0.88 + tangentX * 0.28,
        moveY: toCenterY * 0.88 + tangentY * 0.28,
      };
    }

    const perpX = -scene.dirToEnemyY * strafeDir;
    const perpY = scene.dirToEnemyX * strafeDir;
    const enemyStunned = scene.enemy.hitstun > 0.25;
    const minComfortDist = FIGHTER_RADIUS * 2 + (enemyStunned ? 2 : 6);

    // Stay committed during own windup/active swing; step back to footsies range during disengage/cooldown
    const disengaging =
      !enemyStunned &&
      !isAttacking &&
      (chipCtx.localState.retreatTimer > 0 || scene.self.cooldowns.jab > 0);

    const targetDist = enemyStunned
      ? 52
      : isAttacking
        ? 56
        : disengaging
          ? chipCtx.localState.preferredRange
          : 58;

    // Hard personal-space separation above physical collision radius (48px) so bots never stick together
    if (scene.enemyDist < minComfortDist) {
      return {
        moveX: -scene.dirToEnemyX * 0.85 + perpX * 0.52,
        moveY: -scene.dirToEnemyY * 0.85 + perpY * 0.52,
      };
    }

    if (scene.enemyDist > targetDist + 8) {
      return {
        moveX: scene.dirToEnemyX * (enemyStunned ? 0.96 : 0.86) + perpX * (enemyStunned ? 0.18 : 0.4),
        moveY: scene.dirToEnemyY * (enemyStunned ? 0.96 : 0.86) + perpY * (enemyStunned ? 0.18 : 0.4),
      };
    }

    if (scene.enemyDist < targetDist - 6) {
      return {
        moveX: -scene.dirToEnemyX * 0.68 + perpX * 0.72,
        moveY: -scene.dirToEnemyY * 0.68 + perpY * 0.72,
      };
    }

    // Smooth radial spacing correction inside working band (never pulls inward when closer than targetDist)
    const radialCorrection = clamp((scene.enemyDist - targetDist) / 10, -0.45, 0.45);
    return {
      moveX: perpX * 0.82 + scene.dirToEnemyX * radialCorrection,
      moveY: perpY * 0.82 + scene.dirToEnemyY * radialCorrection,
    };
  },
};

const condNearEdgeChip: ConditionChip = {
  id: ChipId.CondNearEdge,
  kind: 'condition',
  grade: 0,
  cooldownCost: 0,
  rerollCooldown: 0.2,
  canEquip: (slotCtx) =>
    canEquipStandard(slotCtx, 'condition', 0, ChipId.CondNearEdge),
  evaluate: (scene) => scene.distToEdge < 26 && scene.myCenterDist > 0.001,
};

const condEnemyWindupChip: ConditionChip = {
  id: ChipId.CondEnemyWindup,
  kind: 'condition',
  grade: 0,
  cooldownCost: 0,
  rerollCooldown: 0.35,
  canEquip: (slotCtx) =>
    canEquipStandard(slotCtx, 'condition', 0, ChipId.CondEnemyWindup),
  evaluate: (scene) => {
    const enemy = scene.enemy;
    if (
      (enemy.action !== 'jab' && enemy.action !== 'push') ||
      enemy.actionPhase !== 'windup'
    ) {
      return false;
    }
    if (scene.enemyDist >= 72) return false;

    const enemySpec = getEffectiveAbilitySpec(enemy.action, enemy.godMode);
    const windupLeft = enemySpec.windup - enemy.actionElapsed;
    const blockWindow = ABILITY_SPECS.block.active * 0.65;
    return windupLeft <= blockWindow;
  },
};

const condEnemyStunnedChip: ConditionChip = {
  id: ChipId.CondEnemyStunned,
  kind: 'condition',
  grade: 0,
  cooldownCost: 0,
  rerollCooldown: 0.25,
  canEquip: (slotCtx) =>
    canEquipStandard(slotCtx, 'condition', 0, ChipId.CondEnemyStunned),
  evaluate: (scene) =>
    scene.enemy.hitstun > 0.25 && scene.enemyDist < 68,
};

const condEnemyInRangeChip: ConditionChip = {
  id: ChipId.CondEnemyInRange,
  kind: 'condition',
  grade: 0,
  cooldownCost: 0,
  rerollCooldown: 0.25,
  canEquip: (slotCtx) =>
    canEquipStandard(slotCtx, 'condition', 0, ChipId.CondEnemyInRange),
  evaluate: (scene) => {
    const enemyBlocking =
      scene.enemy.action === 'block' && scene.enemy.actionPhase === 'active';
    return !enemyBlocking && scene.enemyDist < 64;
  },
};

const condPrevCellOnCooldownChip: ConditionChip = {
  id: ChipId.CondPrevCellOnCooldown,
  kind: 'condition',
  grade: 0,
  cooldownCost: 0,
  rerollCooldown: 0.2,
  canEquip: (slotCtx) =>
    canEquipStandard(slotCtx, 'condition', 0, ChipId.CondPrevCellOnCooldown) &&
    slotCtx.cellIndex !== null &&
    slotCtx.cellIndex > 0,
  evaluate: (scene, chipCtx) => {
    if (chipCtx.cellIndex <= 0) return false;
    const prevCell = scene.cellsRuntime[chipCtx.cellIndex - 1];
    return prevCell !== undefined && prevCell.cooldownRemaining > 0;
  },
};

const condGodReadyChip: ConditionChip = {
  id: ChipId.CondGodReady,
  kind: 'condition',
  grade: 0,
  cooldownCost: 0,
  rerollCooldown: 0.25,
  canEquip: (slotCtx) =>
    canEquipStandard(slotCtx, 'condition', 0, ChipId.CondGodReady),
  evaluate: (scene) => !scene.godMode && scene.energy >= MAX_ENERGY,
};

const actDashChip: ActionChip = {
  id: ChipId.ActDash,
  kind: 'action',
  grade: 0,
  cooldownCost: ABILITY_SPECS.dash.cooldown,
  ability: 'dash',
  canEquip: (slotCtx) =>
    canEquipStandard(slotCtx, 'action', 0, ChipId.ActDash),
  canExecute: (scene) => canFighterExecuteAbility(scene, 'dash'),
  execute: (scene) => {
    // Default dash direction (modifiable by future directional ModifierChips):
    // near edge -> back toward center; enemy winding up -> lateral sidestep; otherwise base move vector.
    if (scene.distToEdge < 45 && scene.myCenterDist > 0.001) {
      const toCenterX = -scene.self.x / scene.myCenterDist;
      const toCenterY = -scene.self.y / scene.myCenterDist;
      return {
        ability: 'dash',
        moveOverride: { x: toCenterX, y: toCenterY },
      };
    }

    const enemyWindingUp =
      (scene.enemy.action === 'jab' || scene.enemy.action === 'push') &&
      scene.enemy.actionPhase === 'windup';
    if (enemyWindingUp) {
      return {
        ability: 'dash',
        moveOverride: { x: -scene.dirToEnemyY, y: scene.dirToEnemyX },
      };
    }

    return { ability: 'dash' };
  },
};

const actBlockChip: ActionChip = {
  id: ChipId.ActBlock,
  kind: 'action',
  grade: 0,
  cooldownCost: ABILITY_SPECS.block.cooldown,
  chanceMultiplier: 0.625, // 0.80 * 0.625 = 0.50 (50% parry trigger chance on a default cell)
  ability: 'block',
  canEquip: (slotCtx) =>
    canEquipStandard(slotCtx, 'action', 0, ChipId.ActBlock),
  canExecute: (scene) => canFighterExecuteAbility(scene, 'block'),
  execute: () => ({ ability: 'block' }),
};

const actPushChip: ActionChip = {
  id: ChipId.ActPush,
  kind: 'action',
  grade: 0,
  cooldownCost: ABILITY_SPECS.push.cooldown,
  ability: 'push',
  canEquip: (slotCtx) =>
    canEquipStandard(slotCtx, 'action', 0, ChipId.ActPush),
  canExecute: (scene) => canFighterExecuteAbility(scene, 'push'),
  execute: () => ({ ability: 'push' }),
};

const actJabChip: ActionChip = {
  id: ChipId.ActJab,
  kind: 'action',
  grade: 0,
  cooldownCost: ABILITY_SPECS.jab.cooldown,
  ability: 'jab',
  canEquip: (slotCtx) =>
    canEquipStandard(slotCtx, 'action', 0, ChipId.ActJab),
  canExecute: (scene) => canFighterExecuteAbility(scene, 'jab'),
  execute: () => ({ ability: 'jab' }),
};

const actGodModeChip: ActionChip = {
  id: ChipId.ActGodMode,
  kind: 'action',
  grade: 0,
  cooldownCost: 0.6,
  ability: null,
  canEquip: (slotCtx) => {
    if (!canEquipStandard(slotCtx, 'action', 0, ChipId.ActGodMode)) {
      return false;
    }
    const conditionIds = slotCtx.linkedChipIds.condition ?? [];
    return conditionIds.includes(ChipId.CondGodReady);
  },
  canExecute: (scene) =>
    scene.allowAbilities &&
    !scene.godMode &&
    scene.energy >= MAX_ENERGY &&
    scene.self.dropTimer <= 0 &&
    scene.enemy.dropTimer <= 0,
  execute: () => ({ ability: null, activateGodMode: true }),
};

const ENERGY_SIPHON_ALLOWED_ACTIONS: ReadonlySet<string> = new Set([
  ChipId.ActJab,
  ChipId.ActPush,
  ChipId.ActBlock,
]);

const modEnergySiphonChip: ModifierChip = {
  id: ChipId.ModEnergySiphon,
  kind: 'modifier',
  grade: 0,
  cooldownCost: 0.1, // +100 ms to the whole brain cell cooldown
  canEquip: (slotCtx) => {
    if (!canEquipStandard(slotCtx, 'modifier', 0, ChipId.ModEnergySiphon)) {
      return false;
    }
    const actionIds = slotCtx.linkedChipIds.action ?? [];
    return actionIds.some((id) => ENERGY_SIPHON_ALLOWED_ACTIONS.has(id));
  },
  onActionOutcome: (ctx) => {
    if (ctx.outcome !== 'success' || ctx.actor.id !== 'blue' || ctx.state.godMode) {
      return;
    }

    let gain = 0;
    let source: 'jab' | 'push' | 'block' | null = null;
    if (ctx.ability === 'jab') {
      gain = ENERGY_GAIN_JAB;
      source = 'jab';
    } else if (ctx.ability === 'push') {
      gain = ENERGY_GAIN_PUSH;
      source = 'push';
    } else if (ctx.ability === 'block') {
      gain = ENERGY_GAIN_BLOCK;
      source = 'block';
    }

    if (!source || gain <= 0) return;

    const prevEnergy = ctx.state.energy;
    ctx.state.energy = Math.min(MAX_ENERGY, ctx.state.energy + gain);
    ctx.events.push({ type: 'energy_gain', amount: gain, source });
    if (prevEnergy < MAX_ENERGY && ctx.state.energy >= MAX_ENERGY) {
      ctx.events.push({ type: 'energy_full' });
    }
  },
};

export const CHIP_REGISTRY: Record<string, ChipDefinition> = {
  [ChipId.MoveDefault]: moveDefaultChip,
  [ChipId.CondNearEdge]: condNearEdgeChip,
  [ChipId.CondEnemyWindup]: condEnemyWindupChip,
  [ChipId.CondEnemyStunned]: condEnemyStunnedChip,
  [ChipId.CondEnemyInRange]: condEnemyInRangeChip,
  [ChipId.CondPrevCellOnCooldown]: condPrevCellOnCooldownChip,
  [ChipId.CondGodReady]: condGodReadyChip,
  [ChipId.ActDash]: actDashChip,
  [ChipId.ActBlock]: actBlockChip,
  [ChipId.ActPush]: actPushChip,
  [ChipId.ActJab]: actJabChip,
  [ChipId.ActGodMode]: actGodModeChip,
  [ChipId.ModEnergySiphon]: modEnergySiphonChip,
};

export function getChipById(
  chipId: string,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): ChipDefinition | null {
  return Object.prototype.hasOwnProperty.call(registry, chipId)
    ? registry[chipId]
    : null;
}

export function getConditionChip(
  chipId: string,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): ConditionChip | null {
  const chip = getChipById(chipId, registry);
  return chip && chip.kind === 'condition' ? chip : null;
}

export function getActionChip(
  chipId: string,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): ActionChip | null {
  const chip = getChipById(chipId, registry);
  return chip && chip.kind === 'action' ? chip : null;
}

export function getModifierChip(
  chipId: string,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): ModifierChip | null {
  const chip = getChipById(chipId, registry);
  return chip && chip.kind === 'modifier' ? chip : null;
}

export function getMovementChip(
  chipId: string,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): MovementChip | null {
  const chip = getChipById(chipId, registry);
  return chip && chip.kind === 'movement' ? chip : null;
}
