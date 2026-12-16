import {
  ABILITY_BUFFER_TTL,
  GOD_MANUAL_RETURN_DELAY,
  MAX_ENERGY,
  SIM_DT,
} from '../config';
import type { BotController } from '../sim/brain/types';
import type { AbilityType, ControlCommand, SimEvent, SimState } from '../types';

export type MoveDir = 'up' | 'down' | 'left' | 'right';

const MOVE_KEY_MAP: Record<MoveDir, string> = {
  up: 'KeyW',
  down: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
};

const ABILITY_KEY_MAP: Record<AbilityType, string> = {
  jab: 'KeyJ',
  push: 'KeyI',
  block: 'KeyK',
  dash: 'KeyL',
};

const ABILITIES: readonly AbilityType[] = ['jab', 'push', 'block', 'dash'];
const MOVE_DIRS: readonly MoveDir[] = ['up', 'down', 'left', 'right'];

function mapKeyToAbility(code: string): AbilityType | null {
  for (const ab of ABILITIES) {
    if (ABILITY_KEY_MAP[ab] === code) {
      return ab;
    }
  }
  return null;
}

/**
 * Pure DOM-free input state and command builder for Blue fighter.
 */
export class InputLogic {
  private keys = new Set<string>();
  private bufferedAbility: AbilityType | null = null;
  private bufferTimer = 0;

  private unlockRequested = false;
  private unlockBufferTimer = 0;
  private godManualReturnTimer = 0;

  private joystickActive = false;
  private joyX = 0;
  private joyY = 0;

  private pointerMoveDirs = new Map<number, MoveDir>();
  private pointerAbilities = new Map<number, AbilityType>();

  handleKeyDown(code: string, repeat: boolean): void {
    this.keys.add(code);
    if (code === 'Space') {
      if (!repeat) {
        this.requestUnlockPower();
      }
      return;
    }

    const ab = mapKeyToAbility(code);
    if (ab && !repeat) {
      this.bufferAbility(ab);
    }
  }

  handleKeyUp(code: string): void {
    this.keys.delete(code);
  }

  handleBlur(): void {
    this.keys.clear();
    this.resetInput();
  }

  requestUnlockPower(): void {
    this.unlockRequested = true;
    this.unlockBufferTimer = ABILITY_BUFFER_TTL;
  }

  bufferAbility(ability: AbilityType): void {
    this.bufferedAbility = ability;
    this.bufferTimer = ABILITY_BUFFER_TTL;
  }

  setJoystick(active: boolean, x: number, y: number): void {
    this.joystickActive = active;
    this.joyX = x;
    this.joyY = y;
  }

  setPointerMoveDir(pointerId: number, dir: MoveDir | null): void {
    if (dir === null) {
      this.pointerMoveDirs.delete(pointerId);
    } else {
      this.pointerMoveDirs.set(pointerId, dir);
    }
  }

  setPointerAbility(pointerId: number, ability: AbilityType | null): void {
    if (ability === null) {
      this.pointerAbilities.delete(pointerId);
    } else {
      this.pointerAbilities.set(pointerId, ability);
    }
  }

  protected resetPointers(): void {
    this.joystickActive = false;
    this.joyX = 0;
    this.joyY = 0;
    this.pointerMoveDirs.clear();
    this.pointerAbilities.clear();
  }

  resetInput(): void {
    this.bufferedAbility = null;
    this.bufferTimer = 0;
    this.unlockRequested = false;
    this.unlockBufferTimer = 0;
    this.godManualReturnTimer = 0;
    this.resetPointers();
  }

  updateTimers(dt: number, roundOver: boolean): void {
    if (roundOver) {
      this.bufferedAbility = null;
      this.bufferTimer = 0;
      this.unlockRequested = false;
      this.unlockBufferTimer = 0;
      this.godManualReturnTimer = 0;
      return;
    }

    const hadActiveManualInput = this.hasActiveManualInput();

    if (this.bufferedAbility !== null) {
      this.bufferTimer -= dt;
      if (this.bufferTimer <= 0) {
        this.bufferedAbility = null;
        this.bufferTimer = 0;
      }
    }

    if (this.unlockRequested) {
      this.unlockBufferTimer -= dt;
      if (this.unlockBufferTimer <= 0) {
        this.unlockRequested = false;
        this.unlockBufferTimer = 0;
      }
    }

    if (this.godManualReturnTimer > 0 && !hadActiveManualInput) {
      const next = this.godManualReturnTimer - dt;
      this.godManualReturnTimer = next <= 1e-6 ? 0 : next;
    }
  }

