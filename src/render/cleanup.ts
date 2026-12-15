import {
  ARENA_RADIUS,
  ELECTROCUTE_DURATION,
  FIGHTER_RADIUS,
  ROUND_END_DELAY,
  SCENE_CONFIG,
} from '../config';
import {
  FighterState,
  RoundEndReason,
  clamp,
  lerpAngle,
  mulberry32,
  normalizeAngle,
} from '../types';
import type { DirtySpot } from './decals';
import type { EnvProp, SpectatorBot, SpectatorSpot } from './environment';
import type { ScrapPart } from './fighters';

export interface CleanupCallbacks {
  onPowerDown?: () => void;
  onPowerUp?: () => void;
  onCameraZoomOut?: () => void;
  onScrubFloor?: (x0: number, y0: number, x1: number, y1: number, radius: number) => void;
  onScrubDust?: (x: number, y: number, vx: number, vy: number) => void;
  onDumpScrap?: (x: number, y: number) => void;
  onFadeRemainingDecals?: (amount: number) => void;
  onFinishDecalsClear?: () => void;
}

interface Vec2 {
  x: number;
  y: number;
}

interface BotPathPlan {
  botIndex: number;
  isCleaner: boolean;
  waypoints: Vec2[];
  cumDist: number[];
  totalDist: number;
  dumpDist: number;
  startTime: number;
  endTime: number;
  assignedScrap: ScrapPart[];
  dumped: boolean;
  scrubDustCooldown: number;
  targetSpot: SpectatorSpot;
}

const GENERATOR_X = SCENE_CONFIG.generatorX;
const GENERATOR_Y = SCENE_CONFIG.generatorY;

const POWER_DOWN_DURATION = 0.28;
const POWER_UP_DURATION = 0.30;
const POWER_UP_LEAD = 0.38;
const CLEANUP_END_MARGIN = 0.42;
const CLEANER_SCRUB_RADIUS = 30;
const SCRAP_PICKUP_RADIUS = 30;

function smoothStep(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

function buildPolylineMetrics(points: Vec2[]): { cumDist: number[]; totalDist: number } {
  const cumDist: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    cumDist.push(total);
  }
  return { cumDist, totalDist: total };
}

function samplePolyline(
  points: readonly Vec2[],
  cumDist: readonly number[],
  dist: number,
): { x: number; y: number; tangentAngle: number } {
  if (points.length === 0) return { x: 0, y: 0, tangentAngle: 0 };
  if (points.length === 1 || dist <= 0) {
    const p0 = points[0];
    const p1 = points[Math.min(1, points.length - 1)];
    return {
      x: p0.x,
      y: p0.y,
      tangentAngle: Math.atan2(p1.y - p0.y, p1.x - p0.x),
    };
  }
  const total = cumDist[cumDist.length - 1];
  if (dist >= total) {
    const pLast = points[points.length - 1];
    const pPrev = points[points.length - 2];
    return {
      x: pLast.x,
      y: pLast.y,
      tangentAngle: Math.atan2(pLast.y - pPrev.y, pLast.x - pPrev.x),
    };
  }

  for (let i = 1; i < cumDist.length; i++) {
    if (dist <= cumDist[i]) {
      const segLen = Math.max(0.0001, cumDist[i] - cumDist[i - 1]);
      const localT = (dist - cumDist[i - 1]) / segLen;
      const a = points[i - 1];
      const b = points[i];
      return {
        x: a.x + (b.x - a.x) * localT,
        y: a.y + (b.y - a.y) * localT,
        tangentAngle: Math.atan2(b.y - a.y, b.x - a.x),
      };
    }
  }

  const last = points[points.length - 1];
  return { x: last.x, y: last.y, tangentAngle: 0 };
}

