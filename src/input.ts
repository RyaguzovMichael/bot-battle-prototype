import {
  AbilityType,
  ControlCommand,
  ENERGY_DRAIN_PER_SEC,
  ENERGY_REGEN_PER_SEC,
  FighterState,
  MAX_ENERGY,
  SIM_DT,
} from './types';

const ABILITY_BUFFER_TTL = 0.25;

export interface ScreenToWorldFn {
  (screenX: number, screenY: number): { x: number; y: number };
}

export class InputController {
  private keys = new Set<string>();
  private mouseButtons = new Set<number>();
  private bufferedAbility: AbilityType | null = null;
  private bufferTimer = 0;

  private mouseWorldX = 0;
  private mouseWorldY = 0;
  private lastMouseMoveTime = -Infinity;
  private mouseMovedRecently = false;

  public energy = MAX_ENERGY;
  public overrideActive = false;
  private releaseGraceTimer = 0;
  private depletedLockout = false;

  private canvas: HTMLCanvasElement;
  private screenToWorld: ScreenToWorldFn;

  private isMobile = false;
  private joystickZone: HTMLElement | null = null;
  private joystickBase: HTMLElement | null = null;
  private joystickKnob: HTMLElement | null = null;
  private joystickPointerId: number | null = null;
  private joyX = 0;
  private joyY = 0;
  private activeButtonPointers = new Map<
    number,
    { ability: AbilityType; el: HTMLElement }
  >();

  constructor(canvas: HTMLCanvasElement, screenToWorld: ScreenToWorldFn) {
    this.canvas = canvas;
    this.screenToWorld = screenToWorld;
    this.bindEvents();
    this.bindMobileControls();
  }

  setMobileMode(enabled: boolean): void {
    this.isMobile = enabled;
    if (enabled) {
      this.mouseMovedRecently = false;
    }
  }

  resetRound(): void {
    this.energy = MAX_ENERGY;
    this.overrideActive = false;
    this.releaseGraceTimer = 0;
    this.depletedLockout = false;
    this.bufferedAbility = null;
    this.bufferTimer = 0;
  }

  private bufferAbility(ability: AbilityType): void {
    this.bufferedAbility = ability;
    this.bufferTimer = ABILITY_BUFFER_TTL;
  }

  private mapKeyToAbility(code: string): AbilityType | null {
    switch (code) {
      case 'KeyQ':
        return 'jab';
      case 'KeyE':
        return 'push';
      case 'KeyF':
      case 'Space':
        return 'block';
      case 'KeyR':
      case 'ShiftLeft':
      case 'ShiftRight':
        return 'dash';
      default:
        return null;
    }
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      if (
        e.code === 'Space' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        e.preventDefault();
      }
      this.keys.add(e.code);

      const ab = this.mapKeyToAbility(e.code);
      if (ab && !e.repeat) {
        this.bufferAbility(ab);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseButtons.clear();
      this.bufferedAbility = null;
      this.bufferTimer = 0;
      this.resetMobileTouches();
    });

    this.canvas.addEventListener('mousemove', (e) => {
      if (this.isMobile) return;
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const world = this.screenToWorld(sx, sy);
      this.mouseWorldX = world.x;
      this.mouseWorldY = world.y;
      this.lastMouseMoveTime = performance.now();
      this.mouseMovedRecently = true;
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (this.isMobile) return;
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const world = this.screenToWorld(sx, sy);
      this.mouseWorldX = world.x;
      this.mouseWorldY = world.y;
      this.lastMouseMoveTime = performance.now();
      this.mouseMovedRecently = true;

      this.mouseButtons.add(e.button);
      if (e.button === 0) {
        this.bufferAbility('jab');
      } else if (e.button === 2) {
        this.bufferAbility('push');
      }
    });

