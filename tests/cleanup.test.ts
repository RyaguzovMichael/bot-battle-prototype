import assert from 'node:assert/strict';
import test from 'node:test';

import { ARENA_RADIUS, ELECTROCUTE_DURATION, ROUND_END_DELAY } from '../src/config';
import { ArenaCleanupController, CleanupCallbacks } from '../src/render/cleanup';
import type { DirtySpot } from '../src/render/decals';
import type { SpectatorBot, SpectatorSpot } from '../src/render/environment';
import type { ScrapPart } from '../src/render/fighters';
import { createInitialSimState } from '../src/sim/match';

function makeRingSpectators(count: number, radiusOffset = 62, angleShift = 0): SpectatorBot[] {
  const bots: SpectatorBot[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + angleShift;
    const radius = ARENA_RADIUS + radiusOffset + (i % 3) * 24;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    bots.push({
      angle,
      radius,
      x,
      y,
      facingAngle: Math.atan2(-y, -x),
      kind: 'boxy',
      bodyColor: '#293241',
      eyeColor: '#FCD34D',
      phase: i * 0.5,
      lookJitter: 0,
      scale: 1,
      jumpOffset: 0,
      jumpVel: 0,
      armWave: 0,
      excitement: 0,
      weldTimer: 1,
      cleaning: false,
      moving: false,
      scrubPhase: 0,
    });
  }
  return bots;
}

function makeNextSpots(count: number, angleShift = 0.85): SpectatorSpot[] {
  const spots: SpectatorSpot[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + angleShift;
    const radius = ARENA_RADIUS + 70 + (i % 4) * 18;
    spots.push({
      angle,
      radius,
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
    });
  }
  return spots;
}

function makeArenaScrap(positions: Array<{ x: number; y: number }>): ScrapPart[] {
  return positions.map((pos, idx) => ({
    x: pos.x,
    y: pos.y,
    vx: 0,
    vy: 0,
    angle: idx * 0.4,
    vAngle: 0,
    kind: idx % 2 === 0 ? 'chassis_left' : 'bolt',
    owner: 'red',
    scale: 1,
    alpha: 1,
    status: 'arena',
    carrierId: null,
    carryOffsetX: 0,
    carryOffsetY: 0,
  }));
}

function advanceCleanup(
  controller: ArenaCleanupController,
  duration: number,
  spectators: SpectatorBot[],
  nextSpots: SpectatorSpot[],
  scrap: ScrapPart[],
  dirtySpots: DirtySpot[],
  callbacks: CleanupCallbacks = {},
  dt = 0.05,
): void {
  const sim = createInitialSimState();
  sim.blue.dropTimer = 0;
  sim.red.dropTimer = 0;
  sim.red.hp = 0;
  let totalTime = 0;
  const steps = Math.round(duration / dt);
  for (let i = 0; i < steps; i++) {
    totalTime += dt;
    controller.update(
      dt,
      spectators,
      () => nextSpots,
      scrap,
      dirtySpots,
      [],
      sim.blue,
      sim.red,
      totalTime,
      callbacks,
    );
  }
}

test('rim stays energized during ring-out electrocution and powers off afterward', () => {
  const controller = new ArenaCleanupController();
  const spectators = makeRingSpectators(16);
  const nextSpots = makeNextSpots(16);

  controller.startRoundEnd('ring_out');

  // Midway through electrocution: rim must still be fully powered
  advanceCleanup(controller, ELECTROCUTE_DURATION * 0.5, spectators, nextSpots, [], []);
  assert.equal(controller.getRimPower(), 1);

  // After electrocution + power-down ramp: rim is completely off
  advanceCleanup(controller, ELECTROCUTE_DURATION * 0.5 + 0.35, spectators, nextSpots, [], []);
  assert.equal(controller.getRimPower(), 0);
});

test('rim powers down on KO and restores full power before round end completes', () => {
  const controller = new ArenaCleanupController();
  const spectators = makeRingSpectators(16);
  const nextSpots = makeNextSpots(16);
  let powerDownCount = 0;
  let powerUpCount = 0;
  const callbacks: CleanupCallbacks = {
    onPowerDown: () => {
      powerDownCount += 1;
    },
    onPowerUp: () => {
      powerUpCount += 1;
    },
  };

  controller.startRoundEnd('ko');
  advanceCleanup(controller, 1.2, spectators, nextSpots, [], [], callbacks);
  assert.equal(controller.getRimPower(), 0);
  assert.equal(powerDownCount, 1);
  assert.equal(powerUpCount, 0);

  advanceCleanup(controller, ROUND_END_DELAY - 1.2, spectators, nextSpots, [], [], callbacks);
  assert.equal(controller.getRimPower(), 1);
  assert.equal(powerUpCount, 1);
});

