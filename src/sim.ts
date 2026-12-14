import {
  ABILITY_SPECS,
  ARENA_RADIUS,
  AbilityType,
  BLOCK_COUNTER_STUN,
  ControlCommand,
  DROP_IN_DURATION,
  ENERGY_GAIN_JAB,
  ENERGY_GAIN_PUSH,
  ENERGY_GAIN_ROUND_WIN,
  FIGHTER_RADIUS,
  FighterId,
  FighterState,
  GOD_ACTION_ENERGY_COST,
  GOD_ACTIVATION_DURATION,
  GOD_BLAST_KNOCKBACK,
  GOD_DASH_CD_MULT,
  GOD_INCOMING_KB_MULT,
  GOD_JAB_DAMAGE,
  GOD_JAB_KB_MULT,
  GOD_MOVE_SPEED_MULT,
  GOD_PASSIVE_DRAIN_PER_SEC,
  GOD_PUSH_BLOCKED_KB_MULT,
  GOD_PUSH_KB_MULT,
  GOD_RESPAWN_EDGE_MARGIN,
  GOD_RESPAWN_MAX_DIST,
  GOD_RESPAWN_MIN_DIST,
  MAX_ENERGY,
  MAX_HP,
  ROUND_DURATION,
  ROUND_END_DELAY,
  RoundEndReason,
  SIM_DT,
  SPAWN_RADIUS,
  SimEvent,
  SimState,
  clamp,
  computeActionPhase,
  getEffectiveAbilitySpec,
  getPhaseDuration,
  lerpAngle,
  normalizeAngle,
} from './types';

const MOVE_SPEED = 170;
const MOVE_ACCEL_RATE = 14;
const VELOCITY_DRAG = 4.5;
const BLOCK_FACING_COS = Math.cos((105 * Math.PI) / 180);

function createFighter(
  id: FighterId,
  x: number,
  y: number,
  lookAngle: number,
  dropTimer = DROP_IN_DURATION,
): FighterState {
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
    jabSeq: 0,
    godMode: false,
    ringOut: false,
    dropTimer,
    cooldowns: {
      jab: 0,
      push: 0,
      block: 0,
      dash: 0,
    },
  };
}

function computeSpawnPair(): {
  blueX: number;
  blueY: number;
  blueLook: number;
  redX: number;
  redY: number;
  redLook: number;
} {
  const angle = Math.random() * Math.PI * 2;
  const blueX = Math.cos(angle) * SPAWN_RADIUS;
  const blueY = Math.sin(angle) * SPAWN_RADIUS;
  return {
    blueX,
    blueY,
    blueLook: normalizeAngle(angle + Math.PI),
    redX: -blueX,
    redY: -blueY,
    redLook: normalizeAngle(angle),
  };
}

export function pickGodRespawnPosition(blue: FighterState): { x: number; y: number } {
  const maxArenaR = ARENA_RADIUS - GOD_RESPAWN_EDGE_MARGIN;
  const minDist = GOD_RESPAWN_MIN_DIST;
  const maxDist = GOD_RESPAWN_MAX_DIST;

  for (let i = 0; i < 40; i++) {
    const ang = Math.random() * Math.PI * 2;
    const dist = minDist + Math.random() * (maxDist - minDist);
    const cx = blue.x + Math.cos(ang) * dist;
    const cy = blue.y + Math.sin(ang) * dist;
    if (Math.hypot(cx, cy) <= maxArenaR) {
      return { x: cx, y: cy };
    }
  }

  // Fallback: place opposite Blue toward the arena interior, safely inside maxArenaR
  const blueDist = Math.hypot(blue.x, blue.y);
  const baseAngle =
    blueDist > 1 ? Math.atan2(-blue.y, -blue.x) : Math.random() * Math.PI * 2;
  const jitter = (Math.random() - 0.5) * 0.7;
  const dirAngle = baseAngle + jitter;
  const targetDist = Math.min(maxDist, Math.max(minDist, blueDist + 30));
  let x = blue.x + Math.cos(dirAngle) * targetDist;
  let y = blue.y + Math.sin(dirAngle) * targetDist;
  const r = Math.hypot(x, y);
  if (r > maxArenaR && r > 0.001) {
    x = (x / r) * maxArenaR;
    y = (y / r) * maxArenaR;
  }
  return { x, y };
}

