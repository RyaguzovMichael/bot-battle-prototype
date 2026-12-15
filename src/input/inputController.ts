import type { AbilityType } from '../types';
import { InputLogic, MoveDir } from './inputLogic';

export type { MoveDir } from './inputLogic';
export { InputLogic } from './inputLogic';

function isMoveDir(val: string | undefined): val is MoveDir {
  return val === 'up' || val === 'down' || val === 'left' || val === 'right';
}

function isAbilityType(val: string | undefined): val is AbilityType {
  return val === 'jab' || val === 'push' || val === 'block' || val === 'dash';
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

    this.joystickZone.addEventListener('pointerup', (e) => releaseStick(e.pointerId));
    this.joystickZone.addEventListener('pointercancel', (e) => releaseStick(e.pointerId));
    this.joystickZone.addEventListener('lostpointercapture', (e) => releaseStick(e.pointerId));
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
