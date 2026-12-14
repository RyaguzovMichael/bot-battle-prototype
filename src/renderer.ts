import {
  FighterRenderPose,
  FighterRenderVisual,
  ScrapPart,
  ScrapPartKind,
  drawDetailedFighter,
  drawScrapPart,
} from './fighterRenderer';
import { ScrapyardScene, drawLightningBolt } from './scrapyardScene';
import {
  ARENA_RADIUS,
  FIGHTER_RADIUS,
  FighterId,
  FighterState,
  GOD_ACTIVATION_DURATION,
  MAX_HP,
  PALETTE,
  SimEvent,
  SimState,
  clamp,
  computeActionPhase,
  getEffectiveAbilitySpec,
  lerpAngle,
} from './types';

interface DustMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  ember: boolean;
}

interface Particle {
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

interface SmokePuff {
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

interface ShockwaveArc {
  x: number;
  y: number;
  angle: number;
  color: string;
  age: number;
  life: number;
  kind: 'push' | 'shield_ring' | 'edge_flash' | 'god_blast' | 'drop_impact';
}

interface BlockLightningArc {
  fromX: number;
  fromY: number;
  attacker: FighterId;
  color: string;
  age: number;
  life: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  age: number;
  life: number;
}

interface FighterVisual extends FighterRenderVisual {
  headVelX: number;
  headVelY: number;
  headRotVel: number;
  handBounceVel: number;
  leftHandVx: number;
  leftHandVy: number;
  rightHandVx: number;
  rightHandVy: number;
  damageSmokeTimer: number;
  skidTimer: number;
  godSparkTimer: number;
  shattered: boolean;
  electrocuteTime: number;
}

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

const CAM_MIN_DIST = 0.48;
const CAM_MAX_DIST = 0.78;
const CAM_VICTORY_DIST = 0.46;

function easeOutCubic(t: number): number {
  const inv = 1 - clamp(t, 0, 1);
  return 1 - inv * inv * inv;
}

function easeOutExpo(t: number): number {
  const c = clamp(t, 0, 1);
  return c === 1 ? 1 : 1 - Math.pow(2, -10 * c);
}

/**
 * Unconditionally stable sub-stepped semi-implicit Euler damped spring.
 */
function stepSpring(
  pos: number,
  vel: number,
  target: number,
  stiffness: number,
  damping: number,
  dt: number,
): [number, number] {
  let rem = Math.min(dt, 0.05);
  const maxStep = 1 / 120;
  let p = pos;
  let v = vel;
  while (rem > 1e-6) {
    const h = Math.min(rem, maxStep);
    const acc = stiffness * (target - p) - damping * v;
    v += acc * h;
    p += v * h;
    rem -= h;
  }
  return [p, v];
}

function createFighterVisual(): FighterVisual {
  return {
    headOffX: 0,
    headOffY: 0,
    headVelX: 0,
    headVelY: 0,
    headRot: 0,
    headRotVel: 0,
    hitFlashTimer: 0,
    handBounce: 0,
    handBounceVel: 0,
    leftHandX: 14,
    leftHandY: -15,
    leftHandVx: 0,
    leftHandVy: 0,
    rightHandX: 14,
    rightHandY: 15,
    rightHandVx: 0,
    rightHandVy: 0,
    ringOutFall: 0,
    footStride: 0,
    damageSmokeTimer: 0,
    skidTimer: 0,
    godSparkTimer: 0,
    shattered: false,
    electrocuteTime: 0,
  };
}

export class Renderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private scrapyard: ScrapyardScene;

  private viewport: ViewportTransform = {
    width: 1280,
    height: 720,
    dpr: 1,
    centerX: 640,
    centerY: 360,
    scale: 1,
  };

  private dust: DustMote[] = [];
  private particles: Particle[] = [];
  private smoke: SmokePuff[] = [];
  private afterimages: Afterimage[] = [];
  private ghosts: GhostTrail[] = [];
  private shockwaves: ShockwaveArc[] = [];
  private blockBolts: BlockLightningArc[] = [];
  private floatingTexts: FloatingText[] = [];
  private scrapParts: ScrapPart[] = [];

  private visuals: Record<FighterId, FighterVisual> = {
    blue: createFighterVisual(),
    red: createFighterVisual(),
  };

  public hitstopTimer = 0;
  private shakeTimer = 0;
  private shakeDuration = 0.15;
  private shakeAmp = 0;
  private totalTime = 0;
  private dashTrailAccum: Record<FighterId, number> = { blue: 0, red: 0 };
  private isMobile = false;

  private camX = 0;
  private camY = 0;
  private camDist = CAM_MAX_DIST;
  private cameraTarget: CameraTarget = { mode: 'duel' };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Failed to get 2D context');
    this.ctx = ctx;

    this.scrapyard = new ScrapyardScene();
    this.initDust();
    this.resize();
  }

