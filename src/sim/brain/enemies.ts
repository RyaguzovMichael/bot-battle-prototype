import { clamp } from '../../types';
import { computeBrainLoadoutCost } from './economy';
import {
  ENEMY_ROSTER_DATA,
  type CompactEnemyBot,
  type EnemyStrengthBand,
} from './enemyRosterData';
import type {
  BrainCellConfig,
  BrainLoadout,
  ChipSlotConfig,
  EnemyLadderState,
} from './types';

export type { EnemyStrengthBand };

export const ENEMY_TIER_COUNT = 20;
export const ENEMY_BOTS_PER_STEP = 3;
export const ENEMY_STRENGTH_BANDS: readonly EnemyStrengthBand[] = ['weak', 'medium', 'strong'];
export const ENEMY_LADDER_STEP_COUNT = ENEMY_TIER_COUNT * ENEMY_STRENGTH_BANDS.length; // 60

export const TIER_FOR_GRADE_1 = 5;
export const TIER_FOR_GRADE_2 = 10;
export const TIER_FOR_GRADE_3 = 15;

export function getHighestReachedTier(ladder: EnemyLadderState): number {
  return stepIndexToTierAndBand(ladder.highestStepIndex).tier;
}

export function getMaxAllowedGradeForTier(tier: number): number {
  if (tier < TIER_FOR_GRADE_1) return 0;
  if (tier < TIER_FOR_GRADE_2) return 1;
  if (tier < TIER_FOR_GRADE_3) return 2;
  return 3;
}

export function getRequiredTierForGrade(grade: number): number {
  if (grade <= 0) return 1;
  if (grade === 1) return TIER_FOR_GRADE_1;
  if (grade === 2) return TIER_FOR_GRADE_2;
  return TIER_FOR_GRADE_3;
}

export const LADDER_WINDOW_SIZE = 5;
export const LADDER_PROMOTE_STREAK = 3;
export const LADDER_PROMOTE_WINS_IN_WINDOW = 4;
export const LADDER_DEMOTE_LOSSES_IN_WINDOW = 4;

export interface EnemyBotProfile {
  readonly id: string;
  readonly tier: number; // 1..20
  readonly targetCost: number;
  readonly cost: number;
  readonly strength: EnemyStrengthBand;
  readonly archetype: string;
  readonly stepIndex: number; // 0..59
  readonly variantIndex: number; // 0..2
  readonly loadout: BrainLoadout;
}

export interface LadderRoundUpdateResult {
  readonly changed: boolean;
  readonly promoted: boolean;
  readonly demoted: boolean;
  readonly prevStepIndex: number;
  readonly nextStepIndex: number;
  readonly profile: EnemyBotProfile;
}

function hydrateSlot(
  id: string,
  kind: ChipSlotConfig['kind'],
  chipIds: readonly (string | null)[],
  grades: readonly number[],
  operator?: 'AND' | 'OR',
): ChipSlotConfig {
  const safeChips = chipIds.map((c) => (typeof c === 'string' && c.length > 0 ? c : null));
  const safeGrades = safeChips.map((_, i) => Math.max(0, Math.floor(grades[i] ?? 0)));
  const maxGrade = safeGrades.reduce((m, g) => Math.max(m, g), 0);
  const slot: ChipSlotConfig = {
    id,
    kind,
    grade: maxGrade,
    chipIds: safeChips,
    socketGrades: safeGrades,
  };
  if (kind === 'condition') {
    slot.operator = operator ?? 'AND';
  }
  return slot;
}

export function hydrateEnemyLoadout(compact: CompactEnemyBot): BrainLoadout {
  const movementSlot = hydrateSlot(
    'movement',
    'movement',
    [compact.mv[0]],
    [compact.mv[1]],
  );

  const cells: BrainCellConfig[] = compact.cells.map((raw, idx) => {
    const [condChips, condGrades, condOp, actChip, actGrade, modChips, modGrades] = raw;
    const cellId = `cell-${idx + 1}`;
    const conditionSlot = hydrateSlot(
      `${cellId}:condition`,
      'condition',
      condChips,
      condGrades,
      condOp === '|' ? 'OR' : 'AND',
    );
    const actionSlot = hydrateSlot(
      `${cellId}:action`,
      'action',
      [actChip],
      [actGrade],
    );
    const modifierSlot = hydrateSlot(
      `${cellId}:modifier`,
      'modifier',
      modChips,
      modGrades,
    );
    return {
      id: cellId,
      kind: 'cell',
      grade: Math.max(conditionSlot.grade, actionSlot.grade, modifierSlot.grade),
      conditionSlot,
      actionSlot,
      modifierSlot,
      baseChance: 0.8,
    };
  });

  return { movementSlot, cells };
}

