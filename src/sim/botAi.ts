import { ABILITY_SPECS, AI_CONFIG, ARENA_RADIUS, SIM_DT } from '../config';
import type { AbilityType, ControlCommand, FighterState } from '../types';

function randomRange(min: number, max: number): number {
  return min + Math.random() * Math.max(0, max - min);
}

export class BotAI {
  private strafeDir: number;
  private strafeTimer: number;
  private attackDelayTimer: number;
  private reactedEnemyAttackSeq = -1;
  private preferredRange: number;
  private consecutiveJabs = 0;

  constructor(seedOffset = 0) {
    this.strafeDir = seedOffset % 2 === 0 ? 1 : -1;
    this.strafeTimer = randomRange(AI_CONFIG.timers.strafeMin, AI_CONFIG.timers.strafeMax);
    this.attackDelayTimer = randomRange(
      AI_CONFIG.timers.initAttackDelayMin,
      AI_CONFIG.timers.initAttackDelayMax,
    );
    this.preferredRange = randomRange(
      AI_CONFIG.offense.preferredRangeMin,
      AI_CONFIG.offense.preferredRangeMax,
    );
  }

  reset(): void {
    this.strafeDir = Math.random() < 0.5 ? 1 : -1;
    this.strafeTimer = randomRange(AI_CONFIG.timers.strafeMin, AI_CONFIG.timers.strafeMax);
    this.attackDelayTimer = randomRange(
      AI_CONFIG.timers.initAttackDelayMin,
      AI_CONFIG.timers.initAttackDelayMax,
    );
    this.reactedEnemyAttackSeq = -1;
    this.preferredRange = randomRange(
      AI_CONFIG.offense.preferredRangeMin,
      AI_CONFIG.offense.preferredRangeMax,
    );
    this.consecutiveJabs = 0;
  }

  private getNextJabChance(): number {
    const chances = AI_CONFIG.repeatJabChances;
    const idx = Math.min(this.consecutiveJabs, chances.length - 1);
    return chances[idx];
  }

