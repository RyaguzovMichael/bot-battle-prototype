import {
  AbilityType,
  ControlCommand,
  ENERGY_DRAIN_PER_SEC,
  ENERGY_REGEN_PER_SEC,
  FighterState,
  MAX_ENERGY,
} from './types';

export interface ScreenToWorldFn {
  (screenX: number, screenY: number): { x: number; y: number };
}

export class InputController {
  private keys = new Set<string>();
  private mouseButtons = new Set<number>();
  private bufferedAbility: AbilityType | null = null;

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

  constructor(canvas: HTMLCanvasElement, screenToWorld: ScreenToWorldFn) {
    this.canvas = canvas;
    this.screenToWorld = screenToWorld;
    this.bindEvents();
  }

  resetRound(): void {
    this.energy = MAX_ENERGY;
    this.overrideActive = false;
    this.releaseGraceTimer = 0;
    this.depletedLockout = false;
    this.bufferedAbility = null;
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
        this.bufferedAbility = ab;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseButtons.clear();
      this.bufferedAbility = null;
    });

    this.canvas.addEventListener('mousemove', (e) => {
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
        this.bufferedAbility = 'jab';
      } else if (e.button === 2) {
        this.bufferedAbility = 'push';
      }
    });

    window.addEventListener('mouseup', (e) => {
      this.mouseButtons.delete(e.button);
    });

    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });
  }

  private getMoveVector(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    return { x, y };
  }

  private getHeldAbility(): AbilityType | null {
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
      return;
    }

    const move = this.getMoveVector();
    const hasMove = move.x !== 0 || move.y !== 0;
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
      return null;
    }

    const move = this.getMoveVector();
    const ability = this.bufferedAbility ?? this.getHeldAbility();
    this.bufferedAbility = null;

    // Mouse aim if mouse was moved/clicked within the last 1.8s, else auto-aim at enemy
    const useMouseAim =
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
