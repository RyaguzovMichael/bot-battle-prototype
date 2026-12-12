export const ARENA_RADIUS = 230;
export const EDGE_DANGER_RATIO = 0.45;
export const EDGE_DANGER_THRESHOLD = ARENA_RADIUS * (1 - EDGE_DANGER_RATIO);
export const FIGHTER_RADIUS = 24;
export const SIM_DT = 0.05; // 20 Hz fixed simulation tick
export const ROUND_DURATION = 30.0;
export const ROUND_END_DELAY = 2.8;
export const HP_BLOCKS = 5;
export const HP_PER_BLOCK = 2;
export const MAX_HP = HP_BLOCKS * HP_PER_BLOCK;
export const BASE_GAME_SPEED = 0.75;

export const MAX_ENERGY = 100;
export const OVERRIDE_DURATION_SEC = 4.5;
export const ENERGY_DRAIN_PER_SEC = MAX_ENERGY / OVERRIDE_DURATION_SEC;
export const ENERGY_REGEN_PER_SEC = 4;

export const PALETTE = {
  abyssBg: '#0B0E14',
  gridColor: '#131822',
  gridStep: 40,
  arenaFloor: '#181E29',
  arenaMarkings: '#232B3A',
  rimCalm: '#38BDF8',
  rimDanger: '#EF4444',
  stroke: '#05080F',
  strokeWidth: 2.5,
  shadow: 'rgba(0, 0, 0, 0.45)',
  blueBody: '#0EA5E9',
  blueVisor: '#E0F2FE',
  redBody: '#F43F5E',
  redVisor: '#FFE4E6',
  overrideAmber: '#F59E0B',
  overrideGold: '#FCD34D',
  hitFlash: '#FFFFFF',
} as const;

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
  reach: number;
  coneCos: number;
  speed?: number;
}

export const ABILITY_SPECS: Record<AbilityType, AbilitySpec> = {
  jab: {
    windup: 0.32,
    active: 0.06,
    recovery: 0.20,
    cooldown: 0.68,
    damage: 1,
    knockback: 270,
    reach: 64,
    coneCos: Math.cos((55 * Math.PI) / 180),
  },
  push: {
    windup: 0.42,
    active: 0.08,
    recovery: 0.32,
    cooldown: 1.25,
    damage: 0,
    knockback: 580,
    reach: 68,
    coneCos: Math.cos((68 * Math.PI) / 180),
  },
  block: {
    windup: 0.00,
    active: 0.40,
    recovery: 0.35,
    cooldown: 1.40,
    damage: 0,
    knockback: 0,
    reach: 0,
    coneCos: 1,
  },
  dash: {
    windup: 0.00,
    active: 0.14,
    recovery: 0.16,
    cooldown: 1.50,
    damage: 0,
    knockback: 0,
    reach: 0,
    coneCos: 1,
    speed: 560,
  },
};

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
  ringOut: boolean;
  cooldowns: Record<AbilityType, number>;
}

export interface ControlCommand {
  moveX: number;
  moveY: number;
  lookAngle: number;
  ability: AbilityType | null;
  isOverride?: boolean;
}

export type SimEvent =
  | { type: 'jab_active'; attacker: FighterId; x: number; y: number; angle: number }
  | { type: 'push_active'; attacker: FighterId; x: number; y: number; angle: number }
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
  | {
      type: 'override_feedback';
      x: number;
      y: number;
      kind: 'hit' | 'push' | 'block' | 'ring_out';
    };

export interface SimState {
  tick: number;
  roundNumber: number;
  timeLeft: number;
  roundOver: boolean;
  roundOverTimer: number;
  lastWinner: FighterId | 'draw' | null;
  lastEndReason: RoundEndReason | null;
  scores: Record<FighterId, number>;
  blue: FighterState;
  red: FighterState;
  blueOverriding: boolean;
}

export interface DebugSettings {
  paused: boolean;
  gameSpeed: number;
  spectatorMode: boolean;
  fogOfWar: boolean;
  energyRegen: boolean;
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

export function getPhaseDuration(ability: AbilityType): number {
  const s = ABILITY_SPECS[ability];
  return s.windup + s.active + s.recovery;
}

export function computeActionPhase(ability: AbilityType, elapsed: number): ActionPhase {
  const spec = ABILITY_SPECS[ability];
  if (elapsed < spec.windup) return 'windup';
  if (elapsed < spec.windup + spec.active) return 'active';
  if (elapsed < spec.windup + spec.active + spec.recovery) return 'recovery';
  return 'none';
}