  decide(self: FighterState, enemy: FighterState, allowAbilities = true): ControlCommand {
    this.strafeTimer -= SIM_DT;
    if (this.strafeTimer <= 0) {
      this.strafeDir *= -1;
      this.strafeTimer = randomRange(AI_CONFIG.timers.strafeMin, AI_CONFIG.timers.strafeMax);
    }

    if (this.attackDelayTimer > 0) {
      this.attackDelayTimer = Math.max(0, this.attackDelayTimer - SIM_DT);
    }

    const toEnemyX = enemy.x - self.x;
    const toEnemyY = enemy.y - self.y;
    const enemyDist = Math.max(0.001, Math.hypot(toEnemyX, toEnemyY));
    const dirToEnemyX = toEnemyX / enemyDist;
    const dirToEnemyY = toEnemyY / enemyDist;
    const lookAngle = Math.atan2(toEnemyY, toEnemyX);

    if (self.dropTimer > 0) {
      return { moveX: 0, moveY: 0, lookAngle, ability: null };
    }

    const effectiveAllowAbilities = allowAbilities && enemy.dropTimer <= 0;

    const myCenterDist = Math.hypot(self.x, self.y);
    const enemyCenterDist = Math.hypot(enemy.x, enemy.y);
    const distToEdge = ARENA_RADIUS - myCenterDist;

    let moveX = 0;
    let moveY = 0;
    let ability: AbilityType | null = null;

    const enemyWindingUp =
      (enemy.action === 'jab' || enemy.action === 'push') &&
      enemy.actionPhase === 'windup';
    const enemyWindupLeft =
      enemyWindingUp && (enemy.action === 'jab' || enemy.action === 'push')
        ? ABILITY_SPECS[enemy.action].windup - enemy.actionElapsed
        : Infinity;
    const blockReady = self.cooldowns.block <= 0;
    const blockWindow = ABILITY_SPECS.block.active * AI_CONFIG.defense.blockWindowRatio;
    const inBlockRange = enemyDist < AI_CONFIG.defense.blockRange;

    const shouldBaitBlock =
      effectiveAllowAbilities &&
      enemyWindingUp &&
      inBlockRange &&
      blockReady &&
      self.hitstun <= 0;

    let reactiveBlockOrDash: AbilityType | null = null;
    if (
      effectiveAllowAbilities &&
      enemyWindingUp &&
      enemyWindupLeft <= blockWindow &&
      inBlockRange &&
      self.action === null &&
      self.hitstun <= 0 &&
      enemy.attackSeq !== this.reactedEnemyAttackSeq
    ) {
      this.reactedEnemyAttackSeq = enemy.attackSeq;
      const reactionChance =
        distToEdge < AI_CONFIG.edge.highReactionDist || enemy.action === 'push'
          ? AI_CONFIG.defense.reactionChanceEdgeOrPush
          : AI_CONFIG.defense.reactionChanceNormal;
      if (Math.random() < reactionChance) {
        if (blockReady) {
          reactiveBlockOrDash = 'block';
        } else if (self.cooldowns.dash <= 0) {
          reactiveBlockOrDash = 'dash';
        }
      }
    }

    // Priority 1: Edge instinct — still blocks incoming strikes
    if (distToEdge < AI_CONFIG.edge.instinctDist && myCenterDist > 0.001) {
      const toCenterX = -self.x / myCenterDist;
      const toCenterY = -self.y / myCenterDist;

      const tangentX = -toCenterY * this.strafeDir;
      const tangentY = toCenterX * this.strafeDir;
      const enemyBlocksCenter =
        enemyDist < 72 && dirToEnemyX * toCenterX + dirToEnemyY * toCenterY > 0.4;

      if (enemyBlocksCenter) {
        moveX = toCenterX * 0.72 + tangentX * 0.69;
        moveY = toCenterY * 0.72 + tangentY * 0.69;
      } else {
        moveX = toCenterX * 0.88 + tangentX * 0.28;
        moveY = toCenterY * 0.88 + tangentY * 0.28;
      }

      if (reactiveBlockOrDash === 'block') {
        ability = 'block';
        this.consecutiveJabs = 0;
      } else if (
        effectiveAllowAbilities &&
        distToEdge < AI_CONFIG.edge.emergencyDashDist &&
        self.cooldowns.dash <= 0 &&
        self.action === null
      ) {
        ability = 'dash';
        this.consecutiveJabs = 0;
      }

      return { moveX, moveY, lookAngle, ability };
    }

    // Priority 2: Reaction to enemy attack windup
    if (reactiveBlockOrDash === 'block') {
      ability = 'block';
      this.consecutiveJabs = 0;
    } else if (reactiveBlockOrDash === 'dash') {
      ability = 'dash';
      this.consecutiveJabs = 0;
      moveX = -dirToEnemyY * this.strafeDir;
      moveY = dirToEnemyX * this.strafeDir;
      return { moveX, moveY, lookAngle, ability };
    }

    // Priority 3: Positioning & Strafe (close in immediately to punish stunned enemy)
    const perpX = -dirToEnemyY * this.strafeDir;
    const perpY = dirToEnemyX * this.strafeDir;
    const enemyStunned = enemy.hitstun > AI_CONFIG.offense.enemyStunnedThreshold;

    const readyToAttack =
      enemyStunned || self.cooldowns.jab <= 0 || self.cooldowns.push <= 0;
    const targetDist = enemyStunned
      ? AI_CONFIG.offense.stunnedTargetDist
      : readyToAttack
        ? AI_CONFIG.offense.readyTargetDist
        : this.preferredRange;

    if (enemyDist > targetDist + 10) {
      moveX = dirToEnemyX * (enemyStunned ? 0.98 : 0.88) + perpX * (enemyStunned ? 0.12 : 0.35);
      moveY = dirToEnemyY * (enemyStunned ? 0.98 : 0.88) + perpY * (enemyStunned ? 0.12 : 0.35);
    } else if (enemyDist < targetDist - 14) {
      moveX = -dirToEnemyX * 0.55 + perpX * 0.80;
      moveY = -dirToEnemyY * 0.55 + perpY * 0.80;
    } else {
      moveX = perpX * 0.85 + dirToEnemyX * 0.15;
      moveY = perpY * 0.85 + dirToEnemyY * 0.15;
    }

    // Priority 4: Attack decision when in strike range
    const waitingToParry =
      shouldBaitBlock && enemy.attackSeq !== this.reactedEnemyAttackSeq;

    if (
      effectiveAllowAbilities &&
      ability === null &&
      !waitingToParry &&
      enemyDist < AI_CONFIG.offense.strikeRange &&
      self.action === null &&
      self.hitstun <= 0 &&
      (enemyStunned || this.attackDelayTimer <= 0)
    ) {
      const enemyBlocking =
        enemy.action === 'block' && enemy.actionPhase === 'active';

      if (!enemyBlocking) {
        const enemyCloserToEdge =
          enemyCenterDist > myCenterDist + AI_CONFIG.offense.pushEnemyEdgeMargin ||
          enemyCenterDist > AI_CONFIG.offense.pushEnemyCenterDist;
        const nextDelay = () =>
          randomRange(AI_CONFIG.timers.attackDelayMin, AI_CONFIG.timers.attackDelayMax);

        if ((enemyStunned || enemyCloserToEdge) && self.cooldowns.push <= 0) {
          ability = 'push';
          this.consecutiveJabs = 0;
          this.attackDelayTimer = nextDelay();
        } else if (self.cooldowns.jab <= 0) {
          if (Math.random() < this.getNextJabChance()) {
            ability = 'jab';
            this.consecutiveJabs += 1;
            this.attackDelayTimer = nextDelay();
          } else {
            // Break jab-trade loop: mix in push, lateral dash, or a brief footsies reset
            this.consecutiveJabs = 0;
            if (self.cooldowns.push <= 0) {
              ability = 'push';
              this.attackDelayTimer = 0.1 + Math.random() * 0.14;
            } else if (
              self.cooldowns.dash <= 0 &&
              Math.random() < AI_CONFIG.offense.breakLoopDashChance
            ) {
              ability = 'dash';
              moveX = -dirToEnemyX * 0.45 + perpX * 0.89;
              moveY = -dirToEnemyY * 0.45 + perpY * 0.89;
              this.attackDelayTimer = 0.2 + Math.random() * 0.15;
            } else {
              this.strafeDir *= -1;
              this.attackDelayTimer = randomRange(
                AI_CONFIG.timers.footsiesResetMin,
                AI_CONFIG.timers.footsiesResetMax,
              );
            }
          }
        } else if (self.cooldowns.push <= 0) {
          ability = 'push';
          this.consecutiveJabs = 0;
          this.attackDelayTimer = nextDelay();
        }
      }
    }

    return { moveX, moveY, lookAngle, ability };
  }
}
