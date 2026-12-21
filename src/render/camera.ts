import { ARENA_RADIUS, CAMERA_CONFIG } from '../config';
import { FighterId, SimState, clamp } from '../types';

export interface ViewportTransform {
  width: number;
  height: number;
  dpr: number;
  centerX: number;
  centerY: number;
  scale: number;
}

export interface ViewportInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export type CameraTarget =
  | { mode: 'duel' }
  | { mode: 'fighter'; id: FighterId }
  | { mode: 'point'; x: number; y: number; dist?: number };

/**
 * Manages canvas viewport scaling, dynamic duel/victory camera tracking,
 * screen shake, and hitstop timing.
 */
export class CameraController {
  public hitstopTimer = 0;

  private canvas: HTMLCanvasElement;
  private insets: ViewportInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  private viewport: ViewportTransform = {
    width: 1280,
    height: 720,
    dpr: 1,
    centerX: 640,
    centerY: 360,
    scale: 1,
  };
  private targetCenterX = 640;
  private targetCenterY = 360;
  private targetScale = 1;
  private hasInitializedViewport = false;
  private bottomDockEl: HTMLElement | null = null;
  private lastArenaCenterX = -1;

  private camX = 0;
  private camY = 0;
  private camDist = CAMERA_CONFIG.maxDist;
  private target: CameraTarget = { mode: 'duel' };