function appendOuterArc(
  waypoints: Vec2[],
  fromAngle: number,
  fromRadius: number,
  toAngle: number,
  toRadius: number,
): void {
  const diff = normalizeAngle(toAngle - fromAngle);
  const absDiff = Math.abs(diff);
  if (absDiff <= 0.45) return;

  const steps = Math.max(1, Math.ceil(absDiff / 0.42));
  const minOuterR = ARENA_RADIUS + 58;
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const ang = fromAngle + diff * t;
    const r = Math.max(minOuterR, fromRadius + (toRadius - fromRadius) * t);
    waypoints.push({ x: Math.cos(ang) * r, y: Math.sin(ang) * r });
  }
}

function isBlockedDumpPoint(x: number, y: number, props: readonly EnvProp[]): boolean {
  if (Math.hypot(x - GENERATOR_X, y - GENERATOR_Y) < 54) return true;
  if (Math.hypot(x + 295, y + 265) < 38 || Math.hypot(x - 295, y + 265) < 38) return true;
  for (const p of props) {
    if (Math.hypot(x - p.x, y - p.y) < 36) return true;
  }
  return false;
}

function pickClearDumpPoint(
  preferredAngle: number,
  rng: () => number,
  props: readonly EnvProp[],
): { x: number; y: number; angle: number; radius: number } {
  for (let attempt = 0; attempt < 16; attempt++) {
    const spread = attempt === 0 ? 0 : (attempt % 2 === 0 ? 1 : -1) * Math.ceil(attempt / 2) * 0.14;
    const ang = normalizeAngle(preferredAngle + spread);
    const radius = ARENA_RADIUS + 56 + rng() * 26;
    const x = Math.cos(ang) * radius;
    const y = Math.sin(ang) * radius;
    if (!isBlockedDumpPoint(x, y, props)) {
      return { x, y, angle: ang, radius };
    }
  }
  const radius = ARENA_RADIUS + 64;
  return {
    x: Math.cos(preferredAngle) * radius,
    y: Math.sin(preferredAngle) * radius,
    angle: preferredAngle,
    radius,
  };
}

/**
 * Orchestrates the end-of-round arena maintenance sequence:
 * 1. Shuts off the electrified perimeter rim after the victory/electrocution beat
 * 2. Sends spectator bots onto the arena to pick up all scrap and scrub floor decals
 * 3. Guides bots out past the arena edge to dump all scrap in the outer scrapyard
 * 4. Moves every bot smoothly into its new random perimeter spot before powering the rim back on
 */
export class ArenaCleanupController {
  private active = false;
  private elapsed = 0;
  private powerDownStart = 0.65;
  private cleanupStart = 0.85;
  private cleanupEnd = ROUND_END_DELAY - CLEANUP_END_MARGIN;
  private powerUpStart = ROUND_END_DELAY - POWER_UP_LEAD;

  private powerDownEmitted = false;
  private powerUpEmitted = false;
  private cameraPulledOut = false;
  private planCreated = false;
  private decalsFinalCleared = false;

  private plans: BotPathPlan[] = [];
  private rng = mulberry32(48271);

  isActive(): boolean {
    return this.active;
  }

  getRimPower(): number {
    if (!this.active) return 1;
    if (this.elapsed < this.powerDownStart) return 1;
    if (this.elapsed < this.powerDownStart + POWER_DOWN_DURATION) {
      const t = (this.elapsed - this.powerDownStart) / POWER_DOWN_DURATION;
      return clamp(1 - t, 0, 1);
    }
    if (this.elapsed < this.powerUpStart) return 0;
    if (this.elapsed < this.powerUpStart + POWER_UP_DURATION) {
      const t = (this.elapsed - this.powerUpStart) / POWER_UP_DURATION;
      return clamp(t, 0, 1);
    }
    return 1;
  }

  reset(): void {
    this.active = false;
    this.elapsed = 0;
    this.powerDownEmitted = false;
    this.powerUpEmitted = false;
    this.cameraPulledOut = false;
    this.planCreated = false;
    this.decalsFinalCleared = false;
    this.plans = [];
  }

