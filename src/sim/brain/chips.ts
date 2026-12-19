import {
  ABILITY_SPECS,
  BLOCK_COUNTER_STUN,
  ECONOMY_CONFIG,
  ENERGY_GAIN_BLOCK,
  ENERGY_GAIN_JAB,
  ENERGY_GAIN_PUSH,
  FIGHTER_RADIUS,
  MAX_ENERGY,
  MAX_HP,
  SIM_DT,
} from '../../config';
import { clamp, getEffectiveAbilitySpec } from '../../types';
import type { AbilitySpec, AbilityType } from '../../types';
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
  type KnownChipId,
} from './types';

export const CHIP_BASE_GRADES: Record<KnownChipId, number> = {
  // G0 (12): 9 starter Brain chips + mod_energy_siphon + 2 starter Shop chips
  [ChipId.MoveDefault]: 0,
  [ChipId.CondNearEdge]: 0,
  [ChipId.CondEnemyWindup]: 0,
  [ChipId.CondEnemyStunned]: 0,
  [ChipId.CondEnemyInRange]: 0,
  [ChipId.CondEnemyNotBlocking]: 0,
  [ChipId.ActDash]: 0,
  [ChipId.ActBlock]: 0,
  [ChipId.ActPush]: 0,
  [ChipId.ActJab]: 0,
  [ChipId.ModExtendedReach]: 0,
  [ChipId.ModEnergySiphon]: 0,
  // G1 (10): solid mid-tier upgrades unlocked by achievements, require G1+ socket
  [ChipId.MoveSumo]: 1,
  [ChipId.CondEnemyNearEdge]: 1,
  [ChipId.CondEnemyFar]: 1,
  [ChipId.CondEnemyLowHp]: 1,
  [ChipId.CondPrevCellOnCooldown]: 1,
  [ChipId.CondGodReady]: 1,
  [ChipId.ModHeavyImpact]: 1,
  [ChipId.ModOverclock]: 1,
  [ChipId.ModNanoPatch]: 1,
  [ChipId.ModShockCapacitor]: 1,
  // G2 (7): apex powerhouses unlocked by achievements, require G2+ socket
  [ChipId.MoveBrawler]: 2,
  [ChipId.CondLowHp]: 2,
  [ChipId.CondAlways]: 2,
  [ChipId.ActQuickJab]: 2,
  [ChipId.ActHeavySmash]: 2,
  [ChipId.ActGodMode]: 2,
  [ChipId.ModGodResonance]: 2,
};

export function getChipBaseGrade(
  chipId: string,
  registry?: Record<string, ChipDefinition>,
): number {
  const baseId = registry ? getBaseChipId(chipId, registry) : chipId.replace(/_g[1-9]\d*$/, '');
  return Object.prototype.hasOwnProperty.call(CHIP_BASE_GRADES, baseId)
    ? CHIP_BASE_GRADES[baseId as KnownChipId]
    : 0;
}

const MAX_CHIP_GRADE = ECONOMY_CONFIG.maxGrade;
const SCALING = ECONOMY_CONFIG.chips.gradeScaling;

function scaleAt(arr: readonly number[], grade: number): number {
  const idx = clamp(Math.floor(grade), 0, arr.length - 1);
  return arr[idx];
}

function roundTo2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function getGradedChipId(
  baseChipId: string,
  grade: number,
  baseGrade = 0,
): string {
  const safeGrade = Math.max(0, Math.floor(grade));
  const safeBaseGrade = Math.max(0, Math.floor(baseGrade));
  return safeGrade <= safeBaseGrade ? baseChipId : `${baseChipId}_g${safeGrade}`;
}

export function isBaseChip(chip: ChipDefinition): boolean {
  return chip.id === (chip.baseChipId ?? chip.id);
}

export function getBaseChipId(
  chipId: string,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): string {
  const def = Object.prototype.hasOwnProperty.call(registry, chipId)
    ? registry[chipId]
    : null;
  if (def?.baseChipId) return def.baseChipId;
  return chipId.replace(/_g[1-9]\d*$/, '');
}

function hasFamilyChip(
  chipIds: readonly string[],
  targetBaseId: string,
): boolean {
  return chipIds.some((id) => getBaseChipId(id) === targetBaseId);
}

