import { ARENA_RADIUS, EDGE_DANGER_THRESHOLD } from '../config';
import { FighterId, FighterState, clamp, mulberry32 } from '../types';
import { getUiTheme } from '../ui/uiTheme';
import type { ViewportTransform } from './camera';
import type { RimSegmentState, SegmentDangerInfo } from './electricity';
import type { EnvProp } from './environment';

export interface SpotlightState {
  originX: number;
  originY: number;
  aimX: number;
  aimY: number;
  targetId: FighterId;
  colorRgb: string;
  flickerOffset: number;
}

interface SmogCloud {
  baseAngle: number;
  orbitSpeed: number;
  radius: number;
  size: number;
  alpha: number;
  phase: number;
  rotSpeed: number;
}

interface BeamDustMote {
  phase: number;
  speed: number;
  lateral: number;
  swayAmp: number;
  swayFreq: number;
  size: number;
  alpha: number;
}

/**
 * Centralized lighting system for the entire game:
 * - Tracking overhead spotlights (aiming, floor pools, volumetric beams + beam dust, fixtures)
 * - Electric rim wall illumination & danger/tremor blooms
 * - Fighter rim-wall sheen reflections
 * - Neon/fire ambient glow pools around perimeter props
 * - Analog atmosphere: floor contrast & maintenance dimming, drifting pit smog,
 *   reactive combat tension, camera grit, and balanced screen-space vignette
 */
export class LightingSystem {
  private spotlights: [SpotlightState, SpotlightState];
  private tension = 0;
  private powerDim = 0;

  private smogCanvas: HTMLCanvasElement | null = null;
  private grainCanvas: HTMLCanvasElement | null = null;
  private lensDirtCanvas: HTMLCanvasElement | null = null;
  private smogClouds: SmogCloud[] = [];
  private beamDust: [BeamDustMote[], BeamDustMote[]] = [[], []];

  constructor() {
    this.spotlights = this.createInitialSpotlights();
    this.initAtmosphericData();
  }

  private initAtmosphericData(): void {
    const rng = mulberry32(8817);
    this.smogClouds = [];
    for (let i = 0; i < 7; i++) {
      const baseAngle = (i / 7) * Math.PI * 2 + (rng() - 0.5) * 0.4;
      this.smogClouds.push({
        baseAngle,
        orbitSpeed: (i % 2 === 0 ? 1 : -1) * (0.018 + rng() * 0.016),
        radius: ARENA_RADIUS + 135 + rng() * 145,
        size: 250 + rng() * 160,
        alpha: 0.14 + rng() * 0.09,
        phase: rng() * Math.PI * 2,
        rotSpeed: (rng() - 0.5) * 0.06,
      });
    }

    const dustRng = mulberry32(3197);
    for (let s = 0; s < 2; s++) {
      const list: BeamDustMote[] = [];
      for (let i = 0; i < 16; i++) {
        list.push({
          phase: dustRng(),
          speed: 0.05 + dustRng() * 0.08,
          lateral: (dustRng() - 0.5) * 1.55,
          swayAmp: 0.08 + dustRng() * 0.16,
          swayFreq: 0.7 + dustRng() * 1.2,
          size: 1.2 + dustRng() * 1.8,
          alpha: 0.24 + dustRng() * 0.36,
        });
      }
      this.beamDust[s] = list;
    }
  }

