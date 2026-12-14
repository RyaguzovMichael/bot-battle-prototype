import assert from 'node:assert/strict';
import test from 'node:test';

import { BotAI } from '../src/botAi';
import { InputLogic } from '../src/input';
import {
  createInitialSimState,
  pickGodRespawnPosition,
  resetRound,
  stepSim,
} from '../src/sim';
import {
  CURRENT_SAVE_VERSION,
  GAME_DATA_STORAGE_KEY,
  StorageLike,
  loadGameData,
  saveGameData,
} from '../src/storage';
import {
  ABILITY_SPECS,
  ARENA_RADIUS,
  BLOCK_COUNTER_STUN,
  ControlCommand,
  DROP_IN_DURATION,
  ENERGY_GAIN_JAB,
  ENERGY_GAIN_PUSH,
  ENERGY_GAIN_ROUND_WIN,
  ENERGY_PER_BLOCK,
  GOD_ACTION_ENERGY_COST,
  GOD_ACTIVATION_DURATION,
  GOD_BLAST_KNOCKBACK,
  GOD_DASH_CD_MULT,
  GOD_INCOMING_KB_MULT,
  GOD_JAB_DAMAGE,
  GOD_JAB_EXTRA_REACH,
  GOD_JAB_KB_MULT,
  GOD_MOVE_SPEED_MULT,
  GOD_PASSIVE_DRAIN_PER_SEC,
  GOD_PUSH_BLOCKED_KB_MULT,
  GOD_PUSH_KB_MULT,
  GOD_RESPAWN_EDGE_MARGIN,
  GOD_RESPAWN_MIN_DIST,
  HP_PER_BLOCK,
  MAX_ENERGY,
  MAX_HP,
  SIM_DT,
  SPAWN_RADIUS,
  SimEvent,
  SimState,
  clamp,
  getPhaseDuration,
} from '../src/types';

function idleCmd(lookAngle = 0): ControlCommand {
  return { moveX: 0, moveY: 0, lookAngle, ability: null };
}

function groundFighters(state: SimState): void {
  state.blue.dropTimer = 0;
  state.red.dropTimer = 0;
}

function positionCloseForDuel(state: SimState, dist = 52): void {
  groundFighters(state);
  state.blue.x = -dist * 0.5;
  state.blue.y = 0;
  state.blue.vx = 0;
  state.blue.vy = 0;
  state.blue.hitstun = 0;
  state.blue.lookAngle = 0;
  state.red.x = dist * 0.5;
  state.red.y = 0;
  state.red.vx = 0;
  state.red.vy = 0;
  state.red.hitstun = 0;
  state.red.lookAngle = Math.PI;
}

function stepTicks(
  state: SimState,
  ticks: number,
  getBlueCmd: (tickIndex: number) => ControlCommand,
  getRedCmd: (tickIndex: number) => ControlCommand,
): SimEvent[] {
  const allEvents: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    const tickEvents: SimEvent[] = [];
    stepSim(state, getBlueCmd(i), getRedCmd(i), tickEvents);
    allEvents.push(...tickEvents);
  }
  return allEvents;
}

function activateGodModeImmediately(state: SimState): SimEvent[] {
  groundFighters(state);
  state.energy = MAX_ENERGY;
  const freezeTicks = Math.round(GOD_ACTIVATION_DURATION / SIM_DT);
  const events = stepTicks(
    state,
    freezeTicks,
    (i) => ({ ...idleCmd(0), activateGodMode: i === 0 }),
    () => idleCmd(Math.PI),
  );
  state.red.vx = 0;
  state.red.vy = 0;
  state.red.hitstun = 0;
  return events;
}

test('initial sim state starts with full energy ready to unlock God Mode', () => {
  const state = createInitialSimState();

  assert.equal(state.energy, MAX_ENERGY);
  assert.equal(state.godMode, false);
  assert.equal(state.blue.godMode, false);
});

test('energy charges on Blue unblocked jab in auto mode', () => {
  const state = createInitialSimState();
  state.energy = 0;
  positionCloseForDuel(state);

  const events = stepTicks(
    state,
    10,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'jab' : null }),
    () => idleCmd(Math.PI),
  );

  assert.equal(events.some((e) => e.type === 'hit' && e.attacker === 'blue'), true);
  assert.ok(Math.abs(state.energy - ENERGY_GAIN_JAB) < 1e-9);
});

test('energy charges on Blue unblocked push in auto mode', () => {
  const state = createInitialSimState();
  state.energy = 0;
  positionCloseForDuel(state);

  const events = stepTicks(
    state,
    14,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'push' : null }),
    () => idleCmd(Math.PI),
  );

  assert.equal(events.some((e) => e.type === 'hit' && e.attacker === 'blue' && e.ability === 'push'), true);
  assert.ok(Math.abs(state.energy - ENERGY_GAIN_PUSH) < 1e-9);
});

test('energy_full event emits once when Blue reaches MAX_ENERGY in auto mode', () => {
  const state = createInitialSimState();
  positionCloseForDuel(state);
  state.energy = MAX_ENERGY - ENERGY_GAIN_JAB * 0.5;

  const events = stepTicks(
    state,
    10,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'jab' : null }),
    () => idleCmd(Math.PI),
  );

  assert.equal(state.energy, MAX_ENERGY);
  assert.equal(events.filter((e) => e.type === 'energy_full').length, 1);
});

