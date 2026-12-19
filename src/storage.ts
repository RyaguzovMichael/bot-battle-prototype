import { ECONOMY_CONFIG, MAX_ENERGY } from './config';
import {
  STARTER_CHIP_IDS,
  STARTER_UNLOCKED_CHIP_IDS,
  createDefaultOnboardingState,
  createDefaultPlayerState,
  createUnlockedOnboardingState,
  sanitizePlayerState,
} from './sim/brain/loadout';
import { createDefaultEnemyLadderState } from './sim/brain/enemies';
import { getPromotedLegacyChipRemap } from './sim/brain/onboarding';
import { AchievementId, ChipId, type PlayerState } from './sim/brain/types';
import { clamp } from './types';

export type { PlayerState };
export type GameSaveData = PlayerState;

export const GAME_DATA_STORAGE_KEY = 'game_data';
export const CURRENT_SAVE_VERSION = 10;
export const AUTO_SAVE_INTERVAL_MS = 5000;

export interface StoredGameData {
  ver: number;
  data: Record<string, unknown>;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type MigrationFn = (
  data: Record<string, unknown>,
) => Record<string, unknown>;

/**
 * IMPORTANT FOR FUTURE SCHEMA CHANGES:
 * Whenever CURRENT_SAVE_VERSION is incremented, you MUST write and register
 * migration functions for ALL previous versions in MIGRATIONS below
 * (keyed by the source version: `1` migrates v1 -> v2, `2` migrates v2 -> v3, etc.).
 *
 * On site load, if the stored `ver` is older than CURRENT_SAVE_VERSION,
 * loadGameData() automatically executes the migration chain step-by-step
 * (`ver` -> `ver + 1` -> ... -> CURRENT_SAVE_VERSION) and writes the upgraded
 * payload back to localStorage.
 */
export const MIGRATIONS: Record<number, MigrationFn> = {
  // v1 -> v2: initialize modular brain, inventory, achievements, and refill energy to MAX_ENERGY
  1: (data) => {
    const defaults = createDefaultPlayerState();
    return {
      ...data,
      energy: MAX_ENERGY,
      brain: defaults.brain,
      inventory: defaults.inventory,
      unlockedChipIds: defaults.unlockedChipIds,
      completedAchievements: defaults.completedAchievements,
    };
  },
  // v2 -> v3: initialize credits balance for economy while keeping existing loadout and progress
  2: (data) => ({
    ...data,
    credits:
      typeof data.credits === 'number' && Number.isFinite(data.credits)
        ? Math.max(0, Math.floor(data.credits))
        : ECONOMY_CONFIG.startingCredits,
  }),
  // v3 -> v4: initialize player unlock stats and remap legacy G1 IDs for Tier-1 God Mode chips
  3: (data) => {
    const legacyRemap: Record<string, string> = {
      [`${ChipId.CondGodReady}_g1`]: ChipId.CondGodReady,
      [`${ChipId.ActGodMode}_g1`]: ChipId.ActGodMode,
    };
    const remapChipId = (id: unknown): unknown =>
      typeof id === 'string' && Object.prototype.hasOwnProperty.call(legacyRemap, id)
        ? legacyRemap[id]
        : id;

    let inventory = data.inventory;
    if (inventory && typeof inventory === 'object' && !Array.isArray(inventory)) {
      const nextInv: Record<string, number> = {};
      for (const [chipId, rawCount] of Object.entries(inventory as Record<string, unknown>)) {
        if (typeof rawCount !== 'number' || !Number.isFinite(rawCount) || rawCount <= 0) {
          continue;
        }
        const mappedId = String(remapChipId(chipId));
        nextInv[mappedId] = (nextInv[mappedId] ?? 0) + Math.floor(rawCount);
      }
      inventory = nextInv;
    }

    let brain = data.brain;
    if (brain && typeof brain === 'object' && !Array.isArray(brain)) {
      const rawBrain = brain as Record<string, unknown>;
      const remapSlot = (slot: unknown): unknown => {
        if (!slot || typeof slot !== 'object' || Array.isArray(slot)) return slot;
        const s = slot as Record<string, unknown>;
        return {
          ...s,
          chipIds: Array.isArray(s.chipIds) ? s.chipIds.map(remapChipId) : s.chipIds,
        };
      };
      brain = {
        ...rawBrain,
        movementSlot: remapSlot(rawBrain.movementSlot),
        cells: Array.isArray(rawBrain.cells)
          ? rawBrain.cells.map((cell) => {
              if (!cell || typeof cell !== 'object' || Array.isArray(cell)) return cell;
              const c = cell as Record<string, unknown>;
              return {
                ...c,
                conditionSlot: remapSlot(c.conditionSlot),
                actionSlot: remapSlot(c.actionSlot),
                modifierSlot: remapSlot(c.modifierSlot),
              };
            })
          : rawBrain.cells,
      };
    }

    const completed = Array.isArray(data.completedAchievements)
      ? data.completedAchievements
      : [];
    const hasFirstGodMode = completed.includes(AchievementId.FirstGodModeUsed);
    const rawStats =
      data.stats && typeof data.stats === 'object' && !Array.isArray(data.stats)
        ? (data.stats as Record<string, unknown>)
        : {};
    const existingActivations =
      typeof rawStats.godModeActivations === 'number' &&
      Number.isFinite(rawStats.godModeActivations)
        ? Math.max(0, Math.floor(rawStats.godModeActivations))
        : 0;
    const existingKills =
      typeof rawStats.godModeKills === 'number' && Number.isFinite(rawStats.godModeKills)
        ? Math.max(0, Math.floor(rawStats.godModeKills))
        : 0;

    return {
      ...data,
      inventory,
      brain,
      stats: {
        godModeActivations: Math.max(existingActivations, hasFirstGodMode ? 1 : 0),
        godModeKills: existingKills,
      },
    };
  },
  // v4 -> v5: unlock the standalone cond_enemy_not_blocking condition chip in Shop
  4: (data) => {
    const unlocked = Array.isArray(data.unlockedChipIds) ? [...data.unlockedChipIds] : [];
    if (!unlocked.includes(ChipId.CondEnemyNotBlocking)) {
      unlocked.push(ChipId.CondEnemyNotBlocking);
    }
    return {
      ...data,
      unlockedChipIds: unlocked,
    };
  },
  // v5 -> v6: initialize independent per-socket grades (`socketGrades`) on every brain slot
  5: (data) => {
    const addSocketGrades = (slot: unknown): unknown => {
      if (!slot || typeof slot !== 'object' || Array.isArray(slot)) return slot;
      const s = slot as Record<string, unknown>;
      const grade =
        typeof s.grade === 'number' && Number.isFinite(s.grade)
          ? Math.max(0, Math.floor(s.grade))
          : 0;
      const count = Array.isArray(s.chipIds) ? Math.max(1, s.chipIds.length) : 1;
      const socketGrades = Array.isArray(s.socketGrades)
        ? s.socketGrades
        : new Array<number>(count).fill(grade);
      return { ...s, socketGrades };
    };

    let brain = data.brain;
    if (brain && typeof brain === 'object' && !Array.isArray(brain)) {
      const rawBrain = brain as Record<string, unknown>;
      brain = {
        ...rawBrain,
        movementSlot: addSocketGrades(rawBrain.movementSlot),
        cells: Array.isArray(rawBrain.cells)
          ? rawBrain.cells.map((cell) => {
              if (!cell || typeof cell !== 'object' || Array.isArray(cell)) return cell;
              const c = cell as Record<string, unknown>;
              return {
                ...c,
                conditionSlot: addSocketGrades(c.conditionSlot),
                actionSlot: addSocketGrades(c.actionSlot),
                modifierSlot: addSocketGrades(c.modifierSlot),
              };
            })
          : rawBrain.cells,
      };
    }

    return {
      ...data,
      brain,
    };
  },
  // v6 -> v7: unlock the 16 newly added movement/condition/action/modifier chips in Shop
  6: (data) => {
    const unlocked = Array.isArray(data.unlockedChipIds) ? [...data.unlockedChipIds] : [];
    for (const chipId of STARTER_UNLOCKED_CHIP_IDS) {
      if (!unlocked.includes(chipId)) {
        unlocked.push(chipId);
      }
    }
    return {
      ...data,
      unlockedChipIds: unlocked,
    };
  },
  // v7 -> v8: remap promoted G1/G2 base chip IDs, gate non-starter chips behind achievements,
  // initialize expanded stats, and infer onboarding state for veteran vs untouched saves
  7: (data) => {
    const remap = getPromotedLegacyChipRemap();
    const remapChipId = (id: unknown): unknown =>
      typeof id === 'string' && Object.prototype.hasOwnProperty.call(remap, id)
        ? remap[id]
        : id;

    let inventory: Record<string, number> = {};
    if (data.inventory && typeof data.inventory === 'object' && !Array.isArray(data.inventory)) {
      for (const [chipId, rawCount] of Object.entries(data.inventory as Record<string, unknown>)) {
        if (typeof rawCount !== 'number' || !Number.isFinite(rawCount) || rawCount <= 0) {
          continue;
        }
        const mappedId = String(remapChipId(chipId));
        inventory[mappedId] = (inventory[mappedId] ?? 0) + Math.floor(rawCount);
      }
    }

    let brain = data.brain;
    if (brain && typeof brain === 'object' && !Array.isArray(brain)) {
      const rawBrain = brain as Record<string, unknown>;
      const remapSlot = (slot: unknown): unknown => {
        if (!slot || typeof slot !== 'object' || Array.isArray(slot)) return slot;
        const s = slot as Record<string, unknown>;
        return {
          ...s,
          chipIds: Array.isArray(s.chipIds) ? s.chipIds.map(remapChipId) : s.chipIds,
        };
      };
      brain = {
        ...rawBrain,
        movementSlot: remapSlot(rawBrain.movementSlot),
        cells: Array.isArray(rawBrain.cells)
          ? rawBrain.cells.map((cell) => {
              if (!cell || typeof cell !== 'object' || Array.isArray(cell)) return cell;
              const c = cell as Record<string, unknown>;
              return {
                ...c,
                conditionSlot: remapSlot(c.conditionSlot),
                actionSlot: remapSlot(c.actionSlot),
                modifierSlot: remapSlot(c.modifierSlot),
              };
            })
          : rawBrain.cells,
      };
    }

    const completed = Array.isArray(data.completedAchievements)
      ? (data.completedAchievements.filter((id): id is string => typeof id === 'string'))
      : [];

    const unlockedSet = new Set<string>(STARTER_UNLOCKED_CHIP_IDS);
    for (const invId of Object.keys(inventory)) {
      unlockedSet.add(invId.replace(/_g[1-9]\d*$/, ''));
    }
    if (completed.includes(AchievementId.FirstGodModeUsed)) {
      unlockedSet.add(ChipId.ModEnergySiphon);
    }
    if (completed.includes(AchievementId.GodModeActivations5)) {
      unlockedSet.add(ChipId.CondGodReady);
    }
    if (completed.includes(AchievementId.GodModeKills50)) {
      unlockedSet.add(ChipId.ActGodMode);
    }

    const rawStats =
      data.stats && typeof data.stats === 'object' && !Array.isArray(data.stats)
        ? (data.stats as Record<string, unknown>)
        : {};
    const numStat = (k: string): number =>
      typeof rawStats[k] === 'number' && Number.isFinite(rawStats[k])
        ? Math.max(0, Math.floor(rawStats[k] as number))
        : 0;
    const stats = {
      godModeActivations: numStat('godModeActivations'),
      godModeKills: numStat('godModeKills'),
      totalKills: numStat('totalKills'),
      ringOuts: numStat('ringOuts'),
      koKills: numStat('koKills'),
      jabHits: numStat('jabHits'),
      pushHits: numStat('pushHits'),
      stunHits: numStat('stunHits'),
      parries: numStat('parries'),
      dashes: numStat('dashes'),
      lowHpWins: numStat('lowHpWins'),
      slotsUpgraded: numStat('slotsUpgraded'),
      chipsBought: numStat('chipsBought'),
    };

    const credits =
      typeof data.credits === 'number' && Number.isFinite(data.credits)
        ? Math.max(0, Math.floor(data.credits))
        : 0;
    const starterSet = new Set<string>(STARTER_CHIP_IDS);
    const hasExtraChips = Object.entries(inventory).some(
      ([id, count]) => !starterSet.has(id) || count > 1,
    );
    const isVeteranSave =
      credits > 0 ||
      stats.godModeActivations > 0 ||
      completed.includes(AchievementId.FirstGodModeUsed) ||
      hasExtraChips;

    const onboarding = isVeteranSave
      ? createUnlockedOnboardingState()
      : createDefaultOnboardingState();

    return {
      ...data,
      inventory,
      brain,
      unlockedChipIds: [...unlockedSet],
      stats,
      onboarding,
    };
  },
  // v8 -> v9: initialize adaptive 20-tier enemy ladder state
  8: (data) => ({
    ...data,
    enemyLadder: createDefaultEnemyLadderState(),
  }),
  // v9 -> v10: initialize roundWins/roundLosses, enemyInspectUnlocked, ladderPanelUnlocked, highestStepIndex
  9: (data) => {
    const rawStats =
      data.stats && typeof data.stats === 'object' && !Array.isArray(data.stats)
        ? (data.stats as Record<string, unknown>)
        : {};
    const rawOnboarding =
      data.onboarding && typeof data.onboarding === 'object' && !Array.isArray(data.onboarding)
        ? (data.onboarding as Record<string, unknown>)
        : {};
    const rawLadder =
      data.enemyLadder && typeof data.enemyLadder === 'object' && !Array.isArray(data.enemyLadder)
        ? (data.enemyLadder as Record<string, unknown>)
        : {};
    const stepIndex =
      typeof rawLadder.stepIndex === 'number' && Number.isFinite(rawLadder.stepIndex)
        ? Math.max(0, Math.floor(rawLadder.stepIndex))
        : 0;
    return {
      ...data,
      stats: {
        ...rawStats,
        roundWins: typeof rawStats.roundWins === 'number' ? rawStats.roundWins : 0,
        roundLosses: typeof rawStats.roundLosses === 'number' ? rawStats.roundLosses : 0,
      },
      onboarding: {
        ...rawOnboarding,
        enemyInspectUnlocked: Boolean(rawOnboarding.enemyInspectUnlocked),
        ladderPanelUnlocked: Boolean(rawOnboarding.ladderPanelUnlocked),
        ladderAttentionPending: Boolean(rawOnboarding.ladderAttentionPending),
      },
      enemyLadder: {
        ...rawLadder,
        highestStepIndex:
          typeof rawLadder.highestStepIndex === 'number'
            ? Math.max(stepIndex, Math.floor(rawLadder.highestStepIndex))
            : stepIndex,
      },
    };
  },
};

export function createDefaultGameData(): PlayerState {
  return createDefaultPlayerState();
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore restricted storage environments (e.g. private mode / sandboxed iframe)
  }
  return null;
}

