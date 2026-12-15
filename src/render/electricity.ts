import {
  ARENA_RADIUS,
  EDGE_DANGER_THRESHOLD,
  FIGHTER_RADIUS,
  GOD_ACTIVATION_DURATION,
  PALETTE,
  SCENE_CONFIG,
} from '../config';
import { FighterId, FighterState, clamp, mulberry32, normalizeAngle } from '../types';
import type { FighterRenderPose, FighterVisual } from './fighters';

export interface RimSegmentState {
  index: number;
  a0: number;
  a1: number;
  midAngle: number;
  baseOffsets: number[];
  tremorCooldown: number;
  tremorRemaining: number;
  tremorDuration: number;
  tremorSeed: number;
}

export interface SegmentDangerInfo {
  danger: number;
  proximity: number;
  target: FighterState | null;
}

interface BlockLightningArc {
  fromX: number;
  fromY: number;
  attacker: FighterId;
  color: string;
  age: number;
  life: number;
}

const RIM_SEGMENTS = SCENE_CONFIG.rimSegments;
const RIM_SEGMENT_GAP = SCENE_CONFIG.rimSegmentGap;
const RIM_ARC_STEPS = SCENE_CONFIG.rimArcSteps;
const GENERATOR_X = SCENE_CONFIG.generatorX;
const GENERATOR_Y = SCENE_CONFIG.generatorY;

/**
 * Draws a crisp two-pass electric zigzag polyline (soft outer glow + white-hot core).
 */
export function drawLightningPolyline(
  ctx: CanvasRenderingContext2D,
  points: ReadonlyArray<{ x: number; y: number }>,
  outerColor: string,
  coreColor: string,
  coreWidth = 1.4,
  alpha = 0.9,
): void {
  if (points.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i].x, points[i].y);
  }

  ctx.strokeStyle = outerColor;
  ctx.globalAlpha = alpha * 0.42;
  ctx.lineWidth = coreWidth * 3.1;
  ctx.stroke();

  ctx.strokeStyle = coreColor;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = coreWidth;
  ctx.stroke();
  ctx.restore();
}

export function drawLightningBolt(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  jitter: number,
  segments: number,
  seed: number,
  outerColor: string,
  coreColor: string,
  coreWidth = 1.5,
  alpha = 0.92,
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.max(0.001, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const points: Array<{ x: number; y: number }> = [{ x: x1, y: y1 }];
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const n = Math.sin(seed * 13.7 + i * 7.3) * Math.cos(seed * 5.1 + i * 11.9);
    const off = n * jitter;
    points.push({
      x: x1 + dx * t + nx * off,
      y: y1 + dy * t + ny * off,
    });
  }
  points.push({ x: x2, y: y2 });
  drawLightningPolyline(ctx, points, outerColor, coreColor, coreWidth, alpha);
}

/**
 * Centralized electricity & lightning rendering for the entire game:
 * - Arena neon rim tubes and segment-bound arcs (calm, tremor, danger, God Mode)
 * - Reaching electric tendrils from rim toward endangered fighters
 * - Generator power cable surge & tether during God Mode
 * - Fighter body halo, God Mode arm/chassis tendrils, and rim electrocution bolts
 * - God Mode activation convergence & block counter-shock arcs
 */
export class ElectricitySystem {
  private rimSegments: RimSegmentState[] = [];
  private rimRng = mulberry32(5150);
  private blockBolts: BlockLightningArc[] = [];

  constructor() {
    this.initRimSegments();
  }

  private initRimSegments(): void {
    const rand = mulberry32(5150);
    this.rimSegments = [];
    for (let i = 0; i < RIM_SEGMENTS; i++) {
      const a0 = (i / RIM_SEGMENTS) * Math.PI * 2 + RIM_SEGMENT_GAP;
      const a1 = ((i + 1) / RIM_SEGMENTS) * Math.PI * 2 - RIM_SEGMENT_GAP;
      const midAngle = (a0 + a1) * 0.5;
      const baseOffsets: number[] = [];
      for (let k = 0; k <= RIM_ARC_STEPS; k++) {
        if (k === 0 || k === RIM_ARC_STEPS) {
          baseOffsets.push(0);
        } else {
          const sign = (k + i) % 2 === 0 ? 1 : -1;
          baseOffsets.push(sign * (1.6 + rand() * 1.2));
        }
      }
      this.rimSegments.push({
        index: i,
        a0,
        a1,
        midAngle,
        baseOffsets,
        tremorCooldown: 0.2 + rand() * 2.4,
        tremorRemaining: 0,
        tremorDuration: 0.3,
        tremorSeed: Math.floor(rand() * 10000),
      });
    }
  }