function bandToOffset(strength: EnemyStrengthBand): number {
  return strength === 'weak' ? 0 : strength === 'medium' ? 1 : 2;
}

export function stepIndexToTierAndBand(stepIndex: number): {
  tier: number;
  strength: EnemyStrengthBand;
} {
  const safe = clamp(Math.floor(stepIndex), 0, ENEMY_LADDER_STEP_COUNT - 1);
  const tier = Math.floor(safe / ENEMY_STRENGTH_BANDS.length) + 1;
  const strength = ENEMY_STRENGTH_BANDS[safe % ENEMY_STRENGTH_BANDS.length];
  return { tier, strength };
}

// Group roster bots by stepIndex (0..59)
const BOTS_BY_STEP: EnemyBotProfile[][] = Array.from(
  { length: ENEMY_LADDER_STEP_COUNT },
  () => [],
);

for (const raw of ENEMY_ROSTER_DATA) {
  const stepIndex = (raw.tier - 1) * ENEMY_STRENGTH_BANDS.length + bandToOffset(raw.strength);
  if (stepIndex < 0 || stepIndex >= ENEMY_LADDER_STEP_COUNT) continue;
  const bucket = BOTS_BY_STEP[stepIndex];
  const variantIndex = bucket.length;
  const loadout = hydrateEnemyLoadout(raw);
  bucket.push({
    id: raw.id,
    tier: raw.tier,
    targetCost: raw.targetCost,
    cost: computeBrainLoadoutCost(loadout),
    strength: raw.strength,
    archetype: raw.archetype,
    stepIndex,
    variantIndex,
    loadout,
  });
}

export const ALL_ENEMY_BOTS: readonly EnemyBotProfile[] = BOTS_BY_STEP.flat();

export interface EnemyTierCostSummary {
  readonly tier: number;
  readonly targetCost: number;
  readonly minCost: number;
  readonly maxCost: number;
}

export const ENEMY_TIER_SUMMARIES: readonly EnemyTierCostSummary[] = Array.from(
  { length: ENEMY_TIER_COUNT },
  (_, i) => {
    const tier = i + 1;
    const bots = ALL_ENEMY_BOTS.filter((b) => b.tier === tier);
    const costs = bots.map((b) => b.cost);
    return {
      tier,
      targetCost: bots[0]?.targetCost ?? 240,
      minCost: costs.length > 0 ? Math.min(...costs) : 240,
      maxCost: costs.length > 0 ? Math.max(...costs) : 240,
    };
  },
);

export function getEnemyTierSummary(tier: number): EnemyTierCostSummary {
  const idx = clamp(Math.floor(tier) - 1, 0, ENEMY_TIER_SUMMARIES.length - 1);
  return ENEMY_TIER_SUMMARIES[idx];
}

