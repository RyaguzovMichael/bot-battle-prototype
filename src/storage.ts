import { MAX_ENERGY, clamp } from './types';

export const GAME_DATA_STORAGE_KEY = 'game_data';
export const CURRENT_SAVE_VERSION = 1;

export interface GameSaveData {
  energy: number;
  [key: string]: unknown;
}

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
  // Example for future v2:
  // 1: (data) => ({ ...data, newField: defaultValue }),
};

export function createDefaultGameData(): GameSaveData {
  return {
    energy: MAX_ENERGY,
  };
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

function sanitizeGameData(raw: Record<string, unknown>): GameSaveData {
  const defaults = createDefaultGameData();
  const energy =
    typeof raw.energy === 'number' && Number.isFinite(raw.energy)
      ? clamp(raw.energy, 0, MAX_ENERGY)
      : defaults.energy;

  return {
    ...raw,
    energy,
  };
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
): GameSaveData {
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
  data: GameSaveData,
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
