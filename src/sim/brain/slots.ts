import { ECONOMY_CONFIG } from '../../config';
import { clamp } from '../../types';
import {
  CHIP_REGISTRY,
  getActionChip,
  getConditionChip,
  getModifierChip,
  getMovementChip,
} from './chips';
import type {
  ActionChip,
  ActionExecutionResult,
  BrainCellConfig,
  BrainLoadout,
  BrainSceneContext,
  BrainSlotContext,
  ChipDefinition,
  ChipRuntimeContext,
  ChipSlotConfig,
  ConditionChip,
  ConditionLogic,
  LeafSlotKind,
  ModifierChip,
  MovementChip,
  SlotAddress,
} from './types';

export const DEFAULT_REROLL_COOLDOWN = 0.25;

/**
 * Capacity of a leaf slot for a given grade (0-based):
 * - condition & modifier slots grow linearly up to maxLeafSockets (default 3):
 *   grade 0 -> 1, grade 1 -> 2, grade 2 -> 3, grade 3 -> 3.
 * - action & movement slots hold 1 chip (grade unlocks higher-grade chips & slot bonuses).
 */
export function getSlotCapacity(kind: LeafSlotKind, grade: number): number {
  const safeGrade = Math.max(0, Math.floor(grade));
  if (kind === 'condition' || kind === 'modifier') {
    return Math.min(ECONOMY_CONFIG.brainCells.maxLeafSockets, safeGrade + 1);
  }
  return 1;
}

export function getSocketGrade(slot: ChipSlotConfig, socketIndex = 0): number {
  const perSocket = slot.socketGrades?.[socketIndex];
  if (typeof perSocket === 'number' && Number.isFinite(perSocket)) {
    return Math.max(0, Math.floor(perSocket));
  }
  return Math.max(0, Math.floor(slot.grade));
}

export function ensureSocketGrades(slot: ChipSlotConfig): number[] {
  const fallback = Math.max(0, Math.floor(slot.grade));
  const grades: number[] = [];
  for (let i = 0; i < slot.chipIds.length; i++) {
    const raw = slot.socketGrades?.[i];
    grades.push(
      typeof raw === 'number' && Number.isFinite(raw)
        ? Math.max(0, Math.floor(raw))
        : fallback,
    );
  }
  slot.socketGrades = grades;
  return grades;
}

export function getActionSlotCooldownMult(grade: number): number {
  const arr = ECONOMY_CONFIG.slots.actionCooldownMultByGrade;
  const idx = clamp(Math.floor(grade), 0, arr.length - 1);
  return arr[idx];
}

function nonNullChipIds(chipIds: readonly (string | null)[], excludeIndex?: number): string[] {
  const result: string[] = [];
  for (let i = 0; i < chipIds.length; i++) {
    if (excludeIndex !== undefined && i === excludeIndex) continue;
    const id = chipIds[i];
    if (id !== null) result.push(id);
  }
  return result;
}

export function getLeafSlotConfig(
  loadout: BrainLoadout,
  target: SlotAddress,
): ChipSlotConfig | null {
  if (target.kind === 'movement') {
    return loadout.movementSlot;
  }
  const cell = loadout.cells[target.cellIndex];
  if (!cell) return null;
  if (target.kind === 'condition') return cell.conditionSlot;
  if (target.kind === 'action') return cell.actionSlot;
  return cell.modifierSlot;
}

