import { BotAI } from './botAi';
import {
  AbilityType,
  ControlCommand,
  MAX_ENERGY,
  SIM_DT,
  SimState,
} from './types';

const ABILITY_BUFFER_TTL = 0.25;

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

function isMoveDir(val: string | undefined): val is MoveDir {
  return val === 'up' || val === 'down' || val === 'left' || val === 'right';
}

function isAbilityType(val: string | undefined): val is AbilityType {
  return val === 'jab' || val === 'push' || val === 'block' || val === 'dash';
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
  private godManualTakenOver = false;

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
    this.resetPointers();
  }

  updateTimers(dt: number, roundOver: boolean): void {
    if (roundOver) {
      this.bufferedAbility = null;
      this.bufferTimer = 0;
      this.unlockRequested = false;
      this.unlockBufferTimer = 0;
      return;
    }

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

  buildBlueCommand(state: SimState, botBlue: BotAI): ControlCommand {
    const lookAngle = Math.atan2(state.red.y - state.blue.y, state.red.x - state.blue.x);

    if (!state.godMode) {
      this.godManualTakenOver = false;
      this.bufferedAbility = null;
      this.bufferTimer = 0;
      if (this.unlockRequested && state.energy >= MAX_ENERGY && !state.roundOver) {
        this.unlockRequested = false;
        this.unlockBufferTimer = 0;
        return {
          ...botBlue.decide(state.blue, state.red, true),
          activateGodMode: true,
        };
      }
      return botBlue.decide(state.blue, state.red, true);
    }

    this.unlockRequested = false;
    this.unlockBufferTimer = 0;

    if (state.godActivationTimer > 0) {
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
      this.godManualTakenOver = true;
    }

    let moveX: number;
    let moveY: number;
    if (hasMove) {
      const move = this.getMoveVector();
      moveX = move.x;
      moveY = move.y;
    } else if (this.godManualTakenOver) {
      moveX = 0;
      moveY = 0;
    } else {
      const botMove = botBlue.decide(state.blue, state.red, false);
      moveX = botMove.moveX;
      moveY = botMove.moveY;
    }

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
      moveX,
      moveY,
      lookAngle,
      ability,
    };
  }
}

/**
 * Browser input controller binding keyboard, mobile joystick, and on-screen keycaps.
 */
export class InputController extends InputLogic {
  private joystickZone: HTMLElement | null = null;
  private joystickBase: HTMLElement | null = null;
  private joystickKnob: HTMLElement | null = null;
  private joystickPointerId: number | null = null;

  private activeButtonPointers = new Map<
    number,
    { value: AbilityType; el: HTMLElement }
  >();
  private activeMoveDirPointers = new Map<
    number,
    { value: MoveDir; el: HTMLElement }
  >();
  private boundElements = new WeakSet<HTMLElement>();

