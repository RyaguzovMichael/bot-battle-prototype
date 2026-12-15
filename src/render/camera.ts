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
  private isMobile = false;
  private viewport: ViewportTransform = {
    width: 1280,
    height: 720,
    dpr: 1,
    centerX: 640,
    centerY: 360,
    scale: 1,
  };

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

  setMobileMode(enabled: boolean): void {
    if (this.isMobile !== enabled) {
      this.isMobile = enabled;
      this.resize();
    }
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

    let scale: number;
    let centerY: number;

    if (this.isMobile) {
      const isPortrait = height >= width;
      const sideReserve = isPortrait ? 82 : 90;
      const topReserve = (isPortrait ? 84 : 68) + Math.round(height * 0.05);
      const bottomReserve = isPortrait ? 198 + Math.round(height * 0.06) : 34;
      const availW = Math.max(200, width - sideReserve);
      const availH = Math.max(200, height - topReserve - bottomReserve);
      scale = clamp(Math.min(availW / 510, availH / 510), 0.42, 1.25);
      centerY = topReserve + availH * 0.5;
    } else {
      const minDim = Math.min(width, height);
      scale = clamp(minDim / 680, 0.52, 1.32);
      centerY = height * 0.5 + 4;
    }

    this.viewport = {
      width,
      height,
      dpr,
      centerX: width * 0.5,
      centerY,
      scale,
    };

    document.documentElement.style.setProperty('--arena-center-y', `${Math.round(centerY)}px`);
    document.documentElement.style.setProperty(
      '--arena-radius-px',
      `${Math.round(ARENA_RADIUS * scale)}px`,
    );
  }

  update(dt: number, sim: SimState): void {
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }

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
      const maxPan = ARENA_RADIUS * 0.65;
      if (midLen > maxPan) {
        const k = maxPan / midLen;
        targetX = rawMidX * k;
        targetY = rawMidY * k;
      } else {
        targetX = rawMidX;
        targetY = rawMidY;
      }

      const distBetweenBots = Math.hypot(bx - rx, by - ry);
      const distPlayerToCam = Math.hypot(bx - this.camX, by - this.camY);
      const refDist = Math.max(distBetweenBots, distPlayerToCam);
      const ratio = clamp(refDist / ARENA_RADIUS, 0, 1);
      targetDist =
        CAMERA_CONFIG.minDist + (CAMERA_CONFIG.maxDist - CAMERA_CONFIG.minDist) * ratio;
      if (sim.godMode) {
        targetDist *= CAMERA_CONFIG.godModeZoomMult;
      }
    } else if (this.target.mode === 'fighter') {
      const f = sim[this.target.id];
      const fLen = Math.hypot(f.x, f.y);
      const maxPan = ARENA_RADIUS * 0.85;
      if (fLen > maxPan) {
        const k = maxPan / fLen;
        targetX = f.x * k;
        targetY = f.y * k;
      } else {
        targetX = f.x;
        targetY = f.y;
      }
      targetDist = CAMERA_CONFIG.victoryDist;
      posLerpRate = 3.6;
    } else {
      targetX = this.target.x;
      targetY = this.target.y;
      targetDist = this.target.dist ?? CAMERA_CONFIG.maxDist;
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
