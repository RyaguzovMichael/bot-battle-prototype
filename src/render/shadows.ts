import { ARENA_RADIUS, DROP_IN_DURATION, PALETTE } from '../config';
import { FighterState, clamp } from '../types';
import type { EnvProp, SpectatorBot } from './environment';
import type { FighterRenderPose, FighterVisual, ScrapPart } from './fighters';
import type { SpotlightState } from './lighting';

/**
 * Centralized shadow rendering for the entire game:
 * suspended platform shadow, environment prop shadows, spectator shadows,
 * KO scrap shadows, fighter drop-in shadow/reticle, directional spotlight cast
 * shadows, and celebratory raised-hand shadows.
 */
export class ShadowRenderer {
  drawPlatformShadow(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.beginPath();
    ctx.arc(8, 14, ARENA_RADIUS + 10, 0, Math.PI * 2);
    ctx.fill();
  }

  drawPropShadows(ctx: CanvasRenderingContext2D, props: readonly EnvProp[]): void {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    for (const p of props) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.beginPath();
      if (p.kind === 'vending') {
        ctx.roundRect(-12, -20, 28, 44, 4);
      } else if (p.kind === 'charger') {
        ctx.roundRect(-14, -18, 32, 40, 5);
      } else if (p.kind === 'brazier') {
        ctx.arc(2, 3, 14, 0, Math.PI * 2);
      } else {
        ctx.roundRect(-10, -15, 22, 32, 3);
      }
      ctx.fill();
      ctx.restore();
    }
  }

  drawSpectatorShadows(
    ctx: CanvasRenderingContext2D,
    spectators: readonly SpectatorBot[],
    blue: FighterState,
    red: FighterState,
    totalTime: number,
  ): void {
    const focusX = (blue.x + red.x) * 0.5;
    const focusY = (blue.y + red.y) * 0.5;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    for (const s of spectators) {
      const look =
        Math.atan2(focusY - s.y, focusX - s.x) +
        s.lookJitter * (1 - s.excitement * 0.7);
      const bob = Math.sin(totalTime * 2.6 + s.phase) * 1.4;
      const drawY = s.y - s.jumpOffset + bob;

      ctx.save();
      ctx.translate(s.x, drawY);
      ctx.rotate(look);
      ctx.scale(s.scale, s.scale);
      ctx.beginPath();
      ctx.arc(3, 4, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawScrapShadows(ctx: CanvasRenderingContext2D, parts: readonly ScrapPart[]): void {
    for (const part of parts) {
      if (part.alpha <= 0.01 || part.scale <= 0.01) continue;
      ctx.save();
      ctx.translate(part.x, part.y);
      ctx.rotate(part.angle);
      ctx.scale(part.scale, part.scale);
      ctx.globalAlpha = part.alpha;
      ctx.fillStyle = PALETTE.shadow;
      ctx.beginPath();
      ctx.arc(2.5, 3.5, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawFighterShadows(
    ctx: CanvasRenderingContext2D,
    f: FighterState,
    v: FighterVisual,
    pose: FighterRenderPose,
    godActive: boolean,
    celebrating: boolean,
    electrocuting: boolean,
    totalTime: number,
    spotlights: readonly SpotlightState[],
  ): void {
    if (v.shattered || f.ringOut) return;

    const isBlue = f.id === 'blue';
    const isDropping = f.dropTimer > 0;

    if (isDropping) {
      const progress = 1 - clamp(f.dropTimer / DROP_IN_DURATION, 0, 1);
      const fallT = progress * progress;
      const alt = 1 - fallT;
      const dropAlpha = clamp(progress / 0.14, 0, 1);

      ctx.save();
      ctx.translate(f.x, f.y);

      // Ground landing shadow growing as the bot descends
      const shadowRx = 7 + fallT * 15;
      const shadowRy = 5.5 + fallT * 11.5;
      ctx.fillStyle = `rgba(3, 5, 10, ${(0.14 + fallT * 0.44).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(0, 1.5, shadowRx, shadowRy, 0, 0, Math.PI * 2);
      ctx.fill();

      // Shrinking drop-zone target reticle
      const ringR = 19 + alt * 18;
      ctx.strokeStyle = isBlue ? '#38BDF8' : '#F43F5E';
      ctx.globalAlpha = (0.3 + (1 - alt) * 0.4) * dropAlpha;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.restore();
      return;
    }

    const pump = celebrating ? 0.5 + 0.5 * Math.sin(totalTime * 8.5) : 0;
    const godScale = godActive ? 1.08 : 1.0;
    const bodyScale = (celebrating ? 1 + 0.025 * pump : 1) * godScale;
    const shudderX = electrocuting ? Math.sin(totalTime * 95) * 3.5 : 0;
    const shudderY = electrocuting ? Math.cos(totalTime * 113) * 3.5 : 0;

    ctx.save();
    ctx.translate(f.x + shudderX, f.y + shudderY);
    if (celebrating || godActive) {
      ctx.scale(bodyScale, bodyScale);
    }

    // Grounding contact shadow directly beneath the chassis
    ctx.fillStyle = 'rgba(4, 6, 12, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 1.5, 19, 15, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dynamic directional shadows cast away from each tracking spotlight
    if (spotlights.length > 0) {
      for (const spot of spotlights) {
        const dx = f.x - spot.originX;
        const dy = f.y - spot.originY;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const shadowAngle = Math.atan2(dy, dx);

        const beamDist = Math.hypot(f.x - spot.aimX, f.y - spot.aimY);
        const strength = clamp(1 - beamDist / 180, 0.14, 1);
        const shadowLen = clamp(14 + dist * 0.055, 16, 36);

        ctx.save();
        ctx.rotate(shadowAngle);

        const outerGrad = ctx.createLinearGradient(0, 0, shadowLen * 1.45, 0);
        outerGrad.addColorStop(0, `rgba(3, 5, 10, ${(0.44 * strength).toFixed(3)})`);
        outerGrad.addColorStop(0.6, `rgba(3, 5, 10, ${(0.24 * strength).toFixed(3)})`);
        outerGrad.addColorStop(1, 'rgba(3, 5, 10, 0)');
        ctx.fillStyle = outerGrad;
        ctx.beginPath();
        ctx.ellipse(
          shadowLen * 0.62,
          0,
          shadowLen * 0.72 + 10,
          15.5,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();

        ctx.fillStyle = `rgba(3, 5, 10, ${(0.26 * strength).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(
          shadowLen * 0.34,
          0,
          shadowLen * 0.4 + 8,
          12,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();

        ctx.restore();
      }
    } else {
      ctx.save();
      ctx.translate(4, 6);
      ctx.rotate(f.lookAngle + pose.bodyTwist);
      ctx.fillStyle = PALETTE.shadow;
      ctx.beginPath();
      ctx.roundRect(-11, -17, 22, 34, 8);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Raised-hand shadows beneath celebratory fist pumps for depth.
   */
  drawCelebrationHandShadows(
    ctx: CanvasRenderingContext2D,
    f: FighterState,
    v: FighterVisual,
    pose: FighterRenderPose,
    godActive: boolean,
    totalTime: number,
  ): void {
    const pump = 0.5 + 0.5 * Math.sin(totalTime * 8.5);
    if (pump <= 0.05) return;

    const godScale = godActive ? 1.08 : 1.0;
    const bodyScale = (1 + 0.025 * pump) * godScale;
    const handScale = 1.0 + 0.24 * pump;
    const bounce = v.handBounce * 0.06;
    const off = 1.5 + 3.5 * pump;

    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.scale(bodyScale, bodyScale);
    ctx.rotate(f.lookAngle + pose.bodyTwist);

    for (const [hx, hy] of [
      [v.leftHandX + bounce, v.leftHandY],
      [v.rightHandX + bounce, v.rightHandY],
    ]) {
      ctx.save();
      ctx.translate(hx + off, hy + off);
      ctx.scale(handScale * 0.9, handScale * 0.9);
      ctx.fillStyle = PALETTE.shadow;
      ctx.beginPath();
      ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }
}
