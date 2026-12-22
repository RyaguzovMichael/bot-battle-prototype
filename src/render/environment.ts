import { ARENA_RADIUS, EDGE_DANGER_THRESHOLD, PALETTE, SCENE_CONFIG } from '../config';
import { FighterState, clamp, lerpAngle, mulberry32, normalizeAngle } from '../types';
import { getCrowdChants } from '../ui/i18n';
import { getUiTheme, onUiThemeChange } from '../ui/uiTheme';
import { WorldSpriteAtlas, type WorldClutterSpriteId } from './worldSprites';

export type SpectatorKind = 'boxy' | 'cyclops' | 'spider' | 'welder';
export type EnvPropKind = 'vending' | 'charger' | 'brazier' | 'terminal';

export interface EnvProp {
  kind: EnvPropKind;
  x: number;
  y: number;
  angle: number;
  colorRgb: string;
  accentHex: string;
  phase: number;
}

export interface SpectatorSpot {
  angle: number;
  radius: number;
  x: number;
  y: number;
}

export interface SpectatorBot {
  angle: number;
  radius: number;
  x: number;
  y: number;
  facingAngle: number;
  kind: SpectatorKind;
  variant: 0 | 1;
  bodyColor: string;
  eyeColor: string;
  phase: number;
  lookJitter: number;
  scale: number;
  jumpOffset: number;
  jumpVel: number;
  armWave: number;
  excitement: number;
  weldTimer: number;
  cleaning: boolean;
  moving: boolean;
  scrubPhase: number;
}

export interface CrowdVfxEmitter {
  spawnWeldSparks(x: number, y: number, count: number): void;
  spawnChant(x: number, y: number, text: string, color: string): void;
}

const ENV_WORLD_W = SCENE_CONFIG.envWorldWidth;
const ENV_WORLD_H = SCENE_CONFIG.envWorldHeight;
const ENV_TEX_SCALE = SCENE_CONFIG.envTexScale;

const ARENA_WORLD_SIZE = SCENE_CONFIG.arenaWorldSize;
const ARENA_TEX_SCALE = SCENE_CONFIG.arenaTexScale;

const GENERATOR_X = SCENE_CONFIG.generatorX;
const GENERATOR_Y = SCENE_CONFIG.generatorY;

/**
 * Static baked scrapyard world, arena floor geometry, perimeter props (bodies),
 * and reactive spectator bots (positions, physics, and body rendering).
 * Shadows and light pools are delegated to ShadowRenderer and LightingSystem.
 */
export class EnvironmentScene {
  private envCanvas: HTMLCanvasElement;
  private arenaCanvas: HTMLCanvasElement;
  private worldSprites: WorldSpriteAtlas;
  private envProps: EnvProp[] = [];
  private spectators: SpectatorBot[] = [];
  private rng = mulberry32(90210);
  private spectatorRoundSeed = 1337;

  constructor() {
    this.envCanvas = document.createElement('canvas');
    this.envCanvas.width = ENV_WORLD_W * ENV_TEX_SCALE;
    this.envCanvas.height = ENV_WORLD_H * ENV_TEX_SCALE;

    this.arenaCanvas = document.createElement('canvas');
    this.arenaCanvas.width = ARENA_WORLD_SIZE * ARENA_TEX_SCALE;
    this.arenaCanvas.height = ARENA_WORLD_SIZE * ARENA_TEX_SCALE;

    this.worldSprites = new WorldSpriteAtlas(
      () => this.bakeStaticEnvironment(),
      () => this.bakeStaticArenaFloor(),
    );

    onUiThemeChange(() => {
      this.bakeStaticEnvironment();
      this.bakeStaticArenaFloor();
    });

    this.bakeStaticEnvironment();
    this.bakeStaticArenaFloor();
    this.initEnvironmentProps();
    this.initSpectators();
  }

  getProps(): readonly EnvProp[] {
    return this.envProps;
  }

  getSpectators(): readonly SpectatorBot[] {
    return this.spectators;
  }

  getMutableSpectators(): SpectatorBot[] {
    return this.spectators;
  }

  resetRound(): void {
    this.spectatorRoundSeed = (this.spectatorRoundSeed + 7919) >>> 0;
    this.initSpectators();
  }

  generateNextSpectatorSpots(count = this.spectators.length): SpectatorSpot[] {
    this.spectatorRoundSeed = (this.spectatorRoundSeed + 7919) >>> 0;
    return this.sampleSpectatorSpots(this.spectatorRoundSeed, count);
  }

