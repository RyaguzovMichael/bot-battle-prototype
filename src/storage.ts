import { ECONOMY_CONFIG, MAX_ENERGY } from './config';
import { createDefaultPlayerState, sanitizePlayerState } from './sim/brain/loadout';
import type { PlayerState } from './sim/brain/types';

export type { PlayerState };
export type GameSaveData = PlayerState;

export const GAME_DATA_STORAGE_KEY = 'game_data';
export const CURRENT_SAVE_VERSION = 3;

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