test('energy does not charge when Red hits Blue in auto mode', () => {
  const state = createInitialSimState();
  state.energy = 0;
  positionCloseForDuel(state);

  const events = stepTicks(
    state,
    10,
    () => idleCmd(0),
    (i) => ({ ...idleCmd(Math.PI), ability: i === 0 ? 'jab' : null }),
  );

  assert.equal(events.some((e) => e.type === 'hit' && e.attacker === 'red'), true);
  assert.equal(state.energy, 0);
});

test('energy does not charge when Blue attack is blocked by Red', () => {
  const state = createInitialSimState();
  state.energy = 0;
  positionCloseForDuel(state);

  const events = stepTicks(
    state,
    10,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'jab' : null }),
    (i) => ({ ...idleCmd(Math.PI), ability: i === 7 ? 'block' : null }),
  );

  assert.equal(events.some((e) => e.type === 'blocked_hit' && e.attacker === 'blue'), true);
  assert.equal(state.energy, 0);
});

test('energy persists across normal round reset', () => {
  const state = createInitialSimState();
  state.energy = 42;
  state.roundOver = true;

  resetRound(state, false);

  assert.equal(state.energy, 42);
  assert.equal(state.roundNumber, 2);
});

test('full match reset restores full energy and clears godMode', () => {
  const state = createInitialSimState();
  state.energy = 35;
  state.godMode = true;
  state.blue.godMode = true;

  resetRound(state, true);

  assert.equal(state.energy, MAX_ENERGY);
  assert.equal(state.godMode, false);
  assert.equal(state.blue.godMode, false);
});

test('God Mode does not activate when energy is below MAX_ENERGY', () => {
  const state = createInitialSimState();
  state.energy = MAX_ENERGY - 0.1;

  const events: SimEvent[] = [];
  stepSim(state, { ...idleCmd(0), activateGodMode: true }, idleCmd(Math.PI), events);

  assert.equal(state.godMode, false);
  assert.equal(state.blue.godMode, false);
  assert.equal(events.some((e) => e.type === 'god_activate_start'), false);
});

test('God Mode freezes Blue during activation and blasts Red away when activation finishes', () => {
  const state = createInitialSimState();
  positionCloseForDuel(state, 56);
  state.blue.vx = 120;
  state.energy = MAX_ENERGY;

  const startEvents: SimEvent[] = [];
  stepSim(state, { ...idleCmd(0), activateGodMode: true }, idleCmd(Math.PI), startEvents);

  assert.equal(state.godMode, true);
  assert.equal(state.blue.godMode, true);
  assert.equal(state.blue.vx, 0);
  assert.equal(state.blue.vy, 0);
  assert.equal(startEvents.some((e) => e.type === 'god_activate_start'), true);

  const remainingFreezeTicks = Math.round(GOD_ACTIVATION_DURATION / SIM_DT) - 1;
  const finishEvents = stepTicks(
    state,
    remainingFreezeTicks,
    () => idleCmd(0),
    () => idleCmd(Math.PI),
  );

  const expectedDist = 56;
  const expectedAtten = clamp(1.15 - expectedDist / (ARENA_RADIUS * 2.4), 0.65, 1.0);
  const expectedBlastVx = GOD_BLAST_KNOCKBACK * expectedAtten;

  assert.equal(state.godActivationTimer, 0);
  assert.equal(finishEvents.some((e) => e.type === 'god_blast'), true);
  assert.ok(Math.abs(state.red.vx - expectedBlastVx) < 1e-6);
  assert.ok(state.red.hitstun >= 0.28 - SIM_DT);
});

test('God Mode activation restores Blue HP to full', () => {
  const state = createInitialSimState();
  groundFighters(state);
  state.blue.hp = 2;
  state.energy = MAX_ENERGY;

  stepSim(state, { ...idleCmd(0), activateGodMode: true }, idleCmd(Math.PI), []);

  assert.equal(state.godMode, true);
  assert.equal(state.blue.hp, MAX_HP);
});

test('God Mode jab damage shatters 2 full HP blocks', () => {
  assert.equal(GOD_JAB_DAMAGE, HP_PER_BLOCK * 2);
});

test('God Mode jab deals GOD_JAB_DAMAGE on unblocked hit', () => {
  const state = createInitialSimState();
  activateGodModeImmediately(state);
  positionCloseForDuel(state);
  const startHp = state.red.hp;

  const events = stepTicks(
    state,
    10,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'jab' : null }),
    () => idleCmd(Math.PI),
  );

  const hitEvent = events.find((e) => e.type === 'hit' && e.attacker === 'blue');
  assert.ok(hitEvent && hitEvent.type === 'hit');
  assert.equal(hitEvent.damage, GOD_JAB_DAMAGE);
  assert.equal(state.red.hp, startHp - GOD_JAB_DAMAGE);
});

test('God Mode jab hits beyond normal jab reach by one hand diameter', () => {
  const extendedDist = ABILITY_SPECS.jab.reach + GOD_JAB_EXTRA_REACH * 0.6;

  const normalState = createInitialSimState();
  positionCloseForDuel(normalState, extendedDist);
  const normalEvents = stepTicks(
    normalState,
    10,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'jab' : null }),
    () => idleCmd(Math.PI),
  );
  assert.equal(normalEvents.some((e) => e.type === 'hit' && e.attacker === 'blue'), false);

  const godState = createInitialSimState();
  activateGodModeImmediately(godState);
  positionCloseForDuel(godState, extendedDist);
  const godEvents = stepTicks(
    godState,
    10,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'jab' : null }),
    () => idleCmd(Math.PI),
  );
  assert.equal(godEvents.some((e) => e.type === 'hit' && e.attacker === 'blue'), true);
});

