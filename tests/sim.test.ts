import assert from 'node:assert/strict';
import test from 'node:test';

import { BotAI } from '../src/botAi';
import { createInitialSimState, resetRound, stepSim } from '../src/sim';
import {
  ABILITY_SPECS,
  ARENA_RADIUS,
  ControlCommand,
  ENERGY_GAIN_JAB,
  ENERGY_GAIN_PUSH,
  GOD_ACTION_ENERGY_COST,
  GOD_ACTIVATION_DURATION,
  GOD_BLAST_KNOCKBACK,
  GOD_DASH_CD_MULT,
  GOD_INCOMING_KB_MULT,
  GOD_JAB_DAMAGE,
  GOD_MOVE_SPEED_MULT,
  GOD_PASSIVE_DRAIN_PER_SEC,
  GOD_PUSH_BLOCKED_KB_MULT,
  GOD_PUSH_KB_MULT,
  MAX_ENERGY,
  SIM_DT,
  SimEvent,
  SimState,
  clamp,
} from '../src/types';

function idleCmd(lookAngle = 0): ControlCommand {
  return { moveX: 0, moveY: 0, lookAngle, ability: null };
}

function positionCloseForDuel(state: SimState, dist = 52): void {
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

test('initial energy starts at 0 and charges on Blue unblocked jab in auto mode', () => {
  const state = createInitialSimState();
  assert.equal(state.energy, 0);
  positionCloseForDuel(state);

  const events = stepTicks(
    state,
    8,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'jab' : null }),
    () => idleCmd(Math.PI),
  );

  assert.equal(events.some((e) => e.type === 'hit' && e.attacker === 'blue'), true);
  assert.ok(Math.abs(state.energy - ENERGY_GAIN_JAB) < 1e-9);
});

test('energy charges on Blue unblocked push in auto mode', () => {
  const state = createInitialSimState();
  positionCloseForDuel(state);

  const events = stepTicks(
    state,
    10,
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
    8,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'jab' : null }),
    () => idleCmd(Math.PI),
  );

  assert.equal(state.energy, MAX_ENERGY);
  assert.equal(events.filter((e) => e.type === 'energy_full').length, 1);
});

test('energy does not charge when Red hits Blue in auto mode', () => {
  const state = createInitialSimState();
  positionCloseForDuel(state);

  const events = stepTicks(
    state,
    8,
    () => idleCmd(0),
    (i) => ({ ...idleCmd(Math.PI), ability: i === 0 ? 'jab' : null }),
  );

  assert.equal(events.some((e) => e.type === 'hit' && e.attacker === 'red'), true);
  assert.equal(state.energy, 0);
});

test('energy does not charge when Blue attack is blocked by Red', () => {
  const state = createInitialSimState();
  positionCloseForDuel(state);

  const events = stepTicks(
    state,
    8,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'jab' : null }),
    (i) => ({ ...idleCmd(Math.PI), ability: i === 4 ? 'block' : null }),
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

test('energy and godMode clear on full match reset', () => {
  const state = createInitialSimState();
  state.energy = 85;
  state.godMode = true;
  state.blue.godMode = true;
  state.blueOverriding = true;

  resetRound(state, true);

  assert.equal(state.energy, 0);
  assert.equal(state.godMode, false);
  assert.equal(state.blue.godMode, false);
  assert.equal(state.blueOverriding, false);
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

test('God Mode jab deals GOD_JAB_DAMAGE on unblocked hit', () => {
  const state = createInitialSimState();
  activateGodModeImmediately(state);
  positionCloseForDuel(state);
  const startHp = state.red.hp;

  const events = stepTicks(
    state,
    8,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'jab' : null }),
    () => idleCmd(Math.PI),
  );

  const hitEvent = events.find((e) => e.type === 'hit' && e.attacker === 'blue');
  assert.ok(hitEvent && hitEvent.type === 'hit');
  assert.equal(hitEvent.damage, GOD_JAB_DAMAGE);
  assert.equal(state.red.hp, startHp - GOD_JAB_DAMAGE);
});

test('God Mode push deals 1.5x knockback on unblocked hit', () => {
  const state = createInitialSimState();
  activateGodModeImmediately(state);
  positionCloseForDuel(state);

  const events = stepTicks(
    state,
    9,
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
    9,
    (i) => ({ ...idleCmd(0), ability: i === 0 ? 'push' : null }),
    (i) => ({ ...idleCmd(Math.PI), ability: i === 5 ? 'block' : null }),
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
    7,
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

test('God Mode doubles block active duration to 0.80s', () => {
  const state = createInitialSimState();
  activateGodModeImmediately(state);

  // Step 10 ticks (0.50s): normal block active is 0.40s, God Mode is 0.80s
  stepTicks(
    state,
    10,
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
  assert.equal(state.blueOverriding, false);
  assert.equal(endEvents.some((e) => e.type === 'god_mode_end'), true);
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
