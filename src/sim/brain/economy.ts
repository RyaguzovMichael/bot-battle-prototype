import { ECONOMY_CONFIG } from '../../config';
import { CHIP_REGISTRY, getBaseChipId, getChipById } from './chips';
import {
  createBrainCellConfig,
  getFreeChipCount,
} from './loadout';
import {
  ensureSocketGrades,
  getActionSlotCooldownMult,
  getLeafSlotConfig,
  getSocketGrade,
} from './slots';
import type {
  BrainLoadout,
  ChipDefinition,
  LeafSlotKind,
  PlayerState,
  SlotAddress,
} from './types';

export type EconomyFailureReason =
  | 'invalid_target'
  | 'locked'
  | 'max_grade'
  | 'max_sockets'
  | 'max_cells'
  | 'not_owned'
  | 'not_free'
  | 'slot_grade_too_low'
  | 'insufficient_credits';

export interface EconomyActionResult {
  ok: boolean;
  reason?: EconomyFailureReason;
  spent?: number;
  refunded?: number;
  nextChipId?: string;
  newGrade?: number;
  requiredGrade?: number;
  cellId?: string;
}

export interface ChipUpgradeInfo {
  readonly chipId: string;
  readonly nextChipId: string;
  readonly currentGrade: number;
  readonly nextGrade: number;
  readonly price: number;
}

export interface SlotUpgradeInfo {
  readonly kind: LeafSlotKind;
  readonly cellIndex: number | null;
  readonly socketIndex: number;
  readonly currentGrade: number;
  readonly nextGrade: number;
  readonly price: number;
  readonly currentCapacity: number;
  readonly nextCapacity: number;
  readonly currentCooldownMult?: number;
  readonly nextCooldownMult?: number;
}

export function computeKillReward(
  cause: 'ko' | 'ring_out',
  inGodMode: boolean,
): number {
  const { killBase, koBonus, ringOutBonus, godModeKillMult } = ECONOMY_CONFIG.rewards;
  const raw = killBase + (cause === 'ko' ? koBonus : ringOutBonus);
  const scaled = inGodMode ? raw * godModeKillMult : raw;
  return Math.max(0, Math.round(scaled));
}

export function grantKillCredits(
  player: PlayerState,
  cause: 'ko' | 'ring_out',
  inGodMode: boolean,
): number {
  const reward = computeKillReward(cause, inGodMode);
  player.credits = Math.max(0, Math.floor(player.credits) + reward);
  return reward;
}

export function getChipBuyPrice(
  chipId: string,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): number {
  const baseId = getBaseChipId(chipId, registry);
  const configured = ECONOMY_CONFIG.chips.buyPrices[baseId];
  return typeof configured === 'number' && Number.isFinite(configured)
    ? Math.max(0, Math.round(configured))
    : 50;
}

export function getChipUpgradePrice(
  chipId: string,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): number | null {
  const def = getChipById(chipId, registry);
  if (!def || !def.upgradeTargetId) return null;
  const mults = ECONOMY_CONFIG.chips.upgradePriceMultipliers;
  const mult = mults[def.grade];
  if (typeof mult !== 'number' || !Number.isFinite(mult)) return null;
  return Math.max(1, Math.round(getChipBuyPrice(chipId, registry) * mult));
}

export function getChipUpgradeInfo(
  chipId: string,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): ChipUpgradeInfo | null {
  const def = getChipById(chipId, registry);
  if (!def || !def.upgradeTargetId) return null;
  const nextDef = getChipById(def.upgradeTargetId, registry);
  if (!nextDef) return null;
  const price = getChipUpgradePrice(chipId, registry);
  if (price === null) return null;

  return {
    chipId: def.id,
    nextChipId: nextDef.id,
    currentGrade: def.grade,
    nextGrade: nextDef.grade,
    price,
  };
}

export function getChipTotalInvestedValue(
  chipId: string,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): number {
  const def = getChipById(chipId, registry);
  const basePrice = getChipBuyPrice(chipId, registry);
  const baseDef = def ? getChipById(getBaseChipId(chipId, registry), registry) : null;
  const startGrade = baseDef?.grade ?? 0;
  if (!def || def.grade <= startGrade) return basePrice;

  const mults = ECONOMY_CONFIG.chips.upgradePriceMultipliers;
  let total = basePrice;
  for (let g = startGrade; g < def.grade; g++) {
    const mult = mults[g];
    if (typeof mult === 'number' && Number.isFinite(mult)) {
      total += Math.max(1, Math.round(basePrice * mult));
    }
  }
  return total;
}

