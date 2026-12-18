import {
  ARENA_RADIUS,
  DROP_IN_DURATION,
  GOD_ABILITY_SPECS,
  GOD_ACTION_ENERGY_COST,
  GOD_ACTIVATION_DURATION,
  GOD_BLAST_HITSTUN,
  GOD_BLAST_KNOCKBACK,
  GOD_PASSIVE_DRAIN_PER_SEC,
  GOD_RESPAWN_EDGE_MARGIN,
  GOD_RESPAWN_MAX_DIST,
  GOD_RESPAWN_MIN_DIST,
  MAX_ENERGY,
  MAX_HP,
  ROUND_DURATION,
  ROUND_END_DELAY,
  SIM_DT,
  SPAWN_RADIUS,
} from '../config';
import {
  ControlCommand,
  FighterId,
  FighterState,
  RoundEndReason,
  SimEvent,
  SimState,
  SpawnPair,
  clamp,
  lerpAngle,
  normalizeAngle,
} from '../types';
import {
  applyAttackOutcome,
  clearFighterAction,
  dispatchActionOutcome,
  evaluateAttackHit,
  tickFighterCooldowns,
} from './combat';
import {
  resolveBodyCollision,
  stepRoundOverPhysics,
  updateFighterStep,
} from './physics';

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
    activeActionChipId: null,
    activeActionModifierIds: [],
    blockSucceeded: false,
  };
}

function computeSpawnPair(bluePos?: { x: number; y: number }, redPos?: { x: number; y: number }): SpawnPair {
  let angle = Math.random() * Math.PI * 2;
  let blueX = Math.cos(angle) * SPAWN_RADIUS;
  let blueY = Math.sin(angle) * SPAWN_RADIUS;

  // If both fighters survived, avoid forcing them to cross paths head-on
  if (bluePos && redPos) {
    const directDist =
      Math.hypot(bluePos.x - blueX, bluePos.y - blueY) +
      Math.hypot(redPos.x + blueX, redPos.y + blueY);
    const flippedDist =
      Math.hypot(bluePos.x + blueX, bluePos.y + blueY) +
      Math.hypot(redPos.x - blueX, redPos.y - blueY);
    if (flippedDist < directDist) {
      angle = normalizeAngle(angle + Math.PI);
      blueX = -blueX;
      blueY = -blueY;
    }
  }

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
    nextSpawn: null,
    scores: { blue: 0, red: 0 },
    blue: createFighter('blue', spawn.blueX, spawn.blueY, spawn.blueLook),
    red: createFighter('red', spawn.redX, spawn.redY, spawn.redLook),
    energy: MAX_ENERGY,
    godMode: false,
    godActivationTimer: 0,
    godBlastKbMult: 1,
    godPassiveDrainMult: 1,
  };
}

function createSurvivingFighterForNextRound(
  prev: FighterState,
  x: number,
  y: number,
  lookAngle: number,
): FighterState {
  const fresh = createFighter(prev.id, x, y, lookAngle, 0);
  fresh.moveAngle = prev.moveAngle;
  fresh.stepPhase = prev.stepPhase;
  return fresh;
}

export function resetRound(state: SimState, resetScores = false): void {
  const seamless = !resetScores && state.roundOver && state.nextSpawn !== null;
  const blueSurvived = seamless && !state.blue.ringOut && state.blue.hp > 0;
  const redSurvived = seamless && !state.red.ringOut && state.red.hp > 0;

  if (resetScores) {
    state.scores.blue = 0;
    state.scores.red = 0;
    state.roundNumber = 1;
    state.energy = MAX_ENERGY;
    state.godMode = false;
    state.godActivationTimer = 0;
    state.godBlastKbMult = 1;
    state.godPassiveDrainMult = 1;
  } else {
    if (state.roundOver) {
      state.roundNumber += 1;
    }
    state.godActivationTimer = 0;
    state.godBlastKbMult = 1;
  }

  const spawn = seamless && state.nextSpawn ? state.nextSpawn : computeSpawnPair();
  state.nextSpawn = null;
  state.timeLeft = ROUND_DURATION;
  state.roundOver = false;
  state.roundOverTimer = 0;
  state.lastWinner = null;
  state.lastEndReason = null;

  state.blue = blueSurvived
    ? createSurvivingFighterForNextRound(state.blue, spawn.blueX, spawn.blueY, spawn.blueLook)
    : createFighter('blue', spawn.blueX, spawn.blueY, spawn.blueLook);
  state.blue.godMode = state.godMode;

  state.red = redSurvived
    ? createSurvivingFighterForNextRound(state.red, spawn.redX, spawn.redY, spawn.redLook)
    : createFighter('red', spawn.redX, spawn.redY, spawn.redLook);
}

