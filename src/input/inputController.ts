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
 * Browser input controller binding keyboard and on-screen keycaps.
 */
export class InputController extends InputLogic {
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