test('God Mode jab applies stronger knockback and tags hit event as godMode', () => {
  const godState = createInitialSimState();
  activateGodModeImmediately(godState);
  positionCloseForDuel(godState);

  const events = stepTicks(
    godState,
    9,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'jab' : null }),
    () => idleCmd(Math.PI),
  );

  const hitEvent = events.find((e) => e.type === 'hit' && e.attacker === 'blue');
  assert.ok(hitEvent && hitEvent.type === 'hit');
  assert.equal(hitEvent.godMode, true);
  const expectedKb = ABILITY_SPECS.jab.knockback * GOD_JAB_KB_MULT;
  assert.ok(Math.abs(godState.red.vx - expectedKb) < 1e-6);
});

test('God Mode push deals 1.5x knockback on unblocked hit', () => {
  const state = createInitialSimState();
  activateGodModeImmediately(state);
  positionCloseForDuel(state);

  const events = stepTicks(
    state,
    12,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'push' : null }),
    () => idleCmd(Math.PI),
  );

  assert.equal(events.some((e) => e.type === 'hit' && e.attacker === 'blue' && e.ability === 'push'), true);
  const expectedKb = ABILITY_SPECS.push.knockback * GOD_PUSH_KB_MULT;
  assert.ok(Math.abs(state.red.vx - expectedKb) < 1e-6);
});

test('God Mode push deals 0.5x of standard push knockback against blocking target', () => {
  const state = createInitialSimState();
  activateGodModeImmediately(state);
  positionCloseForDuel(state);

  const events = stepTicks(
    state,
    12,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'push' : null }),
    (i) => ({ ...idleCmd(Math.PI), ability: i === 10 ? 'block' : null }),
  );

  assert.equal(events.some((e) => e.type === 'blocked_hit' && e.attacker === 'blue' && e.ability === 'push'), true);
  const expectedBlockedKb = ABILITY_SPECS.push.knockback * GOD_PUSH_BLOCKED_KB_MULT;
  assert.ok(Math.abs(state.red.vx - expectedBlockedKb) < 1e-6);
});

test('God Mode Blue takes half knockback and zero hitstun from Red attacks', () => {
  const state = createInitialSimState();
  activateGodModeImmediately(state);
  positionCloseForDuel(state);

  const events = stepTicks(
    state,
    9,
    () => idleCmd(0),
    (i) => ({ ...idleCmd(Math.PI), ability: i === 0 ? 'jab' : null }),
  );

  assert.equal(events.some((e) => e.type === 'hit' && e.attacker === 'red'), true);
  const expectedKb = -ABILITY_SPECS.jab.knockback * GOD_INCOMING_KB_MULT;
  assert.ok(Math.abs(state.blue.vx - expectedKb) < 1e-6);
  assert.equal(state.blue.hitstun, 0);
});

test('God Mode Blue moves 20% faster than standard move speed', () => {
  const normalState = createInitialSimState();
  normalState.blue.x = -120;
  normalState.blue.y = -50;
  normalState.red.x = 0;
  normalState.red.y = 120;

  const godState = createInitialSimState();
  activateGodModeImmediately(godState);
  godState.blue.x = -120;
  godState.blue.y = -50;
  godState.red.x = 0;
  godState.red.y = 120;

  stepTicks(
    normalState,
    20,
    () => ({ moveX: 1, moveY: 0, lookAngle: 0, ability: null }),
    () => idleCmd(Math.PI),
  );
  stepTicks(
    godState,
    20,
    () => ({ moveX: 1, moveY: 0, lookAngle: 0, ability: null }),
    () => idleCmd(Math.PI),
  );

  const ratio = godState.blue.vx / normalState.blue.vx;
  assert.ok(Math.abs(ratio - GOD_MOVE_SPEED_MULT) < 0.01);
});

test('God Mode halves dash cooldown to 0.75s', () => {
  const state = createInitialSimState();
  activateGodModeImmediately(state);

  stepSim(state, { ...idleCmd(0), ability: 'dash' }, idleCmd(Math.PI), []);
  const expectedDashCd = ABILITY_SPECS.dash.cooldown * GOD_DASH_CD_MULT;
  assert.ok(Math.abs(state.blue.cooldowns.dash - expectedDashCd) < 1e-9);
});

test('God Mode doubles block active duration to 0.40s', () => {
  const state = createInitialSimState();
  activateGodModeImmediately(state);

  // Step 6 ticks (0.30s): normal block active is 0.20s, God Mode is 0.40s
  stepTicks(
    state,
    6,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'block' : null }),
    () => idleCmd(Math.PI),
  );
  assert.equal(state.blue.action, 'block');
  assert.equal(state.blue.actionPhase, 'active');
});