export function buildSlotContext(
  loadout: BrainLoadout,
  target: SlotAddress,
  excludeSocketIndex?: number,
): BrainSlotContext | null {
  const socketIndex = target.socketIndex ?? 0;
  if (target.kind === 'movement') {
    return {
      slotKind: 'movement',
      slotGrade: getSocketGrade(loadout.movementSlot, socketIndex),
      cellIndex: null,
      currentChipIds: nonNullChipIds(loadout.movementSlot.chipIds, excludeSocketIndex),
      linkedChipIds: {},
    };
  }

  const cell = loadout.cells[target.cellIndex];
  if (!cell) return null;

  if (target.kind === 'condition') {
    return {
      slotKind: 'condition',
      slotGrade: getSocketGrade(cell.conditionSlot, socketIndex),
      cellIndex: target.cellIndex,
      currentChipIds: nonNullChipIds(cell.conditionSlot.chipIds, excludeSocketIndex),
      linkedChipIds: {
        action: nonNullChipIds(cell.actionSlot.chipIds),
        modifier: nonNullChipIds(cell.modifierSlot.chipIds),
      },
    };
  }

  if (target.kind === 'action') {
    return {
      slotKind: 'action',
      slotGrade: getSocketGrade(cell.actionSlot, socketIndex),
      cellIndex: target.cellIndex,
      currentChipIds: nonNullChipIds(cell.actionSlot.chipIds, excludeSocketIndex),
      linkedChipIds: {
        condition: nonNullChipIds(cell.conditionSlot.chipIds),
        modifier: nonNullChipIds(cell.modifierSlot.chipIds),
      },
    };
  }

  return {
    slotKind: 'modifier',
    slotGrade: getSocketGrade(cell.modifierSlot, socketIndex),
    cellIndex: target.cellIndex,
    currentChipIds: nonNullChipIds(cell.modifierSlot.chipIds, excludeSocketIndex),
    linkedChipIds: {
      condition: nonNullChipIds(cell.conditionSlot.chipIds),
      action: nonNullChipIds(cell.actionSlot.chipIds),
    },
  };
}

export class MovementSlotRunner {
  private readonly chips: MovementChip[];

  constructor(
    readonly config: ChipSlotConfig,
    registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
  ) {
    this.chips = [];
    for (const id of config.chipIds) {
      if (!id) continue;
      const chip = getMovementChip(id, registry);
      if (chip) this.chips.push(chip);
    }
  }

  reset(chipCtx: ChipRuntimeContext): void {
    chipCtx.localState = {};
    for (const chip of this.chips) {
      chip.reset?.(chipCtx);
    }
  }

  computeMove(
    scene: BrainSceneContext,
    chipCtx: ChipRuntimeContext,
  ): { moveX: number; moveY: number } {
    if (this.chips.length === 0) {
      return { moveX: 0, moveY: 0 };
    }
    return this.chips[0].computeMove(scene, chipCtx);
  }

  getSpeedMultiplier(): number {
    if (this.chips.length === 0) return 1;
    return this.chips[0].speedMultiplier ?? 1;
  }

  getTotalCooldownCost(): number {
    let total = 0;
    for (const chip of this.chips) {
      total += chip.cooldownCost;
    }
    return total;
  }
}

export interface ConditionRollResult {
  readonly matched: boolean;
  readonly triggered: boolean;
  readonly effectiveChance: number;
}

export class ConditionSlotRunner {
  private readonly chips: ConditionChip[];
  private readonly socketChips: (ConditionChip | null)[];
  private readonly operator: ConditionLogic;

  constructor(
    readonly config: ChipSlotConfig,
    registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
  ) {
    this.operator = config.operator ?? 'AND';
    this.chips = [];
    this.socketChips = [];
    for (const id of config.chipIds) {
      if (!id) {
        this.socketChips.push(null);
        continue;
      }
      const chip = getConditionChip(id, registry);
      this.socketChips.push(chip);
      if (chip) this.chips.push(chip);
    }
  }

  getSocketCount(): number {
    return this.socketChips.length;
  }

  evaluateSocketReadiness(
    scene: BrainSceneContext,
    chipCtx: ChipRuntimeContext,
  ): boolean[] {
    return this.socketChips.map((chip) =>
      chip ? chip.evaluate(scene, chipCtx) : false,
    );
  }

  hasAnyChip(): boolean {
    return this.chips.length > 0;
  }

  getEquippedIds(): string[] {
    return this.chips.map((c) => c.id);
  }

  evaluate(scene: BrainSceneContext, chipCtx: ChipRuntimeContext): boolean {
    if (this.chips.length === 0) return false;
    if (this.chips.length === 1) {
      return this.chips[0].evaluate(scene, chipCtx);
    }
    if (this.operator === 'OR') {
      return this.chips.some((chip) => chip.evaluate(scene, chipCtx));
    }
    return this.chips.every((chip) => chip.evaluate(scene, chipCtx));
  }

