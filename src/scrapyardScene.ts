import {
  ARENA_RADIUS,
  EDGE_DANGER_THRESHOLD,
  FIGHTER_RADIUS,
  FighterState,
  PALETTE,
  clamp,
  normalizeAngle,
} from './types';

type SpectatorKind = 'boxy' | 'cyclops' | 'spider' | 'welder';

interface RimSegmentState {
  index: number;
  a0: number;
  a1: number;
  midAngle: number;
  baseOffsets: number[];
  tremorCooldown: number;
  tremorRemaining: number;
  tremorDuration: number;
  tremorSeed: number;
}

interface SegmentDangerInfo {
  danger: number;
  proximity: number;
  target: FighterState | null;
}

interface SpectatorBot {
  angle: number;
  radius: number;
  x: number;
  y: number;
  kind: SpectatorKind;
  bodyColor: string;
  eyeColor: string;
  phase: number;
  scale: number;
  jumpOffset: number;
  jumpVel: number;
  armWave: number;
  excitement: number;
  weldTimer: number;
}

interface WeldingSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  color: string;
}

interface CrowdChant {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  age: number;
  life: number;
}

const ENV_WORLD_W = 1400;
const ENV_WORLD_H = 1000;
const ENV_TEX_SCALE = 2;

const ARENA_WORLD_SIZE = 540;
const ARENA_TEX_SCALE = 2;

const DECAL_WORLD_SIZE = 480;
const DECAL_TEX_SCALE = 2;

const RIM_SEGMENTS = 12;
const RIM_SEGMENT_GAP = 0.045;
const RIM_ARC_STEPS = 8;

const GENERATOR_X = -345;
const GENERATOR_Y = -205;

const CHANT_WORDS_HIT = ['!!', 'CRUNCH!', '>>', 'SMASH!'];
const CHANT_WORDS_BLOCK = ['CLANG!', 'SPARK!', 'HOLD!'];
const CHANT_WORDS_RINGOUT = ['OUT!!', 'DOWN!', 'SCRAP!!', 'BOOM!'];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Draws a crisp two-pass electric zigzag polyline (soft outer glow + white-hot core)
 * without expensive per-segment shadowBlur.
 */
export function drawLightningPolyline(
  ctx: CanvasRenderingContext2D,
  points: ReadonlyArray<{ x: number; y: number }>,
  outerColor: string,
  coreColor: string,
  coreWidth = 1.4,
  alpha = 0.9,
): void {
  if (points.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i].x, points[i].y);
  }

  ctx.strokeStyle = outerColor;
  ctx.globalAlpha = alpha * 0.42;
  ctx.lineWidth = coreWidth * 3.1;
  ctx.stroke();

  ctx.strokeStyle = coreColor;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = coreWidth;
  ctx.stroke();
  ctx.restore();
}

export function drawLightningBolt(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  jitter: number,
  segments: number,
  seed: number,
  outerColor: string,
  coreColor: string,
  coreWidth = 1.5,
  alpha = 0.92,
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.max(0.001, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const points: Array<{ x: number; y: number }> = [{ x: x1, y: y1 }];
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const n = Math.sin(seed * 13.7 + i * 7.3) * Math.cos(seed * 5.1 + i * 11.9);
    const off = n * jitter;
    points.push({
      x: x1 + dx * t + nx * off,
      y: y1 + dy * t + ny * off,
    });
  }
  points.push({ x: x2, y: y2 });
  drawLightningPolyline(ctx, points, outerColor, coreColor, coreWidth, alpha);
}

export class ScrapyardScene {
  private envCanvas: HTMLCanvasElement;
  private arenaCanvas: HTMLCanvasElement;
  private decalCanvas: HTMLCanvasElement;
  private decalCtx: CanvasRenderingContext2D;

  private spectators: SpectatorBot[] = [];
  private weldSparks: WeldingSpark[] = [];
  private chants: CrowdChant[] = [];
  private rimSegments: RimSegmentState[] = [];
  private rng = mulberry32(90210);
  private rimRng = mulberry32(5150);

  constructor() {
    this.envCanvas = document.createElement('canvas');
    this.envCanvas.width = ENV_WORLD_W * ENV_TEX_SCALE;
    this.envCanvas.height = ENV_WORLD_H * ENV_TEX_SCALE;

    this.arenaCanvas = document.createElement('canvas');
    this.arenaCanvas.width = ARENA_WORLD_SIZE * ARENA_TEX_SCALE;
    this.arenaCanvas.height = ARENA_WORLD_SIZE * ARENA_TEX_SCALE;

    this.decalCanvas = document.createElement('canvas');
    this.decalCanvas.width = DECAL_WORLD_SIZE * DECAL_TEX_SCALE;
    this.decalCanvas.height = DECAL_WORLD_SIZE * DECAL_TEX_SCALE;
    const dCtx = this.decalCanvas.getContext('2d');
    if (!dCtx) throw new Error('Failed to create decal context');
    this.decalCtx = dCtx;

    this.bakeStaticEnvironment();
    this.bakeStaticArenaFloor();
    this.initSpectators();
    this.initRimSegments();
  }