  private initDust(): void {
    this.dust = [];
    for (let i = 0; i < 65; i++) {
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

  setMobileMode(enabled: boolean): void {
    if (this.isMobile !== enabled) {
      this.isMobile = enabled;
      this.resize();
    }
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

    document.documentElement.style.setProperty(
      '--arena-center-y',
      `${Math.round(centerY)}px`,
    );
    document.documentElement.style.setProperty(
      '--arena-radius-px',
      `${Math.round(ARENA_RADIUS * scale)}px`,
    );
  }

  setCameraTarget(target: CameraTarget): void {
    this.cameraTarget = target;
  }

  private getEffectiveScale(): number {
    return this.viewport.scale / this.camDist;
  }

  screenToWorld = (sx: number, sy: number): { x: number; y: number } => {
    const effScale = this.getEffectiveScale();
    return {
      x: (sx - this.viewport.centerX) / effScale + this.camX,
      y: (sy - this.viewport.centerY) / effScale + this.camY,
    };
  };

  resetVisuals(): void {
    this.particles = [];
    this.smoke = [];
    this.afterimages = [];
    this.ghosts = [];
    this.shockwaves = [];
    this.blockBolts = [];
    this.floatingTexts = [];
    this.scrapParts = [];
    this.visuals.blue = createFighterVisual();
    this.visuals.red = createFighterVisual();
    this.hitstopTimer = 0;
    this.shakeTimer = 0;
    this.dashTrailAccum = { blue: 0, red: 0 };
    this.cameraTarget = { mode: 'duel' };
    this.scrapyard.resetRoundDecals();
  }

  ingestEvents(events: SimEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'jab_active': {
          const color = ev.attacker === 'blue' ? PALETTE.blueBody : PALETTE.redBody;
          const cos = Math.cos(ev.angle);
          const sin = Math.sin(ev.angle);
          const rightX = -sin;
          const rightY = cos;
          const handSign = ev.hand === 'left' ? -1 : 1;
          for (let i = 0; i < 4; i++) {
            const f = (i + 1) / 4;
            const fwd = 14 + f * 36;
            const lat = handSign * (15 - f * 7);
            this.afterimages.push({
              x: ev.x + cos * fwd + rightX * lat,
              y: ev.y + sin * fwd + rightY * lat,
              radius: 3.8 + f * 2.6,
              color,
              age: (3 - i) * 0.02,
              life: 0.18,
              startAlpha: 0.12 + f * 0.38,
            });
          }
          break;
        }
        case 'push_active': {
          const color = ev.attacker === 'blue' ? PALETTE.blueBody : PALETTE.redBody;
          const cos = Math.cos(ev.angle);
          const sin = Math.sin(ev.angle);
          const rightX = -sin;
          const rightY = cos;
          for (const side of [-1, 1]) {
            for (let i = 0; i < 4; i++) {
              const f = (i + 1) / 4;
              const fwd = 10 + f * 36;
              const lat = side * (8 + f * 6);
              this.afterimages.push({
                x: ev.x + cos * fwd + rightX * lat,
                y: ev.y + sin * fwd + rightY * lat,
                radius: 3.8 + f * 2.6,
                color,
                age: (3 - i) * 0.02,
                life: 0.18,
                startAlpha: 0.12 + f * 0.38,
              });
            }
          }
          this.shockwaves.push({
            x: ev.x + cos * 22,
            y: ev.y + sin * 22,
            angle: ev.angle,
            color,
            age: 0,
            life: 0.24,
            kind: 'push',
          });
          break;
        }
        case 'dash_start': {
          const isBlue = ev.fighter === 'blue';
          this.ghosts.push({
            x: ev.x,
            y: ev.y,
            lookAngle: ev.angle,
            color: isBlue ? PALETTE.blueBody : PALETTE.redBody,
            visorColor: isBlue ? PALETTE.blueVisor : PALETTE.redVisor,
            age: 0,
            life: 0.22,
          });
          this.dashTrailAccum[ev.fighter] = 0;

          // Exhaust scorch decal & smoke puffs on Dash
          this.scrapyard.stampScorchMark(ev.x, ev.y, ev.angle);
          const backX = -Math.cos(ev.angle);
          const backY = -Math.sin(ev.angle);
          for (let i = 0; i < 4; i++) {
            this.smoke.push({
              x: ev.x + backX * (8 + i * 4) + (Math.random() - 0.5) * 8,
              y: ev.y + backY * (8 + i * 4) + (Math.random() - 0.5) * 8,
              vx: backX * (35 + Math.random() * 35) + (Math.random() - 0.5) * 20,
              vy: backY * (35 + Math.random() * 35) + (Math.random() - 0.5) * 20,
              radius: 4 + Math.random() * 4,
              alpha: 0.38,
              age: 0,
              life: 0.32 + Math.random() * 0.18,
            });
          }
          break;
        }
        case 'hit': {
          const v = this.visuals[ev.target];
          v.hitFlashTimer = 0.036;
          const impulse = ev.heavy ? 8.2 : 6.2;
          v.headVelX += ev.dirX * impulse * 18;
          v.headVelY += ev.dirY * impulse * 18;
          v.headOffX = clamp(v.headOffX + ev.dirX * impulse, -10, 10);
          v.headOffY = clamp(v.headOffY + ev.dirY * impulse, -10, 10);
          v.headRotVel += (Math.random() > 0.5 ? 1 : -1) * (ev.heavy ? 8.5 : 5.5);

          this.hitstopTimer = Math.max(
            this.hitstopTimer,
            ev.godMode ? (ev.heavy ? 0.045 : 0.03) : ev.heavy ? 0.03 : 0.018,
          );
          this.shakeAmp = Math.max(
            this.shakeAmp,
            ev.godMode ? (ev.heavy ? 7.2 : 5.2) : ev.heavy ? 5.0 : 3.2,
          );
          this.shakeDuration = ev.godMode ? 0.19 : 0.15;
          this.shakeTimer = ev.godMode ? 0.19 : 0.15;

          // Stamp oil splatter decal & excite scrapyard crowd
          this.scrapyard.stampOilSplatter(ev.x, ev.y, ev.dirX, ev.dirY, ev.heavy);
          this.scrapyard.triggerExcitement(
            ev.heavy ? 0.9 : 0.55,
            ev.x,
            ev.y,
            'hit',
          );

          const sparkColor = ev.attacker === 'blue' ? PALETTE.blueVisor : PALETTE.redVisor;
          const bodyColor = ev.attacker === 'blue' ? PALETTE.blueBody : PALETTE.redBody;
          const baseAngle = Math.atan2(ev.dirY, ev.dirX);
          const count = ev.godMode ? (ev.heavy ? 18 : 14) : ev.heavy ? 12 : 9;
          for (let i = 0; i < count; i++) {
            const spread = (Math.random() - 0.5) * 1.1;
            const ang = baseAngle + spread;
            const spd = (ev.heavy ? 160 : 120) + Math.random() * 190;
            this.particles.push({
              x: ev.x,
              y: ev.y,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              size: 3 + Math.random() * 3.5,
              color: ev.godMode
                ? i % 3 === 0
                  ? '#FFFFFF'
                  : i % 2 === 0
                    ? '#38BDF8'
                    : '#7DD3FC'
                : i % 3 === 0
                  ? '#FCD34D'
                  : i % 2 === 0
                    ? bodyColor
                    : sparkColor,
              age: 0,
              life: 0.22 + Math.random() * 0.16,
              rotation: Math.random() * Math.PI,
              rotSpeed: (Math.random() - 0.5) * 12,
            });
          }
          break;
        }
        case 'blocked_hit': {
          const v = this.visuals[ev.target];
          v.handBounceVel = -120;
          this.visuals[ev.attacker].hitFlashTimer = Math.max(
            this.visuals[ev.attacker].hitFlashTimer,
            0.06,
          );
          this.blockBolts.push({
            fromX: ev.x,
            fromY: ev.y,
            attacker: ev.attacker,
            color: '#38BDF8',
            age: 0,
            life: 0.36,
          });
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.02);
          this.shakeAmp = Math.max(this.shakeAmp, 2.4);
          this.shakeDuration = 0.12;
          this.shakeTimer = 0.12;

          this.scrapyard.triggerExcitement(0.65, ev.x, ev.y, 'block');

          this.shockwaves.push({
            x: ev.x,
            y: ev.y,
            angle: Math.atan2(-ev.dirY, -ev.dirX),
            color: '#E0F2FE',
            age: 0,
            life: 0.24,
            kind: 'shield_ring',
          });

          const tangX = -ev.dirY;
          const tangY = ev.dirX;
          for (let i = 0; i < 10; i++) {
            const side = i % 2 === 0 ? 1 : -1;
            const spd = 140 + Math.random() * 170;
            const scatter = (Math.random() - 0.5) * 0.45;
            const vx = (tangX * side - ev.dirX * (0.2 + scatter)) * spd;
            const vy = (tangY * side - ev.dirY * (0.2 + scatter)) * spd;
            this.particles.push({
              x: ev.x,
              y: ev.y,
              vx,
              vy,
              size: 2.8 + Math.random() * 2.5,
              color: i % 3 === 0 ? '#FFFFFF' : '#38BDF8',
              age: 0,
              life: 0.18 + Math.random() * 0.14,
              rotation: Math.random() * Math.PI,
              rotSpeed: (Math.random() - 0.5) * 14,
            });
          }
          break;
        }
        case 'ring_out': {
          const edgeX = Math.cos(ev.exitAngle) * ARENA_RADIUS;
          const edgeY = Math.sin(ev.exitAngle) * ARENA_RADIUS;
          this.visuals[ev.loser].electrocuteTime = 0;
          this.scrapyard.stampRingOutBurn(ev.exitAngle);
          this.scrapyard.triggerExcitement(1.0, edgeX, edgeY, 'ring_out');

          this.shockwaves.push({
            x: edgeX,
            y: edgeY,
            angle: ev.exitAngle,
            color: ev.loser === 'blue' ? PALETTE.blueBody : PALETTE.redBody,
            age: 0,
            life: 0.55,
            kind: 'edge_flash',
          });
          for (let i = 0; i < 14; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 85 + Math.random() * 195;
            this.particles.push({
              x: edgeX + (Math.random() - 0.5) * 10,
              y: edgeY + (Math.random() - 0.5) * 10,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              size: 2.8 + Math.random() * 2.8,
              color: i % 2 === 0 ? '#FFFFFF' : '#38BDF8',
              age: 0,
              life: 0.22 + Math.random() * 0.16,
              rotation: Math.random() * Math.PI,
              rotSpeed: (Math.random() - 0.5) * 14,
            });
          }
          this.shakeAmp = 6.0;
          this.shakeDuration = 0.28;
          this.shakeTimer = 0.28;
          break;
        }
        case 'ko_explode': {
          this.visuals[ev.loser].shattered = true;
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.04);
          this.shakeAmp = 7.5;
          this.shakeDuration = 0.28;
          this.shakeTimer = 0.28;

          const dirLen = Math.hypot(ev.vx, ev.vy);
          const dirX = dirLen > 1 ? ev.vx / dirLen : Math.cos(ev.lookAngle + Math.PI);
          const dirY = dirLen > 1 ? ev.vy / dirLen : Math.sin(ev.lookAngle + Math.PI);
          this.scrapyard.stampOilSplatter(ev.x, ev.y, dirX, dirY, true);
          this.scrapyard.triggerExcitement(1.0, ev.x, ev.y, 'ring_out');

          const kinds: ScrapPartKind[] = [
            'chassis_left',
            'chassis_right',
            'head',
            'hand_left',
            'hand_right',
            'foot',
            'foot',
            'antenna',
            'bolt',
            'bolt',
            'bolt',
          ];
          for (let i = 0; i < kinds.length; i++) {
            const ang = (i / kinds.length) * Math.PI * 2 + (Math.random() - 0.5) * 0.6;
            const spd = 115 + Math.random() * 195;
            this.scrapParts.push({
              x: ev.x + (Math.random() - 0.5) * 8,
              y: ev.y + (Math.random() - 0.5) * 8,
              vx: Math.cos(ang) * spd + ev.vx * 0.35,
              vy: Math.sin(ang) * spd + ev.vy * 0.35,
              angle: ev.lookAngle + (Math.random() - 0.5) * 1.2,
              vAngle: (Math.random() - 0.5) * 16,
              kind: kinds[i],
              owner: ev.loser,
              scale: 1,
              alpha: 1,
            });
          }

          // Explosion smoke puffs & sparks
          for (let i = 0; i < 8; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 30 + Math.random() * 70;
            this.smoke.push({
              x: ev.x,
              y: ev.y,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd - 10,
              radius: 6 + Math.random() * 6,
              alpha: 0.45,
              age: 0,
              life: 0.55 + Math.random() * 0.25,
            });
          }
          const baseColor = ev.loser === 'blue' ? PALETTE.blueBody : PALETTE.redBody;
          for (let i = 0; i < 20; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 90 + Math.random() * 240;
            this.particles.push({
              x: ev.x,
              y: ev.y,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              size: 3 + Math.random() * 4,
              color: i % 3 === 0 ? '#FCD34D' : i % 2 === 0 ? '#FFFFFF' : baseColor,
              age: 0,
              life: 0.32 + Math.random() * 0.24,
              rotation: Math.random() * Math.PI,
              rotSpeed: (Math.random() - 0.5) * 14,
            });
          }
          break;
        }
        case 'round_end': {
          if (ev.winner === 'blue' || ev.winner === 'red') {
            this.setCameraTarget({ mode: 'fighter', id: ev.winner });
          } else {
            this.setCameraTarget({ mode: 'point', x: 0, y: 0, dist: CAM_MAX_DIST });
          }
          break;
        }
        case 'god_activate_start': {
          this.shakeAmp = Math.max(this.shakeAmp, 4.0);
          this.shakeDuration = GOD_ACTIVATION_DURATION;
          this.shakeTimer = GOD_ACTIVATION_DURATION;

          for (let i = 0; i < 12; i++) {
            const ang = (i / 12) * Math.PI * 2 + Math.random() * 0.4;
            const dist = 22 + Math.random() * 18;
            const spd = 65 + Math.random() * 55;
            const tang = ang + Math.PI * 0.65;
            this.particles.push({
              x: ev.x + Math.cos(ang) * dist,
              y: ev.y + Math.sin(ang) * dist,
              vx: -Math.cos(ang) * spd + Math.cos(tang) * 35,
              vy: -Math.sin(ang) * spd + Math.sin(tang) * 35,
              size: 2.5 + Math.random() * 2.2,
              color:
                i % 3 === 0
                  ? '#7DD3FC'
                  : i % 3 === 1
                    ? '#38BDF8'
                    : '#FFFFFF',
              age: 0,
              life: 0.25 + Math.random() * 0.2,
              rotation: Math.random() * Math.PI,
              rotSpeed: (Math.random() - 0.5) * 14,
            });
          }
          break;
        }
        case 'god_blast': {
          this.shockwaves.push({
            x: ev.x,
            y: ev.y,
            angle: 0,
            color: '#0EA5E9',
            age: 0,
            life: 0.48,
            kind: 'god_blast',
          });

          this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
          this.shakeAmp = Math.max(this.shakeAmp, 7.5);
          this.shakeDuration = 0.30;
          this.shakeTimer = 0.30;
          this.scrapyard.triggerExcitement(1.0, ev.x, ev.y, 'ring_out');

          for (let i = 0; i < 28; i++) {
            const ang = (i / 28) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
            const spd = 190 + Math.random() * 260;
            this.particles.push({
              x: ev.x,
              y: ev.y,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              size: 3 + Math.random() * 3.5,
              color:
                i % 3 === 0
                  ? '#7DD3FC'
                  : i % 3 === 1
                    ? '#38BDF8'
                    : '#FFFFFF',
              age: 0,
              life: 0.28 + Math.random() * 0.2,
              rotation: Math.random() * Math.PI,
              rotSpeed: (Math.random() - 0.5) * 16,
            });
          }
          break;
        }
        case 'drop_land': {
          this.scrapyard.stampDropCrater(ev.x, ev.y);
          this.scrapyard.triggerExcitement(0.45, ev.x, ev.y, 'hit');
          this.shakeAmp = Math.max(this.shakeAmp, 4.8);
          this.shakeDuration = 0.20;
          this.shakeTimer = 0.20;

          this.shockwaves.push({
            x: ev.x,
            y: ev.y,
            angle: 0,
            color: ev.fighter === 'blue' ? '#7DD3FC' : '#FDA4AF',
            age: 0,
            life: 0.28,
            kind: 'drop_impact',
          });

          for (let i = 0; i < 10; i++) {
            const ang = (i / 10) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
            const spd = 45 + Math.random() * 65;
            this.smoke.push({
              x: ev.x + Math.cos(ang) * 8,
              y: ev.y + Math.sin(ang) * 8,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              radius: 5 + Math.random() * 4.5,
              alpha: 0.42,
              age: 0,
              life: 0.38 + Math.random() * 0.2,
            });
          }

          for (let i = 0; i < 14; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 95 + Math.random() * 175;
            this.particles.push({
              x: ev.x + (Math.random() - 0.5) * 8,
              y: ev.y + (Math.random() - 0.5) * 8,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              size: 2.5 + Math.random() * 3,
              color:
                i % 3 === 0
                  ? '#FFFFFF'
                  : i % 2 === 0
                    ? '#FCD34D'
                    : ev.fighter === 'blue'
                      ? '#38BDF8'
                      : '#FB7185',
              age: 0,
              life: 0.22 + Math.random() * 0.16,
              rotation: Math.random() * Math.PI,
              rotSpeed: (Math.random() - 0.5) * 14,
            });
          }
          break;
        }
        case 'god_enemy_respawn': {
          this.visuals.red = createFighterVisual();
          this.dashTrailAccum.red = 0;
          break;
        }
        default:
          break;
      }
    }
  }

  updateVisuals(dt: number, sim: SimState): void {
    this.totalTime += dt;

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }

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
      const a = this.afterimages[i];
      a.age += dt;
      if (a.age >= a.life) this.afterimages.splice(i, 1);
    }

    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const g = this.ghosts[i];
      g.age += dt;
      if (g.age >= g.life) this.ghosts.splice(i, 1);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.age += dt;
      if (s.age >= s.life) this.shockwaves.splice(i, 1);
    }

    for (let i = this.blockBolts.length - 1; i >= 0; i--) {
      const b = this.blockBolts[i];
      b.age += dt;
      if (b.age >= b.life) this.blockBolts.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.age += dt;
      ft.y += ft.vy * dt;
      if (ft.age >= ft.life) this.floatingTexts.splice(i, 1);
    }

    for (const part of this.scrapParts) {
      part.x += part.vx * dt;
      part.y += part.vy * dt;
      part.vx *= Math.exp(-3.4 * dt);
      part.vy *= Math.exp(-3.4 * dt);
      part.angle += part.vAngle * dt;
      part.vAngle *= Math.exp(-3.2 * dt);
      if (Math.hypot(part.x, part.y) > ARENA_RADIUS) {
        part.scale = Math.max(0, part.scale - dt * 1.4);
        part.alpha = Math.max(0, part.alpha - dt * 1.4);
      }
    }

    this.scrapyard.update(dt, sim.blue, sim.red, this.totalTime);
    this.updateCamera(dt, sim);
    this.updateFighterVisual(
      dt,
      sim.blue,
      this.visuals.blue,
      sim.roundOver && sim.lastWinner === 'blue' && !sim.blue.ringOut && sim.blue.hp > 0,
    );
    this.updateFighterVisual(
      dt,
      sim.red,
      this.visuals.red,
      sim.roundOver && sim.lastWinner === 'red' && !sim.red.ringOut && sim.red.hp > 0,
    );
  }

  private updateCamera(dt: number, sim: SimState): void {
    let targetX = 0;
    let targetY = 0;
    let targetDist = CAM_MAX_DIST;
    let posLerpRate = 3.0;

    if (this.cameraTarget.mode === 'duel') {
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
      targetDist = CAM_MIN_DIST + (CAM_MAX_DIST - CAM_MIN_DIST) * ratio;
      if (sim.godMode) {
        targetDist *= 1.16;
      }
    } else if (this.cameraTarget.mode === 'fighter') {
      const f = sim[this.cameraTarget.id];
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
      targetDist = CAM_VICTORY_DIST;
      posLerpRate = 3.6;
    } else {
      targetX = this.cameraTarget.x;
      targetY = this.cameraTarget.y;
      targetDist = this.cameraTarget.dist ?? CAM_MAX_DIST;
      posLerpRate = 3.0;
    }

    const posAlpha = 1 - Math.exp(-posLerpRate * dt);
    this.camX += (targetX - this.camX) * posAlpha;
    this.camY += (targetY - this.camY) * posAlpha;

    const distLerpRate = targetDist > this.camDist ? 3.0 : 2.0;
    const distAlpha = 1 - Math.exp(-distLerpRate * dt);
    this.camDist += (targetDist - this.camDist) * distAlpha;
  }

  private updateFighterVisual(
    dt: number,
    f: FighterState,
    v: FighterVisual,
    celebrating: boolean,
  ): void {
    if (v.hitFlashTimer > 0) {
      v.hitFlashTimer = Math.max(0, v.hitFlashTimer - dt);
    }

    if (f.ringOut) {
      v.electrocuteTime += dt;
      if (v.electrocuteTime < 0.95) {
        v.ringOutFall = 0;
        // Continuous electric sparks & smoke while pinned at electrified rim
        if (Math.random() < 0.75) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 70 + Math.random() * 140;
          this.particles.push({
            x: f.x + (Math.random() - 0.5) * 14,
            y: f.y + (Math.random() - 0.5) * 14,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 2.8 + Math.random() * 2.5,
            color: Math.random() > 0.45 ? '#FFFFFF' : '#38BDF8',
            age: 0,
            life: 0.16 + Math.random() * 0.12,
            rotation: Math.random() * Math.PI,
            rotSpeed: 12,
          });
        }
        if (Math.random() < 0.25) {
          this.smoke.push({
            x: f.x,
            y: f.y,
            vx: (Math.random() - 0.5) * 20,
            vy: -18 - Math.random() * 14,
            radius: 4 + Math.random() * 3,
            alpha: 0.35,
            age: 0,
            life: 0.38,
          });
        }
      } else {
        v.ringOutFall = clamp((v.electrocuteTime - 0.95) * 1.4, 0, 1);
      }
    } else {
      v.electrocuteTime = 0;
      v.ringOutFall = 0;
    }

    // Low HP damage smoke & electrical sparks (< 40% HP)
    if (!f.ringOut && f.hp > 0 && f.hp < MAX_HP * 0.4) {
      v.damageSmokeTimer -= dt;
      if (v.damageSmokeTimer <= 0) {
        v.damageSmokeTimer = 0.14 + Math.random() * 0.16;
        this.smoke.push({
          x: f.x + (Math.random() - 0.5) * 10,
          y: f.y + (Math.random() - 0.5) * 10,
          vx: (Math.random() - 0.5) * 18,
          vy: -16 - Math.random() * 14,
          radius: 3.5 + Math.random() * 3,
          alpha: 0.34,
          age: 0,
          life: 0.45 + Math.random() * 0.2,
        });
        if (Math.random() < 0.45) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 45 + Math.random() * 75;
          this.particles.push({
            x: f.x,
            y: f.y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            size: 2.4,
            color: Math.random() > 0.4 ? '#FCD34D' : '#FB923C',
            age: 0,
            life: 0.18 + Math.random() * 0.1,
            rotation: 0,
            rotSpeed: 8,
          });
        }
      }
    }

    // Skid scuffs when knocked back rapidly
    if (!f.ringOut && f.hitstun > 0 && f.speed > 260) {
      v.skidTimer -= dt;
      if (v.skidTimer <= 0) {
        v.skidTimer = 0.045;
        this.scrapyard.stampSkidScuff(f.x, f.y, f.vx, f.vy);
      }
    }

    // Ongoing electric sparks off Blue in God Mode (~14 sparks/sec)
    if (f.godMode && !f.ringOut) {
      v.godSparkTimer -= dt;
      while (v.godSparkTimer <= 0) {
        v.godSparkTimer += 1 / 14 + (Math.random() - 0.5) * 0.025;
        const ang = Math.random() * Math.PI * 2;
        const r = 12 + Math.random() * 8;
        const spd = 65 + Math.random() * 115;
        const roll = Math.random();
        const color =
          roll < 0.36 ? '#7DD3FC' : roll < 0.72 ? '#38BDF8' : '#FFFFFF';
        this.particles.push({
          x: f.x + Math.cos(ang) * r,
          y: f.y + Math.sin(ang) * r,
          vx: Math.cos(ang) * spd + (Math.random() - 0.5) * 30,
          vy: Math.sin(ang) * spd + (Math.random() - 0.5) * 30,
          size: 2.2 + Math.random() * 2.0,
          color,
          age: 0,
          life: 0.14 + Math.random() * 0.12,
          rotation: Math.random() * Math.PI,
          rotSpeed: (Math.random() - 0.5) * 14,
        });
      }
    } else {
      v.godSparkTimer = 0;
    }

    // Damped spring for head displacement
    const kHead = 280;
    const cHead = 24;
    [v.headOffX, v.headVelX] = stepSpring(v.headOffX, v.headVelX, 0, kHead, cHead, dt);
    [v.headOffY, v.headVelY] = stepSpring(v.headOffY, v.headVelY, 0, kHead, cHead, dt);
    v.headOffX = clamp(v.headOffX, -10, 10);
    v.headOffY = clamp(v.headOffY, -10, 10);

    [v.headRot, v.headRotVel] = stepSpring(v.headRot, v.headRotVel, 0, kHead, cHead, dt);
    v.headRot = clamp(v.headRot, -0.5, 0.5);

    // Damped spring for blocked hand bounce
    [v.handBounce, v.handBounceVel] = stepSpring(
      v.handBounce,
      v.handBounceVel,
      0,
      320,
      26,
      dt,
    );
    v.handBounce = clamp(v.handBounce, -60, 60);

    const targetStride = f.speed > 8.5 ? 1 : 0;
    v.footStride += (targetStride - v.footStride) * (1 - Math.exp(-14 * dt));

    if (f.action === 'dash' && f.actionPhase === 'active') {
      this.dashTrailAccum[f.id] += dt;
      if (this.dashTrailAccum[f.id] >= 0.045) {
        this.dashTrailAccum[f.id] = 0;
        const isBlue = f.id === 'blue';
        this.ghosts.push({
          x: f.x,
          y: f.y,
          lookAngle: f.lookAngle,
          color: isBlue ? PALETTE.blueBody : PALETTE.redBody,
          visorColor: isBlue ? PALETTE.blueVisor : PALETTE.redVisor,
          age: 0,
          life: 0.22,
        });
      }
    }

    const pose = this.computeTargetPose(f, celebrating);
    if (f.actionPhase === 'windup' || f.actionPhase === 'active') {
      // Direct eased tracking during windup and active burst to prevent spring overshoot
      v.leftHandX = pose.leftX;
      v.leftHandY = pose.leftY;
      v.leftHandVx = 0;
      v.leftHandVy = 0;
      v.rightHandX = pose.rightX;
      v.rightHandY = pose.rightY;
      v.rightHandVx = 0;
      v.rightHandVy = 0;
    } else {
      // Smooth spring-damper recovery back to neutral stance
      const springK = 260;
      const springC = 22;
      [v.leftHandX, v.leftHandVx] = stepSpring(
        v.leftHandX,
        v.leftHandVx,
        pose.leftX,
        springK,
        springC,
        dt,
      );
      [v.leftHandY, v.leftHandVy] = stepSpring(
        v.leftHandY,
        v.leftHandVy,
        pose.leftY,
        springK,
        springC,
        dt,
      );
      [v.rightHandX, v.rightHandVx] = stepSpring(
        v.rightHandX,
        v.rightHandVx,
        pose.rightX,
        springK,
        springC,
        dt,
      );
      [v.rightHandY, v.rightHandVy] = stepSpring(
        v.rightHandY,
        v.rightHandVy,
        pose.rightY,
        springK,
        springC,
        dt,
      );
    }

    v.leftHandX = clamp(v.leftHandX, -18, 70);
    v.leftHandY = clamp(v.leftHandY, -34, 34);
    v.rightHandX = clamp(v.rightHandX, -18, 70);
    v.rightHandY = clamp(v.rightHandY, -34, 34);
  }

  private computeTargetPose(f: FighterState, celebrating = false): FighterRenderPose {
    const pose: FighterRenderPose = {
      leftX: celebrating ? 0 : 14,
      leftY: celebrating ? -21 : -15,
      rightX: celebrating ? 0 : 14,
      rightY: celebrating ? 21 : 15,
      bodyTwist: 0,
      scaleX: 1,
      scaleY: 1,
    };

    if (!f.action || f.actionPhase === 'none') {
      return pose;
    }

    const spec = getEffectiveAbilitySpec(f.action, f.godMode);
    const t = f.actionElapsed;

    if (f.action === 'jab') {
      const useLeft = f.jabSeq % 2 === 0;
      if (!useLeft) {
        if (f.actionPhase === 'windup') {
          const p = easeOutCubic(t / spec.windup);
          pose.rightX = 14 - 16 * p;
          pose.rightY = 15 + 2 * p;
          pose.leftX = 14 - 3 * p;
          pose.bodyTwist = ((-12 * Math.PI) / 180) * p;
        } else if (f.actionPhase === 'active') {
          const p = easeOutExpo((t - spec.windup) / spec.active);
          pose.rightX = -2 + (f.godMode ? 64 : 52) * p;
          pose.rightY = 17 - 10 * p;
          pose.leftX = 11 - 4 * p;
          pose.bodyTwist = ((15 * Math.PI) / 180) * p;
        }
      } else {
        if (f.actionPhase === 'windup') {
          const p = easeOutCubic(t / spec.windup);
          pose.leftX = 14 - 16 * p;
          pose.leftY = -15 - 2 * p;
          pose.rightX = 14 - 3 * p;
          pose.bodyTwist = ((12 * Math.PI) / 180) * p;
        } else if (f.actionPhase === 'active') {
          const p = easeOutExpo((t - spec.windup) / spec.active);
          pose.leftX = -2 + (f.godMode ? 64 : 52) * p;
          pose.leftY = -17 + 10 * p;
          pose.rightX = 11 - 4 * p;
          pose.bodyTwist = ((-15 * Math.PI) / 180) * p;
        }
      }
    } else if (f.action === 'push') {
      if (f.actionPhase === 'windup') {
        const p = easeOutCubic(t / spec.windup);
        pose.leftX = 14 - 24 * p;
        pose.leftY = -15 - 15 * p;
        pose.rightX = 14 - 24 * p;
        pose.rightY = 15 + 15 * p;
        pose.scaleX = 1 - 0.16 * p;
        pose.scaleY = 1 + 0.16 * p;
      } else if (f.actionPhase === 'active') {
        const p = easeOutExpo((t - spec.windup) / spec.active);
        pose.leftX = -10 + 58 * p;
        pose.leftY = -30 + 18 * p;
        pose.rightX = -10 + 58 * p;
        pose.rightY = 30 - 18 * p;
        pose.scaleX = 1.10;
        pose.scaleY = 0.92;
      }
    } else if (f.action === 'block') {
      if (f.actionPhase === 'active') {
        pose.leftX = 18;
        pose.leftY = -12;
        pose.rightX = 18;
        pose.rightY = 12;
      } else if (f.actionPhase === 'recovery') {
        const p = clamp((t - spec.active) / spec.recovery, 0, 1);
        const kick = Math.sin((1 - p) * Math.PI * 0.5);
        pose.leftX = 14 - 4 * kick;
        pose.leftY = -15 - 7 * kick;
        pose.rightX = 14 - 4 * kick;
        pose.rightY = 15 + 7 * kick;
      }
    } else if (f.action === 'dash') {
      if (f.actionPhase === 'active') {
        pose.leftX = 4;
        pose.leftY = -17;
        pose.rightX = 4;
        pose.rightY = 17;
      }
    }

    return pose;
  }

  render(
    prev: SimState,
    curr: SimState,
    alpha: number,
    _energy: number,
    overrideActive: boolean,
  ): void {
    const ctx = this.ctx;
    const { width, height, dpr, centerX, centerY } = this.viewport;
    const effScale = this.getEffectiveScale();

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Deep pit base fill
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

    // 2. Cached scrapyard background (debris, girders, gears, fence, generator) + live neon props
    this.scrapyard.drawBackground(ctx);
    this.scrapyard.drawEnvironmentProps(ctx, this.totalTime);
    this.drawDustAndEmbers(ctx, width / effScale, height / effScale);

    const blue = this.interpolateFighter(prev.blue, curr.blue, alpha);
    const red = this.interpolateFighter(prev.red, curr.red, alpha);

    // 3. Cached arena lift platform + live battle decals + electric wall & spotlight lighting + neon rim
    this.scrapyard.drawArenaAndDecals(ctx);
    this.scrapyard.drawRimWallLight(ctx, blue, red, this.totalTime, overrideActive);
    this.scrapyard.drawSpotlightFloorPools(ctx, this.totalTime);
    this.scrapyard.drawOverrideCableSurge(ctx, blue, overrideActive, this.totalTime);
    this.scrapyard.drawNeonRim(ctx, blue, red, this.totalTime, overrideActive);

    // 4. Reactive scrapyard spectator crowd around the ring
    this.scrapyard.drawSpectators(ctx, blue, red, this.totalTime);

    // 5. Smoke, ghosts & afterimages
    this.drawSmoke(ctx);
    this.drawGhostsAndAfterimages(ctx);

    // 6. Shattered KO scrap parts + Detailed procedural scrap-bots
    for (const part of this.scrapParts) {
      drawScrapPart(ctx, part, this.totalTime);
    }

    const blueCelebrating =
      curr.roundOver && curr.lastWinner === 'blue' && !blue.ringOut && blue.hp > 0;
    const redCelebrating =
      curr.roundOver && curr.lastWinner === 'red' && !red.ringOut && red.hp > 0;

    const blueElectro = blue.ringOut && this.visuals.blue.electrocuteTime < 0.95;
    const redElectro = red.ringOut && this.visuals.red.electrocuteTime < 0.95;

    const bluePose = this.computeTargetPose(blue, blueCelebrating);
    const redPose = this.computeTargetPose(red, redCelebrating);

    const spotlights = this.scrapyard.getSpotlights();

    const drawBlue = () => {
      if (this.visuals.blue.shattered) return;
      drawDetailedFighter(
        ctx,
        blue,
        this.visuals.blue,
        bluePose,
        overrideActive,
        this.totalTime,
        blueCelebrating,
        blueElectro,
        spotlights,
      );
      if (blueElectro) this.drawRimElectrocutionBolts(ctx, blue);
    };

    const drawRed = () => {
      if (this.visuals.red.shattered) return;
      drawDetailedFighter(
        ctx,
        red,
        this.visuals.red,
        redPose,
        false,
        this.totalTime,
        redCelebrating,
        redElectro,
        spotlights,
      );
      if (redElectro) this.drawRimElectrocutionBolts(ctx, red);
    };

    if (blue.ringOut && !red.ringOut) {
      drawBlue();
      drawRed();
    } else if (red.ringOut && !blue.ringOut) {
      drawRed();
      drawBlue();
    } else {
      drawBlue();
      drawRed();
    }

    // 8. Reaching rim lightning, god activation convergence, shockwaves, sparks & soft underground spotlights
    this.scrapyard.drawRimReachingLightning(ctx, blue, red, this.totalTime);
    if (curr.godActivationTimer > 0 && !blue.ringOut) {
      this.drawGodActivationConvergence(ctx, blue, curr.godActivationTimer);
    }
    this.drawBlockLightningBolts(ctx, blue, red);
    this.drawShockwaves(ctx);
    this.drawParticles(ctx);
    this.scrapyard.drawFloodlights(ctx, this.totalTime);

    // 9. Overhead player triangle & Floating terminal feedback texts
    if (!blue.ringOut && !this.visuals.blue.shattered && blue.dropTimer <= 0) {
      this.drawPlayerTriangle(ctx, blue);
    }
    this.drawFloatingTexts(ctx);

    ctx.restore();

    // Screen-space blue electric vignette enveloping the entire scene during God Mode
    if (overrideActive) {
      this.drawGodVignette(ctx, width, height);
    }

    ctx.restore();
  }

  private interpolateFighter(
    a: FighterState,
    b: FighterState,
    alpha: number,
  ): FighterState {
    // Snap cleanly on mid-round respawn (e.g. Red respawning from the sky in God Mode)
    if (b.dropTimer > a.dropTimer || Math.hypot(b.x - a.x, b.y - a.y) > 95) {
      return { ...b };
    }

    const actionElapsed =
      a.action === b.action
        ? a.actionElapsed + (b.actionElapsed - a.actionElapsed) * alpha
        : a.action === null && b.action !== null
          ? b.actionElapsed * alpha
          : b.actionElapsed;

    return {
      ...b,
      x: a.x + (b.x - a.x) * alpha,
      y: a.y + (b.y - a.y) * alpha,
      lookAngle: lerpAngle(a.lookAngle, b.lookAngle, alpha),
      moveAngle: lerpAngle(a.moveAngle, b.moveAngle, alpha),
      stepPhase: a.stepPhase + (b.stepPhase - a.stepPhase) * alpha,
      dropTimer: a.dropTimer + (b.dropTimer - a.dropTimer) * alpha,
      actionElapsed,
      actionPhase: b.action
        ? computeActionPhase(b.action, actionElapsed, b.godMode)
        : 'none',
    };
  }

  private drawDustAndEmbers(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
  ): void {
    const halfW = viewW * 0.55;
    const halfH = viewH * 0.55;
    for (const m of this.dust) {
      if (Math.abs(m.x - this.camX) > halfW || Math.abs(m.y - this.camY) > halfH) continue;
      if (m.ember) {
        const flicker = 0.7 + 0.3 * Math.sin(this.totalTime * 11 + m.x);
        ctx.fillStyle = `rgba(251, 146, 60, ${(m.alpha * flicker).toFixed(3)})`;
      } else {
        ctx.fillStyle = `rgba(148, 163, 184, ${m.alpha.toFixed(3)})`;
      }
      ctx.fillRect(m.x, m.y, m.size, m.size);
    }
  }

  private drawSmoke(ctx: CanvasRenderingContext2D): void {
    for (const s of this.smoke) {
      const p = clamp(s.age / s.life, 0, 1);
      const alpha = s.alpha * (1 - p);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawGhostsAndAfterimages(ctx: CanvasRenderingContext2D): void {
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

  private drawPlayerTriangle(ctx: CanvasRenderingContext2D, f: FighterState): void {
    const bob = Math.sin(this.totalTime * 5.2) * 2.2;
    const tipY = f.y - FIGHTER_RADIUS - 11 + bob;
    const halfW = 6.2;
    const height = 8.5;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(f.x, tipY);
    ctx.lineTo(f.x - halfW, tipY - height);
    ctx.lineTo(f.x + halfW, tipY - height);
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

  private drawGodVignette(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
  ): void {
    const cx = width * 0.5;
    const cy = height * 0.5;
    const outerR = Math.hypot(cx, cy) * 1.06;
    const innerR = Math.min(width, height) * 0.28;
    const pulse = 0.88 + 0.12 * Math.sin(this.totalTime * 6.5);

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

  private drawShockwaves(ctx: CanvasRenderingContext2D): void {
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
        const radius = 14 + p * 34;
        ctx.beginPath();
        ctx.arc(0, 0, radius, -0.78, 0.78);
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
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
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

  private drawGodActivationConvergence(
    ctx: CanvasRenderingContext2D,
    blue: FighterState,
    godActivationTimer: number,
  ): void {
    const p = 1 - clamp(godActivationTimer / GOD_ACTIVATION_DURATION, 0, 1);
    const seedBase = Math.floor(this.totalTime * 32);

    for (let k = 0; k < 7; k++) {
      const ang = k * ((Math.PI * 2) / 7) + p * 0.35;
      const rimX = Math.cos(ang) * ARENA_RADIUS;
      const rimY = Math.sin(ang) * ARENA_RADIUS;
      const outerColor = k % 2 === 0 ? '#38BDF8' : '#7DD3FC';
      drawLightningBolt(
        ctx,
        rimX,
        rimY,
        blue.x,
        blue.y,
        11,
        8,
        seedBase + k * 23,
        outerColor,
        '#FFFFFF',
        1.6 + p * 0.7,
        0.75 + 0.25 * p,
      );
    }

    const radius = 18 + p * 28;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const grad = ctx.createRadialGradient(blue.x, blue.y, 0, blue.x, blue.y, radius);
    grad.addColorStop(0, `rgba(255, 255, 255, ${(0.55 + 0.4 * p).toFixed(3)})`);
    grad.addColorStop(0.35, `rgba(125, 211, 252, ${(0.5 + 0.35 * p).toFixed(3)})`);
    grad.addColorStop(0.7, `rgba(14, 165, 233, ${(0.32 + 0.25 * p).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(14, 165, 233, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(blue.x, blue.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawBlockLightningBolts(
    ctx: CanvasRenderingContext2D,
    blue: FighterState,
    red: FighterState,
  ): void {
    if (this.blockBolts.length === 0) return;
    const seedBase = Math.floor(this.totalTime * 36);

    for (let idx = 0; idx < this.blockBolts.length; idx++) {
      const arc = this.blockBolts[idx];
      const attacker = arc.attacker === 'blue' ? blue : red;
      const lifeRatio = 1 - clamp(arc.age / arc.life, 0, 1);
      const alpha = clamp(lifeRatio * 1.15, 0, 1);

      // Main counter-shock bolt from shield impact point into attacker body
      drawLightningBolt(
        ctx,
        arc.fromX,
        arc.fromY,
        attacker.x,
        attacker.y,
        6,
        5,
        seedBase + idx * 19,
        arc.color,
        '#FFFFFF',
        1.45,
        alpha,
      );

      // Subtle secondary fork crackling around attacker's torso
      const forkAng = (seedBase + idx * 11) * 0.9;
      drawLightningBolt(
        ctx,
        arc.fromX,
        arc.fromY,
        attacker.x + Math.cos(forkAng) * 14,
        attacker.y + Math.sin(forkAng) * 14,
        5,
        4,
        seedBase + idx * 31 + 7,
        '#E0F2FE',
        '#FFFFFF',
        0.95,
        alpha * 0.72,
      );

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(attacker.x, attacker.y, 0, attacker.x, attacker.y, 24);
      glow.addColorStop(0, `rgba(224, 242, 254, ${(0.55 * alpha).toFixed(3)})`);
      glow.addColorStop(0.55, `rgba(56, 189, 248, ${(0.3 * alpha).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(attacker.x, attacker.y, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawRimElectrocutionBolts(
    ctx: CanvasRenderingContext2D,
    f: FighterState,
  ): void {
    const exitAngle = Math.atan2(f.y, f.x);
    const seed = Math.floor(this.totalTime * 28);
    for (let i = -1; i <= 1; i++) {
      const rimAng = exitAngle + i * 0.22;
      const rx = Math.cos(rimAng) * ARENA_RADIUS;
      const ry = Math.sin(rimAng) * ARENA_RADIUS;
      drawLightningBolt(
        ctx,
        rx,
        ry,
        f.x + (i === 0 ? 0 : i * 6),
        f.y + (i === 0 ? 0 : -i * 6),
        7,
        5,
        seed + i * 17,
        i === 0 ? '#38BDF8' : PALETTE.rimDanger,
        '#FFFFFF',
        1.7,
        0.95,
      );
    }
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D): void {
    for (const ft of this.floatingTexts) {
      const p = clamp(ft.age / ft.life, 0, 1);
      const alpha = p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85;
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.font = '700 11px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#05080F';
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.shadowColor = ft.color;
      ctx.shadowBlur = 8;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }
}