function canEquipStandard(
  slotCtx: BrainSlotContext,
  expectedKind: LeafSlotKind,
  grade: number,
  baseChipId: string,
): boolean {
  return (
    slotCtx.slotKind === expectedKind &&
    grade <= slotCtx.slotGrade &&
    !hasFamilyChip(slotCtx.currentChipIds, baseChipId)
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

function makeMoveDefaultChip(grade: number): MovementChip {
  const baseChipId = ChipId.MoveDefault;
  const id = getGradedChipId(baseChipId, grade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1) : undefined;
  const speedMultiplier = scaleAt(SCALING.moveSpeedMult, grade);
  const edgeDist = scaleAt(SCALING.moveEdgeDist, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'movement',
    grade,
    cooldownCost: 0,
    speedMultiplier,
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'movement', grade, baseChipId),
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
      if (scene.distToEdge < edgeDist && scene.myCenterDist > 0.001) {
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
          moveX:
            scene.dirToEnemyX * (enemyStunned ? 0.96 : 0.86) +
            perpX * (enemyStunned ? 0.18 : 0.4),
          moveY:
            scene.dirToEnemyY * (enemyStunned ? 0.96 : 0.86) +
            perpY * (enemyStunned ? 0.18 : 0.4),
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
}

function makeMoveBrawlerChip(grade: number): MovementChip {
  const baseChipId = ChipId.MoveBrawler;
  const baseGrade = CHIP_BASE_GRADES[baseChipId];
  const id = getGradedChipId(baseChipId, grade, baseGrade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1, baseGrade) : undefined;
  const speedMultiplier = scaleAt(SCALING.moveBrawlerSpeedMult, grade);
  const edgeDist = Math.round(scaleAt(SCALING.moveEdgeDist, grade) * 0.65);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'movement',
    grade,
    cooldownCost: 0,
    speedMultiplier,
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'movement', grade, baseChipId),
    reset: (chipCtx) => {
      chipCtx.localState.strafeDir = Math.random() < 0.5 ? 1 : -1;
      chipCtx.localState.strafeTimer = randomRange(0.35, 0.85);
    },
    computeMove: (scene, chipCtx) => {
      if (chipCtx.localState.strafeDir === undefined) {
        chipCtx.localState.strafeDir = Math.random() < 0.5 ? 1 : -1;
      }
      if (chipCtx.localState.strafeTimer === undefined) {
        chipCtx.localState.strafeTimer = randomRange(0.35, 0.85);
      }
      chipCtx.localState.strafeTimer -= SIM_DT;
      if (chipCtx.localState.strafeTimer <= 0) {
        chipCtx.localState.strafeDir *= -1;
        chipCtx.localState.strafeTimer = randomRange(0.35, 0.85);
      }
      if (scene.self.dropTimer > 0) return { moveX: 0, moveY: 0 };

      const strafeDir = chipCtx.localState.strafeDir;
      if (scene.distToEdge < edgeDist && scene.myCenterDist > 0.001) {
        const toCenterX = -scene.self.x / scene.myCenterDist;
        const toCenterY = -scene.self.y / scene.myCenterDist;
        const tangentX = -toCenterY * strafeDir;
        const tangentY = toCenterX * strafeDir;
        return {
          moveX: toCenterX * 0.85 + tangentX * 0.35,
          moveY: toCenterY * 0.85 + tangentY * 0.35,
        };
      }

      const perpX = -scene.dirToEnemyY * strafeDir;
      const perpY = scene.dirToEnemyX * strafeDir;
      const isAttacking = scene.self.action === 'jab' || scene.self.action === 'push';
      const enemyStunned = scene.enemy.hitstun > 0.2;
      const disengaging = !enemyStunned && !isAttacking && scene.self.cooldowns.jab > 0.05;
      const minComfortDist = FIGHTER_RADIUS * 2 + (enemyStunned ? 2 : 6);
      if (scene.enemyDist < minComfortDist) {
        return {
          moveX: -scene.dirToEnemyX * 0.85 + perpX * 0.52,
          moveY: -scene.dirToEnemyY * 0.85 + perpY * 0.52,
        };
      }
      const targetDist = enemyStunned ? 50 : isAttacking ? 54 : disengaging ? 68 : 56;
      if (scene.enemyDist > targetDist + 6) {
        return {
          moveX: scene.dirToEnemyX * 0.94 + perpX * 0.30,
          moveY: scene.dirToEnemyY * 0.94 + perpY * 0.30,
        };
      }
      if (scene.enemyDist < targetDist - 6) {
        return {
          moveX: -scene.dirToEnemyX * 0.72 + perpX * 0.68,
          moveY: -scene.dirToEnemyY * 0.72 + perpY * 0.68,
        };
      }
      const radialCorrection = clamp((scene.enemyDist - targetDist) / 10, -0.45, 0.45);
      return {
        moveX: perpX * 0.82 + scene.dirToEnemyX * radialCorrection,
        moveY: perpY * 0.82 + scene.dirToEnemyY * radialCorrection,
      };
    },
  };
}

function makeMoveSumoChip(grade: number): MovementChip {
  const baseChipId = ChipId.MoveSumo;
  const baseGrade = CHIP_BASE_GRADES[baseChipId];
  const id = getGradedChipId(baseChipId, grade, baseGrade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1, baseGrade) : undefined;
  const speedMultiplier = scaleAt(SCALING.moveBrawlerSpeedMult, grade);
  const edgeDist = Math.round(scaleAt(SCALING.moveEdgeDist, grade) * 1.15);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'movement',
    grade,
    cooldownCost: 0,
    speedMultiplier,
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'movement', grade, baseChipId),
    reset: (chipCtx) => {
      chipCtx.localState.strafeDir = Math.random() < 0.5 ? 1 : -1;
      chipCtx.localState.strafeTimer = randomRange(0.55, 1.15);
    },
    computeMove: (scene, chipCtx) => {
      if (chipCtx.localState.strafeDir === undefined) {
        chipCtx.localState.strafeDir = Math.random() < 0.5 ? 1 : -1;
      }
      if (chipCtx.localState.strafeTimer === undefined) {
        chipCtx.localState.strafeTimer = randomRange(0.55, 1.15);
      }
      chipCtx.localState.strafeTimer -= SIM_DT;
      if (chipCtx.localState.strafeTimer <= 0) {
        chipCtx.localState.strafeDir *= -1;
        chipCtx.localState.strafeTimer = randomRange(0.55, 1.15);
      }
      if (scene.self.dropTimer > 0) return { moveX: 0, moveY: 0 };

      const strafeDir = chipCtx.localState.strafeDir;
      if (scene.distToEdge < edgeDist && scene.myCenterDist > 0.001) {
        const toCenterX = -scene.self.x / scene.myCenterDist;
        const toCenterY = -scene.self.y / scene.myCenterDist;
        const tangentX = -toCenterY * strafeDir;
        const tangentY = toCenterX * strafeDir;
        return {
          moveX: toCenterX * 0.90 + tangentX * 0.30,
          moveY: toCenterY * 0.90 + tangentY * 0.30,
        };
      }

      // Position on the inner (center-side) line between arena center and enemy right at attack range
      const enemyDirFromCenterX =
        scene.enemyCenterDist > 0.001 ? scene.enemy.x / scene.enemyCenterDist : scene.dirToEnemyX;
      const enemyDirFromCenterY =
        scene.enemyCenterDist > 0.001 ? scene.enemy.y / scene.enemyCenterDist : scene.dirToEnemyY;
      const isAttacking = scene.self.action === 'jab' || scene.self.action === 'push';
      const enemyStunned = scene.enemy.hitstun > 0.2;
      const disengaging = !enemyStunned && !isAttacking && scene.self.cooldowns.jab > 0.05;
      const desiredOffset = Math.max(0, scene.enemyCenterDist - (disengaging ? 70 : 56));
      const anchorX = enemyDirFromCenterX * desiredOffset;
      const anchorY = enemyDirFromCenterY * desiredOffset;
      const dx = anchorX - scene.self.x;
      const dy = anchorY - scene.self.y;
      const distToAnchor = Math.hypot(dx, dy);

      const minComfortDist = FIGHTER_RADIUS * 2 + (enemyStunned ? 2 : 6);
      const perpX = -scene.dirToEnemyY * strafeDir;
      const perpY = scene.dirToEnemyX * strafeDir;
      if (scene.enemyDist < minComfortDist) {
        return {
          moveX: -scene.dirToEnemyX * 0.85 + perpX * 0.52,
          moveY: -scene.dirToEnemyY * 0.85 + perpY * 0.52,
        };
      }

      if (distToAnchor > 10) {
        return {
          moveX: (dx / distToAnchor) * 0.92 + perpX * 0.28,
          moveY: (dy / distToAnchor) * 0.92 + perpY * 0.28,
        };
      }

      return {
        moveX: (disengaging ? -scene.dirToEnemyX * 0.55 : scene.dirToEnemyX * 0.55) + perpX * 0.65,
        moveY: (disengaging ? -scene.dirToEnemyY * 0.55 : scene.dirToEnemyY * 0.55) + perpY * 0.65,
      };
    },
  };
}