function shuffleArray(arr: number[], rng: () => number): number[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Builds a shuffled pool of all bot variant indices [0..bucketSize-1].
 * When `avoidFirst` is provided and `bucketSize > 1`, guarantees the first
 * drawn variant is different from `avoidFirst` so consecutive wins never
 * produce the same opponent back-to-back across a pool refill.
 */
function buildShuffledVariantPool(
  bucketSize: number,
  avoidFirst?: number,
  rng: () => number = Math.random,
): number[] {
  const pool = Array.from({ length: Math.max(0, bucketSize) }, (_, i) => i);
  shuffleArray(pool, rng);
  if (avoidFirst !== undefined && pool.length > 1 && pool[0] === avoidFirst) {
    const swapIdx = 1 + Math.floor(rng() * (pool.length - 1));
    const tmp = pool[0];
    pool[0] = pool[swapIdx];
    pool[swapIdx] = tmp;
  }
  return pool;
}

function resetStepVariantPool(
  ladder: EnemyLadderState,
  rng: () => number = Math.random,
): void {
  const bucketSize = Math.max(1, getEnemyBotsForStep(ladder.stepIndex).length);
  const pool = buildShuffledVariantPool(bucketSize, undefined, rng);
  ladder.botVariantIndex = pool.shift() ?? 0;
  ladder.variantPool = pool;
}

export function createDefaultEnemyLadderState(
  rng: () => number = Math.random,
): EnemyLadderState {
  const bucketSize = Math.max(1, BOTS_BY_STEP[0]?.length ?? ENEMY_BOTS_PER_STEP);
  const pool = buildShuffledVariantPool(bucketSize, undefined, rng);
  const botVariantIndex = pool.shift() ?? 0;
  return {
    stepIndex: 0,
    highestStepIndex: 0,
    botVariantIndex,
    variantPool: pool,
    recentResults: [],
  };
}

export function sanitizeEnemyLadderState(raw: unknown): EnemyLadderState {
  const defaults = createDefaultEnemyLadderState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaults;
  const obj = raw as Record<string, unknown>;
  const stepIndex =
    typeof obj.stepIndex === 'number' && Number.isFinite(obj.stepIndex)
      ? clamp(Math.floor(obj.stepIndex), 0, ENEMY_LADDER_STEP_COUNT - 1)
      : defaults.stepIndex;
  const rawHighest =
    typeof obj.highestStepIndex === 'number' && Number.isFinite(obj.highestStepIndex)
      ? clamp(Math.floor(obj.highestStepIndex), 0, ENEMY_LADDER_STEP_COUNT - 1)
      : stepIndex;
  const highestStepIndex = Math.max(stepIndex, rawHighest);
  const bucketSize = Math.max(1, BOTS_BY_STEP[stepIndex]?.length ?? ENEMY_BOTS_PER_STEP);
  const botVariantIndex =
    typeof obj.botVariantIndex === 'number' && Number.isFinite(obj.botVariantIndex)
      ? clamp(Math.floor(obj.botVariantIndex), 0, bucketSize - 1)
      : 0;
  let variantPool: number[];
  if (Array.isArray(obj.variantPool)) {
    const seen = new Set<number>();
    variantPool = [];
    for (const item of obj.variantPool) {
      if (typeof item === 'number' && Number.isFinite(item)) {
        const idx = Math.floor(item);
        if (idx >= 0 && idx < bucketSize && idx !== botVariantIndex && !seen.has(idx)) {
          seen.add(idx);
          variantPool.push(idx);
        }
      }
    }
  } else {
    // Legacy saves without variantPool: populate remaining bots for the current step
    const others = Array.from({ length: bucketSize }, (_, i) => i).filter(
      (i) => i !== botVariantIndex,
    );
    variantPool = shuffleArray(others, Math.random);
  }
  const recentResults: ('W' | 'L')[] = [];
  if (Array.isArray(obj.recentResults)) {
    for (const item of obj.recentResults) {
      if (item === 'W' || item === 'L') {
        recentResults.push(item);
      }
    }
  }
  return {
    stepIndex,
    highestStepIndex,
    botVariantIndex,
    variantPool,
    recentResults: recentResults.slice(-LADDER_WINDOW_SIZE),
  };
}

export function getEnemyBotsForStep(stepIndex: number): readonly EnemyBotProfile[] {
  const safe = clamp(Math.floor(stepIndex), 0, ENEMY_LADDER_STEP_COUNT - 1);
  return BOTS_BY_STEP[safe];
}

export function getEnemyProfileForLadder(ladder: EnemyLadderState): EnemyBotProfile {
  const bucket = getEnemyBotsForStep(ladder.stepIndex);
  const idx = clamp(Math.floor(ladder.botVariantIndex), 0, Math.max(0, bucket.length - 1));
  return bucket[idx] ?? ALL_ENEMY_BOTS[0];
}

/**
 * Draws the next bot variant from the current step's shuffle-bag pool
 * (refilling and shuffling without immediate repeat when exhausted).
 */
export function rotateEnemyVariantInCurrentStep(
  ladder: EnemyLadderState,
  rng: () => number = Math.random,
): EnemyBotProfile {
  const bucket = getEnemyBotsForStep(ladder.stepIndex);
  if (bucket.length <= 1) {
    ladder.botVariantIndex = 0;
    ladder.variantPool = [];
    return getEnemyProfileForLadder(ladder);
  }

  if (!Array.isArray(ladder.variantPool)) {
    ladder.variantPool = [];
  }

  // Drop any stale/out-of-range indices defensively
  ladder.variantPool = ladder.variantPool.filter(
    (idx) => Number.isInteger(idx) && idx >= 0 && idx < bucket.length,
  );

  if (ladder.variantPool.length === 0) {
    ladder.variantPool = buildShuffledVariantPool(bucket.length, ladder.botVariantIndex, rng);
  }

  ladder.botVariantIndex = ladder.variantPool.shift()!;
  return getEnemyProfileForLadder(ladder);
}

/**
 * Updates the adaptive enemy ladder after a normal (non-God-Mode) round finishes.
 * - Promotes when the player achieves 3 consecutive wins OR >= 4 wins in the last 5 rounds.
 * - Gently demotes by 1 band within the current tier when the player suffers >= 4 losses in the last 5 rounds
 *   (never drops to a lower tier; each tier's weak band acts as a floor).
 * - On win, draws the next unplayed opponent from the step's shuffle-bag pool (refilling when empty without back-to-back repeats).
 * - On loss, keeps the same opponent for a rematch.
 */
export function recordLadderRoundResult(
  ladder: EnemyLadderState,
  winner: 'blue' | 'red' | 'draw',
  inGodMode: boolean,
  rng: () => number = Math.random,
): LadderRoundUpdateResult {
  const prevStepIndex = ladder.stepIndex;

  if (inGodMode || winner === 'draw') {
    return {
      changed: false,
      promoted: false,
      demoted: false,
      prevStepIndex,
      nextStepIndex: ladder.stepIndex,
      profile: getEnemyProfileForLadder(ladder),
    };
  }

  const outcome: 'W' | 'L' = winner === 'blue' ? 'W' : 'L';
  ladder.recentResults.push(outcome);
  if (ladder.recentResults.length > LADDER_WINDOW_SIZE) {
    ladder.recentResults.splice(0, ladder.recentResults.length - LADDER_WINDOW_SIZE);
  }

  const recent = ladder.recentResults;
  const winsInWindow = recent.filter((r) => r === 'W').length;
  const lossesInWindow = recent.length - winsInWindow;
  const hasWinStreak =
    recent.length >= LADDER_PROMOTE_STREAK &&
    recent.slice(-LADDER_PROMOTE_STREAK).every((r) => r === 'W');

  const tierFloorStep =
    Math.floor(ladder.stepIndex / ENEMY_STRENGTH_BANDS.length) * ENEMY_STRENGTH_BANDS.length;

  let promoted = false;
  let demoted = false;

  if (
    ladder.stepIndex < ENEMY_LADDER_STEP_COUNT - 1 &&
    (hasWinStreak || (recent.length >= LADDER_WINDOW_SIZE && winsInWindow >= LADDER_PROMOTE_WINS_IN_WINDOW))
  ) {
    ladder.stepIndex += 1;
    ladder.highestStepIndex = Math.max(ladder.highestStepIndex, ladder.stepIndex);
    resetStepVariantPool(ladder, rng);
    ladder.recentResults = [];
    promoted = true;
  } else if (
    ladder.stepIndex > tierFloorStep &&
    recent.length >= LADDER_WINDOW_SIZE &&
    lossesInWindow >= LADDER_DEMOTE_LOSSES_IN_WINDOW
  ) {
    ladder.stepIndex -= 1;
    resetStepVariantPool(ladder, rng);
    ladder.recentResults = [];
    demoted = true;
  } else if (outcome === 'W') {
    rotateEnemyVariantInCurrentStep(ladder, rng);
  }

  return {
    changed: true,
    promoted,
    demoted,
    prevStepIndex,
    nextStepIndex: ladder.stepIndex,
    profile: getEnemyProfileForLadder(ladder),
  };
}
