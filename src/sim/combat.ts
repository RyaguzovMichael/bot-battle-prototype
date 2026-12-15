import {
  BLOCK_ATTACKER_RECOIL,
  BLOCK_COUNTER_STUN,
  BLOCK_FACING_COS,
  FIGHTER_RADIUS,
  GOD_INCOMING_KB_MULT,
  SIM_DT,
} from '../config';
import {
  AbilityType,
  FighterState,
  SimEvent,
  computeActionPhase,
  getEffectiveAbilitySpec,
} from '../types';

const ABILITIES: readonly AbilityType[] = ['jab', 'push', 'block', 'dash'];

export interface PendingAttackOutcome {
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

export function clearFighterAction(f: FighterState): void {
  f.action = null;
  f.actionPhase = 'none';
  f.actionElapsed = 0;
}

export function tickFighterCooldowns(f: FighterState): void {
  for (const ab of ABILITIES) {
    if (f.cooldowns[ab] > 0) {
      f.cooldowns[ab] = Math.max(0, f.cooldowns[ab] - SIM_DT);
    }
  }
}

export function tryStartAbility(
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

export function evaluateAttackHit(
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

  // Deterministic interval overlap for 20 Hz tick vs active windows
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
      targetKnockbackX: dirX * spec.blockedKnockback * targetKbMult,
      targetKnockbackY: dirY * spec.blockedKnockback * targetKbMult,
      attackerRecoilX: -dirX * BLOCK_ATTACKER_RECOIL,
      attackerRecoilY: -dirY * BLOCK_ATTACKER_RECOIL,
      attackerHitstun: attacker.godMode ? 0 : BLOCK_COUNTER_STUN,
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
    godMode: attacker.godMode,
  });

  return {
    triggered: true,
    outcome: 'hit',
    damage: spec.damage,
    targetKnockbackX: dirX * spec.knockback * targetKbMult,
    targetKnockbackY: dirY * spec.knockback * targetKbMult,
    attackerRecoilX: 0,
    attackerRecoilY: 0,
    attackerHitstun: 0,
    targetHitstun: target.godMode ? 0 : spec.hitstun,
    cancelTargetWindup: !target.godMode,
    events: outEvents,
  };
}

export function applyAttackOutcome(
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
      clearFighterAction(attacker);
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
      clearFighterAction(target);
    }
  }
}