  /**
   * Evaluates each condition chip and rolls its own base chance independently:
   * - AND: every chip must evaluate true AND pass its individual chance roll.
   * - OR: at least one chip must evaluate true AND pass its individual chance roll.
   */
  rollConditionTrigger(
    scene: BrainSceneContext,
    chipCtx: ChipRuntimeContext,
    computeChipChance: (chipBaseChance: number) => number,
    rng: () => number,
  ): ConditionRollResult {
    if (this.chips.length === 0) {
      return { matched: false, triggered: false, effectiveChance: 0 };
    }

    if (this.operator === 'OR' && this.chips.length > 1) {
      const matchedChips = this.chips.filter((chip) => chip.evaluate(scene, chipCtx));
      if (matchedChips.length === 0) {
        return { matched: false, triggered: false, effectiveChance: 0 };
      }

      let missProb = 1;
      let triggered = false;
      for (const chip of matchedChips) {
        const p = clamp(computeChipChance(chip.baseChance), 0, 1);
        missProb *= 1 - p;
        if (!triggered) {
          if (p >= 1 || (p > 0 && rng() < p)) {
            triggered = true;
          }
        }
      }
      return {
        matched: true,
        triggered,
        effectiveChance: clamp(1 - missProb, 0, 1),
      };
    }

    // Single chip or AND across multiple chips:
    // Use the highest individual chip chance so adding a 2nd/3rd AND condition
    // refines targeting without penalizing trigger reliability.
    for (const chip of this.chips) {
      if (!chip.evaluate(scene, chipCtx)) {
        return { matched: false, triggered: false, effectiveChance: 0 };
      }
    }

    let bestChance = 0;
    for (const chip of this.chips) {
      const base = typeof chip.baseChance === 'number' && Number.isFinite(chip.baseChance)
        ? chip.baseChance
        : 1;
      const p = clamp(computeChipChance(base), 0, 1);
      if (p > bestChance) bestChance = p;
    }
    const triggered = bestChance >= 1 || (bestChance > 0 && rng() < bestChance);
    return {
      matched: true,
      triggered,
      effectiveChance: bestChance,
    };
  }

  getRerollCooldown(): number {
    if (this.chips.length === 0) return DEFAULT_REROLL_COOLDOWN;
    let maxCd = 0;
    for (const chip of this.chips) {
      if (chip.rerollCooldown > maxCd) {
        maxCd = chip.rerollCooldown;
      }
    }
    return maxCd;
  }

  getTotalCooldownCost(): number {
    let total = 0;
    for (const chip of this.chips) {
      total += chip.cooldownCost;
    }
    return total;
  }
}

export class ActionSlotRunner {
  private readonly chip: ActionChip | null;

  constructor(
    readonly config: ChipSlotConfig,
    registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
  ) {
    let found: ActionChip | null = null;
    for (const id of config.chipIds) {
      if (!id) continue;
      const candidate = getActionChip(id, registry);
      if (candidate) {
        found = candidate;
        break;
      }
    }
    this.chip = found;
  }

  getChip(): ActionChip | null {
    return this.chip;
  }

  canExecute(scene: BrainSceneContext, chipCtx: ChipRuntimeContext): boolean {
    return this.chip !== null && this.chip.canExecute(scene, chipCtx);
  }

  execute(
    scene: BrainSceneContext,
    chipCtx: ChipRuntimeContext,
  ): ActionExecutionResult | null {
    return this.chip ? this.chip.execute(scene, chipCtx) : null;
  }

  getTotalCooldownCost(): number {
    return this.chip ? this.chip.cooldownCost : 0;
  }
}

export class ModifierSlotRunner {
  private readonly chips: ModifierChip[];

  constructor(
    readonly config: ChipSlotConfig,
    registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
  ) {
    this.chips = [];
    for (const id of config.chipIds) {
      if (!id) continue;
      const chip = getModifierChip(id, registry);
      if (chip) this.chips.push(chip);
    }
  }

  getEquippedIds(): string[] {
    return this.chips.map((c) => c.id);
  }