export function getChipSellPrice(
  chipId: string,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): number {
  const invested = getChipTotalInvestedValue(chipId, registry);
  return Math.max(1, Math.round(invested * ECONOMY_CONFIG.sellRefundRate));
}

export function getSlotUpgradePrice(
  kind: LeafSlotKind,
  currentGrade: number,
): number | null {
  if (currentGrade < 0 || currentGrade >= ECONOMY_CONFIG.maxGrade) {
    return null;
  }
  const prices =
    kind === 'condition'
      ? ECONOMY_CONFIG.slots.conditionUpgradePrices
      : kind === 'action'
        ? ECONOMY_CONFIG.slots.actionUpgradePrices
        : kind === 'modifier'
          ? ECONOMY_CONFIG.slots.modifierUpgradePrices
          : ECONOMY_CONFIG.slots.movementUpgradePrices;

  const price = prices[currentGrade];
  return typeof price === 'number' && Number.isFinite(price)
    ? Math.max(0, Math.round(price))
    : null;
}

export function getSlotUpgradeCostToGrade(
  kind: LeafSlotKind,
  fromGrade: number,
  toGrade: number,
): number | null {
  if (toGrade <= fromGrade) return 0;
  if (fromGrade < 0 || toGrade > ECONOMY_CONFIG.maxGrade) return null;
  let total = 0;
  for (let g = fromGrade; g < toGrade; g++) {
    const stepPrice = getSlotUpgradePrice(kind, g);
    if (stepPrice === null) return null;
    total += stepPrice;
  }
  return total;
}

export function getUnlockSocketPrice(
  kind: 'condition' | 'modifier',
  currentSocketCount: number,
): number | null {
  if (currentSocketCount < 1 || currentSocketCount >= ECONOMY_CONFIG.brainCells.maxLeafSockets) {
    return null;
  }
  const prices =
    kind === 'condition'
      ? ECONOMY_CONFIG.slots.conditionSocketPrices
      : ECONOMY_CONFIG.slots.modifierSocketPrices;
  const price = prices[currentSocketCount - 1];
  return typeof price === 'number' && Number.isFinite(price)
    ? Math.max(0, Math.round(price))
    : null;
}

/**
 * Unlocks the next socket (2nd or 3rd) in a condition or modifier slot.
 * The newly unlocked socket starts at grade 0 independently of existing sockets' grades.
 */
export function buyLeafSocket(
  player: PlayerState,
  target: { kind: 'condition' | 'modifier'; cellIndex: number },
): EconomyActionResult {
  const slot = getLeafSlotConfig(player.brain, target);
  if (!slot) {
    return { ok: false, reason: 'invalid_target' };
  }

  const price = getUnlockSocketPrice(target.kind, slot.chipIds.length);
  if (price === null) {
    return { ok: false, reason: 'max_sockets' };
  }
  if (player.credits < price) {
    return { ok: false, reason: 'insufficient_credits' };
  }

  player.credits -= price;
  const grades = ensureSocketGrades(slot);
  slot.chipIds.push(null);
  grades.push(0);
  if (slot.kind === 'condition' && !slot.operator) {
    slot.operator = 'AND';
  }

  return {
    ok: true,
    spent: price,
  };
}

export function getSlotUpgradeInfo(
  loadout: BrainLoadout,
  target: SlotAddress,
): SlotUpgradeInfo | null {
  const slot = getLeafSlotConfig(loadout, target);
  if (!slot) return null;

  const socketIndex = target.socketIndex ?? 0;
  if (socketIndex < 0 || socketIndex >= slot.chipIds.length) return null;

  const currentGrade = getSocketGrade(slot, socketIndex);
  const price = getSlotUpgradePrice(slot.kind, currentGrade);
  if (price === null) return null;

  const nextGrade = currentGrade + 1;
  const info: SlotUpgradeInfo = {
    kind: slot.kind,
    cellIndex: target.kind === 'movement' ? null : target.cellIndex,
    socketIndex,
    currentGrade,
    nextGrade,
    price,
    currentCapacity: slot.chipIds.length,
    nextCapacity: slot.chipIds.length,
  };

  if (slot.kind === 'action') {
    return {
      ...info,
      currentCooldownMult: getActionSlotCooldownMult(currentGrade),
      nextCooldownMult: getActionSlotCooldownMult(nextGrade),
    };
  }

  return info;
}

