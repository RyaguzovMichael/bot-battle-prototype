import type {
  AbilitySpec,
  AbilityType,
  ControlCommand,
  FighterId,
  FighterState,
  SimEvent,
  SimState,
} from '../../types';

export type LeafSlotKind = 'condition' | 'action' | 'modifier' | 'movement';
export type SlotKind = LeafSlotKind | 'cell';
export type ConditionLogic = 'AND' | 'OR';
export type ActionOutcome = 'success' | 'failed';

export const ChipId = {
  MoveDefault: 'move_default',
  MoveBrawler: 'move_brawler',
  MoveSumo: 'move_sumo',
  CondNearEdge: 'cond_near_edge',
  CondEnemyNearEdge: 'cond_enemy_near_edge',
  CondEnemyWindup: 'cond_enemy_windup',
  CondEnemyStunned: 'cond_enemy_stunned',
  CondEnemyInRange: 'cond_enemy_in_range',
  CondEnemyNotBlocking: 'cond_enemy_not_blocking',
  CondEnemyFar: 'cond_enemy_far',
  CondLowHp: 'cond_low_hp',
  CondEnemyLowHp: 'cond_enemy_low_hp',
  CondAlways: 'cond_always',
  CondPrevCellOnCooldown: 'cond_prev_cell_on_cooldown',
  CondGodReady: 'cond_god_ready',
  ActDash: 'act_dash',
  ActBlock: 'act_block',
  ActPush: 'act_push',
  ActJab: 'act_jab',
  ActQuickJab: 'act_quick_jab',
  ActHeavySmash: 'act_heavy_smash',
  ActGodMode: 'act_god_mode',
  ModEnergySiphon: 'mod_energy_siphon',
  ModHeavyImpact: 'mod_heavy_impact',
  ModOverclock: 'mod_overclock',
  ModExtendedReach: 'mod_extended_reach',
  ModNanoPatch: 'mod_nano_patch',
  ModShockCapacitor: 'mod_shock_capacitor',
  ModGodResonance: 'mod_god_resonance',
} as const;

export type KnownChipId = (typeof ChipId)[keyof typeof ChipId];

export const AchievementId = {
  FirstGodModeUsed: 'first_god_mode_used',
  JabHits15: 'jab_hits_15',
  PushHits10: 'push_hits_10',
  RingOuts3: 'ring_outs_3',
  Dashes12: 'dashes_12',
  KoKills3: 'ko_kills_3',
  LowHpWin1: 'low_hp_win_1',
  EnemyKills8: 'enemy_kills_8',
  RingOuts8: 'ring_outs_8',
  SlotUpgraded1: 'slot_upgraded_1',
  GodModeActivations5: 'god_mode_activations_5',
  Parries15: 'parries_15',
  BrainCells5: 'brain_cells_5',
  EnemyKills25: 'enemy_kills_25',
  StunHits15: 'stun_hits_15',
  BrainCells6: 'brain_cells_6',
  GodModeKills50: 'god_mode_kills_50',
  GodModeActivations10: 'god_mode_activations_10',
  ReachTier5: 'reach_tier_5',
  ReachTier10: 'reach_tier_10',
  ReachTier15: 'reach_tier_15',
} as const;

export type KnownAchievementId = (typeof AchievementId)[keyof typeof AchievementId];

/** Read-only snapshot of a brain cell's runtime state for inter-cell conditions and HUD */
export interface CellRuntimeSnapshot {
  readonly cellId: string;
  readonly cooldownRemaining: number;
  readonly cooldownTotal: number;
  readonly consecutiveTriggers: number;
  readonly lastTriggerTime: number;
  /** Per-socket condition truth on the latest tick, independent of cooldown or cell priority */
  readonly conditionSocketReady: readonly boolean[];
}

/** Read-only snapshot of the battle scene passed to chip delegates on each tick */
export interface BrainSceneContext {
  readonly tick: number;
  readonly simTime: number;
  readonly self: FighterState;
  readonly enemy: FighterState;
  readonly arenaRadius: number;
  readonly enemyDist: number;
  readonly dirToEnemyX: number;
  readonly dirToEnemyY: number;
  readonly lookAngle: number;
  readonly myCenterDist: number;
  readonly enemyCenterDist: number;
  readonly distToEdge: number;
  readonly energy: number;
  readonly godMode: boolean;
  readonly allowAbilities: boolean;
  readonly cellsRuntime: readonly CellRuntimeSnapshot[];
}

/** Mutable per-slot/per-cell runtime state reset at the start of every round */
export interface ChipRuntimeContext {
  readonly slotId: string;
  readonly cellIndex: number; // -1 for movement slot, 0..N-1 for brain cells
  cooldownRemaining: number;
  cooldownTotal: number;
  consecutiveTriggers: number;
  lastTriggerTime: number;
  rerollCooldown: number;
  localState: Record<string, number>;
}

/**
 * Target slot context passed to `chip.canEquip(slotCtx)`.
 * Exposes only chip IDs in the target slot and its linked slots within the same cell.
 */
export interface BrainSlotContext {
  readonly slotKind: LeafSlotKind;
  readonly slotGrade: number;
  readonly cellIndex: number | null; // null for movement slot
  readonly currentChipIds: readonly string[];
  readonly linkedChipIds: {
    readonly condition?: readonly string[];
    readonly action?: readonly string[];
    readonly modifier?: readonly string[];
  };
}

export interface ActionExecutionResult {
  ability: AbilityType | null;
  activateGodMode?: boolean;
  moveOverride?: { x: number; y: number };
  godBlastKbMult?: number;
  godPassiveDrainMult?: number;
}

export interface ActionOutcomeContext {
  state: SimState;
  actor: FighterState;
  opponent: FighterState;
  ability: AbilityType;
  outcome: ActionOutcome;
  events: SimEvent[];
}