function makeCondNearEdgeChip(grade: number): ConditionChip {
  const baseChipId = ChipId.CondNearEdge;
  const id = getGradedChipId(baseChipId, grade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1) : undefined;
  const distLimit = scaleAt(SCALING.condNearEdgeDist, grade);
  const baseChance = scaleAt(SCALING.condBaseChance, grade);
  const rerollMult = scaleAt(SCALING.condRerollMult, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'condition',
    grade,
    cooldownCost: 0,
    baseChance,
    rerollCooldown: roundTo2(0.2 * rerollMult),
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'condition', grade, baseChipId),
    evaluate: (scene) => scene.distToEdge < distLimit && scene.myCenterDist > 0.001,
  };
}

function makeCondEnemyWindupChip(grade: number): ConditionChip {
  const baseChipId = ChipId.CondEnemyWindup;
  const id = getGradedChipId(baseChipId, grade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1) : undefined;
  const distLimit = scaleAt(SCALING.condWindupDist, grade);
  const windowMult = scaleAt(SCALING.condWindupWindowMult, grade);
  const baseChance = scaleAt(SCALING.condBaseChance, grade);
  const rerollMult = scaleAt(SCALING.condRerollMult, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'condition',
    grade,
    cooldownCost: 0,
    baseChance,
    rerollCooldown: roundTo2(0.35 * rerollMult),
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'condition', grade, baseChipId),
    evaluate: (scene) => {
      const enemy = scene.enemy;
      if (
        (enemy.action !== 'jab' && enemy.action !== 'push') ||
        enemy.actionPhase !== 'windup'
      ) {
        return false;
      }
      if (scene.enemyDist >= distLimit) return false;

      const enemySpec = getEffectiveAbilitySpec(enemy.action, enemy.godMode);
      const windupLeft = enemySpec.windup - enemy.actionElapsed;
      const blockWindow = ABILITY_SPECS.block.active * windowMult;
      return windupLeft <= blockWindow;
    },
  };
}

function makeCondEnemyStunnedChip(grade: number): ConditionChip {
  const baseChipId = ChipId.CondEnemyStunned;
  const id = getGradedChipId(baseChipId, grade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1) : undefined;
  const minStun = scaleAt(SCALING.condStunnedMinSec, grade);
  const distLimit = scaleAt(SCALING.condStunnedDist, grade);
  const baseChance = scaleAt(SCALING.condBaseChance, grade);
  const rerollMult = scaleAt(SCALING.condRerollMult, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'condition',
    grade,
    cooldownCost: 0,
    baseChance,
    rerollCooldown: roundTo2(0.25 * rerollMult),
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'condition', grade, baseChipId),
    evaluate: (scene) =>
      scene.enemy.hitstun > minStun && scene.enemyDist < distLimit,
  };
}

const ENEMY_IN_ATTACK_RANGE_DIST = 64;

function makeCondEnemyInRangeChip(grade: number): ConditionChip {
  const baseChipId = ChipId.CondEnemyInRange;
  const id = getGradedChipId(baseChipId, grade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1) : undefined;
  const baseChance = scaleAt(SCALING.condBaseChance, grade);
  const rerollMult = scaleAt(SCALING.condRerollMult, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'condition',
    grade,
    cooldownCost: 0,
    baseChance,
    rerollCooldown: roundTo2(0.25 * rerollMult),
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'condition', grade, baseChipId),
    evaluate: (scene) => scene.enemyDist < ENEMY_IN_ATTACK_RANGE_DIST,
  };
}

function makeCondEnemyNotBlockingChip(grade: number): ConditionChip {
  const baseChipId = ChipId.CondEnemyNotBlocking;
  const id = getGradedChipId(baseChipId, grade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1) : undefined;
  const baseChance = scaleAt(SCALING.condBaseChance, grade);
  const rerollMult = scaleAt(SCALING.condRerollMult, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'condition',
    grade,
    cooldownCost: 0,
    baseChance,
    rerollCooldown: roundTo2(0.25 * rerollMult),
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'condition', grade, baseChipId),
    evaluate: (scene) =>
      !(scene.enemy.action === 'block' && scene.enemy.actionPhase === 'active'),
  };
}

