import { ARENA_RADIUS, SIM_DT } from '../../config';
import type { ControlCommand, FighterId, FighterState, SimEvent } from '../../types';
import { CHIP_REGISTRY } from './chips';
import { BrainCellRunner, MovementSlotRunner } from './slots';
import type {
  BotController,
  BrainCellTriggerInfo,
  BrainLoadout,
  BrainSceneContext,
  BrainSimContextInput,
  CellRuntimeSnapshot,
  ChipDefinition,
  ChipRuntimeContext,
} from './types';

/** Relative decay multipliers applied on consecutive triggers of the same cell:
 * for baseChance = 0.80 -> 0.80, 0.50, 0.25, 0.10. */
export const CELL_CHANCE_DECAY_FACTORS: readonly number[] = [1.0, 0.625, 0.3125, 0.125];

/** Seconds of inactivity after which a cell's consecutive-trigger fatigue resets to 0. */
export const CELL_FATIGUE_RESET_SEC = 1.8;

export function computeEffectiveCellChance(
  baseChance: number,
  consecutiveTriggers: number,
): number {
  if (baseChance >= 1) return 1;
  if (baseChance <= 0) return 0;
  const idx = Math.min(
    Math.max(0, Math.floor(consecutiveTriggers)),
    CELL_CHANCE_DECAY_FACTORS.length - 1,
  );
  return Math.max(
    0,
    Math.min(1, baseChance * CELL_CHANCE_DECAY_FACTORS[idx]),
  );
}

export interface BrainEngineOptions {
  fighterId?: FighterId;
  registry?: Record<string, ChipDefinition>;
  rng?: () => number;
  onTrigger?: (info: BrainCellTriggerInfo) => void;
}

function createRuntimeContext(slotId: string, cellIndex: number): ChipRuntimeContext {
  return {
    slotId,
    cellIndex,
    cooldownRemaining: 0,
    cooldownTotal: 0,
    consecutiveTriggers: 0,
    lastTriggerTime: -Infinity,
    rerollCooldown: 0,
    localState: {},
  };
}

export class BrainEngine implements BotController {
  private readonly fighterId: FighterId;
  private readonly registry: Record<string, ChipDefinition>;
  private readonly rng: () => number;
  private readonly onTrigger?: (info: BrainCellTriggerInfo) => void;

  private movementRunner!: MovementSlotRunner;
  private movementCtx!: ChipRuntimeContext;
  private cellRunners: BrainCellRunner[] = [];
  private cellCtxs: ChipRuntimeContext[] = [];
  private cellConditionReady: boolean[][] = [];

  private tick = 0;
  private simTime = 0;

  constructor(loadout: BrainLoadout, options: BrainEngineOptions = {}) {
    this.fighterId = options.fighterId ?? 'blue';
    this.registry = options.registry ?? CHIP_REGISTRY;
    this.rng = options.rng ?? Math.random;
    this.onTrigger = options.onTrigger;
    this.setLoadout(loadout);
  }

  setLoadout(loadout: BrainLoadout, options?: { preserveCooldowns?: boolean }): void {
    const preserve = options?.preserveCooldowns === true && this.cellCtxs.length > 0;
    const prevByCellId = new Map<string, ChipRuntimeContext>();
    const prevMoveLocalState =
      preserve && this.movementCtx ? { ...this.movementCtx.localState } : null;
    if (preserve) {
      for (const ctx of this.cellCtxs) {
        prevByCellId.set(ctx.slotId, ctx);
      }
    }

    this.movementRunner = new MovementSlotRunner(loadout.movementSlot, this.registry);
    this.movementCtx = createRuntimeContext(loadout.movementSlot.id, -1);
    this.cellRunners = loadout.cells.map(
      (cell, idx) => new BrainCellRunner(cell, idx, this.registry),
    );
    this.cellCtxs = loadout.cells.map((cell, idx) =>
      createRuntimeContext(cell.id, idx),
    );
    this.cellConditionReady = this.cellRunners.map((runner) =>
      new Array<boolean>(runner.getConditionSocketCount()).fill(false),
    );

    if (preserve) {
      if (prevMoveLocalState) {
        this.movementCtx.localState = prevMoveLocalState;
      } else {
        this.movementRunner.reset(this.movementCtx);
      }
      for (const ctx of this.cellCtxs) {
        const prev = prevByCellId.get(ctx.slotId);
        if (prev) {
          ctx.cooldownRemaining = prev.cooldownRemaining;
          ctx.cooldownTotal = prev.cooldownTotal;
          ctx.consecutiveTriggers = prev.consecutiveTriggers;
          ctx.lastTriggerTime = prev.lastTriggerTime;
          ctx.rerollCooldown = prev.rerollCooldown;
        }
      }
      return;
    }

    this.reset();
  }

