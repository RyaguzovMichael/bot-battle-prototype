import assert from 'node:assert/strict';
import test from 'node:test';

import { parseYaml } from '../scripts/yamlParser.mjs';
import {
  ABILITY_SPECS,
  ARENA_RADIUS,
  BLOCK_FACING_COS,
  ECONOMY_CONFIG,
  EDGE_DANGER_THRESHOLD,
  EDGE_DANGER_WIDTH,
  ENERGY_GAIN_BLOCK,
  GOD_ABILITY_SPECS,
  GOD_MANUAL_RETURN_DELAY,
  HP_BLOCKS,
  HP_PER_BLOCK,
  MAX_ENERGY,
  MAX_HP,
  PALETTE,
  SCENE_CONFIG,
} from '../src/config';
import { createDefaultPlayerState } from '../src/sim/brain/loadout';
import { ChipId } from '../src/sim/brain/types';
import { getEffectiveAbilitySpec } from '../src/types';
import {
  AUTO_SAVE_INTERVAL_MS,
  AsyncSaveScheduler,
  CURRENT_SAVE_VERSION,
  GAME_DATA_STORAGE_KEY,
  GameDataSaver,
  StorageLike,
  loadGameData,
  resetGameData,
  saveGameData,
} from '../src/storage';

function createMemoryStorage(): StorageLike & { store: Map<string, string>; setCount: number } {
  const store = new Map<string, string>();
  const mem = {
    store,
    setCount: 0,
    getItem(key: string): string | null {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      mem.setCount += 1;
      store.set(key, value);
    },
  };
  return mem;
}

function createFakeScheduler(): {
  scheduler: AsyncSaveScheduler;
  delayed: Map<number, { cb: () => void; delayMs: number }>;
  asyncQueue: Map<number, () => void>;
  runDelayed(): void;
  runAsync(): void;
} {
  let nextId = 1;
  const delayed = new Map<number, { cb: () => void; delayMs: number }>();
  const asyncQueue = new Map<number, () => void>();

  const scheduler: AsyncSaveScheduler = {
    scheduleDelayed(cb, delayMs) {
      const id = nextId++;
      delayed.set(id, { cb, delayMs });
      return id;
    },
    cancelDelayed(handle) {
      delayed.delete(handle as number);
    },
    scheduleAsync(cb) {
      const id = nextId++;
      asyncQueue.set(id, cb);
      return id;
    },
    cancelAsync(handle) {
      asyncQueue.delete(handle as number);
    },
  };

  return {
    scheduler,
    delayed,
    asyncQueue,
    runDelayed() {
      const entries = [...delayed.entries()];
      delayed.clear();
      for (const [, entry] of entries) {
        entry.cb();
      }
    },
    runAsync() {
      const entries = [...asyncQueue.entries()];
      asyncQueue.clear();
      for (const [, cb] of entries) {
        cb();
      }
    },
  };
}

test('saveGameData persists versioned game_data payload and loadGameData restores energy', () => {
  const storage = createMemoryStorage();
  const state = createDefaultPlayerState();
  state.energy = 42.5;
  saveGameData(state, storage);

  const raw = storage.getItem(GAME_DATA_STORAGE_KEY);
  assert.ok(raw);
  const parsed = JSON.parse(raw);
  assert.equal(parsed.ver, CURRENT_SAVE_VERSION);
  assert.equal(parsed.data.energy, 42.5);

  const loaded = loadGameData(storage);
  assert.equal(loaded.energy, 42.5);
  assert.equal(loaded.brain.cells.length, 4);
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
  const base = createDefaultPlayerState();
  storage.setItem(
    GAME_DATA_STORAGE_KEY,
    JSON.stringify({ ver: CURRENT_SAVE_VERSION, data: { ...base, energy: 999 } }),
  );
  assert.equal(loadGameData(storage).energy, MAX_ENERGY);

  storage.setItem(
    GAME_DATA_STORAGE_KEY,
    JSON.stringify({ ver: CURRENT_SAVE_VERSION, data: { ...base, energy: -25 } }),
  );
  assert.equal(loadGameData(storage).energy, 0);
});