function makeCondEnemyNearEdgeChip(grade: number): ConditionChip {
  const baseChipId = ChipId.CondEnemyNearEdge;
  const baseGrade = CHIP_BASE_GRADES[baseChipId];
  const id = getGradedChipId(baseChipId, grade, baseGrade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1, baseGrade) : undefined;
  const distLimit = scaleAt(SCALING.condEnemyNearEdgeDist, grade);
  const baseChance = scaleAt(SCALING.condBaseChance, grade);
  const rerollMult = scaleAt(SCALING.condRerollMult, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'condition',
    grade,
    cooldownCost: 0,
    baseChance,
    rerollCooldown: roundTo2(0.2 * rerollMult),
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'condition', grade, baseChipId),
    evaluate: (scene) => {
      const enemyDistToEdge = Math.max(0, scene.arenaRadius - scene.enemyCenterDist);
      return enemyDistToEdge < distLimit && scene.enemyCenterDist > 0.001;
    },
  };
}

const ENEMY_FAR_DIST = 95;

function makeCondEnemyFarChip(grade: number): ConditionChip {
  const baseChipId = ChipId.CondEnemyFar;
  const baseGrade = CHIP_BASE_GRADES[baseChipId];
  const id = getGradedChipId(baseChipId, grade, baseGrade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1, baseGrade) : undefined;
  const baseChance = scaleAt(SCALING.condBaseChance, grade);
  const rerollMult = scaleAt(SCALING.condRerollMult, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'condition',
    grade,
    cooldownCost: 0,
    baseChance,
    rerollCooldown: roundTo2(0.25 * rerollMult),
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'condition', grade, baseChipId),
    evaluate: (scene) => scene.enemyDist > ENEMY_FAR_DIST,
  };
}

function makeCondLowHpChip(grade: number): ConditionChip {
  const baseChipId = ChipId.CondLowHp;
  const baseGrade = CHIP_BASE_GRADES[baseChipId];
  const id = getGradedChipId(baseChipId, grade, baseGrade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1, baseGrade) : undefined;
  const baseChance = scaleAt(SCALING.condBaseChance, grade);
  const rerollMult = scaleAt(SCALING.condRerollMult, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'condition',
    grade,
    cooldownCost: 0,
    baseChance,
    rerollCooldown: roundTo2(0.25 * rerollMult),
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'condition', grade, baseChipId),
    evaluate: (scene) => scene.self.hp <= 4,
  };
}

function makeCondEnemyLowHpChip(grade: number): ConditionChip {
  const baseChipId = ChipId.CondEnemyLowHp;
  const baseGrade = CHIP_BASE_GRADES[baseChipId];
  const id = getGradedChipId(baseChipId, grade, baseGrade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1, baseGrade) : undefined;
  const baseChance = scaleAt(SCALING.condBaseChance, grade);
  const rerollMult = scaleAt(SCALING.condRerollMult, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'condition',
    grade,
    cooldownCost: 0,
    baseChance,
    rerollCooldown: roundTo2(0.25 * rerollMult),
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'condition', grade, baseChipId),
    evaluate: (scene) => scene.enemy.hp <= 2,
  };
}

function makeCondAlwaysChip(grade: number): ConditionChip {
  const baseChipId = ChipId.CondAlways;
  const baseGrade = CHIP_BASE_GRADES[baseChipId];
  const id = getGradedChipId(baseChipId, grade, baseGrade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1, baseGrade) : undefined;
  const baseChance = scaleAt(SCALING.condBaseChance, grade);
  const rerollMult = scaleAt(SCALING.condRerollMult, grade);
  const cooldownCost = scaleAt(SCALING.condAlwaysCdCost, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'condition',
    grade,
    cooldownCost,
    baseChance,
    rerollCooldown: roundTo2(0.25 * rerollMult),
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'condition', grade, baseChipId),
    evaluate: () => true,
  };
}

function makeCondPrevCellOnCooldownChip(grade: number): ConditionChip {
  const baseChipId = ChipId.CondPrevCellOnCooldown;
  const baseGrade = CHIP_BASE_GRADES[baseChipId];
  const id = getGradedChipId(baseChipId, grade, baseGrade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1, baseGrade) : undefined;
  const cdDelta = scaleAt(SCALING.condCascadeCdDelta, grade);
  const baseChance = scaleAt(SCALING.condBaseChance, grade);
  const rerollMult = scaleAt(SCALING.condRerollMult, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'condition',
    grade,
    cooldownCost: cdDelta,
    baseChance,
    rerollCooldown: roundTo2(0.2 * rerollMult),
    canEquip: (slotCtx) =>
      canEquipStandard(slotCtx, 'condition', grade, baseChipId) &&
      slotCtx.cellIndex !== null &&
      slotCtx.cellIndex > 0,
    evaluate: (scene, chipCtx) => {
      if (chipCtx.cellIndex <= 0) return false;
      const prevCell = scene.cellsRuntime[chipCtx.cellIndex - 1];
      return prevCell !== undefined && prevCell.cooldownRemaining > 0;
    },
  };
}

const COND_GOD_READY_BASE_GRADE = CHIP_BASE_GRADES[ChipId.CondGodReady];

function makeCondGodReadyChip(grade: number): ConditionChip {
  const baseChipId = ChipId.CondGodReady;
  const id = getGradedChipId(baseChipId, grade, COND_GOD_READY_BASE_GRADE);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE
      ? getGradedChipId(baseChipId, grade + 1, COND_GOD_READY_BASE_GRADE)
      : undefined;
  const baseChance = scaleAt(SCALING.condBaseChance, grade);
  const rerollMult = scaleAt(SCALING.condRerollMult, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'condition',
    grade,
    cooldownCost: 0,
    baseChance,
    rerollCooldown: roundTo2(0.25 * rerollMult),
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'condition', grade, baseChipId),
    evaluate: (scene) => !scene.godMode && scene.energy >= MAX_ENERGY,
  };
}