  private initRimSegments(): void {
    const rand = mulberry32(5150);
    this.rimSegments = [];
    for (let i = 0; i < RIM_SEGMENTS; i++) {
      const a0 = (i / RIM_SEGMENTS) * Math.PI * 2 + RIM_SEGMENT_GAP;
      const a1 = ((i + 1) / RIM_SEGMENTS) * Math.PI * 2 - RIM_SEGMENT_GAP;
      const midAngle = (a0 + a1) * 0.5;
      const baseOffsets: number[] = [];
      for (let k = 0; k <= RIM_ARC_STEPS; k++) {
        if (k === 0 || k === RIM_ARC_STEPS) {
          baseOffsets.push(0);
        } else {
          const sign = (k + i) % 2 === 0 ? 1 : -1;
          baseOffsets.push(sign * (1.6 + rand() * 1.2));
        }
      }
      this.rimSegments.push({
        index: i,
        a0,
        a1,
        midAngle,
        baseOffsets,
        tremorCooldown: 0.2 + rand() * 2.4,
        tremorRemaining: 0,
        tremorDuration: 0.3,
        tremorSeed: Math.floor(rand() * 10000),
      });
    }
  }

  private bakeStaticEnvironment(): void {
    const ctx = this.envCanvas.getContext('2d');
    if (!ctx) return;

    const rand = mulberry32(4219);
    ctx.save();
    ctx.scale(ENV_TEX_SCALE, ENV_TEX_SCALE);
    ctx.translate(ENV_WORLD_W * 0.5, ENV_WORLD_H * 0.5);

    // 1. Deep scrapyard pit backdrop
    ctx.fillStyle = '#080A0F';
    ctx.fillRect(-ENV_WORLD_W * 0.5, -ENV_WORLD_H * 0.5, ENV_WORLD_W, ENV_WORLD_H);

    // Subtle warm soot/rust radial glow around the pit
    const pitGlow = ctx.createRadialGradient(0, 0, ARENA_RADIUS * 0.85, 0, 0, 560);
    pitGlow.addColorStop(0, 'rgba(30, 22, 18, 0.55)');
    pitGlow.addColorStop(0.5, 'rgba(20, 17, 19, 0.35)');
    pitGlow.addColorStop(1, 'rgba(8, 10, 15, 0)');
    ctx.fillStyle = pitGlow;
    ctx.fillRect(-ENV_WORLD_W * 0.5, -ENV_WORLD_H * 0.5, ENV_WORLD_W, ENV_WORLD_H);

    // 2. Worn industrial floor grating lines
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

    // 3. Half-buried giant broken gear segments in the abyss
    this.drawBrokenGear(ctx, 290, 220, 115, 14, '#141923', '#231A16');
    this.drawBrokenGear(ctx, -310, 235, 95, 12, '#131822', '#261A14');
    this.drawBrokenGear(ctx, 340, -195, 88, 11, '#141A24', '#221B17');

    // 4. Rusted shipping containers & crushed metal hulls around outer perimeter
    const hullColors = ['#181F2B', '#231915', '#1C222D', '#2A1B14', '#161B24'];
    for (let i = 0; i < 42; i++) {
      const ang = (i / 42) * Math.PI * 2 + (rand() - 0.5) * 0.14;
      const dist = ARENA_RADIUS + 125 + rand() * 210;
      const x = Math.cos(ang) * dist;
      const y = Math.sin(ang) * dist;
      const w = 36 + rand() * 78;
      const h = 22 + rand() * 44;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rand() * Math.PI);
      ctx.fillStyle = hullColors[Math.floor(rand() * hullColors.length)];
      ctx.strokeStyle = '#05080F';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 4);
      ctx.fill();
      ctx.stroke();

