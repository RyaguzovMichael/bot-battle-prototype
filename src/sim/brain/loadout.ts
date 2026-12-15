import { MAX_ENERGY } from '../../config';
import { clamp } from '../../types';
import { CHIP_REGISTRY, getChipById } from './chips';
import { buildSlotContext, getLeafSlotConfig, getSlotCapacity } from './slots';
import {
  ChipId,
  type BrainCellConfig,
  type BrainLoadout,
  type ChipDefinition,
  type ChipSlotConfig,
  type ConditionLogic,
  type LeafSlotKind,
  type PlayerState,
  type SlotAddress,
} from './types';

export const DEFAULT_CELL_BASE_CHANCE = 0.8;

export const STARTER_CHIP_IDS: readonly string[] = [
  ChipId.MoveDefault,
  ChipId.CondNearEdge,
  ChipId.CondEnemyWindup,
  ChipId.CondEnemyStunned,
  ChipId.CondEnemyInRange,
  ChipId.ActDash,
  ChipId.ActBlock,
  ChipId.ActPush,
  ChipId.ActJab,
];

function createLeafSlot(
  id: string,
  kind: LeafSlotKind,
  grade: number,
  initialChipIds: (string | null)[],
  operator?: ConditionLogic,
): ChipSlotConfig {
  const safeGrade = Math.max(0, Math.floor(grade));
  const capacity = getSlotCapacity(kind, safeGrade);
  const chipIds: (string | null)[] = [];
  for (let i = 0; i < capacity; i++) {
    chipIds.push(initialChipIds[i] ?? null);
  }
  const slot: ChipSlotConfig = {
    id,
    kind,
    grade: safeGrade,
    chipIds,
  };
  if (kind === 'condition') {
    slot.operator = operator ?? 'AND';
  }
  return slot;
}

export function createBrainCellConfig(
  id: string,
  conditionChipId: string | null,
  actionChipId: string | null,
  modifierChipId: string | null = null,
  grade = 0,
  baseChance = DEFAULT_CELL_BASE_CHANCE,
): BrainCellConfig {
  return {
    id,
    kind: 'cell',
    grade,
    conditionSlot: createLeafSlot(`${id}:condition`, 'condition', grade, [conditionChipId], 'AND'),
    actionSlot: createLeafSlot(`${id}:action`, 'action', grade, [actionChipId]),
    modifierSlot: createLeafSlot(`${id}:modifier`, 'modifier', grade, [modifierChipId]),
    baseChance,
  };
}

export function createDefaultBrainLoadout(): BrainLoadout {
  return {
    movementSlot: createLeafSlot('movement', 'movement', 0, [ChipId.MoveDefault]),
    cells: [
      createBrainCellConfig('cell-1', ChipId.CondNearEdge, ChipId.ActDash),
      createBrainCellConfig('cell-2', ChipId.CondEnemyWindup, ChipId.ActBlock),
      createBrainCellConfig('cell-3', ChipId.CondEnemyStunned, ChipId.ActPush),
      createBrainCellConfig('cell-4', ChipId.CondEnemyInRange, ChipId.ActJab),
    ],
  };
}

export function createStarterInventory(): Record<string, number> {
  const inventory: Record<string, number> = {};
  for (const chipId of STARTER_CHIP_IDS) {
    inventory[chipId] = 1;
  }
  return inventory;
}

export function createDefaultPlayerState(): PlayerState {
  return {
    energy: MAX_ENERGY,
    brain: createDefaultBrainLoadout(),
    inventory: createStarterInventory(),
    unlockedChipIds: [...STARTER_CHIP_IDS],
    completedAchievements: [],
  };
}

function cloneLeafSlot(slot: ChipSlotConfig): ChipSlotConfig {
  const copy: ChipSlotConfig = {
    id: slot.id,
    kind: slot.kind,
    grade: slot.grade,
    chipIds: [...slot.chipIds],
  };
  if (slot.operator !== undefined) {
    copy.operator = slot.operator;
  }
  return copy;
}

export function cloneBrainLoadout(loadout: BrainLoadout): BrainLoadout {
  return {
    movementSlot: cloneLeafSlot(loadout.movementSlot),
    cells: loadout.cells.map((cell) => ({
      id: cell.id,
      kind: 'cell',
      grade: cell.grade,
      conditionSlot: cloneLeafSlot(cell.conditionSlot),
      actionSlot: cloneLeafSlot(cell.actionSlot),
      modifierSlot: cloneLeafSlot(cell.modifierSlot),
      baseChance: cell.baseChance,
    })),
  };
}

export function clonePlayerState(player: PlayerState): PlayerState {
  return {
    ...player,
    brain: cloneBrainLoadout(player.brain),
    inventory: { ...player.inventory },
    unlockedChipIds: [...player.unlockedChipIds],
    completedAchievements: [...player.completedAchievements],
  };
}