  private ensureAtmosphereTextures(): void {
    if (typeof document === 'undefined') return;

    if (!this.smogCanvas) {
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const cctx = canvas.getContext('2d');
      if (cctx) {
        const rng = mulberry32(7331);
        for (let i = 0; i < 16; i++) {
          const ang = rng() * Math.PI * 2;
          const dist = rng() * 52;
          const px = size * 0.5 + Math.cos(ang) * dist;
          const py = size * 0.5 + Math.sin(ang) * dist;
          const r = 46 + rng() * 56;
          const g = cctx.createRadialGradient(px, py, 4, px, py, r);
          const cool = i % 3 === 0 ? '92, 118, 154' : '68, 86, 114';
          g.addColorStop(0, `rgba(${cool}, 0.16)`);
          g.addColorStop(0.55, `rgba(${cool}, 0.06)`);
          g.addColorStop(1, `rgba(${cool}, 0)`);
          cctx.fillStyle = g;
          cctx.beginPath();
          cctx.arc(px, py, r, 0, Math.PI * 2);
          cctx.fill();
        }
      }
      this.smogCanvas = canvas;
    }

    if (!this.grainCanvas) {
      const size = 192;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const cctx = canvas.getContext('2d');
      if (cctx) {
        const imgData = cctx.createImageData(size, size);
        const data = imgData.data;
        const rng = mulberry32(4409);
        for (let i = 0; i < data.length; i += 4) {
          const v = rng();
          if (v > 0.68) {
            const bright = Math.floor(175 + rng() * 80);
            data[i] = bright - 12;
            data[i + 1] = bright - 4;
            data[i + 2] = bright;
            data[i + 3] = Math.floor(28 + rng() * 52);
          } else if (v < 0.24) {
            data[i] = 4;
            data[i + 1] = 6;
            data[i + 2] = 10;
            data[i + 3] = Math.floor(40 + rng() * 65);
          } else {
            data[i + 3] = 0;
          }
        }
        cctx.putImageData(imgData, 0, 0);
      }
      this.grainCanvas = canvas;
    }

    if (!this.lensDirtCanvas) {
      const w = 512;
      const h = 288;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const cctx = canvas.getContext('2d');
      if (cctx) {
        const rng = mulberry32(9913);
        // Subtle smudges & dust specks confined strictly to the outer lens border
        for (let i = 0; i < 28; i++) {
          const edgeAngle = rng() * Math.PI * 2;
          const radial = 0.78 + rng() * 0.34;
          const x = w * 0.5 + Math.cos(edgeAngle) * (w * 0.5 * radial);
          const y = h * 0.5 + Math.sin(edgeAngle) * (h * 0.5 * radial);
          const r = 10 + rng() * 32;
          const g = cctx.createRadialGradient(x, y, 1, x, y, r);
          const isDust = rng() > 0.45;
          g.addColorStop(0, isDust ? 'rgba(180, 198, 222, 0.14)' : 'rgba(6, 10, 16, 0.28)');
          g.addColorStop(1, 'rgba(0, 0, 0, 0)');
          cctx.fillStyle = g;
          cctx.beginPath();
          cctx.arc(x, y, r, 0, Math.PI * 2);
          cctx.fill();
        }
        // A few delicate hairline scratches near the corners
        cctx.strokeStyle = 'rgba(195, 212, 232, 0.12)';
        cctx.lineWidth = 0.85;
        for (let i = 0; i < 10; i++) {
          const cornerX = i % 2 === 0 ? rng() * w * 0.24 : w - rng() * w * 0.24;
          const cornerY = i % 4 < 2 ? rng() * h * 0.26 : h - rng() * h * 0.26;
          const ang = rng() * Math.PI * 2;
          const len = 14 + rng() * 34;
          cctx.beginPath();
          cctx.moveTo(cornerX, cornerY);
          cctx.lineTo(cornerX + Math.cos(ang) * len, cornerY + Math.sin(ang) * len);
          cctx.stroke();
        }
      }
      this.lensDirtCanvas = canvas;
    }
  }

  private createInitialSpotlights(): [SpotlightState, SpotlightState] {
    return [
      {
        originX: -295,
        originY: -265,
        aimX: -110,
        aimY: 0,
        targetId: 'blue',
        colorRgb: '185, 232, 255',
        flickerOffset: 0,
      },
      {
        originX: 295,
        originY: -265,
        aimX: 110,
        aimY: 0,
        targetId: 'red',
        colorRgb: '255, 224, 165',
        flickerOffset: 1.7,
      },
    ];
  }