export function upgradeBrainSlot(
  player: PlayerState,
  target: SlotAddress,
): EconomyActionResult {
  const slot = getLeafSlotConfig(player.brain, target);
  if (!slot) {
    return { ok: false, reason: 'invalid_target' };
  }

  const socketIndex = target.socketIndex ?? 0;
  if (socketIndex < 0 || socketIndex >= slot.chipIds.length) {
    return { ok: false, reason: 'invalid_target' };
  }

  const info = getSlotUpgradeInfo(player.brain, target);
  if (!info) {
    return { ok: false, reason: 'max_grade' };
  }

  if (player.credits < info.price) {
    return { ok: false, reason: 'insufficient_credits' };
  }

  player.credits -= info.price;
  player.stats.slotsUpgraded = Math.max(0, Math.floor(player.stats.slotsUpgraded)) + 1;
  const grades = ensureSocketGrades(slot);
  grades[socketIndex] = info.nextGrade;
  slot.grade = grades.reduce((max, g) => Math.max(max, g), 0);

  if (target.kind !== 'movement') {
    const cell = player.brain.cells[target.cellIndex];
    if (cell) {
      cell.grade = Math.max(
        cell.conditionSlot.grade,
        cell.actionSlot.grade,
        cell.modifierSlot.grade,
      );
    }
  }

  return {
    ok: true,
    spent: info.price,
    newGrade: info.nextGrade,
  };
}

export function upgradeBrainSlotToGrade(
  player: PlayerState,
  target: SlotAddress,
  targetGrade: number,
): EconomyActionResult {
  const slot = getLeafSlotConfig(player.brain, target);
  if (!slot) {
    return { ok: false, reason: 'invalid_target' };
  }
  const socketIndex = target.socketIndex ?? 0;
  if (socketIndex < 0 || socketIndex >= slot.chipIds.length) {
    return { ok: false, reason: 'invalid_target' };
  }

  const currentGrade = getSocketGrade(slot, socketIndex);
  if (targetGrade <= currentGrade) {
    return { ok: true, spent: 0, newGrade: currentGrade };
  }

  const totalCost = getSlotUpgradeCostToGrade(slot.kind, currentGrade, targetGrade);
  if (totalCost === null) {
    return { ok: false, reason: 'max_grade' };
  }
  if (player.credits < totalCost) {
    return { ok: false, reason: 'insufficient_credits' };
  }

  let spent = 0;
  for (let g = currentGrade; g < targetGrade; g++) {
    const step = upgradeBrainSlot(player, target);
    if (!step.ok) {
      return step;
    }
    spent += step.spent ?? 0;
  }

  return {
    ok: true,
    spent,
    newGrade: targetGrade,
  };
}

export function getNewBrainCellPrice(player: PlayerState): number | null {
  const count = player.brain.cells.length;
  if (count >= ECONOMY_CONFIG.brainCells.maxCells) {
    return null;
  }
  const prices = ECONOMY_CONFIG.brainCells.buyPrices;
  if (prices.length === 0) return null;
  const idx = Math.min(Math.max(0, count - 4), prices.length - 1);
  return Math.max(0, Math.round(prices[idx]));
}

function generateNextCellId(player: PlayerState): string {
  const existing = new Set(player.brain.cells.map((c) => c.id));
  let num = player.brain.cells.length + 1;
  while (existing.has(`cell-${num}`)) {
    num += 1;
  }
  return `cell-${num}`;
}

export function buyBrainCell(player: PlayerState): EconomyActionResult {
  const price = getNewBrainCellPrice(player);
  if (price === null) {
    return { ok: false, reason: 'max_cells' };
  }
  if (player.credits < price) {
    return { ok: false, reason: 'insufficient_credits' };
  }

  player.credits -= price;
  const cellId = generateNextCellId(player);
  player.brain.cells.push(createBrainCellConfig(cellId, null, null, null, 0));

  return {
    ok: true,
    spent: price,
    cellId,
  };
}

