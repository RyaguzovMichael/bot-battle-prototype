import {
  ABILITY_SPECS,
  ARENA_RADIUS,
  DROP_IN_DURATION,
  ELECTROCUTE_DURATION,
  FIGHTER_RADIUS,
  MAX_HP,
  PALETTE,
} from '../config';
import {
  FighterId,
  FighterState,
  clamp,
  computeActionPhase,
  easeOutCubic,
  easeOutExpo,
  getEffectiveAbilitySpec,
  lerpAngle,
  stepSpring,
} from '../types';
import type { DecalLayer } from './decals';
import type { VfxSystem } from './vfx';
import { BotSpriteAtlas, type BotSpriteRenderMode } from './botSprites';

export type ScrapPartKind =
  | 'chassis_left'
  | 'chassis_right'
  | 'head'
  | 'hand_left'
  | 'hand_right'
  | 'foot'
  | 'bolt'
  | 'plate'
  | 'shard'
  | 'gear';

export type ScrapPartStatus = 'arena' | 'carried' | 'dumped' | 'falling';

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
  status: ScrapPartStatus;
  carrierId: number | null;
  carryOffsetX: number;
  carryOffsetY: number;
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

export interface FighterVisual {
  headOffX: number;
  headOffY: number;
  headVelX: number;
  headVelY: number;
  headRot: number;
  headRotVel: number;
  hitFlashTimer: number;
  handBounce: number;
  handBounceVel: number;
  leftHandX: number;
  leftHandY: number;
  leftHandVx: number;
  leftHandVy: number;
  rightHandX: number;
  rightHandY: number;
  rightHandVx: number;
  rightHandVy: number;
  ringOutFall: number;
  footStride: number;
  footPhase: number;
  footSpeed: number;
  footYaw: number;
  damageSmokeTimer: number;
  skidTimer: number;
  godSparkTimer: number;
  shattered: boolean;
  electrocuteTime: number;
  pendingBlockStun: boolean;
  stunActive: boolean;
  stunElapsed: number;
  stunHeadTilt: number;
  stunSparkTimer: number;
}

const SCRAP_PART_KINDS: readonly ScrapPartKind[] = [
  'chassis_left',
  'chassis_right',
  'head',
  'hand_left',
  'hand_right',
  'foot',
  'foot',
  'gear',
  'bolt',
  'bolt',
  'plate',
];

function createFighterVisual(id: FighterId): FighterVisual {
  return {
    headOffX: 0,
    headOffY: 0,
    headVelX: 0,
    headVelY: 0,
    headRot: 0,
    headRotVel: 0,
    hitFlashTimer: 0,
    handBounce: 0,
    handBounceVel: 0,
    leftHandX: 14,
    leftHandY: -15,
    leftHandVx: 0,
    leftHandVy: 0,
    rightHandX: 14,
    rightHandY: 15,
    rightHandVx: 0,
    rightHandVy: 0,
    ringOutFall: 0,
    footStride: 0,
    footPhase: id === 'blue' ? 0 : Math.PI * 0.5,
    footSpeed: 0,
    footYaw: 0,
    damageSmokeTimer: 0,
    skidTimer: 0,
    godSparkTimer: 0,
    shattered: false,
    electrocuteTime: 0,
    pendingBlockStun: false,
    stunActive: false,
    stunElapsed: 0,
    stunHeadTilt: 1,
    stunSparkTimer: 0,
  };
}

const STUN_VISUAL_MIN_HITSTUN = 0.35;

const FOOT_FULL_STRIDE_SPEED = 60;
const FOOT_MAX_WALK_SPEED = 195;
const FOOT_SPEED_SMOOTH_RATE = 8.0;
const FOOT_STRIDE_SMOOTH_RATE = 9.0;
const FOOT_YAW_SMOOTH_RATE = 5.5;
const FOOT_PHASE_PER_PX = 0.082;
const FOOT_MAX_YAW = 0.2;
const FOOT_MAX_STRIDE_AMP = 9.5;
const FOOT_HIP_OFFSET_Y = 8;
const FOOT_SKID_MIN_HITSTUN = 0.2;

/**
 * Returns optic glow power in [0, 1] during stun:
 * quick power-down right after the impact flash, completely dark through stun,
 * then a brief mechanical reboot flicker right before recovery.
 */