  startRoundEnd(reason: RoundEndReason): void {
    this.active = true;
    this.elapsed = 0;
    this.powerDownStart = reason === 'ring_out' ? ELECTROCUTE_DURATION : 0.65;
    this.cleanupStart = this.powerDownStart + 0.18;
    this.cleanupEnd = Math.max(this.cleanupStart + 1.4, ROUND_END_DELAY - CLEANUP_END_MARGIN);
    this.powerUpStart = Math.max(this.cleanupEnd + 0.02, ROUND_END_DELAY - POWER_UP_LEAD);

    this.powerDownEmitted = false;
    this.powerUpEmitted = false;
    this.cameraPulledOut = false;
    this.planCreated = false;
    this.decalsFinalCleared = false;
    this.plans = [];
  }

  private buildPlan(
    spectators: SpectatorBot[],
    nextSpots: SpectatorSpot[],
    scrapParts: ScrapPart[],
    dirtySpots: readonly DirtySpot[],
    props: readonly EnvProp[],
  ): void {
    this.plans = [];
    if (spectators.length === 0) return;

    const arenaScrap = scrapParts.filter((p) => p.status === 'arena' && p.alpha > 0.05);
    const cleanerCount = Math.min(
      spectators.length,
      Math.max(14, Math.min(20, 13 + Math.ceil(arenaScrap.length / 2))),
    );

    // Choose front-row bots closest to the arena edge as cleaners
    const rankedIndices = spectators
      .map((s, idx) => ({ idx, r: Math.hypot(s.x, s.y) }))
      .sort((a, b) => a.r - b.r);

    const cleanerIndices = rankedIndices.slice(0, cleanerCount).map((e) => e.idx);
    const outerIndices = rankedIndices.slice(cleanerCount).map((e) => e.idx);

    // Assign every arena scrap part to a cleaner bot (balancing distance and load)
    const scrapBuckets = new Map<number, ScrapPart[]>();
    for (const idx of cleanerIndices) {
      scrapBuckets.set(idx, []);
    }
    for (const part of arenaScrap) {
      let bestIdx = cleanerIndices[0];
      let bestScore = Infinity;
      for (const idx of cleanerIndices) {
        const bot = spectators[idx];
        const bucket = scrapBuckets.get(idx)!;
        const dist = Math.hypot(part.x - bot.x, part.y - bot.y);
        const score = dist + bucket.length * 65;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      }
      scrapBuckets.get(bestIdx)!.push(part);
    }

    // Build interior sweep targets from recorded dirty spots + full-disk coverage points
    const sweepTargets: Vec2[] = dirtySpots.map((d) => ({ x: d.x, y: d.y }));
    const coveragePoints: Vec2[] = [{ x: 0, y: 0 }];
    for (let ring = 0; ring < 2; ring++) {
      const r = ring === 0 ? ARENA_RADIUS * 0.42 : ARENA_RADIUS * 0.76;
      const count = ring === 0 ? 6 : 10;
      const phase = this.rng() * Math.PI * 2;
      for (let k = 0; k < count; k++) {
        const a = phase + (k / count) * Math.PI * 2;
        coveragePoints.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
      }
    }
    for (const cp of coveragePoints) {
      if (!sweepTargets.some((t) => Math.hypot(t.x - cp.x, t.y - cp.y) < 38)) {
        sweepTargets.push(cp);
      }
    }

    const sweepBuckets = new Map<number, Vec2[]>();
    for (const idx of cleanerIndices) {
      sweepBuckets.set(idx, []);
    }
    for (const pt of sweepTargets) {
      let bestIdx = cleanerIndices[0];
      let bestScore = Infinity;
      for (const idx of cleanerIndices) {
        const bot = spectators[idx];
        const sLoad = (scrapBuckets.get(idx)?.length ?? 0) + (sweepBuckets.get(idx)?.length ?? 0);
        const dist = Math.hypot(pt.x - bot.x, pt.y - bot.y);
        const score = dist + sLoad * 95;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      }
      sweepBuckets.get(bestIdx)!.push(pt);
    }

    // Prepare pool of available next random spectator spots
    const remainingSpots = nextSpots.slice();
    const fallbackSpot = (bot: SpectatorBot): SpectatorSpot => ({
      x: bot.x,
      y: bot.y,
      angle: bot.angle,
      radius: bot.radius,
    });

    const totalWindow = Math.max(1.2, this.cleanupEnd - this.cleanupStart);

    // 1. Build cleaner bot paths (enter -> collect/sweep -> exit past edge -> dump -> park)
    for (let c = 0; c < cleanerIndices.length; c++) {
      const idx = cleanerIndices[c];
      const bot = spectators[idx];
      const assignedScrap = scrapBuckets.get(idx) ?? [];
      const assignedSweeps = sweepBuckets.get(idx) ?? [];

      const startAngle = Math.atan2(bot.y, bot.x);
      const interiorTargets: Vec2[] = [
        ...assignedScrap.map((p) => ({ x: p.x, y: p.y })),
        ...assignedSweeps,
      ];

      // Ensure every cleaner bot sweeps at least one chord across the arena
      if (interiorTargets.length === 0) {
        const crossAngle = normalizeAngle(startAngle + Math.PI + (this.rng() - 0.5) * 0.9);
        interiorTargets.push(
          {
            x: Math.cos(startAngle) * (ARENA_RADIUS * 0.35),
            y: Math.sin(startAngle) * (ARENA_RADIUS * 0.35),
          },
          {
            x: Math.cos(crossAngle) * (ARENA_RADIUS * 0.55),
            y: Math.sin(crossAngle) * (ARENA_RADIUS * 0.55),
          },
        );
      }

      // Order interior targets by nearest-neighbor starting from bot position
      const orderedTargets: Vec2[] = [];
      const pool = interiorTargets.slice();
      let curX = bot.x;
      let curY = bot.y;
      while (pool.length > 0 && orderedTargets.length < 5) {
        let bestI = 0;
        let bestD = Infinity;
        for (let k = 0; k < pool.length; k++) {
          const d = Math.hypot(pool[k].x - curX, pool[k].y - curY);
          if (d < bestD) {
            bestD = d;
            bestI = k;
          }
        }
        const chosen = pool.splice(bestI, 1)[0];
        orderedTargets.push(chosen);
        curX = chosen.x;
        curY = chosen.y;
      }

      const firstTarget = orderedTargets[0];
      const lastTarget = orderedTargets[orderedTargets.length - 1];

      // Entry point just inside the rim between start and first target
      const entryAngle = lerpAngle(
        startAngle,
        Math.atan2(firstTarget.y, firstTarget.x),
        0.22,
      );
      const entryPt: Vec2 = {
        x: Math.cos(entryAngle) * (ARENA_RADIUS - 14),
        y: Math.sin(entryAngle) * (ARENA_RADIUS - 14),
      };

      // Choose exit angle flowing naturally out the far side of the arena
      const lastR = Math.hypot(lastTarget.x, lastTarget.y);
      const naturalExitAngle =
        lastR > 35
          ? Math.atan2(lastTarget.y, lastTarget.x)
          : normalizeAngle(startAngle + Math.PI + (this.rng() - 0.5) * 0.8);
      const dump = pickClearDumpPoint(naturalExitAngle, this.rng, props);

      const exitRimPt: Vec2 = {
        x: Math.cos(dump.angle) * (ARENA_RADIUS - 10),
        y: Math.sin(dump.angle) * (ARENA_RADIUS - 10),
      };

      // Pick a freshly generated random spot near this bot's dump side so parking looks natural
      let targetSpot: SpectatorSpot;
      if (remainingSpots.length > 0) {
        let bestSpotIdx = 0;
        let bestAngDiff = Infinity;
        for (let sIdx = 0; sIdx < remainingSpots.length; sIdx++) {
          const diff = Math.abs(normalizeAngle(remainingSpots[sIdx].angle - dump.angle));
          if (diff < bestAngDiff) {
            bestAngDiff = diff;
            bestSpotIdx = sIdx;
          }
        }
        targetSpot = remainingSpots.splice(bestSpotIdx, 1)[0];
      } else {
        targetSpot = fallbackSpot(bot);
      }

      const waypoints: Vec2[] = [
        { x: bot.x, y: bot.y },
        entryPt,
        ...orderedTargets,
        exitRimPt,
        { x: dump.x, y: dump.y },
      ];
      const dumpWaypointIndex = waypoints.length - 1;

      appendOuterArc(waypoints, dump.angle, dump.radius, targetSpot.angle, targetSpot.radius);
      waypoints.push({ x: targetSpot.x, y: targetSpot.y });

      const { cumDist, totalDist } = buildPolylineMetrics(waypoints);
      const stagger = (c / Math.max(1, cleanerIndices.length)) * 0.24 + this.rng() * 0.08;
      const startTime = this.cleanupStart + stagger;
      const endTime = this.cleanupEnd - this.rng() * 0.08;

      this.plans.push({
        botIndex: idx,
        isCleaner: true,
        waypoints,
        cumDist,
        totalDist,
        dumpDist: cumDist[dumpWaypointIndex],
        startTime,
        endTime: Math.max(startTime + totalWindow * 0.55, endTime),
        assignedScrap,
        dumped: false,
        scrubDustCooldown: this.rng() * 0.12,
        targetSpot,
      });
    }

    // 2. Build outer spectator relocation paths (smooth roll around outside perimeter to new random spots)
    for (let o = 0; o < outerIndices.length; o++) {
      const idx = outerIndices[o];
      const bot = spectators[idx];
      const startAngle = Math.atan2(bot.y, bot.x);
      const startR = Math.hypot(bot.x, bot.y);

      let targetSpot: SpectatorSpot;
      if (remainingSpots.length > 0) {
        // Pick among remaining spots with a bit of randomness so the outer crowd shuffles organically
        const pickIdx = Math.floor(this.rng() * Math.min(remainingSpots.length, 4));
        targetSpot = remainingSpots.splice(pickIdx, 1)[0];
      } else {
        targetSpot = fallbackSpot(bot);
      }

      const waypoints: Vec2[] = [{ x: bot.x, y: bot.y }];
      appendOuterArc(waypoints, startAngle, startR, targetSpot.angle, targetSpot.radius);
      waypoints.push({ x: targetSpot.x, y: targetSpot.y });

      const { cumDist, totalDist } = buildPolylineMetrics(waypoints);
      const startTime = this.cleanupStart + 0.18 + this.rng() * 0.35;
      const endTime = this.cleanupEnd - this.rng() * 0.12;

      this.plans.push({
        botIndex: idx,
        isCleaner: false,
        waypoints,
        cumDist,
        totalDist,
        dumpDist: totalDist + 1,
        startTime,
        endTime: Math.max(startTime + 0.7, endTime),
        assignedScrap: [],
        dumped: true,
        scrubDustCooldown: 0,
        targetSpot,
      });
    }
  }

