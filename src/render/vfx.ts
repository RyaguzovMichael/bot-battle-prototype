import { FIGHTER_RADIUS, PALETTE, SCENE_CONFIG } from '../config';
import { FighterState, clamp } from '../types';
import { getUiTheme } from '../ui/uiTheme';
import type { CrowdVfxEmitter } from './environment';
import type { FighterVisual } from './fighters';

interface DustMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  ember: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  age: number;
  life: number;
  rotation: number;
  rotSpeed: number;
}

export interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  age: number;
  life: number;
}

interface Afterimage {
  x: number;
  y: number;
  radius: number;
  color: string;
  age: number;
  life: number;
  startAlpha: number;
}

interface GhostTrail {
  x: number;
  y: number;
  lookAngle: number;
  color: string;
  visorColor: string;
  age: number;
  life: number;
}

export type ShockwaveKind = 'push' | 'shield_ring' | 'edge_flash' | 'god_blast' | 'drop_impact';

interface ShockwaveArc {
  x: number;
  y: number;
  angle: number;
  color: string;
  age: number;
  life: number;
  kind: ShockwaveKind;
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

interface CreditPopup {
  startX: number;
  startY: number;
  peakY: number;
  targetX: number | null;
  targetY: number | null;
  text: string;
  age: number;
  life: number;
}

export interface RadialSparkOptions {
  x: number;
  y: number;
  count: number;
  minSpeed: number;
  speedSpread: number;
  minSize: number;
  sizeSpread: number;
  minLife: number;
  lifeSpread: number;
  jitterPos?: number;
  rotSpeedSpread?: number;
  evenlySpaced?: boolean;
  colorAt: (index: number) => string;
}

/**
 * Centralized VFX particle, smoke, trail, shockwave, crowd spark/chant,
 * player indicator, and screen-space vignette system.
 */
export class VfxSystem implements CrowdVfxEmitter {
  private dust: DustMote[] = [];
  private particles: Particle[] = [];
  private smoke: SmokePuff[] = [];
  private afterimages: Afterimage[] = [];
  private ghosts: GhostTrail[] = [];
  private shockwaves: ShockwaveArc[] = [];
  private weldSparks: WeldingSpark[] = [];
  private chants: CrowdChant[] = [];
  private creditPopups: CreditPopup[] = [];

  constructor() {
    this.initDust();
  }

  private initDust(): void {
    this.dust = [];
    for (let i = 0; i < SCENE_CONFIG.dustCount; i++) {
      const ember = i % 5 === 0;
      this.dust.push({
        x: (Math.random() - 0.5) * 1400,
        y: (Math.random() - 0.5) * 900,
        vx: (Math.random() - 0.5) * 10,
        vy: -5 - Math.random() * 12,
        size: ember ? 1.5 + Math.random() * 1.6 : 1.2 + Math.random() * 2.2,
        alpha: ember ? 0.25 + Math.random() * 0.3 : 0.08 + Math.random() * 0.16,
        ember,
      });
    }
  }

  reset(): void {
    this.particles = [];
    this.smoke = [];
    this.afterimages = [];
    this.ghosts = [];
    this.shockwaves = [];
    this.weldSparks = [];
    this.chants = [];
    this.creditPopups = [];
  }

  addParticle(p: Particle): void {
    this.particles.push(p);
  }

  addSmoke(s: SmokePuff): void {
    this.smoke.push(s);
  }

  spawnRadialSparks(opts: RadialSparkOptions): void {
    const jitter = opts.jitterPos ?? 0;
    const rotSpread = opts.rotSpeedSpread ?? 14;
    for (let i = 0; i < opts.count; i++) {
      const ang = opts.evenlySpaced
        ? (i / opts.count) * Math.PI * 2 + (Math.random() - 0.5) * 0.25
        : Math.random() * Math.PI * 2;
      const spd = opts.minSpeed + Math.random() * opts.speedSpread;
      this.particles.push({
        x: opts.x + (jitter > 0 ? (Math.random() - 0.5) * jitter : 0),
        y: opts.y + (jitter > 0 ? (Math.random() - 0.5) * jitter : 0),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: opts.minSize + Math.random() * opts.sizeSpread,
        color: opts.colorAt(i),
        age: 0,
        life: opts.minLife + Math.random() * opts.lifeSpread,
        rotation: Math.random() * Math.PI,
        rotSpeed: (Math.random() - 0.5) * rotSpread,
      });
    }
  }

