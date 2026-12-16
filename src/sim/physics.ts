import {
  ARENA_RADIUS,
  ELECTROCUTE_DURATION,
  FIGHTER_RADIUS,
  GOD_MOVE_SPEED_MULT,
  MOVEMENT_CONFIG,
  RING_OUT_LAUNCH_SPEED,
  ROUND_END_DELAY,
  SIM_DT,
  WINNER_BOUNDARY_MARGIN,
} from '../config';
import {
  AbilityType,
  ControlCommand,
  FighterState,
  RoundEndReason,
  SimEvent,
  SimState,
  lerpAngle,
  normalizeAngle,
} from '../types';
import {
  clearFighterAction,
  computeSpecActionPhase,
  computeSpecPhaseDuration,
  resolveAbilitySpecWithModifiers,
  tickFighterCooldowns,
  tryStartAbility,
} from './combat';

export interface FighterStepResult {
  prevElapsed: number;
  currElapsed: number;
  activeAction: AbilityType | null;
  activeActionChipId: string | null;
  activeActionModifierIds: string[];
  startedAbility: boolean;
  finishedAction: AbilityType | null;
  finishedActionModifierIds: string[];
  finishedBlockSucceeded: boolean;
}

export function updateFighterStep(
  f: FighterState,
  cmd: ControlCommand,
  events: SimEvent[],
): FighterStepResult {
  tickFighterCooldowns(f);

  if (f.dropTimer > 0) {
    const nextDrop = f.dropTimer - SIM_DT;
    f.dropTimer = nextDrop <= 1e-6 ? 0 : nextDrop;
    f.vx = 0;
    f.vy = 0;
    f.speed = 0;
    f.hitstun = 0;
    clearFighterAction(f);
    f.lookAngle = normalizeAngle(lerpAngle(f.lookAngle, cmd.lookAngle, 0.5));
    if (f.dropTimer <= 0) {
      events.push({ type: 'drop_land', fighter: f.id, x: f.x, y: f.y });
    }
    return {
      prevElapsed: 0,
      currElapsed: 0,
      activeAction: null,
      activeActionChipId: null,
      activeActionModifierIds: [],
      startedAbility: false,
      finishedAction: null,
      finishedActionModifierIds: [],
      finishedBlockSucceeded: false,
    };
  }

  if (f.hitstun > 0) {
    f.hitstun = Math.max(0, f.hitstun - SIM_DT);
  }

  // Normalize movement input
  const rawLen = Math.hypot(cmd.moveX, cmd.moveY);
  const moveX = rawLen > 1 ? cmd.moveX / rawLen : cmd.moveX;
  const moveY = rawLen > 1 ? cmd.moveY / rawLen : cmd.moveY;
  const moveMag = Math.min(1, rawLen);

  // Trigger new ability if requested
  const startedAbility = tryStartAbility(
    f,
    cmd.ability,
    moveX,
    moveY,
    events,
    cmd.actionModifierIds ?? [],
    cmd.actionChipId ?? null,
  );

  // Rotation
  if (f.hitstun <= 0) {
    const turnAlpha = f.action === 'jab' || f.action === 'push' ? 0.35 : 0.65;
    f.lookAngle = normalizeAngle(lerpAngle(f.lookAngle, cmd.lookAngle, turnAlpha));
  }

  // Advance action timeline
  let prevElapsed = f.actionElapsed;
  let currElapsed = f.actionElapsed;
  const activeAction = f.action;
  const activeActionChipId = f.activeActionChipId;
  const activeActionModifierIds = [...f.activeActionModifierIds];
  let finishedAction: AbilityType | null = null;
  let finishedActionModifierIds: string[] = [];
  let finishedBlockSucceeded = false;

  if (f.action !== null) {
    prevElapsed = f.actionElapsed;
    f.actionElapsed += SIM_DT;
    currElapsed = f.actionElapsed;

    const spec = resolveAbilitySpecWithModifiers(
      f.action,
      f.godMode,
      f.activeActionModifierIds,
      undefined,
      f.activeActionChipId,
    );
    const totalDur = computeSpecPhaseDuration(spec);
    if (f.actionElapsed >= totalDur) {
      finishedAction = f.action;
      finishedActionModifierIds = [...f.activeActionModifierIds];
      finishedBlockSucceeded = f.blockSucceeded;
      clearFighterAction(f);
    } else {
      f.actionPhase = computeSpecActionPhase(spec, f.actionElapsed);
    }
  }

  // Movement & physics
  const dragFactor = Math.exp(-MOVEMENT_CONFIG.velocityDrag * SIM_DT);
  const isDashing =
    (f.action === 'dash' && f.actionPhase === 'active') ||
    (startedAbility && activeAction === 'dash');
  const chipMoveMult =
    !f.godMode && typeof cmd.moveSpeedMult === 'number' && cmd.moveSpeedMult > 0
      ? cmd.moveSpeedMult
      : 1.0;
  const moveSpeed =
    MOVEMENT_CONFIG.moveSpeed * (f.godMode ? GOD_MOVE_SPEED_MULT : chipMoveMult);

  if (isDashing) {
    const dashSpeed =
      resolveAbilitySpecWithModifiers(
        'dash',
        f.godMode,
        activeActionModifierIds,
        undefined,
        activeActionChipId,
      ).speed ?? 560;
    f.vx = Math.cos(f.dashAngle) * dashSpeed;
    f.vy = Math.sin(f.dashAngle) * dashSpeed;
  } else if (f.hitstun > 0) {
    f.vx *= dragFactor;
    f.vy *= dragFactor;
  } else {
    let speedMult = 1.0;
    if (f.action === 'block') speedMult = MOVEMENT_CONFIG.blockSpeedMult;
    else if (f.action === 'push' && f.actionPhase === 'windup') {
      speedMult = MOVEMENT_CONFIG.pushWindupSpeedMult;
    } else if (f.action === 'jab' || f.action === 'push') {
      speedMult = MOVEMENT_CONFIG.attackSpeedMult;
    }

    const desiredVx = moveX * moveSpeed * speedMult;
    const desiredVy = moveY * moveSpeed * speedMult;
    const blend = 1 - Math.exp(-MOVEMENT_CONFIG.accelRate * SIM_DT);

    // Preserve excessive external knockback while letting controlled movement catch up
    const currentSpeed = Math.hypot(f.vx, f.vy);
    if (currentSpeed > moveSpeed * 1.15 && moveMag > 0.05) {
      f.vx = f.vx * dragFactor + desiredVx * 0.18;
      f.vy = f.vy * dragFactor + desiredVy * 0.18;
    } else if (moveMag > 0.05) {
      f.vx += (desiredVx - f.vx) * blend;
      f.vy += (desiredVy - f.vy) * blend;
    } else {
      f.vx *= dragFactor;
      f.vy *= dragFactor;
    }
  }

  f.x += f.vx * SIM_DT;
  f.y += f.vy * SIM_DT;

  f.speed = Math.hypot(f.vx, f.vy);
  if (f.speed > 12) {
    f.moveAngle = Math.atan2(f.vy, f.vx);
    f.stepPhase += f.speed * SIM_DT * 0.14;
  }

  return {
    prevElapsed,
    currElapsed,
    activeAction,
    activeActionChipId,
    activeActionModifierIds,
    startedAbility,
    finishedAction,
    finishedActionModifierIds,
    finishedBlockSucceeded,
  };
}