  private scoopPart(part: ScrapPart, botIndex: number, carriedCount: number): void {
    part.status = 'carried';
    part.carrierId = botIndex;
    part.vx = 0;
    part.vy = 0;
    part.vAngle = 0;
    part.scale = Math.max(part.scale, 0.85);
    part.alpha = 1;
    // Arrange multiple carried pieces in a tight little front pile
    const row = Math.floor(carriedCount / 2);
    const side = carriedCount % 2 === 0 ? -1 : 1;
    part.carryOffsetX = row * 4.5;
    part.carryOffsetY = carriedCount === 0 ? 0 : side * (4.5 + row * 2);
  }

  private dumpBotScrap(
    bot: SpectatorBot,
    botIndex: number,
    scrapParts: ScrapPart[],
    callbacks: CleanupCallbacks,
  ): void {
    const outAngle = Math.atan2(bot.y, bot.x);
    let dumpedAny = false;

    for (const part of scrapParts) {
      if (part.status !== 'carried' || part.carrierId !== botIndex) continue;
      dumpedAny = true;
      part.status = 'dumped';
      part.carrierId = null;

      // Ensure dumped scrap starts safely outside the moat & fence
      const minDumpR = ARENA_RADIUS + 52;
      const partR = Math.hypot(part.x, part.y);
      if (partR < minDumpR) {
        const a = Math.atan2(part.y || bot.y, part.x || bot.x);
        part.x = Math.cos(a) * minDumpR;
        part.y = Math.sin(a) * minDumpR;
      }

      const tossAngle = outAngle + (this.rng() - 0.5) * 0.75;
      const tossSpeed = 38 + this.rng() * 44;
      part.vx = Math.cos(tossAngle) * tossSpeed;
      part.vy = Math.sin(tossAngle) * tossSpeed;
      part.vAngle = (this.rng() - 0.5) * 9;
      part.alpha = 1;
    }

    if (dumpedAny) {
      callbacks.onDumpScrap?.(bot.x, bot.y);
    }
  }