  private bakeStaticEnvironment(): void {
    const ctx = this.envCanvas.getContext('2d');
    if (!ctx) return;

    const rand = mulberry32(4219);
    ctx.save();
    ctx.scale(ENV_TEX_SCALE, ENV_TEX_SCALE);
    ctx.translate(ENV_WORLD_W * 0.5, ENV_WORLD_H * 0.5);

    // 1. Deep scrapyard pit backdrop + tiled industrial steel/grating floor texture
    ctx.fillStyle = '#07090F';
    ctx.fillRect(-ENV_WORLD_W * 0.5, -ENV_WORLD_H * 0.5, ENV_WORLD_W, ENV_WORLD_H);

    ctx.save();
    ctx.globalAlpha = 0.28;
    const drewGround = this.worldSprites.drawGroundTiled(ctx, ENV_WORLD_W, ENV_WORLD_H, 260);
    ctx.restore();

    // Warm soot/rust radial glow around the pit (cooler & deeper in Analog)
    const pitGlow = ctx.createRadialGradient(0, 0, ARENA_RADIUS * 0.85, 0, 0, 560);
    if (drewGround) {
      pitGlow.addColorStop(0, 'rgba(18, 18, 24, 0.36)');
      pitGlow.addColorStop(0.5, 'rgba(9, 12, 19, 0.54)');
      pitGlow.addColorStop(1, 'rgba(4, 6, 11, 0.78)');
    } else {
      pitGlow.addColorStop(0, 'rgba(30, 22, 18, 0.45)');
      pitGlow.addColorStop(0.5, 'rgba(16, 14, 18, 0.35)');
      pitGlow.addColorStop(1, 'rgba(6, 8, 12, 0.55)');
    }
    ctx.fillStyle = pitGlow;
    ctx.fillRect(-ENV_WORLD_W * 0.5, -ENV_WORLD_H * 0.5, ENV_WORLD_W, ENV_WORLD_H);

    // 2. Fallback grating lines only before ground sprite loads
    if (!drewGround) {
      ctx.strokeStyle = '#111620';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = -700; x <= 700; x += 40) {
        ctx.moveTo(x, -500);
        ctx.lineTo(x, 500);
      }
      for (let y = -500; y <= 500; y += 40) {
        ctx.moveTo(-700, y);
        ctx.lineTo(700, y);
      }
      ctx.stroke();
    }