export function resolveBodyCollision(
  a: FighterState,
  b: FighterState,
  aAnchored = false,
): void {
  if (a.dropTimer > 0 || b.dropTimer > 0) return;

  let dx = b.x - a.x;
  let dy = b.y - a.y;
  let dist = Math.hypot(dx, dy);
  const minDist = FIGHTER_RADIUS * 2;

  if (dist >= minDist) return;

  if (dist < 0.001) {
    dx = 1;
    dy = 0;
    dist = 1;
  }

  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = minDist - dist;

  if (aAnchored) {
    b.x += nx * overlap;
    b.y += ny * overlap;

    const relVx = b.vx - a.vx;
    const relVy = b.vy - a.vy;
    const relAlongNormal = relVx * nx + relVy * ny;
    if (relAlongNormal < 0) {
      b.vx -= nx * relAlongNormal;
      b.vy -= ny * relAlongNormal;
    }
    return;
  }

  // Equal mass separation: 0.5 * d each
  a.x -= nx * overlap * 0.5;
  a.y -= ny * overlap * 0.5;
  b.x += nx * overlap * 0.5;
  b.y += ny * overlap * 0.5;

  // Remove closing relative velocity along collision normal
  const relVx = b.vx - a.vx;
  const relVy = b.vy - a.vy;
  const relAlongNormal = relVx * nx + relVy * ny;
  if (relAlongNormal < 0) {
    const impulse = -relAlongNormal * 0.5;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
  }
}

export function getRoundRepositionStart(reason: RoundEndReason | null): number {
  return reason === 'ring_out' ? ELECTROCUTE_DURATION + 0.15 : 0.8;
}