  constructor() {
    super();
    this.bindEvents();
    this.bindMobileControls();
    this.bindTouchAndKeycapButtons();
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
      }
      this.handleKeyDown(e.code, e.repeat);
    });

    window.addEventListener('keyup', (e) => {
      this.handleKeyUp(e.code);
    });

    window.addEventListener('blur', () => {
      this.handleBlur();
    });
  }

  private bindMobileControls(): void {
    this.joystickZone = document.querySelector<HTMLElement>('#mobile-joystick');
    this.joystickBase = this.joystickZone?.querySelector<HTMLElement>('.joystick-base') ?? null;
    this.joystickKnob = document.querySelector<HTMLElement>('#mobile-joystick-knob');

    if (!this.joystickZone) return;

    const updateStickFromEvent = (e: PointerEvent): void => {
      const refEl = this.joystickBase ?? this.joystickZone;
      if (!refEl) return;
      const rect = refEl.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const maxRadius = Math.max(24, rect.width * 0.36);

      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);

      const clampedDist = Math.min(dist, maxRadius);
      const nx = dist > 1e-4 ? dx / dist : 0;
      const ny = dist > 1e-4 ? dy / dist : 0;

      if (this.joystickKnob) {
        this.joystickKnob.style.transform = `translate3d(${(nx * clampedDist).toFixed(1)}px, ${(ny * clampedDist).toFixed(1)}px, 0)`;
      }

      const norm = dist / maxRadius;
      if (norm < 0.14) {
        this.setJoystick(true, 0, 0);
      } else {
        const strength = Math.min(1, (norm - 0.14) / 0.86);
        this.setJoystick(true, nx * strength, ny * strength);
      }
    };

    const releaseStick = (pointerId: number): void => {
      if (this.joystickPointerId !== pointerId) return;
      this.joystickPointerId = null;
      this.setJoystick(false, 0, 0);
      this.joystickZone?.classList.remove('active');
      if (this.joystickKnob) {
        this.joystickKnob.style.transform = 'translate3d(0px, 0px, 0)';
      }
    };

    this.joystickZone.addEventListener('pointerdown', (e) => {
      if (this.joystickPointerId !== null) return;
      e.preventDefault();
      this.joystickPointerId = e.pointerId;
      this.joystickZone?.setPointerCapture(e.pointerId);
      this.joystickZone?.classList.add('active');
      this.setJoystick(true, 0, 0);
      updateStickFromEvent(e);
    });

    this.joystickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joystickPointerId) return;
      e.preventDefault();
      updateStickFromEvent(e);
    });

    this.joystickZone.addEventListener('pointerup', (e) => {
      releaseStick(e.pointerId);
    });
    this.joystickZone.addEventListener('pointercancel', (e) => {
      releaseStick(e.pointerId);
    });
    this.joystickZone.addEventListener('lostpointercapture', (e) => {
      releaseStick(e.pointerId);
    });
  }

  private bindHoldPointerButton<T>(
    el: HTMLElement,
    pointerMap: Map<number, { value: T; el: HTMLElement }>,
    value: T,
    onDown: (pointerId: number, val: T) => void,
    onRelease: (pointerId: number) => void,
  ): void {
    if (this.boundElements.has(el)) return;
    this.boundElements.add(el);

    const release = (pointerId: number): void => {
      const entry = pointerMap.get(pointerId);
      if (!entry) return;
      pointerMap.delete(pointerId);
      onRelease(pointerId);
      const stillPressed = Array.from(pointerMap.values()).some(
        (item) => item.el === entry.el,
      );
      if (!stillPressed) {
        entry.el.classList.remove('pressed');
      }
    };

    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      pointerMap.set(e.pointerId, { value, el });
      el.classList.add('pressed');
      onDown(e.pointerId, value);
    });

    el.addEventListener('pointerup', (e) => release(e.pointerId));
    el.addEventListener('pointercancel', (e) => release(e.pointerId));
    el.addEventListener('lostpointercapture', (e) => release(e.pointerId));
  }

  /**
   * Binds pointer listeners for touch ability buttons, keycaps, and unlock button.
   * Safe to call multiple times without duplicating handlers.
   */
  bindTouchAndKeycapButtons(): void {
    const abilityButtons = document.querySelectorAll<HTMLElement>('[data-ability]');
    abilityButtons.forEach((btn) => {
      const ability = btn.dataset.ability;
      if (!isAbilityType(ability)) return;
      this.bindHoldPointerButton(
        btn,
        this.activeButtonPointers,
        ability,
        (pointerId, ab) => {
          this.setPointerAbility(pointerId, ab);
          this.bufferAbility(ab);
        },
        (pointerId) => {
          this.setPointerAbility(pointerId, null);
        },
      );
    });

    const moveButtons = document.querySelectorAll<HTMLElement>('[data-move-dir]');
    moveButtons.forEach((btn) => {
      const dir = btn.dataset.moveDir;
      if (!isMoveDir(dir)) return;
      this.bindHoldPointerButton(
        btn,
        this.activeMoveDirPointers,
        dir,
        (pointerId, d) => {
          this.setPointerMoveDir(pointerId, d);
        },
        (pointerId) => {
          this.setPointerMoveDir(pointerId, null);
        },
      );
    });

    const unlockBtn = document.querySelector<HTMLElement>('#btn-unlock-power');
    if (unlockBtn && !this.boundElements.has(unlockBtn)) {
      this.boundElements.add(unlockBtn);
      unlockBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.requestUnlockPower();
      });
      unlockBtn.addEventListener('click', () => {
        this.requestUnlockPower();
      });
    }
  }

  protected override resetPointers(): void {
    super.resetPointers();
    this.joystickPointerId = null;
    this.joystickZone?.classList.remove('active');
    if (this.joystickKnob) {
      this.joystickKnob.style.transform = 'translate3d(0px, 0px, 0)';
    }
    for (const entry of this.activeButtonPointers.values()) {
      entry.el.classList.remove('pressed');
    }
    this.activeButtonPointers.clear();

    for (const entry of this.activeMoveDirPointers.values()) {
      entry.el.classList.remove('pressed');
    }
    this.activeMoveDirPointers.clear();
  }
}