export interface BaseChipDefinition {
  readonly id: string;
  readonly baseChipId?: string;
  readonly upgradeTargetId?: string;
  readonly kind: LeafSlotKind;
  readonly grade: number;
  readonly cooldownCost: number;
  canEquip: (slotCtx: BrainSlotContext) => boolean;
}

export interface ConditionChip extends BaseChipDefinition {
  readonly kind: 'condition';
  /** Base trigger probability (0..1) rolled independently for this condition chip */
  readonly baseChance: number;
  readonly rerollCooldown: number;
  evaluate: (scene: BrainSceneContext, chipCtx: ChipRuntimeContext) => boolean;
}

export interface ActionChip extends BaseChipDefinition {
  readonly kind: 'action';
  readonly ability: AbilityType | null;
  canExecute: (scene: BrainSceneContext, chipCtx: ChipRuntimeContext) => boolean;
  execute: (scene: BrainSceneContext, chipCtx: ChipRuntimeContext) => ActionExecutionResult;
  modifyAbilitySpec?: (spec: AbilitySpec, ability: AbilityType) => AbilitySpec;
}

export interface ModifierChip extends BaseChipDefinition {
  readonly kind: 'modifier';
  /** Optional multiplier applied to the brain cell's total cooldown (e.g. 0.90 = -10% CD) */
  readonly cooldownMult?: number;
  modifyExecution?: (
    scene: BrainSceneContext,
    chipCtx: ChipRuntimeContext,
    result: ActionExecutionResult,
  ) => ActionExecutionResult;
  modifyAbilitySpec?: (spec: AbilitySpec, ability: AbilityType) => AbilitySpec;
  onActionOutcome?: (ctx: ActionOutcomeContext) => void;
}

export interface MovementChip extends BaseChipDefinition {
  readonly kind: 'movement';
  readonly speedMultiplier?: number;
  reset?: (chipCtx: ChipRuntimeContext) => void;
  computeMove: (
    scene: BrainSceneContext,
    chipCtx: ChipRuntimeContext,
  ) => { moveX: number; moveY: number };
}

export type ChipDefinition = ConditionChip | ActionChip | ModifierChip | MovementChip;

export interface BaseSlotConfig {
  id: string;
  kind: SlotKind;
  grade: number;
}

export interface ChipSlotConfig extends BaseSlotConfig {
  kind: LeafSlotKind;
  chipIds: (string | null)[];
  /** Per-socket grade (same length as chipIds). Defaults to `grade` when absent in legacy configs. */
  socketGrades?: number[];
  operator?: ConditionLogic;
}

export interface BrainCellConfig extends BaseSlotConfig {
  kind: 'cell';
  conditionSlot: ChipSlotConfig;
  actionSlot: ChipSlotConfig;
  modifierSlot: ChipSlotConfig;
  baseChance: number;
}

export interface BrainLoadout {
  movementSlot: ChipSlotConfig;
  cells: BrainCellConfig[];
}

export interface PlayerStats {
  godModeActivations: number;
  godModeKills: number;
  totalKills: number;
  ringOuts: number;
  koKills: number;
  jabHits: number;
  pushHits: number;
  stunHits: number;
  parries: number;
  dashes: number;
  lowHpWins: number;
  slotsUpgraded: number;
  chipsBought: number;
  roundWins: number;
  roundLosses: number;
}

export type OnboardingBannerId =
  | 'chips_intro'
  | 'multi_sockets'
  | 'cell_reorder'
  | 'slot_upgrades'
  | 'chip_upgrades'
  | 'movement'
  | 'cell_expansion';

export interface OnboardingState {
  brainUnlocked: boolean;
  speedControlUnlocked: boolean;
  firstChipEquipped: boolean;
  creditsUnlocked: boolean;
  shopUnlocked: boolean;
  achievementsUnlocked: boolean;
  multiSocketsUnlocked: boolean;
  cellReorderUnlocked: boolean;
  firstG1GrantedFree: boolean;
  slotUpgradesUnlocked: boolean;
  chipUpgradesUnlocked: boolean;
  movementUnlocked: boolean;
  cellExpansionUnlocked: boolean;
  enemyInspectUnlocked: boolean;
  ladderPanelUnlocked: boolean;
  brainAttentionPending: boolean;
  inventoryAttentionPending: boolean;
  shopAttentionPending: boolean;
  ladderAttentionPending: boolean;
  newInventoryChipIds: string[];
  newShopChipIds: string[];
  pendingBanners: OnboardingBannerId[];
  dismissedBanners: OnboardingBannerId[];
}

export interface EnemyLadderState {
  stepIndex: number;
  highestStepIndex: number;
  botVariantIndex: number;
  variantPool: number[];
  recentResults: ('W' | 'L')[];
}

export interface PlayerState {
  energy: number;
  credits: number;
  brain: BrainLoadout;
  inventory: Record<string, number>;
  unlockedChipIds: string[];
  completedAchievements: string[];
  stats: PlayerStats;
  onboarding: OnboardingState;
  enemyLadder: EnemyLadderState;
  [key: string]: unknown;
}

export type SlotAddress =
  | { kind: 'movement'; socketIndex?: number }
  | {
      kind: 'condition' | 'action' | 'modifier';
      cellIndex: number;
      socketIndex?: number;
    };

export interface BrainCellTriggerInfo {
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
}

export interface BrainSimContextInput {
  energy?: number;
  godMode?: boolean;
}

export interface BotController {
  decide(
    self: FighterState,
    enemy: FighterState,
    allowAbilities?: boolean,
    outEvents?: SimEvent[],
    simContext?: BrainSimContextInput,
  ): ControlCommand;
  reset(): void;
}