  /**
   * Ensures all bots and scrap are settled at their pre-calculated target spots
   * if a round transition occurs on the same frame as cleanup completion.
   */
  finalize(
    spectators: SpectatorBot[],
    scrapParts: ScrapPart[],
    callbacks: CleanupCallbacks = {},
  ): void {
    if (!this.active) return;

    for (const plan of this.plans) {
      const bot = spectators[plan.botIndex];
      if (!bot) continue;
      if (plan.isCleaner && !plan.dumped) {
        plan.dumped = true;
        this.dumpBotScrap(bot, plan.botIndex, scrapParts, callbacks);
      }
      bot.x = plan.targetSpot.x;
      bot.y = plan.targetSpot.y;
      bot.angle = plan.targetSpot.angle;
      bot.radius = plan.targetSpot.radius;
      bot.jumpOffset = 0;
      bot.cleaning = false;
      bot.moving = false;
    }

    for (const part of scrapParts) {
      if (part.status === 'arena' || part.status === 'carried') {
        const outAng = Math.atan2(part.y || 0.1, part.x || 1);
        const dumpR = ARENA_RADIUS + 60 + this.rng() * 18;
        part.status = 'dumped';
        part.carrierId = null;
        part.x = Math.cos(outAng) * dumpR;
        part.y = Math.sin(outAng) * dumpR;
        part.vx = 0;
        part.vy = 0;
      }
    }

    if (!this.decalsFinalCleared) {
      this.decalsFinalCleared = true;
      callbacks.onFinishDecalsClear?.();
    }
  }