export function cloneFighterState(f: FighterState): FighterState {
  return {
    ...f,
    cooldowns: { ...f.cooldowns },
    activeActionModifierIds: [...f.activeActionModifierIds],
  };
}

export function cloneSimState(s: SimState): SimState {
  return {
    ...s,
    nextSpawn: s.nextSpawn ? { ...s.nextSpawn } : null,
    scores: { ...s.scores },
    blue: cloneFighterState(s.blue),
    red: cloneFighterState(s.red),
  };
}

function makeRingOutEvent(loser: FighterState, winner: FighterId): SimEvent {
  return {
    type: 'ring_out',
    loser: loser.id,
    winner,
    x: loser.x,
    y: loser.y,
    exitAngle: Math.atan2(loser.y, loser.x),
  };
}

function makeKoEvent(loser: FighterState): SimEvent {
  return {
    type: 'ko_explode',
    loser: loser.id,
    x: loser.x,
    y: loser.y,
    vx: loser.vx,
    vy: loser.vy,
    lookAngle: loser.lookAngle,
  };
}

function makeEnemyDestroyedEvent(
  red: FighterState,
  cause: 'ko' | 'ring_out',
  inGodMode: boolean,
): SimEvent {
  return {
    type: 'enemy_destroyed',
    cause,
    x: red.x,
    y: red.y,
    inGodMode,
  };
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
  const blueAlive = !state.blue.ringOut && state.blue.hp > 0;
  const redAlive = !state.red.ringOut && state.red.hp > 0;
  state.nextSpawn =
    blueAlive && redAlive
      ? computeSpawnPair(state.blue, state.red)
      : computeSpawnPair();
  if (winner === 'blue') {
    state.scores.blue += 1;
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
    clearFighterAction(state[winner]);
  }

  events.push({
    type: 'round_end',
    winner,
    reason,
  });
}

