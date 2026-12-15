import { ARENA_RADIUS, EDGE_DANGER_THRESHOLD, SCENE_CONFIG } from '../config';
import { FighterId, FighterState, clamp } from '../types';
import type { RimSegmentState, SegmentDangerInfo } from './electricity';
import type { EnvProp } from './environment';

export interface SpotlightState {
  originX: number;
  originY: number;
  aimX: number;
  aimY: number;
  targetId: FighterId;
  colorRgb: string;
  flickerOffset: number;
}

const GENERATOR_X = SCENE_CONFIG.generatorX;
const GENERATOR_Y = SCENE_CONFIG.generatorY;

/**
 * Centralized lighting system for the entire game:
 * - Tracking overhead spotlights (aiming, floor pools, volumetric beams, fixtures)
 * - Electric rim wall illumination & danger/tremor blooms
 * - Fighter rim-wall sheen reflections
 * - Neon/fire ambient glow pools around perimeter props and generator coil
 */
export class LightingSystem {
  private spotlights: [SpotlightState, SpotlightState];

  constructor() {
    this.spotlights = this.createInitialSpotlights();
  }

  private createInitialSpotlights(): [SpotlightState, SpotlightState] {
    return [
      {
        originX: -295,
        originY: -265,
        aimX: -110,
        aimY: 0,
        targetId: 'blue',
        colorRgb: '185, 232, 255',
        flickerOffset: 0,
      },
      {
        originX: 295,
        originY: -265,
        aimX: 110,
        aimY: 0,
        targetId: 'red',
        colorRgb: '255, 224, 165',
        flickerOffset: 1.7,
      },
    ];
  }

  reset(): void {
    this.spotlights = this.createInitialSpotlights();
  }

  getSpotlights(): readonly SpotlightState[] {
    return this.spotlights;
  }

  update(dt: number, blue: FighterState, red: FighterState): void {
    const [leftSpot, rightSpot] = this.spotlights;
    const blueAlive = !blue.ringOut && blue.hp > 0;
    const redAlive = !red.ringOut && red.hp > 0;

    let leftTargetX = 0;
    let leftTargetY = 0;
    let rightTargetX = 0;
    let rightTargetY = 0;

    if (blueAlive && redAlive) {
      const costBlueLeft =
        Math.hypot(blue.x - leftSpot.originX, blue.y - leftSpot.originY) +
        Math.hypot(red.x - rightSpot.originX, red.y - rightSpot.originY);
      const costRedLeft =
        Math.hypot(red.x - leftSpot.originX, red.y - leftSpot.originY) +
        Math.hypot(blue.x - rightSpot.originX, blue.y - rightSpot.originY);

      const hysteresis = 30;
      const preferBlueLeft =
        leftSpot.targetId === 'blue'
          ? costBlueLeft <= costRedLeft + hysteresis
          : costBlueLeft + hysteresis < costRedLeft;

      if (preferBlueLeft) {
        leftSpot.targetId = 'blue';
        rightSpot.targetId = 'red';
        leftTargetX = blue.x;
        leftTargetY = blue.y;
        rightTargetX = red.x;
        rightTargetY = red.y;
      } else {
        leftSpot.targetId = 'red';
        rightSpot.targetId = 'blue';
        leftTargetX = red.x;
        leftTargetY = red.y;
        rightTargetX = blue.x;
        rightTargetY = blue.y;
      }
    } else if (blueAlive) {
      leftSpot.targetId = 'blue';
      rightSpot.targetId = 'blue';
      leftTargetX = blue.x;
      leftTargetY = blue.y;
      rightTargetX = blue.x;
      rightTargetY = blue.y;
    } else if (redAlive) {
      leftSpot.targetId = 'red';
      rightSpot.targetId = 'red';
      leftTargetX = red.x;
      leftTargetY = red.y;
      rightTargetX = red.x;
      rightTargetY = red.y;
    }

    const follow = 1 - Math.exp(-4.6 * dt);
    leftSpot.aimX += (leftTargetX - leftSpot.aimX) * follow;
    leftSpot.aimY += (leftTargetY - leftSpot.aimY) * follow;
    rightSpot.aimX += (rightTargetX - rightSpot.aimX) * follow;
    rightSpot.aimY += (rightTargetY - rightSpot.aimY) * follow;
  }