  update(
    dt: number,
    spectators: SpectatorBot[],
    generateNextSpots: () => SpectatorSpot[],
    scrapParts: ScrapPart[],
    dirtySpots: readonly DirtySpot[],
    props: readonly EnvProp[],
    blue: FighterState,
    red: FighterState,
    totalTime: number,
    callbacks: CleanupCallbacks,
    simRoundOverElapsed?: number,
  ): void {
    if (!this.active) return;

    this.elapsed =
      simRoundOverElapsed !== undefined
        ? Math.max(this.elapsed + dt, simRoundOverElapsed)
        : this.elapsed + dt;

    // 1. Trigger rim power-down & camera zoom-out
    if (!this.powerDownEmitted && this.elapsed >= this.powerDownStart) {
      this.powerDownEmitted = true;
      callbacks.onPowerDown?.();
    }
    if (!this.cameraPulledOut && this.elapsed >= this.powerDownStart) {
      this.cameraPulledOut = true;
      callbacks.onCameraZoomOut?.();
    }

    // 2. Build cleanup path plan once the rim has powered down and scrap has settled
    if (!this.planCreated && this.elapsed >= this.cleanupStart) {
      this.planCreated = true;
      const nextSpots = generateNextSpots();
      this.buildPlan(spectators, nextSpots, scrapParts, dirtySpots, props);
    }

    // Surviving fighters on the arena (bots politely steer slightly around them)
    const obstacles: Array<{ x: number; y: number }> = [];
    for (const f of [blue, red]) {
      if (!f.ringOut && f.hp > 0 && Math.hypot(f.x, f.y) < ARENA_RADIUS - 10) {
        obstacles.push({ x: f.x, y: f.y });
      }
    }

    // 3. Advance every bot along its planned route
    if (this.planCreated) {
      const cleanupProgress = clamp(
        (this.elapsed - this.cleanupStart) / Math.max(0.01, this.cleanupEnd - this.cleanupStart),
        0,
        1,
      );

      for (const plan of this.plans) {
        const bot = spectators[plan.botIndex];
        if (!bot) continue;

        const prevX = bot.x;
        const prevY = bot.y;

        if (this.elapsed < plan.startTime) {
          bot.moving = false;
          bot.cleaning = false;
          continue;
        }

        const rawU = (this.elapsed - plan.startTime) / Math.max(0.01, plan.endTime - plan.startTime);
        const u = clamp(rawU, 0, 1);
        const dist = smoothStep(u) * plan.totalDist;
        const sample = samplePolyline(plan.waypoints, plan.cumDist, dist);

        let nx = sample.x;
        let ny = sample.y;

        // Gentle avoidance around surviving celebrating fighter inside the arena
        if (plan.isCleaner && u > 0.05 && u < 0.92 && Math.hypot(nx, ny) < ARENA_RADIUS - 8) {
          const avoidR = FIGHTER_RADIUS + 14;
          for (const obs of obstacles) {
            const dx = nx - obs.x;
            const dy = ny - obs.y;
            const d = Math.hypot(dx, dy);
            if (d < avoidR && d > 0.001) {
              const push = (avoidR - d) * 0.9;
              nx += (dx / d) * push;
              ny += (dy / d) * push;
            }
          }
        }

        bot.x = nx;
        bot.y = ny;
        bot.angle = Math.atan2(bot.y, bot.x);
        bot.radius = Math.hypot(bot.x, bot.y);

        const moveDist = Math.hypot(bot.x - prevX, bot.y - prevY);
        const finished = u >= 0.999;
        bot.moving = !finished && moveDist > 0.05;

        if (bot.moving) {
          const moveHeading = Math.atan2(bot.y - prevY, bot.x - prevX);
          bot.facingAngle = lerpAngle(bot.facingAngle, moveHeading, 1 - Math.exp(-16 * dt));
        } else {
          // Turn back to face the arena center once parked at new random spot
          const toCenter = Math.atan2(-bot.y, -bot.x) + bot.lookJitter * 0.7;
          bot.facingAngle = lerpAngle(bot.facingAngle, toCenter, 1 - Math.exp(-9 * dt));
        }

        // Little hop when vaulting over the moat gap between arena rim and perimeter fence
        const inMoat = bot.radius > ARENA_RADIUS + 2 && bot.radius < ARENA_RADIUS + 46;
        if (plan.isCleaner && inMoat && bot.moving) {
          const moatT = clamp((bot.radius - (ARENA_RADIUS + 2)) / 44, 0, 1);
          bot.jumpOffset = Math.sin(moatT * Math.PI) * 11;
        } else if (bot.jumpOffset > 0 && !inMoat) {
          bot.jumpOffset = Math.max(0, bot.jumpOffset - dt * 65);
        }

        const onArena = bot.radius <= ARENA_RADIUS + 8;
        bot.cleaning = plan.isCleaner && onArena && !finished;

        if (bot.cleaning) {
          bot.scrubPhase += dt * 20;
          bot.armWave = Math.sin(totalTime * 18 + bot.phase);

          // Erase combat floor decals underneath the bot's path
          callbacks.onScrubFloor?.(prevX, prevY, bot.x, bot.y, CLEANER_SCRUB_RADIUS);

          // Subtle cleaning dust puffs
          plan.scrubDustCooldown -= dt;
          if (plan.scrubDustCooldown <= 0 && moveDist > 0.4) {
            plan.scrubDustCooldown = 0.09 + this.rng() * 0.09;
            const backX = -Math.cos(bot.facingAngle);
            const backY = -Math.sin(bot.facingAngle);
            callbacks.onScrubDust?.(
              bot.x + backX * 6 + (this.rng() - 0.5) * 6,
              bot.y + backY * 6 + (this.rng() - 0.5) * 6,
              backX * (18 + this.rng() * 22) + (this.rng() - 0.5) * 16,
              backY * (18 + this.rng() * 22) + (this.rng() - 0.5) * 16,
            );
          }

          // Count currently carried scrap pieces for pile layout
          let carriedCount = 0;
          for (const part of scrapParts) {
            if (part.status === 'carried' && part.carrierId === plan.botIndex) {
              carriedCount += 1;
            }
          }

          // Scoop any nearby arena scrap piece (assigned or opportunistic!)
          for (const part of scrapParts) {
            if (part.status !== 'arena') continue;
            if (Math.hypot(part.x - bot.x, part.y - bot.y) <= SCRAP_PICKUP_RADIUS) {
              this.scoopPart(part, plan.botIndex, carriedCount);
              carriedCount += 1;
            }
          }
        } else if (bot.moving) {
          bot.armWave = Math.sin(totalTime * 10 + bot.phase);
        }

        // Failsafe: when cleaner bot is exiting the rim, make sure any assigned arena scrap is grabbed
        if (plan.isCleaner && !plan.dumped && dist >= plan.dumpDist * 0.72) {
          let carriedCount = 0;
          for (const part of scrapParts) {
            if (part.status === 'carried' && part.carrierId === plan.botIndex) {
              carriedCount += 1;
            }
          }
          for (const part of plan.assignedScrap) {
            if (part.status === 'arena') {
              this.scoopPart(part, plan.botIndex, carriedCount);
              carriedCount += 1;
            }
          }
        }

        // Update positions of all scrap parts carried by this bot
        const cosH = Math.cos(bot.facingAngle);
        const sinH = Math.sin(bot.facingAngle);
        for (const part of scrapParts) {
          if (part.status === 'carried' && part.carrierId === plan.botIndex) {
            const front = 11 * bot.scale + part.carryOffsetX;
            const side = part.carryOffsetY;
            part.x = bot.x + cosH * front - sinH * side;
            part.y = bot.y + sinH * front + cosH * side;
            part.angle = bot.facingAngle + side * 0.1;
          }
        }

        // Dump all carried scrap once the bot clears the arena edge & reaches dump point
        if (plan.isCleaner && !plan.dumped && dist >= plan.dumpDist) {
          plan.dumped = true;
          this.dumpBotScrap(bot, plan.botIndex, scrapParts, callbacks);
        }

        // Snap cleanly to exact target spot once finished
        if (finished) {
          bot.x = plan.targetSpot.x;
          bot.y = plan.targetSpot.y;
          bot.angle = plan.targetSpot.angle;
          bot.radius = plan.targetSpot.radius;
          bot.jumpOffset = 0;
          bot.cleaning = false;
          bot.moving = false;
        }
      }

      // Gently fade any remaining microscopic decal fringes as bots finish sweeping
      if (cleanupProgress > 0.72 && !this.decalsFinalCleared) {
        callbacks.onFadeRemainingDecals?.(dt * 3.8);
      }
    }

    // 4. Finalize cleanup and power the electric rim back up
    if (!this.decalsFinalCleared && this.elapsed >= this.cleanupEnd) {
      this.decalsFinalCleared = true;
      // Failsafe: ensure any stray arena scrap is swept out cleanly
      for (const part of scrapParts) {
        if (part.status === 'arena' || part.status === 'carried') {
          const outAng = Math.atan2(part.y || 0.1, part.x || 1);
          const dumpR = ARENA_RADIUS + 60 + this.rng() * 18;
          part.status = 'dumped';
          part.carrierId = null;
          part.x = Math.cos(outAng) * dumpR;
          part.y = Math.sin(outAng) * dumpR;
          part.vx = 0;
          part.vy = 0;
        }
      }
      callbacks.onFinishDecalsClear?.();
    }

    if (!this.powerUpEmitted && this.elapsed >= this.powerUpStart) {
      this.powerUpEmitted = true;
      callbacks.onPowerUp?.();
    }
  }
}