test('God Mode drains energy passively, burns cost on ability start, and ends at zero', () => {
  const state = createInitialSimState();
  activateGodModeImmediately(state);

  // 1 tick with jab start: passive drain + GOD_ACTION_ENERGY_COST
  stepSim(state, { ...idleCmd(0), ability: 'jab' }, idleCmd(Math.PI), []);
  const expectedAfterOneTick = MAX_ENERGY - GOD_PASSIVE_DRAIN_PER_SEC * SIM_DT - GOD_ACTION_ENERGY_COST;
  assert.ok(Math.abs(state.energy - expectedAfterOneTick) < 1e-6);

  // Set low energy and let passive drain finish God Mode
  state.energy = GOD_PASSIVE_DRAIN_PER_SEC * SIM_DT * 0.5;
  const endEvents: SimEvent[] = [];
  stepSim(state, idleCmd(0), idleCmd(Math.PI), endEvents);

  assert.equal(state.energy, 0);
  assert.equal(state.godMode, false);
  assert.equal(state.blue.godMode, false);
  assert.equal(endEvents.some((e) => e.type === 'god_mode_end'), true);
});

test('God Mode resets immediately and does not carry over when Blue is defeated by KO', () => {
  const state = createInitialSimState();
  activateGodModeImmediately(state);
  positionCloseForDuel(state);
  state.blue.hp = 1;

  const events = stepTicks(
    state,
    10,
    () => idleCmd(0),
    (i) => ({ ...idleCmd(Math.PI), ability: i === 0 ? 'jab' : null }),
  );

  assert.equal(state.roundOver, true);
  assert.equal(state.lastWinner, 'red');
  assert.equal(state.godMode, false);
  assert.equal(state.blue.godMode, false);
  assert.equal(state.energy, 0);
  assert.equal(events.some((e) => e.type === 'god_mode_end'), true);

  resetRound(state, false);
  assert.equal(state.godMode, false);
  assert.equal(state.blue.godMode, false);
  assert.equal(state.energy, 0);
});

test('God Mode resets immediately when Blue is defeated by ring-out', () => {
  const state = createInitialSimState();
  activateGodModeImmediately(state);
  state.blue.x = ARENA_RADIUS + 5;
  state.blue.y = 0;

  const events: SimEvent[] = [];
  stepSim(state, idleCmd(0), idleCmd(Math.PI), events);

  assert.equal(state.roundOver, true);
  assert.equal(state.lastWinner, 'red');
  assert.equal(state.godMode, false);
  assert.equal(state.blue.godMode, false);
  assert.equal(state.energy, 0);
  assert.equal(events.some((e) => e.type === 'god_mode_end'), true);
});

test('round timer pauses and does not trigger timeout while God Mode is active', () => {
  const state = createInitialSimState();
  activateGodModeImmediately(state);
  state.timeLeft = 12.5;

  stepTicks(state, 10, () => idleCmd(0), () => idleCmd(Math.PI));

  assert.equal(state.timeLeft, 12.5);
  assert.equal(state.roundOver, false);
  assert.equal(state.godMode, true);
});

test('round timer resumes counting down once God Mode ends', () => {
  const state = createInitialSimState();
  activateGodModeImmediately(state);
  state.timeLeft = 10.0;
  state.energy = GOD_PASSIVE_DRAIN_PER_SEC * SIM_DT * 0.5;

  // Tick 1: energy runs out and God Mode ends; timer was still paused during this tick
  stepSim(state, idleCmd(0), idleCmd(Math.PI), []);
  assert.equal(state.godMode, false);
  assert.equal(state.timeLeft, 10.0);

  // Tick 2: God Mode is off, so timer resumes counting down
  stepSim(state, idleCmd(0), idleCmd(Math.PI), []);
  assert.ok(Math.abs(state.timeLeft - (10.0 - SIM_DT)) < 1e-9);
});

test('hitting an active block stuns the attacker for 1 second', () => {
  const state = createInitialSimState();
  positionCloseForDuel(state);

  const events = stepTicks(
    state,
    9,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'jab' : null }),
    (i) => ({ ...idleCmd(Math.PI), ability: i === 7 ? 'block' : null }),
  );

  assert.equal(events.some((e) => e.type === 'blocked_hit' && e.attacker === 'blue'), true);
  assert.ok(Math.abs(state.blue.hitstun - BLOCK_COUNTER_STUN) < 1e-6);
  assert.equal(state.blue.action, null);
});

test('God Mode attacker is immune to block counter-stun', () => {
  const state = createInitialSimState();
  activateGodModeImmediately(state);
  positionCloseForDuel(state);

  const events = stepTicks(
    state,
    9,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'jab' : null }),
    (i) => ({ ...idleCmd(Math.PI), ability: i === 7 ? 'block' : null }),
  );

  assert.equal(events.some((e) => e.type === 'blocked_hit' && e.attacker === 'blue'), true);
  assert.equal(state.blue.hitstun, 0);
});

test('dash completes instantaneously on a single tick with full burst velocity', () => {
  const state = createInitialSimState();
  positionCloseForDuel(state, 160);
  const startX = state.blue.x;

  stepSim(state, { ...idleCmd(0), ability: 'dash' }, idleCmd(Math.PI), []);

  assert.equal(state.blue.action, null);
  assert.equal(state.blue.actionPhase, 'none');
  const expectedSpeed = ABILITY_SPECS.dash.speed ?? 780;
  assert.ok(Math.abs(state.blue.vx - expectedSpeed) < 1e-6);
  assert.ok(Math.abs(state.blue.x - (startX + expectedSpeed * SIM_DT)) < 1e-6);
});