  modifyExecution(
    scene: BrainSceneContext,
    chipCtx: ChipRuntimeContext,
    initial: ActionExecutionResult,
  ): ActionExecutionResult {
    let result = initial;
    for (const mod of this.chips) {
      if (mod.modifyExecution) {
        result = mod.modifyExecution(scene, chipCtx, result);
      }
    }
    return result;
  }

  getTotalCooldownCost(): number {
    let total = 0;
    for (const chip of this.chips) {
      total += chip.cooldownCost;
    }
    return total;
  }

  getCooldownMultiplier(): number {
    let mult = 1;
    for (const chip of this.chips) {
      if (typeof chip.cooldownMult === 'number' && chip.cooldownMult > 0) {
        mult *= chip.cooldownMult;
      }
    }
    return mult;
  }
}

export interface CellExecutionOutput {
  result: ActionExecutionResult;
  conditionChipIds: string[];
  actionChipId: string;
  modifierChipIds: string[];
  cellCooldown: number;
}

export class BrainCellRunner {
  readonly id: string;
  readonly cellIndex: number;
  readonly baseChance: number;
  private readonly conditionRunner: ConditionSlotRunner;
  private readonly actionRunner: ActionSlotRunner;
  private readonly modifierRunner: ModifierSlotRunner;

  constructor(
    readonly config: BrainCellConfig,
    cellIndex: number,
    registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
  ) {
    this.id = config.id;
    this.cellIndex = cellIndex;
    this.baseChance = config.baseChance;
    this.conditionRunner = new ConditionSlotRunner(config.conditionSlot, registry);
    this.actionRunner = new ActionSlotRunner(config.actionSlot, registry);
    this.modifierRunner = new ModifierSlotRunner(config.modifierSlot, registry);
  }

  isConfigured(): boolean {
    return this.conditionRunner.hasAnyChip() && this.actionRunner.getChip() !== null;
  }

  canExecute(scene: BrainSceneContext, chipCtx: ChipRuntimeContext): boolean {
    return this.actionRunner.canExecute(scene, chipCtx);
  }

  evaluateCondition(scene: BrainSceneContext, chipCtx: ChipRuntimeContext): boolean {
    return this.conditionRunner.evaluate(scene, chipCtx);
  }

  rollConditionTrigger(
    scene: BrainSceneContext,
    chipCtx: ChipRuntimeContext,
    computeChipChance: (chipBaseChance: number) => number,
    rng: () => number,
  ): ConditionRollResult {
    return this.conditionRunner.rollConditionTrigger(
      scene,
      chipCtx,
      computeChipChance,
      rng,
    );
  }

  getConditionSocketCount(): number {
    return this.conditionRunner.getSocketCount();
  }

  evaluateConditionSockets(
    scene: BrainSceneContext,
    chipCtx: ChipRuntimeContext,
  ): boolean[] {
    return this.conditionRunner.evaluateSocketReadiness(scene, chipCtx);
  }

  getRerollCooldown(): number {
    return this.conditionRunner.getRerollCooldown();
  }

  computeTotalCooldown(): number {
    const raw =
      this.conditionRunner.getTotalCooldownCost() +
      this.actionRunner.getTotalCooldownCost() +
      this.modifierRunner.getTotalCooldownCost();
    const mult =
      getActionSlotCooldownMult(this.config.actionSlot.grade) *
      this.modifierRunner.getCooldownMultiplier();
    return Math.max(0, Math.round(raw * mult * 1000) / 1000);
  }

  execute(
    scene: BrainSceneContext,
    chipCtx: ChipRuntimeContext,
  ): CellExecutionOutput | null {
    const actionChip = this.actionRunner.getChip();
    const baseResult = this.actionRunner.execute(scene, chipCtx);
    if (!actionChip || !baseResult) return null;

    const finalResult = this.modifierRunner.modifyExecution(
      scene,
      chipCtx,
      baseResult,
    );

    return {
      result: finalResult,
      conditionChipIds: this.conditionRunner.getEquippedIds(),
      actionChipId: actionChip.id,
      modifierChipIds: this.modifierRunner.getEquippedIds(),
      cellCooldown: this.computeTotalCooldown(),
    };
  }
}
