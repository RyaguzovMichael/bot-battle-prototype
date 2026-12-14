import {
  ABILITY_SPECS,
  ARENA_RADIUS,
  AbilityType,
  ControlCommand,
  FighterState,
  SIM_DT,
} from './types';

export class BotAI {
  private strafeDir: number;
  private strafeTimer: number;
  private attackDelayTimer: number;
  private reactedEnemyAttackSeq = -1;
  private preferredRange: number;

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

    // Priority 1: Edge instinct (< 45px from arena rim)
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

      // Emergency dash inward if critically close to edge
      if (effectiveAllowAbilities && distToEdge < 26 && self.cooldowns.dash <= 0 && self.action === null) {
        ability = 'dash';
      }

      return { moveX, moveY, lookAngle, ability };
    }

    // Priority 2: Reaction to enemy attack windup (65% chance rolled once near impact window)
    const enemyWindingUp =
      (enemy.action === 'jab' || enemy.action === 'push') &&
      enemy.actionPhase === 'windup';
    const enemyWindupLeft =
      enemyWindingUp && (enemy.action === 'jab' || enemy.action === 'push')
        ? ABILITY_SPECS[enemy.action].windup - enemy.actionElapsed
        : Infinity;

    if (
      effectiveAllowAbilities &&
      enemyWindingUp &&
      enemyWindupLeft <= ABILITY_SPECS.block.active * 0.9 &&
      enemyDist < 84 &&
      enemy.attackSeq !== this.reactedEnemyAttackSeq
    ) {
      this.reactedEnemyAttackSeq = enemy.attackSeq;
      if (Math.random() < 0.65 && self.action === null && self.hitstun <= 0) {
        if (self.cooldowns.block <= 0) {
          ability = 'block';
        } else if (self.cooldowns.dash <= 0) {
          ability = 'dash';
          // Lateral dash away from attack line
          moveX = -dirToEnemyY * this.strafeDir;
          moveY = dirToEnemyX * this.strafeDir;
          return { moveX, moveY, lookAngle, ability };
        }
      }
    }

    // Priority 3: Positioning & Strafe (keep 65-85px mid-range, close in to attack)
    const perpX = -dirToEnemyY * this.strafeDir;
    const perpY = dirToEnemyX * this.strafeDir;

    const readyToAttack =
      self.cooldowns.jab <= 0 || self.cooldowns.push <= 0;
    const targetDist = readyToAttack ? 56 : this.preferredRange;

    if (enemyDist > targetDist + 10) {
      moveX = dirToEnemyX * 0.88 + perpX * 0.35;
      moveY = dirToEnemyY * 0.88 + perpY * 0.35;
    } else if (enemyDist < targetDist - 14) {
      moveX = -dirToEnemyX * 0.55 + perpX * 0.80;
      moveY = -dirToEnemyY * 0.55 + perpY * 0.80;
    } else {
      moveX = perpX * 0.85 + dirToEnemyX * 0.15;
      moveY = perpY * 0.85 + dirToEnemyY * 0.15;
    }

    // Priority 4: Attack decision when in strike range (< 62px)
    if (
      effectiveAllowAbilities &&
      ability === null &&
      enemyDist < 62 &&
      self.action === null &&
      self.hitstun <= 0 &&
      this.attackDelayTimer <= 0
    ) {
      const enemyBlocking =
        enemy.action === 'block' && enemy.actionPhase === 'active';

      if (!enemyBlocking) {
        const enemyCloserToEdge =
          enemyCenterDist > myCenterDist + 10 || enemyCenterDist > 135;

        if (enemyCloserToEdge && self.cooldowns.push <= 0) {
          ability = 'push';
          this.attackDelayTimer = 0.08 + Math.random() * 0.14;
        } else if (self.cooldowns.jab <= 0) {
          ability = 'jab';
          this.attackDelayTimer = 0.06 + Math.random() * 0.12;
        } else if (self.cooldowns.push <= 0) {
          ability = 'push';
          this.attackDelayTimer = 0.08 + Math.random() * 0.14;
        }
      }
    }

    return { moveX, moveY, lookAngle, ability };
  }
}