export function countEquippedChips(loadout: BrainLoadout): Record<string, number> {
  const counts: Record<string, number> = {};
  const countSlot = (slot: ChipSlotConfig): void => {
    for (const id of slot.chipIds) {
      if (!id) continue;
      counts[id] = (counts[id] ?? 0) + 1;
    }
  };

  countSlot(loadout.movementSlot);
  for (const cell of loadout.cells) {
    countSlot(cell.conditionSlot);
    countSlot(cell.actionSlot);
    countSlot(cell.modifierSlot);
  }
  return counts;
}

export function getFreeChipCount(player: PlayerState, chipId: string): number {
  const owned = player.inventory[chipId] ?? 0;
  const equipped = countEquippedChips(player.brain)[chipId] ?? 0;
  return Math.max(0, owned - equipped);
}

export function canEquipChipInSlot(
  loadout: BrainLoadout,
  target: SlotAddress,
  chipId: string,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): boolean {
  const chip = getChipById(chipId, registry);
  if (!chip) return false;

  const slot = getLeafSlotConfig(loadout, target);
  if (!slot) return false;

  const socketIndex = target.socketIndex ?? 0;
  if (socketIndex < 0 || socketIndex >= slot.chipIds.length) return false;

  const slotCtx = buildSlotContext(loadout, target, socketIndex);
  if (!slotCtx) return false;

  return chip.canEquip(slotCtx);
}

function revalidateCellModifiers(
  loadout: BrainLoadout,
  cellIndex: number,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): void {
  const cell = loadout.cells[cellIndex];
  if (!cell) return;

  for (let i = 0; i < cell.modifierSlot.chipIds.length; i++) {
    const modId = cell.modifierSlot.chipIds[i];
    if (!modId) continue;
    const modChip = getChipById(modId, registry);
    const slotCtx = buildSlotContext(
      loadout,
      { kind: 'modifier', cellIndex, socketIndex: i },
      i,
    );
    if (!modChip || !slotCtx || !modChip.canEquip(slotCtx)) {
      cell.modifierSlot.chipIds[i] = null;
    }
  }
}

/**
 * Installs or removes (`chipId = null`) a chip in a player's brain slot.
 * Checks owned copy availability, validates `canEquip`, and cascades
 * re-validation to dependent modifier slots when action/condition changes.
 */
export function equipChipInSlot(
  player: PlayerState,
  target: SlotAddress,
  chipId: string | null,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): boolean {
  const slot = getLeafSlotConfig(player.brain, target);
  if (!slot) return false;

  const socketIndex = target.socketIndex ?? 0;
  if (socketIndex < 0 || socketIndex >= slot.chipIds.length) return false;

  const currentId = slot.chipIds[socketIndex];
  if (chipId === currentId) return true;

  if (chipId !== null) {
    if (getFreeChipCount(player, chipId) <= 0) {
      return false;
    }
    if (!canEquipChipInSlot(player.brain, target, chipId, registry)) {
      return false;
    }
  }

  slot.chipIds[socketIndex] = chipId;

  if (target.kind === 'action' || target.kind === 'condition') {
    revalidateCellModifiers(player.brain, target.cellIndex, registry);
  }

  return true;
}

/**
 * Grants a one-time achievement reward: unlocks the chip type and adds 1 free copy
 * to the player's inventory. Returns `true` only on the first completion.
 */