  getRimSegments(): readonly RimSegmentState[] {
    return this.rimSegments;
  }

  reset(): void {
    this.blockBolts = [];
  }

  addBlockBolt(fromX: number, fromY: number, attacker: FighterId): void {
    this.blockBolts.push({
      fromX,
      fromY,
      attacker,
      color: '#38BDF8',
      age: 0,
      life: 0.36,
    });
  }

  update(dt: number): void {
    for (const seg of this.rimSegments) {
      if (seg.tremorRemaining > 0) {
        seg.tremorRemaining = Math.max(0, seg.tremorRemaining - dt);
      } else {
        seg.tremorCooldown -= dt;
        if (seg.tremorCooldown <= 0) {
          seg.tremorDuration = 0.24 + this.rimRng() * 0.28;
          seg.tremorRemaining = seg.tremorDuration;
          seg.tremorCooldown = 1.1 + this.rimRng() * 2.6;
          seg.tremorSeed = Math.floor(this.rimRng() * 10000);
        }
      }
    }

    for (let i = this.blockBolts.length - 1; i >= 0; i--) {
      const b = this.blockBolts[i];
      b.age += dt;
      if (b.age >= b.life) this.blockBolts.splice(i, 1);
    }
  }

  computeSegmentDanger(blue: FighterState, red: FighterState): SegmentDangerInfo[] {
    const infos: SegmentDangerInfo[] = this.rimSegments.map(() => ({
      danger: 0,
      proximity: 0,
      target: null,
    }));

    for (const f of [blue, red]) {
      if (f.ringOut || f.hp <= 0) continue;
      const dist = Math.hypot(f.x, f.y);
      if (dist <= EDGE_DANGER_THRESHOLD) continue;

      const proximity = clamp(
        (dist - EDGE_DANGER_THRESHOLD) / (ARENA_RADIUS - EDGE_DANGER_THRESHOLD),
        0,
        1,
      );
      const fAngle = Math.atan2(f.y, f.x);
      const arcHalf = 0.44 + proximity * 0.34;

      for (let i = 0; i < this.rimSegments.length; i++) {
        const seg = this.rimSegments[i];
        const angDiff = Math.abs(normalizeAngle(seg.midAngle - fAngle));
        if (angDiff < arcHalf) {
          const angWeight = clamp(1 - angDiff / arcHalf, 0, 1);
          const segDanger = clamp(
            (0.28 + 0.72 * proximity) * (0.35 + 0.65 * angWeight),
            0,
            1,
          );
          if (segDanger > infos[i].danger) {
            infos[i] = { danger: segDanger, proximity, target: f };
          }
        }
      }
    }

    return infos;
  }