test('v1 to v2 migration refills energy to MAX_ENERGY and initializes starter brain and inventory', () => {
  const storage = createMemoryStorage();
  storage.setItem(
    GAME_DATA_STORAGE_KEY,
    JSON.stringify({ ver: 1, data: { energy: 12.5 } }),
  );

  const loaded = loadGameData(storage);
  assert.equal(loaded.energy, MAX_ENERGY);
  assert.equal(loaded.brain.cells.length, 4);
  assert.deepEqual(loaded.brain.movementSlot.chipIds, [ChipId.MoveDefault]);
  assert.equal(loaded.inventory[ChipId.ActJab], 1);
  assert.deepEqual(loaded.completedAchievements, []);

  const persisted = JSON.parse(storage.getItem(GAME_DATA_STORAGE_KEY) ?? '{}');
  assert.equal(persisted.ver, CURRENT_SAVE_VERSION);
  assert.equal(persisted.data.energy, MAX_ENERGY);
  assert.equal(persisted.data.credits, ECONOMY_CONFIG.startingCredits);
});

test('v2 to v3 migration initializes credits while preserving brain and inventory', () => {
  const storage = createMemoryStorage();
  const v2Payload = createDefaultPlayerState();
  v2Payload.inventory[ChipId.ActJab] = 3;
  delete (v2Payload as Record<string, unknown>).credits;
  storage.setItem(
    GAME_DATA_STORAGE_KEY,
    JSON.stringify({ ver: 2, data: v2Payload }),
  );

  const loaded = loadGameData(storage);
  assert.equal(loaded.credits, ECONOMY_CONFIG.startingCredits);
  assert.equal(loaded.inventory[ChipId.ActJab], 3);
  assert.equal(loaded.brain.cells.length, 4);

  const persisted = JSON.parse(storage.getItem(GAME_DATA_STORAGE_KEY) ?? '{}');
  assert.equal(persisted.ver, CURRENT_SAVE_VERSION);
  assert.equal(persisted.data.credits, ECONOMY_CONFIG.startingCredits);
});

test('v3 to v4 migration initializes stats and seeds godModeActivations from first_god_mode_used', () => {
  const storage = createMemoryStorage();
  const v3Payload = createDefaultPlayerState() as Record<string, unknown>;
  v3Payload.completedAchievements = ['first_god_mode_used'];
  delete v3Payload.stats;
  storage.setItem(
    GAME_DATA_STORAGE_KEY,
    JSON.stringify({ ver: 3, data: v3Payload }),
  );

  const loaded = loadGameData(storage);
  assert.equal(loaded.stats.godModeActivations, 1);
  assert.equal(loaded.stats.godModeKills, 0);
  const persisted = JSON.parse(storage.getItem(GAME_DATA_STORAGE_KEY) ?? '{}');
  assert.equal(persisted.ver, CURRENT_SAVE_VERSION);
});

test('v3 to v4 migration remaps legacy cond_god_ready_g1 and act_god_mode_g1 IDs to base IDs', () => {
  const storage = createMemoryStorage();
  const v3Payload = createDefaultPlayerState();
  v3Payload.inventory[`${ChipId.CondGodReady}_g1`] = 1;
  v3Payload.inventory[`${ChipId.ActGodMode}_g1`] = 1;
  v3Payload.brain.cells[0].conditionSlot.grade = 1;
  v3Payload.brain.cells[0].actionSlot.grade = 2;
  delete v3Payload.brain.cells[0].conditionSlot.socketGrades;
  delete v3Payload.brain.cells[0].actionSlot.socketGrades;
  v3Payload.brain.cells[0].conditionSlot.chipIds = [`${ChipId.CondGodReady}_g1`, null];
  v3Payload.brain.cells[0].actionSlot.chipIds = [`${ChipId.ActGodMode}_g1`];
  storage.setItem(
    GAME_DATA_STORAGE_KEY,
    JSON.stringify({ ver: 3, data: v3Payload }),
  );

  const loaded = loadGameData(storage);
  assert.equal(loaded.inventory[ChipId.CondGodReady], 1);
  assert.equal(loaded.inventory[ChipId.ActGodMode], 1);
  assert.equal(loaded.inventory[`${ChipId.CondGodReady}_g1`], undefined);
  assert.equal(loaded.inventory[`${ChipId.ActGodMode}_g1`], undefined);
  assert.equal(loaded.brain.cells[0].conditionSlot.chipIds[0], ChipId.CondGodReady);
  assert.equal(loaded.brain.cells[0].actionSlot.chipIds[0], ChipId.ActGodMode);
});

