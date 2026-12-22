import assert from 'node:assert/strict';
import test from 'node:test';
import type { DecalLayer } from '../src/render/decals';
import { FighterRenderer } from '../src/render/fighters';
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

function stepVisualFrames(
  renderer: FighterRenderer,
  fighter: ReturnType<typeof createDuelState>['blue'],
  frames: number,
  dt = 1 / 60,
): void {
  const vfx = createStubVfx();
  const decals = createStubDecals();
  for (let i = 0; i < frames; i++) {
    renderer.updateFighterVisual(dt, fighter, false, vfx, decals);
  }
}

test('FighterRenderer scales footStride gently at very low creep speed and reaches full visible stride during combat movement', () => {
  const state = createDuelState();
  const renderer = new FighterRenderer();

  state.blue.vx = 25;
  state.blue.vy = 0;
  state.blue.speed = 25;
  stepVisualFrames(renderer, state.blue, 60);

  const creepStride = renderer.getVisual('blue').footStride;
  assert.ok(creepStride > 0.1 && creepStride < 0.45, `expected gentle creep stride, got ${creepStride}`);

  state.blue.vx = 90;
  state.blue.speed = 90;
  stepVisualFrames(renderer, state.blue, 60);

  const combatStride = renderer.getVisual('blue').footStride;
  assert.ok(combatStride > 0.95, `expected full visible stride during combat speed, got ${combatStride}`);
});

test('FighterRenderer preserves visible stride smoothly across sudden 180-degree velocity reversals without flipping yaw', () => {
  const state = createDuelState();
  const renderer = new FighterRenderer();

  state.blue.lookAngle = 0;
  state.blue.vx = 140;
  state.blue.vy = 0;
  state.blue.speed = 140;
  stepVisualFrames(renderer, state.blue, 60);

  state.blue.vx = -140;
  stepVisualFrames(renderer, state.blue, 15);

  const visual = renderer.getVisual('blue');
  assert.ok(visual.footStride > 0.95, `expected stride to stay visible on reversal, got ${visual.footStride}`);
  assert.ok(visual.footSpeed > 120, `expected scalar footSpeed not to cancel on reversal, got ${visual.footSpeed}`);
  assert.ok(Math.abs(visual.footYaw) < 1e-6);
});

test('FighterRenderer keeps footYaw gently bounded during pure sideways strafing', () => {
  const state = createDuelState();
  const renderer = new FighterRenderer();

  state.blue.lookAngle = 0;
  state.blue.vx = 0;
  state.blue.vy = 170;
  state.blue.speed = 170;
  stepVisualFrames(renderer, state.blue, 90);

  const yaw = renderer.getVisual('blue').footYaw;
  assert.ok(yaw > 0.12 && yaw <= 0.21, `expected bounded positive strafe yaw, got ${yaw}`);
});

test('FighterRenderer relaxes footStride toward rest during active dash', () => {
  const state = createDuelState();
  const renderer = new FighterRenderer();

  state.blue.vx = 170;
  state.blue.vy = 0;
  state.blue.speed = 170;
  stepVisualFrames(renderer, state.blue, 60);
  const walkingStride = renderer.getVisual('blue').footStride;
  assert.ok(walkingStride > 0.95);

  state.blue.action = 'dash';
  state.blue.actionPhase = 'active';
  state.blue.vx = 560;
  state.blue.speed = 560;
  stepVisualFrames(renderer, state.blue, 30);

  const dashingStride = renderer.getVisual('blue').footStride;
  assert.ok(dashingStride < walkingStride * 0.4, `expected stride to relax during dash, got ${dashingStride}`);
});

test('FighterRenderer relaxes footStride toward rest while skidding in heavy hitstun', () => {
  const state = createDuelState();
  const renderer = new FighterRenderer();

  state.blue.vx = 170;
  state.blue.vy = 0;
  state.blue.speed = 170;
  stepVisualFrames(renderer, state.blue, 60);

  state.blue.hitstun = 0.5;
  state.blue.vx = -420;
  state.blue.speed = 420;
  stepVisualFrames(renderer, state.blue, 35);

  const skidStride = renderer.getVisual('blue').footStride;
  assert.ok(skidStride < 0.35, `expected stride to decay during heavy hitstun skid, got ${skidStride}`);
});

test('FighterRenderer caps footPhase cadence smoothly at elevated movement speeds', () => {
  const state = createDuelState();
  const renderer = new FighterRenderer();

  state.blue.vx = 400;
  state.blue.vy = 0;
  state.blue.speed = 400;
  stepVisualFrames(renderer, state.blue, 90);

  const phaseBefore = renderer.getVisual('blue').footPhase;
  stepVisualFrames(renderer, state.blue, 60);
  const deltaPerSec = renderer.getVisual('blue').footPhase - phaseBefore;

  assert.ok(
    deltaPerSec > 13 && deltaPerSec <= 16.5,
    `expected calm capped angular speed (~16 rad/s), got ${deltaPerSec}`,
  );
});

test('FighterRenderer preserves surviving fighter foot state across beginNextRound', () => {
  const state = createDuelState();
  const renderer = new FighterRenderer();

  state.blue.vx = 170;
  state.blue.speed = 170;
  stepVisualFrames(renderer, state.blue, 45);
  const phaseBefore = renderer.getVisual('blue').footPhase;
  const strideBefore = renderer.getVisual('blue').footStride;

  renderer.beginNextRound(false, true);

  assert.equal(renderer.getVisual('blue').footPhase, phaseBefore);
  assert.equal(renderer.getVisual('blue').footStride, strideBefore);
  assert.equal(renderer.getVisual('red').footStride, 0);
});
