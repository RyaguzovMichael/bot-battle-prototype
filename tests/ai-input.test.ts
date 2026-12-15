import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ABILITY_SPECS,
  ARENA_RADIUS,
  GOD_ACTIVATION_DURATION,
  MAX_ENERGY,
  SIM_DT,
} from '../src/config';
import { InputLogic } from '../src/input/inputLogic';
import { BotAI } from '../src/sim/botAi';
import { createInitialSimState } from '../src/sim/match';
import { groundFighters, positionCloseForDuel } from './helpers';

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