test('v4 to v5 migration unlocks cond_enemy_not_blocking in shop', () => {
  const storage = createMemoryStorage();
  const v4Payload = createDefaultPlayerState();
  v4Payload.unlockedChipIds = v4Payload.unlockedChipIds.filter(
    (id) => id !== ChipId.CondEnemyNotBlocking,
  );
  storage.setItem(
    GAME_DATA_STORAGE_KEY,
    JSON.stringify({ ver: 4, data: v4Payload }),
  );

  const loaded = loadGameData(storage);
  assert.equal(loaded.unlockedChipIds.includes(ChipId.CondEnemyNotBlocking), true);
  const persisted = JSON.parse(storage.getItem(GAME_DATA_STORAGE_KEY) ?? '{}');
  assert.equal(persisted.ver, CURRENT_SAVE_VERSION);
});

test('v5 to v6 migration populates per-socket grades from legacy slot grade', () => {
  const storage = createMemoryStorage();
  const v5Payload = createDefaultPlayerState();
  v5Payload.brain.cells[0].conditionSlot.grade = 2;
  v5Payload.brain.cells[0].conditionSlot.chipIds = [ChipId.CondNearEdge, null, null];
  delete v5Payload.brain.cells[0].conditionSlot.socketGrades;
  storage.setItem(
    GAME_DATA_STORAGE_KEY,
    JSON.stringify({ ver: 5, data: v5Payload }),
  );

  const loaded = loadGameData(storage);
  assert.deepEqual(loaded.brain.cells[0].conditionSlot.socketGrades, [2, 2, 2]);
  const persisted = JSON.parse(storage.getItem(GAME_DATA_STORAGE_KEY) ?? '{}');
  assert.equal(persisted.ver, CURRENT_SAVE_VERSION);
});

test('v6 to v7 migration preserves starter unlocked chips after v7 to v8 tier gating', () => {
  const storage = createMemoryStorage();
  const v6Payload = createDefaultPlayerState();
  v6Payload.unlockedChipIds = [ChipId.MoveDefault, ChipId.ActJab];
  storage.setItem(
    GAME_DATA_STORAGE_KEY,
    JSON.stringify({ ver: 6, data: v6Payload }),
  );

  const loaded = loadGameData(storage);
  assert.equal(loaded.unlockedChipIds.includes(ChipId.CondEnemyNotBlocking), true);
  assert.equal(loaded.unlockedChipIds.includes(ChipId.ModExtendedReach), true);
  assert.equal(loaded.unlockedChipIds.includes(ChipId.MoveBrawler), false);
  assert.equal(loaded.unlockedChipIds.includes(ChipId.ActQuickJab), false);
  const persisted = JSON.parse(storage.getItem(GAME_DATA_STORAGE_KEY) ?? '{}');
  assert.equal(persisted.ver, CURRENT_SAVE_VERSION);
});

test('loadGameData clamps negative credits to zero', () => {
  const storage = createMemoryStorage();
  const base = createDefaultPlayerState();
  storage.setItem(
    GAME_DATA_STORAGE_KEY,
    JSON.stringify({ ver: CURRENT_SAVE_VERSION, data: { ...base, credits: -120 } }),
  );

  assert.equal(loadGameData(storage).credits, 0);
});

