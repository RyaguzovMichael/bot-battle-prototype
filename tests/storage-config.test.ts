import assert from 'node:assert/strict';
import test from 'node:test';

import { parseYaml } from '../scripts/yamlParser.mjs';
import {
  ABILITY_SPECS,
  AI_CONFIG,
  ARENA_RADIUS,
  BLOCK_FACING_COS,
  EDGE_DANGER_THRESHOLD,
  EDGE_DANGER_WIDTH,
  GOD_ABILITY_SPECS,
  HP_BLOCKS,
  HP_PER_BLOCK,
  MAX_ENERGY,
  MAX_HP,
  PALETTE,
  SCENE_CONFIG,
} from '../src/config';
import { getEffectiveAbilitySpec } from '../src/types';
import {
  CURRENT_SAVE_VERSION,
  GAME_DATA_STORAGE_KEY,
  StorageLike,
  loadGameData,
  saveGameData,
} from '../src/storage';

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem(key: string): string | null {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      store.set(key, value);
    },
  };
}

test('saveGameData persists versioned game_data payload and loadGameData restores energy', () => {
  const storage = createMemoryStorage();
  saveGameData({ energy: 42.5 }, storage);

  const raw = storage.getItem(GAME_DATA_STORAGE_KEY);
  assert.ok(raw);
  const parsed = JSON.parse(raw);
  assert.equal(parsed.ver, CURRENT_SAVE_VERSION);
  assert.equal(parsed.data.energy, 42.5);

  const loaded = loadGameData(storage);
  assert.equal(loaded.energy, 42.5);
});

test('loadGameData falls back to MAX_ENERGY when storage is empty or corrupted', () => {
  const emptyStorage = createMemoryStorage();
  assert.equal(loadGameData(emptyStorage).energy, MAX_ENERGY);

  const badStorage = createMemoryStorage();
  badStorage.setItem(GAME_DATA_STORAGE_KEY, '{not valid json');
  assert.equal(loadGameData(badStorage).energy, MAX_ENERGY);
});

test('loadGameData clamps out-of-range energy values into [0, MAX_ENERGY]', () => {
  const storage = createMemoryStorage();
  storage.setItem(
    GAME_DATA_STORAGE_KEY,
    JSON.stringify({ ver: 1, data: { energy: 999 } }),
  );
  assert.equal(loadGameData(storage).energy, MAX_ENERGY);

  storage.setItem(
    GAME_DATA_STORAGE_KEY,
    JSON.stringify({ ver: 1, data: { energy: -25 } }),
  );
  assert.equal(loadGameData(storage).energy, 0);
});

test('loadGameData automatically runs chained migrations from older versions and persists upgraded data', () => {
  const storage = createMemoryStorage();
  storage.setItem(
    GAME_DATA_STORAGE_KEY,
    JSON.stringify({ ver: 1, data: { energy: 50 } }),
  );

  const loaded = loadGameData(storage, 3, {
    1: (data) => ({ ...data, energy: Number(data.energy) + 10, rank: 'bronze' }),
    2: (data) => ({ ...data, wins: 3 }),
  });

  assert.equal(loaded.energy, 60);
  assert.equal(loaded.rank, 'bronze');
  assert.equal(loaded.wins, 3);

  const persisted = JSON.parse(storage.getItem(GAME_DATA_STORAGE_KEY) ?? '{}');
  assert.equal(persisted.ver, 3);
  assert.equal(persisted.data.energy, 60);
  assert.equal(persisted.data.rank, 'bronze');
  assert.equal(persisted.data.wins, 3);
});

test('loadGameData reads known fields from newer schema version without downgrading storage', () => {
  const storage = createMemoryStorage();
  const original = JSON.stringify({
    ver: 99,
    data: { energy: 73, futureFlag: true },
  });
  storage.setItem(GAME_DATA_STORAGE_KEY, original);

  const loaded = loadGameData(storage, 1, {});
  assert.equal(loaded.energy, 73);
  assert.equal(storage.getItem(GAME_DATA_STORAGE_KEY), original);
});

test('parseYaml parses nested maps, numbers, booleans, strings, and inline arrays', () => {
  const parsed = parseYaml(`
# comment
arena:
  radius: 230 # trailing comment
  hex: '#0EA5E9'
  enabled: true
  chances: [0.8, 0.5, 0.2, 0.0]
`);

  assert.deepEqual(parsed, {
    arena: {
      radius: 230,
      hex: '#0EA5E9',
      enabled: true,
      chances: [0.8, 0.5, 0.2, 0.0],
    },
  });
});

test('parseYaml parses block lists', () => {
  const parsed = parseYaml(`
items:
  - alpha
  - 42
  - false
`);

  assert.deepEqual(parsed, { items: ['alpha', 42, false] });
});

test('parseYaml throws a descriptive error on tab indentation', () => {
  assert.throws(() => parseYaml('arena:\n\tradius: 10', 'bad.yml'), /tabs are not allowed/);
});

test('config derives MAX_HP from hp.blocks and hp.perBlock', () => {
  assert.equal(MAX_HP, HP_BLOCKS * HP_PER_BLOCK);
});

test('config derives EDGE_DANGER_THRESHOLD from arena.radius and edgeDangerWidth', () => {
  assert.ok(Math.abs(EDGE_DANGER_THRESHOLD - (ARENA_RADIUS - EDGE_DANGER_WIDTH)) < 1e-9);
});

test('config converts scene rimSegmentGapDeg from degrees into radians', () => {
  assert.ok(Math.abs(SCENE_CONFIG.rimSegmentGap - (2.58 * Math.PI) / 180) < 1e-9);
});

test('config converts ability and block cone degrees from YAML into cosines', () => {
  assert.ok(Math.abs(ABILITY_SPECS.jab.coneCos - Math.cos((55 * Math.PI) / 180)) < 1e-9);
  assert.ok(Math.abs(BLOCK_FACING_COS - Math.cos((105 * Math.PI) / 180)) < 1e-9);
});

test('config loads visual palette and AI repeat jab chances from YAML', () => {
  assert.equal(PALETTE.blueBody, '#0EA5E9');
  assert.deepEqual(AI_CONFIG.repeatJabChances, [0.8, 0.5, 0.2, 0.0]);
});

test('getEffectiveAbilitySpec replaces base ability with its god-* spec in God Mode', () => {
  assert.strictEqual(getEffectiveAbilitySpec('jab', false), ABILITY_SPECS.jab);
  assert.strictEqual(getEffectiveAbilitySpec('jab', true), GOD_ABILITY_SPECS.jab);
  assert.strictEqual(getEffectiveAbilitySpec('push', true), GOD_ABILITY_SPECS.push);
  assert.strictEqual(getEffectiveAbilitySpec('block', true), GOD_ABILITY_SPECS.block);
  assert.strictEqual(getEffectiveAbilitySpec('dash', true), GOD_ABILITY_SPECS.dash);
});