test('ability timings match 0.5s jab, 0.7s push, 0.2s block, and 0.1s strike windows', () => {
  assert.ok(Math.abs(getPhaseDuration('jab') - 0.5) < 1e-9);
  assert.ok(Math.abs(ABILITY_SPECS.jab.active - 0.1) < 1e-9);
  assert.ok(Math.abs(ABILITY_SPECS.jab.windup - 0.4) < 1e-9);
  assert.ok(Math.abs(getPhaseDuration('push') - 0.7) < 1e-9);
  assert.ok(Math.abs(ABILITY_SPECS.push.active - 0.1) < 1e-9);
  assert.ok(Math.abs(ABILITY_SPECS.push.windup - 0.6) < 1e-9);
  assert.ok(Math.abs(getPhaseDuration('block') - 0.2) < 1e-9);
});

test('jabSeq increments per jab and alternates right and left hands in jab_active events', () => {
  const state = createInitialSimState();
  positionCloseForDuel(state);

  const firstJabEvents = stepTicks(
    state,
    15,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'jab' : null }),
    () => idleCmd(Math.PI),
  );
  assert.equal(state.blue.jabSeq, 1);

  const secondJabEvents = stepTicks(
    state,
    10,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'jab' : null }),
    () => idleCmd(Math.PI),
  );
  assert.equal(state.blue.jabSeq, 2);

  const ev1 = firstJabEvents.find((e) => e.type === 'jab_active' && e.attacker === 'blue');
  const ev2 = secondJabEvents.find((e) => e.type === 'jab_active' && e.attacker === 'blue');
  assert.ok(ev1 && ev1.type === 'jab_active');
  assert.ok(ev2 && ev2.type === 'jab_active');
  assert.equal(ev1.hand, 'right');
  assert.equal(ev2.hand, 'left');
});

test('BotAI.decide with allowAbilities=false returns movement vectors and never selects an ability', () => {
  const ai = new BotAI(0);
  const state = createInitialSimState();
  positionCloseForDuel(state, 50);
  state.red.action = 'jab';
  state.red.actionPhase = 'windup';
  state.red.attackSeq = 1;

  for (let i = 0; i < 20; i++) {
    const cmd = ai.decide(state.blue, state.red, false);
    assert.equal(cmd.ability, null);
    assert.ok(Number.isFinite(cmd.moveX));
    assert.ok(Number.isFinite(cmd.moveY));
    assert.ok(Math.hypot(cmd.moveX, cmd.moveY) > 0);
  }
});

test('InputLogic delegates to BotAI and ignores buffered abilities when God Mode is inactive', () => {
  const input = new InputLogic();
  const bot = new BotAI(0);
  const state = createInitialSimState();
  positionCloseForDuel(state, 50);

  input.handleKeyDown('KeyJ', false);
  input.handleKeyUp('KeyJ');
  const cmd = input.buildBlueCommand(state, bot);
  assert.equal(cmd.activateGodMode, undefined);

  // Buffered jab should have been cleared before God Mode activates
  state.godMode = true;
  state.godActivationTimer = 0;
  const godCmd = input.buildBlueCommand(state, bot);
  assert.equal(godCmd.ability, null);
});

test('InputLogic triggers activateGodMode on Space when energy is full and consumes request', () => {
  const input = new InputLogic();
  const bot = new BotAI(0);
  const state = createInitialSimState();
  state.energy = MAX_ENERGY;

  input.handleKeyDown('Space', false);
  const firstCmd = input.buildBlueCommand(state, bot);
  assert.equal(firstCmd.activateGodMode, true);

  const secondCmd = input.buildBlueCommand(state, bot);
  assert.equal(secondCmd.activateGodMode, undefined);
});

test('InputLogic expires buffered Space unlock request after buffer TTL', () => {
  const input = new InputLogic();
  const bot = new BotAI(0);
  const state = createInitialSimState();

  input.handleKeyDown('Space', false);
  input.updateTimers(0.26, false);
  state.energy = MAX_ENERGY;

  const cmd = input.buildBlueCommand(state, bot);
  assert.equal(cmd.activateGodMode, undefined);
});

test('InputLogic freezes movement and abilities during God Mode activation timer', () => {
  const input = new InputLogic();
  const bot = new BotAI(0);
  const state = createInitialSimState();
  state.godMode = true;
  state.godActivationTimer = 0.25;

  input.handleKeyDown('KeyW', false);
  input.handleKeyDown('KeyJ', false);
  const cmd = input.buildBlueCommand(state, bot);

  assert.equal(cmd.moveX, 0);
  assert.equal(cmd.moveY, 0);
  assert.equal(cmd.ability, null);
});

test('InputLogic uses WASD movement and auto-aims toward Red during God Mode', () => {
  const input = new InputLogic();
  const bot = new BotAI(0);
  const state = createInitialSimState();
  state.godMode = true;
  state.blue.x = 0;
  state.blue.y = 0;
  state.red.x = 0;
  state.red.y = 100;

  input.handleKeyDown('KeyA', false);
  input.handleKeyDown('KeyS', false);
  const cmd = input.buildBlueCommand(state, bot);

  assert.equal(cmd.moveX, -1);
  assert.equal(cmd.moveY, 1);
  assert.ok(Math.abs(cmd.lookAngle - Math.PI * 0.5) < 1e-9);
});