function makeActDashChip(grade: number): ActionChip {
  const baseChipId = ChipId.ActDash;
  const id = getGradedChipId(baseChipId, grade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1) : undefined;
  const cdMult = scaleAt(SCALING.dashCooldownMult, grade);
  const speedMult = scaleAt(SCALING.dashSpeedMult, grade);
  const cooldownCost = roundTo2(ABILITY_SPECS.dash.cooldown * cdMult);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'action',
    grade,
    cooldownCost,
    ability: 'dash',
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'action', grade, baseChipId),
    canExecute: (scene) => canFighterExecuteAbility(scene, 'dash'),
    modifyAbilitySpec:
      grade > 0
        ? (spec: AbilitySpec): AbilitySpec => ({
            ...spec,
            cooldown: roundTo2(spec.cooldown * cdMult),
            speed: spec.speed !== undefined ? Math.round(spec.speed * speedMult) : undefined,
          })
        : undefined,
    execute: (scene) => {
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

      if (scene.enemyDist > 85) {
        return {
          ability: 'dash',
          moveOverride: { x: scene.dirToEnemyX, y: scene.dirToEnemyY },
        };
      }

      return { ability: 'dash' };
    },
  };
}

function makeActBlockChip(grade: number): ActionChip {
  const baseChipId = ChipId.ActBlock;
  const id = getGradedChipId(baseChipId, grade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1) : undefined;
  const cdMult = scaleAt(SCALING.blockCooldownMult, grade);
  const activeMult = scaleAt(SCALING.blockActiveMult, grade);
  const cooldownCost = roundTo2(ABILITY_SPECS.block.cooldown * cdMult);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'action',
    grade,
    cooldownCost,
    ability: 'block',
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'action', grade, baseChipId),
    canExecute: (scene) => canFighterExecuteAbility(scene, 'block'),
    modifyAbilitySpec:
      grade > 0 || cdMult !== 1 || activeMult !== 1
        ? (spec: AbilitySpec): AbilitySpec => ({
            ...spec,
            cooldown: roundTo2(spec.cooldown * cdMult),
            active: roundTo2(spec.active * activeMult),
          })
        : undefined,
    execute: () => ({ ability: 'block' }),
  };
}

function makeActPushChip(grade: number): ActionChip {
  const baseChipId = ChipId.ActPush;
  const id = getGradedChipId(baseChipId, grade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1) : undefined;
  const cdMult = scaleAt(SCALING.pushCooldownMult, grade);
  const kbMult = scaleAt(SCALING.pushKnockbackMult, grade);
  const blockedKbMult = scaleAt(SCALING.pushBlockedKbMult, grade);
  const cooldownCost = roundTo2(ABILITY_SPECS.push.cooldown * cdMult);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'action',
    grade,
    cooldownCost,
    ability: 'push',
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'action', grade, baseChipId),
    canExecute: (scene) => canFighterExecuteAbility(scene, 'push'),
    modifyAbilitySpec:
      grade > 0
        ? (spec: AbilitySpec): AbilitySpec => ({
            ...spec,
            cooldown: roundTo2(spec.cooldown * cdMult),
            knockback: Math.round(spec.knockback * kbMult),
            blockedKnockback: Math.round(spec.blockedKnockback * blockedKbMult),
          })
        : undefined,
    execute: () => ({ ability: 'push' }),
  };
}

function makeActJabChip(grade: number): ActionChip {
  const baseChipId = ChipId.ActJab;
  const id = getGradedChipId(baseChipId, grade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1) : undefined;
  const cdMult = scaleAt(SCALING.jabCooldownMult, grade);
  const reachBonus = scaleAt(SCALING.jabReachBonus, grade);
  const kbMult = scaleAt(SCALING.jabKnockbackMult, grade);
  const damage = scaleAt(SCALING.jabDamageByGrade, grade);
  const cooldownCost = roundTo2(ABILITY_SPECS.jab.cooldown * cdMult);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'action',
    grade,
    cooldownCost,
    ability: 'jab',
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'action', grade, baseChipId),
    canExecute: (scene) => canFighterExecuteAbility(scene, 'jab'),
    modifyAbilitySpec:
      grade > 0
        ? (spec: AbilitySpec): AbilitySpec => ({
            ...spec,
            cooldown: roundTo2(spec.cooldown * cdMult),
            reach: spec.reach + reachBonus,
            knockback: Math.round(spec.knockback * kbMult),
            damage,
          })
        : undefined,
    execute: () => ({ ability: 'jab' }),
  };
}

const ACT_QUICK_JAB_BASE_GRADE = CHIP_BASE_GRADES[ChipId.ActQuickJab];

function makeActQuickJabChip(grade: number): ActionChip {
  const baseChipId = ChipId.ActQuickJab;
  const id = getGradedChipId(baseChipId, grade, ACT_QUICK_JAB_BASE_GRADE);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE
      ? getGradedChipId(baseChipId, grade + 1, ACT_QUICK_JAB_BASE_GRADE)
      : undefined;
  const cdMult = scaleAt(SCALING.quickJabCooldownMult, grade);
  const windupMult = scaleAt(SCALING.quickJabWindupMult, grade);
  const kbMult = scaleAt(SCALING.quickJabKnockbackMult, grade);
  const cooldownCost = roundTo2(ABILITY_SPECS.jab.cooldown * cdMult);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'action',
    grade,
    cooldownCost,
    ability: 'jab',
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'action', grade, baseChipId),
    canExecute: (scene) => canFighterExecuteAbility(scene, 'jab'),
    modifyAbilitySpec: (spec: AbilitySpec): AbilitySpec => ({
      ...spec,
      windup: roundTo2(spec.windup * windupMult),
      cooldown: roundTo2(spec.cooldown * cdMult),
      knockback: Math.round(spec.knockback * kbMult),
    }),
    execute: () => ({ ability: 'jab' }),
  };
}

