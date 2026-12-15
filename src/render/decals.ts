import { ARENA_RADIUS, SCENE_CONFIG } from '../config';
import { mulberry32 } from '../types';

const DECAL_WORLD_SIZE = SCENE_CONFIG.decalWorldSize;
const DECAL_TEX_SCALE = SCENE_CONFIG.decalTexScale;

/**
 * Persistent offscreen layer for combat floor decals (oil, scorch, skids, rim burns, craters).
 */
export class DecalLayer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rng = mulberry32(90210);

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