test('InputLogic ignores Arrow keys and falls back to BotAI movement without abilities', () => {
  const input = new InputLogic();
  const bot = new BotAI(0);
  const state = createInitialSimState();
  positionCloseForDuel(state, 50);
  state.godMode = true;

  input.handleKeyDown('ArrowLeft', false);
  input.handleKeyDown('ArrowUp', false);
  const cmd = input.buildBlueCommand(state, bot);

  assert.equal(cmd.ability, null);
  assert.ok(Math.hypot(cmd.moveX, cmd.moveY) > 0);
});

test('InputLogic maps IJKL keys to jab, push, block, and dash during God Mode', () => {
  const bot = new BotAI(0);
  const cases: Array<[string, 'jab' | 'push' | 'block' | 'dash']> = [
    ['KeyJ', 'jab'],
    ['KeyI', 'push'],
    ['KeyK', 'block'],
    ['KeyL', 'dash'],
  ];

  for (const [code, expected] of cases) {
    const input = new InputLogic();
    const state = createInitialSimState();
    state.godMode = true;
    input.handleKeyDown(code, false);

    const cmd = input.buildBlueCommand(state, bot);
    assert.equal(cmd.ability, expected);
  }
});

test('InputLogic ignores key repeat for Space and ability buffering', () => {
  const input = new InputLogic();
  const bot = new BotAI(0);
  const state = createInitialSimState();
  state.energy = MAX_ENERGY;

  input.handleKeyDown('Space', true);
  assert.equal(input.buildBlueCommand(state, bot).activateGodMode, undefined);

  state.godMode = true;
  input.handleKeyDown('KeyJ', true);
  input.handleKeyUp('KeyJ');
  assert.equal(input.buildBlueCommand(state, bot).ability, null);
});

test('InputLogic resetInput clears buffered actions and pointers while preserving held WASD keys', () => {
  const input = new InputLogic();
  const bot = new BotAI(0);
  const state = createInitialSimState();
  state.godMode = true;

  input.handleKeyDown('KeyD', false);
  input.handleKeyDown('KeyI', false);
  input.handleKeyUp('KeyI');
  input.setPointerAbility(1, 'block');
  input.setPointerMoveDir(2, 'up');

  input.resetInput();

  assert.equal(input.isMoveDirActive('right'), true);
  assert.equal(input.isMoveDirActive('up'), false);
  assert.equal(input.isAbilityInputPressed('block'), false);

  const cmd = input.buildBlueCommand(state, bot);
  assert.equal(cmd.moveX, 1);
  assert.equal(cmd.moveY, 0);
  assert.equal(cmd.ability, null);
});

test('InputLogic reports active move dirs and ability presses from keyboard and pointers', () => {
  const input = new InputLogic();

  input.handleKeyDown('KeyW', false);
  input.setPointerMoveDir(10, 'left');
  input.handleKeyDown('KeyK', false);
  input.setPointerAbility(11, 'dash');

  assert.equal(input.isMoveDirActive('up'), true);
  assert.equal(input.isMoveDirActive('left'), true);
  assert.equal(input.isMoveDirActive('down'), false);
  assert.equal(input.isAbilityInputPressed('block'), true);
  assert.equal(input.isAbilityInputPressed('dash'), true);
  assert.equal(input.isAbilityInputPressed('jab'), false);
});

test('InputLogic stops autonomous movement for the rest of God Mode after any move input', () => {
  const input = new InputLogic();
  const bot = new BotAI(0);
  const state = createInitialSimState();
  positionCloseForDuel(state, 50);
  state.godMode = true;

  input.handleKeyDown('KeyW', false);
  const movingCmd = input.buildBlueCommand(state, bot);
  assert.equal(movingCmd.moveY, -1);

  input.handleKeyUp('KeyW');
  const idleAfterInputCmd = input.buildBlueCommand(state, bot);
  assert.equal(idleAfterInputCmd.moveX, 0);
  assert.equal(idleAfterInputCmd.moveY, 0);
  assert.equal(idleAfterInputCmd.ability, null);
});

test('InputLogic stops autonomous movement for the rest of God Mode after any ability input', () => {
  const input = new InputLogic();
  const bot = new BotAI(0);
  const state = createInitialSimState();
  positionCloseForDuel(state, 50);
  state.godMode = true;

  input.handleKeyDown('KeyJ', false);
  input.handleKeyUp('KeyJ');
  const firstCmd = input.buildBlueCommand(state, bot);
  assert.equal(firstCmd.ability, 'jab');
  assert.equal(firstCmd.moveX, 0);
  assert.equal(firstCmd.moveY, 0);

  const followUpCmd = input.buildBlueCommand(state, bot);
  assert.equal(followUpCmd.moveX, 0);
  assert.equal(followUpCmd.moveY, 0);
  assert.equal(followUpCmd.ability, null);
});