function resolveRoundEndChecks(state: SimState, events: SimEvent[]): void {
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
        makeRingOutEvent(state.blue, 'red'),
        makeRingOutEvent(state.red, 'blue'),
        makeEnemyDestroyedEvent(state.red, 'ring_out', state.godMode),
      );
      finishRound(state, 'draw', 'ring_out', events);
      return;
    }

    const loser = blueDist > redDist ? state.blue : state.red;
    const winnerId: FighterId = loser.id === 'blue' ? 'red' : 'blue';
    loser.ringOut = true;
    events.push(makeRingOutEvent(loser, winnerId));
    if (loser.id === 'red') {
      events.push(makeEnemyDestroyedEvent(state.red, 'ring_out', state.godMode));
    }
    finishRound(state, winnerId, 'ring_out', events);
    return;
  }

  if (blueOut) {
    state.blue.ringOut = true;
    events.push(makeRingOutEvent(state.blue, 'red'));
    finishRound(state, 'red', 'ring_out', events);
    return;
  }

  if (redOut) {
    events.push(
      makeRingOutEvent(state.red, 'blue'),
      makeEnemyDestroyedEvent(state.red, 'ring_out', state.godMode),
    );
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
      makeKoEvent(state.blue),
      makeKoEvent(state.red),
      makeEnemyDestroyedEvent(state.red, 'ko', state.godMode),
    );
    finishRound(state, 'draw', 'ko', events);
    return;
  }
  if (state.blue.hp <= 0) {
    events.push(makeKoEvent(state.blue));
    finishRound(state, 'red', 'ko', events);
    return;
  }
  if (state.red.hp <= 0) {
    events.push(
      makeKoEvent(state.red),
      makeEnemyDestroyedEvent(state.red, 'ko', state.godMode),
    );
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

function tryActivateGodMode(
  state: SimState,
  blueCmd: ControlCommand,
  events: SimEvent[],
): void {
  if (
    !blueCmd.activateGodMode ||
    state.godMode ||
    state.energy < MAX_ENERGY ||
    state.blue.dropTimer > 0
  ) {
    return;
  }

  state.godMode = true;
  state.blue.godMode = true;
  state.blue.hp = MAX_HP;
  state.godActivationTimer = GOD_ACTIVATION_DURATION;
  state.godBlastKbMult =
    typeof blueCmd.godBlastKbMult === 'number' && blueCmd.godBlastKbMult > 0
      ? blueCmd.godBlastKbMult
      : 1;
  state.godPassiveDrainMult =
    typeof blueCmd.godPassiveDrainMult === 'number' && blueCmd.godPassiveDrainMult >= 0
      ? blueCmd.godPassiveDrainMult
      : 1;

  state.blue.vx = 0;
  state.blue.vy = 0;
  state.blue.speed = 0;
  clearFighterAction(state.blue);
  state.blue.hitstun = 0;
  for (const ab of ['jab', 'push', 'block', 'dash'] as const) {
    state.blue.cooldowns[ab] = Math.min(
      state.blue.cooldowns[ab],
      GOD_ABILITY_SPECS[ab].cooldown,
    );
  }

  events.push({ type: 'god_activate_start', x: state.blue.x, y: state.blue.y });
}

function stepGodActivationFreeze(
  state: SimState,
  blueCmd: ControlCommand,
  redCmd: ControlCommand,
  events: SimEvent[],
): void {
  state.blue.vx = 0;
  state.blue.vy = 0;
  state.blue.speed = 0;
  state.blue.hitstun = 0;
  tickFighterCooldowns(state.blue);
  state.blue.lookAngle = normalizeAngle(
    lerpAngle(state.blue.lookAngle, blueCmd.lookAngle, 0.65),
  );

  const redStep = updateFighterStep(state.red, redCmd, events);
  const redAttack = evaluateAttackHit(
    state.red,
    state.blue,
    redStep.activeAction,
    redStep.prevElapsed,
    redStep.currElapsed,
    redStep.activeActionModifierIds,
    redStep.activeActionChipId,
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

      state.red.vx += dirX * GOD_BLAST_KNOCKBACK * state.godBlastKbMult * atten;
      state.red.vy += dirY * GOD_BLAST_KNOCKBACK * state.godBlastKbMult * atten;
      state.red.hitstun = Math.max(state.red.hitstun, GOD_BLAST_HITSTUN);
      if (state.red.action && state.red.actionPhase === 'windup') {
        clearFighterAction(state.red);
      }
    }

    events.push({ type: 'god_blast', x: state.blue.x, y: state.blue.y });
  }

  resolveRoundEndChecks(state, events);
}

