import {
  ABILITY_SPECS,
  ARENA_RADIUS,
  AbilityType,
  ControlCommand,
  FighterState,
  SIM_DT,
} from './types';

const REPEAT_JAB_CHANCES = [1.0, 0.5, 0.2, 0.0] as const;

export class BotAI {
  private strafeDir: number;
  private strafeTimer: number;
  private attackDelayTimer: number;
  private reactedEnemyAttackSeq = -1;
  private preferredRange: number;
  private consecutiveJabs = 0;

  constructor(seedOffset = 0) {
    this.strafeDir = seedOffset % 2 === 0 ? 1 : -1;
    this.strafeTimer = 0.7 + Math.random() * 0.7;
    this.attackDelayTimer = 0.05 + Math.random() * 0.13;
    this.preferredRange = 68 + Math.random() * 14;
  }

  reset(): void {
    this.strafeDir = Math.random() < 0.5 ? 1 : -1;
    this.strafeTimer = 0.6 + Math.random() * 0.8;
    this.attackDelayTimer = 0.05 + Math.random() * 0.13;
    this.reactedEnemyAttackSeq = -1;
    this.preferredRange = 68 + Math.random() * 14;
    this.consecutiveJabs = 0;
  }

  private getNextJabChance(): number {
    const idx = Math.min(this.consecutiveJabs, REPEAT_JAB_CHANCES.length - 1);
    return REPEAT_JAB_CHANCES[idx];
  }

  decide(self: FighterState, enemy: FighterState, allowAbilities = true): ControlCommand {
    this.strafeTimer -= SIM_DT;
    if (this.strafeTimer <= 0) {
      this.strafeDir *= -1;
      this.strafeTimer = 0.6 + Math.random() * 0.8;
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
    const blockWindow = ABILITY_SPECS.block.active * 0.85; // 0.17s — fires right before impact
    const inBlockRange = enemyDist < 88;

    // Decide once per enemy swing whether we intend to bait & block it (85% normal, 92% near edge or vs push)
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
        distToEdge < 55 || enemy.action === 'push' ? 0.92 : 0.85;
      if (Math.random() < reactionChance) {
        if (blockReady) {
          reactiveBlockOrDash = 'block';
        } else if (self.cooldowns.dash <= 0) {
          reactiveBlockOrDash = 'dash';
        }
      }
    }

    // Priority 1: Edge instinct (< 45px from arena rim) — still blocks incoming strikes!
    if (distToEdge < 45 && myCenterDist > 0.001) {
      const toCenterX = -self.x / myCenterDist;
      const toCenterY = -self.y / myCenterDist;

      // Arc around enemy if enemy blocks the direct path to center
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
        distToEdge < 26 &&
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
    const enemyStunned = enemy.hitstun > 0.25;

    const readyToAttack =
      enemyStunned || self.cooldowns.jab <= 0 || self.cooldowns.push <= 0;
    const targetDist = enemyStunned ? 48 : readyToAttack ? 56 : this.preferredRange;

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

    // Priority 4: Attack decision when in strike range (< 64px)
    // Hold attack while waiting to parry an incoming windup with ready block
    const waitingToParry =
      shouldBaitBlock && enemy.attackSeq !== this.reactedEnemyAttackSeq;

    if (
      effectiveAllowAbilities &&
      ability === null &&
      !waitingToParry &&
      enemyDist < 64 &&
      self.action === null &&
      self.hitstun <= 0 &&
      (enemyStunned || this.attackDelayTimer <= 0)
    ) {
      const enemyBlocking =
        enemy.action === 'block' && enemy.actionPhase === 'active';

      if (!enemyBlocking) {
        const enemyCloserToEdge =
          enemyCenterDist > myCenterDist + 10 || enemyCenterDist > 135;

        if ((enemyStunned || enemyCloserToEdge) && self.cooldowns.push <= 0) {
          ability = 'push';
          this.consecutiveJabs = 0;
          this.attackDelayTimer = 0.08 + Math.random() * 0.14;
        } else if (self.cooldowns.jab <= 0) {
          if (Math.random() < this.getNextJabChance()) {
            ability = 'jab';
            this.consecutiveJabs += 1;
            this.attackDelayTimer = 0.08 + Math.random() * 0.14;
          } else {
            // Break jab-trade loop: mix in push, lateral dash, or a brief footsies reset
            this.consecutiveJabs = 0;
            if (self.cooldowns.push <= 0) {
              ability = 'push';
              this.attackDelayTimer = 0.1 + Math.random() * 0.14;
            } else if (self.cooldowns.dash <= 0 && Math.random() < 0.45) {
              ability = 'dash';
              moveX = -dirToEnemyX * 0.45 + perpX * 0.89;
              moveY = -dirToEnemyY * 0.45 + perpY * 0.89;
              this.attackDelayTimer = 0.2 + Math.random() * 0.15;
            } else {
              this.strafeDir *= -1;
              this.attackDelayTimer = 0.4 + Math.random() * 0.25;
            }
          }
        } else if (self.cooldowns.push <= 0) {
          ability = 'push';
          this.consecutiveJabs = 0;
          this.attackDelayTimer = 0.08 + Math.random() * 0.14;
        }
      }
    }

    return { moveX, moveY, lookAngle, ability };
  }
}