function sanitizeGameData(raw: Record<string, unknown>): PlayerState {
  return sanitizePlayerState(raw);
}

export function migrateGameData(
  stored: StoredGameData,
  targetVersion = CURRENT_SAVE_VERSION,
  migrations: Record<number, MigrationFn> = MIGRATIONS,
): { data: Record<string, unknown>; ver: number; migrated: boolean } {
  let ver = stored.ver;
  let data: Record<string, unknown> = { ...stored.data };
  let migrated = false;

  while (ver < targetVersion) {
    const migrateStep = migrations[ver];
    if (!migrateStep) {
      throw new Error(`Missing game_data migration from version ${ver} to ${ver + 1}`);
    }
    data = migrateStep(data);
    ver += 1;
    migrated = true;
  }

  return { data, ver, migrated };
}

export function loadGameData(
  storage: StorageLike | null = getDefaultStorage(),
  targetVersion = CURRENT_SAVE_VERSION,
  migrations: Record<number, MigrationFn> = MIGRATIONS,
): PlayerState {
  if (!storage) return createDefaultGameData();

  try {
    const rawText = storage.getItem(GAME_DATA_STORAGE_KEY);
    if (!rawText) return createDefaultGameData();

    const parsed: unknown = JSON.parse(rawText);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof (parsed as { ver?: unknown }).ver !== 'number' ||
      !Number.isInteger((parsed as { ver: number }).ver) ||
      (parsed as { ver: number }).ver < 1 ||
      !(parsed as { data?: unknown }).data ||
      typeof (parsed as { data?: unknown }).data !== 'object' ||
      Array.isArray((parsed as { data?: unknown }).data)
    ) {
      return createDefaultGameData();
    }

    const stored = parsed as StoredGameData;
    if (stored.ver > targetVersion) {
      // Stored data comes from a newer schema version; read known fields safely without overwriting
      return sanitizeGameData(stored.data);
    }

    const result = migrateGameData(stored, targetVersion, migrations);
    const sanitized = sanitizeGameData(result.data);

    if (result.migrated) {
      saveGameData(sanitized, storage, targetVersion);
    }

    return sanitized;
  } catch {
    return createDefaultGameData();
  }
}