export function upgradeChip(
  player: PlayerState,
  chipId: string,
  fromSlot?: SlotAddress,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): EconomyActionResult {
  const info = getChipUpgradeInfo(chipId, registry);
  if (!info) {
    return { ok: false, reason: 'max_grade' };
  }

  const owned = player.inventory[chipId] ?? 0;
  if (owned <= 0) {
    return { ok: false, reason: 'not_owned' };
  }

  if (fromSlot) {
    const slot = getLeafSlotConfig(player.brain, fromSlot);
    const socketIndex = fromSlot.socketIndex ?? 0;
    if (
      !slot ||
      socketIndex < 0 ||
      socketIndex >= slot.chipIds.length ||
      slot.chipIds[socketIndex] !== chipId
    ) {
      return { ok: false, reason: 'invalid_target' };
    }
    if (getSocketGrade(slot, socketIndex) < info.nextGrade) {
      return {
        ok: false,
        reason: 'slot_grade_too_low',
        requiredGrade: info.nextGrade,
      };
    }
  } else if (getFreeChipCount(player, chipId) <= 0) {
    return { ok: false, reason: 'not_free' };
  }

  if (player.credits < info.price) {
    return { ok: false, reason: 'insufficient_credits' };
  }

  player.credits -= info.price;

  const remaining = owned - 1;
  if (remaining <= 0) {
    delete player.inventory[chipId];
  } else {
    player.inventory[chipId] = remaining;
  }
  player.inventory[info.nextChipId] = (player.inventory[info.nextChipId] ?? 0) + 1;

  if (fromSlot) {
    const slot = getLeafSlotConfig(player.brain, fromSlot);
    const socketIndex = fromSlot.socketIndex ?? 0;
    if (slot) {
      slot.chipIds[socketIndex] = info.nextChipId;
    }
  }

  return {
    ok: true,
    spent: info.price,
    nextChipId: info.nextChipId,
    newGrade: info.nextGrade,
  };
}

/**
 * Computes the invested credit value of the *active* (non-empty) parts of a BrainLoadout:
 * - extra active cells beyond the 4 starter cells (completely empty cells are ignored),
 * - extra leaf sockets that are actually occupied by chips,
 * - socket grade upgrades on occupied sockets,
 * - the full invested value of every equipped chip.
 */
export function computeBrainLoadoutCost(
  loadout: BrainLoadout,
  registry: Record<string, ChipDefinition> = CHIP_REGISTRY,
): number {
  let total = 0;

  const isCellUsed = (cell: BrainLoadout['cells'][number]): boolean =>
    cell.conditionSlot.chipIds.some((id) => id !== null) ||
    cell.actionSlot.chipIds.some((id) => id !== null) ||
    cell.modifierSlot.chipIds.some((id) => id !== null);

  // Extra active brain cells beyond the 4 starter cells
  const usedCellsCount = loadout.cells.filter(isCellUsed).length;
  const cellPrices = ECONOMY_CONFIG.brainCells.buyPrices;
  for (let i = 4; i < usedCellsCount; i++) {
    const idx = Math.min(i - 4, cellPrices.length - 1);
    if (idx >= 0 && typeof cellPrices[idx] === 'number') {
      total += Math.max(0, Math.round(cellPrices[idx]));
    }
  }

  const addSlotCost = (slot: {
    kind: LeafSlotKind;
    grade: number;
    chipIds: (string | null)[];
    socketGrades?: number[];
  }): void => {
    let occupiedCount = 0;

    // Per-socket grade upgrades + equipped chips (only for occupied sockets)
    for (let s = 0; s < slot.chipIds.length; s++) {
      const chipId = slot.chipIds[s];
      if (!chipId) continue;

      occupiedCount++;
      const sockGrade = getSocketGrade(slot as Parameters<typeof getSocketGrade>[0], s);
      for (let g = 0; g < sockGrade; g++) {
        const upgPrice = getSlotUpgradePrice(slot.kind, g);
        if (upgPrice !== null) total += upgPrice;
      }
      total += getChipTotalInvestedValue(chipId, registry);
    }

    // Extra leaf sockets (2nd, 3rd) only when occupied by chips
    if (slot.kind === 'condition' || slot.kind === 'modifier') {
      for (let s = 1; s < occupiedCount; s++) {
        const sockPrice = getUnlockSocketPrice(slot.kind, s);
        if (sockPrice !== null) total += sockPrice;
      }
    }
  };

  addSlotCost(loadout.movementSlot);
  for (const cell of loadout.cells) {
    if (!isCellUsed(cell)) continue;
    addSlotCost(cell.conditionSlot);
    addSlotCost(cell.actionSlot);
    addSlotCost(cell.modifierSlot);
  }

  return total;
}