  spawnHandAfterimages(
    x: number,
    y: number,
    angle: number,
    color: string,
    mode: 'jab' | 'push',
    hand: 'left' | 'right' = 'right',
  ): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const rightX = -sin;
    const rightY = cos;

    if (mode === 'jab') {
      const handSign = hand === 'left' ? -1 : 1;
      for (let i = 0; i < 4; i++) {
        const f = (i + 1) / 4;
        const fwd = 14 + f * 36;
        const lat = handSign * (15 - f * 7);
        this.afterimages.push({
          x: x + cos * fwd + rightX * lat,
          y: y + sin * fwd + rightY * lat,
          radius: 3.8 + f * 2.6,
          color,
          age: (3 - i) * 0.02,
          life: 0.18,
          startAlpha: 0.12 + f * 0.38,
        });
      }
      return;
    }

    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const f = (i + 1) / 4;
        const fwd = 10 + f * 36;
        const lat = side * (8 + f * 6);
        this.afterimages.push({
          x: x + cos * fwd + rightX * lat,
          y: y + sin * fwd + rightY * lat,
          radius: 3.8 + f * 2.6,
          color,
          age: (3 - i) * 0.02,
          life: 0.18,
          startAlpha: 0.12 + f * 0.38,
        });
      }
    }
  }

  spawnGhost(x: number, y: number, lookAngle: number, isBlue: boolean): void {
    this.ghosts.push({
      x,
      y,
      lookAngle,
      color: isBlue ? PALETTE.blueBody : PALETTE.redBody,
      visorColor: isBlue ? PALETTE.blueVisor : PALETTE.redVisor,
      age: 0,
      life: 0.22,
    });
  }

  spawnShockwave(
    x: number,
    y: number,
    angle: number,
    color: string,
    life: number,
    kind: ShockwaveKind,
  ): void {
    this.shockwaves.push({ x, y, angle, color, age: 0, life, kind });
  }

  spawnWeldSparks(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 25 + Math.random() * 55;
      this.weldSparks.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 15,
        age: 0,
        life: 0.25 + Math.random() * 0.2,
        color: Math.random() > 0.4 ? '#FCD34D' : '#FB923C',
      });
    }
  }

  spawnChant(x: number, y: number, text: string, color: string): void {
    this.chants.push({ x, y, vy: -13, text, color, age: 0, life: 1.55 });
  }

  spawnCreditPopup(
    screenX: number,
    screenY: number,
    amount: number,
    target?: { x: number; y: number } | null,
  ): void {
    if (amount <= 0) return;
    this.creditPopups.push({
      startX: screenX,
      startY: screenY,
      peakY: screenY - 38,
      targetX: target ? target.x : null,
      targetY: target ? target.y : null,
      text: `+${amount} CR`,
      age: 0,
      life: target ? 1.08 : 1.15,
    });
  }

  update(dt: number): void {
    for (const m of this.dust) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.y < -460) m.y = 460;
      if (m.x < -720) m.x = 720;
      if (m.x > 720) m.x = -720;
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-5.5 * dt);
      p.vy *= Math.exp(-5.5 * dt);
      p.rotation += p.rotSpeed * dt;
    }

    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const s = this.smoke[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.smoke.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= Math.exp(-3.5 * dt);
      s.vy *= Math.exp(-3.5 * dt);
      s.radius += dt * 11;
    }

    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].age += dt;
      if (this.afterimages[i].age >= this.afterimages[i].life) this.afterimages.splice(i, 1);
    }

    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      this.ghosts[i].age += dt;
      if (this.ghosts[i].age >= this.ghosts[i].life) this.ghosts.splice(i, 1);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      this.shockwaves[i].age += dt;
      if (this.shockwaves[i].age >= this.shockwaves[i].life) this.shockwaves.splice(i, 1);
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

    for (let i = this.creditPopups.length - 1; i >= 0; i--) {
      const cp = this.creditPopups[i];
      cp.age += dt;
      if (cp.age >= cp.life) this.creditPopups.splice(i, 1);
    }
  }

  drawDustAndEmbers(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number,
    viewW: number,
    viewH: number,
    totalTime: number,
  ): void {
    const halfW = viewW * 0.55;
    const halfH = viewH * 0.55;
    for (const m of this.dust) {
      if (Math.abs(m.x - camX) > halfW || Math.abs(m.y - camY) > halfH) continue;
      if (m.ember) {
        const flicker = 0.7 + 0.3 * Math.sin(totalTime * 11 + m.x);
        ctx.fillStyle = `rgba(251, 146, 60, ${(m.alpha * flicker).toFixed(3)})`;
      } else {
        ctx.fillStyle = `rgba(148, 163, 184, ${m.alpha.toFixed(3)})`;
      }
      ctx.fillRect(m.x, m.y, m.size, m.size);
    }
  }

  drawGroundVfx(ctx: CanvasRenderingContext2D): void {
    // Smoke puffs
    for (const s of this.smoke) {
      const p = clamp(s.age / s.life, 0, 1);
      ctx.save();
      ctx.globalAlpha = s.alpha * (1 - p);
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Dash ghosts
    for (const g of this.ghosts) {
      const alpha = (1 - g.age / g.life) * 0.42;
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.lookAngle);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = g.color;
      ctx.beginPath();
      ctx.roundRect(-11, -17, 22, 34, 8);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(-9, -9, 18, 18, 5);
      ctx.fill();
      ctx.fillStyle = g.visorColor;
      ctx.fillRect(4, -6, 4, 12);
      ctx.restore();
    }

    // Attack hand afterimages
    for (const a of this.afterimages) {
      const lifeRatio = 1 - clamp(a.age / a.life, 0, 1);
      ctx.save();
      ctx.globalAlpha = a.startAlpha * lifeRatio;
      ctx.fillStyle = a.color;
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.radius * (0.65 + 0.35 * lifeRatio), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawCrowdVfx(ctx: CanvasRenderingContext2D): void {
    for (const sp of this.weldSparks) {
      const a = 1 - clamp(sp.age / sp.life, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = sp.color;
      ctx.fillRect(sp.x - 1, sp.y - 1, 2.2, 2.2);
      ctx.restore();
    }

    for (const c of this.chants) {
      const p = clamp(c.age / c.life, 0, 1);
      const alpha = p < 0.12 ? p / 0.12 : p < 0.65 ? 1 : 1 - (p - 0.65) / 0.35;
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

  drawTopVfx(ctx: CanvasRenderingContext2D): void {
    // Shockwaves
    for (const s of this.shockwaves) {
      const p = clamp(s.age / s.life, 0, 1);
      const alpha = 1 - p;

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = s.color;
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 12;

      if (s.kind === 'push') {
        ctx.rotate(s.angle);
        ctx.lineWidth = 4 * (1 - p * 0.6);
        ctx.beginPath();
        ctx.arc(0, 0, 14 + p * 34, -0.78, 0.78);
        ctx.stroke();
      } else if (s.kind === 'shield_ring') {
        ctx.lineWidth = 3 * (1 - p * 0.5);
        ctx.beginPath();
        ctx.arc(0, 0, 10 + p * 26, 0, Math.PI * 2);
        ctx.stroke();
      } else if (s.kind === 'god_blast') {
        ctx.lineWidth = 6 * (1 - p * 0.5);
        ctx.beginPath();
        ctx.arc(0, 0, 18 + p * (235 - 18), 0, Math.PI * 2);
        ctx.stroke();

        const innerR = 12 + p * 200;
        ctx.strokeStyle = '#38BDF8';
        ctx.shadowColor = '#38BDF8';
        ctx.lineWidth = 3 * (1 - p * 0.6);
        ctx.beginPath();
        ctx.arc(0, 0, innerR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = '#FFFFFF';
        ctx.shadowColor = '#FFFFFF';
        ctx.lineWidth = 1.4 * (1 - p * 0.6);
        ctx.beginPath();
        ctx.arc(0, 0, innerR, 0, Math.PI * 2);
        ctx.stroke();
      } else if (s.kind === 'drop_impact') {
        ctx.lineWidth = 3.5 * (1 - p * 0.6);
        ctx.beginPath();
        ctx.arc(0, 0, 14 + p * 38, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.lineWidth = 5 * (1 - p * 0.5);
        ctx.beginPath();
        ctx.arc(0, 0, 12 + p * 52, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Sparks & impact particles
    for (const p of this.particles) {
      const lifeRatio = 1 - clamp(p.age / p.life, 0, 1);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = lifeRatio;
      ctx.fillStyle = p.color;
      const sz = p.size * (0.4 + 0.6 * lifeRatio);
      ctx.fillRect(-sz * 0.5, -sz * 0.5, sz, sz);
      ctx.restore();
    }
  }

  drawScreenCreditPopups(ctx: CanvasRenderingContext2D): void {
    for (const cp of this.creditPopups) {
      const p = clamp(cp.age / cp.life, 0, 1);
      const fadeIn = clamp(p / 0.12, 0, 1);
      const riseSplit = 0.36;

      let x = cp.startX;
      let y = cp.peakY;
      let scale = 1;
      let fadeOut = 1;

      if (p < riseSplit || cp.targetX === null || cp.targetY === null) {
        const riseT = clamp(p / riseSplit, 0, 1);
        const easedRise = 1 - Math.pow(1 - riseT, 3);
        y = cp.startY + (cp.peakY - cp.startY) * easedRise;
        scale = 0.78 + 0.34 * Math.sin(riseT * Math.PI * 0.5);
        if (cp.targetX === null && p > 0.65) {
          fadeOut = clamp((1 - p) / 0.35, 0, 1);
        }
      } else {
        const flyT = clamp((p - riseSplit) / (1 - riseSplit), 0, 1);
        const easedFly = flyT * flyT * (3 - 2 * flyT);
        const ctrlX = (cp.startX + cp.targetX) * 0.5;
        const ctrlY = Math.min(cp.peakY, cp.targetY) - 48;
        const inv = 1 - easedFly;
        x = inv * inv * cp.startX + 2 * inv * easedFly * ctrlX + easedFly * easedFly * cp.targetX;
        y = inv * inv * cp.peakY + 2 * inv * easedFly * ctrlY + easedFly * easedFly * cp.targetY;
        scale = 1.12 - 0.42 * easedFly;
        fadeOut = flyT > 0.72 ? clamp((1 - flyT) / 0.28, 0, 1) : 1;
      }

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      ctx.globalAlpha = fadeIn * fadeOut;
      ctx.font = '800 15px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.6;
      ctx.strokeStyle = 'rgba(5, 8, 15, 0.94)';
      ctx.strokeText(cp.text, 0, 0);
      ctx.shadowColor = 'rgba(245, 158, 11, 0.9)';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#FDE047';
      ctx.fillText(cp.text, 0, 0);
      ctx.restore();
    }
  }

  drawPlayerTriangle(
    ctx: CanvasRenderingContext2D,
    blue: FighterState,
    shattered: boolean,
    totalTime: number,
  ): void {
    if (blue.ringOut || shattered || blue.dropTimer > 0) return;

    if (getUiTheme() === 'analog') {
      this.drawAnalogPlayerMarker(ctx, blue, totalTime);
      return;
    }

    const bob = Math.sin(totalTime * 5.2) * 2.2;
    const tipY = blue.y - FIGHTER_RADIUS - 11 + bob;
    const halfW = 6.2;
    const height = 8.5;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(blue.x, tipY);
    ctx.lineTo(blue.x - halfW, tipY - height);
    ctx.lineTo(blue.x + halfW, tipY - height);
    ctx.closePath();

    ctx.shadowColor = PALETTE.blueBody;
    ctx.shadowBlur = 9;
    ctx.fillStyle = '#38BDF8';
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = PALETTE.stroke;
    ctx.lineWidth = 1.7;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Tactile riveted dark-iron pointer badge with a glowing cyan vacuum-filament core
   * and delicate surveillance-camera rangefinder ticks for the Analog theme.
   */
  private drawAnalogPlayerMarker(
    ctx: CanvasRenderingContext2D,
    blue: FighterState,
    totalTime: number,
  ): void {
    const bob = Math.sin(totalTime * 4.4) * 1.9;
    const tipY = blue.y - FIGHTER_RADIUS - 11.5 + bob;
    const isGod = blue.godMode;
    const hum = 0.90 + 0.10 * Math.sin(totalTime * (isGod ? 14 : 6.2));
    const tickBreath = Math.sin(totalTime * 3.1) * 0.55;

    ctx.save();
    ctx.translate(blue.x, tipY);

    // 1. Subtle ground/air depth shadow behind the iron housing
    ctx.save();
    ctx.translate(1.4, 2.2);
    ctx.fillStyle = 'rgba(2, 4, 9, 0.58)';
    ctx.beginPath();
    ctx.moveTo(0, 0.5);
    ctx.lineTo(-7.6, -7.2);
    ctx.lineTo(-7.6, -10.4);
    ctx.lineTo(-5.6, -12.3);
    ctx.lineTo(5.6, -12.3);
    ctx.lineTo(7.6, -10.4);
    ctx.lineTo(7.6, -7.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 2. Soft cyan vacuum-lamp ambient bloom behind/around the filament window
    const glowR = isGod ? 14 : 11.5;
    const glowGrad = ctx.createRadialGradient(0, -6.4, 1, 0, -6.4, glowR);
    glowGrad.addColorStop(
      0,
      isGod
        ? `rgba(125, 211, 252, ${(0.42 * hum).toFixed(3)})`
        : `rgba(34, 184, 255, ${(0.28 * hum).toFixed(3)})`,
    );
    glowGrad.addColorStop(1, 'rgba(34, 184, 255, 0)');
    ctx.fillStyle = glowGrad;
    ctx.beginPath();
    ctx.arc(0, -6.4, glowR, 0, Math.PI * 2);
    ctx.fill();

    // 3. Flanking surveillance-camera target brackets (very crisp & understated)
    const tickX = 10.2 + tickBreath;
    ctx.strokeStyle = isGod ? 'rgba(186, 230, 253, 0.56)' : 'rgba(165, 200, 224, 0.34)';
    ctx.lineWidth = 1.05;
    ctx.lineCap = 'square';
    ctx.beginPath();
    // Left mini bracket
    ctx.moveTo(-tickX, -10.6);
    ctx.lineTo(-tickX - 1.6, -10.6);
    ctx.lineTo(-tickX - 1.6, -6.4);
    ctx.lineTo(-tickX, -6.4);
    // Right mini bracket
    ctx.moveTo(tickX, -10.6);
    ctx.lineTo(tickX + 1.6, -10.6);
    ctx.lineTo(tickX + 1.6, -6.4);
    ctx.lineTo(tickX, -6.4);
    ctx.stroke();

    // 4. Heavy chamfered cast-iron pointer housing
    const bodyGrad = ctx.createLinearGradient(0, -12.3, 0, 0);
    bodyGrad.addColorStop(0, '#363B42');
    bodyGrad.addColorStop(0.42, '#22262C');
    bodyGrad.addColorStop(1, '#12151A');

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-7.5, -7.2);
    ctx.lineTo(-7.5, -10.3);
    ctx.lineTo(-5.5, -12.2);
    ctx.lineTo(5.5, -12.2);
    ctx.lineTo(7.5, -10.3);
    ctx.lineTo(7.5, -7.2);
    ctx.closePath();
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // Dark iron outer contour
    ctx.strokeStyle = '#07090D';
    ctx.lineWidth = 1.45;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Subtle weathered brass/rust top bevel highlight
    ctx.strokeStyle = 'rgba(178, 134, 90, 0.45)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(-6.3, -9.8);
    ctx.lineTo(-5.0, -11.1);
    ctx.lineTo(5.0, -11.1);
    ctx.lineTo(6.3, -9.8);
    ctx.stroke();

    // Two tiny riveted fasteners in upper corners
    for (const rx of [-4.6, 4.6]) {
      ctx.fillStyle = '#0B0D11';
      ctx.beginPath();
      ctx.arc(rx, -9.2, 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7C756C';
      ctx.beginPath();
      ctx.arc(rx - 0.25, -9.45, 0.55, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Recessed dark glass cavity for the cyan indicator chevron
    ctx.beginPath();
    ctx.moveTo(0, -2.5);
    ctx.lineTo(-4.0, -7.5);
    ctx.lineTo(4.0, -7.5);
    ctx.closePath();
    ctx.fillStyle = '#07111C';
    ctx.fill();

    // 6. Glowing cyan vacuum-bulb indicator arrow inside the cavity
    const bulbGrad = ctx.createLinearGradient(0, -8.0, 0, -2.6);
    if (isGod) {
      bulbGrad.addColorStop(0, '#E0F2FE');
      bulbGrad.addColorStop(0.5, '#38BDF8');
      bulbGrad.addColorStop(1, '#0284C7');
    } else {
      bulbGrad.addColorStop(0, '#7DD3FC');
      bulbGrad.addColorStop(0.55, '#22B8FF');
      bulbGrad.addColorStop(1, '#0B69A3');
    }
    ctx.beginPath();
    ctx.moveTo(0, -3.1);
    ctx.lineTo(-3.2, -7.1);
    ctx.lineTo(3.2, -7.1);
    ctx.closePath();
    ctx.globalAlpha = hum;
    ctx.fillStyle = bulbGrad;
    ctx.fill();

    // Hot filament core & tiny glass specular glint
    ctx.strokeStyle = isGod ? '#FFFFFF' : '#E0F2FE';
    ctx.lineWidth = 0.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -4.1);
    ctx.lineTo(0, -6.4);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(-2.1, -6.7);
    ctx.lineTo(1.6, -6.7);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Barely-visible rotating orbital micro-halo above a stunned bot's head —
   * an understated implicit secondary cue complementing powered-down eyes.
   */
  drawFighterStunHalo(
    ctx: CanvasRenderingContext2D,
    f: FighterState,
    v: FighterVisual,
  ): void {
    if (!v.stunActive || v.shattered || f.ringOut || f.dropTimer > 0 || f.hp <= 0 || f.hitstun <= 0) {
      return;
    }

    const fadeIn = clamp(v.stunElapsed / 0.12, 0, 1);
    const fadeOut = clamp((f.hitstun - 0.04) / 0.16, 0, 1);
    const env = fadeIn * fadeOut;
    if (env <= 0.01) return;

    const cx = f.x + v.headOffX;
    const cy = f.y + v.headOffY - 12.5;
    const rx = 12.5;
    const ry = 4.2;
    const tilt = -0.07 + Math.sin(v.stunElapsed * 3.2) * 0.04;
    const baseAngle = v.stunElapsed * 4.2 + (f.id === 'blue' ? 0 : 1.1);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tilt);

    // Whisper-thin orbital track
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 0.85;
    ctx.globalAlpha = 0.09 * env;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    // 3 tiny delicate rotating cross-glints with faint ghost arc trails
    const moteCount = 3;
    for (let i = 0; i < moteCount; i++) {
      const ang = baseAngle + i * ((Math.PI * 2) / moteCount);
      const depth = 0.5 + 0.5 * Math.sin(ang);

      // Delicate trailing arc behind the orbiting glint
      ctx.strokeStyle = '#BAE6FD';
      ctx.lineWidth = 0.9;
      ctx.lineCap = 'round';
      for (let s = 0; s < 3; s++) {
        const a1 = ang - s * 0.16;
        const a0 = ang - (s + 1) * 0.16;
        ctx.globalAlpha = 0.12 * (1 - s / 3) * (0.55 + 0.45 * depth) * env;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a0) * rx, Math.sin(a0) * ry);
        ctx.lineTo(Math.cos(a1) * rx, Math.sin(a1) * ry);
        ctx.stroke();
      }

      const mx = Math.cos(ang) * rx;
      const my = Math.sin(ang) * ry;
      const outer = 2.0 + 0.7 * depth;
      const inner = outer * 0.34;

      ctx.fillStyle = '#E2E8F0';
      ctx.globalAlpha = (0.13 + 0.16 * depth) * env;
      ctx.beginPath();
      for (let p = 0; p < 8; p++) {
        const r = p % 2 === 0 ? outer : inner;
        const pa = (p * Math.PI) / 4;
        const px = mx + Math.cos(pa) * r;
        const py = my + Math.sin(pa) * r;
        if (p === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  drawGodVignette(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    totalTime: number,
  ): void {
    const cx = width * 0.5;
    const cy = height * 0.5;
    const outerR = Math.hypot(cx, cy) * 1.06;
    const innerR = Math.min(width, height) * 0.28;
    const pulse = 0.88 + 0.12 * Math.sin(totalTime * 6.5);

    ctx.save();
    const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
    grad.addColorStop(0, 'rgba(14, 165, 233, 0)');
    grad.addColorStop(0.55, `rgba(14, 165, 233, ${(0.07 * pulse).toFixed(3)})`);
    grad.addColorStop(0.82, `rgba(14, 165, 233, ${(0.22 * pulse).toFixed(3)})`);
    grad.addColorStop(1, `rgba(56, 189, 248, ${(0.38 * pulse).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}
