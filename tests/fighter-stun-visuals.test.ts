import assert from 'node:assert/strict';
import test from 'node:test';
import { BLOCK_COUNTER_STUN } from '../src/config';
import type { DecalLayer } from '../src/render/decals';
import { FighterRenderer, computeStunEyePower } from '../src/render/fighters';
import type { VfxSystem } from '../src/render/vfx';
import { createInitialSimState } from '../src/sim/match';
import { positionCloseForDuel } from './helpers';

function createDuelState() {
  const state = createInitialSimState();
  positionCloseForDuel(state);
  return state;
}

function createStubVfx(): VfxSystem {
  return {
    addParticle() {},
    addSmoke() {},
    spawnGhost() {},
  } as unknown as VfxSystem;
}

function createStubDecals(): DecalLayer {
  return {
    stampSkidScuff() {},
  } as unknown as DecalLayer;
}

test('computeStunEyePower returns full brightness when fighter is not stunned', () => {
  const state = createDuelState();
  const renderer = new FighterRenderer();
  const visual = renderer.getVisual('blue');

  assert.equal(computeStunEyePower(state.blue, visual), 1);
});

test('computeStunEyePower turns eyes completely off during the main stun window', () => {
  const state = createDuelState();
  state.blue.hitstun = 0.6;
  const renderer = new FighterRenderer();
  const visual = renderer.getVisual('blue');
  visual.stunActive = true;
  visual.stunElapsed = 0.25;

  assert.equal(computeStunEyePower(state.blue, visual), 0);
});

test('computeStunEyePower ramps eye power back up during the final reboot window', () => {
  const state = createDuelState();
  state.blue.hitstun = 0.06;
  const renderer = new FighterRenderer();
  const visual = renderer.getVisual('blue');
  visual.stunActive = true;
  visual.stunElapsed = 0.94;

  const power = computeStunEyePower(state.blue, visual);
  assert.ok(power > 0.8 && power <= 1);
});

test('FighterRenderer activates stun visual state on blocked impulse when hitstun is active', () => {
  const state = createDuelState();
  state.blue.hitstun = BLOCK_COUNTER_STUN;
  const renderer = new FighterRenderer();

  renderer.applyBlockedImpulse('blue', 'red', 1, 0);
  renderer.updateFighterVisual(0.016, state.blue, false, createStubVfx(), createStubDecals());

  assert.equal(renderer.getVisual('blue').stunActive, true);
});

test('FighterRenderer does not activate stun visual state for short jab hitstun', () => {
  const state = createDuelState();
  state.blue.hitstun = 0.12;
  const renderer = new FighterRenderer();

  renderer.updateFighterVisual(0.016, state.blue, false, createStubVfx(), createStubDecals());

  assert.equal(renderer.getVisual('blue').stunActive, false);
});

test('FighterRenderer does not activate stun visual state when attacker is immune to counter-stun', () => {
  const state = createDuelState();
  state.blue.godMode = true;
  state.blue.hitstun = 0;
  const renderer = new FighterRenderer();

  renderer.applyBlockedImpulse('blue', 'red', 1, 0);
  renderer.updateFighterVisual(0.016, state.blue, false, createStubVfx(), createStubDecals());

  assert.equal(renderer.getVisual('blue').stunActive, false);
});

test('FighterRenderer clears stun visual state when hitstun expires', () => {
  const state = createDuelState();
  state.blue.hitstun = BLOCK_COUNTER_STUN;
  const renderer = new FighterRenderer();
  const vfx = createStubVfx();
  const decals = createStubDecals();

  renderer.applyBlockedImpulse('blue', 'red', 1, 0);
  renderer.updateFighterVisual(0.016, state.blue, false, vfx, decals);
  assert.equal(renderer.getVisual('blue').stunActive, true);

  state.blue.hitstun = 0;
  renderer.updateFighterVisual(0.016, state.blue, false, vfx, decals);
  assert.equal(renderer.getVisual('blue').stunActive, false);
});

test('FighterRenderer clears stun visual state when round is over', () => {
  const state = createDuelState();
  state.blue.hitstun = 0.8;
  const renderer = new FighterRenderer();
  const vfx = createStubVfx();
  const decals = createStubDecals();

  renderer.applyBlockedImpulse('blue', 'red', 1, 0);
  renderer.updateFighterVisual(0.016, state.blue, false, vfx, decals, false);
  assert.equal(renderer.getVisual('blue').stunActive, true);

  renderer.updateFighterVisual(0.016, state.blue, false, vfx, decals, true);
  assert.equal(renderer.getVisual('blue').stunActive, false);
});

test('FighterRenderer relaxes hand posture while stunned', () => {
  const state = createDuelState();
  const renderer = new FighterRenderer();
  const normalPose = renderer.computeTargetPose(state.blue, false);

  state.blue.hitstun = BLOCK_COUNTER_STUN;
  renderer.applyBlockedImpulse('blue', 'red', 1, 0);
  renderer.updateFighterVisual(0.016, state.blue, false, createStubVfx(), createStubDecals());
  const stunnedPose = renderer.computeTargetPose(state.blue, false);

  assert.ok(stunnedPose.leftX < normalPose.leftX);
  assert.ok(stunnedPose.rightX < normalPose.rightX);
});

test('FighterRenderer interpolates decaying hitstun smoothly between sim ticks', () => {
  const state = createDuelState();
  const prev = { ...state.blue, hitstun: 0.5 };
  const curr = { ...state.blue, hitstun: 0.45 };
  const renderer = new FighterRenderer();

  const mid = renderer.interpolateFighter(prev, curr, 0.5);

  assert.ok(Math.abs(mid.hitstun - 0.475) < 1e-6);
});
