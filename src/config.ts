import arenaRaw from '../config/arena.yml';
import combatRaw from '../config/combat.yml';
import economyRaw from '../config/economy.yml';
import godModeRaw from '../config/god-mode.yml';
import visualsRaw from '../config/visuals.yml';
import type { AbilitySpec, AbilityType } from './types';

interface ArenaYaml {
  arena: {
    radius: number;
    spawnRadius: number;
    dropInDuration: number;
    edgeDangerWidth: number;
    fighterRadius: number;
  };
  round: {
    simDt: number;
    duration: number;
    endDelay: number;
    baseGameSpeed: number;
    electrocuteDuration: number;
    ringOutLaunchSpeed: number;
    winnerBoundaryMargin: number;
  };
  hp: {
    blocks: number;
    perBlock: number;
  };
  movement: {
    moveSpeed: number;
    accelRate: number;
    velocityDrag: number;
    blockSpeedMult: number;
    pushWindupSpeedMult: number;
    attackSpeedMult: number;
  };
  input: {
    abilityBufferTtl: number;
  };
}

interface RawAbilityYaml {
  windup: number;
  active: number;
  recovery: number;
  cooldown: number;
  damage: number;
  knockback: number;
  blockedKnockback: number;
  hitstun: number;
  reach: number;
  coneDeg: number;
  speed?: number;
}

type CombatAbilityKey = AbilityType | `god-${AbilityType}`;

interface CombatYaml {
  abilities: Record<CombatAbilityKey, RawAbilityYaml>;
  combat: {
    blockFacingDeg: number;
    blockCounterStun: number;
    blockAttackerRecoil: number;
  };
}

interface GodModeYaml {
  energy: {
    max: number;
    gainJab: number;
    gainPush: number;
    gainBlock: number;
    gainRoundWin: number;
  };
  godMode: {
    passiveDrainPerSec: number;
    actionEnergyCost: number;
    activationDuration: number;
    manualReturnDelay: number;
    moveSpeedMult: number;
    incomingKbMult: number;
    blastKnockback: number;
    blastHitstun: number;
    respawnMinDist: number;
    respawnMaxDist: number;
    respawnEdgeMargin: number;
  };
}

export interface PaletteConfig {
  readonly arenaFloor: string;
  readonly arenaMarkings: string;
  readonly rimDanger: string;
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly shadow: string;
  readonly blueBody: string;
  readonly blueVisor: string;
  readonly redBody: string;
  readonly redVisor: string;
  readonly hitFlash: string;
}

interface RawVisualsYaml {
  palette: PaletteConfig;
  camera: {
    minDist: number;
    maxDist: number;
    victoryDist: number;
    godModeZoomMult: number;
  };
  scene: {
    envWorldWidth: number;
    envWorldHeight: number;
    envTexScale: number;
    arenaWorldSize: number;
    arenaTexScale: number;
    decalWorldSize: number;
    decalTexScale: number;
    rimSegments: number;
    rimSegmentGapDeg: number;
    rimArcSteps: number;
    generatorX: number;
    generatorY: number;
    spectatorCount: number;
    dustCount: number;
  };
}