export function stepSim(
  state: SimState,
  blueCmd: ControlCommand,
  redCmd: ControlCommand,
  events: SimEvent[],
): void {
  state.tick += 1;

  if (state.roundOver) {
    stepRoundOverPhysics(state);
    state.roundOverTimer -= SIM_DT;
    if (state.roundOverTimer <= 1e-6) {
      resetRound(state, false);
    }
    return;
  }

  tryActivateGodMode(state, blueCmd, events);

  const waitingForRoundDrop =
    !state.godMode && (state.blue.dropTimer > 0 || state.red.dropTimer > 0);
  if (!state.godMode && !waitingForRoundDrop) {
    state.timeLeft = Math.max(0, state.timeLeft - SIM_DT);
  }

  // Activation charge-freeze phase: Blue anchors in place and is invulnerable until radial blast
  if (state.godMode && state.godActivationTimer > 0) {
    stepGodActivationFreeze(state, blueCmd, redCmd, events);
    return;
  }

  // When a surviving fighter waits on the arena for the new challenger to drop in, hold ready stance
  const effectiveBlueCmd: ControlCommand =
    waitingForRoundDrop && state.blue.dropTimer <= 0
      ? {
          moveX: 0,
          moveY: 0,
          lookAngle: Math.atan2(state.red.y - state.blue.y, state.red.x - state.blue.x),
          ability: null,
        }
      : blueCmd;
  const effectiveRedCmd: ControlCommand =
    waitingForRoundDrop && state.red.dropTimer <= 0
      ? {
          moveX: 0,
          moveY: 0,
          lookAngle: Math.atan2(state.blue.y - state.red.y, state.blue.x - state.red.x),
          ability: null,
        }
      : redCmd;

  const blueStep = updateFighterStep(state.blue, effectiveBlueCmd, events);
  const redStep = updateFighterStep(state.red, effectiveRedCmd, events);

  // Evaluate both attacks against unmutated pre-hit state, then apply simultaneously
  const blueAttack = evaluateAttackHit(
    state.blue,
    state.red,
    blueStep.activeAction,
    blueStep.prevElapsed,
    blueStep.currElapsed,
    blueStep.activeActionModifierIds,
    blueStep.activeActionChipId,
  );
  const redAttack = evaluateAttackHit(
    state.red,
    state.blue,
    redStep.activeAction,
    redStep.prevElapsed,
    redStep.currElapsed,
    redStep.activeActionModifierIds,
    redStep.activeActionChipId,
  );

  applyAttackOutcome(state.blue, state.red, blueAttack, events);
  applyAttackOutcome(state.red, state.blue, redAttack, events);

  // Dispatch universal action outcomes ('success' | 'failed') to equipped modifier chips
  if (blueAttack.triggered && (blueStep.activeAction === 'jab' || blueStep.activeAction === 'push')) {
    dispatchActionOutcome(
      state,
      state.blue,
      state.red,
      blueStep.activeAction,
      blueAttack.outcome === 'hit' ? 'success' : 'failed',
      blueStep.activeActionModifierIds,
      events,
    );
    if (blueAttack.outcome === 'blocked') {
      state.red.blockSucceeded = true;
      dispatchActionOutcome(
        state,
        state.red,
        state.blue,
        'block',
        'success',
        redStep.activeActionModifierIds,
        events,
      );
    }
  }

  if (redAttack.triggered && (redStep.activeAction === 'jab' || redStep.activeAction === 'push')) {
    dispatchActionOutcome(
      state,
      state.red,
      state.blue,
      redStep.activeAction,
      redAttack.outcome === 'hit' ? 'success' : 'failed',
      redStep.activeActionModifierIds,
      events,
    );
    if (redAttack.outcome === 'blocked') {
      state.blue.blockSucceeded = true;
      dispatchActionOutcome(
        state,
        state.blue,
        state.red,
        'block',
        'success',
        blueStep.activeActionModifierIds,
        events,
      );
    }
  }

  if (blueStep.startedAbility && blueStep.activeAction === 'dash') {
    dispatchActionOutcome(
      state,
      state.blue,
      state.red,
      'dash',
      'success',
      blueStep.activeActionModifierIds,
      events,
    );
  }
  if (redStep.startedAbility && redStep.activeAction === 'dash') {
    dispatchActionOutcome(
      state,
      state.red,
      state.blue,
      'dash',
      'success',
      redStep.activeActionModifierIds,
      events,
    );
  }

  if (blueStep.finishedAction === 'block' && !blueStep.finishedBlockSucceeded) {
    dispatchActionOutcome(
      state,
      state.blue,
      state.red,
      'block',
      'failed',
      blueStep.finishedActionModifierIds,
      events,
    );
  }
  if (redStep.finishedAction === 'block' && !redStep.finishedBlockSucceeded) {
    dispatchActionOutcome(
      state,
      state.red,
      state.blue,
      'block',
      'failed',
      redStep.finishedActionModifierIds,
      events,
    );
  }

  resolveBodyCollision(state.blue, state.red);

  if (state.godMode) {
    state.energy = Math.max(
      0,
      state.energy - GOD_PASSIVE_DRAIN_PER_SEC * state.godPassiveDrainMult * SIM_DT,
    );
    if (blueStep.startedAbility && state.blue.godMode) {
      state.energy = Math.max(0, state.energy - GOD_ACTION_ENERGY_COST);
    }
    if (state.energy <= 0) {
      state.energy = 0;
      state.godMode = false;
      state.godPassiveDrainMult = 1;
      state.blue.godMode = false;
      events.push({ type: 'god_mode_end' });
    }
  }

  resolveRoundEndChecks(state, events);
}