test('InputLogic resets manual takeover flag when God Mode ends', () => {
  const input = new InputLogic();
  const bot = new BotAI(0);
  const state = createInitialSimState();
  positionCloseForDuel(state, 50);
  state.godMode = true;

  input.handleKeyDown('KeyD', false);
  input.buildBlueCommand(state, bot);
  input.handleKeyUp('KeyD');
  assert.equal(input.buildBlueCommand(state, bot).moveX, 0);

  // Leave God Mode, then re-enter without player input
  state.godMode = false;
  input.buildBlueCommand(state, bot);
  state.godMode = true;

  const cmd = input.buildBlueCommand(state, bot);
  assert.equal(cmd.ability, null);
  assert.ok(Math.hypot(cmd.moveX, cmd.moveY) > 0);
});

test('initial state spawns Blue and Red opposite each other on SPAWN_RADIUS with dropTimer active', () => {
  const state = createInitialSimState();

  assert.ok(Math.abs(Math.hypot(state.blue.x, state.blue.y) - SPAWN_RADIUS) < 1e-6);
  assert.ok(Math.abs(state.red.x + state.blue.x) < 1e-6);
  assert.ok(Math.abs(state.red.y + state.blue.y) < 1e-6);
  assert.equal(state.blue.dropTimer, DROP_IN_DURATION);
  assert.equal(state.red.dropTimer, DROP_IN_DURATION);
});

test('resetRound spawns fighters opposite each other on SPAWN_RADIUS with dropTimer active', () => {
  const state = createInitialSimState();
  groundFighters(state);
  state.roundOver = true;

  resetRound(state, false);

  assert.ok(Math.abs(Math.hypot(state.blue.x, state.blue.y) - SPAWN_RADIUS) < 1e-6);
  assert.ok(Math.abs(state.red.x + state.blue.x) < 1e-6);
  assert.ok(Math.abs(state.red.y + state.blue.y) < 1e-6);
  assert.equal(state.blue.dropTimer, DROP_IN_DURATION);
  assert.equal(state.red.dropTimer, DROP_IN_DURATION);
});

test('falling fighters stay immobile and emit drop_land when dropTimer finishes', () => {
  const state = createInitialSimState();
  const startBlueX = state.blue.x;
  const startBlueY = state.blue.y;
  const dropTicks = Math.round(DROP_IN_DURATION / SIM_DT);

  const midEvents = stepTicks(
    state,
    dropTicks - 1,
    () => ({ moveX: 1, moveY: 0, lookAngle: 0, ability: 'jab' }),
    () => ({ moveX: -1, moveY: 0, lookAngle: Math.PI, ability: 'push' }),
  );

  assert.ok(state.blue.dropTimer > 0);
  assert.equal(state.blue.x, startBlueX);
  assert.equal(state.blue.y, startBlueY);
  assert.equal(state.blue.action, null);
  assert.equal(midEvents.some((e) => e.type === 'drop_land'), false);

  const landEvents: SimEvent[] = [];
  stepSim(state, idleCmd(0), idleCmd(Math.PI), landEvents);

  assert.equal(state.blue.dropTimer, 0);
  assert.equal(state.red.dropTimer, 0);
  assert.equal(landEvents.filter((e) => e.type === 'drop_land').length, 2);
});

test('God Mode keeps round active and drops a new Red enemy on KO', () => {
  const state = createInitialSimState();
  activateGodModeImmediately(state);
  positionCloseForDuel(state);
  state.red.hp = GOD_JAB_DAMAGE;

  const events = stepTicks(
    state,
    10,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'jab' : null }),
    () => idleCmd(Math.PI),
  );

  assert.equal(state.roundOver, false);
  assert.equal(state.scores.blue, 1);
  assert.equal(state.godMode, true);
  assert.equal(events.some((e) => e.type === 'ko_explode' && e.loser === 'red'), true);
  assert.equal(events.some((e) => e.type === 'god_enemy_respawn'), true);
  assert.equal(state.red.hp, MAX_HP);
  assert.equal(state.red.ringOut, false);
  assert.ok(state.red.dropTimer > 0);
});

test('God Mode keeps round active and drops a new Red enemy on ring-out', () => {
  const state = createInitialSimState();
  activateGodModeImmediately(state);
  state.blue.x = 0;
  state.blue.y = 0;
  state.red.x = ARENA_RADIUS + 5;
  state.red.y = 0;

  const events: SimEvent[] = [];
  stepSim(state, idleCmd(0), idleCmd(Math.PI), events);

  assert.equal(state.roundOver, false);
  assert.equal(state.scores.blue, 1);
  assert.equal(state.godMode, true);
  assert.equal(events.some((e) => e.type === 'ring_out' && e.loser === 'red'), true);
  assert.equal(events.some((e) => e.type === 'god_enemy_respawn'), true);
  assert.equal(state.red.hp, MAX_HP);
  assert.equal(state.red.ringOut, false);
  assert.equal(state.red.dropTimer, DROP_IN_DURATION);
});

test('pickGodRespawnPosition stays away from arena edge and not too close to Blue', () => {
  const state = createInitialSimState();
  const maxArenaR = ARENA_RADIUS - GOD_RESPAWN_EDGE_MARGIN;
  const bluePositions = [
    { x: 0, y: 0 },
    { x: 120, y: 0 },
    { x: -150, y: 90 },
    { x: 0, y: -195 },
  ];

  for (const bp of bluePositions) {
    state.blue.x = bp.x;
    state.blue.y = bp.y;
    for (let i = 0; i < 20; i++) {
      const pos = pickGodRespawnPosition(state.blue);
      assert.ok(Math.hypot(pos.x, pos.y) <= maxArenaR + 1e-6);
      assert.ok(Math.hypot(pos.x - bp.x, pos.y - bp.y) >= GOD_RESPAWN_MIN_DIST - 1e-6);
    }
  }
});