export function computeStunEyePower(f: FighterState, v: FighterVisual): number {
  if (!v.stunActive || f.hitstun <= 0) return 1;

  // Brief power-down drop right after the initial hit-flash clears
  if (v.stunElapsed < 0.11) {
    const downT = clamp((v.stunElapsed - 0.04) / 0.07, 0, 1);
    return 1 - downT;
  }

  // Reboot flicker over the final recovery window (0.22s -> 0.05s)
  if (f.hitstun < 0.22) {
    const wakeT = clamp((0.22 - f.hitstun) / 0.17, 0, 1);
    if (wakeT < 0.24) {
      return (wakeT / 0.24) * 0.52;
    }
    if (wakeT < 0.44) {
      return 0.08;
    }
    return 0.28 + 0.72 * ((wakeT - 0.44) / 0.56);
  }

  return 0;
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
 * Manages fighter render interpolation, spring-driven visual state, poses,
 * KO scrap physics, and pure procedural fighter/scrap geometry rendering.
 * Shadows, rim lighting, and electricity are rendered by dedicated systems.
 */
const MAX_DUMPED_SCRAP = 64;
const COMBAT_DEBRIS_KINDS: readonly ScrapPartKind[] = ['bolt', 'plate', 'shard', 'gear'];

export class FighterRenderer {
  private sprites = new BotSpriteAtlas();
  private visuals: Record<FighterId, FighterVisual> = {
    blue: createFighterVisual('blue'),
    red: createFighterVisual('red'),
  };
  private dashTrailAccum: Record<FighterId, number> = { blue: 0, red: 0 };
  private scrapParts: ScrapPart[] = [];

  getVisual(id: FighterId): FighterVisual {
    return this.visuals[id];
  }

  getScrapParts(): ScrapPart[] {
    return this.scrapParts;
  }

  getDumpedScrapParts(): ScrapPart[] {
    return this.scrapParts.filter((p) => p.status === 'dumped');
  }

  getActiveScrapParts(): ScrapPart[] {
    return this.scrapParts.filter((p) => p.status !== 'dumped');
  }

  reset(): void {
    this.visuals.blue = createFighterVisual('blue');
    this.visuals.red = createFighterVisual('red');
    this.dashTrailAccum = { blue: 0, red: 0 };
    this.scrapParts = [];
  }

  /**
   * Transitions to the next round while preserving scrap already dumped outside the arena
   * and keeping visual spring state intact for any fighter that survived and drove to start.
   */
  beginNextRound(blueRespawned = true, redRespawned = true): void {
    if (blueRespawned) {
      this.resetFighter('blue');
    }
    if (redRespawned) {
      this.resetFighter('red');
    }
    this.scrapParts = this.scrapParts.filter((p) => p.status === 'dumped' && p.alpha > 0.05);
    if (this.scrapParts.length > MAX_DUMPED_SCRAP) {
      this.scrapParts.splice(0, this.scrapParts.length - MAX_DUMPED_SCRAP);
    }
  }

  resetFighter(id: FighterId): void {
    this.visuals[id] = createFighterVisual(id);
    this.dashTrailAccum[id] = 0;
  }

  resetDashTrail(id: FighterId): void {
    this.dashTrailAccum[id] = 0;
  }

  applyHitImpulse(target: FighterId, dirX: number, dirY: number, heavy: boolean): void {
    const v = this.visuals[target];
    v.hitFlashTimer = 0.036;
    const impulse = heavy ? 8.2 : 6.2;
    v.headVelX += dirX * impulse * 18;
    v.headVelY += dirY * impulse * 18;
    v.headOffX = clamp(v.headOffX + dirX * impulse, -10, 10);
    v.headOffY = clamp(v.headOffY + dirY * impulse, -10, 10);
    v.headRotVel += (Math.random() > 0.5 ? 1 : -1) * (heavy ? 8.5 : 5.5);
  }

  applyBlockedImpulse(
    attacker: FighterId,
    target: FighterId,
    dirX = 0,
    dirY = 0,
  ): void {
    this.visuals[target].handBounceVel = -120;
    const av = this.visuals[attacker];
    av.hitFlashTimer = Math.max(av.hitFlashTimer, 0.06);
    av.pendingBlockStun = true;
    if (dirX !== 0 || dirY !== 0) {
      av.headVelX -= dirX * 72;
      av.headVelY -= dirY * 72;
      av.headOffX = clamp(av.headOffX - dirX * 4.2, -10, 10);
      av.headOffY = clamp(av.headOffY - dirY * 4.2, -10, 10);
    }
    av.headRotVel += (Math.random() > 0.5 ? 1 : -1) * 6.5;
  }

  startElectrocution(loser: FighterId): void {
    this.visuals[loser].electrocuteTime = 0;
  }

  shatterFighter(
    loser: FighterId,
    x: number,
    y: number,
    vx: number,
    vy: number,
    lookAngle: number,
  ): void {
    this.visuals[loser].shattered = true;
    for (let i = 0; i < SCRAP_PART_KINDS.length; i++) {
      const ang = (i / SCRAP_PART_KINDS.length) * Math.PI * 2 + (Math.random() - 0.5) * 0.6;
      const spd = 115 + Math.random() * 195;
      this.scrapParts.push({
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 8,
        vx: Math.cos(ang) * spd + vx * 0.35,
        vy: Math.sin(ang) * spd + vy * 0.35,
        angle: lookAngle + (Math.random() - 0.5) * 1.2,
        vAngle: (Math.random() - 0.5) * 16,
        kind: SCRAP_PART_KINDS[i],
        owner: loser,
        scale: 1,
        alpha: 1,
        status: 'arena',
        carrierId: null,
        carryOffsetX: 0,
        carryOffsetY: 0,
      });
    }
  }

  spawnCombatDebris(
    owner: FighterId,
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    count: number,
  ): void {
    const baseAngle = Math.atan2(dirY, dirX);
    for (let i = 0; i < count; i++) {
      const ang = baseAngle + (Math.random() - 0.5) * 1.6;
      const spd = 65 + Math.random() * 125;
      const kind = COMBAT_DEBRIS_KINDS[Math.floor(Math.random() * COMBAT_DEBRIS_KINDS.length)];
      this.scrapParts.push({
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 10,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        angle: Math.random() * Math.PI * 2,
        vAngle: (Math.random() - 0.5) * 14,
        kind,
        owner,
        scale: 0.82 + Math.random() * 0.25,
        alpha: 1,
        status: 'arena',
        carrierId: null,
        carryOffsetX: 0,
        carryOffsetY: 0,
      });
    }
  }

  interpolateFighter(a: FighterState, b: FighterState, alpha: number): FighterState {
    // Snap cleanly on mid-round respawn (e.g. Red respawning from the sky in God Mode)
    if (b.dropTimer > a.dropTimer || Math.hypot(b.x - a.x, b.y - a.y) > 95) {
      return { ...b };
    }

    const actionElapsed =
      a.action === b.action
        ? a.actionElapsed + (b.actionElapsed - a.actionElapsed) * alpha
        : a.action === null && b.action !== null
          ? b.actionElapsed * alpha
          : b.actionElapsed;

    const hitstun =
      b.hitstun <= a.hitstun
        ? a.hitstun + (b.hitstun - a.hitstun) * alpha
        : b.hitstun;

    return {
      ...b,
      x: a.x + (b.x - a.x) * alpha,
      y: a.y + (b.y - a.y) * alpha,
      lookAngle: lerpAngle(a.lookAngle, b.lookAngle, alpha),
      moveAngle: lerpAngle(a.moveAngle, b.moveAngle, alpha),
      stepPhase: a.stepPhase + (b.stepPhase - a.stepPhase) * alpha,
      dropTimer: a.dropTimer + (b.dropTimer - a.dropTimer) * alpha,
      hitstun,
      actionElapsed,
      actionPhase: b.action
        ? computeActionPhase(b.action, actionElapsed, b.godMode)
        : 'none',
    };
  }

  updateScrap(dt: number): void {
    let dumpedCount = 0;
    for (let i = this.scrapParts.length - 1; i >= 0; i--) {
      const part = this.scrapParts[i];
      if (part.status === 'carried') continue;

      part.x += part.vx * dt;
      part.y += part.vy * dt;
      const linDrag = part.status === 'dumped' ? 5.2 : 3.4;
      const rotDrag = part.status === 'dumped' ? 4.5 : 3.2;
      part.vx *= Math.exp(-linDrag * dt);
      part.vy *= Math.exp(-linDrag * dt);
      part.angle += part.vAngle * dt;
      part.vAngle *= Math.exp(-rotDrag * dt);

      if (part.status === 'arena') {
        if (Math.hypot(part.x, part.y) > ARENA_RADIUS) {
          part.status = 'falling';
        }
      } else if (part.status === 'falling') {
        part.scale = Math.max(0, part.scale - dt * 1.4);
        part.alpha = Math.max(0, part.alpha - dt * 1.4);
        if (part.alpha <= 0.01 || part.scale <= 0.01) {
          this.scrapParts.splice(i, 1);
        }
      } else if (part.status === 'dumped') {
        dumpedCount += 1;
        const r = Math.hypot(part.x, part.y);
        const minDumpR = ARENA_RADIUS + 48;
        if (r < minDumpR && r > 0.001) {
          part.x = (part.x / r) * minDumpR;
          part.y = (part.y / r) * minDumpR;
        }
        // Gently settle dumped scrap slightly dimmer into the scrapyard ground
        if (part.alpha > 0.84) {
          part.alpha = Math.max(0.84, part.alpha - dt * 0.4);
        }
      }
    }

    // Cap total accumulated dumped scrap so long sessions stay crisp
    if (dumpedCount > MAX_DUMPED_SCRAP) {
      let excess = dumpedCount - MAX_DUMPED_SCRAP;
      for (let i = 0; i < this.scrapParts.length && excess > 0; i++) {
        if (this.scrapParts[i].status === 'dumped') {
          this.scrapParts.splice(i, 1);
          i -= 1;
          excess -= 1;
        }
      }
    }
  }

  updateFighterVisual(
    dt: number,
    f: FighterState,
    celebrating: boolean,
    vfx: VfxSystem,
    decals: DecalLayer,
    roundOver = false,
  ): void {
    const v = this.visuals[f.id];

    if (v.hitFlashTimer > 0) {
      v.hitFlashTimer = Math.max(0, v.hitFlashTimer - dt);
    }

    // Track full stun visual state (block counter-stun or any long stun)
    const canBeStunned =
      !roundOver && !f.ringOut && f.dropTimer <= 0 && f.hp > 0 && f.hitstun > 0;
    const enteringStun =
      canBeStunned &&
      (v.pendingBlockStun || (!v.stunActive && f.hitstun >= STUN_VISUAL_MIN_HITSTUN));
    v.pendingBlockStun = false;

    if (!canBeStunned) {
      v.stunActive = false;
      v.stunElapsed = 0;
      v.stunSparkTimer = 0;
    } else if (enteringStun) {
      v.stunActive = true;
      v.stunElapsed = 0;
      v.stunHeadTilt = Math.random() > 0.5 ? 1 : -1;
      v.stunSparkTimer = 0.1;
    } else if (v.stunActive) {
      v.stunElapsed += dt;
    }

    // Occasional tiny short-circuit sparks & faint smoke wisp while stunned
    if (v.stunActive && f.hitstun > 0.14) {
      v.stunSparkTimer -= dt;
      if (v.stunSparkTimer <= 0) {
        v.stunSparkTimer = 0.2 + Math.random() * 0.14;
        const ang = Math.random() * Math.PI * 2;
        const spd = 38 + Math.random() * 48;
        vfx.addParticle({
          x: f.x + v.headOffX + Math.cos(ang) * 7,
          y: f.y + v.headOffY + Math.sin(ang) * 7,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          size: 1.9 + Math.random() * 1.1,
          color: Math.random() > 0.4 ? '#7DD3FC' : '#E0F2FE',
          age: 0,
          life: 0.14 + Math.random() * 0.08,
          rotation: Math.random() * Math.PI,
          rotSpeed: (Math.random() - 0.5) * 12,
        });
        if (Math.random() < 0.35) {
          vfx.addSmoke({
            x: f.x + v.headOffX + (Math.random() - 0.5) * 6,
            y: f.y + v.headOffY - 4,
            vx: (Math.random() - 0.5) * 12,
            vy: -14 - Math.random() * 10,
            radius: 2.4 + Math.random() * 1.4,
            alpha: 0.2,
            age: 0,
            life: 0.34 + Math.random() * 0.14,
          });
        }
      }
    }

    if (f.ringOut) {
      v.electrocuteTime += dt;
      if (v.electrocuteTime < ELECTROCUTE_DURATION) {
        v.ringOutFall = 0;
        if (Math.random() < 0.75) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 70 + Math.random() * 140;
          vfx.addParticle({
            x: f.x + (Math.random() - 0.5) * 14,
            y: f.y + (Math.random() - 0.5) * 14,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 2.8 + Math.random() * 2.5,
            color: Math.random() > 0.45 ? '#FFFFFF' : '#38BDF8',
            age: 0,
            life: 0.16 + Math.random() * 0.12,
            rotation: Math.random() * Math.PI,
            rotSpeed: 12,
          });
        }
        if (Math.random() < 0.25) {
          vfx.addSmoke({
            x: f.x,
            y: f.y,
            vx: (Math.random() - 0.5) * 20,
            vy: -18 - Math.random() * 14,
            radius: 4 + Math.random() * 3,
            alpha: 0.35,
            age: 0,
            life: 0.38,
          });
        }
      } else {
        v.ringOutFall = clamp((v.electrocuteTime - ELECTROCUTE_DURATION) * 1.4, 0, 1);
      }
    } else {
      v.electrocuteTime = 0;
      v.ringOutFall = 0;
    }

    // Low HP damage smoke & electrical sparks (< 40% HP)
    if (!f.ringOut && f.hp > 0 && f.hp < MAX_HP * 0.4) {
      v.damageSmokeTimer -= dt;
      if (v.damageSmokeTimer <= 0) {
        v.damageSmokeTimer = 0.14 + Math.random() * 0.16;
        vfx.addSmoke({
          x: f.x + (Math.random() - 0.5) * 10,
          y: f.y + (Math.random() - 0.5) * 10,
          vx: (Math.random() - 0.5) * 18,
          vy: -16 - Math.random() * 14,
          radius: 3.5 + Math.random() * 3,
          alpha: 0.34,
          age: 0,
          life: 0.45 + Math.random() * 0.2,
        });
        if (Math.random() < 0.45) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 45 + Math.random() * 75;
          vfx.addParticle({
            x: f.x,
            y: f.y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 2.4,
            color: Math.random() > 0.4 ? '#FCD34D' : '#FB923C',
            age: 0,
            life: 0.18 + Math.random() * 0.1,
            rotation: 0,
            rotSpeed: 8,
          });
        }
      }
    }

    // Skid scuffs when knocked back rapidly
    if (!f.ringOut && f.hitstun > 0 && f.speed > 260) {
      v.skidTimer -= dt;
      if (v.skidTimer <= 0) {
        v.skidTimer = 0.045;
        decals.stampSkidScuff(f.x, f.y, f.vx, f.vy);
      }
    }

    // Ongoing electric sparks off Blue in God Mode (~14 sparks/sec)
    if (f.godMode && !f.ringOut) {
      v.godSparkTimer -= dt;
      while (v.godSparkTimer <= 0) {
        v.godSparkTimer += 1 / 14 + (Math.random() - 0.5) * 0.025;
        const ang = Math.random() * Math.PI * 2;
        const r = 12 + Math.random() * 8;
        const spd = 65 + Math.random() * 115;
        const roll = Math.random();
        const color = roll < 0.36 ? '#7DD3FC' : roll < 0.72 ? '#38BDF8' : '#FFFFFF';
        vfx.addParticle({
          x: f.x + Math.cos(ang) * r,
          y: f.y + Math.sin(ang) * r,
          vx: Math.cos(ang) * spd + (Math.random() - 0.5) * 30,
          vy: Math.sin(ang) * spd + (Math.random() - 0.5) * 30,
          size: 2.2 + Math.random() * 2.0,
          color,
          age: 0,
          life: 0.14 + Math.random() * 0.12,
          rotation: Math.random() * Math.PI,
          rotSpeed: (Math.random() - 0.5) * 14,
        });
      }
    } else {
      v.godSparkTimer = 0;
    }

    // Damped springs for head and hand bounce
    const kHead = 280;
    const cHead = 24;
    [v.headOffX, v.headVelX] = stepSpring(v.headOffX, v.headVelX, 0, kHead, cHead, dt);
    [v.headOffY, v.headVelY] = stepSpring(v.headOffY, v.headVelY, 0, kHead, cHead, dt);
    v.headOffX = clamp(v.headOffX, -10, 10);
    v.headOffY = clamp(v.headOffY, -10, 10);

    const headRotTarget = v.stunActive ? v.stunHeadTilt * 0.22 : 0;
    const kHeadRot = v.stunActive ? 150 : kHead;
    const cHeadRot = v.stunActive ? 18 : cHead;
    [v.headRot, v.headRotVel] = stepSpring(
      v.headRot,
      v.headRotVel,
      headRotTarget,
      kHeadRot,
      cHeadRot,
      dt,
    );
    v.headRot = clamp(v.headRot, -0.5, 0.5);

    [v.handBounce, v.handBounceVel] = stepSpring(v.handBounce, v.handBounceVel, 0, 320, 26, dt);
    v.handBounce = clamp(v.handBounce, -60, 60);

    const isDashing = f.action === 'dash' && f.actionPhase === 'active';
    const isSkidding = v.stunActive || f.hitstun >= FOOT_SKID_MIN_HITSTUN;
    const isWalking =
      !f.ringOut &&
      f.dropTimer <= 0 &&
      !isSkidding &&
      !isDashing &&
      !celebrating &&
      f.hp > 0;

    const rawSpeed = isWalking ? Math.hypot(f.vx, f.vy) : 0;
    const targetFootSpeed = Math.min(rawSpeed, FOOT_MAX_WALK_SPEED);
    v.footSpeed += (targetFootSpeed - v.footSpeed) * (1 - Math.exp(-FOOT_SPEED_SMOOTH_RATE * dt));

    const strideNorm = clamp((v.footSpeed - 8) / (FOOT_FULL_STRIDE_SPEED - 8), 0, 1);
    const targetStride = strideNorm * strideNorm * (3 - 2 * strideNorm);
    v.footStride += (targetStride - v.footStride) * (1 - Math.exp(-FOOT_STRIDE_SMOOTH_RATE * dt));

    if (v.footSpeed > 6) {
      v.footPhase += v.footSpeed * FOOT_PHASE_PER_PX * dt;
      if (v.footPhase > Math.PI * 200) {
        v.footPhase -= Math.PI * 200;
      }
    }

    const cosLook = Math.cos(f.lookAngle);
    const sinLook = Math.sin(f.lookAngle);
    const localSide = isWalking ? -f.vx * sinLook + f.vy * cosLook : 0;
    const targetFootYaw = clamp(localSide / 150, -1, 1) * FOOT_MAX_YAW;
    v.footYaw += (targetFootYaw - v.footYaw) * (1 - Math.exp(-FOOT_YAW_SMOOTH_RATE * dt));

    if (isDashing) {
      this.dashTrailAccum[f.id] += dt;
      if (this.dashTrailAccum[f.id] >= 0.045) {
        this.dashTrailAccum[f.id] = 0;
        vfx.spawnGhost(f.x, f.y, f.lookAngle, f.id === 'blue');
      }
    }

    const pose = this.computeTargetPose(f, celebrating);
    if (f.actionPhase === 'windup' || f.actionPhase === 'active') {
      v.leftHandX = pose.leftX;
      v.leftHandY = pose.leftY;
      v.leftHandVx = 0;
      v.leftHandVy = 0;
      v.rightHandX = pose.rightX;
      v.rightHandY = pose.rightY;
      v.rightHandVx = 0;
      v.rightHandVy = 0;
    } else {
      const springK = 260;
      const springC = 22;
      [v.leftHandX, v.leftHandVx] = stepSpring(v.leftHandX, v.leftHandVx, pose.leftX, springK, springC, dt);
      [v.leftHandY, v.leftHandVy] = stepSpring(v.leftHandY, v.leftHandVy, pose.leftY, springK, springC, dt);
      [v.rightHandX, v.rightHandVx] = stepSpring(v.rightHandX, v.rightHandVx, pose.rightX, springK, springC, dt);
      [v.rightHandY, v.rightHandVy] = stepSpring(v.rightHandY, v.rightHandVy, pose.rightY, springK, springC, dt);
    }

    v.leftHandX = clamp(v.leftHandX, -18, 70);
    v.leftHandY = clamp(v.leftHandY, -34, 34);
    v.rightHandX = clamp(v.rightHandX, -18, 70);
    v.rightHandY = clamp(v.rightHandY, -34, 34);
  }

  computeTargetPose(f: FighterState, celebrating = false): FighterRenderPose {
    const stunned = !celebrating && this.visuals[f.id].stunActive && f.hitstun > 0;
    const pose: FighterRenderPose = {
      leftX: celebrating ? 0 : stunned ? 5 : 14,
      leftY: celebrating ? -21 : stunned ? -18.5 : -15,
      rightX: celebrating ? 0 : stunned ? 5 : 14,
      rightY: celebrating ? 21 : stunned ? 18.5 : 15,
      bodyTwist: 0,
      scaleX: 1,
      scaleY: 1,
    };

    if (!f.action || f.actionPhase === 'none') return pose;

    const spec = getEffectiveAbilitySpec(f.action, f.godMode);
    const t = f.actionElapsed;

    if (f.action === 'jab') {
      const useLeft = f.jabSeq % 2 === 0;
      const sideSign = useLeft ? -1 : 1;
      if (f.actionPhase === 'windup') {
        const p = easeOutCubic(t / spec.windup);
        const activeX = 14 - 16 * p;
        const activeY = sideSign * (15 + 2 * p);
        const offX = 14 - 3 * p;
        if (useLeft) {
          pose.leftX = activeX;
          pose.leftY = activeY;
          pose.rightX = offX;
        } else {
          pose.rightX = activeX;
          pose.rightY = activeY;
          pose.leftX = offX;
        }
        pose.bodyTwist = (-sideSign * (12 * Math.PI) / 180) * p;
      } else if (f.actionPhase === 'active') {
        const p = easeOutExpo((t - spec.windup) / spec.active);
        const reachBonus = Math.max(0, spec.reach - ABILITY_SPECS.jab.reach);
        const activeX = -2 + (52 + Math.min(reachBonus, 20) * (12 / 14)) * p;
        const activeY = sideSign * (17 - 10 * p);
        const offX = 11 - 4 * p;
        if (useLeft) {
          pose.leftX = activeX;
          pose.leftY = activeY;
          pose.rightX = offX;
        } else {
          pose.rightX = activeX;
          pose.rightY = activeY;
          pose.leftX = offX;
        }
        pose.bodyTwist = (sideSign * (15 * Math.PI) / 180) * p;
      }
    } else if (f.action === 'push') {
      if (f.actionPhase === 'windup') {
        const p = easeOutCubic(t / spec.windup);
        pose.leftX = 14 - 24 * p;
        pose.leftY = -15 - 15 * p;
        pose.rightX = 14 - 24 * p;
        pose.rightY = 15 + 15 * p;
        pose.scaleX = 1 - 0.16 * p;
        pose.scaleY = 1 + 0.16 * p;
      } else if (f.actionPhase === 'active') {
        const p = easeOutExpo((t - spec.windup) / spec.active);
        pose.leftX = -10 + 58 * p;
        pose.leftY = -30 + 18 * p;
        pose.rightX = -10 + 58 * p;
        pose.rightY = 30 - 18 * p;
        pose.scaleX = 1.10;
        pose.scaleY = 0.92;
      }
    } else if (f.action === 'block') {
      if (f.actionPhase === 'active') {
        pose.leftX = 18;
        pose.leftY = -12;
        pose.rightX = 18;
        pose.rightY = 12;
      } else if (f.actionPhase === 'recovery') {
        const p = clamp((t - spec.active) / spec.recovery, 0, 1);
        const kick = Math.sin((1 - p) * Math.PI * 0.5);
        pose.leftX = 14 - 4 * kick;
        pose.leftY = -15 - 7 * kick;
        pose.rightX = 14 - 4 * kick;
        pose.rightY = 15 + 7 * kick;
      }
    } else if (f.action === 'dash' && f.actionPhase === 'active') {
      pose.leftX = 4;
      pose.leftY = -17;
      pose.rightX = 4;
      pose.rightY = 17;
    }

    return pose;
  }

  drawFighterBody(
    ctx: CanvasRenderingContext2D,
    f: FighterState,
    pose: FighterRenderPose,
    godActive: boolean,
    totalTime: number,
    celebrating: boolean,
    electrocuting: boolean,
  ): void {
    const v = this.visuals[f.id];
    if (v.shattered) return;

    const ringScale = f.ringOut ? Math.max(0, 1 - v.ringOutFall) : 1;
    if (ringScale <= 0.01) return;

    const isBlue = f.id === 'blue';
    const electroQuant = Math.floor(totalTime * 26);
    const electroStrobe = electrocuting ? electroQuant % 3 : -1;
    const flash = v.hitFlashTimer > 0 || electroStrobe === 1;
    const darkShock = electroStrobe === 2;
    const spriteMode: BotSpriteRenderMode = flash ? 'flash' : darkShock ? 'shock' : 'normal';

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

    const pump = celebrating ? 0.5 + 0.5 * Math.sin(totalTime * 8.5) : 0;
    const godScale = godActive ? 1.08 : 1.0;
    const celebBodyScale = (celebrating ? 1 + 0.025 * pump : 1) * godScale;
    const handScale = celebrating ? 1.0 + 0.24 * pump : 1;
    const eyePower = computeStunEyePower(f, v);
    const idleBob =
      f.speed < 12 && !f.action && !celebrating && !electrocuting && !v.stunActive
        ? Math.sin(totalTime * 3.8 + (isBlue ? 0 : 1.7)) * 1.1
        : 0;

    let shudderX = electrocuting ? Math.sin(totalTime * 95) * 3.5 : 0;
    let shudderY = electrocuting ? Math.cos(totalTime * 113) * 3.5 : 0;
    if (!electrocuting && v.stunActive && f.hitstun > 0) {
      const entryBuzz = clamp(1 - v.stunElapsed / 0.22, 0, 1);
      const midTwitch =
        v.stunElapsed > 0.36 && v.stunElapsed < 0.43 ? 0.55 : 0;
      const stunAmp = Math.max(entryBuzz * 1.15, midTwitch);
      if (stunAmp > 0.01) {
        shudderX += Math.sin(totalTime * 78) * stunAmp;
        shudderY += Math.cos(totalTime * 92) * stunAmp;
      }
    }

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

      // Vertical air-entry streak trailing behind the falling bot
      if (alt > 0.04) {
        ctx.save();
        ctx.translate(f.x, f.y);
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
        ctx.restore();
      }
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

    // 1. Semicircular feet moving smoothly in antiphase, anchored to chassis hips
    ctx.save();
    ctx.rotate(f.lookAngle);
    const stepAmp = FOOT_MAX_STRIDE_AMP * v.footStride;
    const leftFootFwd = Math.sin(v.footPhase) * stepAmp;
    const rightFootFwd = -leftFootFwd;

    for (const [fx, fy] of [
      [leftFootFwd, -FOOT_HIP_OFFSET_Y],
      [rightFootFwd, FOOT_HIP_OFFSET_Y],
    ]) {
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(v.footYaw);
      if (!this.sprites.drawPart(ctx, f.id, 'foot', spriteMode)) {
        ctx.fillStyle = footColor;
        ctx.strokeStyle = PALETTE.stroke;
        ctx.lineWidth = PALETTE.strokeWidth;
        ctx.beginPath();
        ctx.arc(0, 0, 7, -Math.PI / 2, Math.PI / 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        if (!flash) {
          ctx.strokeStyle = 'rgba(5, 8, 15, 0.55)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(2, -4.5);
          ctx.lineTo(2, 4.5);
          ctx.moveTo(4.5, -3);
          ctx.lineTo(4.5, 3);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    ctx.restore();

    // 2. Body chassis + Energy shield + Floating hands (in lookAngle space)
    ctx.save();
    if (f.action === 'dash' && f.actionPhase === 'active') {
      ctx.rotate(f.dashAngle);
      ctx.scale(1.35, 0.75);
      ctx.rotate(-f.dashAngle);
    }
    ctx.rotate(f.lookAngle + pose.bodyTwist);

    this.drawChassis(ctx, f, pose, isBlue, flash, godActive, bodyColor, totalTime, spriteMode);

    if (f.action === 'block' && f.actionPhase === 'active') {
      this.drawEnergyShield(ctx, isBlue, godActive, totalTime);
    }

    const bounce = v.handBounce * 0.06;
    const isDash = f.action === 'dash' && f.actionPhase === 'active';
    const handLag = isDash ? -6 : 0;

    this.drawHand(ctx, v.leftHandX + bounce + handLag, v.leftHandY - idleBob * 0.5, isBlue, 'left', f, flash, bodyColor, handScale, spriteMode);
    this.drawHand(ctx, v.rightHandX + bounce + handLag, v.rightHandY + idleBob * 0.5, isBlue, 'right', f, flash, bodyColor, handScale, spriteMode);

    ctx.restore();

    // 3. Head + optic lenses (world-space spring displacement)
    this.drawHead(ctx, f, v, pose, isBlue, isDash, flash, bodyColor, visorColor, eyePower, spriteMode);

    // 4. Darken fighter as they drop into the abyss
    if (f.ringOut && v.ringOutFall > 0) {
      ctx.fillStyle = `rgba(11, 14, 20, ${clamp(v.ringOutFall * 0.85, 0, 0.85)})`;
      ctx.beginPath();
      ctx.arc(0, 0, FIGHTER_RADIUS + 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawChassis(
    ctx: CanvasRenderingContext2D,
    f: FighterState,
    pose: FighterRenderPose,
    isBlue: boolean,
    flash: boolean,
    godActive: boolean,
    bodyColor: string,
    totalTime: number,
    spriteMode: BotSpriteRenderMode,
  ): void {
    ctx.save();
    ctx.scale(pose.scaleX, pose.scaleY);

    if (this.sprites.drawPart(ctx, f.id, 'chassis', spriteMode)) {
      if (isBlue && godActive && !flash) {
        ctx.strokeStyle = '#E0F2FE';
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = 0.78 + 0.22 * Math.sin(totalTime * 24);
        ctx.beginPath();
        ctx.moveTo(-9, 0);
        ctx.lineTo(9, 0);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      return;
    }

    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = PALETTE.stroke;
    ctx.lineWidth = PALETTE.strokeWidth;
    roundRectPath(ctx, -11, -17, 22, 34, 8);
    ctx.fill();
    ctx.stroke();

    if (!flash) {
      if (isBlue) {
        ctx.fillStyle = 'rgba(224, 242, 254, 0.16)';
        roundRectPath(ctx, -8, -14, 14, 28, 5);
        ctx.fill();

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
        ctx.strokeStyle = '#05080F';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-10, 0);
        ctx.lineTo(10, 0);
        ctx.stroke();

        ctx.lineWidth = 1.2;
        for (let sx = -7; sx <= 7; sx += 4.5) {
          ctx.beginPath();
          ctx.moveTo(sx, -2.5);
          ctx.lineTo(sx, 2.5);
          ctx.stroke();
        }

        ctx.fillStyle = '#9A3412';
        ctx.strokeStyle = '#05080F';
        ctx.lineWidth = 1.6;
        roundRectPath(ctx, -8, 6, 15, 9, 3);
        ctx.fill();
        ctx.stroke();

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
  }

  private drawEnergyShield(
    ctx: CanvasRenderingContext2D,
    isBlue: boolean,
    godActive: boolean,
    totalTime: number,
  ): void {
    const pulse = 0.90 + 0.10 * Math.sin(totalTime * 16);
    const shieldId: FighterId = godActive || isBlue ? 'blue' : 'red';

    // Analog sprite-based taut defensive barrier strip (rock-steady base + light additive electric hum)
    ctx.save();
    if (godActive) {
      ctx.scale(1.05, 1.05);
    }
    ctx.globalAlpha = (godActive ? 0.98 : 0.94) * pulse;
    if (this.sprites.drawShield(ctx, shieldId)) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (godActive ? 0.56 : 0.34) * pulse;
      this.sprites.drawShield(ctx, shieldId);
      ctx.restore();
      return;
    }
    ctx.restore();

    const shieldCx = 2;
    const shieldCy = 0;
    const shieldR = FIGHTER_RADIUS + 9;
    const startAng = -Math.PI * 0.52;
    const endAng = Math.PI * 0.52;
    const rgb = godActive || isBlue ? '56, 189, 248' : '251, 113, 133';
    const edgeAlpha = (godActive ? 0.5 : 0.34) * pulse;
    const outerStroke = godActive ? '#7DD3FC' : isBlue ? '#38BDF8' : '#FB7185';
    const glowColor = godActive ? '#0EA5E9' : isBlue ? '#38BDF8' : '#FDA4AF';
    const coreColor = isBlue ? '#E0F2FE' : '#FFE4E6';

    ctx.save();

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

  private drawHand(
    ctx: CanvasRenderingContext2D,
    hx: number,
    hy: number,
    isBlue: boolean,
    side: 'left' | 'right',
    f: FighterState,
    flash: boolean,
    bodyColor: string,
    handScale: number,
    spriteMode: BotSpriteRenderMode,
  ): void {
    ctx.save();
    ctx.translate(hx, hy);
    if (handScale !== 1) {
      ctx.scale(handScale, handScale);
    }

    const partId = side === 'left' ? 'hand_left' : 'hand_right';
    if (this.sprites.drawPart(ctx, f.id, partId, spriteMode)) {
      if (!isBlue && side === 'right' && !flash) {
        const hot =
          (f.action === 'push' || (f.action === 'jab' && f.jabSeq % 2 === 1)) &&
          (f.actionPhase === 'active' || f.actionPhase === 'windup');
        if (hot) {
          ctx.save();
          ctx.fillStyle = 'rgba(251, 146, 60, 0.55)';
          ctx.shadowColor = '#F97316';
          ctx.shadowBlur = 10;
          roundRectPath(ctx, 2, -4, 5, 8, 1.8);
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.restore();
      return;
    }

    if (!flash) {
      if (isBlue) {
        ctx.fillStyle = '#475569';
        ctx.strokeStyle = PALETTE.stroke;
        ctx.lineWidth = 1.5;
        ctx.fillRect(3, -4.5, 5, 2.5);
        ctx.strokeRect(3, -4.5, 5, 2.5);
        ctx.fillRect(3, 2, 5, 2.5);
        ctx.strokeRect(3, 2, 5, 2.5);
      } else if (side === 'left') {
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
        roundRectPath(ctx, 1, -5.5, 7, 11, 2.5);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
    }

    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = PALETTE.stroke;
    ctx.lineWidth = PALETTE.strokeWidth;
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (!flash) {
      ctx.fillStyle = '#05080F';
      ctx.beginPath();
      ctx.arc(-1.5, 0, 1.7, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawHead(
    ctx: CanvasRenderingContext2D,
    f: FighterState,
    v: FighterVisual,
    pose: FighterRenderPose,
    isBlue: boolean,
    isDash: boolean,
    flash: boolean,
    bodyColor: string,
    visorColor: string,
    eyePower: number,
    spriteMode: BotSpriteRenderMode,
  ): void {
    const headLag = isDash ? -4 : 0;

    // Drop shadow cast by the raised head onto the chassis below
    if (!flash) {
      ctx.save();
      ctx.translate(v.headOffX + 2.0, v.headOffY + 2.8);
      ctx.rotate(f.lookAngle + pose.bodyTwist * 0.65 + v.headRot);
      ctx.fillStyle = 'rgba(2, 4, 10, 0.24)';
      roundRectPath(ctx, -10.2 + headLag, -10.2, 20.4, 20.4, 6);
      ctx.fill();
      ctx.fillStyle = 'rgba(2, 4, 10, 0.48)';
      roundRectPath(ctx, -9 + headLag, -9, 18, 18, 5);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(v.headOffX, v.headOffY);
    ctx.rotate(f.lookAngle + pose.bodyTwist * 0.65 + v.headRot);

    ctx.save();
    ctx.translate(headLag, 0);
    const drewSprite = this.sprites.drawPart(ctx, f.id, 'head', spriteMode);
    ctx.restore();

    if (!drewSprite) {
      ctx.fillStyle = bodyColor;
      ctx.strokeStyle = PALETTE.stroke;
      ctx.lineWidth = PALETTE.strokeWidth;
      roundRectPath(ctx, -9 + headLag, -9, 18, 18, 5);
      ctx.fill();
      ctx.stroke();
    }

    if (flash) {
      ctx.fillStyle = PALETTE.hitFlash;
      roundRectPath(ctx, 4 + headLag, -6, 4, 12, 1.5);
      ctx.fill();
    } else if (isBlue) {
      if (!drewSprite) {
        ctx.strokeStyle = 'rgba(5, 8, 15, 0.5)';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(-5 + headLag, -5, 7, 10);

        ctx.fillStyle = '#05080F';
        roundRectPath(ctx, 3 + headLag, -7, 6, 14, 2);
        ctx.fill();
      }

      const squint = f.actionPhase === 'active' || f.action === 'block' ? 0.72 : 1.0;

      // Unlit dark glass lenses visible when eyes power down in stun
      ctx.fillStyle = '#132236';
      ctx.beginPath();
      ctx.ellipse(5.8 + headLag, -3.1, 2.0 * squint, 2.3, 0, 0, Math.PI * 2);
      ctx.ellipse(5.8 + headLag, 3.0, 2.3 * squint, 2.7, 0, 0, Math.PI * 2);
      ctx.fill();

      if (eyePower > 0.01) {
        ctx.save();
        ctx.globalAlpha = eyePower;
        ctx.fillStyle = visorColor;
        ctx.shadowColor = visorColor;
        ctx.shadowBlur = 10 * eyePower;
        ctx.beginPath();
        ctx.ellipse(5.8 + headLag, -3.1, 2.0 * squint, 2.3, 0, 0, Math.PI * 2);
        ctx.ellipse(5.8 + headLag, 3.0, 2.3 * squint, 2.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else {
      if (!drewSprite) {
        ctx.strokeStyle = '#05080F';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-6 + headLag, -6);
        ctx.lineTo(-1 + headLag, -2);
        ctx.lineTo(-3 + headLag, 3);
        ctx.stroke();

        ctx.fillStyle = '#05080F';
        ctx.beginPath();
        ctx.arc(5.5 + headLag, 0, 5.2, -Math.PI * 0.6, Math.PI * 0.6);
        ctx.closePath();
        ctx.fill();
      }

      const flare = f.action === 'jab' || f.action === 'push' ? 1.2 : 1.0;

      // Unlit dark glass cyclops lens visible when eye powers down in stun
      ctx.fillStyle = '#261017';
      ctx.beginPath();
      ctx.arc(5.8 + headLag, 0, 3.0 * flare, 0, Math.PI * 2);
      ctx.fill();

      if (eyePower > 0.01) {
        ctx.save();
        ctx.globalAlpha = eyePower;
        ctx.fillStyle = '#FB7185';
        ctx.shadowColor = '#F43F5E';
        ctx.shadowBlur = 11 * eyePower;
        ctx.beginPath();
        ctx.arc(5.8 + headLag, 0, 3.0 * flare, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = visorColor;
        ctx.beginPath();
        ctx.arc(6.1 + headLag, 0, 1.6 * flare, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  drawScrapParts(
    ctx: CanvasRenderingContext2D,
    totalTime: number,
    parts: readonly ScrapPart[] = this.scrapParts,
  ): void {
    for (const part of parts) {
      if (part.alpha <= 0.01 || part.scale <= 0.01) continue;
      const isBlue = part.owner === 'blue';
      const bodyColor = isBlue ? PALETTE.blueBody : PALETTE.redBody;
      const footColor = isBlue ? '#0369A1' : '#9F1239';

      ctx.save();
      ctx.translate(part.x, part.y);
      ctx.rotate(part.angle);
      ctx.scale(part.scale, part.scale);
      ctx.globalAlpha = part.alpha;

      if (this.sprites.drawPart(ctx, part.owner, part.kind, 'normal')) {
        if (part.kind === 'head') {
          const flicker = Math.sin(totalTime * 29 + part.x) > 0.25 ? 0.85 : 0.15;
          ctx.fillStyle = isBlue ? PALETTE.blueVisor : PALETTE.redVisor;
          ctx.globalAlpha = part.alpha * flicker;
          ctx.beginPath();
          ctx.arc(5.6, isBlue ? 2 : 0, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        continue;
      }

      ctx.strokeStyle = PALETTE.stroke;
      ctx.lineWidth = 2.2;

      switch (part.kind) {
        case 'chassis_left':
          ctx.fillStyle = bodyColor;
          roundRectPath(ctx, -10, -8, 20, 15, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = isBlue ? '#F59E0B' : '#05080F';
          ctx.fillRect(-7, isBlue ? -5 : 2, 13, isBlue ? 6 : 2);
          break;
        case 'chassis_right':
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
        case 'head': {
          ctx.fillStyle = bodyColor;
          roundRectPath(ctx, -9, -9, 18, 18, 5);
          ctx.fill();
          ctx.stroke();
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
        case 'hand_right':
          ctx.fillStyle = '#475569';
          ctx.fillRect(2, -4, 5, 8);
          ctx.fillStyle = bodyColor;
          ctx.beginPath();
          ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          break;
        case 'foot':
          ctx.fillStyle = footColor;
          ctx.beginPath();
          ctx.arc(0, 0, 6.8, -Math.PI / 2, Math.PI / 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          break;
        case 'gear':
          ctx.fillStyle = '#475569';
          ctx.beginPath();
          ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#05080F';
          ctx.beginPath();
          ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'bolt':
          ctx.fillStyle = '#64748B';
          ctx.fillRect(-3.5, -2.5, 7, 5);
          ctx.strokeRect(-3.5, -2.5, 7, 5);
          break;
        case 'plate':
          ctx.fillStyle = bodyColor;
          roundRectPath(ctx, -6, -4.5, 12, 9, 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#05080F';
          ctx.beginPath();
          ctx.arc(-3, 0, 1.1, 0, Math.PI * 2);
          ctx.arc(3, 0, 1.1, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'shard':
          ctx.fillStyle = isBlue ? '#475569' : '#7C2D12';
          ctx.beginPath();
          ctx.moveTo(-6, -2.5);
          ctx.lineTo(4, -4);
          ctx.lineTo(6.5, 1.5);
          ctx.lineTo(-2, 4);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          break;
      }

      ctx.restore();
    }
  }
}