  reset(): void {
    this.tick = 0;
    this.simTime = 0;
    this.movementCtx.cooldownRemaining = 0;
    this.movementCtx.cooldownTotal = 0;
    this.movementCtx.consecutiveTriggers = 0;
    this.movementCtx.lastTriggerTime = -Infinity;
    this.movementCtx.rerollCooldown = 0;
    this.movementRunner.reset(this.movementCtx);

    for (const ctx of this.cellCtxs) {
      ctx.cooldownRemaining = 0;
      ctx.cooldownTotal = 0;
      ctx.consecutiveTriggers = 0;
      ctx.lastTriggerTime = -Infinity;
      ctx.rerollCooldown = 0;
      ctx.localState = {};
    }
    this.cellConditionReady = this.cellRunners.map((runner) =>
      new Array<boolean>(runner.getConditionSocketCount()).fill(false),
    );
  }

  getCellRuntimes(): readonly CellRuntimeSnapshot[] {
    return this.cellCtxs.map((ctx, idx) => ({
      cellId: ctx.slotId,
      cooldownRemaining: ctx.cooldownRemaining,
      cooldownTotal: ctx.cooldownTotal,
      consecutiveTriggers: ctx.consecutiveTriggers,
      lastTriggerTime: ctx.lastTriggerTime,
      conditionSocketReady: this.cellConditionReady[idx] ?? [],
    }));
  }

  private tickCellTimers(): void {
    for (const ctx of this.cellCtxs) {
      if (ctx.cooldownRemaining > 0) {
        const next = ctx.cooldownRemaining - SIM_DT;
        if (next <= 1e-6) {
          ctx.cooldownRemaining = 0;
          ctx.cooldownTotal = 0;
        } else {
          ctx.cooldownRemaining = next;
        }
      }
      if (ctx.rerollCooldown > 0) {
        const next = ctx.rerollCooldown - SIM_DT;
        ctx.rerollCooldown = next <= 1e-6 ? 0 : next;
      }
    }
  }