const ACT_HEAVY_SMASH_BASE_GRADE = CHIP_BASE_GRADES[ChipId.ActHeavySmash];

function makeActHeavySmashChip(grade: number): ActionChip {
  const baseChipId = ChipId.ActHeavySmash;
  const id = getGradedChipId(baseChipId, grade, ACT_HEAVY_SMASH_BASE_GRADE);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE
      ? getGradedChipId(baseChipId, grade + 1, ACT_HEAVY_SMASH_BASE_GRADE)
      : undefined;
  const cdMult = scaleAt(SCALING.heavySmashCooldownMult, grade);
  const windupMult = scaleAt(SCALING.heavySmashWindupMult, grade);
  const kbMult = scaleAt(SCALING.heavySmashKnockbackMult, grade);
  const damage = scaleAt(SCALING.heavySmashDamageByGrade, grade);
  const cooldownCost = roundTo2(ABILITY_SPECS.push.cooldown * cdMult);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'action',
    grade,
    cooldownCost,
    ability: 'push',
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'action', grade, baseChipId),
    canExecute: (scene) => canFighterExecuteAbility(scene, 'push'),
    modifyAbilitySpec: (spec: AbilitySpec): AbilitySpec => ({
      ...spec,
      windup: roundTo2(spec.windup * windupMult),
      cooldown: roundTo2(spec.cooldown * cdMult),
      knockback: Math.round(spec.knockback * kbMult),
      damage,
    }),
    execute: () => ({ ability: 'push' }),
  };
}

const ACT_GOD_MODE_BASE_GRADE = CHIP_BASE_GRADES[ChipId.ActGodMode];

function makeActGodModeChip(grade: number): ActionChip {
  const baseChipId = ChipId.ActGodMode;
  const id = getGradedChipId(baseChipId, grade, ACT_GOD_MODE_BASE_GRADE);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE
      ? getGradedChipId(baseChipId, grade + 1, ACT_GOD_MODE_BASE_GRADE)
      : undefined;
  const cooldownCost = scaleAt(SCALING.godModeCooldownByGrade, grade);
  const godBlastKbMult = scaleAt(SCALING.godBlastKbMult, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'action',
    grade,
    cooldownCost,
    ability: null,
    canEquip: (slotCtx) => {
      if (!canEquipStandard(slotCtx, 'action', grade, baseChipId)) {
        return false;
      }
      const conditionIds = slotCtx.linkedChipIds.condition ?? [];
      return hasFamilyChip(conditionIds, ChipId.CondGodReady);
    },
    canExecute: (scene) =>
      scene.allowAbilities &&
      !scene.godMode &&
      scene.energy >= MAX_ENERGY &&
      scene.self.dropTimer <= 0 &&
      scene.enemy.dropTimer <= 0,
    execute: () => ({
      ability: null,
      activateGodMode: true,
      godBlastKbMult: grade > 0 ? godBlastKbMult : undefined,
    }),
  };
}

const ATTACK_BASE_ACTIONS: ReadonlySet<string> = new Set([
  ChipId.ActJab,
  ChipId.ActQuickJab,
  ChipId.ActPush,
  ChipId.ActHeavySmash,
]);

const ENERGY_SIPHON_ALLOWED_BASE_ACTIONS: ReadonlySet<string> = new Set([
  ChipId.ActJab,
  ChipId.ActQuickJab,
  ChipId.ActPush,
  ChipId.ActHeavySmash,
  ChipId.ActBlock,
]);

const SHOCK_CAPACITOR_ALLOWED_BASE_ACTIONS: ReadonlySet<string> = new Set([
  ChipId.ActJab,
  ChipId.ActQuickJab,
  ChipId.ActPush,
  ChipId.ActHeavySmash,
  ChipId.ActBlock,
]);

function makeModEnergySiphonChip(grade: number): ModifierChip {
  const baseChipId = ChipId.ModEnergySiphon;
  const id = getGradedChipId(baseChipId, grade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1) : undefined;
  const gainMult = scaleAt(SCALING.energySiphonGainMult, grade);
  const cooldownCost = scaleAt(SCALING.energySiphonCdCost, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'modifier',
    grade,
    cooldownCost,
    canEquip: (slotCtx) => {
      if (!canEquipStandard(slotCtx, 'modifier', grade, baseChipId)) {
        return false;
      }
      const actionIds = slotCtx.linkedChipIds.action ?? [];
      return actionIds.some((actId) =>
        ENERGY_SIPHON_ALLOWED_BASE_ACTIONS.has(getBaseChipId(actId)),
      );
    },
    onActionOutcome: (ctx) => {
      if (ctx.outcome !== 'success' || ctx.actor.id !== 'blue' || ctx.state.godMode) {
        return;
      }

      let baseGain = 0;
      let source: 'jab' | 'push' | 'block' | null = null;
      if (ctx.ability === 'jab') {
        baseGain = ENERGY_GAIN_JAB;
        source = 'jab';
      } else if (ctx.ability === 'push') {
        baseGain = ENERGY_GAIN_PUSH;
        source = 'push';
      } else if (ctx.ability === 'block') {
        baseGain = ENERGY_GAIN_BLOCK;
        source = 'block';
      }

      const gain = roundTo2(baseGain * gainMult);
      if (!source || gain <= 0) return;

      const prevEnergy = ctx.state.energy;
      ctx.state.energy = Math.min(MAX_ENERGY, ctx.state.energy + gain);
      ctx.events.push({ type: 'energy_gain', amount: gain, source });
      if (prevEnergy < MAX_ENERGY && ctx.state.energy >= MAX_ENERGY) {
        ctx.events.push({ type: 'energy_full' });
      }
    },
  };
}