test('energy gain constants are doubled and round-win bonus equals one fifth of bar', () => {
  assert.equal(ENERGY_GAIN_JAB, 1.3);
  assert.equal(ENERGY_GAIN_PUSH, 1.6);
  assert.equal(ENERGY_GAIN_ROUND_WIN, ENERGY_PER_BLOCK);
  assert.equal(ENERGY_GAIN_ROUND_WIN, MAX_ENERGY / 5);
});

test('Blue hit emits energy_gain event in auto mode', () => {
  const state = createInitialSimState();
  state.energy = 20;
  positionCloseForDuel(state);

  const events = stepTicks(
    state,
    10,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'jab' : null }),
    () => idleCmd(Math.PI),
  );

  const gainEv = events.find((e) => e.type === 'energy_gain');
  assert.ok(gainEv && gainEv.type === 'energy_gain');
  assert.equal(gainEv.source, 'jab');
  assert.equal(gainEv.amount, ENERGY_GAIN_JAB);
});

test('winning a round in auto mode grants Blue a 1/5 bar energy boost', () => {
  const state = createInitialSimState();
  groundFighters(state);
  state.energy = 30;
  state.red.x = ARENA_RADIUS + 5;
  state.red.y = 0;

  const events: SimEvent[] = [];
  stepSim(state, idleCmd(0), idleCmd(Math.PI), events);

  assert.equal(state.roundOver, true);
  assert.equal(state.lastWinner, 'blue');
  assert.equal(state.energy, 30 + ENERGY_GAIN_ROUND_WIN);
  const gainEv = events.find((e) => e.type === 'energy_gain');
  assert.ok(gainEv && gainEv.type === 'energy_gain');
  assert.equal(gainEv.source, 'round_win');
  assert.equal(gainEv.amount, ENERGY_GAIN_ROUND_WIN);
});

test('losing a round does not grant Blue round-win bonus energy', () => {
  const state = createInitialSimState();
  groundFighters(state);
  state.energy = 30;
  state.blue.x = ARENA_RADIUS + 5;
  state.blue.y = 0;

  const events: SimEvent[] = [];
  stepSim(state, idleCmd(0), idleCmd(Math.PI), events);

  assert.equal(state.roundOver, true);
  assert.equal(state.lastWinner, 'red');
  assert.equal(state.energy, 30);
  assert.equal(events.some((e) => e.type === 'energy_gain'), false);
});

test('BotAI holds off attacking during enemy windup when block is ready', () => {
  const ai = new BotAI(0);
  const state = createInitialSimState();
  positionCloseForDuel(state, 52);
  state.red.action = 'jab';
  state.red.actionPhase = 'windup';
  state.red.actionElapsed = 0.05;
  state.red.attackSeq = 1;

  // Step a few ticks while enemy is still early in windup; bot should stay free to parry
  for (let i = 0; i < 4; i++) {
    const cmd = ai.decide(state.blue, state.red, true);
    assert.equal(cmd.ability, null);
  }
});

test('BotAI blocks incoming enemy windup near the arena edge', () => {
  const origRandom = Math.random;
  Math.random = () => 0.1;
  try {
    const ai = new BotAI(0);
    const state = createInitialSimState();
    groundFighters(state);
    state.blue.x = ARENA_RADIUS - 30;
    state.blue.y = 0;
    state.red.x = ARENA_RADIUS - 82;
    state.red.y = 0;
    state.red.action = 'push';
    state.red.actionPhase = 'windup';
    state.red.actionElapsed = ABILITY_SPECS.push.windup - 0.10;
    state.red.attackSeq = 2;

    const cmd = ai.decide(state.blue, state.red, true);
    assert.equal(cmd.ability, 'block');
  } finally {
    Math.random = origRandom;
  }
});

test('BotAI immediately punishes a stunned enemy with push when ready', () => {
  const ai = new BotAI(0);
  const state = createInitialSimState();
  positionCloseForDuel(state, 52);
  state.red.hitstun = 0.9;

  const cmd = ai.decide(state.blue, state.red, true);
  assert.equal(cmd.ability, 'push');
});

test('BotAI decays consecutive jab chance and breaks endless jab spam', () => {
  const origRandom = Math.random;
  // Low random value passes 1.0, 0.5, 0.2, then fails 0.0 on the 4th attempt
  Math.random = () => 0.1;
  try {
    const ai = new BotAI(0);
    const state = createInitialSimState();
    positionCloseForDuel(state, 52);
    state.blue.cooldowns.push = 5;
    state.blue.cooldowns.dash = 5;

    const chosen: Array<string | null> = [];
    for (let attempt = 0; attempt < 4; attempt++) {
      // Advance just enough ticks (3 * 0.05s = 0.15s) to pass normal jab delay (0.094s)
      let cmd = ai.decide(state.blue, state.red, true);
      for (let t = 0; t < 3 && cmd.ability === null; t++) {
        cmd = ai.decide(state.blue, state.red, true);
      }
      chosen.push(cmd.ability);
    }

    assert.deepEqual(chosen, ['jab', 'jab', 'jab', null]);
  } finally {
    Math.random = origRandom;
  }
});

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