  private shakeTimer = 0;
  private shakeDuration = 0.15;
  private shakeAmp = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.resize();
  }

  getViewport(): Readonly<ViewportTransform> {
    return this.viewport;
  }

  getPosition(): { x: number; y: number } {
    return { x: this.camX, y: this.camY };
  }

  getEffectiveScale(): number {
    return this.viewport.scale / this.camDist;
  }

  worldToScreen(wx: number, wy: number): { x: number; y: number } {
    const scale = this.getEffectiveScale();
    return {
      x: this.viewport.centerX + (wx - this.camX) * scale,
      y: this.viewport.centerY + (wy - this.camY) * scale,
    };
  }

  setViewportInsets(insets: Partial<ViewportInsets>): void {
    const next: ViewportInsets = {
      top: Math.max(0, Math.round(insets.top ?? 0)),
      right: Math.max(0, Math.round(insets.right ?? 0)),
      bottom: Math.max(0, Math.round(insets.bottom ?? 0)),
      left: Math.max(0, Math.round(insets.left ?? 0)),
    };
    if (
      next.top === this.insets.top &&
      next.right === this.insets.right &&
      next.bottom === this.insets.bottom &&
      next.left === this.insets.left
    ) {
      return;
    }
    this.insets = next;
    this.recomputeViewportTargets(false);
  }

  private hasActiveInsets(): boolean {
    return (
      this.insets.top > 0 ||
      this.insets.right > 0 ||
      this.insets.bottom > 0 ||
      this.insets.left > 0
    );
  }

  setTarget(target: CameraTarget): void {
    this.target = target;
  }

  triggerShake(amp: number, duration: number, override = false): void {
    this.shakeAmp = override ? amp : Math.max(this.shakeAmp, amp);
    this.shakeDuration = duration;
    this.shakeTimer = duration;
  }

  triggerHitstop(duration: number): void {
    this.hitstopTimer = Math.max(this.hitstopTimer, duration);
  }

  reset(): void {
    this.hitstopTimer = 0;
    this.shakeTimer = 0;
    this.target = { mode: 'duel' };
  }

  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.canvas.width = Math.floor(width * dpr);
    this.canvas.height = Math.floor(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;

    this.viewport.width = width;
    this.viewport.height = height;
    this.viewport.dpr = dpr;
    this.recomputeViewportTargets(true);
  }

  private recomputeViewportTargets(snap: boolean): void {
    const { width, height } = this.viewport;
    const hasInsets = this.hasActiveInsets();

    let scale: number;
    let centerX: number;
    let centerY: number;

    if (hasInsets) {
      const topReserve = Math.max(78, this.insets.top);
      const bottomReserve = Math.max(108, this.insets.bottom);
      const leftReserve = this.insets.left;
      const rightReserve = this.insets.right;

      const availW = Math.max(220, width - leftReserve - rightReserve);
      const availH = Math.max(220, height - topReserve - bottomReserve);
      // Cap horizontal inset contribution to scale at the compact drawer baseline
      // so wider menus do not zoom the arena out any further.
      const scaleAvailW = Math.max(
        220,
        width - Math.min(leftReserve, 368) - Math.min(rightReserve, 290),
      );
      const baseScale = clamp(Math.min(width, height) / 680, 0.52, 1.32);
      const fitEffScale = Math.min((scaleAvailW - 24) / 485, (availH - 16) / 485);
      const fitScale = clamp(fitEffScale * CAMERA_CONFIG.maxDist, 0.34, baseScale);

      scale = Math.min(baseScale, fitScale);
      centerX = leftReserve + availW * 0.5;
      centerY = topReserve + availH * 0.5;
    } else {
      const minDim = Math.min(width, height);
      scale = clamp(minDim / 680, 0.52, 1.32);
      centerX = width * 0.5;
      centerY = height * 0.5 + 4;
    }

    this.targetCenterX = centerX;
    this.targetCenterY = centerY;
    this.targetScale = scale;

    if (snap || !this.hasInitializedViewport) {
      this.viewport.centerX = centerX;
      this.viewport.centerY = centerY;
      this.viewport.scale = scale;
      this.hasInitializedViewport = true;
    }

    const roundedCenterX = Math.round(centerX);
    if (roundedCenterX !== this.lastArenaCenterX) {
      this.lastArenaCenterX = roundedCenterX;
      if (!this.bottomDockEl && typeof document !== 'undefined') {
        this.bottomDockEl = document.querySelector<HTMLElement>('.bottom-dock');
      }
      this.bottomDockEl?.style.setProperty('--arena-center-x', `${roundedCenterX}px`);
    }
  }

  updateLayout(dt: number): void {
    const viewAlpha = 1 - Math.exp(-10.0 * dt);
    this.viewport.centerX += (this.targetCenterX - this.viewport.centerX) * viewAlpha;
    this.viewport.centerY += (this.targetCenterY - this.viewport.centerY) * viewAlpha;
    this.viewport.scale += (this.targetScale - this.viewport.scale) * viewAlpha;
  }

  update(dt: number, sim: SimState): void {
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }

    const hasInsets = this.hasActiveInsets();
    let targetX = 0;
    let targetY = 0;
    let targetDist = CAMERA_CONFIG.maxDist;
    let posLerpRate = 3.0;

    if (this.target.mode === 'duel') {
      const bx = sim.blue.x;
      const by = sim.blue.y;
      const rx = sim.red.x;
      const ry = sim.red.y;

      const rawMidX = (bx + rx) * 0.5;
      const rawMidY = (by + ry) * 0.5;
      const midLen = Math.hypot(rawMidX, rawMidY);
      const maxPan = ARENA_RADIUS * (hasInsets ? 0.1 : 0.65);
      if (midLen > maxPan) {
        const k = maxPan / midLen;
        targetX = rawMidX * k;
        targetY = rawMidY * k;
      } else {
        targetX = rawMidX;
        targetY = rawMidY;
      }

      if (hasInsets) {
        targetDist = CAMERA_CONFIG.maxDist;
      } else {
        const distBetweenBots = Math.hypot(bx - rx, by - ry);
        const distPlayerToCam = Math.hypot(bx - this.camX, by - this.camY);
        const refDist = Math.max(distBetweenBots, distPlayerToCam);
        const ratio = clamp(refDist / ARENA_RADIUS, 0, 1);
        targetDist =
          CAMERA_CONFIG.minDist + (CAMERA_CONFIG.maxDist - CAMERA_CONFIG.minDist) * ratio;
        if (sim.godMode) {
          targetDist *= CAMERA_CONFIG.godModeZoomMult;
        }
      }
    } else if (this.target.mode === 'fighter') {
      const f = sim[this.target.id];
      const fLen = Math.hypot(f.x, f.y);
      const maxPan = ARENA_RADIUS * (hasInsets ? 0.18 : 0.85);
      if (fLen > maxPan) {
        const k = maxPan / fLen;
        targetX = f.x * k;
        targetY = f.y * k;
      } else {
        targetX = f.x;
        targetY = f.y;
      }
      targetDist = hasInsets ? CAMERA_CONFIG.maxDist * 0.92 : CAMERA_CONFIG.victoryDist;
      posLerpRate = 3.6;
    } else {
      targetX = this.target.x;
      targetY = this.target.y;
      targetDist = hasInsets
        ? Math.max(CAMERA_CONFIG.maxDist, this.target.dist ?? CAMERA_CONFIG.maxDist)
        : (this.target.dist ?? CAMERA_CONFIG.maxDist);
      posLerpRate = 3.0;
    }

    const posAlpha = 1 - Math.exp(-posLerpRate * dt);
    this.camX += (targetX - this.camX) * posAlpha;
    this.camY += (targetY - this.camY) * posAlpha;

    const distLerpRate = targetDist > this.camDist ? 3.0 : 2.0;
    const distAlpha = 1 - Math.exp(-distLerpRate * dt);
    this.camDist += (targetDist - this.camDist) * distAlpha;
  }

  beginFrame(ctx: CanvasRenderingContext2D): void {
    const { width, height, dpr, centerX, centerY } = this.viewport;
    const effScale = this.getEffectiveScale();

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Deep pit base fill
    ctx.fillStyle = '#080A0F';
    ctx.fillRect(0, 0, width, height);

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0) {
      const mag = this.shakeAmp * (this.shakeTimer / this.shakeDuration);
      shakeX = (Math.random() - 0.5) * 2 * mag;
      shakeY = (Math.random() - 0.5) * 2 * mag;
    }

    ctx.save();
    ctx.translate(centerX + shakeX, centerY + shakeY);
    ctx.scale(effScale, effScale);
    ctx.translate(-this.camX, -this.camY);
  }

  endWorld(ctx: CanvasRenderingContext2D): void {
    ctx.restore();
  }

  endFrame(ctx: CanvasRenderingContext2D): void {
    ctx.restore();
  }
}