export interface EconomyChipGradeScaling {
  readonly moveSpeedMult: readonly number[];
  readonly moveBrawlerSpeedMult: readonly number[];
  readonly moveEdgeDist: readonly number[];
  readonly condBaseChance: readonly number[];
  readonly condRerollMult: readonly number[];
  readonly condNearEdgeDist: readonly number[];
  readonly condEnemyNearEdgeDist: readonly number[];
  readonly condWindupDist: readonly number[];
  readonly condWindupWindowMult: readonly number[];
  readonly condStunnedMinSec: readonly number[];
  readonly condStunnedDist: readonly number[];
  readonly condCascadeCdDelta: readonly number[];
  readonly condAlwaysCdCost: readonly number[];
  readonly jabCooldownMult: readonly number[];
  readonly jabReachBonus: readonly number[];
  readonly jabKnockbackMult: readonly number[];
  readonly jabDamageByGrade: readonly number[];
  readonly quickJabCooldownMult: readonly number[];
  readonly quickJabWindupMult: readonly number[];
  readonly quickJabKnockbackMult: readonly number[];
  readonly pushCooldownMult: readonly number[];
  readonly pushKnockbackMult: readonly number[];
  readonly pushBlockedKbMult: readonly number[];
  readonly heavySmashCooldownMult: readonly number[];
  readonly heavySmashWindupMult: readonly number[];
  readonly heavySmashKnockbackMult: readonly number[];
  readonly heavySmashDamageByGrade: readonly number[];
  readonly blockCooldownMult: readonly number[];
  readonly blockActiveMult: readonly number[];
  readonly dashCooldownMult: readonly number[];
  readonly dashSpeedMult: readonly number[];
  readonly godModeCooldownByGrade: readonly number[];
  readonly godBlastKbMult: readonly number[];
  readonly energySiphonGainMult: readonly number[];
  readonly energySiphonCdCost: readonly number[];
  readonly heavyImpactKbMult: readonly number[];
  readonly heavyImpactCdCost: readonly number[];
  readonly overclockCdMult: readonly number[];
  readonly extendedReachMult: readonly number[];
  readonly nanoPatchCdCost: readonly number[];
  readonly shockCapStunMult: readonly number[];
  readonly shockCapCdCost: readonly number[];
  readonly godResonanceDrainMult: readonly number[];
}

export interface EconomyConfig {
  readonly startingCredits: number;
  readonly maxGrade: number;
  readonly sellRefundRate: number;
  readonly rewards: {
    readonly killBase: number;
    readonly koBonus: number;
    readonly ringOutBonus: number;
    readonly godModeKillMult: number;
  };
  readonly brainCells: {
    readonly maxCells: number;
    readonly buyPrices: readonly number[];
    readonly maxLeafSockets: number;
  };
  readonly slots: {
    readonly conditionSocketPrices: readonly number[];
    readonly modifierSocketPrices: readonly number[];
    readonly conditionUpgradePrices: readonly number[];
    readonly actionUpgradePrices: readonly number[];
    readonly modifierUpgradePrices: readonly number[];
    readonly movementUpgradePrices: readonly number[];
    readonly actionCooldownMultByGrade: readonly number[];
  };
  readonly chips: {
    readonly upgradePriceMultipliers: readonly number[];
    readonly buyPrices: Readonly<Record<string, number>>;
    readonly gradeScaling: EconomyChipGradeScaling;
  };
}

const arenaCfg = arenaRaw as unknown as ArenaYaml;
const combatCfg = combatRaw as unknown as CombatYaml;
const economyCfg = economyRaw as unknown as EconomyConfig;
const godCfg = godModeRaw as unknown as GodModeYaml;
const visualsCfg = visualsRaw as unknown as RawVisualsYaml;

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function degToCos(deg: number): number {
  return deg === 0 ? 1 : Math.cos(degToRad(deg));
}

function toAbilitySpec(raw: RawAbilityYaml): AbilitySpec {
  const spec: AbilitySpec = {
    windup: raw.windup,
    active: raw.active,
    recovery: raw.recovery,
    cooldown: raw.cooldown,
    damage: raw.damage,
    knockback: raw.knockback,
    blockedKnockback: raw.blockedKnockback,
    hitstun: raw.hitstun,
    reach: raw.reach,
    coneCos: degToCos(raw.coneDeg),
  };
  if (raw.speed !== undefined) {
    spec.speed = raw.speed;
  }
  return spec;
}

// Arena & round constants
export const ARENA_RADIUS = arenaCfg.arena.radius;
export const SPAWN_RADIUS = arenaCfg.arena.spawnRadius;
export const DROP_IN_DURATION = arenaCfg.arena.dropInDuration;
export const EDGE_DANGER_WIDTH = arenaCfg.arena.edgeDangerWidth;
export const EDGE_DANGER_THRESHOLD = ARENA_RADIUS - EDGE_DANGER_WIDTH;
export const FIGHTER_RADIUS = arenaCfg.arena.fighterRadius;