test('cleaner bots enter the arena and scrub decals while the rim is off', () => {
  const controller = new ArenaCleanupController();
  const spectators = makeRingSpectators(20);
  const nextSpots = makeNextSpots(20);
  const dirtySpots: DirtySpot[] = [
    { x: -60, y: 20, radius: 26 },
    { x: 75, y: -45, radius: 30 },
  ];
  let scrubCalls = 0;
  let maxBotsInsideArena = 0;

  controller.startRoundEnd('ko');
  const sim = createInitialSimState();
  sim.red.hp = 0;

  let totalTime = 0;
  for (let i = 0; i < 65; i++) {
    totalTime += 0.05;
    controller.update(
      0.05,
      spectators,
      () => nextSpots,
      [],
      dirtySpots,
      [],
      sim.blue,
      sim.red,
      totalTime,
      {
        onScrubFloor: () => {
          scrubCalls += 1;
        },
      },
    );
    const inside = spectators.filter((s) => Math.hypot(s.x, s.y) < ARENA_RADIUS - 10).length;
    maxBotsInsideArena = Math.max(maxBotsInsideArena, inside);
  }

  assert.ok(maxBotsInsideArena >= 8, `expected bots inside arena, saw ${maxBotsInsideArena}`);
  assert.ok(scrubCalls > 20, `expected floor scrub calls, saw ${scrubCalls}`);
});

test('cleaner bots collect all arena scrap and leave it dumped outside the arena', () => {
  const controller = new ArenaCleanupController();
  const spectators = makeRingSpectators(20);
  const nextSpots = makeNextSpots(20);
  const scrap = makeArenaScrap([
    { x: -80, y: -30 },
    { x: 10, y: 50 },
    { x: 95, y: -40 },
    { x: -20, y: -110 },
    { x: 60, y: 90 },
  ]);
  let dumpEvents = 0;

  controller.startRoundEnd('ko');
  advanceCleanup(controller, ROUND_END_DELAY, spectators, nextSpots, scrap, [], {
    onDumpScrap: () => {
      dumpEvents += 1;
    },
  });

  assert.ok(dumpEvents > 0);
  for (const part of scrap) {
    assert.equal(part.status, 'dumped');
    assert.equal(part.carrierId, null);
    assert.ok(
      Math.hypot(part.x, part.y) > ARENA_RADIUS + 40,
      `expected dumped scrap outside arena moat, got r=${Math.hypot(part.x, part.y)}`,
    );
  }
});

test('all spectators relocate outside the arena into their new random spots before power-up', () => {
  const controller = new ArenaCleanupController();
  const spectators = makeRingSpectators(20, 60, 0);
  const initialPositions = spectators.map((s) => ({ x: s.x, y: s.y }));
  const nextSpots = makeNextSpots(20, 1.1);

  controller.startRoundEnd('timeout');
  advanceCleanup(controller, ROUND_END_DELAY, spectators, nextSpots, [], []);

  let movedCount = 0;
  for (let i = 0; i < spectators.length; i++) {
    const s = spectators[i];
    assert.ok(
      Math.hypot(s.x, s.y) >= ARENA_RADIUS + 44,
      `expected bot ${i} parked outside perimeter, got r=${Math.hypot(s.x, s.y)}`,
    );
    assert.equal(s.cleaning, false);
    assert.equal(s.moving, false);
    if (Math.hypot(s.x - initialPositions[i].x, s.y - initialPositions[i].y) > 5) {
      movedCount += 1;
    }
  }
  assert.equal(movedCount, spectators.length);
});

test('reset immediately cancels active cleanup and restores full rim power', () => {
  const controller = new ArenaCleanupController();
  const spectators = makeRingSpectators(16);
  const nextSpots = makeNextSpots(16);

  controller.startRoundEnd('ko');
  advanceCleanup(controller, 1.2, spectators, nextSpots, [], []);
  assert.equal(controller.isActive(), true);
  assert.equal(controller.getRimPower(), 0);

  controller.reset();
  assert.equal(controller.isActive(), false);
  assert.equal(controller.getRimPower(), 1);
});
