import { ECONOMY_CONFIG, MAX_ENERGY } from '../../config';
import { clamp } from '../../types';
import {
  CHIP_REGISTRY,
  getBaseChipId,
  getBaseChipIds,
  getChipById,
  isBaseChip,
} from './chips';
import { getChipBuyPrice, getChipSellPrice } from './economy';
import { buildSlotContext, getLeafSlotConfig, getSlotCapacity } from './slots';
import {
  AchievementId,
  ChipId,
  type BrainCellConfig,
  type BrainLoadout,
  type ChipDefinition,
  type ChipSlotConfig,
  type ConditionLogic,
  type LeafSlotKind,
  type PlayerState,
  type PlayerStats,
  type SlotAddress,
} from './types';

export const DEFAULT_CELL_BASE_CHANCE = 0.8;
export const GOD_MODE_ACTIVATIONS_FOR_COND_UNLOCK = 5;
export const GOD_MODE_KILLS_FOR_ACT_UNLOCK = 50;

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

export const STARTER_UNLOCKED_CHIP_IDS: readonly string[] = [
  ...STARTER_CHIP_IDS,
  ChipId.MoveBrawler,
  ChipId.MoveSumo,
  ChipId.MoveDefensive,
  ChipId.CondEnemyNearEdge,
  ChipId.CondEnemyNotBlocking,
  ChipId.CondEnemyFar,
  ChipId.CondLowHp,
  ChipId.CondEnemyLowHp,
  ChipId.CondAlways,
  ChipId.ActQuickJab,
  ChipId.ActHeavySmash,
  ChipId.ModHeavyImpact,
  ChipId.ModOverclock,
  ChipId.ModExtendedReach,
  ChipId.ModNanoPatch,
  ChipId.ModShockCapacitor,
  ChipId.ModGodResonance,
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
    socketGrades: new Array<number>(capacity).fill(safeGrade),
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

export function createDefaultPlayerStats(): PlayerStats {
  return {
    godModeActivations: 0,
    godModeKills: 0,
  };
}

export function createDefaultPlayerState(): PlayerState {
  return {
    energy: MAX_ENERGY,
    credits: ECONOMY_CONFIG.startingCredits,
    brain: createDefaultBrainLoadout(),
    inventory: createStarterInventory(),
    unlockedChipIds: [...STARTER_UNLOCKED_CHIP_IDS],
    completedAchievements: [],
    stats: createDefaultPlayerStats(),
  };
}

function cloneLeafSlot(slot: ChipSlotConfig): ChipSlotConfig {
  const copy: ChipSlotConfig = {
    id: slot.id,
    kind: slot.kind,
    grade: slot.grade,
    chipIds: [...slot.chipIds],
  };
  if (slot.socketGrades !== undefined) {
    copy.socketGrades = [...slot.socketGrades];
  }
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
    stats: { ...player.stats },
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

function revalidateCellActions(
  loadout: BrainLoadout,
  cellIndex: number,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): void {
  const cell = loadout.cells[cellIndex];
  if (!cell) return;

  for (let i = 0; i < cell.actionSlot.chipIds.length; i++) {
    const actId = cell.actionSlot.chipIds[i];
    if (!actId) continue;
    const actChip = getChipById(actId, registry);
    const slotCtx = buildSlotContext(
      loadout,
      { kind: 'action', cellIndex, socketIndex: i },
      i,
    );
    if (!actChip || !slotCtx || !actChip.canEquip(slotCtx)) {
      cell.actionSlot.chipIds[i] = null;
    }
  }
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

function revalidateCellDependents(
  loadout: BrainLoadout,
  cellIndex: number,
  changedKind: LeafSlotKind,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): void {
  if (changedKind === 'condition') {
    revalidateCellActions(loadout, cellIndex, registry);
    revalidateCellModifiers(loadout, cellIndex, registry);
  } else if (changedKind === 'action') {
    revalidateCellModifiers(loadout, cellIndex, registry);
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
    revalidateCellDependents(player.brain, target.cellIndex, target.kind, registry);
  }

  return true;
}

export function isSameSlotAddress(a: SlotAddress, b: SlotAddress): boolean {
  if (a.kind !== b.kind) return false;
  if ((a.socketIndex ?? 0) !== (b.socketIndex ?? 0)) return false;
  if (a.kind === 'movement' || b.kind === 'movement') return true;
  return a.cellIndex === b.cellIndex;
}

/**
 * Checks whether the chip currently equipped in `from` can be moved (or swapped) into `to`.
 * Accounts for freeing the source socket first so moving a 1-copy chip within the brain works.
 */
export function canMoveChipBetweenSlots(
  loadout: BrainLoadout,
  from: SlotAddress,
  to: SlotAddress,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): boolean {
  if (isSameSlotAddress(from, to)) return false;

  const fromSlot = getLeafSlotConfig(loadout, from);
  const toSlot = getLeafSlotConfig(loadout, to);
  if (!fromSlot || !toSlot) return false;

  const fromIdx = from.socketIndex ?? 0;
  const toIdx = to.socketIndex ?? 0;
  if (
    fromIdx < 0 ||
    fromIdx >= fromSlot.chipIds.length ||
    toIdx < 0 ||
    toIdx >= toSlot.chipIds.length
  ) {
    return false;
  }

  const fromChipId = fromSlot.chipIds[fromIdx];
  if (!fromChipId) return false;

  const sim = cloneBrainLoadout(loadout);
  const simFromSlot = getLeafSlotConfig(sim, from);
  const simToSlot = getLeafSlotConfig(sim, to);
  if (!simFromSlot || !simToSlot) return false;

  simFromSlot.chipIds[fromIdx] = null;
  return canEquipChipInSlot(sim, to, fromChipId, registry);
}

/**
 * Atomically moves or swaps an equipped chip from `from` to `to`.
 * If `to` holds another chip that is also compatible with `from`, they swap places;
 * otherwise the displaced chip returns to free inventory.
 */
export function moveOrSwapBrainChip(
  player: PlayerState,
  from: SlotAddress,
  to: SlotAddress,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): boolean {
  if (!canMoveChipBetweenSlots(player.brain, from, to, registry)) {
    return false;
  }

  const fromSlot = getLeafSlotConfig(player.brain, from);
  const toSlot = getLeafSlotConfig(player.brain, to);
  if (!fromSlot || !toSlot) return false;

  const fromIdx = from.socketIndex ?? 0;
  const toIdx = to.socketIndex ?? 0;
  const fromChipId = fromSlot.chipIds[fromIdx];
  const toChipId = toSlot.chipIds[toIdx];
  if (!fromChipId) return false;

  fromSlot.chipIds[fromIdx] = null;
  toSlot.chipIds[toIdx] = fromChipId;

  if (toChipId && canEquipChipInSlot(player.brain, from, toChipId, registry)) {
    fromSlot.chipIds[fromIdx] = toChipId;
  }

  if (from.kind === 'action' || from.kind === 'condition') {
    revalidateCellDependents(player.brain, from.cellIndex, from.kind, registry);
  }
  if (to.kind === 'action' || to.kind === 'condition') {
    revalidateCellDependents(player.brain, to.cellIndex, to.kind, registry);
  }

  return true;
}

/**
 * Purchases 1 copy of an unlocked base chip for credits and adds it to inventory.
 */
export function buyChip(
  player: PlayerState,
  chipId: string,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): boolean {
  const def = getChipById(chipId, registry);
  if (!def || !isBaseChip(def)) return false;
  if (!player.unlockedChipIds.includes(chipId)) return false;

  const price = getChipBuyPrice(chipId, registry);
  if (player.credits < price) return false;

  player.credits -= price;
  player.inventory[chipId] = (player.inventory[chipId] ?? 0) + 1;
  return true;
}

/**
 * Debug helper: unlocks every base chip registered in `registry` so they can be bought in Shop.
 * Returns the number of newly unlocked chip IDs.
 */
export function unlockAllChips(
  player: PlayerState,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): number {
  let added = 0;
  for (const chipId of getBaseChipIds(registry)) {
    if (!player.unlockedChipIds.includes(chipId)) {
      player.unlockedChipIds.push(chipId);
      added += 1;
    }
  }
  return added;
}

/**
 * Sells 1 copy of a chip and refunds credits. When `fromSlot` is provided, unequips that slot first
 * (with modifier cascade revalidation) and then removes 1 copy from inventory.
 */
export function sellChip(
  player: PlayerState,
  chipId: string,
  fromSlot?: SlotAddress,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): boolean {
  const owned = player.inventory[chipId] ?? 0;
  if (owned <= 0) return false;

  if (fromSlot) {
    const slot = getLeafSlotConfig(player.brain, fromSlot);
    const idx = fromSlot.socketIndex ?? 0;
    if (!slot || idx < 0 || idx >= slot.chipIds.length || slot.chipIds[idx] !== chipId) {
      return false;
    }
    slot.chipIds[idx] = null;
    if (fromSlot.kind === 'action' || fromSlot.kind === 'condition') {
      revalidateCellDependents(player.brain, fromSlot.cellIndex, fromSlot.kind, registry);
    }
  } else if (getFreeChipCount(player, chipId) <= 0) {
    return false;
  }

  const nextOwned = owned - 1;
  if (nextOwned <= 0) {
    delete player.inventory[chipId];
  } else {
    player.inventory[chipId] = nextOwned;
  }
  player.credits = Math.max(0, Math.floor(player.credits) + getChipSellPrice(chipId, registry));
  return true;
}

export function toggleCellConditionOperator(
  player: PlayerState,
  cellIndex: number,
): ConditionLogic | null {
  const cell = player.brain.cells[cellIndex];
  if (!cell || cell.conditionSlot.chipIds.length <= 1) return null;
  const next: ConditionLogic = cell.conditionSlot.operator === 'OR' ? 'AND' : 'OR';
  cell.conditionSlot.operator = next;
  return next;
}

/**
 * Reorders a brain cell from `fromIndex` to `toIndex`, then re-validates position-sensitive
 * chips (for example `cond_prev_cell_on_cooldown` cannot remain in cell 0) and cascades
 * modifier re-validation.
 */
export function reorderBrainCell(
  player: PlayerState,
  fromIndex: number,
  toIndex: number,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): boolean {
  const cells = player.brain.cells;
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    fromIndex >= cells.length ||
    toIndex < 0 ||
    toIndex >= cells.length
  ) {
    return false;
  }

  const [moved] = cells.splice(fromIndex, 1);
  cells.splice(toIndex, 0, moved);

  for (let cellIdx = 0; cellIdx < cells.length; cellIdx++) {
    const cell = cells[cellIdx];
    for (let i = 0; i < cell.conditionSlot.chipIds.length; i++) {
      const id = cell.conditionSlot.chipIds[i];
      if (!id) continue;
      const chip = getChipById(id, registry);
      const ctx = buildSlotContext(
        player.brain,
        { kind: 'condition', cellIndex: cellIdx, socketIndex: i },
        i,
      );
      if (!chip || !ctx || !chip.canEquip(ctx)) {
        cell.conditionSlot.chipIds[i] = null;
      }
    }
    for (let i = 0; i < cell.actionSlot.chipIds.length; i++) {
      const id = cell.actionSlot.chipIds[i];
      if (!id) continue;
      const chip = getChipById(id, registry);
      const ctx = buildSlotContext(
        player.brain,
        { kind: 'action', cellIndex: cellIdx, socketIndex: i },
        i,
      );
      if (!chip || !ctx || !chip.canEquip(ctx)) {
        cell.actionSlot.chipIds[i] = null;
      }
    }
    revalidateCellModifiers(player.brain, cellIdx, registry);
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

/**
 * Records a God Mode activation and unlocks `cond_god_ready` on the 5th activation.
 * Returns `true` only when the chip is newly unlocked.
 */
export function recordGodModeActivation(
  player: PlayerState,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): boolean {
  player.stats.godModeActivations =
    Math.max(0, Math.floor(player.stats.godModeActivations)) + 1;
  if (player.stats.godModeActivations >= GOD_MODE_ACTIVATIONS_FOR_COND_UNLOCK) {
    return grantAchievementChip(
      player,
      AchievementId.GodModeActivations5,
      ChipId.CondGodReady,
      registry,
    );
  }
  return false;
}

/**
 * Records an enemy kill during God Mode and unlocks `act_god_mode` on the 50th kill.
 * Returns `true` only when the chip is newly unlocked.
 */
export function recordGodModeKill(
  player: PlayerState,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): boolean {
  player.stats.godModeKills =
    Math.max(0, Math.floor(player.stats.godModeKills)) + 1;
  if (player.stats.godModeKills >= GOD_MODE_KILLS_FOR_ACT_UNLOCK) {
    return grantAchievementChip(
      player,
      AchievementId.GodModeKills50,
      ChipId.ActGodMode,
      registry,
    );
  }
  return false;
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
  const fallbackGrade = clamp(sanitizeGrade(obj.grade, 0), 0, ECONOMY_CONFIG.maxGrade);
  const rawIds = Array.isArray(obj.chipIds) ? obj.chipIds : [];
  const rawGrades = Array.isArray(obj.socketGrades) ? obj.socketGrades : null;
  const maxSockets =
    kind === 'condition' || kind === 'modifier'
      ? ECONOMY_CONFIG.brainCells.maxLeafSockets
      : 1;
  const inferredCapacity =
    rawIds.length > 0
      ? clamp(rawIds.length, 1, maxSockets)
      : getSlotCapacity(kind, fallbackGrade);
  const chipIds: (string | null)[] = [];
  const socketGrades: number[] = [];
  for (let i = 0; i < inferredCapacity; i++) {
    const val = rawIds[i];
    chipIds.push(typeof val === 'string' && val.length > 0 ? val : null);
    const rawSocketGrade = rawGrades ? rawGrades[i] : undefined;
    socketGrades.push(
      rawSocketGrade !== undefined
        ? clamp(sanitizeGrade(rawSocketGrade, fallbackGrade), 0, ECONOMY_CONFIG.maxGrade)
        : fallbackGrade,
    );
  }

  const grade = socketGrades.reduce((max, g) => Math.max(max, g), 0);
  const slot: ChipSlotConfig = { id, kind, grade, chipIds, socketGrades };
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

  const credits =
    typeof raw.credits === 'number' && Number.isFinite(raw.credits)
      ? Math.max(0, Math.floor(raw.credits))
      : defaults.credits;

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
      if (typeof id === 'string') {
        const baseId = getBaseChipId(id, registry);
        const baseDef = getChipById(baseId, registry);
        if (baseDef && isBaseChip(baseDef)) {
          unlockedSet.add(baseId);
        }
      }
    }
  } else {
    for (const id of defaults.unlockedChipIds) {
      unlockedSet.add(id);
    }
  }
  for (const id of Object.keys(inventory)) {
    const baseId = getBaseChipId(id, registry);
    const baseDef = getChipById(baseId, registry);
    if (baseDef && isBaseChip(baseDef)) {
      unlockedSet.add(baseId);
    }
  }

  const completedAchievements: string[] = [];
  if (Array.isArray(raw.completedAchievements)) {
    for (const id of raw.completedAchievements) {
      if (typeof id === 'string' && id.length > 0 && !completedAchievements.includes(id)) {
        completedAchievements.push(id);
      }
    }
  }

  const rawStats = isRecord(raw.stats) ? raw.stats : {};
  const stats: PlayerStats = {
    godModeActivations: sanitizeGrade(rawStats.godModeActivations, 0),
    godModeKills: sanitizeGrade(rawStats.godModeKills, 0),
  };

  const brain = sanitizeBrainLoadout(raw.brain, inventory, registry);

  return {
    ...raw,
    energy,
    credits,
    brain,
    inventory,
    unlockedChipIds: [...unlockedSet],
    completedAchievements,
    stats,
  };
}
