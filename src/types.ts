import { ABILITY_SPECS, GOD_ABILITY_SPECS } from './config';

export * from './config';

export type FighterId = 'blue' | 'red';
export type AbilityType = 'jab' | 'push' | 'block' | 'dash';
export type ActionPhase = 'none' | 'windup' | 'active' | 'recovery';
export type RoundEndReason = 'ring_out' | 'ko' | 'timeout';

export interface AbilitySpec {
  windup: number;
  active: number;
  recovery: number;
  cooldown: number;
  damage: number;
  knockback: number;
  blockedKnockback: number;
  hitstun: number;
  reach: number;
  coneCos: number;
  speed?: number;
}

export interface FighterState {
  id: FighterId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  lookAngle: number;
  moveAngle: number;
  speed: number;
  stepPhase: number;
  hp: number;
  action: AbilityType | null;
  actionPhase: ActionPhase;
  actionElapsed: number;
  hitApplied: boolean;
  hitstun: number;
  dashAngle: number;
  attackSeq: number;
  jabSeq: number;
  godMode: boolean;
  ringOut: boolean;
  dropTimer: number;
  cooldowns: Record<AbilityType, number>;
  activeActionChipId: string | null;
  activeActionModifierIds: string[];
  blockSucceeded: boolean;
}

export interface ControlCommand {
  moveX: number;
  moveY: number;
  lookAngle: number;
  ability: AbilityType | null;
  activateGodMode?: boolean;
  actionChipId?: string | null;
  actionModifierIds?: string[];
  moveSpeedMult?: number;
  godBlastKbMult?: number;
  godPassiveDrainMult?: number;
}

export type SimEvent =
  | { type: 'jab_active'; attacker: FighterId; x: number; y: number; angle: number; hand: 'left' | 'right'; godMode?: boolean }
  | { type: 'push_active'; attacker: FighterId; x: number; y: number; angle: number; godMode?: boolean }
  | { type: 'dash_start'; fighter: FighterId; x: number; y: number; angle: number }
  | { type: 'block_start'; fighter: FighterId }
  | {
      type: 'hit';
      attacker: FighterId;
      target: FighterId;
      ability: 'jab' | 'push';
      damage: number;
      dirX: number;
      dirY: number;
      x: number;
      y: number;
      heavy: boolean;
      godMode?: boolean;
      targetWasStunned?: boolean;
    }
  | {
      type: 'blocked_hit';
      attacker: FighterId;
      target: FighterId;
      ability: 'jab' | 'push';
      dirX: number;
      dirY: number;
      x: number;
      y: number;
    }
  | {
      type: 'ring_out';
      loser: FighterId;
      winner: FighterId;
      x: number;
      y: number;
      exitAngle: number;
    }
  | {
      type: 'ko_explode';
      loser: FighterId;
      x: number;
      y: number;
      vx: number;
      vy: number;
      lookAngle: number;
    }
  | {
      type: 'round_end';
      winner: FighterId | 'draw';
      reason: RoundEndReason;
    }
  | { type: 'energy_gain'; amount: number; source: 'jab' | 'push' | 'block' | 'round_win' }
  | { type: 'energy_full' }
  | { type: 'god_activate_start'; x: number; y: number }
  | { type: 'god_blast'; x: number; y: number }
  | { type: 'god_mode_end' }
  | { type: 'drop_land'; fighter: FighterId; x: number; y: number }
  | { type: 'god_enemy_respawn'; x: number; y: number }
  | {
      type: 'enemy_destroyed';
      cause: 'ko' | 'ring_out';
      x: number;
      y: number;
      inGodMode: boolean;
    }
  | {
      type: 'brain_cell_triggered';
      fighter: FighterId;
      cellId: string;
      cellIndex: number;
      conditionChipIds: string[];
      actionChipId: string;
      modifierChipIds: string[];
      ability: AbilityType | null;
      activateGodMode?: boolean;
      cellCooldown: number;
      effectiveChance: number;
      consecutiveTriggers: number;
    };

export interface SpawnPair {
  blueX: number;
  blueY: number;
  blueLook: number;
  redX: number;
  redY: number;
  redLook: number;
}

export interface SimState {
  tick: number;
  roundNumber: number;
  timeLeft: number;
  roundOver: boolean;
  roundOverTimer: number;
  lastWinner: FighterId | 'draw' | null;
  lastEndReason: RoundEndReason | null;
  nextSpawn: SpawnPair | null;
  scores: Record<FighterId, number>;
  blue: FighterState;
  red: FighterState;
  energy: number;
  godMode: boolean;
  godActivationTimer: number;
  godBlastKbMult: number;
  godPassiveDrainMult: number;
}

export interface DebugSettings {
  paused: boolean;
  gameSpeed: number;
  muted: boolean;
}

export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function lerpAngle(a: number, b: number, t: number): number {
  const diff = normalizeAngle(b - a);
  return a + diff * t;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function easeOutCubic(t: number): number {
  const inv = 1 - clamp(t, 0, 1);
  return 1 - inv * inv * inv;
}

export function easeOutExpo(t: number): number {
  const c = clamp(t, 0, 1);
  return c === 1 ? 1 : 1 - Math.pow(2, -10 * c);
}

/**
 * Unconditionally stable sub-stepped semi-implicit Euler damped spring.
 */
export function stepSpring(
  pos: number,
  vel: number,
  target: number,
  stiffness: number,
  damping: number,
  dt: number,
): [number, number] {
  let rem = Math.min(dt, 0.05);
  const maxStep = 1 / 120;
  let p = pos;
  let v = vel;
  while (rem > 1e-6) {
    const h = Math.min(rem, maxStep);
    const acc = stiffness * (target - p) - damping * v;
    v += acc * h;
    p += v * h;
    rem -= h;
  }
  return [p, v];
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getEffectiveAbilitySpec(ability: AbilityType, godMode = false): AbilitySpec {
  return godMode ? GOD_ABILITY_SPECS[ability] : ABILITY_SPECS[ability];
}

export function getPhaseDuration(ability: AbilityType, godMode = false): number {
  const s = getEffectiveAbilitySpec(ability, godMode);
  return s.windup + s.active + s.recovery;
}

export function computeActionPhase(ability: AbilityType, elapsed: number, godMode = false): ActionPhase {
  const spec = getEffectiveAbilitySpec(ability, godMode);
  if (elapsed < spec.windup) return 'windup';
  if (elapsed < spec.windup + spec.active) return 'active';
  if (elapsed < spec.windup + spec.active + spec.recovery) return 'recovery';
  return 'none';
}
