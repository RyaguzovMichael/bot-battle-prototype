import { ECONOMY_CONFIG, MAX_ENERGY } from './config';
import { createDefaultPlayerState, sanitizePlayerState } from './sim/brain/loadout';
import type { PlayerState } from './sim/brain/types';
import { clamp } from './types';

export type { PlayerState };
export type GameSaveData = PlayerState;

export const GAME_DATA_STORAGE_KEY = 'game_data';
export const CURRENT_SAVE_VERSION = 3;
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