function respawnRedDuringGodMode(state: SimState, events: SimEvent[]): void {
  const pos = pickGodRespawnPosition(state.blue);
  const lookAngle = Math.atan2(state.blue.y - pos.y, state.blue.x - pos.x);
  state.red = createFighter('red', pos.x, pos.y, lookAngle, DROP_IN_DURATION);
  events.push({ type: 'god_enemy_respawn', x: pos.x, y: pos.y });
}

export function createInitialSimState(): SimState {
  const spawn = computeSpawnPair();
  return {
    tick: 0,
    roundNumber: 1,
    timeLeft: ROUND_DURATION,
    roundOver: false,
    roundOverTimer: 0,
    lastWinner: null,
    lastEndReason: null,
    scores: { blue: 0, red: 0 },
    blue: createFighter('blue', spawn.blueX, spawn.blueY, spawn.blueLook),
    red: createFighter('red', spawn.redX, spawn.redY, spawn.redLook),
    energy: MAX_ENERGY,
    godMode: false,
    godActivationTimer: 0,
  };
}

export function resetRound(state: SimState, resetScores = false): void {
  if (resetScores) {
    state.scores.blue = 0;
    state.scores.red = 0;
    state.roundNumber = 1;
    state.energy = MAX_ENERGY;
    state.godMode = false;
    state.godActivationTimer = 0;
  } else {
    if (state.roundOver) {
      state.roundNumber += 1;
    }
    state.godActivationTimer = 0;
  }
  const spawn = computeSpawnPair();
  state.timeLeft = ROUND_DURATION;
  state.roundOver = false;
  state.roundOverTimer = 0;
  state.lastWinner = null;
  state.lastEndReason = null;
  state.blue = createFighter('blue', spawn.blueX, spawn.blueY, spawn.blueLook);
  state.blue.godMode = state.godMode;
  state.red = createFighter('red', spawn.redX, spawn.redY, spawn.redLook);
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

function tickFighterCooldowns(f: FighterState): void {
  const abilities: AbilityType[] = ['jab', 'push', 'block', 'dash'];
  for (const ab of abilities) {
    if (f.cooldowns[ab] > 0) {
      f.cooldowns[ab] = Math.max(0, f.cooldowns[ab] - SIM_DT);
    }
  }
}

function tryStartAbility(
  f: FighterState,
  ability: AbilityType | null,
  moveX: number,
  moveY: number,
  events: SimEvent[],
): boolean {
  if (!ability || f.action !== null || f.hitstun > 0 || f.cooldowns[ability] > 0) {
    return false;
  }

  const spec = getEffectiveAbilitySpec(ability, f.godMode);
  f.action = ability;
  f.actionElapsed = 0;
  f.actionPhase = computeActionPhase(ability, 0, f.godMode);
  f.hitApplied = false;
  f.cooldowns[ability] = spec.cooldown;

  if (ability === 'jab') {
    f.attackSeq += 1;
    f.jabSeq += 1;
  } else if (ability === 'push') {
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

  return true;
}

function updateFighterStep(
  f: FighterState,
  cmd: ControlCommand,
  events: SimEvent[],
): { prevElapsed: number; currElapsed: number; activeAction: AbilityType | null; startedAbility: boolean } {
  tickFighterCooldowns(f);

  if (f.dropTimer > 0) {
    const nextDrop = f.dropTimer - SIM_DT;
    f.dropTimer = nextDrop <= 1e-6 ? 0 : nextDrop;
    f.vx = 0;
    f.vy = 0;
    f.speed = 0;
    f.hitstun = 0;
    f.action = null;
    f.actionPhase = 'none';
    f.actionElapsed = 0;
    f.lookAngle = normalizeAngle(lerpAngle(f.lookAngle, cmd.lookAngle, 0.5));
    if (f.dropTimer <= 0) {
      events.push({ type: 'drop_land', fighter: f.id, x: f.x, y: f.y });
    }
    return { prevElapsed: 0, currElapsed: 0, activeAction: null, startedAbility: false };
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
  const startedAbility = tryStartAbility(f, cmd.ability, moveX, moveY, events);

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

    const totalDur = getPhaseDuration(f.action, f.godMode);
    if (f.actionElapsed >= totalDur) {
      f.action = null;
      f.actionPhase = 'none';
      f.actionElapsed = 0;
    } else {
      f.actionPhase = computeActionPhase(f.action, f.actionElapsed, f.godMode);
    }
  }

  // Movement & physics
  const dragFactor = Math.exp(-VELOCITY_DRAG * SIM_DT);
  const isDashing =
    (f.action === 'dash' && f.actionPhase === 'active') ||
    (startedAbility && activeAction === 'dash');
  const moveSpeed = MOVE_SPEED * (f.godMode ? GOD_MOVE_SPEED_MULT : 1.0);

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

    const desiredVx = moveX * moveSpeed * speedMult;
    const desiredVy = moveY * moveSpeed * speedMult;
    const blend = 1 - Math.exp(-MOVE_ACCEL_RATE * SIM_DT);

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

  return { prevElapsed, currElapsed, activeAction, startedAbility };
}

interface PendingAttackOutcome {
  triggered: boolean;
  outcome: 'none' | 'miss' | 'blocked' | 'hit';
  damage: number;
  targetKnockbackX: number;
  targetKnockbackY: number;
  attackerRecoilX: number;
  attackerRecoilY: number;
  attackerHitstun: number;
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
): PendingAttackOutcome {
  const empty: PendingAttackOutcome = {
    triggered: false,
    outcome: 'none',
    damage: 0,
    targetKnockbackX: 0,
    targetKnockbackY: 0,
    attackerRecoilX: 0,
    attackerRecoilY: 0,
    attackerHitstun: 0,
    targetHitstun: 0,
    cancelTargetWindup: false,
    events: [],
  };

  if (activeAction !== 'jab' && activeAction !== 'push') return empty;
  if (attacker.dropTimer > 0 || target.dropTimer > 0) return empty;
  if (attacker.hitApplied || attacker.hitstun > 0) return empty;

  const spec = getEffectiveAbilitySpec(activeAction, attacker.godMode);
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
      hand: attacker.jabSeq % 2 === 1 ? 'right' : 'left',
      godMode: attacker.godMode,
    });
  } else {
    outEvents.push({
      type: 'push_active',
      attacker: attacker.id,
      x: attacker.x,
      y: attacker.y,
      angle: attacker.lookAngle,
      godMode: attacker.godMode,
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
  const targetKbMult = target.godMode ? GOD_INCOMING_KB_MULT : 1.0;

  if (targetIsBlocking && facingAttackerDot >= BLOCK_FACING_COS) {
    const blockedKbMult =
      attacker.godMode && activeAction === 'push' ? GOD_PUSH_BLOCKED_KB_MULT : 0.3;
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
      targetKnockbackX: dirX * spec.knockback * blockedKbMult * targetKbMult,
      targetKnockbackY: dirY * spec.knockback * blockedKbMult * targetKbMult,
      attackerRecoilX: -dirX * 80,
      attackerRecoilY: -dirY * 80,
      attackerHitstun: attacker.godMode ? 0 : BLOCK_COUNTER_STUN,
      targetHitstun: 0,
      cancelTargetWindup: false,
      events: outEvents,
    };
  }

  // Unblocked hit
  const damage = attacker.godMode && activeAction === 'jab' ? GOD_JAB_DAMAGE : spec.damage;
  const attackKbMult = attacker.godMode
    ? activeAction === 'push'
      ? GOD_PUSH_KB_MULT
      : GOD_JAB_KB_MULT
    : 1.0;

  outEvents.push({
    type: 'hit',
    attacker: attacker.id,
    target: target.id,
    ability: activeAction,
    damage,
    dirX,
    dirY,
    x: hitX,
    y: hitY,
    heavy: activeAction === 'push',
    godMode: attacker.godMode,
  });

  return {
    triggered: true,
    outcome: 'hit',
    damage,
    targetKnockbackX: dirX * spec.knockback * attackKbMult * targetKbMult,
    targetKnockbackY: dirY * spec.knockback * attackKbMult * targetKbMult,
    attackerRecoilX: 0,
    attackerRecoilY: 0,
    attackerHitstun: 0,
    targetHitstun: target.godMode ? 0 : activeAction === 'push' ? 0.22 : 0.12,
    cancelTargetWindup: !target.godMode,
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
    if (pending.attackerHitstun > 0) {
      attacker.hitstun = Math.max(attacker.hitstun, pending.attackerHitstun);
      attacker.action = null;
      attacker.actionPhase = 'none';
      attacker.actionElapsed = 0;
    }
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

function resolveBodyCollision(a: FighterState, b: FighterState, aAnchored = false): void {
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

function addBlueEnergy(
  state: SimState,
  amount: number,
  source: 'jab' | 'push' | 'round_win',
  events: SimEvent[],
): void {
  if (state.godMode || amount <= 0) return;
  const prevEnergy = state.energy;
  state.energy = Math.min(MAX_ENERGY, state.energy + amount);
  events.push({ type: 'energy_gain', amount, source });
  if (prevEnergy < MAX_ENERGY && state.energy >= MAX_ENERGY) {
    events.push({ type: 'energy_full' });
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
  if (winner === 'blue') {
    state.scores.blue += 1;
    addBlueEnergy(state, ENERGY_GAIN_ROUND_WIN, 'round_win', events);
  } else if (winner === 'red') {
    state.scores.red += 1;
  }

  // Reset God Mode immediately if Blue was defeated
  const blueDefeated =
    state.blue.hp <= 0 || state.blue.ringOut || winner === 'red';
  if (state.godMode && blueDefeated) {
    state.energy = 0;
    state.godMode = false;
    state.blue.godMode = false;
    state.godActivationTimer = 0;
    events.push({ type: 'god_mode_end' });
  }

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

function resolveRoundEndChecks(
  state: SimState,
  events: SimEvent[],
): void {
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
    events.push({
      type: 'ring_out',
      loser: 'red',
      winner: 'blue',
      x: state.red.x,
      y: state.red.y,
      exitAngle: Math.atan2(state.red.y, state.red.x),
    });
    if (state.godMode) {
      state.scores.blue += 1;
      respawnRedDuringGodMode(state, events);
      return;
    }
    state.red.ringOut = true;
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
    if (state.godMode) {
      state.scores.blue += 1;
      respawnRedDuringGodMode(state, events);
      return;
    }
    finishRound(state, 'blue', 'ko', events);
    return;
  }

  // Check Timeout (paused while God Mode is active)
  if (!state.godMode && state.timeLeft <= 0) {
    if (state.blue.hp > state.red.hp) {
      finishRound(state, 'blue', 'timeout', events);
    } else if (state.red.hp > state.blue.hp) {
      finishRound(state, 'red', 'timeout', events);
    } else {
      finishRound(state, 'draw', 'timeout', events);
    }
  }
}

export function stepSim(
  state: SimState,
  blueCmd: ControlCommand,
  redCmd: ControlCommand,
  events: SimEvent[],
): void {
  state.tick += 1;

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

  // Trigger God Mode activation when energy is full and Blue has landed
  if (
    blueCmd.activateGodMode &&
    !state.godMode &&
    state.energy >= MAX_ENERGY &&
    state.blue.dropTimer <= 0
  ) {
    state.godMode = true;
    state.blue.godMode = true;
    state.blue.hp = MAX_HP;
    state.godActivationTimer = GOD_ACTIVATION_DURATION;

    state.blue.vx = 0;
    state.blue.vy = 0;
    state.blue.speed = 0;
    state.blue.action = null;
    state.blue.actionPhase = 'none';
    state.blue.actionElapsed = 0;
    state.blue.hitstun = 0;
    state.blue.cooldowns.dash = Math.min(
      state.blue.cooldowns.dash,
      ABILITY_SPECS.dash.cooldown * GOD_DASH_CD_MULT,
    );

    events.push({ type: 'god_activate_start', x: state.blue.x, y: state.blue.y });
  }

  if (!state.godMode && !(state.blue.dropTimer > 0 && state.red.dropTimer > 0)) {
    state.timeLeft = Math.max(0, state.timeLeft - SIM_DT);
  }

  // Activation charge-freeze phase: Blue anchors in place and is invulnerable until radial blast
  if (state.godMode && state.godActivationTimer > 0) {
    state.blue.vx = 0;
    state.blue.vy = 0;
    state.blue.speed = 0;
    state.blue.hitstun = 0;
    tickFighterCooldowns(state.blue);
    state.blue.lookAngle = normalizeAngle(lerpAngle(state.blue.lookAngle, blueCmd.lookAngle, 0.65));

    const redStep = updateFighterStep(state.red, redCmd, events);
    const redAttack = evaluateAttackHit(
      state.red,
      state.blue,
      redStep.activeAction,
      redStep.prevElapsed,
      redStep.currElapsed,
    );
    if (redAttack.triggered) {
      state.red.hitApplied = true;
      for (const ev of redAttack.events) {
        if (ev.type === 'jab_active' || ev.type === 'push_active') {
          events.push(ev);
        }
      }
    }

    resolveBodyCollision(state.blue, state.red, true);

    const nextTimer = state.godActivationTimer - SIM_DT;
    state.godActivationTimer = nextTimer <= 1e-6 ? 0 : nextTimer;

    if (state.godActivationTimer <= 0) {
      if (state.red.dropTimer <= 0) {
        const dx = state.red.x - state.blue.x;
        const dy = state.red.y - state.blue.y;
        const dist = Math.hypot(dx, dy);
        const dirX = dist < 0.0001 ? Math.cos(state.blue.lookAngle) : dx / dist;
        const dirY = dist < 0.0001 ? Math.sin(state.blue.lookAngle) : dy / dist;
        const atten = clamp(1.15 - dist / (ARENA_RADIUS * 2.4), 0.65, 1.0);

        state.red.vx += dirX * GOD_BLAST_KNOCKBACK * atten;
        state.red.vy += dirY * GOD_BLAST_KNOCKBACK * atten;
        state.red.hitstun = Math.max(state.red.hitstun, 0.28);
        if (state.red.action && state.red.actionPhase === 'windup') {
          state.red.action = null;
          state.red.actionPhase = 'none';
          state.red.actionElapsed = 0;
        }
      }

      events.push({ type: 'god_blast', x: state.blue.x, y: state.blue.y });
    }

    resolveRoundEndChecks(state, events);
    return;
  }

  const blueStep = updateFighterStep(state.blue, blueCmd, events);
  const redStep = updateFighterStep(state.red, redCmd, events);

  // Evaluate both attacks against unmutated pre-hit state, then apply simultaneously
  const blueAttack = evaluateAttackHit(
    state.blue,
    state.red,
    blueStep.activeAction,
    blueStep.prevElapsed,
    blueStep.currElapsed,
  );
  const redAttack = evaluateAttackHit(
    state.red,
    state.blue,
    redStep.activeAction,
    redStep.prevElapsed,
    redStep.currElapsed,
  );

  applyAttackOutcome(state.blue, state.red, blueAttack, events);
  applyAttackOutcome(state.red, state.blue, redAttack, events);

  resolveBodyCollision(state.blue, state.red);

  if (state.godMode) {
    state.energy = Math.max(0, state.energy - GOD_PASSIVE_DRAIN_PER_SEC * SIM_DT);
    if (blueStep.startedAbility && state.blue.godMode) {
      state.energy = Math.max(0, state.energy - GOD_ACTION_ENERGY_COST);
    }
    if (state.energy <= 0) {
      state.energy = 0;
      state.godMode = false;
      state.blue.godMode = false;
      events.push({ type: 'god_mode_end' });
    }
  } else if (blueAttack.outcome === 'hit') {
    const isPush = blueStep.activeAction === 'push';
    const gain = isPush ? ENERGY_GAIN_PUSH : ENERGY_GAIN_JAB;
    addBlueEnergy(state, gain, isPush ? 'push' : 'jab', events);
  }

  resolveRoundEndChecks(state, events);
}