export function saveGameData(
  data: PlayerState,
  storage: StorageLike | null = getDefaultStorage(),
  version = CURRENT_SAVE_VERSION,
): void {
  if (!storage) return;

  try {
    const payload: StoredGameData = {
      ver: version,
      data: sanitizeGameData(data),
    };
    storage.setItem(GAME_DATA_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or access errors
  }
}

export function resetGameData(
  storage: StorageLike | null = getDefaultStorage(),
  version = CURRENT_SAVE_VERSION,
): PlayerState {
  const fresh = createDefaultGameData();
  saveGameData(fresh, storage, version);
  return fresh;
}

export interface AsyncSaveScheduler {
  scheduleDelayed(callback: () => void, delayMs: number): unknown;
  cancelDelayed(handle: unknown): void;
  scheduleAsync(callback: () => void): unknown;
  cancelAsync(handle: unknown): void;
}

export interface GameDataSaverOptions {
  storage?: StorageLike | null;
  version?: number;
  intervalMs?: number;
  scheduler?: AsyncSaveScheduler;
}

type IdleGlobal = typeof globalThis & {
  requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
};

function createDefaultSaveScheduler(): AsyncSaveScheduler {
  const g = globalThis as IdleGlobal;
  const hasIdle =
    typeof g.requestIdleCallback === 'function' &&
    typeof g.cancelIdleCallback === 'function';

  return {
    scheduleDelayed: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
    cancelDelayed: (handle) =>
      globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
    scheduleAsync: (callback) =>
      hasIdle
        ? g.requestIdleCallback!(callback, { timeout: 250 })
        : globalThis.setTimeout(callback, 0),
    cancelAsync: (handle) => {
      if (hasIdle) {
        g.cancelIdleCallback!(handle as number);
      } else {
        globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>);
      }
    },
  };
}