function makeModHeavyImpactChip(grade: number): ModifierChip {
  const baseChipId = ChipId.ModHeavyImpact;
  const baseGrade = CHIP_BASE_GRADES[baseChipId];
  const id = getGradedChipId(baseChipId, grade, baseGrade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1, baseGrade) : undefined;
  const kbMult = scaleAt(SCALING.heavyImpactKbMult, grade);
  const cooldownCost = scaleAt(SCALING.heavyImpactCdCost, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'modifier',
    grade,
    cooldownCost,
    canEquip: (slotCtx) => {
      if (!canEquipStandard(slotCtx, 'modifier', grade, baseChipId)) return false;
      const actionIds = slotCtx.linkedChipIds.action ?? [];
      return actionIds.some((actId) => ATTACK_BASE_ACTIONS.has(getBaseChipId(actId)));
    },
    modifyAbilitySpec: (spec: AbilitySpec, ability: AbilityType): AbilitySpec => {
      if (ability !== 'jab' && ability !== 'push') return spec;
      return {
        ...spec,
        knockback: Math.round(spec.knockback * kbMult),
        blockedKnockback: Math.round(spec.blockedKnockback * kbMult),
      };
    },
  };
}

function makeModOverclockChip(grade: number): ModifierChip {
  const baseChipId = ChipId.ModOverclock;
  const baseGrade = CHIP_BASE_GRADES[baseChipId];
  const id = getGradedChipId(baseChipId, grade, baseGrade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1, baseGrade) : undefined;
  const cooldownMult = scaleAt(SCALING.overclockCdMult, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'modifier',
    grade,
    cooldownCost: 0,
    cooldownMult,
    canEquip: (slotCtx) => canEquipStandard(slotCtx, 'modifier', grade, baseChipId),
    modifyAbilitySpec: (spec: AbilitySpec): AbilitySpec => ({
      ...spec,
      cooldown: roundTo2(spec.cooldown * cooldownMult),
    }),
  };
}

function makeModExtendedReachChip(grade: number): ModifierChip {
  const baseChipId = ChipId.ModExtendedReach;
  const id = getGradedChipId(baseChipId, grade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1) : undefined;
  const reachMult = scaleAt(SCALING.extendedReachMult, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'modifier',
    grade,
    cooldownCost: 0,
    canEquip: (slotCtx) => {
      if (!canEquipStandard(slotCtx, 'modifier', grade, baseChipId)) return false;
      const actionIds = slotCtx.linkedChipIds.action ?? [];
      return actionIds.some((actId) => ATTACK_BASE_ACTIONS.has(getBaseChipId(actId)));
    },
    modifyAbilitySpec: (spec: AbilitySpec, ability: AbilityType): AbilitySpec => {
      if (ability !== 'jab' && ability !== 'push') return spec;
      return {
        ...spec,
        reach: Math.round(spec.reach * reachMult),
      };
    },
  };
}

function makeModNanoPatchChip(grade: number): ModifierChip {
  const baseChipId = ChipId.ModNanoPatch;
  const baseGrade = CHIP_BASE_GRADES[baseChipId];
  const id = getGradedChipId(baseChipId, grade, baseGrade);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE ? getGradedChipId(baseChipId, grade + 1, baseGrade) : undefined;
  const cooldownCost = scaleAt(SCALING.nanoPatchCdCost, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'modifier',
    grade,
    cooldownCost,
    canEquip: (slotCtx) => {
      if (!canEquipStandard(slotCtx, 'modifier', grade, baseChipId)) return false;
      const actionIds = slotCtx.linkedChipIds.action ?? [];
      return hasFamilyChip(actionIds, ChipId.ActBlock);
    },
    onActionOutcome: (ctx) => {
      if (ctx.ability !== 'block' || ctx.outcome !== 'success') return;
      if (ctx.actor.hp > 0 && ctx.actor.hp < MAX_HP && ctx.actor.hp % 2 === 1) {
        ctx.actor.hp += 1;
      }
    },
  };
}

const MOD_SHOCK_CAPACITOR_BASE_GRADE = CHIP_BASE_GRADES[ChipId.ModShockCapacitor];

function makeModShockCapacitorChip(grade: number): ModifierChip {
  const baseChipId = ChipId.ModShockCapacitor;
  const id = getGradedChipId(baseChipId, grade, MOD_SHOCK_CAPACITOR_BASE_GRADE);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE
      ? getGradedChipId(baseChipId, grade + 1, MOD_SHOCK_CAPACITOR_BASE_GRADE)
      : undefined;
  const stunMult = scaleAt(SCALING.shockCapStunMult, grade);
  const cooldownCost = scaleAt(SCALING.shockCapCdCost, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'modifier',
    grade,
    cooldownCost,
    canEquip: (slotCtx) => {
      if (!canEquipStandard(slotCtx, 'modifier', grade, baseChipId)) return false;
      const actionIds = slotCtx.linkedChipIds.action ?? [];
      return actionIds.some((actId) =>
        SHOCK_CAPACITOR_ALLOWED_BASE_ACTIONS.has(getBaseChipId(actId)),
      );
    },
    modifyAbilitySpec: (spec: AbilitySpec, ability: AbilityType): AbilitySpec => {
      if (ability !== 'jab' && ability !== 'push') return spec;
      return {
        ...spec,
        hitstun: roundTo2(spec.hitstun * stunMult),
      };
    },
    onActionOutcome: (ctx) => {
      if (ctx.ability !== 'block' || ctx.outcome !== 'success') return;
      if (ctx.opponent.godMode) return;
      ctx.opponent.hitstun = Math.max(
        ctx.opponent.hitstun,
        roundTo2(BLOCK_COUNTER_STUN * stunMult),
      );
    },
  };
}