  private sampleSegmentArc(
    seg: RimSegmentState,
    radiusAt: (k: number, a: number, edgeFade: number) => number,
  ): Array<{ x: number; y: number }> {
    const pts: Array<{ x: number; y: number }> = [];
    for (let k = 0; k <= RIM_ARC_STEPS; k++) {
      const t = k / RIM_ARC_STEPS;
      const a = seg.a0 + (seg.a1 - seg.a0) * t;
      const edgeFade = k === 0 || k === RIM_ARC_STEPS ? 0 : Math.sin(t * Math.PI);
      const r = radiusAt(k, a, edgeFade);
      pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
    return pts;
  }

  drawRimTubesAndArcs(
    ctx: CanvasRenderingContext2D,
    segDanger: readonly SegmentDangerInfo[],
    totalTime: number,
    godMode = false,
    rimPower = 1,
  ): void {
    if (rimPower <= 0.005) return;

    const transitioning = rimPower < 0.995;
    const flickerIndices = new Set<number>();

    const getSegmentPower = (i: number): number => {
      if (!transitioning) return 1;
      const segOrder = ((i * 5 + 2) % RIM_SEGMENTS) / RIM_SEGMENTS;
      const base = clamp((rimPower - segOrder * 0.55) / 0.45, 0, 1);
      if (base <= 0.01) return 0;
      if (base < 0.85 && Math.sin(totalTime * 58 + i * 4.7) < -0.3) {
        return base * 0.25;
      }
      return base;
    };

    // 1. Base rim neon tubes
    const baseTubeColor = godMode ? '#38BDF8' : '#E2E8F0';
    const baseGlowColor = godMode ? '#0EA5E9' : '#F8FAFC';

    if (transitioning) {
      for (let i = 0; i < this.rimSegments.length; i++) {
        const sp = getSegmentPower(i);
        if (sp <= 0.01) continue;
        const seg = this.rimSegments[i];
        ctx.save();
        ctx.strokeStyle = baseTubeColor;
        ctx.globalAlpha = 0.9 * sp;
        ctx.lineWidth = 1.6 + 1.4 * sp;
        ctx.shadowColor = baseGlowColor;
        ctx.shadowBlur = 10 * sp;
        ctx.beginPath();
        ctx.arc(0, 0, ARENA_RADIUS, seg.a0, seg.a1);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      ctx.save();
      ctx.strokeStyle = baseTubeColor;
      ctx.globalAlpha = godMode ? 0.98 : 0.9;
      ctx.lineWidth = godMode ? 3.8 : 3;
      ctx.shadowColor = baseGlowColor;
      ctx.shadowBlur = godMode ? 18 : 10;
      ctx.beginPath();
      for (let i = 0; i < this.rimSegments.length; i++) {
        if (segDanger[i].danger > 0) continue;
        const isFlickerTube = !godMode && (i === 4 || i === 10);
        if (isFlickerTube && Math.sin(totalTime * 27 + i * 3.1) > 0.92) {
          flickerIndices.add(i);
          continue;
        }
        const seg = this.rimSegments[i];
        ctx.moveTo(Math.cos(seg.a0) * ARENA_RADIUS, Math.sin(seg.a0) * ARENA_RADIUS);
        ctx.arc(0, 0, ARENA_RADIUS, seg.a0, seg.a1);
      }
      ctx.stroke();

      if (flickerIndices.size > 0) {
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 0.35;
        ctx.beginPath();
        for (const i of flickerIndices) {
          const seg = this.rimSegments[i];
          ctx.moveTo(Math.cos(seg.a0) * ARENA_RADIUS, Math.sin(seg.a0) * ARENA_RADIUS);
          ctx.arc(0, 0, ARENA_RADIUS, seg.a0, seg.a1);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Danger red neon rim tubes on endangered segments
    if (!transitioning) {
      const pulse = 0.58 + 0.42 * Math.sin(totalTime * 18);
      for (let i = 0; i < this.rimSegments.length; i++) {
        const info = segDanger[i];
        if (info.danger <= 0) continue;
        const seg = this.rimSegments[i];
        ctx.save();
        ctx.strokeStyle = PALETTE.rimDanger;
        ctx.lineWidth = 4 + info.danger * 3;
        ctx.globalAlpha = (0.45 + 0.55 * info.danger) * pulse;
        ctx.shadowColor = PALETTE.rimDanger;
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.arc(0, 0, ARENA_RADIUS, seg.a0, seg.a1);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 3. Segment-bound lightning arcs
    const quantTremor = Math.floor(totalTime * (godMode ? 44 : 26));
    const quantDanger = Math.floor(totalTime * (godMode ? 36 : 24));

    for (let i = 0; i < this.rimSegments.length; i++) {
      const sp = getSegmentPower(i);
      if (sp <= 0.04) continue;

      const seg = this.rimSegments[i];
      const info = segDanger[i];

      if (!transitioning && info.danger > 0 && info.target) {
        const targetAngle = Math.atan2(info.target.y, info.target.x);
        const inwardPull = 5 + info.proximity * 14;
        const jitterAmp = (3.5 + info.danger * 5.5) * (godMode ? 1.35 : 1.0);
        const pts = this.sampleSegmentArc(seg, (k, a, edgeFade) => {
          const wave =
            Math.sin((quantDanger + seg.index * 7) * 9.3 + k * 5.7) *
            Math.cos((quantDanger + seg.index * 3) * 3.7 + k * 8.1);
          const alignWeight = clamp(
            1 - Math.abs(normalizeAngle(a - targetAngle)) / 0.55,
            0,
            1,
          );
          return ARENA_RADIUS + wave * jitterAmp * edgeFade - inwardPull * edgeFade * alignWeight;
        });
        drawLightningPolyline(
          ctx,
          pts,
          PALETTE.rimDanger,
          '#FFFFFF',
          1.35 + info.danger * 0.55,
          0.65 + info.danger * 0.35,
        );
      } else if (!transitioning && godMode) {
        const jitterAmp = seg.tremorRemaining > 0 ? 10.5 : 7.2;
        const seed = quantTremor + seg.index * 19 + seg.tremorSeed;
        const pts = this.sampleSegmentArc(seg, (k, _a, edgeFade) => {
          const wave = Math.sin(seed * 11.7 + k * 6.3) * Math.cos(seed * 5.1 + k * 9.7);
          return ARENA_RADIUS + seg.baseOffsets[k] * 0.8 + wave * jitterAmp * edgeFade;
        });
        drawLightningPolyline(ctx, pts, '#38BDF8', '#FFFFFF', 1.65, 0.92);

        const seed2 = seed + 37;
        const pts2 = this.sampleSegmentArc(seg, (k, _a, edgeFade) => {
          const wave = Math.sin(seed2 * 8.9 + k * 7.1) * Math.cos(seed2 * 4.3 + k * 5.9);
          return ARENA_RADIUS + wave * (jitterAmp * 0.72) * edgeFade;
        });
        drawLightningPolyline(ctx, pts2, '#0EA5E9', '#E0F2FE', 1.05, 0.65);
      } else if (transitioning) {
        const seed = quantTremor + seg.index * 13;
        const jitterAmp = 3.2 + (1 - sp) * 5.5;
        const pts = this.sampleSegmentArc(seg, (k, _a, edgeFade) => {
          const wave = Math.sin(seed * 10.1 + k * 5.9) * Math.cos(seed * 4.3 + k * 7.7);
          return ARENA_RADIUS + seg.baseOffsets[k] * sp + wave * jitterAmp * edgeFade;
        });
        drawLightningPolyline(ctx, pts, '#7DD3FC', '#FFFFFF', 1.15 * sp + 0.3, 0.7 * sp);
      } else if (seg.tremorRemaining > 0) {
        const env = Math.sin((seg.tremorRemaining / seg.tremorDuration) * Math.PI);
        const jitterAmp = 4.2 + env * 5.2;
        const seed = quantTremor + seg.tremorSeed;
        const pts = this.sampleSegmentArc(seg, (k, _a, edgeFade) => {
          const wave = Math.sin(seed * 9.3 + k * 5.7) * Math.cos(seed * 3.7 + k * 8.1);
          return ARENA_RADIUS + seg.baseOffsets[k] * 0.5 + wave * jitterAmp * edgeFade;
        });
        drawLightningPolyline(
          ctx,
          pts,
          '#CBD5E1',
          '#FFFFFF',
          1.2 + env * 0.55,
          0.5 + env * 0.48,
        );
      } else {
        const pts = this.sampleSegmentArc(seg, (k, _a, edgeFade) => {
          const hum = 0.35 * Math.sin(totalTime * 3 + seg.index + k) * edgeFade;
          return ARENA_RADIUS + seg.baseOffsets[k] + hum;
        });
        drawLightningPolyline(ctx, pts, '#CBD5E1', '#FFFFFF', 1.05, 0.45);
      }
    }
  }

  drawOverrideCableSurge(
    ctx: CanvasRenderingContext2D,
    blue: FighterState,
    godMode: boolean,
    totalTime: number,
  ): void {
    if (!godMode || blue.ringOut) return;

    const tx = Math.cos(-2.55) * ARENA_RADIUS;
    const ty = Math.sin(-2.55) * ARENA_RADIUS;

    ctx.save();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 14]);
    ctx.lineDashOffset = -totalTime * 160;
    ctx.beginPath();
    ctx.moveTo(GENERATOR_X + 20, GENERATOR_Y + 14);
    ctx.quadraticCurveTo(-275, -115, tx, ty);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.globalAlpha = 0.28 + 0.14 * Math.sin(totalTime * 24);
    ctx.strokeStyle = '#7DD3FC';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    const midX = (tx + blue.x) * 0.5 + Math.sin(totalTime * 31) * 8;
    const midY = (ty + blue.y) * 0.5 + Math.cos(totalTime * 29) * 8;
    ctx.quadraticCurveTo(midX, midY, blue.x, blue.y);
    ctx.stroke();
    ctx.restore();
  }

  drawRimReachingLightning(
    ctx: CanvasRenderingContext2D,
    blue: FighterState,
    red: FighterState,
    totalTime: number,
    rimPower = 1,
  ): void {
    if (rimPower <= 0.15) return;
    const quantReach = Math.floor(totalTime * 22);
    const twoPi = Math.PI * 2;

    for (const f of [blue, red]) {
      if (f.ringOut || f.hp <= 0) continue;
      const dist = Math.hypot(f.x, f.y);
      if (dist <= EDGE_DANGER_THRESHOLD) continue;

      const proximity = clamp(
        (dist - EDGE_DANGER_THRESHOLD) / (ARENA_RADIUS - EDGE_DANGER_THRESHOLD),
        0,
        1,
      );
      const fAngle = Math.atan2(f.y, f.x);
      const wrapped = ((fAngle % twoPi) + twoPi) % twoPi;
      const primaryIdx = Math.floor((wrapped / twoPi) * RIM_SEGMENTS) % RIM_SEGMENTS;
      const primarySeg = this.rimSegments[primaryIdx];

      const anchorAngles: number[] = [
        clamp(wrapped, primarySeg.a0 + 0.03, primarySeg.a1 - 0.03),
      ];
      if (proximity >= 0.35 && proximity < 0.72) {
        const side = Math.sin(totalTime * 2.5 + (f.id === 'blue' ? 0 : 1.7)) >= 0 ? 1 : -1;
        anchorAngles.push(wrapped + side * 0.16);
      } else if (proximity >= 0.72) {
        anchorAngles.push(wrapped - 0.19, wrapped + 0.19);
      }

      const idOffset = f.id === 'blue' ? 19 : 73;

      for (let tIdx = 0; tIdx < anchorAngles.length; tIdx++) {
        const anchorAng = anchorAngles[tIdx];
        const ox = Math.cos(anchorAng) * ARENA_RADIUS;
        const oy = Math.sin(anchorAng) * ARENA_RADIUS;

        const dxBot = ox - f.x;
        const dyBot = oy - f.y;
        const distBot = Math.max(0.001, Math.hypot(dxBot, dyBot));
        const ux = dxBot / distBot;
        const uy = dyBot / distBot;

        const tx = f.x + ux * (FIGHTER_RADIUS * 0.78);
        const ty = f.y + uy * (FIGHTER_RADIUS * 0.78);

        const lunge =
          Math.sin(totalTime * (7 + proximity * 9) + tIdx * 2.1 + idOffset) *
          0.14 *
          (1 - proximity * 0.45);
        const reachFrac = clamp(0.30 + proximity * 0.68 + lunge, 0.22, 1.0);

        const ex = ox + (tx - ox) * reachFrac;
        const ey = oy + (ty - oy) * reachFrac;

        const seed = quantReach + idOffset + tIdx * 31;
        const tendrilLen = Math.hypot(ex - ox, ey - oy);
        const jitter = 6 + proximity * 5;
        const segments = clamp(Math.round(tendrilLen / 18), 4, 8);

        drawLightningBolt(
          ctx,
          ox,
          oy,
          ex,
          ey,
          jitter,
          segments,
          seed,
          PALETTE.rimDanger,
          '#FFFFFF',
          1.25 + proximity * 0.6,
          0.68 + proximity * 0.3,
        );

        const forkStartX = ox + (ex - ox) * 0.68;
        const forkStartY = oy + (ey - oy) * 0.68;
        const baseDir = Math.atan2(ey - oy, ex - ox);
        const forkCount = proximity >= 0.6 ? 2 : 1;
        for (let fb = 0; fb < forkCount; fb++) {
          const sign = (fb + tIdx) % 2 === 0 ? 1 : -1;
          const forkAng = baseDir + sign * 0.42;
          const forkLen = (10 + proximity * 10) * (fb === 0 ? 1 : 0.78);
          drawLightningBolt(
            ctx,
            forkStartX,
            forkStartY,
            forkStartX + Math.cos(forkAng) * forkLen,
            forkStartY + Math.sin(forkAng) * forkLen,
            3.5,
            3,
            seed + 11 + fb * 17,
            PALETTE.rimDanger,
            '#FFE4E6',
            0.9,
            0.55 + proximity * 0.35,
          );
        }

        ctx.save();
        ctx.fillStyle = PALETTE.rimDanger;
        ctx.globalAlpha = 0.45 + proximity * 0.35;
        ctx.beginPath();
        ctx.arc(ex, ey, 4.2 + proximity * 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.arc(ex, ey, 1.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (reachFrac >= 0.95 && proximity > 0.68) {
          const tangAng = Math.atan2(uy, ux) + Math.PI * 0.5;
          drawLightningBolt(
            ctx,
            tx - Math.cos(tangAng) * 8,
            ty - Math.sin(tangAng) * 8,
            tx + Math.cos(tangAng) * 8,
            ty + Math.sin(tangAng) * 8,
            3.2,
            3,
            seed + 97,
            PALETTE.rimDanger,
            '#FFFFFF',
            1.1,
            0.85,
          );
        }
      }
    }
  }

  /**
   * God Mode halo drawn behind the fighter's body.
   */
  drawFighterGodHalo(
    ctx: CanvasRenderingContext2D,
    f: FighterState,
    pose: FighterRenderPose,
    godActive: boolean,
    celebrating: boolean,
    totalTime: number,
  ): void {
    if (!godActive || f.ringOut || f.dropTimer > 0) return;

    const pump = celebrating ? 0.5 + 0.5 * Math.sin(totalTime * 8.5) : 0;
    const bodyScale = (celebrating ? 1 + 0.025 * pump : 1) * 1.08;

    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.scale(bodyScale, bodyScale);
    ctx.rotate(f.lookAngle + pose.bodyTwist);
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 3.5;
    ctx.globalAlpha = 0.65 + 0.2 * Math.sin(totalTime * 20);
    ctx.shadowColor = '#0EA5E9';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.roundRect(-13, -19, 26, 38, 9);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Foreground fighter electricity: God Mode arm trails, outward tendrils,
   * chassis electrocution crackles, and rim-to-fighter electrocution bolts.
   */
  drawFighterElectricity(
    ctx: CanvasRenderingContext2D,
    f: FighterState,
    v: FighterVisual,
    pose: FighterRenderPose,
    godActive: boolean,
    celebrating: boolean,
    electrocuting: boolean,
    totalTime: number,
  ): void {
    if (v.shattered) return;
    const ringScale = f.ringOut ? Math.max(0, 1 - v.ringOutFall) : 1;
    if (ringScale <= 0.01) return;

    const isBlue = f.id === 'blue';
    const pump = celebrating ? 0.5 + 0.5 * Math.sin(totalTime * 8.5) : 0;
    const bodyScale = (celebrating ? 1 + 0.025 * pump : 1) * (godActive ? 1.08 : 1.0);
    const shudderX = electrocuting ? Math.sin(totalTime * 95) * 3.5 : 0;
    const shudderY = electrocuting ? Math.cos(totalTime * 113) * 3.5 : 0;

    // 1. God Mode lightning trails along punching/pushing arms
    if (
      godActive &&
      !f.ringOut &&
      f.dropTimer <= 0 &&
      (f.action === 'jab' || f.action === 'push') &&
      (f.actionPhase === 'windup' || f.actionPhase === 'active')
    ) {
      const idleBob =
        f.speed < 12 && !f.action && !celebrating && !electrocuting
          ? Math.sin(totalTime * 3.8 + (isBlue ? 0 : 1.7)) * 1.1
          : 0;
      const bounce = v.handBounce * 0.06;
      const lx = v.leftHandX + bounce;
      const ly = v.leftHandY - idleBob * 0.5;
      const rx = v.rightHandX + bounce;
      const ry = v.rightHandY + idleBob * 0.5;

      const armSeed = Math.floor(totalTime * 38);
      const isStrike = f.actionPhase === 'active';
      const armWidth = isStrike ? 1.55 : 1.05;
      const armAlpha = isStrike ? 0.96 : 0.72;

      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.scale(bodyScale, bodyScale);
      ctx.rotate(f.lookAngle + pose.bodyTwist);

      if (f.action === 'jab') {
        const useLeft = f.jabSeq % 2 === 0;
        const hx = useLeft ? lx : rx;
        const hy = useLeft ? ly : ry;
        const shoulderY = useLeft ? -13 : 13;
        drawLightningBolt(
          ctx,
          4,
          shoulderY,
          hx,
          hy,
          5,
          isStrike ? 4.5 : 3.0,
          armSeed + 11,
          '#38BDF8',
          '#FFFFFF',
          armWidth,
          armAlpha,
        );
        if (isStrike) {
          drawLightningBolt(
            ctx,
            hx - 6,
            hy,
            hx + 16,
            hy + Math.sin(armSeed * 2.1) * 5,
            4,
            4.0,
            armSeed + 29,
            '#7DD3FC',
            '#FFFFFF',
            1.35,
            0.95,
          );
        }
      } else {
        drawLightningBolt(
          ctx,
          2,
          -13,
          lx,
          ly,
          5,
          isStrike ? 5.0 : 3.5,
          armSeed + 7,
          '#38BDF8',
          '#FFFFFF',
          armWidth,
          armAlpha,
        );
        drawLightningBolt(
          ctx,
          2,
          13,
          rx,
          ry,
          5,
          isStrike ? 5.0 : 3.5,
          armSeed + 19,
          '#38BDF8',
          '#FFFFFF',
          armWidth,
          armAlpha,
        );
        if (isStrike) {
          drawLightningBolt(
            ctx,
            lx + 2,
            ly,
            rx + 2,
            ry,
            6,
            5.5,
            armSeed + 41,
            '#7DD3FC',
            '#FFFFFF',
            1.45,
            0.95,
          );
        }
      }
      ctx.restore();
    }

    // 2. High-voltage arcs across chassis during rim electrocution
    if (electrocuting) {
      const electroQuant = Math.floor(totalTime * 26);
      ctx.save();
      ctx.translate(f.x + shudderX, f.y + shudderY);
      ctx.scale(ringScale, ringScale);
      for (let k = 0; k < 4; k++) {
        const a0 = (k * Math.PI) / 2 + totalTime * 9;
        const a1 = a0 + Math.PI * 0.85;
        drawLightningBolt(
          ctx,
          Math.cos(a0) * 18,
          Math.sin(a0) * 18,
          Math.cos(a1) * 16,
          Math.sin(a1) * 16,
          6,
          5,
          electroQuant * 7 + k * 19,
          '#38BDF8',
          '#FFFFFF',
          1.5,
          0.95,
        );
      }
      ctx.restore();

      // Rim-to-fighter electrocution bolts
      const exitAngle = Math.atan2(f.y, f.x);
      const seed = Math.floor(totalTime * 28);
      for (let i = -1; i <= 1; i++) {
        const rimAng = exitAngle + i * 0.22;
        const rx = Math.cos(rimAng) * ARENA_RADIUS;
        const ry = Math.sin(rimAng) * ARENA_RADIUS;
        drawLightningBolt(
          ctx,
          rx,
          ry,
          f.x + (i === 0 ? 0 : i * 6),
          f.y + (i === 0 ? 0 : -i * 6),
          7,
          5,
          seed + i * 17,
          i === 0 ? '#38BDF8' : PALETTE.rimDanger,
          '#FFFFFF',
          1.7,
          0.95,
        );
      }
    }

    // 3. God Mode outward electric tendrils
    if (godActive && !electrocuting && f.dropTimer <= 0) {
      const godQuant = Math.floor(totalTime * 26);
      const arcCount = 5 + (godQuant % 2);
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.scale(bodyScale, bodyScale);
      for (let k = 0; k < arcCount; k++) {
        const seed = godQuant * 37 + k * 53;
        const hash = Math.sin(seed * 12.9898) * 43758.5453;
        const rand = hash - Math.floor(hash);
        const baseAngle = rand * Math.PI * 2 + k * ((Math.PI * 2) / arcCount);
        const sweep = Math.sin(seed * 4.1) * 0.42;
        const rIn = 12 + (k % 2) * 3;
        const rOut = 24 + Math.abs(Math.sin(seed * 7.13)) * 14;
        drawLightningBolt(
          ctx,
          Math.cos(baseAngle) * rIn,
          Math.sin(baseAngle) * rIn,
          Math.cos(baseAngle + sweep) * rOut,
          Math.sin(baseAngle + sweep) * rOut,
          5,
          3.8,
          seed,
          k % 2 === 0 ? '#38BDF8' : '#7DD3FC',
          '#FFFFFF',
          1.05,
          0.78,
        );
      }
      ctx.restore();
    }

    // 4. Residual short-circuit micro-arc while stunned
    if (
      v.stunActive &&
      !electrocuting &&
      !godActive &&
      !f.ringOut &&
      f.dropTimer <= 0 &&
      f.hitstun > 0.08
    ) {
      const stunQuant = Math.floor(totalTime * 18);
      const hash = Math.sin(stunQuant * 17.3 + (isBlue ? 3.1 : 11.7)) * 43758.5453;
      const pulseRoll = hash - Math.floor(hash);
      if (pulseRoll < 0.36) {
        const fade = clamp((f.hitstun - 0.08) / 0.3, 0, 1);
        const a0 = pulseRoll * Math.PI * 16 + stunQuant * 1.7;
        const a1 = a0 + 1.45 + (stunQuant % 3) * 0.35;
        const r0 = 7 + (stunQuant % 2) * 3;
        const r1 = 10 + ((stunQuant + 1) % 3) * 2;
        ctx.save();
        ctx.translate(f.x + v.headOffX, f.y + v.headOffY);
        drawLightningBolt(
          ctx,
          Math.cos(a0) * r0,
          Math.sin(a0) * r0,
          Math.cos(a1) * r1,
          Math.sin(a1) * r1,
          3.4,
          4,
          stunQuant * 23 + (isBlue ? 5 : 19),
          '#38BDF8',
          '#E0F2FE',
          0.85,
          (0.4 + 0.22 * (1 - pulseRoll)) * fade,
        );
        ctx.restore();
      }
    }
  }

  drawGodActivationConvergence(
    ctx: CanvasRenderingContext2D,
    blue: FighterState,
    godActivationTimer: number,
    totalTime: number,
  ): void {
    if (godActivationTimer <= 0 || blue.ringOut) return;

    const p = 1 - clamp(godActivationTimer / GOD_ACTIVATION_DURATION, 0, 1);
    const seedBase = Math.floor(totalTime * 32);

    for (let k = 0; k < 7; k++) {
      const ang = k * ((Math.PI * 2) / 7) + p * 0.35;
      const rimX = Math.cos(ang) * ARENA_RADIUS;
      const rimY = Math.sin(ang) * ARENA_RADIUS;
      drawLightningBolt(
        ctx,
        rimX,
        rimY,
        blue.x,
        blue.y,
        11,
        8,
        seedBase + k * 23,
        k % 2 === 0 ? '#38BDF8' : '#7DD3FC',
        '#FFFFFF',
        1.6 + p * 0.7,
        0.75 + 0.25 * p,
      );
    }

    const radius = 18 + p * 28;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const grad = ctx.createRadialGradient(blue.x, blue.y, 0, blue.x, blue.y, radius);
    grad.addColorStop(0, `rgba(255, 255, 255, ${(0.55 + 0.4 * p).toFixed(3)})`);
    grad.addColorStop(0.35, `rgba(125, 211, 252, ${(0.5 + 0.35 * p).toFixed(3)})`);
    grad.addColorStop(0.7, `rgba(14, 165, 233, ${(0.32 + 0.25 * p).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(14, 165, 233, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(blue.x, blue.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawBlockLightningBolts(
    ctx: CanvasRenderingContext2D,
    blue: FighterState,
    red: FighterState,
    totalTime: number,
  ): void {
    if (this.blockBolts.length === 0) return;
    const seedBase = Math.floor(totalTime * 36);

    for (let idx = 0; idx < this.blockBolts.length; idx++) {
      const arc = this.blockBolts[idx];
      const attacker = arc.attacker === 'blue' ? blue : red;
      const lifeRatio = 1 - clamp(arc.age / arc.life, 0, 1);
      const alpha = clamp(lifeRatio * 1.15, 0, 1);

      drawLightningBolt(
        ctx,
        arc.fromX,
        arc.fromY,
        attacker.x,
        attacker.y,
        6,
        5,
        seedBase + idx * 19,
        arc.color,
        '#FFFFFF',
        1.45,
        alpha,
      );

      const forkAng = (seedBase + idx * 11) * 0.9;
      drawLightningBolt(
        ctx,
        arc.fromX,
        arc.fromY,
        attacker.x + Math.cos(forkAng) * 14,
        attacker.y + Math.sin(forkAng) * 14,
        5,
        4,
        seedBase + idx * 31 + 7,
        '#E0F2FE',
        '#FFFFFF',
        0.95,
        alpha * 0.72,
      );

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(attacker.x, attacker.y, 0, attacker.x, attacker.y, 24);
      glow.addColorStop(0, `rgba(224, 242, 254, ${(0.55 * alpha).toFixed(3)})`);
      glow.addColorStop(0.55, `rgba(56, 189, 248, ${(0.3 * alpha).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(attacker.x, attacker.y, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
