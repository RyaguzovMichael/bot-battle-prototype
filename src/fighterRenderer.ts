import { SpotlightState, drawLightningBolt } from './scrapyardScene';
import {
  ARENA_RADIUS,
  DROP_IN_DURATION,
  EDGE_DANGER_THRESHOLD,
  FIGHTER_RADIUS,
  FighterId,
  FighterState,
  PALETTE,
  clamp,
} from './types';

export type ScrapPartKind =
  | 'chassis_left'
  | 'chassis_right'
  | 'head'
  | 'hand_left'
  | 'hand_right'
  | 'foot'
  | 'antenna'
  | 'bolt';

export interface ScrapPart {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  kind: ScrapPartKind;
  owner: FighterId;
  scale: number;
  alpha: number;
}

export interface FighterRenderPose {
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  bodyTwist: number;
  scaleX: number;
  scaleY: number;
}

export interface FighterRenderVisual {
  headOffX: number;
  headOffY: number;
  headRot: number;
  hitFlashTimer: number;
  handBounce: number;
  leftHandX: number;
  leftHandY: number;
  rightHandX: number;
  rightHandY: number;
  ringOutFall: number;
  footStride: number;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/**
 * Draws a detailed WALL-E / "9" inspired scrap-bot using the 6 core primitives:
 * shadow, 2 feet, body, 2 floating hands, head, and optic visor/lenses.
 * Local coordinate convention: +X = forward, Y = left/right shoulders (-17..+17).
 */
export function drawDetailedFighter(
  ctx: CanvasRenderingContext2D,
  f: FighterState,
  v: FighterRenderVisual,
  pose: FighterRenderPose,
  isOverriding: boolean,
  totalTime: number,
  celebrating = false,
  electrocuting = false,
  spotlights: readonly SpotlightState[] = [],
): void {
  const isBlue = f.id === 'blue';
  const electroQuant = Math.floor(totalTime * 26);
  const electroStrobe = electrocuting ? electroQuant % 3 : -1;
  const flash = v.hitFlashTimer > 0 || electroStrobe === 1;
  const darkShock = electroStrobe === 2;

  const bodyColor = flash
    ? '#E0F2FE'
    : darkShock
      ? '#0F172A'
      : isBlue
        ? PALETTE.blueBody
        : PALETTE.redBody;
  const visorColor = flash
    ? '#FFFFFF'
    : darkShock
      ? '#38BDF8'
      : isBlue
        ? PALETTE.blueVisor
        : PALETTE.redVisor;
  const footColor = flash
    ? '#E0F2FE'
    : darkShock
      ? '#05080F'
      : isBlue
        ? '#0369A1'
        : '#9F1239';

  const ringScale = f.ringOut ? Math.max(0, 1 - v.ringOutFall) : 1;
  if (ringScale <= 0.01) return;

  const pump = celebrating ? 0.5 + 0.5 * Math.sin(totalTime * 8.5) : 0;
  const godActive = (isOverriding || f.godMode) && !f.ringOut;
  const godScale = godActive ? 1.08 : 1.0;
  const celebBodyScale = (celebrating ? 1 + 0.025 * pump : 1) * godScale;
  const handScale = celebrating ? 1.0 + 0.24 * pump : 1;
  const idleBob =
    f.speed < 12 && !f.action && !celebrating && !electrocuting
      ? Math.sin(totalTime * 3.8 + (isBlue ? 0 : 1.7)) * 1.1
      : 0;

  const shudderX = electrocuting ? Math.sin(totalTime * 95) * 3.5 : 0;
  const shudderY = electrocuting ? Math.cos(totalTime * 113) * 3.5 : 0;

  const isDropping = f.dropTimer > 0 && !f.ringOut;
  let dropOffsetY = 0;
  let dropScale = 1;
  let dropAlpha = 1;

  if (isDropping) {
    const progress = 1 - clamp(f.dropTimer / DROP_IN_DURATION, 0, 1);
    const fallT = progress * progress;
    const alt = 1 - fallT;
    dropOffsetY = -alt * 270;
    dropScale = 1 + alt * 0.52;
    dropAlpha = clamp(progress / 0.14, 0, 1);

    // Ground landing shadow & shrinking drop-zone reticle at (f.x, f.y)
    ctx.save();
    ctx.translate(f.x, f.y);

    const shadowRx = 7 + fallT * 15;
    const shadowRy = 5.5 + fallT * 11.5;
    ctx.fillStyle = `rgba(3, 5, 10, ${(0.14 + fallT * 0.44).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(0, 1.5, shadowRx, shadowRy, 0, 0, Math.PI * 2);
    ctx.fill();

    const ringR = 19 + alt * 18;
    ctx.strokeStyle = isBlue ? '#38BDF8' : '#F43F5E';
    ctx.globalAlpha = (0.3 + (1 - alt) * 0.4) * dropAlpha;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Vertical air-entry streak trailing behind the falling bot
    if (alt > 0.04) {
      const streakTop = dropOffsetY - 68 * alt;
      const streakGrad = ctx.createLinearGradient(0, dropOffsetY, 0, streakTop);
      streakGrad.addColorStop(
        0,
        isBlue ? 'rgba(125, 211, 252, 0.55)' : 'rgba(251, 113, 133, 0.55)',
      );
      streakGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.strokeStyle = streakGrad;
      ctx.globalAlpha = dropAlpha * 0.85;
      ctx.lineWidth = 4.5 * (0.5 + alt * 0.5);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, dropOffsetY);
      ctx.lineTo(0, streakTop);
      ctx.stroke();
    }

    ctx.restore();
  }

  ctx.save();
  ctx.translate(f.x + shudderX, f.y + shudderY + dropOffsetY);
  if (f.ringOut) {
    ctx.scale(ringScale, ringScale);
    ctx.globalAlpha = ringScale;
  } else if (isDropping) {
    ctx.scale(dropScale * godScale, dropScale * godScale);
    ctx.globalAlpha = dropAlpha;
  } else if (celebrating || godActive) {
    ctx.scale(celebBodyScale, celebBodyScale);
  }

  // 0. Dynamic directional shadows cast away from each tracking spotlight + contact shadow
  if (!f.ringOut && !isDropping) {
    // Grounding contact shadow directly beneath the chassis
    ctx.save();
    ctx.fillStyle = 'rgba(4, 6, 12, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 1.5, 19, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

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

        // Soft elongated cast shadow fading outward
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

        // Tighter umbra core near the bot's base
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
      roundRectPath(ctx, -11, -17, 22, 34, 8);
      ctx.fill();
      ctx.restore();
    }
  }

  // God Mode electric blue body halo
  if (godActive) {
    ctx.save();
    ctx.rotate(f.lookAngle + pose.bodyTwist);
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 3.5;
    ctx.globalAlpha = 0.65 + 0.2 * Math.sin(totalTime * 20);
    ctx.shadowColor = '#0EA5E9';
    ctx.shadowBlur = 16;
    roundRectPath(ctx, -13, -19, 26, 38, 9);
    ctx.stroke();
    ctx.restore();
  }

  // 1 & 2. Semicircular feet moving in antiphase strictly along moveAngle
  ctx.save();
  ctx.rotate(f.moveAngle);
  const stepAmp = 8.5 * v.footStride;
  const leftFootFwd = Math.sin(f.stepPhase) * stepAmp;
  const rightFootFwd = Math.sin(f.stepPhase + Math.PI) * stepAmp;

  for (const [fx, fy] of [
    [leftFootFwd, -9],
    [rightFootFwd, 9],
  ]) {
    ctx.fillStyle = footColor;
    ctx.strokeStyle = PALETTE.stroke;
    ctx.lineWidth = PALETTE.strokeWidth;
    ctx.beginPath();
    ctx.arc(fx, fy, 7, -Math.PI / 2, Math.PI / 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (!flash) {
      // Tread ridge lines / boot rivets
      ctx.strokeStyle = 'rgba(5, 8, 15, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(fx + 2, fy - 4.5);
      ctx.lineTo(fx + 2, fy + 4.5);
      ctx.moveTo(fx + 4.5, fy - 3);
      ctx.lineTo(fx + 4.5, fy + 3);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Enter body lookAngle space
  ctx.save();
  if (f.action === 'dash' && f.actionPhase === 'active') {
    ctx.rotate(f.dashAngle);
    ctx.scale(1.35, 0.75);
    ctx.rotate(-f.dashAngle);
  }
  ctx.rotate(f.lookAngle + pose.bodyTwist);

  // 3. Body chassis (22px deep along X, 34px wide across Y, r=8) + Scrap-bot details
  ctx.save();
  ctx.scale(pose.scaleX, pose.scaleY);

  if (isBlue && !flash) {
    // Rear radio antenna & exhaust vent (behind chassis)
    const antWobble = Math.sin(totalTime * 6 + f.stepPhase * 0.5) * 2.5;
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-10, -10);
    ctx.lineTo(-19, -13 + antWobble);
    ctx.stroke();

    ctx.fillStyle = godActive ? '#E0F2FE' : '#38BDF8';
    if (godActive) {
      ctx.shadowColor = '#38BDF8';
      ctx.shadowBlur = 12;
    }
    ctx.beginPath();
    ctx.arc(-19, -13 + antWobble, godActive ? 2.6 : 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  } else if (!isBlue && !flash) {
    // Coiled exhaust tubes / wires sticking out the back of Raider Red
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-10, -7);
    ctx.quadraticCurveTo(-17, -10, -15, -3);
    ctx.moveTo(-10, 7);
    ctx.quadraticCurveTo(-17, 10, -15, 3);
    ctx.stroke();
  }

  // Main chassis silhouette
  ctx.fillStyle = bodyColor;
  ctx.strokeStyle = PALETTE.stroke;
  ctx.lineWidth = PALETTE.strokeWidth;
  roundRectPath(ctx, -11, -17, 22, 34, 8);
  ctx.fill();
  ctx.stroke();

  if (!flash) {
    if (isBlue) {
      // WALL-E Utility details: brushed highlight + left-shoulder hazard stripe + rivets + rear grille
      ctx.fillStyle = 'rgba(224, 242, 254, 0.16)';
      roundRectPath(ctx, -8, -14, 14, 28, 5);
      ctx.fill();

      // Asymmetric yellow/black hazard stripe on left shoulder (-Y)
      ctx.save();
      roundRectPath(ctx, -9, -15, 18, 9, 3);
      ctx.clip();
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(-9, -15, 18, 9);
      ctx.fillStyle = '#05080F';
      for (let sx = -12; sx < 14; sx += 6) {
        ctx.beginPath();
        ctx.moveTo(sx, -15);
        ctx.lineTo(sx + 3, -15);
        ctx.lineTo(sx - 1, -6);
        ctx.lineTo(sx - 4, -6);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // God Mode electric seam pulse
      if (godActive) {
        ctx.strokeStyle = '#E0F2FE';
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = 0.78 + 0.22 * Math.sin(totalTime * 24);
        ctx.beginPath();
        ctx.moveTo(-9, 0);
        ctx.lineTo(9, 0);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Rear vent grille & corner rivets
      ctx.fillStyle = '#05080F';
      for (const vy of [-4, 0, 4]) {
        ctx.fillRect(-9.5, vy - 0.8, 3.5, 1.6);
      }
      for (const [rx, ry] of [
        [-7, 13],
        [7, 13],
        [7, -13],
      ]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // "9" Raider Red details: welded center seam + rust-bronze bolted right shoulder patch + rivets
      ctx.strokeStyle = '#05080F';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, 0);
      ctx.stroke();
      // Weld stitches across seam
      ctx.lineWidth = 1.2;
      for (let sx = -7; sx <= 7; sx += 4.5) {
        ctx.beginPath();
        ctx.moveTo(sx, -2.5);
        ctx.lineTo(sx, 2.5);
        ctx.stroke();
      }

      // Asymmetric rust-bronze armor patch on right shoulder (+Y)
      ctx.fillStyle = '#9A3412';
      ctx.strokeStyle = '#05080F';
      ctx.lineWidth = 1.6;
      roundRectPath(ctx, -8, 6, 15, 9, 3);
      ctx.fill();
      ctx.stroke();

      // Rivets on patch & left shoulder
      ctx.fillStyle = '#05080F';
      for (const [rx, ry] of [
        [-5, 10.5],
        [4, 10.5],
        [-6, -12],
        [6, -12],
      ]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();

  // 4. Semicircular energy shield barrier in front of fighter during active block
  if (f.action === 'block' && f.actionPhase === 'active') {
    const shieldCx = 2;
    const shieldCy = 0;
    const shieldR = FIGHTER_RADIUS + 9;
    const startAng = -Math.PI * 0.52;
    const endAng = Math.PI * 0.52;
    const pulse = 0.88 + 0.12 * Math.sin(totalTime * 18);
    const isGodShield = godActive;
    const rgb = isGodShield ? '56, 189, 248' : isBlue ? '56, 189, 248' : '251, 113, 133';
    const edgeAlpha = (isGodShield ? 0.5 : 0.34) * pulse;
    const outerStroke = isGodShield ? '#7DD3FC' : isBlue ? '#38BDF8' : '#FB7185';
    const glowColor = isGodShield ? '#0EA5E9' : isBlue ? '#38BDF8' : '#FDA4AF';
    const coreColor = isBlue ? '#E0F2FE' : '#FFE4E6';

    ctx.save();

    // Translucent radial-gradient energy dome fill
    const domeGrad = ctx.createRadialGradient(shieldCx, shieldCy, 16, shieldCx, shieldCy, shieldR);
    domeGrad.addColorStop(0, `rgba(${rgb}, 0)`);
    domeGrad.addColorStop(0.55, `rgba(${rgb}, ${(edgeAlpha * 0.38).toFixed(3)})`);
    domeGrad.addColorStop(1, `rgba(${rgb}, ${edgeAlpha.toFixed(3)})`);
    ctx.fillStyle = domeGrad;
    ctx.beginPath();
    ctx.arc(shieldCx, shieldCy, shieldR, startAng, endAng);
    ctx.arc(shieldCx, shieldCy, 16, endAng, startAng, true);
    ctx.closePath();
    ctx.fill();

    // Subtle segmented energy ribs / hex-arc ticks along the shield dome
    ctx.strokeStyle = coreColor;
    ctx.globalAlpha = 0.45 * pulse;
    ctx.lineWidth = 1.4;
    for (let i = -2; i <= 2; i++) {
      const a = i * (Math.PI * 0.19);
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(shieldCx + cosA * (shieldR - 8), shieldCy + sinA * (shieldR - 8));
      ctx.lineTo(shieldCx + cosA * (shieldR - 1.5), shieldCy + sinA * (shieldR - 1.5));
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(shieldCx, shieldCy, shieldR - 5.5, startAng * 0.85, endAng * 0.85);
    ctx.stroke();

    // Bright outer semicircular energy barrier stroke + crisp white-hot inner core arc
    ctx.lineCap = 'round';
    ctx.strokeStyle = outerStroke;
    ctx.lineWidth = 4.5;
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 16;
    ctx.globalAlpha = 0.92 * pulse;
    ctx.beginPath();
    ctx.arc(shieldCx, shieldCy, shieldR, startAng, endAng);
    ctx.stroke();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.shadowBlur = 8;
    ctx.globalAlpha = 0.94 * pulse;
    ctx.beginPath();
    ctx.arc(shieldCx, shieldCy, shieldR - 1, startAng * 0.94, endAng * 0.94);
    ctx.stroke();

    ctx.restore();
  }

  // 5 & 6. Two floating circular hands (r = 6.5px) with scrap-bot tool details
  const bounce = v.handBounce * 0.06;
  const isDash = f.action === 'dash' && f.actionPhase === 'active';
  const handLag = isDash ? -6 : 0;

  const lx = v.leftHandX + bounce + handLag;
  const ly = v.leftHandY - idleBob * 0.5;
  const rx = v.rightHandX + bounce + handLag;
  const ry = v.rightHandY + idleBob * 0.5;

  drawDetailedHand(ctx, lx, ly, isBlue, 'left', f, flash, bodyColor, handScale, pump);
  drawDetailedHand(ctx, rx, ry, isBlue, 'right', f, flash, bodyColor, handScale, pump);

  // God Mode lightning trails crackling along punching / pushing arms
  if (
    godActive &&
    (f.action === 'jab' || f.action === 'push') &&
    (f.actionPhase === 'windup' || f.actionPhase === 'active')
  ) {
    const armSeed = Math.floor(totalTime * 38);
    const isStrike = f.actionPhase === 'active';
    const armWidth = isStrike ? 1.55 : 1.05;
    const armAlpha = isStrike ? 0.96 : 0.72;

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
      // Push: both arms crackle during wide windup & twin-palm blast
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
  }

  ctx.restore(); // exit lookAngle space so head displacement is in world space

  // 7. Head (18x18px rounded square, r=5px) + spring hit displacement + 8. Optic Lenses/Eye
  ctx.save();
  ctx.translate(v.headOffX, v.headOffY);
  ctx.rotate(f.lookAngle + pose.bodyTwist * 0.65 + v.headRot);

  const headLag = isDash ? -4 : 0;
  ctx.fillStyle = bodyColor;
  ctx.strokeStyle = PALETTE.stroke;
  ctx.lineWidth = PALETTE.strokeWidth;
  roundRectPath(ctx, -9 + headLag, -9, 18, 18, 5);
  ctx.fill();
  ctx.stroke();

  if (flash) {
    ctx.fillStyle = PALETTE.hitFlash;
    roundRectPath(ctx, 4 + headLag, -6, 4, 12, 1.5);
    ctx.fill();
  } else if (isBlue) {
    // WALL-E top hatch detail
    ctx.strokeStyle = 'rgba(5, 8, 15, 0.5)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-5 + headLag, -5, 7, 10);

    // Twin asymmetric binocular lenses on front edge
    const squint =
      f.actionPhase === 'active' || f.action === 'block' ? 0.72 : 1.0;

    // Dark optic housing bar
    ctx.fillStyle = '#05080F';
    roundRectPath(ctx, 3 + headLag, -7, 6, 14, 2);
    ctx.fill();

    // Glowing lenses (left slightly smaller, right slightly larger — classic WALL-E charm)
    ctx.save();
    ctx.fillStyle = visorColor;
    ctx.shadowColor = visorColor;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.ellipse(6.2 + headLag, -3.3, 2.3 * squint, 2.6, 0, 0, Math.PI * 2);
    ctx.ellipse(6.2 + headLag, 3.2, 2.7 * squint, 3.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else {
    // "9" Raider Red: diagonal weld crack on helmet + single predatory diaphragm optic eye
    ctx.strokeStyle = '#05080F';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-6 + headLag, -6);
    ctx.lineTo(-1 + headLag, -2);
    ctx.lineTo(-3 + headLag, 3);
    ctx.stroke();

    // Optic socket
    ctx.fillStyle = '#05080F';
    ctx.beginPath();
    ctx.arc(5.5 + headLag, 0, 5.2, -Math.PI * 0.6, Math.PI * 0.6);
    ctx.closePath();
    ctx.fill();

    // Glowing cyclops eye (flares wider on windup/active)
    const flare =
      f.action === 'jab' || f.action === 'push' ? 1.2 : 1.0;
    ctx.save();
    ctx.fillStyle = '#FB7185';
    ctx.shadowColor = '#F43F5E';
    ctx.shadowBlur = 11;
    ctx.beginPath();
    ctx.arc(6.0 + headLag, 0, 3.4 * flare, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = visorColor;
    ctx.beginPath();
    ctx.arc(6.4 + headLag, 0, 1.8 * flare, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();

  // Subtle electric rim-wall reflection on the side of the bot facing the arena edge
  if (!f.ringOut && !electrocuting) {
    const distFromCenter = Math.hypot(f.x, f.y);
    const rimGlowStart = ARENA_RADIUS * 0.45;
    if (distFromCenter > rimGlowStart) {
      const edgeT = clamp(
        (distFromCenter - rimGlowStart) / (ARENA_RADIUS - rimGlowStart),
        0,
        1,
      );
      const inDanger = distFromCenter > EDGE_DANGER_THRESHOLD;
      const wallAngle = Math.atan2(f.y, f.x);
      const sheenColor = inDanger ? '251, 113, 133' : '125, 211, 252';
      const sheenAlpha = (inDanger ? 0.42 : 0.28) * edgeT;

      ctx.save();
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
  }

  // Darken fighter as they drop into the abyss
  if (f.ringOut && v.ringOutFall > 0) {
    ctx.fillStyle = `rgba(11, 14, 20, ${clamp(v.ringOutFall * 0.85, 0, 0.85)})`;
    ctx.beginPath();
    ctx.arc(0, 0, FIGHTER_RADIUS + 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crackling high-voltage arcs across chassis during rim electrocution
  if (electrocuting) {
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
  }

  // God Mode: electric blue lightning tendrils seeping outward in all directions
  if (godActive && !electrocuting) {
    const godQuant = Math.floor(totalTime * 26);
    const arcCount = 5 + (godQuant % 2);
    for (let k = 0; k < arcCount; k++) {
      const seed = godQuant * 37 + k * 53;
      const hash = Math.sin(seed * 12.9898) * 43758.5453;
      const rand = hash - Math.floor(hash);
      const baseAngle = rand * Math.PI * 2 + k * ((Math.PI * 2) / arcCount);
      const sweep = Math.sin(seed * 4.1) * 0.42;
      const rIn = 12 + (k % 2) * 3;
      const rOut = 24 + Math.abs(Math.sin(seed * 7.13)) * 14;
      const outerColor = k % 2 === 0 ? '#38BDF8' : '#7DD3FC';
      drawLightningBolt(
        ctx,
        Math.cos(baseAngle) * rIn,
        Math.sin(baseAngle) * rIn,
        Math.cos(baseAngle + sweep) * rOut,
        Math.sin(baseAngle + sweep) * rOut,
        5,
        3.8,
        seed,
        outerColor,
        '#FFFFFF',
        1.05,
        0.78,
      );
    }
  }

  ctx.restore();
}

function drawDetailedHand(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  isBlue: boolean,
  side: 'left' | 'right',
  f: FighterState,
  flash: boolean,
  bodyColor: string,
  handScale = 1,
  celebratePump = 0,
): void {
  // Raised-hand shadow beneath celebratory fist pump for depth
  if (celebratePump > 0.05) {
    const off = 1.5 + 3.5 * celebratePump;
    ctx.save();
    ctx.translate(hx + off, hy + off);
    ctx.scale(handScale * 0.9, handScale * 0.9);
    ctx.fillStyle = PALETTE.shadow;
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(hx, hy);
  if (handScale !== 1) {
    ctx.scale(handScale, handScale);
  }

  if (!flash) {
    if (isBlue) {
      // Piston clamp prongs in front of hand
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = PALETTE.stroke;
      ctx.lineWidth = 1.5;
      ctx.fillRect(3, -4.5, 5, 2.5);
      ctx.strokeRect(3, -4.5, 5, 2.5);
      ctx.fillRect(3, 2, 5, 2.5);
      ctx.strokeRect(3, 2, 5, 2.5);
    } else if (side === 'left') {
      // Jagged scrap claw prongs on Red's left hand
      ctx.fillStyle = '#64748B';
      ctx.strokeStyle = PALETTE.stroke;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(2, -4);
      ctx.lineTo(9, -5.5);
      ctx.lineTo(5, -1);
      ctx.lineTo(9, 1);
      ctx.lineTo(5, 3);
      ctx.lineTo(8.5, 5.5);
      ctx.lineTo(2, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Heavy welding press band on Red's right hand
      const hot =
        (f.action === 'push' || (f.action === 'jab' && f.jabSeq % 2 === 1)) &&
        (f.actionPhase === 'active' || f.actionPhase === 'windup');
      ctx.fillStyle = hot ? '#FB923C' : '#9A3412';
      ctx.strokeStyle = PALETTE.stroke;
      ctx.lineWidth = 1.6;
      if (hot) {
        ctx.shadowColor = '#F97316';
        ctx.shadowBlur = 10;
      }
      ctx.beginPath();
      ctx.roundRect(1, -5.5, 7, 11, 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }

  // Core circular hand primitive (r = 6.5px)
  ctx.fillStyle = bodyColor;
  ctx.strokeStyle = PALETTE.stroke;
  ctx.lineWidth = PALETTE.strokeWidth;
  ctx.beginPath();
  ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (!flash) {
    // Hydraulic wrist cap dot
    ctx.fillStyle = '#05080F';
    ctx.beginPath();
    ctx.arc(-1.5, 0, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function drawScrapPart(
  ctx: CanvasRenderingContext2D,
  part: ScrapPart,
  totalTime: number,
): void {
  if (part.alpha <= 0.01 || part.scale <= 0.01) return;
  const isBlue = part.owner === 'blue';
  const bodyColor = isBlue ? PALETTE.blueBody : PALETTE.redBody;
  const footColor = isBlue ? '#0369A1' : '#9F1239';

  ctx.save();
  ctx.translate(part.x, part.y);
  ctx.rotate(part.angle);
  ctx.scale(part.scale, part.scale);
  ctx.globalAlpha = part.alpha;

  // Drop shadow
  ctx.fillStyle = PALETTE.shadow;
  ctx.beginPath();
  ctx.arc(2.5, 3.5, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = PALETTE.stroke;
  ctx.lineWidth = 2.2;

  switch (part.kind) {
    case 'chassis_left': {
      ctx.fillStyle = bodyColor;
      roundRectPath(ctx, -10, -8, 20, 15, 5);
      ctx.fill();
      ctx.stroke();
      if (isBlue) {
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(-7, -5, 13, 6);
      } else {
        ctx.fillStyle = '#05080F';
        ctx.fillRect(-7, 2, 13, 2);
      }
      break;
    }
    case 'chassis_right': {
      ctx.fillStyle = isBlue ? bodyColor : '#9A3412';
      roundRectPath(ctx, -10, -7, 20, 14, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#05080F';
      ctx.beginPath();
      ctx.arc(-5, 0, 1.5, 0, Math.PI * 2);
      ctx.arc(5, 0, 1.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'head': {
      ctx.fillStyle = bodyColor;
      roundRectPath(ctx, -9, -9, 18, 18, 5);
      ctx.fill();
      ctx.stroke();
      // Dying flickering optic
      const flicker = Math.sin(totalTime * 29 + part.x) > 0.25 ? 0.85 : 0.15;
      ctx.fillStyle = '#05080F';
      ctx.fillRect(3, -6, 5, 12);
      ctx.fillStyle = isBlue ? PALETTE.blueVisor : PALETTE.redVisor;
      ctx.globalAlpha = part.alpha * flicker;
      ctx.beginPath();
      ctx.arc(5.5, isBlue ? 2 : 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'hand_left':
    case 'hand_right': {
      ctx.fillStyle = '#475569';
      ctx.fillRect(2, -4, 5, 8);
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'foot': {
      ctx.fillStyle = footColor;
      ctx.beginPath();
      ctx.arc(0, 0, 6.8, -Math.PI / 2, Math.PI / 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'antenna': {
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-7, 0);
      ctx.lineTo(7, 2);
      ctx.stroke();
      ctx.fillStyle = isBlue ? '#38BDF8' : '#FB7185';
      ctx.beginPath();
      ctx.arc(7, 2, 2.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'bolt': {
      ctx.fillStyle = '#64748B';
      ctx.fillRect(-3.5, -2.5, 7, 5);
      ctx.strokeRect(-3.5, -2.5, 7, 5);
      break;
    }
  }

  ctx.restore();
}