export const SIM_DT = arenaCfg.round.simDt;
export const ROUND_DURATION = arenaCfg.round.duration;
export const ROUND_END_DELAY = arenaCfg.round.endDelay;
export const BASE_GAME_SPEED = arenaCfg.round.baseGameSpeed;
export const ELECTROCUTE_DURATION = arenaCfg.round.electrocuteDuration;
export const RING_OUT_LAUNCH_SPEED = arenaCfg.round.ringOutLaunchSpeed;
export const WINNER_BOUNDARY_MARGIN = arenaCfg.round.winnerBoundaryMargin;

export const HP_BLOCKS = arenaCfg.hp.blocks;
export const HP_PER_BLOCK = arenaCfg.hp.perBlock;
export const MAX_HP = HP_BLOCKS * HP_PER_BLOCK;

export const MOVEMENT_CONFIG = arenaCfg.movement;
export const ABILITY_BUFFER_TTL = arenaCfg.input.abilityBufferTtl;

// Combat & abilities constants (base + full God Mode replacements)
export const ABILITY_SPECS: Record<AbilityType, AbilitySpec> = {
  jab: toAbilitySpec(combatCfg.abilities.jab),
  push: toAbilitySpec(combatCfg.abilities.push),
  block: toAbilitySpec(combatCfg.abilities.block),
  dash: toAbilitySpec(combatCfg.abilities.dash),
};

export const GOD_ABILITY_SPECS: Record<AbilityType, AbilitySpec> = {
  jab: toAbilitySpec(combatCfg.abilities['god-jab']),
  push: toAbilitySpec(combatCfg.abilities['god-push']),
  block: toAbilitySpec(combatCfg.abilities['god-block']),
  dash: toAbilitySpec(combatCfg.abilities['god-dash']),
};

export const BLOCK_FACING_COS = degToCos(combatCfg.combat.blockFacingDeg);
export const BLOCK_COUNTER_STUN = combatCfg.combat.blockCounterStun;
export const BLOCK_ATTACKER_RECOIL = combatCfg.combat.blockAttackerRecoil;

// Energy & God Mode constants
export const MAX_ENERGY = godCfg.energy.max;
export const ENERGY_GAIN_JAB = godCfg.energy.gainJab;
export const ENERGY_GAIN_PUSH = godCfg.energy.gainPush;
export const ENERGY_GAIN_BLOCK = godCfg.energy.gainBlock;
export const ENERGY_GAIN_ROUND_WIN = godCfg.energy.gainRoundWin;

export const GOD_PASSIVE_DRAIN_PER_SEC = godCfg.godMode.passiveDrainPerSec;
export const GOD_ACTION_ENERGY_COST = godCfg.godMode.actionEnergyCost;
export const GOD_ACTIVATION_DURATION = godCfg.godMode.activationDuration;
export const GOD_MANUAL_RETURN_DELAY = godCfg.godMode.manualReturnDelay;
export const GOD_MOVE_SPEED_MULT = godCfg.godMode.moveSpeedMult;
export const GOD_INCOMING_KB_MULT = godCfg.godMode.incomingKbMult;
export const GOD_BLAST_KNOCKBACK = godCfg.godMode.blastKnockback;
export const GOD_BLAST_HITSTUN = godCfg.godMode.blastHitstun;
export const GOD_RESPAWN_MIN_DIST = godCfg.godMode.respawnMinDist;
export const GOD_RESPAWN_MAX_DIST = godCfg.godMode.respawnMaxDist;
export const GOD_RESPAWN_EDGE_MARGIN = godCfg.godMode.respawnEdgeMargin;

// Economy & upgrades
export const ECONOMY_CONFIG: EconomyConfig = economyCfg;

// Visuals & camera
export const PALETTE = visualsCfg.palette;
export const CAMERA_CONFIG = visualsCfg.camera;
export const SCENE_CONFIG = {
  ...visualsCfg.scene,
  rimSegmentGap: degToRad(visualsCfg.scene.rimSegmentGapDeg),
} as const;