    window.addEventListener('mouseup', (e) => {
      this.mouseButtons.delete(e.button);
    });

    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });
  }

  private bindMobileControls(): void {
    this.joystickZone = document.querySelector<HTMLElement>('#mobile-joystick');
    this.joystickBase = this.joystickZone?.querySelector<HTMLElement>('.joystick-base') ?? null;
    this.joystickKnob = document.querySelector<HTMLElement>('#mobile-joystick-knob');

    if (this.joystickZone) {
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
          this.joyX = 0;
          this.joyY = 0;
        } else {
          const strength = Math.min(1, (norm - 0.14) / 0.86);
          this.joyX = nx * strength;
          this.joyY = ny * strength;
        }
      };

      const releaseStick = (pointerId: number): void => {
        if (this.joystickPointerId !== pointerId) return;
        this.joystickPointerId = null;
        this.joyX = 0;
        this.joyY = 0;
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

    const buttons = document.querySelectorAll<HTMLElement>('.mobile-ab-btn[data-ability]');
    buttons.forEach((btn) => {
      const ability = btn.dataset.ability as AbilityType | undefined;
      if (!ability) return;

      const releaseBtn = (pointerId: number): void => {
        const entry = this.activeButtonPointers.get(pointerId);
        if (!entry) return;
        this.activeButtonPointers.delete(pointerId);
        const stillPressed = Array.from(this.activeButtonPointers.values()).some(
          (item) => item.el === entry.el,
        );
        if (!stillPressed) {
          entry.el.classList.remove('pressed');
        }
      };

      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        btn.setPointerCapture(e.pointerId);
        this.activeButtonPointers.set(e.pointerId, { ability, el: btn });
        btn.classList.add('pressed');
        this.bufferAbility(ability);
      });

      btn.addEventListener('pointerup', (e) => {
        releaseBtn(e.pointerId);
      });
      btn.addEventListener('pointercancel', (e) => {
        releaseBtn(e.pointerId);
      });
      btn.addEventListener('lostpointercapture', (e) => {
        releaseBtn(e.pointerId);
      });
    });
  }

  private resetMobileTouches(): void {
    this.joystickPointerId = null;
    this.joyX = 0;
    this.joyY = 0;
    this.joystickZone?.classList.remove('active');
    if (this.joystickKnob) {
      this.joystickKnob.style.transform = 'translate3d(0px, 0px, 0)';
    }
    for (const entry of this.activeButtonPointers.values()) {
      entry.el.classList.remove('pressed');
    }
    this.activeButtonPointers.clear();
  }

  private hasMoveInput(): boolean {
    if (this.joystickPointerId !== null) return true;
    return (
      this.keys.has('KeyW') ||
      this.keys.has('KeyS') ||
      this.keys.has('KeyA') ||
      this.keys.has('KeyD') ||
      this.keys.has('ArrowUp') ||
      this.keys.has('ArrowDown') ||
      this.keys.has('ArrowLeft') ||
      this.keys.has('ArrowRight')
    );
  }

  private getMoveVector(): { x: number; y: number } {
    if (this.joyX !== 0 || this.joyY !== 0) {
      return { x: this.joyX, y: this.joyY };
    }
    let x = 0;
    let y = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    return { x, y };
  }

  private getHeldAbility(): AbilityType | null {
    for (const entry of this.activeButtonPointers.values()) {
      return entry.ability;
    }
    if (this.mouseButtons.has(0) || this.keys.has('KeyQ')) {
      return 'jab';
    }
    if (this.mouseButtons.has(2) || this.keys.has('KeyE')) {
      return 'push';
    }
    if (this.keys.has('Space') || this.keys.has('KeyF')) {
      return 'block';
    }
    if (
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.keys.has('KeyR')
    ) {
      return 'dash';
    }
    return null;
  }

  /**
   * Updates energy pool & override state at frame delta, before reading sim command.
   */
  updateEnergy(
    dt: number,
    spectatorMode: boolean,
    roundOver: boolean,
    energyRegen: boolean,
  ): void {
    if (spectatorMode || roundOver) {
      this.overrideActive = false;
      this.releaseGraceTimer = 0;
      this.bufferedAbility = null;
      this.bufferTimer = 0;
      return;
    }

    if (this.bufferedAbility !== null) {
      this.bufferTimer -= dt;
      if (this.bufferTimer <= 0) {
        this.bufferedAbility = null;
        this.bufferTimer = 0;
      }
    }

    const hasMove = this.hasMoveInput();
    const hasAction = this.bufferedAbility !== null || this.getHeldAbility() !== null;
    const hasPlayerInput = hasMove || hasAction;

    if (this.depletedLockout && this.energy >= 4) {
      this.depletedLockout = false;
    }

    if (hasPlayerInput && this.energy > 0 && !this.depletedLockout) {
      this.overrideActive = true;
      this.releaseGraceTimer = 0.1;
    } else if (this.overrideActive) {
      this.releaseGraceTimer -= dt;
      if (this.releaseGraceTimer <= 0 || this.energy <= 0) {
        this.overrideActive = false;
        this.releaseGraceTimer = 0;
      }
    }

    if (this.overrideActive) {
      this.energy = Math.max(0, this.energy - ENERGY_DRAIN_PER_SEC * dt);
      if (this.energy <= 0) {
        this.overrideActive = false;
        this.releaseGraceTimer = 0;
        this.depletedLockout = true;
        this.bufferedAbility = null;
        this.bufferTimer = 0;
      }
    } else if (energyRegen) {
      this.energy = Math.min(MAX_ENERGY, this.energy + ENERGY_REGEN_PER_SEC * dt);
    }
  }

  consumePlayerCommand(
    self: FighterState,
    enemy: FighterState,
  ): ControlCommand | null {
    if (!this.overrideActive) {
      this.bufferedAbility = null;
      this.bufferTimer = 0;
      return null;
    }

    const move = this.getMoveVector();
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

    // On mobile, aim is always automatic toward the enemy.
    // On desktop, mouse aim is used if mouse moved/clicked recently, else auto-aim.
    const useMouseAim =
      !this.isMobile &&
      this.mouseMovedRecently &&
      performance.now() - this.lastMouseMoveTime < 1800;

    const lookAngle = useMouseAim
      ? Math.atan2(this.mouseWorldY - self.y, this.mouseWorldX - self.x)
      : Math.atan2(enemy.y - self.y, enemy.x - self.x);

    return {
      moveX: move.x,
      moveY: move.y,
      lookAngle,
      ability,
      isOverride: true,
    };
  }
}