  reset(): void {
    this.spotlights = this.createInitialSpotlights();
    this.tension = 0;
    this.powerDim = 0;
  }

  getSpotlights(): readonly SpotlightState[] {
    return this.spotlights;
  }

  update(
    dt: number,
    blue: FighterState,
    red: FighterState,
    roundTimer = 30,
    roundOver = false,
    rimPower = 1,
  ): void {
    const [leftSpot, rightSpot] = this.spotlights;
    const blueAlive = !blue.ringOut && blue.hp > 0;
    const redAlive = !red.ringOut && red.hp > 0;

    let leftTargetX = 0;
    let leftTargetY = 0;
    let rightTargetX = 0;
    let rightTargetY = 0;

    if (blueAlive && redAlive) {
      const costBlueLeft =
        Math.hypot(blue.x - leftSpot.originX, blue.y - leftSpot.originY) +
        Math.hypot(red.x - rightSpot.originX, red.y - rightSpot.originY);
      const costRedLeft =
        Math.hypot(red.x - leftSpot.originX, red.y - leftSpot.originY) +
        Math.hypot(blue.x - rightSpot.originX, blue.y - rightSpot.originY);

      const hysteresis = 30;
      const preferBlueLeft =
        leftSpot.targetId === 'blue'
          ? costBlueLeft <= costRedLeft + hysteresis
          : costBlueLeft + hysteresis < costRedLeft;

      if (preferBlueLeft) {
        leftSpot.targetId = 'blue';
        rightSpot.targetId = 'red';
        leftTargetX = blue.x;
        leftTargetY = blue.y;
        rightTargetX = red.x;
        rightTargetY = red.y;
      } else {
        leftSpot.targetId = 'red';
        rightSpot.targetId = 'blue';
        leftTargetX = red.x;
        leftTargetY = red.y;
        rightTargetX = blue.x;
        rightTargetY = blue.y;
      }
    } else if (blueAlive) {
      leftSpot.targetId = 'blue';
      rightSpot.targetId = 'blue';
      leftTargetX = blue.x;
      leftTargetY = blue.y;
      rightTargetX = blue.x;
      rightTargetY = blue.y;
    } else if (redAlive) {
      leftSpot.targetId = 'red';
      rightSpot.targetId = 'red';
      leftTargetX = red.x;
      leftTargetY = red.y;
      rightTargetX = red.x;
      rightTargetY = red.y;
    }

    const follow = 1 - Math.exp(-4.6 * dt);
    leftSpot.aimX += (leftTargetX - leftSpot.aimX) * follow;
    leftSpot.aimY += (leftTargetY - leftSpot.aimY) * follow;
    rightSpot.aimX += (rightTargetX - rightSpot.aimX) * follow;
    rightSpot.aimY += (rightTargetY - rightSpot.aimY) * follow;

    // Reactive combat tension (edge proximity + final 7s countdown) & maintenance power-down dim
    let edgeTension = 0;
    const dangerSpan = Math.max(1, ARENA_RADIUS - EDGE_DANGER_THRESHOLD);
    for (const f of [blue, red]) {
      if (f.ringOut || f.hp <= 0 || f.dropTimer > 0) continue;
      const d = Math.hypot(f.x, f.y);
      if (d > EDGE_DANGER_THRESHOLD) {
        edgeTension = Math.max(edgeTension, clamp((d - EDGE_DANGER_THRESHOLD) / dangerSpan, 0, 1));
      }
    }
    const timerTension = !roundOver && roundTimer <= 7 ? clamp((7 - roundTimer) / 7, 0, 1) : 0;
    const targetTension = roundOver ? 0 : clamp(Math.max(edgeTension * 0.9, timerTension * 0.85), 0, 1);
    const targetPowerDim = clamp(1 - rimPower, 0, 1);

    this.tension += (targetTension - this.tension) * (1 - Math.exp(-5.0 * dt));
    this.powerDim += (targetPowerDim - this.powerDim) * (1 - Math.exp(-8.0 * dt));
  }