  isMoveDirActive(dir: MoveDir): boolean {
    if (this.keys.has(MOVE_KEY_MAP[dir])) {
      return true;
    }
    for (const activeDir of this.pointerMoveDirs.values()) {
      if (activeDir === dir) return true;
    }
    return false;
  }

  isAbilityInputPressed(ability: AbilityType): boolean {
    if (this.keys.has(ABILITY_KEY_MAP[ability])) {
      return true;
    }
    for (const activeAbility of this.pointerAbilities.values()) {
      if (activeAbility === ability) return true;
    }
    return false;
  }

  private hasMoveInput(): boolean {
    if (this.joystickActive) return true;
    return MOVE_DIRS.some((dir) => this.isMoveDirActive(dir));
  }

  private getMoveVector(): { x: number; y: number } {
    if (this.joyX !== 0 || this.joyY !== 0) {
      return { x: this.joyX, y: this.joyY };
    }
    let x = 0;
    let y = 0;
    if (this.isMoveDirActive('up')) y -= 1;
    if (this.isMoveDirActive('down')) y += 1;
    if (this.isMoveDirActive('left')) x -= 1;
    if (this.isMoveDirActive('right')) x += 1;
    return { x, y };
  }

  private getHeldAbility(): AbilityType | null {
    for (const ability of this.pointerAbilities.values()) {
      return ability;
    }
    for (const ab of ABILITIES) {
      if (this.keys.has(ABILITY_KEY_MAP[ab])) {
        return ab;
      }
    }
    return null;
  }

  private hasActiveManualInput(): boolean {
    return (
      this.hasMoveInput() ||
      this.bufferedAbility !== null ||
      this.getHeldAbility() !== null
    );
  }

  buildBlueCommand(
    state: SimState,
    botBlue: BotController,
    outEvents?: SimEvent[],
  ): ControlCommand {
    const lookAngle = Math.atan2(state.red.y - state.blue.y, state.red.x - state.blue.x);

    const simContext = { energy: state.energy, godMode: state.godMode };

    if (!state.godMode) {
      this.godManualReturnTimer = 0;
      this.bufferedAbility = null;
      this.bufferTimer = 0;
      if (this.unlockRequested && state.energy >= MAX_ENERGY && !state.roundOver) {
        this.unlockRequested = false;
        this.unlockBufferTimer = 0;
        return {
          ...botBlue.decide(state.blue, state.red, !state.roundOver, outEvents, simContext),
          activateGodMode: true,
        };
      }
      return botBlue.decide(state.blue, state.red, !state.roundOver, outEvents, simContext);
    }

    this.unlockRequested = false;
    this.unlockBufferTimer = 0;

    if (state.godActivationTimer > 0) {
      this.godManualReturnTimer = 0;
      this.bufferedAbility = null;
      this.bufferTimer = 0;
      return {
        moveX: 0,
        moveY: 0,
        lookAngle,
        ability: null,
      };
    }

    const hasMove = this.hasMoveInput();
    const hasAbilityInput =
      this.bufferedAbility !== null || this.getHeldAbility() !== null;
    if (hasMove || hasAbilityInput) {
      this.godManualReturnTimer = GOD_MANUAL_RETURN_DELAY;
    }

    if (!hasMove && !hasAbilityInput && this.godManualReturnTimer <= 0) {
      return botBlue.decide(state.blue, state.red, !state.roundOver, outEvents, simContext);
    }

    const move = hasMove ? this.getMoveVector() : { x: 0, y: 0 };

    const self = state.blue;
    let ability: AbilityType | null = null;
    if (this.bufferedAbility !== null) {
      const canStart =
        self.action === null &&
        self.hitstun <= 0 &&
        self.cooldowns[this.bufferedAbility] <= SIM_DT;
      if (canStart) {
        ability = this.bufferedAbility;
        this.bufferedAbility = null;
        this.bufferTimer = 0;
      }
    } else {
      ability = this.getHeldAbility();
    }

    return {
      moveX: move.x,
      moveY: move.y,
      lookAngle,
      ability,
    };
  }
}
