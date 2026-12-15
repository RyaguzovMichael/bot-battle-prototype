import { ARENA_RADIUS, SCENE_CONFIG } from '../config';
import { mulberry32 } from '../types';

const DECAL_WORLD_SIZE = SCENE_CONFIG.decalWorldSize;
const DECAL_TEX_SCALE = SCENE_CONFIG.decalTexScale;

export interface DirtySpot {
  x: number;
  y: number;
  radius: number;
}

/**
 * Persistent offscreen layer for combat floor decals (oil, scorch, skids, rim burns, craters).
 * Supports real-time circular/stroke erasing by arena cleanup bots.
 */
export class DecalLayer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rng = mulberry32(90210);
  private dirtySpots: DirtySpot[] = [];

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = DECAL_WORLD_SIZE * DECAL_TEX_SCALE;
    this.canvas.height = DECAL_WORLD_SIZE * DECAL_TEX_SCALE;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Failed to create decal context');
    this.ctx = ctx;
  }

  reset(): void {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.dirtySpots = [];
  }

  getDirtySpots(): readonly DirtySpot[] {
    return this.dirtySpots;
  }

  private recordDirtySpot(x: number, y: number, radius: number): void {
    for (const spot of this.dirtySpots) {
      if (Math.hypot(spot.x - x, spot.y - y) < 22) {
        spot.radius = Math.max(spot.radius, radius);
        return;
      }
    }
    if (this.dirtySpots.length < 48) {
      this.dirtySpots.push({ x, y, radius });
    }
  }

  /**
   * Erases decals along a sweeper bot's trail using destination-out compositing.
   */
  eraseStroke(x0: number, y0: number, x1: number, y1: number, radius: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(DECAL_TEX_SCALE, DECAL_TEX_SCALE);
    ctx.translate(DECAL_WORLD_SIZE * 0.5, DECAL_WORLD_SIZE * 0.5);
    ctx.globalCompositeOperation = 'destination-out';

    // Core clean wipe along movement segment
    ctx.strokeStyle = 'rgba(0, 0, 0, 1)';
    ctx.lineWidth = radius * 1.7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // Soft feathered outer edge at current bot position for natural scrubbing look
    const grad = ctx.createRadialGradient(x1, y1, radius * 0.65, x1, y1, radius * 1.15);
    grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x1, y1, radius * 1.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Prune dirty spots that were wiped over
    for (let i = this.dirtySpots.length - 1; i >= 0; i--) {
      const s = this.dirtySpots[i];
      if (Math.hypot(s.x - x1, s.y - y1) <= radius * 1.15) {
        this.dirtySpots.splice(i, 1);
      }
    }
  }

  /**
   * Gently fades any tiny leftover decal fringes near the very end of cleanup.
   */
  fadeRemaining(alphaAmount: number): void {
    if (alphaAmount <= 0) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(1, alphaAmount).toFixed(3)})`;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.restore();
  }

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.drawImage(
      this.canvas,
      -DECAL_WORLD_SIZE * 0.5,
      -DECAL_WORLD_SIZE * 0.5,
      DECAL_WORLD_SIZE,
      DECAL_WORLD_SIZE,
    );
  }

  private withArenaClip(clipMargin: number, drawFn: (ctx: CanvasRenderingContext2D) => void): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(DECAL_TEX_SCALE, DECAL_TEX_SCALE);
    ctx.translate(DECAL_WORLD_SIZE * 0.5, DECAL_WORLD_SIZE * 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS - clipMargin, 0, Math.PI * 2);
    ctx.clip();
    drawFn(ctx);
    ctx.restore();
  }

  stampOilSplatter(
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    heavy: boolean,
  ): void {
    this.recordDirtySpot(x + dirX * (heavy ? 12 : 8), y + dirY * (heavy ? 12 : 8), heavy ? 28 : 20);
    this.withArenaClip(4, (ctx) => {
      const drops = heavy ? 8 : 5;
      const baseAngle = Math.atan2(dirY, dirX);
      for (let i = 0; i < drops; i++) {
        const ang = baseAngle + (this.rng() - 0.5) * 1.2;
        const dist = 4 + this.rng() * (heavy ? 32 : 20);
        const px = x + Math.cos(ang) * dist;
        const py = y + Math.sin(ang) * dist;
        const r = 1.6 + this.rng() * (heavy ? 4.2 : 2.8);
        ctx.fillStyle =
          this.rng() > 0.35 ? 'rgba(5, 8, 15, 0.45)' : 'rgba(69, 26, 3, 0.32)';
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  stampScorchMark(x: number, y: number, angle: number): void {
    this.recordDirtySpot(x, y, 16);
    this.withArenaClip(4, (ctx) => {
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.fillStyle = 'rgba(5, 8, 15, 0.34)';
      ctx.beginPath();
      ctx.ellipse(-6, 0, 14, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  stampSkidScuff(x: number, y: number, vx: number, vy: number): void {
    if (Math.hypot(vx, vy) < 10) return;
    this.recordDirtySpot(x, y, 14);
    this.withArenaClip(4, (ctx) => {
      const ang = Math.atan2(vy, vx);
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.strokeStyle = 'rgba(5, 8, 15, 0.25)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-7, -7);
      ctx.lineTo(7, -7);
      ctx.moveTo(-7, 7);
      ctx.lineTo(7, 7);
      ctx.stroke();
    });
  }

  stampRingOutBurn(exitAngle: number): void {
    const ex = Math.cos(exitAngle) * (ARENA_RADIUS - 14);
    const ey = Math.sin(exitAngle) * (ARENA_RADIUS - 14);
    this.recordDirtySpot(ex, ey, 34);
    this.withArenaClip(2, (ctx) => {
      const ex = Math.cos(exitAngle) * (ARENA_RADIUS - 6);
      const ey = Math.sin(exitAngle) * (ARENA_RADIUS - 6);
      const g = ctx.createRadialGradient(ex, ey, 2, ex, ey, 34);
      g.addColorStop(0, 'rgba(5, 8, 15, 0.72)');
      g.addColorStop(0.5, 'rgba(124, 45, 18, 0.35)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ex, ey, 34, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  stampDropCrater(x: number, y: number): void {
    this.recordDirtySpot(x, y, 32);
    this.withArenaClip(4, (ctx) => {
      ctx.translate(x, y);

      // 1. Outer scorched impact dust ring
      const scorch = ctx.createRadialGradient(0, 0, 4, 0, 0, 32);
      scorch.addColorStop(0, 'rgba(4, 7, 13, 0.68)');
      scorch.addColorStop(0.55, 'rgba(10, 14, 24, 0.42)');
      scorch.addColorStop(1, 'rgba(10, 14, 24, 0)');
      ctx.fillStyle = scorch;
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.fill();

      // 2. Dented metal crater lip
      ctx.strokeStyle = 'rgba(3, 6, 12, 0.62)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, 19, 17, this.rng() * Math.PI, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0.8, 0.8, 18.5, -0.4, Math.PI * 0.85);
      ctx.stroke();

      // 3. Jagged radial impact cracks in the steel deck
      const cracks = 7;
      const baseRot = this.rng() * Math.PI * 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 0; i < cracks; i++) {
        const ang = baseRot + (i / cracks) * Math.PI * 2 + (this.rng() - 0.5) * 0.35;
        const len = 21 + this.rng() * 14;
        const midR = len * (0.48 + this.rng() * 0.14);
        const midAng = ang + (this.rng() - 0.5) * 0.26;
        const mx = Math.cos(midAng) * midR;
        const my = Math.sin(midAng) * midR;
        const ex = Math.cos(ang) * len;
        const ey = Math.sin(ang) * len;

        ctx.strokeStyle = 'rgba(3, 5, 10, 0.72)';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * 4, Math.sin(ang) * 4);
        ctx.lineTo(mx, my);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * 5 + 0.6, Math.sin(ang) * 5 + 0.6);
        ctx.lineTo(mx + 0.6, my + 0.6);
        ctx.lineTo(ex + 0.6, ey + 0.6);
        ctx.stroke();
      }

      // 4. Small soot & gravel flecks around impact rim
      for (let i = 0; i < 8; i++) {
        const ang = this.rng() * Math.PI * 2;
        const dist = 16 + this.rng() * 14;
        const r = 1.1 + this.rng() * 1.9;
        ctx.fillStyle = 'rgba(5, 8, 15, 0.42)';
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * dist, Math.sin(ang) * dist, r, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }
}