export function stepRoundOverPhysics(state: SimState): void {
  const roundOverElapsed = ROUND_END_DELAY - state.roundOverTimer;
  const repositionStart = getRoundRepositionStart(state.lastEndReason);
  const repositionEnd = Math.max(repositionStart + 1.0, ROUND_END_DELAY - 0.5);
  const shouldReposition = Boolean(state.nextSpawn) && roundOverElapsed >= repositionStart;

  for (const f of [state.blue, state.red]) {
    if (f.ringOut) {
      const exitAngle = Math.atan2(f.y, f.x);
      if (roundOverElapsed < ELECTROCUTE_DURATION) {
        // Pinned convulsing at the electrified rim
        f.x = Math.cos(exitAngle) * (ARENA_RADIUS - 1);
        f.y = Math.sin(exitAngle) * (ARENA_RADIUS - 1);
        f.vx = 0;
        f.vy = 0;
        f.speed = 0;
      } else {
        // Launched outward into the abyss after electrocution
        f.vx = Math.cos(exitAngle) * RING_OUT_LAUNCH_SPEED;
        f.vy = Math.sin(exitAngle) * RING_OUT_LAUNCH_SPEED;
        f.x += f.vx * SIM_DT;
        f.y += f.vy * SIM_DT;
        f.speed = RING_OUT_LAUNCH_SPEED;
      }
    } else if (f.hp > 0) {
      if (shouldReposition && state.nextSpawn) {
        const tx = f.id === 'blue' ? state.nextSpawn.blueX : state.nextSpawn.redX;
        const ty = f.id === 'blue' ? state.nextSpawn.blueY : state.nextSpawn.redY;
        const targetLook =
          f.id === 'blue' ? state.nextSpawn.blueLook : state.nextSpawn.redLook;

        const dx = tx - f.x;
        const dy = ty - f.y;
        const dist = Math.hypot(dx, dy);
        const remTime = Math.max(0.15, repositionEnd - roundOverElapsed);

        if (dist > 1.5) {
          const cruiseSpeed = Math.min(250, Math.max(150, (dist / remTime) * 1.18));
          const desiredSpeed = dist < 36 ? Math.min(cruiseSpeed, dist * 5.5) : cruiseSpeed;
          const desiredVx = (dx / dist) * desiredSpeed;
          const desiredVy = (dy / dist) * desiredSpeed;
          const blend = 1 - Math.exp(-12 * SIM_DT);
          f.vx += (desiredVx - f.vx) * blend;
          f.vy += (desiredVy - f.vy) * blend;
          f.x += f.vx * SIM_DT;
          f.y += f.vy * SIM_DT;
          f.speed = Math.hypot(f.vx, f.vy);
          if (f.speed > 10) {
            f.moveAngle = Math.atan2(f.vy, f.vx);
            f.stepPhase += f.speed * SIM_DT * 0.14;
          }
          if (dist > 18 && f.speed > 16) {
            f.lookAngle = normalizeAngle(lerpAngle(f.lookAngle, f.moveAngle, 0.28));
          } else {
            f.lookAngle = normalizeAngle(lerpAngle(f.lookAngle, targetLook, 0.38));
          }
        } else {
          f.x = tx;
          f.y = ty;
          f.vx = 0;
          f.vy = 0;
          f.speed = 0;
          f.lookAngle = normalizeAngle(lerpAngle(f.lookAngle, targetLook, 0.45));
        }

        if (roundOverElapsed >= repositionEnd && dist < 10) {
          f.x = tx;
          f.y = ty;
          f.vx = 0;
          f.vy = 0;
          f.speed = 0;
          f.lookAngle = targetLook;
        }
      } else {
        // Smooth deceleration instead of stiff freeze during victory beat
        const decel = Math.exp(-7 * SIM_DT);
        f.vx *= decel;
        f.vy *= decel;
        f.x += f.vx * SIM_DT;
        f.y += f.vy * SIM_DT;
        const dist = Math.hypot(f.x, f.y);
        const maxR = ARENA_RADIUS - WINNER_BOUNDARY_MARGIN;
        if (dist > maxR && dist > 0.001) {
          f.x = (f.x / dist) * maxR;
          f.y = (f.y / dist) * maxR;
        }
        f.speed = Math.hypot(f.vx, f.vy);
        if (f.speed > 12) {
          f.stepPhase += f.speed * SIM_DT * 0.14;
        }
      }
    }
  }

  // Keep two surviving fighters from clipping if both drive to start spots
  if (
    shouldReposition &&
    !state.blue.ringOut &&
    state.blue.hp > 0 &&
    !state.red.ringOut &&
    state.red.hp > 0
  ) {
    resolveBodyCollision(state.blue, state.red);
  }
}