    // 3. Half-buried giant broken gears in the scrapyard pit
    const bigGears = [
      { x: 295, y: 225, size: 155, ang: 0.3, r: 115, t: 14, f: '#141923', rt: '#231A16' },
      { x: -315, y: 240, size: 132, ang: 1.7, r: 95, t: 12, f: '#131822', rt: '#261A14' },
      { x: 345, y: -195, size: 122, ang: 2.5, r: 88, t: 11, f: '#141A24', rt: '#221B17' },
    ];
    for (const g of bigGears) {
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.ang);
      ctx.globalAlpha = 0.48;
      if (!this.worldSprites.drawClutter(ctx, 'big_gear', g.size)) {
        ctx.restore();
        this.drawBrokenGear(ctx, g.x, g.y, g.r, g.t, g.f, g.rt);
        continue;
      }
      ctx.restore();
    }

    // 4. Modular scrapyard wreckage ring (containers, crates, pipes, scrap piles)
    const hullColors = ['#181F2B', '#231915', '#1C222D', '#2A1B14', '#161B24'];
    const outerKinds: readonly WorldClutterSpriteId[] = [
      'container_a',
      'container_b',
      'scrap_pile',
      'pipe_bundle',
    ];
    for (let i = 0; i < 38; i++) {
      const ang = (i / 38) * Math.PI * 2 + (rand() - 0.5) * 0.14;
      const dist = ARENA_RADIUS + 132 + rand() * 205;
      const x = Math.cos(ang) * dist;
      const y = Math.sin(ang) * dist;
      const w = 52 + rand() * 72;
      const h = 24 + rand() * 42;
      const rot = rand() * Math.PI * 2;
      const clutterKind = outerKinds[Math.floor(rand() * outerKinds.length)];

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);

      // Soft dark drop shadow beneath scrap piece
      ctx.fillStyle = 'rgba(2, 4, 10, 0.5)';
      ctx.beginPath();
      ctx.ellipse(4, 6, w * 0.48, w * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.56;
      if (!this.worldSprites.drawClutter(ctx, clutterKind, w)) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = hullColors[Math.floor(rand() * hullColors.length)];
        ctx.strokeStyle = '#05080F';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 4);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5. Diagonal rusty steel I-beams overhanging the scrapyard
    const beams = [
      { x: -395, y: 265, len: 220, ang: -0.45 },
      { x: 405, y: -255, len: 230, ang: 0.52 },
      { x: 395, y: 275, len: 200, ang: 2.3 },
    ];
    for (const b of beams) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.ang);
      ctx.fillStyle = 'rgba(2, 4, 10, 0.55)';
      ctx.fillRect(-b.len * 0.48 + 5, -14 + 7, b.len * 0.96, 28);
      ctx.globalAlpha = 0.62;
      if (!this.worldSprites.drawClutter(ctx, 'i_beam', b.len)) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#1E1A19';
        ctx.strokeStyle = '#05080F';
        ctx.lineWidth = 2;
        ctx.fillRect(-b.len * 0.5, -10, b.len, 20);
        ctx.strokeRect(-b.len * 0.5, -10, b.len, 20);
        ctx.fillStyle = '#2E1F18';
        ctx.fillRect(-b.len * 0.5, -3, b.len, 6);
      }
      ctx.restore();
    }

    // 6. Scattered scrap tires & small metal heaps outside spectator ring
    for (let i = 0; i < 20; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = ARENA_RADIUS + 110 + rand() * 140;
      const x = Math.cos(ang) * dist;
      const y = Math.sin(ang) * dist;
      const size = 20 + rand() * 18;
      const kind: WorldClutterSpriteId = rand() > 0.35 ? 'tire_stack' : 'scrap_pile';
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rand() * Math.PI * 2);
      ctx.fillStyle = 'rgba(2, 4, 10, 0.46)';
      ctx.beginPath();
      ctx.arc(3, 4, size * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.58;
      if (!this.worldSprites.drawClutter(ctx, kind, size)) {
        ctx.globalAlpha = 1;
        const r = size * 0.42;
        ctx.fillStyle = rand() > 0.5 ? '#2D1E17' : '#1B2430';
        ctx.strokeStyle = '#05080F';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 7. Abyss moat ring immediately around the suspended platform
    const moatGrad = ctx.createRadialGradient(
      0,
      0,
      ARENA_RADIUS - 4,
      0,
      0,
      ARENA_RADIUS + 46,
    );
    moatGrad.addColorStop(0, 'rgba(3, 5, 10, 0.95)');
    moatGrad.addColorStop(0.65, 'rgba(6, 9, 15, 0.88)');
    moatGrad.addColorStop(1, 'rgba(11, 14, 20, 0)');
    ctx.fillStyle = moatGrad;
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS + 48, 0, Math.PI * 2);
    ctx.fill();

    // 8. Improvised rebar & cable perimeter fence at r = ARENA_RADIUS + 44
    const fenceR = ARENA_RADIUS + 44;
    const postCount = 18;
    ctx.strokeStyle = '#2D2420';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < postCount; i++) {
      const a1 = (i / postCount) * Math.PI * 2;
      const a2 = ((i + 1) / postCount) * Math.PI * 2;
      const x1 = Math.cos(a1) * fenceR;
      const y1 = Math.sin(a1) * fenceR;
      const x2 = Math.cos(a2) * fenceR;
      const y2 = Math.sin(a2) * fenceR;
      const midA = (a1 + a2) * 0.5;
      const sagR = fenceR - 5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(Math.cos(midA) * sagR, Math.sin(midA) * sagR, x2, y2);
      ctx.stroke();
    }
    for (let i = 0; i < postCount; i++) {
      const a = (i / postCount) * Math.PI * 2;
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#05080F';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * fenceR, Math.sin(a) * fenceR, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 9. Thick static power cables & Corner Generator Rig
    this.drawStaticPowerCables(ctx);
    this.drawGeneratorRig(ctx);

    // 10. Analog cool-slate pit darkness falloff so outer wreckage recedes into oppressive gloom
    if (getUiTheme() === 'analog') {
      const outerSink = ctx.createRadialGradient(0, 0, ARENA_RADIUS + 18, 0, 0, 620);
      outerSink.addColorStop(0, 'rgba(6, 10, 18, 0.22)');
      outerSink.addColorStop(0.42, 'rgba(5, 8, 16, 0.44)');
      outerSink.addColorStop(0.78, 'rgba(4, 6, 12, 0.62)');
      outerSink.addColorStop(1, 'rgba(3, 5, 10, 0.74)');
      ctx.fillStyle = outerSink;
      ctx.fillRect(-ENV_WORLD_W * 0.5, -ENV_WORLD_H * 0.5, ENV_WORLD_W, ENV_WORLD_H);
    }

    ctx.restore();
  }

  private drawBrokenGear(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    teeth: number,
    fill: string,
    rustTint: string,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = fill;
    ctx.strokeStyle = '#05080F';
    ctx.lineWidth = 2.5;

    ctx.beginPath();
    const arcSpan = Math.PI * 1.25;
    for (let i = 0; i <= teeth; i++) {
      const a = (i / teeth) * arcSpan;
      const outer = i % 2 === 0 ? r + 10 : r;
      const px = Math.cos(a) * outer;
      const py = Math.sin(a) * outer;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.lineTo(Math.cos(arcSpan) * (r * 0.55), Math.sin(arcSpan) * (r * 0.55));
    ctx.arc(0, 0, r * 0.55, arcSpan, 0, true);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = rustTint;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, 0.2, arcSpan - 0.2);
    ctx.stroke();
    ctx.restore();
  }

  private drawStaticPowerCables(ctx: CanvasRenderingContext2D): void {
    const targets = [
      { tx: Math.cos(-2.55) * ARENA_RADIUS, ty: Math.sin(-2.55) * ARENA_RADIUS, cx: -275, cy: -115 },
      { tx: Math.cos(-2.22) * ARENA_RADIUS, ty: Math.sin(-2.22) * ARENA_RADIUS, cx: -215, cy: -215 },
    ];
    for (const c of targets) {
      ctx.strokeStyle = '#05080F';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(GENERATOR_X + 20, GENERATOR_Y + 14);
      ctx.quadraticCurveTo(c.cx, c.cy, c.tx, c.ty);
      ctx.stroke();

      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(GENERATOR_X + 20, GENERATOR_Y + 14);
      ctx.quadraticCurveTo(c.cx, c.cy, c.tx, c.ty);
      ctx.stroke();
    }
  }

  private drawGeneratorRig(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.translate(GENERATOR_X, GENERATOR_Y);
    ctx.rotate(-0.22);

    ctx.fillStyle = 'rgba(2, 4, 10, 0.6)';
    ctx.beginPath();
    ctx.roundRect(-32, -18, 70, 46, 7);
    ctx.fill();

    if (this.worldSprites.drawProp(ctx, 'generator')) {
      ctx.restore();
      return;
    }

    ctx.fillStyle = '#1E2430';
    ctx.strokeStyle = '#05080F';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-34, -22, 68, 44, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#3B2316';
    ctx.fillRect(-26, -15, 24, 30);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.5)';
    for (let i = -24; i < -4; i += 8) {
      ctx.fillRect(i, -15, 4, 5);
    }

    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    for (const cy of [-9, 9]) {
      ctx.beginPath();
      ctx.arc(14, cy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private bakeStaticArenaFloor(): void {
    const ctx = this.arenaCanvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, this.arenaCanvas.width, this.arenaCanvas.height);

    const rand = mulberry32(7731);
    ctx.save();
    ctx.scale(ARENA_TEX_SCALE, ARENA_TEX_SCALE);
    ctx.translate(ARENA_WORLD_SIZE * 0.5, ARENA_WORLD_SIZE * 0.5);

    if (this.worldSprites.drawArenaPlatform(ctx, ARENA_RADIUS)) {
      // Deep cool-slate steel tint + radial edge falloff so spotlights & electric rim carve through gloom
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, ARENA_RADIUS, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = 'rgba(8, 14, 26, 0.48)';
      ctx.fillRect(-ARENA_RADIUS, -ARENA_RADIUS, ARENA_RADIUS * 2, ARENA_RADIUS * 2);

      const floorFalloff = ctx.createRadialGradient(0, 0, ARENA_RADIUS * 0.16, 0, 0, ARENA_RADIUS);
      floorFalloff.addColorStop(0, 'rgba(5, 9, 18, 0.02)');
      floorFalloff.addColorStop(0.62, 'rgba(5, 9, 18, 0.14)');
      floorFalloff.addColorStop(1, 'rgba(3, 6, 13, 0.36)');
      ctx.fillStyle = floorFalloff;
      ctx.fillRect(-ARENA_RADIUS, -ARENA_RADIUS, ARENA_RADIUS * 2, ARENA_RADIUS * 2);

      // Subtle worn stencil "09" in center circle
      ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.font = '900 32px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('09', 0, 2);
      ctx.restore();

      ctx.restore();
      return;
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS, 0, Math.PI * 2);
    ctx.clip();

    // Base magnetic lift floor
    ctx.fillStyle = PALETTE.arenaFloor;
    ctx.fillRect(-ARENA_RADIUS, -ARENA_RADIUS, ARENA_RADIUS * 2, ARENA_RADIUS * 2);

    // Welded radial steel plate sectors
    const sectors = 8;
    for (let i = 0; i < sectors; i++) {
      const a0 = (i / sectors) * Math.PI * 2;
      const a1 = ((i + 1) / sectors) * Math.PI * 2;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.015)' : 'rgba(0,0,0,0.06)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, ARENA_RADIUS, a0, a1);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#121720';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a0) * 48, Math.sin(a0) * 48);
      ctx.lineTo(Math.cos(a0) * ARENA_RADIUS, Math.sin(a0) * ARENA_RADIUS);
      ctx.stroke();
    }

    // Subtle weathered rust blotches & oil grime
    for (let i = 0; i < 16; i++) {
      const a = rand() * Math.PI * 2;
      const d = 25 + rand() * (ARENA_RADIUS - 45);
      const r = 14 + rand() * 34;
      const px = Math.cos(a) * d;
      const py = Math.sin(a) * d;
      const g = ctx.createRadialGradient(px, py, 2, px, py, r);
      const isRust = rand() > 0.45;
      g.addColorStop(0, isRust ? 'rgba(124, 45, 18, 0.14)' : 'rgba(5, 8, 15, 0.18)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Old combat scratches on steel floor
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 30; i++) {
      const a = rand() * Math.PI * 2;
      const d = rand() * (ARENA_RADIUS - 35);
      const sx = Math.cos(a) * d;
      const sy = Math.sin(a) * d;
      const sa = rand() * Math.PI;
      const len = 10 + rand() * 26;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(sa) * len, sy + Math.sin(sa) * len);
      ctx.stroke();
    }

    // Faded painted hazard warning chevrons near edge
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.14)';
    ctx.lineWidth = 9;
    ctx.setLineDash([12, 12]);
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS - 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Polygon concentric markings
    ctx.strokeStyle = PALETTE.arenaMarkings;
    ctx.lineWidth = 1.6;
    for (const r of [ARENA_RADIUS * 0.85, ARENA_RADIUS * 0.55, 48]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crosshair lines
    ctx.beginPath();
    ctx.moveTo(-ARENA_RADIUS + 14, 0);
    ctx.lineTo(-48, 0);
    ctx.moveTo(48, 0);
    ctx.lineTo(ARENA_RADIUS - 14, 0);
    ctx.moveTo(0, -ARENA_RADIUS + 14);
    ctx.lineTo(0, -48);
    ctx.moveTo(0, 48);
    ctx.lineTo(0, ARENA_RADIUS - 14);
    ctx.stroke();

    // Worn stencil "09" in center circle
    ctx.save();
    ctx.fillStyle = 'rgba(148, 163, 184, 0.06)';
    ctx.font = '900 34px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('09', 0, 2);
    ctx.restore();

    // Rivets along outer plate seams
    ctx.fillStyle = '#0B0E14';
    for (let i = 0; i < sectors; i++) {
      const a = (i / sectors) * Math.PI * 2 + 0.04;
      for (const rr of [76, 145, 198]) {
        ctx.beginPath();
        ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore(); // unclip arena circle

    // Jury-rigged steel clamp brackets holding neon tubes around rim
    for (let i = 0; i < SCENE_CONFIG.rimSegments; i++) {
      const a = (i / SCENE_CONFIG.rimSegments) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#05080F';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(ARENA_RADIUS - 5, -5, 11, 10, 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  private initEnvironmentProps(): void {
    this.envProps = [
      { kind: 'vending', x: -365, y: -55, angle: 0.14, colorRgb: '244, 114, 182', accentHex: '#F472B6', phase: 0.4 },
      { kind: 'charger', x: -350, y: 115, angle: -0.32, colorRgb: '74, 222, 128', accentHex: '#4ADE80', phase: 1.2 },
      { kind: 'brazier', x: -290, y: 235, angle: 0, colorRgb: '251, 146, 60', accentHex: '#FB923C', phase: 2.1 },
      { kind: 'vending', x: 370, y: -40, angle: Math.PI - 0.18, colorRgb: '56, 189, 248', accentHex: '#38BDF8', phase: 2.8 },
      { kind: 'charger', x: 345, y: 130, angle: Math.PI + 0.35, colorRgb: '74, 222, 128', accentHex: '#4ADE80', phase: 3.7 },
      { kind: 'brazier', x: 285, y: -175, angle: 0, colorRgb: '251, 146, 60', accentHex: '#FB923C', phase: 5.1 },
      { kind: 'terminal', x: -115, y: -315, angle: Math.PI * 0.52, colorRgb: '56, 189, 248', accentHex: '#38BDF8', phase: 1.6 },
      { kind: 'charger', x: 135, y: -318, angle: Math.PI * 0.45, colorRgb: '74, 222, 128', accentHex: '#4ADE80', phase: 4.9 },
      { kind: 'brazier', x: 175, y: 285, angle: 0, colorRgb: '251, 146, 60', accentHex: '#FB923C', phase: 0.7 },
      { kind: 'terminal', x: -145, y: 312, angle: -Math.PI * 0.46, colorRgb: '244, 114, 182', accentHex: '#F472B6', phase: 3.3 },
    ];
  }

  private sampleSpectatorSpots(seed: number, count: number): SpectatorSpot[] {
    const rand = mulberry32(seed);
    const clusterCount = 7 + Math.floor(rand() * 3);
    const clusterCenters: number[] = [];
    const baseOffset = rand() * Math.PI * 2;
    for (let c = 0; c < clusterCount; c++) {
      const ang = baseOffset + (c / clusterCount) * Math.PI * 2 + (rand() - 0.5) * 0.45;
      clusterCenters.push(normalizeAngle(ang));
    }

    const spots: SpectatorSpot[] = [];
    let attempts = 0;
    while (spots.length < count && attempts < 600) {
      attempts += 1;
      const useCluster = rand() < 0.76;
      const baseAngle = useCluster
        ? clusterCenters[Math.floor(rand() * clusterCenters.length)]
        : rand() * Math.PI * 2 - Math.PI;
      const spread = useCluster ? (rand() + rand() - 1) * 0.42 : 0;
      const angle = normalizeAngle(baseAngle + spread);

      const depthRoll = rand();
      const radius =
        depthRoll < 0.45
          ? ARENA_RADIUS + 46 + rand() * 28
          : depthRoll < 0.82
            ? ARENA_RADIUS + 74 + rand() * 44
            : ARENA_RADIUS + 118 + rand() * 48;

      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;

      if (Math.hypot(x - GENERATOR_X, y - GENERATOR_Y) < 52) continue;
      if (Math.hypot(x + 295, y + 265) < 38 || Math.hypot(x - 295, y + 265) < 38) continue;

      let blocked = false;
      for (const p of this.envProps) {
        if (Math.hypot(x - p.x, y - p.y) < 36) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      for (const other of spots) {
        if (Math.hypot(x - other.x, y - other.y) < 25) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      spots.push({ angle, radius, x, y });
    }
    return spots;
  }

  private initSpectators(): void {
    const rand = mulberry32(this.spectatorRoundSeed ^ 0x5a5a);
    const count = SCENE_CONFIG.spectatorCount;
    const kinds: SpectatorKind[] = ['boxy', 'cyclops', 'spider', 'welder'];
    const bodyColors = ['#293241', '#3B2820', '#232B38', '#332D29', '#1F2A36'];
    const eyeColors = ['#FCD34D', '#38BDF8', '#4ADE80', '#FB923C', '#F472B6'];

    const spots = this.sampleSpectatorSpots(this.spectatorRoundSeed, count);
    this.spectators = spots.map((spot) => {
      const lookJitter = (rand() - 0.5) * 0.42;
      return {
        angle: spot.angle,
        radius: spot.radius,
        x: spot.x,
        y: spot.y,
        facingAngle: normalizeAngle(Math.atan2(-spot.y, -spot.x) + lookJitter),
        kind: kinds[Math.floor(rand() * kinds.length)],
        variant: rand() < 0.5 ? 0 : 1,
        bodyColor: bodyColors[Math.floor(rand() * bodyColors.length)],
        eyeColor: eyeColors[Math.floor(rand() * eyeColors.length)],
        phase: rand() * Math.PI * 2,
        lookJitter,
        scale: 0.74 + rand() * 0.34,
        jumpOffset: 0,
        jumpVel: 0,
        armWave: 0,
        excitement: 0,
        weldTimer: rand() * 1.4,
        cleaning: false,
        moving: false,
        scrubPhase: rand() * Math.PI * 2,
      };
    });
  }

  triggerExcitement(
    intensity: number,
    worldX: number,
    worldY: number,
    kind: 'hit' | 'block' | 'ring_out',
    vfx: CrowdVfxEmitter,
  ): void {
    const words = getCrowdChants(kind);

    let chanted = false;
    for (const s of this.spectators) {
      const d = Math.hypot(s.x - worldX, s.y - worldY);
      const proximity = kind === 'ring_out' ? 1 : clamp(1 - d / 560, 0.2, 1);
      const boost = intensity * proximity;
      s.excitement = Math.max(s.excitement, boost);
      if (boost > 0.45) {
        s.jumpVel = Math.max(s.jumpVel, 38 + boost * 42 * this.rng());
      }
      if (!chanted && boost > 0.6 && this.rng() < 0.35) {
        chanted = true;
        vfx.spawnChant(
          s.x,
          s.y - 14,
          words[Math.floor(this.rng() * words.length)],
          kind === 'ring_out' ? '#FCD34D' : s.eyeColor,
        );
      }
    }
  }

  update(
    dt: number,
    blue: FighterState,
    red: FighterState,
    totalTime: number,
    vfx: CrowdVfxEmitter,
    cleanupActive = false,
  ): void {
    const blueNear = !blue.ringOut && Math.hypot(blue.x, blue.y) > EDGE_DANGER_THRESHOLD;
    const redNear = !red.ringOut && Math.hypot(red.x, red.y) > EDGE_DANGER_THRESHOLD;
    const focusX = (blue.x + red.x) * 0.5;
    const focusY = (blue.y + red.y) * 0.5;

    for (const s of this.spectators) {
      s.excitement = Math.max(0, s.excitement - dt * 0.75);

      if (!cleanupActive) {
        s.cleaning = false;
        s.moving = false;
        if (s.jumpOffset > 0 || s.jumpVel !== 0) {
          s.jumpVel -= 260 * dt;
          s.jumpOffset += s.jumpVel * dt;
          if (s.jumpOffset <= 0) {
            s.jumpOffset = 0;
            s.jumpVel = 0;
          }
        }

        let localTension = 0;
        if (blueNear) {
          const d = Math.hypot(s.x - blue.x, s.y - blue.y);
          if (d < 150) localTension = Math.max(localTension, 1 - d / 150);
        }
        if (redNear) {
          const d = Math.hypot(s.x - red.x, s.y - red.y);
          if (d < 150) localTension = Math.max(localTension, 1 - d / 150);
        }

        s.armWave = Math.sin(totalTime * (4.5 + s.excitement * 9 + localTension * 6) + s.phase);
        const targetFacing =
          Math.atan2(focusY - s.y, focusX - s.x) +
          s.lookJitter * (1 - s.excitement * 0.7);
        s.facingAngle = lerpAngle(s.facingAngle, targetFacing, 1 - Math.exp(-10 * dt));
      }

      if (s.kind === 'welder') {
        s.weldTimer -= dt * (1 + s.excitement * 2.5 + (s.cleaning ? 2.2 : 0));
        if (s.weldTimer <= 0) {
          s.weldTimer = 0.6 + this.rng() * 1.4;
          vfx.spawnWeldSparks(s.x, s.y - 6 - s.jumpOffset, s.excitement > 0.4 || s.cleaning ? 4 : 2);
        }
      }
    }
  }

  drawBackdrop(ctx: CanvasRenderingContext2D): void {
    ctx.drawImage(
      this.envCanvas,
      -ENV_WORLD_W * 0.5,
      -ENV_WORLD_H * 0.5,
      ENV_WORLD_W,
      ENV_WORLD_H,
    );
  }

  drawArenaFloor(ctx: CanvasRenderingContext2D): void {
    ctx.drawImage(
      this.arenaCanvas,
      -ARENA_WORLD_SIZE * 0.5,
      -ARENA_WORLD_SIZE * 0.5,
      ARENA_WORLD_SIZE,
      ARENA_WORLD_SIZE,
    );
  }

  drawProps(ctx: CanvasRenderingContext2D, totalTime: number): void {
    for (const p of this.envProps) {
      const pulse = 0.82 + 0.18 * Math.sin(totalTime * 2.8 + p.phase);
      const glitch =
        Math.sin(totalTime * 19 + p.phase * 3.1) > 0.94 &&
        Math.cos(totalTime * 6.3 + p.phase) > 0.25
          ? 0.32
          : 1;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);

      if (p.kind === 'vending') {
        if (!this.worldSprites.drawProp(ctx, 'vending')) {
          ctx.fillStyle = '#1E293B';
          ctx.strokeStyle = '#05080F';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(-14, -22, 26, 44, 4);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#0F172A';
          ctx.fillRect(-10, -16, 12, 32);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
          ctx.lineWidth = 1;
          for (let y = -12; y <= 12; y += 6) {
            ctx.beginPath();
            ctx.moveTo(-8, y);
            ctx.lineTo(0, y);
            ctx.stroke();
          }
        }

        ctx.fillStyle = `rgba(${p.colorRgb}, ${(0.88 * glitch).toFixed(3)})`;
        ctx.fillRect(5, -16, 5, 20);

        ctx.fillStyle = '#FCD34D';
        ctx.globalAlpha = 0.78 * pulse;
        ctx.fillRect(6, 9, 3, 2);
        ctx.fillRect(6, 13, 3, 2);
        ctx.globalAlpha = 1;
      } else if (p.kind === 'charger') {
        if (!this.worldSprites.drawProp(ctx, 'charger')) {
          ctx.fillStyle = '#161E2B';
          ctx.strokeStyle = '#05080F';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(-16, -20, 32, 40, 5);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
          ctx.fillRect(10, -15, 3, 30);

          ctx.fillStyle = '#263244';
          ctx.beginPath();
          ctx.roundRect(-13, -14, 15, 28, 3);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#475569';
          ctx.fillRect(4, -9, 4, 6);
          ctx.fillRect(4, 3, 4, 6);
        }

        const chargeStep = Math.floor((totalTime * 2.2 + p.phase) % 5);
        for (let b = 0; b < 4; b++) {
          const lit = b < chargeStep;
          ctx.fillStyle = lit ? `rgba(${p.colorRgb}, 0.95)` : 'rgba(15, 23, 42, 0.85)';
          ctx.fillRect(-9, 8 - b * 6, 8, 3.5);
        }
      } else if (p.kind === 'brazier') {
        if (!this.worldSprites.drawProp(ctx, 'brazier')) {
          ctx.fillStyle = '#2A1D17';
          ctx.strokeStyle = '#05080F';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 13, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        const f1 = 0.78 + 0.22 * Math.sin(totalTime * 19 + p.phase);
        const f2 = 0.75 + 0.25 * Math.cos(totalTime * 27 + p.phase);
        ctx.fillStyle = '#9A3412';
        ctx.beginPath();
        ctx.arc(0, 0, 8.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#F97316';
        ctx.beginPath();
        ctx.arc(Math.sin(totalTime * 14 + p.phase) * 1.4, 0, 5.8 * f1, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FDE68A';
        ctx.beginPath();
        ctx.arc(0, Math.cos(totalTime * 18 + p.phase) * 1.2, 3.0 * f2, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'terminal') {
        if (!this.worldSprites.drawProp(ctx, 'terminal')) {
          ctx.fillStyle = '#1E293B';
          ctx.strokeStyle = '#05080F';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(-11, -16, 22, 32, 3);
          ctx.fill();
          ctx.stroke();
        }

        ctx.fillStyle = `rgba(${p.colorRgb}, ${(0.76 * glitch).toFixed(3)})`;
        ctx.fillRect(1.5, -11, 6, 22);

        const barY = -9 + ((totalTime * 16 + p.phase * 7) % 16);
        ctx.fillStyle = '#FFFFFF';
        ctx.globalAlpha = 0.75 * glitch;
        ctx.fillRect(2, barY, 5, 2.2);
        ctx.globalAlpha = 1;

        ctx.fillStyle = Math.sin(totalTime * 5 + p.phase) > 0 ? '#4ADE80' : '#0F172A';
        ctx.beginPath();
        ctx.arc(-5, -9, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  drawSpectators(
    ctx: CanvasRenderingContext2D,
    _blue: FighterState,
    _red: FighterState,
    totalTime: number,
  ): void {
    for (const s of this.spectators) {
      const look = s.facingAngle;
      const bob = s.moving
        ? Math.sin(totalTime * 18 + s.phase) * 0.9
        : Math.sin(totalTime * 2.6 + s.phase) * 1.4;
      const drawY = s.y - s.jumpOffset + bob;
      const hopScale = s.scale * (1 + s.jumpOffset * 0.012);

      ctx.save();
      ctx.translate(s.x, drawY);
      ctx.rotate(look);
      ctx.scale(hopScale, hopScale);

      // Front sweeper/scrubber bar when cleaning the arena floor
      if (s.cleaning) {
        const sweep = Math.sin(s.scrubPhase) * 3.2;
        ctx.save();
        if (getUiTheme() === 'analog') {
          // Warm amber maintenance headlight beam cutting through the powered-down arena
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const beamGrad = ctx.createRadialGradient(12, 0, 2, 26, 0, 34);
          beamGrad.addColorStop(0, 'rgba(253, 224, 71, 0.30)');
          beamGrad.addColorStop(0.55, 'rgba(245, 158, 11, 0.14)');
          beamGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
          ctx.fillStyle = beamGrad;
          ctx.beginPath();
          ctx.moveTo(10, -5);
          ctx.lineTo(48, -22);
          ctx.lineTo(48, 22);
          ctx.lineTo(10, 5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = 'rgba(252, 211, 77, 0.22)';
        ctx.beginPath();
        ctx.ellipse(11, sweep * 0.35, 5.5, 11.5, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#B45309';
        ctx.strokeStyle = '#05080F';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(8.5, -10.5 + sweep * 0.4, 4.5, 21, 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#FCD34D';
        ctx.lineWidth = 1.2;
        for (let by = -8; by <= 8; by += 4) {
          ctx.beginPath();
          ctx.moveTo(12.5, by + sweep * 0.4);
          ctx.lineTo(15.2, by + sweep * 0.7);
          ctx.stroke();
        }
        ctx.restore();
      }

      const wave = s.armWave * (3 + s.excitement * 5 + (s.cleaning ? 3 : 0));

      if (s.kind === 'boxy') {
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#05080F';
        ctx.lineWidth = 1.6;
        ctx.fillRect(3, -12.5 - wave * 0.4, 6.5, 3);
        ctx.strokeRect(3, -12.5 - wave * 0.4, 6.5, 3);
        ctx.fillRect(3, 9.5 + wave * 0.4, 6.5, 3);
        ctx.strokeRect(3, 9.5 + wave * 0.4, 6.5, 3);

        if (!this.worldSprites.drawSpectator(ctx, 'boxy', s.variant)) {
          ctx.fillStyle = s.bodyColor;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(-8, -10, 16, 20, 4);
          ctx.fill();
          ctx.stroke();
        }

        ctx.fillStyle = s.eyeColor;
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.arc(4.8, -3.2, 4.0, 0, Math.PI * 2);
        ctx.arc(4.8, 3.2, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(4.8, -3.2, 2.0, 0, Math.PI * 2);
        ctx.arc(4.8, 3.2, 1.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (s.kind === 'cyclops') {
        if (!this.worldSprites.drawSpectator(ctx, 'cyclops', s.variant)) {
          ctx.fillStyle = s.bodyColor;
          ctx.strokeStyle = '#05080F';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        ctx.fillStyle = s.eyeColor;
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.arc(4.4, 0, 5.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(4.4, 0, 2.9, 0, Math.PI * 2);
        ctx.fill();
      } else if (s.kind === 'spider') {
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(2, -7);
        ctx.lineTo(9, -11 - wave * 0.5);
        ctx.moveTo(2, 7);
        ctx.lineTo(9, 11 + wave * 0.5);
        ctx.stroke();

        if (!this.worldSprites.drawSpectator(ctx, 'spider', s.variant)) {
          ctx.fillStyle = s.bodyColor;
          ctx.strokeStyle = '#05080F';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-7, -9);
          ctx.lineTo(7, -6);
          ctx.lineTo(9, 0);
          ctx.lineTo(7, 6);
          ctx.lineTo(-7, 9);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        ctx.fillStyle = s.eyeColor;
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.arc(4.8, -2.5, 3.2, 0, Math.PI * 2);
        ctx.arc(4.8, 2.5, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillRect(3.8, -3.6, 2.2, 2.2);
        ctx.fillRect(3.8, 1.4, 2.2, 2.2);
      } else {
        if (!this.worldSprites.drawSpectator(ctx, 'welder', s.variant)) {
          ctx.fillStyle = s.bodyColor;
          ctx.strokeStyle = '#05080F';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(-7, -8, 14, 16, 5);
          ctx.fill();
          ctx.stroke();
        }

        ctx.fillStyle = s.eyeColor;
        ctx.fillRect(3.2, -2.8, 2.6, 5.6);

        const torchFlicker = 0.6 + 0.4 * Math.sin(totalTime * 29 + s.phase);
        const ty = 6.8 + wave * 0.35;
        ctx.fillStyle = '#F59E0B';
        ctx.globalAlpha = 0.3 * torchFlicker;
        ctx.beginPath();
        ctx.arc(9.5, ty, 5.2 * torchFlicker, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#FCD34D';
        ctx.beginPath();
        ctx.arc(9.5, ty, 2.2 * torchFlicker, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }
}