      // Ribbing / rust streak on scrap hull
      ctx.strokeStyle = 'rgba(120, 53, 15, 0.28)';
      ctx.lineWidth = 1.5;
      for (let rx = -w * 0.35; rx <= w * 0.35; rx += 12) {
        ctx.beginPath();
        ctx.moveTo(rx, -h * 0.4);
        ctx.lineTo(rx, h * 0.4);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5. Diagonal rusty steel I-beams overhanging the scrapyard
    const beams = [
      { x: -390, y: 260, len: 240, ang: -0.45 },
      { x: 400, y: -250, len: 250, ang: 0.52 },
      { x: 390, y: 270, len: 210, ang: 2.3 },
    ];
    for (const b of beams) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.ang);
      ctx.fillStyle = '#1E1A19';
      ctx.strokeStyle = '#05080F';
      ctx.lineWidth = 2;
      ctx.fillRect(-b.len * 0.5, -10, b.len, 20);
      ctx.strokeRect(-b.len * 0.5, -10, b.len, 20);
      ctx.fillStyle = '#2E1F18';
      ctx.fillRect(-b.len * 0.5, -3, b.len, 6);
      ctx.restore();
    }

    // 6. Scattered oil drums & scrap wheels outside spectator ring
    for (let i = 0; i < 22; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = ARENA_RADIUS + 108 + rand() * 145;
      const x = Math.cos(ang) * dist;
      const y = Math.sin(ang) * dist;
      const r = 8 + rand() * 8;
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = rand() > 0.5 ? '#2D1E17' : '#1B2430';
      ctx.strokeStyle = '#05080F';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(180, 83, 9, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
      ctx.stroke();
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
      const px = Math.cos(a) * fenceR;
      const py = Math.sin(a) * fenceR;
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#05080F';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 9. Thick static power cables from Corner Generator Rig to arena rim
    this.drawStaticPowerCables(ctx);
    this.drawGeneratorRig(ctx);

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

    // Generator frame
    ctx.fillStyle = '#1E2430';
    ctx.strokeStyle = '#05080F';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-34, -22, 68, 44, 6);
    ctx.fill();
    ctx.stroke();

    // Rust & hazard plate
    ctx.fillStyle = '#3B2316';
    ctx.fillRect(-26, -15, 24, 30);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.5)';
    for (let i = -24; i < -4; i += 8) {
      ctx.fillRect(i, -15, 4, 5);
    }

    // Coils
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

    const rand = mulberry32(7731);
    ctx.save();
    ctx.scale(ARENA_TEX_SCALE, ARENA_TEX_SCALE);
    ctx.translate(ARENA_WORLD_SIZE * 0.5, ARENA_WORLD_SIZE * 0.5);

    // Outer deep shadow beneath suspended lift platform
    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.beginPath();
    ctx.arc(8, 14, ARENA_RADIUS + 10, 0, Math.PI * 2);
    ctx.fill();

    // Clip to platform circle
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS, 0, Math.PI * 2);
    ctx.clip();

    // Base magnetic lift floor
    ctx.fillStyle = PALETTE.arenaFloor;
    ctx.fillRect(-ARENA_RADIUS, -ARENA_RADIUS, ARENA_RADIUS * 2, ARENA_RADIUS * 2);

    // Welded radial steel plate sectors (subtle tonal variation)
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

      // Weld seam line
      ctx.strokeStyle = '#121720';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a0) * 48, Math.sin(a0) * 48);
      ctx.lineTo(Math.cos(a0) * ARENA_RADIUS, Math.sin(a0) * ARENA_RADIUS);
      ctx.stroke();
    }

    // Subtle weathered rust blotches & oil grime (low contrast for readability)
    for (let i = 0; i < 16; i++) {
      const a = rand() * Math.PI * 2;
      const d = 25 + rand() * (ARENA_RADIUS - 45);
      const r = 14 + rand() * 34;
      const g = ctx.createRadialGradient(
        Math.cos(a) * d,
        Math.sin(a) * d,
        2,
        Math.cos(a) * d,
        Math.sin(a) * d,
        r,
      );
      const isRust = rand() > 0.45;
      g.addColorStop(0, isRust ? 'rgba(124, 45, 18, 0.14)' : 'rgba(5, 8, 15, 0.18)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * d, Math.sin(a) * d, r, 0, Math.PI * 2);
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

    // Faded painted hazard warning chevrons near edge (r = 212..224)
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.14)';
    ctx.lineWidth = 9;
    ctx.setLineDash([12, 12]);
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS - 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Classic polygon concentric markings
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
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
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

  private initSpectators(): void {
    const rand = mulberry32(1337);
    const count = 28;
    const kinds: SpectatorKind[] = ['boxy', 'cyclops', 'spider', 'welder'];
    const bodyColors = ['#293241', '#3B2820', '#232B38', '#332D29', '#1F2A36'];
    const eyeColors = ['#FCD34D', '#38BDF8', '#4ADE80', '#FB923C', '#F472B6'];

    this.spectators = [];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.1;
      const radius = ARENA_RADIUS + 54 + rand() * 38;
      const kind = kinds[Math.floor(rand() * kinds.length)];
      this.spectators.push({
        angle,
        radius,
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius,
        kind,
        bodyColor: bodyColors[Math.floor(rand() * bodyColors.length)],
        eyeColor: eyeColors[Math.floor(rand() * eyeColors.length)],
        phase: rand() * Math.PI * 2,
        scale: 0.78 + rand() * 0.3,
        jumpOffset: 0,
        jumpVel: 0,
        armWave: 0,
        excitement: 0,
        weldTimer: rand() * 1.4,
      });
    }
  }

  resetRoundDecals(): void {
    this.decalCtx.clearRect(0, 0, this.decalCanvas.width, this.decalCanvas.height);
    this.weldSparks = [];
    this.chants = [];
  }

  stampOilSplatter(
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    heavy: boolean,
  ): void {
    const ctx = this.decalCtx;
    ctx.save();
    ctx.scale(DECAL_TEX_SCALE, DECAL_TEX_SCALE);
    ctx.translate(DECAL_WORLD_SIZE * 0.5, DECAL_WORLD_SIZE * 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS - 4, 0, Math.PI * 2);
    ctx.clip();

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
    ctx.restore();
  }

  stampScorchMark(x: number, y: number, angle: number): void {
    const ctx = this.decalCtx;
    ctx.save();
    ctx.scale(DECAL_TEX_SCALE, DECAL_TEX_SCALE);
    ctx.translate(DECAL_WORLD_SIZE * 0.5, DECAL_WORLD_SIZE * 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS - 4, 0, Math.PI * 2);
    ctx.clip();

    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = 'rgba(5, 8, 15, 0.34)';
    ctx.beginPath();
    ctx.ellipse(-6, 0, 14, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  stampSkidScuff(x: number, y: number, vx: number, vy: number): void {
    const spd = Math.hypot(vx, vy);
    if (spd < 10) return;
    const ctx = this.decalCtx;
    ctx.save();
    ctx.scale(DECAL_TEX_SCALE, DECAL_TEX_SCALE);
    ctx.translate(DECAL_WORLD_SIZE * 0.5, DECAL_WORLD_SIZE * 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS - 4, 0, Math.PI * 2);
    ctx.clip();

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
    ctx.restore();
  }

  stampRingOutBurn(exitAngle: number): void {
    const ctx = this.decalCtx;
    ctx.save();
    ctx.scale(DECAL_TEX_SCALE, DECAL_TEX_SCALE);
    ctx.translate(DECAL_WORLD_SIZE * 0.5, DECAL_WORLD_SIZE * 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS - 2, 0, Math.PI * 2);
    ctx.clip();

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
    ctx.restore();
  }

  triggerExcitement(
    intensity: number,
    worldX: number,
    worldY: number,
    kind: 'hit' | 'block' | 'ring_out',
  ): void {
    const words =
      kind === 'ring_out'
        ? CHANT_WORDS_RINGOUT
        : kind === 'block'
          ? CHANT_WORDS_BLOCK
          : CHANT_WORDS_HIT;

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
        this.chants.push({
          x: s.x,
          y: s.y - 14,
          vy: -24,
          text: words[Math.floor(this.rng() * words.length)],
          color: kind === 'ring_out' ? '#FCD34D' : s.eyeColor,
          age: 0,
          life: 0.75,
        });
      }
    }
  }

  update(dt: number, blue: FighterState, red: FighterState, totalTime: number): void {
    const blueNear =
      !blue.ringOut && Math.hypot(blue.x, blue.y) > EDGE_DANGER_THRESHOLD;
    const redNear =
      !red.ringOut && Math.hypot(red.x, red.y) > EDGE_DANGER_THRESHOLD;

    for (const seg of this.rimSegments) {
      if (seg.tremorRemaining > 0) {
        seg.tremorRemaining = Math.max(0, seg.tremorRemaining - dt);
      } else {
        seg.tremorCooldown -= dt;
        if (seg.tremorCooldown <= 0) {
          seg.tremorDuration = 0.24 + this.rimRng() * 0.28;
          seg.tremorRemaining = seg.tremorDuration;
          seg.tremorCooldown = 1.1 + this.rimRng() * 2.6;
          seg.tremorSeed = Math.floor(this.rimRng() * 10000);
        }
      }
    }

    for (const s of this.spectators) {
      s.excitement = Math.max(0, s.excitement - dt * 0.75);

      // Jump spring
      if (s.jumpOffset > 0 || s.jumpVel !== 0) {
        s.jumpVel -= 260 * dt;
        s.jumpOffset += s.jumpVel * dt;
        if (s.jumpOffset <= 0) {
          s.jumpOffset = 0;
          s.jumpVel = 0;
        }
      }

      // Tension boost if fighter approaches this spectator's sector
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

      // Welder bots occasionally pop welding sparks
      if (s.kind === 'welder') {
        s.weldTimer -= dt * (1 + s.excitement * 2.5);
        if (s.weldTimer <= 0) {
          s.weldTimer = 0.6 + this.rng() * 1.4;
          const burst = s.excitement > 0.4 ? 4 : 2;
          for (let i = 0; i < burst; i++) {
            const ang = this.rng() * Math.PI * 2;
            const spd = 25 + this.rng() * 55;
            this.weldSparks.push({
              x: s.x,
              y: s.y - 6 - s.jumpOffset,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd - 15,
              age: 0,
              life: 0.25 + this.rng() * 0.2,
              color: this.rng() > 0.4 ? '#FCD34D' : '#FB923C',
            });
          }
        }
      }
    }

    for (let i = this.weldSparks.length - 1; i >= 0; i--) {
      const sp = this.weldSparks[i];
      sp.age += dt;
      if (sp.age >= sp.life) {
        this.weldSparks.splice(i, 1);
        continue;
      }
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vy += 90 * dt;
    }

    for (let i = this.chants.length - 1; i >= 0; i--) {
      const c = this.chants[i];
      c.age += dt;
      c.y += c.vy * dt;
      if (c.age >= c.life) this.chants.splice(i, 1);
    }
  }

  drawBackground(ctx: CanvasRenderingContext2D): void {
    ctx.drawImage(
      this.envCanvas,
      -ENV_WORLD_W * 0.5,
      -ENV_WORLD_H * 0.5,
      ENV_WORLD_W,
      ENV_WORLD_H,
    );
  }

  drawArenaAndDecals(ctx: CanvasRenderingContext2D): void {
    ctx.drawImage(
      this.arenaCanvas,
      -ARENA_WORLD_SIZE * 0.5,
      -ARENA_WORLD_SIZE * 0.5,
      ARENA_WORLD_SIZE,
      ARENA_WORLD_SIZE,
    );
    ctx.drawImage(
      this.decalCanvas,
      -DECAL_WORLD_SIZE * 0.5,
      -DECAL_WORLD_SIZE * 0.5,
      DECAL_WORLD_SIZE,
      DECAL_WORLD_SIZE,
    );
  }

  private computeSegmentDanger(
    blue: FighterState,
    red: FighterState,
  ): SegmentDangerInfo[] {
    const infos: SegmentDangerInfo[] = this.rimSegments.map(() => ({
      danger: 0,
      proximity: 0,
      target: null,
    }));

    for (const f of [blue, red]) {
      if (f.ringOut || f.hp <= 0) continue;
      const dist = Math.hypot(f.x, f.y);
      if (dist <= EDGE_DANGER_THRESHOLD) continue;

      const proximity = clamp(
        (dist - EDGE_DANGER_THRESHOLD) / (ARENA_RADIUS - EDGE_DANGER_THRESHOLD),
        0,
        1,
      );
      const fAngle = Math.atan2(f.y, f.x);
      const arcHalf = 0.44 + proximity * 0.34;

      for (let i = 0; i < this.rimSegments.length; i++) {
        const seg = this.rimSegments[i];
        const angDiff = Math.abs(normalizeAngle(seg.midAngle - fAngle));
        if (angDiff < arcHalf) {
          const angWeight = clamp(1 - angDiff / arcHalf, 0, 1);
          const segDanger = clamp(
            (0.28 + 0.72 * proximity) * (0.35 + 0.65 * angWeight),
            0,
            1,
          );
          if (segDanger > infos[i].danger) {
            infos[i] = {
              danger: segDanger,
              proximity,
              target: f,
            };
          }
        }
      }
    }

    return infos;
  }

  drawNeonRim(
    ctx: CanvasRenderingContext2D,
    blue: FighterState,
    red: FighterState,
    totalTime: number,
  ): void {
    const segDanger = this.computeSegmentDanger(blue, red);
    const flickerIndices = new Set<number>();

    // 1. Calm cyan neon rim tubes batched into minimal shadowBlur pass
    ctx.save();
    ctx.strokeStyle = PALETTE.rimCalm;
    ctx.globalAlpha = 0.95;
    ctx.lineWidth = 3;
    ctx.shadowColor = PALETTE.rimCalm;
    ctx.shadowBlur = 11;
    ctx.beginPath();
    for (let i = 0; i < this.rimSegments.length; i++) {
      if (segDanger[i].danger > 0) continue;
      const isFlickerTube = i === 4 || i === 10;
      if (isFlickerTube && Math.sin(totalTime * 27 + i * 3.1) > 0.92) {
        flickerIndices.add(i);
        continue;
      }
      const seg = this.rimSegments[i];
      ctx.moveTo(Math.cos(seg.a0) * ARENA_RADIUS, Math.sin(seg.a0) * ARENA_RADIUS);
      ctx.arc(0, 0, ARENA_RADIUS, seg.a0, seg.a1);
    }
    ctx.stroke();

    if (flickerIndices.size > 0) {
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      for (const i of flickerIndices) {
        const seg = this.rimSegments[i];
        ctx.moveTo(Math.cos(seg.a0) * ARENA_RADIUS, Math.sin(seg.a0) * ARENA_RADIUS);
        ctx.arc(0, 0, ARENA_RADIUS, seg.a0, seg.a1);
      }
      ctx.stroke();
    }
    ctx.restore();

    // 2. Danger red neon rim tubes on endangered segments
    const pulse = 0.58 + 0.42 * Math.sin(totalTime * 18);
    for (let i = 0; i < this.rimSegments.length; i++) {
      const info = segDanger[i];
      if (info.danger <= 0) continue;
      const seg = this.rimSegments[i];
      ctx.save();
      ctx.strokeStyle = PALETTE.rimDanger;
      ctx.lineWidth = 4 + info.danger * 3;
      ctx.globalAlpha = (0.45 + 0.55 * info.danger) * pulse;
      ctx.shadowColor = PALETTE.rimDanger;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(0, 0, ARENA_RADIUS, seg.a0, seg.a1);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Segment-bound lightning arcs (idle static hum, periodic tremor, or danger bow)
    const quantTremor = Math.floor(totalTime * 26);
    const quantDanger = Math.floor(totalTime * 24);

    for (let i = 0; i < this.rimSegments.length; i++) {
      const seg = this.rimSegments[i];
      const info = segDanger[i];
      const pts: Array<{ x: number; y: number }> = [];

      if (info.danger > 0 && info.target) {
        const targetAngle = Math.atan2(info.target.y, info.target.x);
        const inwardPull = 5 + info.proximity * 14;
        const jitterAmp = 3.5 + info.danger * 5.5;
        for (let k = 0; k <= RIM_ARC_STEPS; k++) {
          const t = k / RIM_ARC_STEPS;
          const a = seg.a0 + (seg.a1 - seg.a0) * t;
          const edgeFade = k === 0 || k === RIM_ARC_STEPS ? 0 : Math.sin(t * Math.PI);
          const wave =
            Math.sin((quantDanger + seg.index * 7) * 9.3 + k * 5.7) *
            Math.cos((quantDanger + seg.index * 3) * 3.7 + k * 8.1);
          const alignWeight = clamp(
            1 - Math.abs(normalizeAngle(a - targetAngle)) / 0.55,
            0,
            1,
          );
          const r =
            ARENA_RADIUS +
            wave * jitterAmp * edgeFade -
            inwardPull * edgeFade * alignWeight;
          pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
        }
        drawLightningPolyline(
          ctx,
          pts,
          PALETTE.rimDanger,
          '#FFFFFF',
          1.35 + info.danger * 0.55,
          0.65 + info.danger * 0.35,
        );
      } else if (seg.tremorRemaining > 0) {
        const env = Math.sin((seg.tremorRemaining / seg.tremorDuration) * Math.PI);
        const jitterAmp = 4.2 + env * 5.2;
        const seed = quantTremor + seg.tremorSeed;
        for (let k = 0; k <= RIM_ARC_STEPS; k++) {
          const t = k / RIM_ARC_STEPS;
          const a = seg.a0 + (seg.a1 - seg.a0) * t;
          const edgeFade = k === 0 || k === RIM_ARC_STEPS ? 0 : Math.sin(t * Math.PI);
          const wave =
            Math.sin(seed * 9.3 + k * 5.7) * Math.cos(seed * 3.7 + k * 8.1);
          const r =
            ARENA_RADIUS +
            seg.baseOffsets[k] * 0.5 +
            wave * jitterAmp * edgeFade;
          pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
        }
        drawLightningPolyline(
          ctx,
          pts,
          '#38BDF8',
          '#FFFFFF',
          1.2 + env * 0.55,
          0.48 + env * 0.48,
        );
      } else {
        for (let k = 0; k <= RIM_ARC_STEPS; k++) {
          const t = k / RIM_ARC_STEPS;
          const a = seg.a0 + (seg.a1 - seg.a0) * t;
          const edgeFade = k === 0 || k === RIM_ARC_STEPS ? 0 : Math.sin(t * Math.PI);
          const hum = 0.35 * Math.sin(totalTime * 3 + seg.index + k) * edgeFade;
          const r = ARENA_RADIUS + seg.baseOffsets[k] + hum;
          pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
        }
        drawLightningPolyline(ctx, pts, '#38BDF8', '#E0F2FE', 1.05, 0.42);
      }
    }
  }

  drawRimReachingLightning(
    ctx: CanvasRenderingContext2D,
    blue: FighterState,
    red: FighterState,
    totalTime: number,
  ): void {
    const quantReach = Math.floor(totalTime * 22);
    const twoPi = Math.PI * 2;

    for (const f of [blue, red]) {
      if (f.ringOut || f.hp <= 0) continue;
      const dist = Math.hypot(f.x, f.y);
      if (dist <= EDGE_DANGER_THRESHOLD) continue;

      const proximity = clamp(
        (dist - EDGE_DANGER_THRESHOLD) / (ARENA_RADIUS - EDGE_DANGER_THRESHOLD),
        0,
        1,
      );
      const fAngle = Math.atan2(f.y, f.x);
      const wrapped = ((fAngle % twoPi) + twoPi) % twoPi;
      const primaryIdx =
        Math.floor((wrapped / twoPi) * RIM_SEGMENTS) % RIM_SEGMENTS;
      const primarySeg = this.rimSegments[primaryIdx];

      const anchorAngles: number[] = [
        clamp(wrapped, primarySeg.a0 + 0.03, primarySeg.a1 - 0.03),
      ];
      if (proximity >= 0.35 && proximity < 0.72) {
        const side = Math.sin(totalTime * 2.5 + (f.id === 'blue' ? 0 : 1.7)) >= 0 ? 1 : -1;
        anchorAngles.push(wrapped + side * 0.16);
      } else if (proximity >= 0.72) {
        anchorAngles.push(wrapped - 0.19, wrapped + 0.19);
      }

      const idOffset = f.id === 'blue' ? 19 : 73;

      for (let tIdx = 0; tIdx < anchorAngles.length; tIdx++) {
        const anchorAng = anchorAngles[tIdx];
        const ox = Math.cos(anchorAng) * ARENA_RADIUS;
        const oy = Math.sin(anchorAng) * ARENA_RADIUS;

        const dxBot = ox - f.x;
        const dyBot = oy - f.y;
        const distBot = Math.max(0.001, Math.hypot(dxBot, dyBot));
        const ux = dxBot / distBot;
        const uy = dyBot / distBot;

        // Rim-facing edge of the bot's chassis
        const tx = f.x + ux * (FIGHTER_RADIUS * 0.78);
        const ty = f.y + uy * (FIGHTER_RADIUS * 0.78);

        const lunge =
          Math.sin(totalTime * (7 + proximity * 9) + tIdx * 2.1 + idOffset) *
          0.14 *
          (1 - proximity * 0.45);
        const reachFrac = clamp(0.30 + proximity * 0.68 + lunge, 0.22, 1.0);

        const ex = ox + (tx - ox) * reachFrac;
        const ey = oy + (ty - oy) * reachFrac;

        const seed = quantReach + idOffset + tIdx * 31;
        const tendrilLen = Math.hypot(ex - ox, ey - oy);
        const jitter = 6 + proximity * 5;
        const segments = clamp(Math.round(tendrilLen / 18), 4, 8);

        drawLightningBolt(
          ctx,
          ox,
          oy,
          ex,
          ey,
          jitter,
          segments,
          seed,
          PALETTE.rimDanger,
          '#FFFFFF',
          1.25 + proximity * 0.6,
          0.68 + proximity * 0.3,
        );

        // Short jagged forked sub-branch near 68% along the tendril
        const forkStartX = ox + (ex - ox) * 0.68;
        const forkStartY = oy + (ey - oy) * 0.68;
        const baseDir = Math.atan2(ey - oy, ex - ox);
        const forkCount = proximity >= 0.6 ? 2 : 1;
        for (let fb = 0; fb < forkCount; fb++) {
          const sign = (fb + tIdx) % 2 === 0 ? 1 : -1;
          const forkAng = baseDir + sign * 0.42;
          const forkLen = (10 + proximity * 10) * (fb === 0 ? 1 : 0.78);
          drawLightningBolt(
            ctx,
            forkStartX,
            forkStartY,
            forkStartX + Math.cos(forkAng) * forkLen,
            forkStartY + Math.sin(forkAng) * forkLen,
            3.5,
            3,
            seed + 11 + fb * 17,
            PALETTE.rimDanger,
            '#FFE4E6',
            0.9,
            0.55 + proximity * 0.35,
          );
        }

        // Glowing spark tip at reach endpoint
        ctx.save();
        ctx.fillStyle = PALETTE.rimDanger;
        ctx.globalAlpha = 0.45 + proximity * 0.35;
        ctx.beginPath();
        ctx.arc(ex, ey, 4.2 + proximity * 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.arc(ex, ey, 1.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Contact crackle on bot chassis when reaching tendril touches hull
        if (reachFrac >= 0.95 && proximity > 0.68) {
          const tangAng = Math.atan2(uy, ux) + Math.PI * 0.5;
          drawLightningBolt(
            ctx,
            tx - Math.cos(tangAng) * 8,
            ty - Math.sin(tangAng) * 8,
            tx + Math.cos(tangAng) * 8,
            ty + Math.sin(tangAng) * 8,
            3.2,
            3,
            seed + 97,
            PALETTE.rimDanger,
            '#FFFFFF',
            1.1,
            0.85,
          );
        }
      }
    }
  }

  drawOverrideCableSurge(
    ctx: CanvasRenderingContext2D,
    blue: FighterState,
    overrideActive: boolean,
    totalTime: number,
  ): void {
    if (!overrideActive || blue.ringOut) return;

    const tx = Math.cos(-2.55) * ARENA_RADIUS;
    const ty = Math.sin(-2.55) * ARENA_RADIUS;

    ctx.save();
    // Generator coil amber glow
    ctx.fillStyle = 'rgba(245, 158, 11, 0.38)';
    ctx.shadowColor = PALETTE.overrideGold;
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(GENERATOR_X, GENERATOR_Y, 26, 0, Math.PI * 2);
    ctx.fill();

    // Animated golden surge traveling along power cable
    ctx.strokeStyle = PALETTE.overrideGold;
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 14]);
    ctx.lineDashOffset = -totalTime * 160;
    ctx.beginPath();
    ctx.moveTo(GENERATOR_X + 20, GENERATOR_Y + 14);
    ctx.quadraticCurveTo(-275, -115, tx, ty);
    ctx.stroke();

    // Faint arc tether from cable junction toward Blue's antenna
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.24 + 0.14 * Math.sin(totalTime * 24);
    ctx.strokeStyle = PALETTE.overrideAmber;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    const midX = (tx + blue.x) * 0.5 + Math.sin(totalTime * 31) * 8;
    const midY = (ty + blue.y) * 0.5 + Math.cos(totalTime * 29) * 8;
    ctx.quadraticCurveTo(midX, midY, blue.x, blue.y);
    ctx.stroke();
    ctx.restore();
  }

  drawSpectators(
    ctx: CanvasRenderingContext2D,
    blue: FighterState,
    red: FighterState,
    totalTime: number,
  ): void {
    const focusX = (blue.x + red.x) * 0.5;
    const focusY = (blue.y + red.y) * 0.5;

    for (const s of this.spectators) {
      const look = Math.atan2(focusY - s.y, focusX - s.x);
      const bob = Math.sin(totalTime * 2.6 + s.phase) * 1.4;
      const drawY = s.y - s.jumpOffset + bob;

      ctx.save();
      ctx.translate(s.x, drawY);
      ctx.rotate(look);
      ctx.scale(s.scale, s.scale);

      // Soft shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.beginPath();
      ctx.arc(3, 4, 12, 0, Math.PI * 2);
      ctx.fill();

      const wave = s.armWave * (3 + s.excitement * 5);

      if (s.kind === 'boxy') {
        // WALL-E style loader spectator
        ctx.fillStyle = s.bodyColor;
        ctx.strokeStyle = '#05080F';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-8, -10, 16, 20, 4);
        ctx.fill();
        ctx.stroke();

        // Stubby waving arms
        ctx.fillRect(4, -13 - wave * 0.4, 7, 3);
        ctx.fillRect(4, 10 + wave * 0.4, 7, 3);

        // Twin glowing binocular eyes (lightweight halo without shadowBlur)
        ctx.fillStyle = s.eyeColor;
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.arc(6, -3.5, 4.4, 0, Math.PI * 2);
        ctx.arc(6, 3.5, 4.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(6, -3.5, 2.2, 0, Math.PI * 2);
        ctx.arc(6, 3.5, 1.9, 0, Math.PI * 2);
        ctx.fill();
      } else if (s.kind === 'cyclops') {
        // "9" stitchpunk round spectator
        ctx.fillStyle = s.bodyColor;
        ctx.strokeStyle = '#05080F';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Bent antenna
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-4, 0);
        ctx.lineTo(-12, Math.sin(totalTime * 4 + s.phase) * 3);
        ctx.stroke();

        // Single large glowing lens (lightweight halo without shadowBlur)
        ctx.fillStyle = s.eyeColor;
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.arc(5, 0, 6.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(5, 0, 3.3, 0, Math.PI * 2);
        ctx.fill();
      } else if (s.kind === 'spider') {
        // Lean scrap-scavenger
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

        // Scrap arms
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(2, -7);
        ctx.lineTo(9, -11 - wave * 0.5);
        ctx.moveTo(2, 7);
        ctx.lineTo(9, 11 + wave * 0.5);
        ctx.stroke();

        ctx.fillStyle = s.eyeColor;
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.arc(6.2, -2.8, 3.6, 0, Math.PI * 2);
        ctx.arc(6.2, 2.8, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillRect(5, -4, 2.5, 2.5);
        ctx.fillRect(5, 1.5, 2.5, 2.5);
      } else {
        // Welder bot with flickering torch arm
        ctx.fillStyle = s.bodyColor;
        ctx.strokeStyle = '#05080F';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-7, -8, 14, 16, 5);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = s.eyeColor;
        ctx.fillRect(4, -3, 3, 6);

        // Welding torch tip (lightweight halo without shadowBlur)
        const torchFlicker = 0.6 + 0.4 * Math.sin(totalTime * 29 + s.phase);
        const ty = 7 + wave * 0.4;
        ctx.fillStyle = '#F59E0B';
        ctx.globalAlpha = 0.3 * torchFlicker;
        ctx.beginPath();
        ctx.arc(10, ty, 5.5 * torchFlicker, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#FCD34D';
        ctx.beginPath();
        ctx.arc(10, ty, 2.4 * torchFlicker, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    // Welding sparks from crowd
    for (const sp of this.weldSparks) {
      const a = 1 - clamp(sp.age / sp.life, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = sp.color;
      ctx.fillRect(sp.x - 1, sp.y - 1, 2.2, 2.2);
      ctx.restore();
    }

    // Short chanting glyphs above cheering crowd
    for (const c of this.chants) {
      const p = clamp(c.age / c.life, 0, 1);
      const alpha = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8;
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.font = '800 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#05080F';
      ctx.fillText(c.text, c.x + 1, c.y + 1);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, c.x, c.y);
      ctx.restore();
    }
  }

  drawFloodlights(ctx: CanvasRenderingContext2D, totalTime: number): void {
    // Two soft angled underground scrapyard spotlight beams across the ring
    const flicker =
      Math.sin(totalTime * 23) > 0.94 && Math.cos(totalTime * 7) > 0.3 ? 0.35 : 1;

    ctx.save();
    // Beam 1: cool cyan-white from top-left
    const grad1 = ctx.createLinearGradient(-340, -280, 180, 200);
    grad1.addColorStop(0, 'rgba(56, 189, 248, 0.08)');
    grad1.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = grad1;
    ctx.beginPath();
    ctx.moveTo(-380, -320);
    ctx.lineTo(120, 270);
    ctx.lineTo(280, 110);
    ctx.closePath();
    ctx.fill();

    // Beam 2: warm amber flickering industrial lamp from top-right
    const grad2 = ctx.createLinearGradient(340, -280, -160, 210);
    grad2.addColorStop(0, `rgba(245, 158, 11, ${(0.065 * flicker).toFixed(3)})`);
    grad2.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = grad2;
    ctx.beginPath();
    ctx.moveTo(380, -320);
    ctx.lineTo(-270, 120);
    ctx.lineTo(-100, 270);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