test('config loads economy rewards, cell limits, and chip prices from economy.yml', () => {
  assert.ok(ECONOMY_CONFIG.rewards.killBase > 0);
  assert.equal(ECONOMY_CONFIG.maxGrade, 3);
  assert.ok(ECONOMY_CONFIG.brainCells.maxCells > 4);
  assert.ok(ECONOMY_CONFIG.chips.buyPrices[ChipId.ActJab] > 0);
});

test('loadGameData strips unknown chip IDs and chips exceeding owned inventory count', () => {
  const storage = createMemoryStorage();
  const tampered = createDefaultPlayerState();
  tampered.brain.cells[0].modifierSlot.chipIds = ['non_existent_chip'];
  // Duplicate act_jab into two cells while inventory only owns 1 copy
  tampered.brain.cells[0].actionSlot.chipIds = [ChipId.ActJab];
  tampered.brain.cells[3].actionSlot.chipIds = [ChipId.ActJab];

  storage.setItem(
    GAME_DATA_STORAGE_KEY,
    JSON.stringify({ ver: CURRENT_SAVE_VERSION, data: tampered }),
  );

  const loaded = loadGameData(storage);
  assert.deepEqual(loaded.brain.cells[0].modifierSlot.chipIds, [null]);
  assert.deepEqual(loaded.brain.cells[0].actionSlot.chipIds, [ChipId.ActJab]);
  assert.deepEqual(loaded.brain.cells[3].actionSlot.chipIds, [null]);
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

test('resetGameData overwrites saved progress with a fresh new-player default state', () => {
  const storage = createMemoryStorage();
  const modified = createDefaultPlayerState();
  modified.energy = 10;
  modified.inventory[ChipId.ActJab] = 5;
  modified.inventory[ChipId.ModEnergySiphon] = 2;
  modified.unlockedChipIds.push(ChipId.ModEnergySiphon);
  modified.completedAchievements.push('first_god_mode_used');
  modified.brain.cells[0].actionSlot.chipIds = [null];
  saveGameData(modified, storage);

  const fresh = resetGameData(storage);
  assert.equal(fresh.energy, MAX_ENERGY);
  assert.equal(fresh.inventory[ChipId.ActJab], 1);
  assert.equal(fresh.inventory[ChipId.ModEnergySiphon], undefined);
  assert.deepEqual(fresh.completedAchievements, []);
  assert.equal(fresh.brain.cells[0].actionSlot.chipIds[0], ChipId.ActDash);

  const reloaded = loadGameData(storage);
  assert.equal(reloaded.energy, MAX_ENERGY);
  assert.equal(reloaded.inventory[ChipId.ModEnergySiphon], undefined);
  assert.deepEqual(reloaded.completedAchievements, []);
});

test('resetGameData resets player unlock stats to zero', () => {
  const storage = createMemoryStorage();
  const modified = createDefaultPlayerState();
  modified.stats.godModeActivations = 4;
  modified.stats.godModeKills = 37;
  saveGameData(modified, storage);

  const fresh = resetGameData(storage);
  assert.equal(fresh.stats.godModeActivations, 0);
  assert.equal(fresh.stats.godModeKills, 0);
  assert.equal(fresh.stats.totalKills, 0);
  assert.equal(fresh.onboarding.brainUnlocked, false);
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

test('config loads visual palette and block energy gain from YAML', () => {
  assert.equal(PALETTE.blueBody, '#0EA5E9');
  assert.equal(ENERGY_GAIN_BLOCK, 15);
});

test('config loads God Mode manual return delay from YAML', () => {
  assert.equal(GOD_MANUAL_RETURN_DELAY, 0.5);
});

test('getEffectiveAbilitySpec replaces base ability with its god-* spec in God Mode', () => {
  assert.strictEqual(getEffectiveAbilitySpec('jab', false), ABILITY_SPECS.jab);
  assert.strictEqual(getEffectiveAbilitySpec('jab', true), GOD_ABILITY_SPECS.jab);
  assert.strictEqual(getEffectiveAbilitySpec('push', true), GOD_ABILITY_SPECS.push);
  assert.strictEqual(getEffectiveAbilitySpec('block', true), GOD_ABILITY_SPECS.block);
  assert.strictEqual(getEffectiveAbilitySpec('dash', true), GOD_ABILITY_SPECS.dash);
});

test('GameDataSaver markDirty throttles writes to one async save after the 5s interval', () => {
  const storage = createMemoryStorage();
  const fake = createFakeScheduler();
  const state = createDefaultPlayerState();
  const saver = new GameDataSaver(() => state, { storage, scheduler: fake.scheduler });

  state.energy = 60;
  saver.markDirty();
  state.energy = 75;
  saver.markDirty();

  assert.equal(storage.setCount, 0);
  assert.equal(fake.delayed.size, 1);
  const [onlyTimer] = fake.delayed.values();
  assert.equal(onlyTimer.delayMs, AUTO_SAVE_INTERVAL_MS);

  fake.runDelayed();
  assert.equal(storage.setCount, 0);
  assert.equal(fake.asyncQueue.size, 1);

  fake.runAsync();
  assert.equal(storage.setCount, 1);
  assert.equal(saver.isDirty(), false);
  assert.equal(loadGameData(storage).energy, 75);
});

test('GameDataSaver scheduleImmediate cancels pending 5s timer and writes asynchronously', () => {
  const storage = createMemoryStorage();
  const fake = createFakeScheduler();
  const state = createDefaultPlayerState();
  const saver = new GameDataSaver(() => state, { storage, scheduler: fake.scheduler });

  state.credits = 120;
  saver.markDirty();
  assert.equal(fake.delayed.size, 1);

  state.credits = 90;
  saver.scheduleImmediate();
  assert.equal(fake.delayed.size, 0);
  assert.equal(storage.setCount, 0);
  assert.equal(fake.asyncQueue.size, 1);

  fake.runAsync();
  assert.equal(storage.setCount, 1);
  assert.equal(loadGameData(storage).credits, 90);
});

test('GameDataSaver coalesces multiple immediate save requests into a single async write', () => {
  const storage = createMemoryStorage();
  const fake = createFakeScheduler();
  const state = createDefaultPlayerState();
  const saver = new GameDataSaver(() => state, { storage, scheduler: fake.scheduler });

  state.credits = 100;
  saver.scheduleImmediate();
  state.credits = 250;
  saver.scheduleImmediate();

  assert.equal(fake.asyncQueue.size, 1);
  fake.runAsync();

  assert.equal(storage.setCount, 1);
  assert.equal(loadGameData(storage).credits, 250);
});

test('GameDataSaver flushSync writes synchronously when dirty and skips when clean', () => {
  const storage = createMemoryStorage();
  const fake = createFakeScheduler();
  const state = createDefaultPlayerState();
  const saver = new GameDataSaver(() => state, { storage, scheduler: fake.scheduler });

  saver.flushSync();
  assert.equal(storage.setCount, 0);

  state.energy = 33.5;
  saver.markDirty();
  saver.flushSync();

  assert.equal(storage.setCount, 1);
  assert.equal(fake.delayed.size, 0);
  assert.equal(fake.asyncQueue.size, 0);
  assert.equal(saver.isDirty(), false);
  assert.equal(loadGameData(storage).energy, 33.5);
});

test('GameDataSaver resetDirty cancels pending delayed and async writes', () => {
  const storage = createMemoryStorage();
  const fake = createFakeScheduler();
  const state = createDefaultPlayerState();
  const saver = new GameDataSaver(() => state, { storage, scheduler: fake.scheduler });

  state.credits = 500;
  saver.scheduleImmediate();
  assert.equal(fake.asyncQueue.size, 1);

  saver.resetDirty();
  assert.equal(fake.delayed.size, 0);
  assert.equal(fake.asyncQueue.size, 0);
  assert.equal(saver.isDirty(), false);

  fake.runAsync();
  assert.equal(storage.setCount, 0);
});