/**
 * Coordinates asynchronous, throttled persistence to localStorage:
 * - Periodic dirty writes run asynchronously at most once every `intervalMs` (default 5s).
 * - Immediate writes (Brain / Inventory / Shop mutations) cancel the periodic timer and
 *   coalesce into a single asynchronous write off the current frame/event handler.
 * - `flushSync()` writes synchronously only when dirty (for `pagehide` / `visibilitychange`).
 */
export class GameDataSaver {
  private readonly getData: () => PlayerState;
  private readonly storage: StorageLike | null;
  private readonly version: number;
  private readonly intervalMs: number;
  private readonly scheduler: AsyncSaveScheduler;

  private dirty = false;
  private delayHandle: unknown = null;
  private asyncHandle: unknown = null;

  constructor(getData: () => PlayerState, options: GameDataSaverOptions = {}) {
    this.getData = getData;
    this.storage = options.storage !== undefined ? options.storage : getDefaultStorage();
    this.version = options.version ?? CURRENT_SAVE_VERSION;
    this.intervalMs = options.intervalMs ?? AUTO_SAVE_INTERVAL_MS;
    this.scheduler = options.scheduler ?? createDefaultSaveScheduler();
  }

  isDirty(): boolean {
    return this.dirty;
  }

  markDirty(): void {
    this.dirty = true;
    if (this.asyncHandle !== null || this.delayHandle !== null) {
      return;
    }
    this.delayHandle = this.scheduler.scheduleDelayed(() => {
      this.delayHandle = null;
      if (this.dirty) {
        this.enqueueAsyncWrite();
      }
    }, this.intervalMs);
  }