  private getSpotlightFlicker(spot: SpotlightState, totalTime: number): number {
    if (spot.flickerOffset > 0.5) {
      return Math.sin(totalTime * 23 + spot.flickerOffset) > 0.95 &&
        Math.cos(totalTime * 7) > 0.35
        ? 0.58
        : 1;
    }
    return 0.96 + 0.04 * Math.sin(totalTime * 11);
  }

  drawPropGlows(
    ctx: CanvasRenderingContext2D,
    props: readonly EnvProp[],
    totalTime: number,
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const p of props) {
      const pulse = 0.82 + 0.18 * Math.sin(totalTime * 2.8 + p.phase);
      const glitch =
        Math.sin(totalTime * 19 + p.phase * 3.1) > 0.94 &&
        Math.cos(totalTime * 6.3 + p.phase) > 0.25
          ? 0.32
          : 1;

      const glowR =
        p.kind === 'brazier'
          ? 64 + Math.sin(totalTime * 13 + p.phase) * 7
          : 72;
      const glowOffsetX = p.kind === 'brazier' ? 0 : 14;
      const glowAlpha =
        p.kind === 'brazier'
          ? 0.24 + 0.09 * Math.sin(totalTime * 17 + p.phase)
          : 0.18 * pulse * glitch;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      const glowGrad = ctx.createRadialGradient(
        glowOffsetX,
        0,
        4,
        glowOffsetX,
        0,
        glowR,
      );
      glowGrad.addColorStop(0, `rgba(${p.colorRgb}, ${glowAlpha.toFixed(3)})`);
      glowGrad.addColorStop(0.5, `rgba(${p.colorRgb}, ${(glowAlpha * 0.42).toFixed(3)})`);
      glowGrad.addColorStop(1, `rgba(${p.colorRgb}, 0)`);
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(glowOffsetX, 0, glowR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  drawRimWallLight(
    ctx: CanvasRenderingContext2D,
    blue: FighterState,
    red: FighterState,
    rimSegments: readonly RimSegmentState[],
    segInfos: readonly SegmentDangerInfo[],
    totalTime: number,
    godMode = false,
    rimPower = 1,
  ): void {
    if (rimPower <= 0.005) return;

    const hum = 0.9 + 0.1 * Math.sin(totalTime * (godMode ? 12 : 4.2));
    const rgb = godMode ? '56, 189, 248' : '226, 232, 240';
    const peakRgb = godMode ? '125, 211, 252' : '248, 250, 252';
    const boost = (godMode ? 1.55 : 0.85) * rimPower;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Seamless electric rim glow
    const outerR = ARENA_RADIUS + 64;
    const rimStop = ARENA_RADIUS / outerR;
    const rimGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, outerR);
    rimGrad.addColorStop(0, `rgba(${rgb}, 0)`);
    rimGrad.addColorStop(0.36, `rgba(${rgb}, 0)`);
    rimGrad.addColorStop(0.58, `rgba(${rgb}, ${(0.045 * hum * boost).toFixed(3)})`);
    rimGrad.addColorStop(0.71, `rgba(${rgb}, ${(0.125 * hum * boost).toFixed(3)})`);
    rimGrad.addColorStop(rimStop, `rgba(${peakRgb}, ${(0.21 * hum * boost).toFixed(3)})`);
    rimGrad.addColorStop(rimStop + 0.06, `rgba(${rgb}, ${(0.095 * hum * boost).toFixed(3)})`);
    rimGrad.addColorStop(rimStop + 0.14, `rgba(${rgb}, ${(0.03 * hum * boost).toFixed(3)})`);
    rimGrad.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = rimGrad;
    ctx.beginPath();
    ctx.arc(0, 0, outerR, 0, Math.PI * 2);
    ctx.fill();

    // Per-segment crackle flashes & red-orange danger blooms
    for (let i = 0; i < rimSegments.length; i++) {
      const seg = rimSegments[i];
      const info = segInfos[i];
      const mx = Math.cos(seg.midAngle) * ARENA_RADIUS;
      const my = Math.sin(seg.midAngle) * ARENA_RADIUS;

      if (rimPower >= 0.95 && info.danger > 0) {
        const pulse = 0.78 + 0.22 * Math.sin(totalTime * 18 + i * 0.7);
        const r = 74 + info.danger * 60;
        const aCore = 0.34 * info.danger * pulse * rimPower;
        const aMid = 0.16 * info.danger * pulse * rimPower;
        const grad = ctx.createRadialGradient(mx, my, 4, mx, my, r);
        grad.addColorStop(0, `rgba(255, 160, 100, ${aCore.toFixed(3)})`);
        grad.addColorStop(0.38, `rgba(239, 68, 68, ${aMid.toFixed(3)})`);
        grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (seg.tremorRemaining > 0) {
        const progress = 1 - seg.tremorRemaining / Math.max(0.01, seg.tremorDuration);
        const env = Math.sin(progress * Math.PI) * rimPower;
        const r = 82;
        const grad = ctx.createRadialGradient(mx, my, 4, mx, my, r);
        grad.addColorStop(0, `rgba(224, 242, 254, ${(0.26 * env).toFixed(3)})`);
        grad.addColorStop(0.42, `rgba(56, 189, 248, ${(0.14 * env).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // High-voltage strobe flash during rim electrocution
    for (const f of [blue, red]) {
      if (!f.ringOut) continue;
      if (Math.hypot(f.x, f.y) > ARENA_RADIUS + 38) continue;
      const strobe = 0.55 + 0.45 * Math.sin(totalTime * 34);
      const r = 135;
      const grad = ctx.createRadialGradient(f.x, f.y, 6, f.x, f.y, r);
      grad.addColorStop(0, `rgba(240, 249, 255, ${(0.42 * strobe).toFixed(3)})`);
      grad.addColorStop(0.35, `rgba(56, 189, 248, ${(0.22 * strobe).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  /**
   * Analog floor darkness veil drawn over the baked floor & decals before rim light and spotlights,
   * creating high-contrast pit lighting and plunging the arena into dim maintenance gloom when rim power cuts.
   */
  drawArenaAtmosphereDim(ctx: CanvasRenderingContext2D): void {
    if (getUiTheme() !== 'analog') return;
    const dimAlpha = 0.15 + this.powerDim * 0.44;
    if (dimAlpha <= 0.005) return;

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = `rgba(4, 7, 15, ${dimAlpha.toFixed(3)})`;
    ctx.fillRect(-ARENA_RADIUS, -ARENA_RADIUS, ARENA_RADIUS * 2, ARENA_RADIUS * 2);
    ctx.restore();
  }

  /**
   * Slow-drifting pre-baked industrial smog layers floating over the outer scrapyard pit (Analog).
   */
  drawPitSmog(ctx: CanvasRenderingContext2D, totalTime: number): void {
    if (getUiTheme() !== 'analog') return;
    this.ensureAtmosphereTextures();
    if (!this.smogCanvas) return;

    const dimBoost = 1 + this.powerDim * 0.25;
    ctx.save();
    for (const c of this.smogClouds) {
      const ang = c.baseAngle + totalTime * c.orbitSpeed;
      const radialDrift = Math.sin(totalTime * 0.28 + c.phase) * 26;
      const r = c.radius + radialDrift;
      const x = Math.cos(ang) * r;
      const y = Math.sin(ang) * r;
      const breathe = 0.84 + 0.16 * Math.sin(totalTime * 0.45 + c.phase);

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(c.phase + totalTime * c.rotSpeed);
      ctx.globalAlpha = c.alpha * breathe * dimBoost;
      ctx.drawImage(this.smogCanvas, -c.size * 0.5, -c.size * 0.5, c.size, c.size);
      ctx.restore();
    }
    ctx.restore();
  }

  drawSpotlightFloorPools(ctx: CanvasRenderingContext2D, totalTime: number): void {
    const isAnalog = getUiTheme() === 'analog';
    const powerScale = isAnalog ? 1 - this.powerDim * 0.62 : 1;
    const baseCore = isAnalog ? 0.30 : 0.24;
    const baseMid = isAnalog ? 0.17 : 0.14;
    const baseOuter = isAnalog ? 0.05 : 0.04;

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS - 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';

    for (const spot of this.spotlights) {
      const flicker = this.getSpotlightFlicker(spot, totalTime) * powerScale;
      const angle = Math.atan2(spot.aimY - spot.originY, spot.aimX - spot.originX);

      ctx.save();
      ctx.translate(spot.aimX, spot.aimY);
      ctx.rotate(angle);
      ctx.translate(12, 0);
      ctx.scale(1.42, 0.88);

      const poolRadius = isAnalog ? 84 : 78;
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, poolRadius);
      grad.addColorStop(0, `rgba(${spot.colorRgb}, ${(baseCore * flicker).toFixed(3)})`);
      grad.addColorStop(0.46, `rgba(${spot.colorRgb}, ${(baseCore * flicker).toFixed(3)})`);
      grad.addColorStop(0.66, `rgba(${spot.colorRgb}, ${(baseMid * flicker).toFixed(3)})`);
      grad.addColorStop(0.84, `rgba(${spot.colorRgb}, ${(baseOuter * flicker).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${spot.colorRgb}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, poolRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Electric rim-wall reflection sheen on the arena-facing side of a fighter.
   */
  drawFighterRimSheen(
    ctx: CanvasRenderingContext2D,
    f: FighterState,
    electrocuting: boolean,
    rimPower = 1,
  ): void {
    if (rimPower <= 0.005 || f.ringOut || electrocuting || f.dropTimer > 0) return;

    const distFromCenter = Math.hypot(f.x, f.y);
    const rimGlowStart = ARENA_RADIUS * 0.45;
    if (distFromCenter <= rimGlowStart) return;

    const edgeT = clamp(
      (distFromCenter - rimGlowStart) / (ARENA_RADIUS - rimGlowStart),
      0,
      1,
    );
    const inDanger = distFromCenter > EDGE_DANGER_THRESHOLD;
    const wallAngle = Math.atan2(f.y, f.x);
    const sheenColor = inDanger ? '251, 113, 133' : '125, 211, 252';
    const sheenAlpha = (inDanger ? 0.42 : 0.28) * edgeT * rimPower;

    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.globalCompositeOperation = 'lighter';
    ctx.rotate(wallAngle);
    const sheenGrad = ctx.createRadialGradient(13, 0, 1, 10, 0, 22);
    sheenGrad.addColorStop(0, `rgba(${sheenColor}, ${sheenAlpha.toFixed(3)})`);
    sheenGrad.addColorStop(0.65, `rgba(${sheenColor}, ${(sheenAlpha * 0.35).toFixed(3)})`);
    sheenGrad.addColorStop(1, `rgba(${sheenColor}, 0)`);
    ctx.fillStyle = sheenGrad;
    ctx.beginPath();
    ctx.arc(10, 0, 22, -Math.PI * 0.55, Math.PI * 0.55);
    ctx.fill();
    ctx.restore();
  }

  drawVolumetricBeams(ctx: CanvasRenderingContext2D, totalTime: number): void {
    const isAnalog = getUiTheme() === 'analog';
    const powerScale = isAnalog ? 1 - this.powerDim * 0.64 : 1;

    for (let sIdx = 0; sIdx < this.spotlights.length; sIdx++) {
      const spot = this.spotlights[sIdx];
      const flicker = this.getSpotlightFlicker(spot, totalTime) * powerScale;
      const dx = spot.aimX - spot.originX;
      const dy = spot.aimY - spot.originY;
      const dist = Math.max(40, Math.hypot(dx, dy));
      const angle = Math.atan2(dy, dx);

      ctx.save();
      ctx.translate(spot.originX, spot.originY);
      ctx.rotate(angle);

      // Outer volumetric spotlight cone
      const coneLen = dist + 48;
      const halfStart = 9;
      const halfEnd = 64;
      const outerGrad = ctx.createLinearGradient(0, 0, coneLen, 0);
      outerGrad.addColorStop(0, `rgba(${spot.colorRgb}, ${(0.24 * flicker).toFixed(3)})`);
      outerGrad.addColorStop(0.65, `rgba(${spot.colorRgb}, ${(0.095 * flicker).toFixed(3)})`);
      outerGrad.addColorStop(0.9, `rgba(${spot.colorRgb}, ${(0.035 * flicker).toFixed(3)})`);
      outerGrad.addColorStop(1, `rgba(${spot.colorRgb}, 0)`);

      ctx.fillStyle = outerGrad;
      ctx.beginPath();
      ctx.moveTo(6, -halfStart);
      ctx.lineTo(coneLen, -halfEnd);
      ctx.lineTo(coneLen, halfEnd);
      ctx.lineTo(6, halfStart);
      ctx.closePath();
      ctx.fill();

      // Tighter inner dusty beam core
      const innerGrad = ctx.createLinearGradient(0, 0, dist + 25, 0);
      innerGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.16 * flicker).toFixed(3)})`);
      innerGrad.addColorStop(0.75, `rgba(${spot.colorRgb}, ${(0.045 * flicker).toFixed(3)})`);
      innerGrad.addColorStop(1, `rgba(${spot.colorRgb}, 0)`);

      ctx.fillStyle = innerGrad;
      ctx.beginPath();
      ctx.moveTo(6, -4.5);
      ctx.lineTo(dist + 25, -34);
      ctx.lineTo(dist + 25, 34);
      ctx.lineTo(6, 4.5);
      ctx.closePath();
      ctx.fill();

      // Illuminated industrial dust motes suspended inside the spotlight cone (Analog)
      if (isAnalog && flicker > 0.15) {
        const motes = this.beamDust[sIdx];
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < motes.length; i++) {
          const m = motes[i];
          const t = (m.phase + totalTime * m.speed) % 1;
          const along = 22 + t * (coneLen - 34);
          const halfW = halfStart + (halfEnd - halfStart) * (along / coneLen);
          const across =
            (m.lateral + Math.sin(totalTime * m.swayFreq + m.phase * 12) * m.swayAmp) *
            halfW *
            0.55;
          const fade = Math.sin(t * Math.PI);
          const twinkle = 0.72 + 0.28 * Math.sin(totalTime * 6.5 + i * 2.1);
          const a = m.alpha * fade * twinkle * flicker;
          if (a <= 0.02) continue;
          ctx.fillStyle = `rgba(${spot.colorRgb}, ${a.toFixed(3)})`;
          ctx.fillRect(along - m.size * 0.5, across - m.size * 0.5, m.size, m.size);
        }
        ctx.restore();
      }

      // Rotating industrial spotlight fixture housing
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#05080F';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-14, -10, 20, 20, 4);
      ctx.fill();
      ctx.stroke();

      // Lamp bezel / visor hood
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.moveTo(4, -11);
      ctx.lineTo(12, -13);
      ctx.lineTo(12, 13);
      ctx.lineTo(4, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing bulb lens
      ctx.fillStyle = `rgba(${spot.colorRgb}, ${(0.95 * flicker).toFixed(3)})`;
      ctx.shadowColor = `rgb(${spot.colorRgb})`;
      ctx.shadowBlur = 12 * powerScale;
      ctx.beginPath();
      ctx.ellipse(8, 0, 3.2, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.restore();
    }
  }

  /**
   * Balanced screen-space elliptical vignette + reactive combat tension pulse +
   * subtle old surveillance-camera lens grit & film grain (Analog theme).
   */
  drawAtmosphereVignette(
    ctx: CanvasRenderingContext2D,
    viewport: Readonly<ViewportTransform>,
    totalTime: number,
    godMode = false,
  ): void {
    const { width, height, centerX, centerY } = viewport;
    if (width <= 0 || height <= 0) return;

    this.ensureAtmosphereTextures();

    const tensionPulse =
      this.tension > 0.01 ? this.tension * (0.76 + 0.24 * Math.sin(totalTime * 7.2)) : 0;

    // Wide, balanced clear opening around the visible arena center (follows drawer slides)
    const halfW = Math.max(width * 0.46, Math.min(centerX, width - centerX));
    const halfH = Math.max(height * 0.46, Math.min(centerY, height - centerY));
    const squeeze = 1 - tensionPulse * 0.04;
    const rx = halfW * 1.15 * squeeze;
    const ry = halfH * 1.15 * squeeze;

    const baseStrength = (godMode ? 0.78 : 1) * (1 + this.powerDim * 0.22);

    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.scale(rx, ry);

    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, 'rgba(3, 5, 10, 0)');
    grad.addColorStop(0.46, 'rgba(3, 5, 10, 0)');
    grad.addColorStop(0.68, `rgba(3, 5, 10, ${(0.12 * baseStrength).toFixed(3)})`);
    grad.addColorStop(0.84, `rgba(2, 4, 9, ${(0.29 * baseStrength).toFixed(3)})`);
    grad.addColorStop(0.95, `rgba(2, 3, 8, ${(0.43 * baseStrength).toFixed(3)})`);
    grad.addColorStop(1, `rgba(1, 2, 6, ${Math.min(0.68, 0.54 * baseStrength).toFixed(3)})`);

    ctx.fillStyle = grad;
    ctx.fillRect(-centerX / rx, -centerY / ry, width / rx, height / ry);

    // Subtle crimson edge pulse during rim danger or final round countdown
    if (tensionPulse > 0.015 && !godMode) {
      const redGrad = ctx.createRadialGradient(0, 0, 0.56, 0, 0, 1);
      redGrad.addColorStop(0, 'rgba(60, 8, 14, 0)');
      redGrad.addColorStop(0.75, `rgba(70, 10, 18, ${(0.10 * tensionPulse).toFixed(3)})`);
      redGrad.addColorStop(1, `rgba(88, 12, 20, ${(0.22 * tensionPulse).toFixed(3)})`);
      ctx.fillStyle = redGrad;
      ctx.fillRect(-centerX / rx, -centerY / ry, width / rx, height / ry);
    }

    ctx.restore();

    // Subtle overhead surveillance-camera lens smudges/scratches near the corners
    if (this.lensDirtCanvas) {
      ctx.save();
      ctx.globalAlpha = 0.20;
      ctx.drawImage(this.lensDirtCanvas, 0, 0, width, height);
      ctx.restore();
    }

    // Gentle 12 Hz analog sensor film grain (single lightweight drawImage call)
    if (this.grainCanvas) {
      const step = Math.floor(totalTime * 12);
      const jitterX = ((step * 53) % 37) - 18;
      const jitterY = ((step * 97) % 37) - 18;
      ctx.save();
      ctx.globalAlpha = 0.045;
      ctx.drawImage(this.grainCanvas, jitterX - 24, jitterY - 24, width + 48, height + 48);
      ctx.restore();
    }
  }
}