  decide(
    self: FighterState,
    enemy: FighterState,
    allowAbilities = true,
    outEvents?: SimEvent[],
    simContext?: BrainSimContextInput,
  ): ControlCommand {
    this.tick += 1;
    this.simTime += SIM_DT;
    this.tickCellTimers();

    const toEnemyX = enemy.x - self.x;
    const toEnemyY = enemy.y - self.y;
    const enemyDist = Math.max(0.001, Math.hypot(toEnemyX, toEnemyY));
    const dirToEnemyX = toEnemyX / enemyDist;
    const dirToEnemyY = toEnemyY / enemyDist;
    const lookAngle = Math.atan2(toEnemyY, toEnemyX);
    const myCenterDist = Math.hypot(self.x, self.y);
    const enemyCenterDist = Math.hypot(enemy.x, enemy.y);
    const distToEdge = ARENA_RADIUS - myCenterDist;

    const cellsRuntime = this.getCellRuntimes();
    const scene: BrainSceneContext = {
      tick: this.tick,
      simTime: this.simTime,
      self,
      enemy,
      arenaRadius: ARENA_RADIUS,
      enemyDist,
      dirToEnemyX,
      dirToEnemyY,
      lookAngle,
      myCenterDist,
      enemyCenterDist,
      distToEdge,
      energy: simContext?.energy ?? 0,
      godMode: simContext?.godMode ?? self.godMode,
      allowAbilities: allowAbilities && self.dropTimer <= 0 && enemy.dropTimer <= 0,
      cellsRuntime,
    };

    const baseMove = this.movementRunner.computeMove(scene, this.movementCtx);
    const moveSpeedMult = this.movementRunner.getSpeedMultiplier();
    let moveX = baseMove.moveX;
    let moveY = baseMove.moveY;

    // Evaluate all condition chips' intrinsic readiness independently of cooldowns, rerolls, and cell order
    for (let i = 0; i < this.cellRunners.length; i++) {
      this.cellConditionReady[i] = scene.allowAbilities
        ? this.cellRunners[i].evaluateConditionSockets(scene, this.cellCtxs[i])
        : new Array<boolean>(this.cellRunners[i].getConditionSocketCount()).fill(false);
    }

    if (!scene.allowAbilities) {
      return { moveX, moveY, lookAngle, ability: null, moveSpeedMult };
    }

    // Evaluate cells strictly top-to-bottom by priority
    for (let i = 0; i < this.cellRunners.length; i++) {
      const cell = this.cellRunners[i];
      const ctx = this.cellCtxs[i];

      if (!cell.isConfigured()) continue;
      if (ctx.cooldownRemaining > 0 || ctx.rerollCooldown > 0) continue;
      if (!cell.canExecute(scene, ctx)) continue;

      if (
        ctx.consecutiveTriggers > 0 &&
        this.simTime - ctx.lastTriggerTime >= CELL_FATIGUE_RESET_SEC
      ) {
        ctx.consecutiveTriggers = 0;
      }

      const roll = cell.rollConditionTrigger(
        scene,
        ctx,
        (chipBaseChance) =>
          computeEffectiveCellChance(chipBaseChance, ctx.consecutiveTriggers),
        this.rng,
      );
      if (!roll.matched) continue;
      if (!roll.triggered) {
        ctx.rerollCooldown = cell.getRerollCooldown();
        continue;
      }
      const effectiveChance = roll.effectiveChance;

      const executed = cell.execute(scene, ctx);
      if (!executed) continue;

      // Put the whole brain cell on cooldown equal to the sum of all its chips' cooldown costs
      ctx.cooldownRemaining = executed.cellCooldown;
      ctx.cooldownTotal = executed.cellCooldown;
      ctx.consecutiveTriggers += 1;
      ctx.lastTriggerTime = this.simTime;

      // Reset fatigue on all other cells when a different cell triggers
      for (let j = 0; j < this.cellCtxs.length; j++) {
        if (j !== i) {
          this.cellCtxs[j].consecutiveTriggers = 0;
        }
      }

      if (executed.result.moveOverride) {
        moveX = executed.result.moveOverride.x;
        moveY = executed.result.moveOverride.y;
      }

      const triggerInfo: BrainCellTriggerInfo = {
        fighter: self.id ?? this.fighterId,
        cellId: cell.id,
        cellIndex: i,
        conditionChipIds: executed.conditionChipIds,
        actionChipId: executed.actionChipId,
        modifierChipIds: executed.modifierChipIds,
        ability: executed.result.ability,
        activateGodMode: executed.result.activateGodMode,
        cellCooldown: executed.cellCooldown,
        effectiveChance,
        consecutiveTriggers: ctx.consecutiveTriggers,
      };

      if (outEvents) {
        outEvents.push({
          type: 'brain_cell_triggered',
          ...triggerInfo,
        });
      }
      this.onTrigger?.(triggerInfo);

      return {
        moveX,
        moveY,
        lookAngle,
        ability: executed.result.ability,
        activateGodMode: executed.result.activateGodMode,
        actionChipId: executed.actionChipId,
        actionModifierIds: executed.modifierChipIds,
        moveSpeedMult,
        godBlastKbMult: executed.result.godBlastKbMult,
        godPassiveDrainMult: executed.result.godPassiveDrainMult,
      };
    }

    return { moveX, moveY, lookAngle, ability: null, moveSpeedMult };
  }
}