  scheduleImmediate(): void {
    this.dirty = true;
    if (this.delayHandle !== null) {
      this.scheduler.cancelDelayed(this.delayHandle);
      this.delayHandle = null;
    }
    this.enqueueAsyncWrite();
  }

  flushSync(): void {
    if (!this.dirty) return;
    this.cancelPending();
    this.dirty = false;
    this.writeNow();
  }

  cancelPending(): void {
    if (this.delayHandle !== null) {
      this.scheduler.cancelDelayed(this.delayHandle);
      this.delayHandle = null;
    }
    if (this.asyncHandle !== null) {
      this.scheduler.cancelAsync(this.asyncHandle);
      this.asyncHandle = null;
    }
  }

  resetDirty(): void {
    this.cancelPending();
    this.dirty = false;
  }

  private enqueueAsyncWrite(): void {
    if (this.asyncHandle !== null) return;
    this.asyncHandle = this.scheduler.scheduleAsync(() => {
      this.asyncHandle = null;
      if (!this.dirty) return;
      this.dirty = false;
      this.writeNow();
    });
  }

  private writeNow(): void {
    if (!this.storage) return;
    try {
      const data = this.getData();
      const payload: StoredGameData = {
        ver: this.version,
        data: {
          ...data,
          energy: clamp(data.energy, 0, MAX_ENERGY),
          credits: Math.max(0, Math.floor(data.credits)),
        },
      };
      this.storage.setItem(GAME_DATA_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota or access errors
    }
  }
}
