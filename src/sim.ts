import {
  ABILITY_SPECS,
  ARENA_RADIUS,
  AbilityType,
  ControlCommand,
  FIGHTER_RADIUS,
  FighterId,
  FighterState,
  MAX_HP,
  ROUND_DURATION,
  ROUND_END_DELAY,
  RoundEndReason,
  SIM_DT,
  SimEvent,
  SimState,
  computeActionPhase,
  getPhaseDuration,
  lerpAngle,
  normalizeAngle,
} from './types';

const MOVE_SPEED = 170;
const MOVE_ACCEL_RATE = 14;
const VELOCITY_DRAG = 4.5;
const BLOCK_FACING_COS = Math.cos((105 * Math.PI) / 180);

function createFighter(id: FighterId, x: number, y: number, lookAngle: number): FighterState {
  return {
    id,
    x,
    y,
    vx: 0,
    vy: 0,
    lookAngle,
    moveAngle: lookAngle,
    speed: 0,
    stepPhase: id === 'blue' ? 0 : Math.PI * 0.5,
    hp: MAX_HP,
    action: null,
    actionPhase: 'none',
    actionElapsed: 0,
    hitApplied: false,
    hitstun: 0,
    dashAngle: lookAngle,
    attackSeq: 0,
    ringOut: false,
    cooldowns: {
      jab: 0,
      push: 0,
      block: 0,
      dash: 0,
    },
  };
}

export function createInitialSimState(): SimState {
  return {
    tick: 0,
    roundNumber: 1,
    timeLeft: ROUND_DURATION,
    roundOver: false,
    roundOverTimer: 0,
    lastWinner: null,
    lastEndReason: null,
    scores: { blue: 0, red: 0 },
    blue: createFighter('blue', -110, 0, 0),
    red: createFighter('red', 110, 0, Math.PI),
    blueOverriding: false,
  };
}

export function resetRound(state: SimState, resetScores = false): void {
  if (resetScores) {
    state.scores.blue = 0;
    state.scores.red = 0;
    state.roundNumber = 1;
  } else if (state.roundOver) {
    state.roundNumber += 1;
  }
  state.timeLeft = ROUND_DURATION;
  state.roundOver = false;
  state.roundOverTimer = 0;
  state.lastWinner = null;
  state.lastEndReason = null;
  state.blue = createFighter('blue', -110, 0, 0);
  state.red = createFighter('red', 110, 0, Math.PI);
}

export function cloneFighterState(f: FighterState): FighterState {
  return {
    ...f,
    cooldowns: { ...f.cooldowns },
  };
}

export function cloneSimState(s: SimState): SimState {
  return {
    ...s,
    scores: { ...s.scores },
    blue: cloneFighterState(s.blue),
    red: cloneFighterState(s.red),
  };
}

function tryStartAbility(
  f: FighterState,
  ability: AbilityType | null,
  moveX: number,
  moveY: number,
  events: SimEvent[],
): void {
  if (!ability || f.action !== null || f.hitstun > 0 || f.cooldowns[ability] > 0) {
    return;
  }

  const spec = ABILITY_SPECS[ability];
  f.action = ability;
  f.actionElapsed = 0;
  f.actionPhase = computeActionPhase(ability, 0);
  f.hitApplied = false;
  f.cooldowns[ability] = spec.cooldown;

  if (ability === 'jab' || ability === 'push') {
    f.attackSeq += 1;
  } else if (ability === 'block') {
    events.push({ type: 'block_start', fighter: f.id });
  } else if (ability === 'dash') {
    const moveLen = Math.hypot(moveX, moveY);
    const dashAngle = moveLen > 0.1 ? Math.atan2(moveY, moveX) : f.lookAngle;
    f.dashAngle = dashAngle;
    const dashSpeed = spec.speed ?? 560;
    f.vx = Math.cos(dashAngle) * dashSpeed;
    f.vy = Math.sin(dashAngle) * dashSpeed;
    events.push({
      type: 'dash_start',
      fighter: f.id,
      x: f.x,
      y: f.y,
      angle: dashAngle,
    });
  }
}