export function grantAchievementChip(
  player: PlayerState,
  achievementId: string,
  chipId: string,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): boolean {
  if (!getChipById(chipId, registry)) return false;
  if (player.completedAchievements.includes(achievementId)) {
    return false;
  }

  player.completedAchievements.push(achievementId);
  if (!player.unlockedChipIds.includes(chipId)) {
    player.unlockedChipIds.push(chipId);
  }
  player.inventory[chipId] = (player.inventory[chipId] ?? 0) + 1;
  return true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeGrade(raw: unknown, fallback = 0): number {
  return typeof raw === 'number' && Number.isFinite(raw)
    ? Math.max(0, Math.floor(raw))
    : fallback;
}

function sanitizeOperator(raw: unknown): ConditionLogic {
  return raw === 'OR' ? 'OR' : 'AND';
}

function sanitizeRawLeafSlot(
  raw: unknown,
  fallbackId: string,
  kind: LeafSlotKind,
): ChipSlotConfig {
  const obj = isRecord(raw) ? raw : {};
  const id = typeof obj.id === 'string' && obj.id.length > 0 ? obj.id : fallbackId;
  const grade = sanitizeGrade(obj.grade, 0);
  const capacity = getSlotCapacity(kind, grade);
  const rawIds = Array.isArray(obj.chipIds) ? obj.chipIds : [];
  const chipIds: (string | null)[] = [];
  for (let i = 0; i < capacity; i++) {
    const val = rawIds[i];
    chipIds.push(typeof val === 'string' && val.length > 0 ? val : null);
  }

  const slot: ChipSlotConfig = { id, kind, grade, chipIds };
  if (kind === 'condition') {
    slot.operator = sanitizeOperator(obj.operator);
  }
  return slot;
}

export function sanitizeBrainLoadout(
  raw: unknown,
  inventory?: Record<string, number>,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): BrainLoadout {
  if (!isRecord(raw) || !Array.isArray(raw.cells) || raw.cells.length === 0) {
    return createDefaultBrainLoadout();
  }

  const movementSlot = sanitizeRawLeafSlot(raw.movementSlot, 'movement', 'movement');
  const cells: BrainCellConfig[] = raw.cells.map((rawCell, idx) => {
    const obj = isRecord(rawCell) ? rawCell : {};
    const id =
      typeof obj.id === 'string' && obj.id.length > 0 ? obj.id : `cell-${idx + 1}`;
    const grade = sanitizeGrade(obj.grade, 0);
    const baseChance =
      typeof obj.baseChance === 'number' && Number.isFinite(obj.baseChance)
        ? clamp(obj.baseChance, 0, 1)
        : DEFAULT_CELL_BASE_CHANCE;

    return {
      id,
      kind: 'cell',
      grade,
      conditionSlot: sanitizeRawLeafSlot(obj.conditionSlot, `${id}:condition`, 'condition'),
      actionSlot: sanitizeRawLeafSlot(obj.actionSlot, `${id}:action`, 'action'),
      modifierSlot: sanitizeRawLeafSlot(obj.modifierSlot, `${id}:modifier`, 'modifier'),
      baseChance,
    };
  });

  const loadout: BrainLoadout = { movementSlot, cells };
  const usedCounts: Record<string, number> = {};

  const validateSlot = (target: SlotAddress): void => {
    const slot = getLeafSlotConfig(loadout, target);
    if (!slot) return;
    for (let i = 0; i < slot.chipIds.length; i++) {
      const id = slot.chipIds[i];
      if (!id) continue;
      const chip = getChipById(id, registry);
      const slotCtx = buildSlotContext(loadout, { ...target, socketIndex: i }, i);
      const withinInventory =
        inventory === undefined || (usedCounts[id] ?? 0) < (inventory[id] ?? 0);

      if (!chip || !slotCtx || !withinInventory || !chip.canEquip(slotCtx)) {
        slot.chipIds[i] = null;
      } else {
        usedCounts[id] = (usedCounts[id] ?? 0) + 1;
      }
    }
  };

  validateSlot({ kind: 'movement' });
  // Validate conditions and actions first, then modifiers (which may depend on action/condition)
  for (let i = 0; i < loadout.cells.length; i++) {
    validateSlot({ kind: 'condition', cellIndex: i });
    validateSlot({ kind: 'action', cellIndex: i });
  }
  for (let i = 0; i < loadout.cells.length; i++) {
    validateSlot({ kind: 'modifier', cellIndex: i });
  }

  return loadout;
}

export function sanitizePlayerState(
  raw: Record<string, unknown>,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): PlayerState {
  const defaults = createDefaultPlayerState();

  const energy =
    typeof raw.energy === 'number' && Number.isFinite(raw.energy)
      ? clamp(raw.energy, 0, MAX_ENERGY)
      : defaults.energy;

  let inventory: Record<string, number>;
  if (isRecord(raw.inventory)) {
    inventory = {};
    for (const [chipId, count] of Object.entries(raw.inventory)) {
      if (
        getChipById(chipId, registry) &&
        typeof count === 'number' &&
        Number.isFinite(count) &&
        count > 0
      ) {
        inventory[chipId] = Math.floor(count);
      }
    }
  } else {
    inventory = { ...defaults.inventory };
  }

  const unlockedSet = new Set<string>();
  if (Array.isArray(raw.unlockedChipIds)) {
    for (const id of raw.unlockedChipIds) {
      if (typeof id === 'string' && getChipById(id, registry)) {
        unlockedSet.add(id);
      }
    }
  } else {
    for (const id of defaults.unlockedChipIds) {
      unlockedSet.add(id);
    }
  }
  for (const id of Object.keys(inventory)) {
    unlockedSet.add(id);
  }

  const completedAchievements: string[] = [];
  if (Array.isArray(raw.completedAchievements)) {
    for (const id of raw.completedAchievements) {
      if (typeof id === 'string' && id.length > 0 && !completedAchievements.includes(id)) {
        completedAchievements.push(id);
      }
    }
  }

  const brain = sanitizeBrainLoadout(raw.brain, inventory, registry);

  return {
    ...raw,
    energy,
    brain,
    inventory,
    unlockedChipIds: [...unlockedSet],
    completedAchievements,
  };
}