  private getSpotlightFlicker(spot: SpotlightState, totalTime: number): number {
    if (spot.flickerOffset > 0.5) {
      return Math.sin(totalTime * 23 + spot.flickerOffset) > 0.95 &&
        Math.cos(totalTime * 7) > 0.35
        ? 0.58
        : 1;
    }
    return 0.96 + 0.04 * Math.sin(totalTime * 11);
  }

  drawPropGlows(
    ctx: CanvasRenderingContext2D,
    props: readonly EnvProp[],
    totalTime: number,
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const p of props) {
      const pulse = 0.82 + 0.18 * Math.sin(totalTime * 2.8 + p.phase);
      const glitch =
        Math.sin(totalTime * 19 + p.phase * 3.1) > 0.94 &&
        Math.cos(totalTime * 6.3 + p.phase) > 0.25
          ? 0.32
          : 1;

      const glowR =
        p.kind === 'brazier'
          ? 64 + Math.sin(totalTime * 13 + p.phase) * 7
          : 72;
      const glowOffsetX = p.kind === 'brazier' ? 0 : 14;
      const glowAlpha =
        p.kind === 'brazier'
          ? 0.24 + 0.09 * Math.sin(totalTime * 17 + p.phase)
          : 0.18 * pulse * glitch;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      const glowGrad = ctx.createRadialGradient(
        glowOffsetX,
        0,
        4,
        glowOffsetX,
        0,
        glowR,
      );
      glowGrad.addColorStop(0, `rgba(${p.colorRgb}, ${glowAlpha.toFixed(3)})`);
      glowGrad.addColorStop(0.5, `rgba(${p.colorRgb}, ${(glowAlpha * 0.42).toFixed(3)})`);
      glowGrad.addColorStop(1, `rgba(${p.colorRgb}, 0)`);
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(glowOffsetX, 0, glowR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  drawGeneratorGlow(
    ctx: CanvasRenderingContext2D,
    blue: FighterState,
    godMode: boolean,
  ): void {
    if (!godMode || blue.ringOut) return;
    ctx.save();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.4)';
    ctx.shadowColor = '#38BDF8';
    ctx.shadowBlur = 20;
    ctx.beginPath();
    ctx.arc(GENERATOR_X, GENERATOR_Y, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawRimWallLight(
    ctx: CanvasRenderingContext2D,
    blue: FighterState,
    red: FighterState,
    rimSegments: readonly RimSegmentState[],
    segInfos: readonly SegmentDangerInfo[],
    totalTime: number,
    godMode = false,
    rimPower = 1,
  ): void {
    if (rimPower <= 0.005) return;

    const hum = 0.9 + 0.1 * Math.sin(totalTime * (godMode ? 12 : 4.2));
    const rgb = godMode ? '56, 189, 248' : '226, 232, 240';
    const peakRgb = godMode ? '125, 211, 252' : '248, 250, 252';
    const boost = (godMode ? 1.55 : 0.85) * rimPower;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Seamless electric rim glow
    const outerR = ARENA_RADIUS + 64;
    const rimStop = ARENA_RADIUS / outerR;
    const rimGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, outerR);
    rimGrad.addColorStop(0, `rgba(${rgb}, 0)`);
    rimGrad.addColorStop(0.36, `rgba(${rgb}, 0)`);
    rimGrad.addColorStop(0.58, `rgba(${rgb}, ${(0.045 * hum * boost).toFixed(3)})`);
    rimGrad.addColorStop(0.71, `rgba(${rgb}, ${(0.125 * hum * boost).toFixed(3)})`);
    rimGrad.addColorStop(rimStop, `rgba(${peakRgb}, ${(0.21 * hum * boost).toFixed(3)})`);
    rimGrad.addColorStop(rimStop + 0.06, `rgba(${rgb}, ${(0.095 * hum * boost).toFixed(3)})`);
    rimGrad.addColorStop(rimStop + 0.14, `rgba(${rgb}, ${(0.03 * hum * boost).toFixed(3)})`);
    rimGrad.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = rimGrad;
    ctx.beginPath();
    ctx.arc(0, 0, outerR, 0, Math.PI * 2);
    ctx.fill();

    // Per-segment crackle flashes & red-orange danger blooms
    for (let i = 0; i < rimSegments.length; i++) {
      const seg = rimSegments[i];
      const info = segInfos[i];
      const mx = Math.cos(seg.midAngle) * ARENA_RADIUS;
      const my = Math.sin(seg.midAngle) * ARENA_RADIUS;

      if (rimPower >= 0.95 && info.danger > 0) {
        const pulse = 0.78 + 0.22 * Math.sin(totalTime * 18 + i * 0.7);
        const r = 74 + info.danger * 60;
        const aCore = 0.34 * info.danger * pulse * rimPower;
        const aMid = 0.16 * info.danger * pulse * rimPower;
        const grad = ctx.createRadialGradient(mx, my, 4, mx, my, r);
        grad.addColorStop(0, `rgba(255, 160, 100, ${aCore.toFixed(3)})`);
        grad.addColorStop(0.38, `rgba(239, 68, 68, ${aMid.toFixed(3)})`);
        grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (seg.tremorRemaining > 0) {
        const progress = 1 - seg.tremorRemaining / Math.max(0.01, seg.tremorDuration);
        const env = Math.sin(progress * Math.PI) * rimPower;
        const r = 82;
        const grad = ctx.createRadialGradient(mx, my, 4, mx, my, r);
        grad.addColorStop(0, `rgba(224, 242, 254, ${(0.26 * env).toFixed(3)})`);
        grad.addColorStop(0.42, `rgba(56, 189, 248, ${(0.14 * env).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // High-voltage strobe flash during rim electrocution
    for (const f of [blue, red]) {
      if (!f.ringOut) continue;
      if (Math.hypot(f.x, f.y) > ARENA_RADIUS + 38) continue;
      const strobe = 0.55 + 0.45 * Math.sin(totalTime * 34);
      const r = 135;
      const grad = ctx.createRadialGradient(f.x, f.y, 6, f.x, f.y, r);
      grad.addColorStop(0, `rgba(240, 249, 255, ${(0.42 * strobe).toFixed(3)})`);
      grad.addColorStop(0.35, `rgba(56, 189, 248, ${(0.22 * strobe).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  drawSpotlightFloorPools(ctx: CanvasRenderingContext2D, totalTime: number): void {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS - 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';

    for (const spot of this.spotlights) {
      const flicker = this.getSpotlightFlicker(spot, totalTime);
      const angle = Math.atan2(spot.aimY - spot.originY, spot.aimX - spot.originX);

      ctx.save();
      ctx.translate(spot.aimX, spot.aimY);
      ctx.rotate(angle);
      ctx.translate(12, 0);
      ctx.scale(1.42, 0.88);

      const poolRadius = 78;
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, poolRadius);
      grad.addColorStop(0, `rgba(${spot.colorRgb}, ${(0.24 * flicker).toFixed(3)})`);
      grad.addColorStop(0.46, `rgba(${spot.colorRgb}, ${(0.24 * flicker).toFixed(3)})`);
      grad.addColorStop(0.66, `rgba(${spot.colorRgb}, ${(0.14 * flicker).toFixed(3)})`);
      grad.addColorStop(0.84, `rgba(${spot.colorRgb}, ${(0.04 * flicker).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${spot.colorRgb}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, poolRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Electric rim-wall reflection sheen on the arena-facing side of a fighter.
   */
  drawFighterRimSheen(
    ctx: CanvasRenderingContext2D,
    f: FighterState,
    electrocuting: boolean,
    rimPower = 1,
  ): void {
    if (rimPower <= 0.005 || f.ringOut || electrocuting || f.dropTimer > 0) return;

    const distFromCenter = Math.hypot(f.x, f.y);
    const rimGlowStart = ARENA_RADIUS * 0.45;
    if (distFromCenter <= rimGlowStart) return;

    const edgeT = clamp(
      (distFromCenter - rimGlowStart) / (ARENA_RADIUS - rimGlowStart),
      0,
      1,
    );
    const inDanger = distFromCenter > EDGE_DANGER_THRESHOLD;
    const wallAngle = Math.atan2(f.y, f.x);
    const sheenColor = inDanger ? '251, 113, 133' : '125, 211, 252';
    const sheenAlpha = (inDanger ? 0.42 : 0.28) * edgeT * rimPower;

    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.globalCompositeOperation = 'lighter';
    ctx.rotate(wallAngle);
    const sheenGrad = ctx.createRadialGradient(13, 0, 1, 10, 0, 22);
    sheenGrad.addColorStop(0, `rgba(${sheenColor}, ${sheenAlpha.toFixed(3)})`);
    sheenGrad.addColorStop(0.65, `rgba(${sheenColor}, ${(sheenAlpha * 0.35).toFixed(3)})`);
    sheenGrad.addColorStop(1, `rgba(${sheenColor}, 0)`);
    ctx.fillStyle = sheenGrad;
    ctx.beginPath();
    ctx.arc(10, 0, 22, -Math.PI * 0.55, Math.PI * 0.55);
    ctx.fill();
    ctx.restore();
  }

  drawVolumetricBeams(ctx: CanvasRenderingContext2D, totalTime: number): void {
    for (const spot of this.spotlights) {
      const flicker = this.getSpotlightFlicker(spot, totalTime);
      const dx = spot.aimX - spot.originX;
      const dy = spot.aimY - spot.originY;
      const dist = Math.max(40, Math.hypot(dx, dy));
      const angle = Math.atan2(dy, dx);

      ctx.save();
      ctx.translate(spot.originX, spot.originY);
      ctx.rotate(angle);

      // Outer volumetric spotlight cone
      const coneLen = dist + 48;
      const halfStart = 9;
      const halfEnd = 64;
      const outerGrad = ctx.createLinearGradient(0, 0, coneLen, 0);
      outerGrad.addColorStop(0, `rgba(${spot.colorRgb}, ${(0.24 * flicker).toFixed(3)})`);
      outerGrad.addColorStop(0.65, `rgba(${spot.colorRgb}, ${(0.095 * flicker).toFixed(3)})`);
      outerGrad.addColorStop(0.9, `rgba(${spot.colorRgb}, ${(0.035 * flicker).toFixed(3)})`);
      outerGrad.addColorStop(1, `rgba(${spot.colorRgb}, 0)`);

      ctx.fillStyle = outerGrad;
      ctx.beginPath();
      ctx.moveTo(6, -halfStart);
      ctx.lineTo(coneLen, -halfEnd);
      ctx.lineTo(coneLen, halfEnd);
      ctx.lineTo(6, halfStart);
      ctx.closePath();
      ctx.fill();

      // Tighter inner dusty beam core
      const innerGrad = ctx.createLinearGradient(0, 0, dist + 25, 0);
      innerGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.16 * flicker).toFixed(3)})`);
      innerGrad.addColorStop(0.75, `rgba(${spot.colorRgb}, ${(0.045 * flicker).toFixed(3)})`);
      innerGrad.addColorStop(1, `rgba(${spot.colorRgb}, 0)`);

      ctx.fillStyle = innerGrad;
      ctx.beginPath();
      ctx.moveTo(6, -4.5);
      ctx.lineTo(dist + 25, -34);
      ctx.lineTo(dist + 25, 34);
      ctx.lineTo(6, 4.5);
      ctx.closePath();
      ctx.fill();

      // Rotating industrial spotlight fixture housing
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#05080F';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-14, -10, 20, 20, 4);
      ctx.fill();
      ctx.stroke();

      // Lamp bezel / visor hood
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.moveTo(4, -11);
      ctx.lineTo(12, -13);
      ctx.lineTo(12, 13);
      ctx.lineTo(4, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing bulb lens
      ctx.fillStyle = `rgba(${spot.colorRgb}, ${(0.95 * flicker).toFixed(3)})`;
      ctx.shadowColor = `rgb(${spot.colorRgb})`;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.ellipse(8, 0, 3.2, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.restore();
    }
  }
}
