export const ARENA_RADIUS = 230;
export const SPAWN_RADIUS = 110;
export const DROP_IN_DURATION = 0.55;
export const GOD_RESPAWN_MIN_DIST = 105;
export const GOD_RESPAWN_MAX_DIST = 190;
export const GOD_RESPAWN_EDGE_MARGIN = 62;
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
export const ENERGY_BLOCKS = 5;
export const ENERGY_PER_BLOCK = MAX_ENERGY / ENERGY_BLOCKS;
export const ENERGY_GAIN_JAB = 1.3;
export const ENERGY_GAIN_PUSH = 1.6;
export const ENERGY_GAIN_ROUND_WIN = ENERGY_PER_BLOCK;

export const GOD_PASSIVE_DRAIN_PER_SEC = 2.8;
export const GOD_ACTION_ENERGY_COST = 3.2;
export const GOD_ACTIVATION_DURATION = 0.50;
export const GOD_MOVE_SPEED_MULT = 1.2;
export const GOD_JAB_DAMAGE = HP_PER_BLOCK * 2;
export const GOD_JAB_EXTRA_REACH = 14;
export const GOD_JAB_KB_MULT = 1.45;
export const GOD_PUSH_KB_MULT = 1.5;
export const GOD_PUSH_BLOCKED_KB_MULT = 0.5;
export const GOD_INCOMING_KB_MULT = 0.5;
export const GOD_DASH_CD_MULT = 0.5;
export const GOD_BLOCK_ACTIVE_MULT = 2.0;
export const GOD_BLAST_KNOCKBACK = 680;
export const BLOCK_COUNTER_STUN = 1.0;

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
    windup: 0.40,
    active: 0.10,
    recovery: 0.00,
    cooldown: 0.68,
    damage: 1,
    knockback: 270,
    reach: 64,
    coneCos: Math.cos((55 * Math.PI) / 180),
  },
  push: {
    windup: 0.60,
    active: 0.10,
    recovery: 0.00,
    cooldown: 1.25,
    damage: 0,
    knockback: 580,
    reach: 68,
    coneCos: Math.cos((68 * Math.PI) / 180),
  },
  block: {
    windup: 0.00,
    active: 0.20,
    recovery: 0.00,
    cooldown: 1.40,
    damage: 0,
    knockback: 0,
    reach: 0,
    coneCos: 1,
  },
  dash: {
    windup: 0.00,
    active: 0.05,
    recovery: 0.00,
    cooldown: 1.50,
    damage: 0,
    knockback: 0,
    reach: 0,
    coneCos: 1,
    speed: 780,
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
  jabSeq: number;
  godMode: boolean;
  ringOut: boolean;
  dropTimer: number;
  cooldowns: Record<AbilityType, number>;
}

export interface ControlCommand {
  moveX: number;
  moveY: number;
  lookAngle: number;
  ability: AbilityType | null;
  activateGodMode?: boolean;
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
  | { type: 'energy_gain'; amount: number; source: 'jab' | 'push' | 'round_win' }
  | { type: 'energy_full' }
  | { type: 'god_activate_start'; x: number; y: number }
  | { type: 'god_blast'; x: number; y: number }
  | { type: 'god_mode_end' }
  | { type: 'drop_land'; fighter: FighterId; x: number; y: number }
  | { type: 'god_enemy_respawn'; x: number; y: number };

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
  energy: number;
  godMode: boolean;
  godActivationTimer: number;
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

export function getEffectiveAbilitySpec(ability: AbilityType, godMode = false): AbilitySpec {
  const base = ABILITY_SPECS[ability];
  if (!godMode) return base;
  if (ability === 'jab') {
    return { ...base, reach: base.reach + GOD_JAB_EXTRA_REACH };
  }
  if (ability === 'block') {
    return { ...base, active: base.active * GOD_BLOCK_ACTIVE_MULT };
  }
  if (ability === 'dash') {
    return { ...base, cooldown: base.cooldown * GOD_DASH_CD_MULT };
  }
  return base;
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