const MOD_GOD_RESONANCE_BASE_GRADE = CHIP_BASE_GRADES[ChipId.ModGodResonance];

function makeModGodResonanceChip(grade: number): ModifierChip {
  const baseChipId = ChipId.ModGodResonance;
  const id = getGradedChipId(baseChipId, grade, MOD_GOD_RESONANCE_BASE_GRADE);
  const upgradeTargetId =
    grade < MAX_CHIP_GRADE
      ? getGradedChipId(baseChipId, grade + 1, MOD_GOD_RESONANCE_BASE_GRADE)
      : undefined;
  const drainMult = scaleAt(SCALING.godResonanceDrainMult, grade);

  return {
    id,
    baseChipId,
    upgradeTargetId,
    kind: 'modifier',
    grade,
    cooldownCost: 0,
    canEquip: (slotCtx) => {
      if (!canEquipStandard(slotCtx, 'modifier', grade, baseChipId)) return false;
      const actionIds = slotCtx.linkedChipIds.action ?? [];
      return hasFamilyChip(actionIds, ChipId.ActGodMode);
    },
    modifyExecution: (_scene, _chipCtx, result) => {
      if (!result.activateGodMode) return result;
      return {
        ...result,
        godPassiveDrainMult:
          result.godPassiveDrainMult !== undefined
            ? Math.min(result.godPassiveDrainMult, drainMult)
            : drainMult,
      };
    },
  };
}

function buildChipRegistry(): Record<string, ChipDefinition> {
  const factories: Array<{
    make: (grade: number) => ChipDefinition;
    minGrade: number;
  }> = [
    { make: makeMoveDefaultChip, minGrade: CHIP_BASE_GRADES[ChipId.MoveDefault] },
    { make: makeMoveBrawlerChip, minGrade: CHIP_BASE_GRADES[ChipId.MoveBrawler] },
    { make: makeMoveSumoChip, minGrade: CHIP_BASE_GRADES[ChipId.MoveSumo] },
    { make: makeCondNearEdgeChip, minGrade: CHIP_BASE_GRADES[ChipId.CondNearEdge] },
    { make: makeCondEnemyNearEdgeChip, minGrade: CHIP_BASE_GRADES[ChipId.CondEnemyNearEdge] },
    { make: makeCondEnemyWindupChip, minGrade: CHIP_BASE_GRADES[ChipId.CondEnemyWindup] },
    { make: makeCondEnemyStunnedChip, minGrade: CHIP_BASE_GRADES[ChipId.CondEnemyStunned] },
    { make: makeCondEnemyInRangeChip, minGrade: CHIP_BASE_GRADES[ChipId.CondEnemyInRange] },
    { make: makeCondEnemyNotBlockingChip, minGrade: CHIP_BASE_GRADES[ChipId.CondEnemyNotBlocking] },
    { make: makeCondEnemyFarChip, minGrade: CHIP_BASE_GRADES[ChipId.CondEnemyFar] },
    { make: makeCondLowHpChip, minGrade: CHIP_BASE_GRADES[ChipId.CondLowHp] },
    { make: makeCondEnemyLowHpChip, minGrade: CHIP_BASE_GRADES[ChipId.CondEnemyLowHp] },
    { make: makeCondAlwaysChip, minGrade: CHIP_BASE_GRADES[ChipId.CondAlways] },
    { make: makeCondPrevCellOnCooldownChip, minGrade: CHIP_BASE_GRADES[ChipId.CondPrevCellOnCooldown] },
    { make: makeCondGodReadyChip, minGrade: CHIP_BASE_GRADES[ChipId.CondGodReady] },
    { make: makeActDashChip, minGrade: CHIP_BASE_GRADES[ChipId.ActDash] },
    { make: makeActBlockChip, minGrade: CHIP_BASE_GRADES[ChipId.ActBlock] },
    { make: makeActPushChip, minGrade: CHIP_BASE_GRADES[ChipId.ActPush] },
    { make: makeActJabChip, minGrade: CHIP_BASE_GRADES[ChipId.ActJab] },
    { make: makeActQuickJabChip, minGrade: CHIP_BASE_GRADES[ChipId.ActQuickJab] },
    { make: makeActHeavySmashChip, minGrade: CHIP_BASE_GRADES[ChipId.ActHeavySmash] },
    { make: makeActGodModeChip, minGrade: CHIP_BASE_GRADES[ChipId.ActGodMode] },
    { make: makeModEnergySiphonChip, minGrade: CHIP_BASE_GRADES[ChipId.ModEnergySiphon] },
    { make: makeModHeavyImpactChip, minGrade: CHIP_BASE_GRADES[ChipId.ModHeavyImpact] },
    { make: makeModOverclockChip, minGrade: CHIP_BASE_GRADES[ChipId.ModOverclock] },
    { make: makeModExtendedReachChip, minGrade: CHIP_BASE_GRADES[ChipId.ModExtendedReach] },
    { make: makeModNanoPatchChip, minGrade: CHIP_BASE_GRADES[ChipId.ModNanoPatch] },
    { make: makeModShockCapacitorChip, minGrade: CHIP_BASE_GRADES[ChipId.ModShockCapacitor] },
    { make: makeModGodResonanceChip, minGrade: CHIP_BASE_GRADES[ChipId.ModGodResonance] },
  ];

  const registry: Record<string, ChipDefinition> = {};
  for (const { make, minGrade = 0 } of factories) {
    for (let grade = minGrade; grade <= MAX_CHIP_GRADE; grade++) {
      const chip = make(grade);
      registry[chip.id] = chip;
    }
  }
  return registry;
}

export const CHIP_REGISTRY: Record<string, ChipDefinition> = buildChipRegistry();

export function getBaseChipIds(
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): string[] {
  return Object.values(registry)
    .filter((chip) => isBaseChip(chip))
    .map((chip) => chip.id);
}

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