function updateFighterStep(
  f: FighterState,
  cmd: ControlCommand,
  events: SimEvent[],
): { prevElapsed: number; currElapsed: number; activeAction: AbilityType | null } {
  const abilities: AbilityType[] = ['jab', 'push', 'block', 'dash'];
  for (const ab of abilities) {
    if (f.cooldowns[ab] > 0) {
      f.cooldowns[ab] = Math.max(0, f.cooldowns[ab] - SIM_DT);
    }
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
  tryStartAbility(f, cmd.ability, moveX, moveY, events);

  // Rotation
  if (f.hitstun <= 0) {
    const turnAlpha = f.action === 'jab' || f.action === 'push' ? 0.35 : 0.65;
    f.lookAngle = normalizeAngle(lerpAngle(f.lookAngle, cmd.lookAngle, turnAlpha));
  }

  // Advance action timeline
  let prevElapsed = f.actionElapsed;
  let currElapsed = f.actionElapsed;
  const activeAction = f.action;

  if (f.action !== null) {
    prevElapsed = f.actionElapsed;
    f.actionElapsed += SIM_DT;
    currElapsed = f.actionElapsed;

    const totalDur = getPhaseDuration(f.action);
    if (f.actionElapsed >= totalDur) {
      f.action = null;
      f.actionPhase = 'none';
      f.actionElapsed = 0;
    } else {
      f.actionPhase = computeActionPhase(f.action, f.actionElapsed);
    }
  }

  // Movement & physics
  const dragFactor = Math.exp(-VELOCITY_DRAG * SIM_DT);
  const isDashing = f.action === 'dash' && f.actionPhase === 'active';

  if (isDashing) {
    const dashSpeed = ABILITY_SPECS.dash.speed ?? 560;
    f.vx = Math.cos(f.dashAngle) * dashSpeed;
    f.vy = Math.sin(f.dashAngle) * dashSpeed;
  } else if (f.hitstun > 0) {
    f.vx *= dragFactor;
    f.vy *= dragFactor;
  } else {
    let speedMult = 1.0;
    if (f.action === 'block') speedMult = 0.52;
    else if (f.action === 'push' && f.actionPhase === 'windup') speedMult = 0.35;
    else if (f.action === 'jab' || f.action === 'push') speedMult = 0.65;

    const desiredVx = moveX * MOVE_SPEED * speedMult;
    const desiredVy = moveY * MOVE_SPEED * speedMult;
    const blend = 1 - Math.exp(-MOVE_ACCEL_RATE * SIM_DT);

    // Preserve excessive external knockback while letting controlled movement catch up
    const currentSpeed = Math.hypot(f.vx, f.vy);
    if (currentSpeed > MOVE_SPEED * 1.15 && moveMag > 0.05) {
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

  return { prevElapsed, currElapsed, activeAction };
}

interface PendingAttackOutcome {
  triggered: boolean;
  outcome: 'none' | 'miss' | 'blocked' | 'hit';
  damage: number;
  targetKnockbackX: number;
  targetKnockbackY: number;
  attackerRecoilX: number;
  attackerRecoilY: number;
  targetHitstun: number;
  cancelTargetWindup: boolean;
  events: SimEvent[];
}

function evaluateAttackHit(
  attacker: FighterState,
  target: FighterState,
  activeAction: AbilityType | null,
  prevElapsed: number,
  currElapsed: number,
  attackerIsOverride: boolean,
): PendingAttackOutcome {
  const empty: PendingAttackOutcome = {
    triggered: false,
    outcome: 'none',
    damage: 0,
    targetKnockbackX: 0,
    targetKnockbackY: 0,
    attackerRecoilX: 0,
    attackerRecoilY: 0,
    targetHitstun: 0,
    cancelTargetWindup: false,
    events: [],
  };

  if (activeAction !== 'jab' && activeAction !== 'push') return empty;
  if (attacker.hitApplied || attacker.hitstun > 0) return empty;

  const spec = ABILITY_SPECS[activeAction];
  const activeStart = spec.windup;
  const activeEnd = spec.windup + spec.active;

  // Deterministic interval overlap for 20 Hz tick vs 0.06s/0.08s active windows
  const overlapsActive = currElapsed >= activeStart && prevElapsed <= activeEnd;
  if (!overlapsActive) return empty;

  const outEvents: SimEvent[] = [];
  if (activeAction === 'jab') {
    outEvents.push({
      type: 'jab_active',
      attacker: attacker.id,
      x: attacker.x,
      y: attacker.y,
      angle: attacker.lookAngle,
    });
  } else {
    outEvents.push({
      type: 'push_active',
      attacker: attacker.id,
      x: attacker.x,
      y: attacker.y,
      angle: attacker.lookAngle,
    });
  }

  const dx = target.x - attacker.x;
  const dy = target.y - attacker.y;
  const dist = Math.hypot(dx, dy);
  if (dist > spec.reach || dist < 0.0001) {
    return { ...empty, triggered: true, outcome: 'miss', events: outEvents };
  }

  const dirX = dx / dist;
  const dirY = dy / dist;
  const lookX = Math.cos(attacker.lookAngle);
  const lookY = Math.sin(attacker.lookAngle);
  const dot = dirX * lookX + dirY * lookY;

  if (dot < spec.coneCos) {
    return { ...empty, triggered: true, outcome: 'miss', events: outEvents };
  }

  // Check if target is actively blocking toward the attacker
  const targetIsBlocking = target.action === 'block' && target.actionPhase === 'active';
  const targetLookX = Math.cos(target.lookAngle);
  const targetLookY = Math.sin(target.lookAngle);
  const facingAttackerDot = -dirX * targetLookX + -dirY * targetLookY;

  const hitX = attacker.x + dirX * Math.min(dist * 0.55, FIGHTER_RADIUS + 8);
  const hitY = attacker.y + dirY * Math.min(dist * 0.55, FIGHTER_RADIUS + 8);

  if (targetIsBlocking && facingAttackerDot >= BLOCK_FACING_COS) {
    outEvents.push({
      type: 'blocked_hit',
      attacker: attacker.id,
      target: target.id,
      ability: activeAction,
      dirX,
      dirY,
      x: hitX,
      y: hitY,
    });
    return {
      triggered: true,
      outcome: 'blocked',
      damage: 0,
      targetKnockbackX: dirX * spec.knockback * 0.3,
      targetKnockbackY: dirY * spec.knockback * 0.3,
      attackerRecoilX: -dirX * 80,
      attackerRecoilY: -dirY * 80,
      targetHitstun: 0,
      cancelTargetWindup: false,
      events: outEvents,
    };
  }

  // Unblocked hit
  outEvents.push({
    type: 'hit',
    attacker: attacker.id,
    target: target.id,
    ability: activeAction,
    damage: spec.damage,
    dirX,
    dirY,
    x: hitX,
    y: hitY,
    heavy: activeAction === 'push',
  });

  if (attacker.id === 'blue' && attackerIsOverride) {
    outEvents.push({
      type: 'override_feedback',
      x: attacker.x,
      y: attacker.y - 34,
      kind: activeAction === 'push' ? 'push' : 'hit',
    });
  }

  return {
    triggered: true,
    outcome: 'hit',
    damage: spec.damage,
    targetKnockbackX: dirX * spec.knockback,
    targetKnockbackY: dirY * spec.knockback,
    attackerRecoilX: 0,
    attackerRecoilY: 0,
    targetHitstun: activeAction === 'push' ? 0.22 : 0.12,
    cancelTargetWindup: true,
    events: outEvents,
  };
}

function applyAttackOutcome(
  attacker: FighterState,
  target: FighterState,
  pending: PendingAttackOutcome,
  events: SimEvent[],
): void {
  if (pending.triggered) {
    attacker.hitApplied = true;
  }
  for (const ev of pending.events) {
    events.push(ev);
  }

  if (pending.outcome === 'blocked') {
    target.vx += pending.targetKnockbackX;
    target.vy += pending.targetKnockbackY;
    attacker.vx += pending.attackerRecoilX;
    attacker.vy += pending.attackerRecoilY;
    return;
  }

  if (pending.outcome === 'hit') {
    target.hp = Math.max(0, target.hp - pending.damage);
    target.vx += pending.targetKnockbackX;
    target.vy += pending.targetKnockbackY;
    target.hitstun = Math.max(target.hitstun, pending.targetHitstun);

    // Cancel target windup on hit interrupt
    if (pending.cancelTargetWindup && target.action && target.actionPhase === 'windup') {
      target.action = null;
      target.actionPhase = 'none';
      target.actionElapsed = 0;
    }
  }
}

function resolveBodyCollision(a: FighterState, b: FighterState): void {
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

function finishRound(
  state: SimState,
  winner: FighterId | 'draw',
  reason: RoundEndReason,
  events: SimEvent[],
): void {
  state.roundOver = true;
  state.roundOverTimer = ROUND_END_DELAY;
  state.lastWinner = winner;
  state.lastEndReason = reason;
  if (winner === 'blue') state.scores.blue += 1;
  else if (winner === 'red') state.scores.red += 1;

  // Clear any mid-swing action so the winner transitions smoothly into celebration
  if (winner === 'blue' || winner === 'red') {
    const winFighter = state[winner];
    winFighter.action = null;
    winFighter.actionPhase = 'none';
    winFighter.actionElapsed = 0;
  }

  events.push({
    type: 'round_end',
    winner,
    reason,
  });
}

export function stepSim(
  state: SimState,
  blueCmd: ControlCommand,
  redCmd: ControlCommand,
  events: SimEvent[],
): void {
  state.tick += 1;
  state.blueOverriding = Boolean(blueCmd.isOverride) && !state.roundOver;

  if (state.roundOver) {
    const electocuteElapsed = ROUND_END_DELAY - state.roundOverTimer;

    for (const f of [state.blue, state.red]) {
      if (f.ringOut) {
        const exitAngle = Math.atan2(f.y, f.x);
        if (electocuteElapsed < 0.95) {
          // Pinned convulsing at the electrified rim
          f.x = Math.cos(exitAngle) * (ARENA_RADIUS - 1);
          f.y = Math.sin(exitAngle) * (ARENA_RADIUS - 1);
          f.vx = 0;
          f.vy = 0;
          f.speed = 0;
        } else {
          // Launched outward into the abyss after electrocution
          f.vx = Math.cos(exitAngle) * 145;
          f.vy = Math.sin(exitAngle) * 145;
          f.x += f.vx * SIM_DT;
          f.y += f.vy * SIM_DT;
          f.speed = 145;
        }
      } else if (f.hp > 0) {
        // Smooth deceleration instead of stiff freeze for winner/survivor
        const decel = Math.exp(-7 * SIM_DT);
        f.vx *= decel;
        f.vy *= decel;
        f.x += f.vx * SIM_DT;
        f.y += f.vy * SIM_DT;
        const dist = Math.hypot(f.x, f.y);
        const maxR = ARENA_RADIUS - 14;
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

    state.roundOverTimer -= SIM_DT;
    if (state.roundOverTimer <= 0) {
      resetRound(state, false);
    }
    return;
  }

  state.timeLeft = Math.max(0, state.timeLeft - SIM_DT);

  const blueStep = updateFighterStep(state.blue, blueCmd, events);
  const redStep = updateFighterStep(state.red, redCmd, events);

  // Evaluate both attacks against unmutated pre-hit state, then apply simultaneously
  const blueAttack = evaluateAttackHit(
    state.blue,
    state.red,
    blueStep.activeAction,
    blueStep.prevElapsed,
    blueStep.currElapsed,
    Boolean(blueCmd.isOverride),
  );
  const redAttack = evaluateAttackHit(
    state.red,
    state.blue,
    redStep.activeAction,
    redStep.prevElapsed,
    redStep.currElapsed,
    false,
  );

  applyAttackOutcome(state.blue, state.red, blueAttack, events);
  applyAttackOutcome(state.red, state.blue, redAttack, events);

  resolveBodyCollision(state.blue, state.red);

  // Check Ring-Out first (center crossed arena radius)
  const blueDist = Math.hypot(state.blue.x, state.blue.y);
  const redDist = Math.hypot(state.red.x, state.red.y);

  const blueOut = blueDist > ARENA_RADIUS;
  const redOut = redDist > ARENA_RADIUS;

  if (blueOut && redOut) {
    if (Math.abs(blueDist - redDist) < 0.001) {
      state.blue.ringOut = true;
      state.red.ringOut = true;
      events.push(
        {
          type: 'ring_out',
          loser: 'blue',
          winner: 'red',
          x: state.blue.x,
          y: state.blue.y,
          exitAngle: Math.atan2(state.blue.y, state.blue.x),
        },
        {
          type: 'ring_out',
          loser: 'red',
          winner: 'blue',
          x: state.red.x,
          y: state.red.y,
          exitAngle: Math.atan2(state.red.y, state.red.x),
        },
      );
      finishRound(state, 'draw', 'ring_out', events);
      return;
    }

    // Whichever is further outside loses
    const loser = blueDist > redDist ? state.blue : state.red;
    const winnerId: FighterId = loser.id === 'blue' ? 'red' : 'blue';
    loser.ringOut = true;
    events.push({
      type: 'ring_out',
      loser: loser.id,
      winner: winnerId,
      x: loser.x,
      y: loser.y,
      exitAngle: Math.atan2(loser.y, loser.x),
    });
    finishRound(state, winnerId, 'ring_out', events);
    return;
  }

  if (blueOut) {
    state.blue.ringOut = true;
    events.push({
      type: 'ring_out',
      loser: 'blue',
      winner: 'red',
      x: state.blue.x,
      y: state.blue.y,
      exitAngle: Math.atan2(state.blue.y, state.blue.x),
    });
    finishRound(state, 'red', 'ring_out', events);
    return;
  }

  if (redOut) {
    state.red.ringOut = true;
    events.push({
      type: 'ring_out',
      loser: 'red',
      winner: 'blue',
      x: state.red.x,
      y: state.red.y,
      exitAngle: Math.atan2(state.red.y, state.red.x),
    });
    if (blueCmd.isOverride) {
      events.push({
        type: 'override_feedback',
        x: state.blue.x,
        y: state.blue.y - 38,
        kind: 'ring_out',
      });
    }
    finishRound(state, 'blue', 'ring_out', events);
    return;
  }

  // Check KO
  if (state.blue.hp <= 0 && state.red.hp <= 0) {
    events.push(
      {
        type: 'ko_explode',
        loser: 'blue',
        x: state.blue.x,
        y: state.blue.y,
        vx: state.blue.vx,
        vy: state.blue.vy,
        lookAngle: state.blue.lookAngle,
      },
      {
        type: 'ko_explode',
        loser: 'red',
        x: state.red.x,
        y: state.red.y,
        vx: state.red.vx,
        vy: state.red.vy,
        lookAngle: state.red.lookAngle,
      },
    );
    finishRound(state, 'draw', 'ko', events);
    return;
  }
  if (state.blue.hp <= 0) {
    events.push({
      type: 'ko_explode',
      loser: 'blue',
      x: state.blue.x,
      y: state.blue.y,
      vx: state.blue.vx,
      vy: state.blue.vy,
      lookAngle: state.blue.lookAngle,
    });
    finishRound(state, 'red', 'ko', events);
    return;
  }
  if (state.red.hp <= 0) {
    events.push({
      type: 'ko_explode',
      loser: 'red',
      x: state.red.x,
      y: state.red.y,
      vx: state.red.vx,
      vy: state.red.vy,
      lookAngle: state.red.lookAngle,
    });
    finishRound(state, 'blue', 'ko', events);
    return;
  }

  // Check Timeout
  if (state.timeLeft <= 0) {
    if (state.blue.hp > state.red.hp) {
      finishRound(state, 'blue', 'timeout', events);
    } else if (state.red.hp > state.blue.hp) {
      finishRound(state, 'red', 'timeout', events);
    } else if (Math.abs(blueDist - redDist) > 1) {
      finishRound(state, blueDist < redDist ? 'blue' : 'red', 'timeout', events);
    } else {
      finishRound(state, 'draw', 'timeout', events);
    }
  }
}
