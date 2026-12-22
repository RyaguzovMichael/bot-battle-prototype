import {
  ARENA_RADIUS,
  CAMERA_CONFIG,
  ELECTROCUTE_DURATION,
  GOD_ACTIVATION_DURATION,
  PALETTE,
  ROUND_END_DELAY,
} from '../config';
import { getRoundRepositionStart } from '../sim/physics';
import type { FighterState, SimEvent, SimState } from '../types';
import { getUiTheme } from '../ui/uiTheme';
import { CameraController, type ViewportInsets } from './camera';
import { ArenaCleanupController } from './cleanup';
import { DecalLayer } from './decals';
import { ElectricitySystem } from './electricity';
import { EnvironmentScene } from './environment';
import { FighterRenderer } from './fighters';
import { LightingSystem } from './lighting';
import { ShadowRenderer } from './shadows';
import { VfxSystem } from './vfx';

export interface RendererAudioCallbacks {
  onRimPowerDown?: () => void;
  onRimPowerUp?: () => void;
  onScrapDump?: () => void;
}

/**
 * Top-level 2D Canvas render pipeline orchestrator.
 * Composes dedicated cross-cutting systems (camera, environment, decals,
 * shadows, lighting, electricity, fighters, VFX, arena cleanup) in deterministic layer order.
 */
const MAX_COMBAT_DEBRIS_PER_ROUND = 2;

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private camera: CameraController;
  private environment = new EnvironmentScene();
  private decals = new DecalLayer();
  private shadows = new ShadowRenderer();
  private lighting = new LightingSystem();
  private electricity = new ElectricitySystem();
  private fighters = new FighterRenderer();
  private vfx = new VfxSystem();
  private cleanup = new ArenaCleanupController();
  private audioCallbacks: RendererAudioCallbacks = {};

  private totalTime = 0;
  private combatDebrisSpawnedThisRound = 0;

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Failed to get 2D context');
    this.ctx = ctx;
    this.camera = new CameraController(canvas);
  }

  setAudioCallbacks(callbacks: RendererAudioCallbacks): void {
    this.audioCallbacks = callbacks;
  }

  spawnCreditPopup(
    x: number,
    y: number,
    amount: number,
    targetScreen?: { x: number; y: number } | null,
  ): void {
    const screen = this.camera.worldToScreen(x, y - 22);
    this.vfx.spawnCreditPopup(screen.x, screen.y, amount, targetScreen);
  }

  get hitstopTimer(): number {
    return this.camera.hitstopTimer;
  }

  set hitstopTimer(val: number) {
    this.camera.hitstopTimer = val;
  }

  setViewportInsets(insets: Partial<ViewportInsets>): void {
    this.camera.setViewportInsets(insets);
  }

  updateCameraLayout(dt: number): void {
    this.camera.updateLayout(dt);
  }

  resize(): void {
    this.camera.resize();
  }

  resetVisuals(): void {
    this.combatDebrisSpawnedThisRound = 0;
    this.cleanup.reset();
    this.vfx.reset();
    this.fighters.reset();
    this.electricity.reset();
    this.decals.reset();
    this.lighting.reset();
    this.environment.resetRound();
    this.camera.reset();
  }

  /**
   * Seamless transition into the next round with no visual reset:
   * preserves spectators at their pre-calculated spots, dumped scrap outside the arena,
   * lingering ambient VFX, spotlight motion, and surviving fighter visuals.
   */
  beginNextRound(blueRespawned = true, redRespawned = true): void {
    this.combatDebrisSpawnedThisRound = 0;
    this.cleanup.finalize(
      this.environment.getMutableSpectators(),
      this.fighters.getScrapParts(),
      { onFinishDecalsClear: () => this.decals.reset() },
    );
    this.cleanup.reset();
    this.fighters.beginNextRound(blueRespawned, redRespawned);
    this.electricity.reset();
    this.decals.reset();
    this.camera.setTarget({ mode: 'duel' });
  }

  ingestEvents(events: SimEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'jab_active': {
          const color = ev.attacker === 'blue' ? PALETTE.blueBody : PALETTE.redBody;
          this.vfx.spawnHandAfterimages(ev.x, ev.y, ev.angle, color, 'jab', ev.hand);
          break;
        }
        case 'push_active': {
          const color = ev.attacker === 'blue' ? PALETTE.blueBody : PALETTE.redBody;
          this.vfx.spawnHandAfterimages(ev.x, ev.y, ev.angle, color, 'push');
          this.vfx.spawnShockwave(
            ev.x + Math.cos(ev.angle) * 22,
            ev.y + Math.sin(ev.angle) * 22,
            ev.angle,
            color,
            0.24,
            'push',
          );
          break;
        }
        case 'dash_start': {
          this.vfx.spawnGhost(ev.x, ev.y, ev.angle, ev.fighter === 'blue');
          this.fighters.resetDashTrail(ev.fighter);
          this.decals.stampScorchMark(ev.x, ev.y, ev.angle);

          const backX = -Math.cos(ev.angle);
          const backY = -Math.sin(ev.angle);
          for (let i = 0; i < 4; i++) {
            this.vfx.addSmoke({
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
          this.fighters.applyHitImpulse(ev.target, ev.dirX, ev.dirY, ev.heavy);
          this.camera.triggerHitstop(
            ev.godMode ? (ev.heavy ? 0.045 : 0.03) : ev.heavy ? 0.03 : 0.018,
          );
          this.camera.triggerShake(
            ev.godMode ? (ev.heavy ? 7.2 : 5.2) : ev.heavy ? 5.0 : 3.2,
            ev.godMode ? 0.19 : 0.15,
          );
          this.decals.stampOilSplatter(ev.x, ev.y, ev.dirX, ev.dirY, ev.heavy);
          if (
            this.combatDebrisSpawnedThisRound < MAX_COMBAT_DEBRIS_PER_ROUND &&
            Math.random() < (ev.heavy ? 0.45 : 0.15)
          ) {
            this.combatDebrisSpawnedThisRound += 1;
            this.fighters.spawnCombatDebris(ev.target, ev.x, ev.y, ev.dirX, ev.dirY, 1);
          }
          this.environment.triggerExcitement(
            ev.heavy ? 0.9 : 0.55,
            ev.x,
            ev.y,
            'hit',
            this.vfx,
          );

          const sparkColor = ev.attacker === 'blue' ? PALETTE.blueVisor : PALETTE.redVisor;
          const bodyColor = ev.attacker === 'blue' ? PALETTE.blueBody : PALETTE.redBody;
          const baseAngle = Math.atan2(ev.dirY, ev.dirX);
          const count = ev.godMode ? (ev.heavy ? 18 : 14) : ev.heavy ? 12 : 9;
          for (let i = 0; i < count; i++) {
            const ang = baseAngle + (Math.random() - 0.5) * 1.1;
            const spd = (ev.heavy ? 160 : 120) + Math.random() * 190;
            this.vfx.addParticle({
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
          this.fighters.applyBlockedImpulse(ev.attacker, ev.target, ev.dirX, ev.dirY);
          this.electricity.addBlockBolt(ev.x, ev.y, ev.attacker);
          this.camera.triggerHitstop(0.02);
          this.camera.triggerShake(2.4, 0.12);
          this.environment.triggerExcitement(0.65, ev.x, ev.y, 'block', this.vfx);
          this.vfx.spawnShockwave(
            ev.x,
            ev.y,
            Math.atan2(-ev.dirY, -ev.dirX),
            '#E0F2FE',
            0.24,
            'shield_ring',
          );

          const tangX = -ev.dirY;
          const tangY = ev.dirX;
          for (let i = 0; i < 10; i++) {
            const side = i % 2 === 0 ? 1 : -1;
            const spd = 140 + Math.random() * 170;
            const scatter = (Math.random() - 0.5) * 0.45;
            this.vfx.addParticle({
              x: ev.x,
              y: ev.y,
              vx: (tangX * side - ev.dirX * (0.2 + scatter)) * spd,
              vy: (tangY * side - ev.dirY * (0.2 + scatter)) * spd,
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
          this.fighters.startElectrocution(ev.loser);
          this.decals.stampRingOutBurn(ev.exitAngle);
          if (this.combatDebrisSpawnedThisRound < MAX_COMBAT_DEBRIS_PER_ROUND) {
            this.combatDebrisSpawnedThisRound += 1;
            this.fighters.spawnCombatDebris(
              ev.loser,
              edgeX * 0.9,
              edgeY * 0.9,
              -Math.cos(ev.exitAngle),
              -Math.sin(ev.exitAngle),
              1,
            );
          }
          this.environment.triggerExcitement(1.0, edgeX, edgeY, 'ring_out', this.vfx);
          this.vfx.spawnShockwave(
            edgeX,
            edgeY,
            ev.exitAngle,
            ev.loser === 'blue' ? PALETTE.blueBody : PALETTE.redBody,
            0.55,
            'edge_flash',
          );
          this.vfx.spawnRadialSparks({
            x: edgeX,
            y: edgeY,
            count: 14,
            minSpeed: 85,
            speedSpread: 195,
            minSize: 2.8,
            sizeSpread: 2.8,
            minLife: 0.22,
            lifeSpread: 0.16,
            jitterPos: 10,
            colorAt: (i) => (i % 2 === 0 ? '#FFFFFF' : '#38BDF8'),
          });
          this.camera.triggerShake(6.0, 0.28, true);
          break;
        }
        case 'ko_explode': {
          this.fighters.shatterFighter(ev.loser, ev.x, ev.y, ev.vx, ev.vy, ev.lookAngle);
          this.camera.triggerHitstop(0.04);
          this.camera.triggerShake(7.5, 0.28, true);

          const dirLen = Math.hypot(ev.vx, ev.vy);
          const dirX = dirLen > 1 ? ev.vx / dirLen : Math.cos(ev.lookAngle + Math.PI);
          const dirY = dirLen > 1 ? ev.vy / dirLen : Math.sin(ev.lookAngle + Math.PI);
          this.decals.stampOilSplatter(ev.x, ev.y, dirX, dirY, true);
          this.environment.triggerExcitement(1.0, ev.x, ev.y, 'ring_out', this.vfx);

          for (let i = 0; i < 8; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 30 + Math.random() * 70;
            this.vfx.addSmoke({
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
          this.vfx.spawnRadialSparks({
            x: ev.x,
            y: ev.y,
            count: 20,
            minSpeed: 90,
            speedSpread: 240,
            minSize: 3,
            sizeSpread: 4,
            minLife: 0.32,
            lifeSpread: 0.24,
            colorAt: (i) => (i % 3 === 0 ? '#FCD34D' : i % 2 === 0 ? '#FFFFFF' : baseColor),
          });
          break;
        }
        case 'round_end': {
          this.cleanup.startRoundEnd(ev.reason);
          if (ev.winner === 'blue' || ev.winner === 'red') {
            this.camera.setTarget({ mode: 'fighter', id: ev.winner });
          } else {
            this.camera.setTarget({ mode: 'point', x: 0, y: 0, dist: CAMERA_CONFIG.maxDist });
          }
          break;
        }
        case 'god_activate_start': {
          this.camera.triggerShake(4.0, GOD_ACTIVATION_DURATION);
          for (let i = 0; i < 12; i++) {
            const ang = (i / 12) * Math.PI * 2 + Math.random() * 0.4;
            const dist = 22 + Math.random() * 18;
            const spd = 65 + Math.random() * 55;
            const tang = ang + Math.PI * 0.65;
            this.vfx.addParticle({
              x: ev.x + Math.cos(ang) * dist,
              y: ev.y + Math.sin(ang) * dist,
              vx: -Math.cos(ang) * spd + Math.cos(tang) * 35,
              vy: -Math.sin(ang) * spd + Math.sin(tang) * 35,
              size: 2.5 + Math.random() * 2.2,
              color: i % 3 === 0 ? '#7DD3FC' : i % 3 === 1 ? '#38BDF8' : '#FFFFFF',
              age: 0,
              life: 0.25 + Math.random() * 0.2,
              rotation: Math.random() * Math.PI,
              rotSpeed: (Math.random() - 0.5) * 14,
            });
          }
          break;
        }
        case 'god_blast': {
          this.vfx.spawnShockwave(ev.x, ev.y, 0, '#0EA5E9', 0.48, 'god_blast');
          this.camera.triggerHitstop(0.045);
          this.camera.triggerShake(7.5, 0.30);
          this.environment.triggerExcitement(1.0, ev.x, ev.y, 'ring_out', this.vfx);
          this.vfx.spawnRadialSparks({
            x: ev.x,
            y: ev.y,
            count: 28,
            minSpeed: 190,
            speedSpread: 260,
            minSize: 3,
            sizeSpread: 3.5,
            minLife: 0.28,
            lifeSpread: 0.2,
            rotSpeedSpread: 16,
            evenlySpaced: true,
            colorAt: (i) => (i % 3 === 0 ? '#7DD3FC' : i % 3 === 1 ? '#38BDF8' : '#FFFFFF'),
          });
          break;
        }
        case 'drop_land': {
          this.decals.stampDropCrater(ev.x, ev.y);
          this.environment.triggerExcitement(0.45, ev.x, ev.y, 'hit', this.vfx);
          this.camera.triggerShake(4.8, 0.20);
          this.vfx.spawnShockwave(
            ev.x,
            ev.y,
            0,
            ev.fighter === 'blue' ? '#7DD3FC' : '#FDA4AF',
            0.28,
            'drop_impact',
          );

          for (let i = 0; i < 10; i++) {
            const ang = (i / 10) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
            const spd = 45 + Math.random() * 65;
            this.vfx.addSmoke({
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

          this.vfx.spawnRadialSparks({
            x: ev.x,
            y: ev.y,
            count: 14,
            minSpeed: 95,
            speedSpread: 175,
            minSize: 2.5,
            sizeSpread: 3,
            minLife: 0.22,
            lifeSpread: 0.16,
            jitterPos: 8,
            colorAt: (i) =>
              i % 3 === 0
                ? '#FFFFFF'
                : i % 2 === 0
                  ? '#FCD34D'
                  : ev.fighter === 'blue'
                    ? '#38BDF8'
                    : '#FB7185',
          });
          break;
        }
        case 'god_enemy_respawn':
          this.fighters.resetFighter('red');
          break;
        default:
          break;
      }
    }
  }

  private spawnRimPowerSparks(powerOn: boolean): void {
    const count = 12;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.18;
      const rx = Math.cos(ang) * ARENA_RADIUS;
      const ry = Math.sin(ang) * ARENA_RADIUS;
      this.vfx.spawnRadialSparks({
        x: rx,
        y: ry,
        count: powerOn ? 3 : 2,
        minSpeed: 35,
        speedSpread: 75,
        minSize: 2.0,
        sizeSpread: 1.8,
        minLife: 0.16,
        lifeSpread: 0.14,
        colorAt: (idx) => (idx % 2 === 0 ? '#FFFFFF' : powerOn ? '#38BDF8' : '#CBD5E1'),
      });
    }
  }

  updateVisuals(dt: number, sim: SimState): void {
    this.totalTime += dt;

    this.vfx.update(dt);
    this.electricity.update(dt);
    this.lighting.update(
      dt,
      sim.blue,
      sim.red,
      sim.timeLeft,
      sim.roundOver,
      this.cleanup.getRimPower(),
    );

    this.cleanup.update(
      dt,
      this.environment.getMutableSpectators(),
      () => this.environment.generateNextSpectatorSpots(),
      this.fighters.getScrapParts(),
      this.decals.getDirtySpots(),
      this.environment.getProps(),
      sim.blue,
      sim.red,
      this.totalTime,
      {
        onPowerDown: () => {
          this.spawnRimPowerSparks(false);
          this.audioCallbacks.onRimPowerDown?.();
        },
        onPowerUp: () => {
          this.spawnRimPowerSparks(true);
          this.audioCallbacks.onRimPowerUp?.();
        },
        onCameraZoomOut: () => {
          this.camera.setTarget({ mode: 'point', x: 0, y: 0, dist: 1.0 });
        },
        onScrubFloor: (x0, y0, x1, y1, radius) => {
          this.decals.eraseStroke(x0, y0, x1, y1, radius);
        },
        onScrubDust: (x, y, vx, vy) => {
          this.vfx.addSmoke({
            x,
            y,
            vx,
            vy,
            radius: 3.2 + Math.random() * 2.5,
            alpha: 0.24,
            age: 0,
            life: 0.28 + Math.random() * 0.14,
          });
        },
        onDumpScrap: (x, y) => {
          this.audioCallbacks.onScrapDump?.();
          for (let i = 0; i < 3; i++) {
            const ang = Math.random() * Math.PI * 2;
            this.vfx.addSmoke({
              x,
              y,
              vx: Math.cos(ang) * (20 + Math.random() * 25),
              vy: Math.sin(ang) * (20 + Math.random() * 25),
              radius: 3.5 + Math.random() * 2.5,
              alpha: 0.3,
              age: 0,
              life: 0.32,
            });
          }
        },
        onFadeRemainingDecals: (amount) => {
          this.decals.fadeRemaining(amount);
        },
        onFinishDecalsClear: () => {
          this.decals.reset();
        },
      },
      sim.roundOver ? ROUND_END_DELAY - sim.roundOverTimer : undefined,
    );

    this.environment.update(
      dt,
      sim.blue,
      sim.red,
      this.totalTime,
      this.vfx,
      this.cleanup.isActive(),
    );
    this.camera.update(dt, sim);
    this.fighters.updateScrap(dt);

    const roundOverElapsed = sim.roundOver ? ROUND_END_DELAY - sim.roundOverTimer : 0;
    const inCelebrationBeat =
      sim.roundOver && roundOverElapsed < getRoundRepositionStart(sim.lastEndReason);
    const blueCeleb =
      inCelebrationBeat && sim.lastWinner === 'blue' && !sim.blue.ringOut && sim.blue.hp > 0;
    const redCeleb =
      inCelebrationBeat && sim.lastWinner === 'red' && !sim.red.ringOut && sim.red.hp > 0;

    this.fighters.updateFighterVisual(dt, sim.blue, blueCeleb, this.vfx, this.decals, sim.roundOver);
    this.fighters.updateFighterVisual(dt, sim.red, redCeleb, this.vfx, this.decals, sim.roundOver);
  }

  render(
    prev: SimState,
    curr: SimState,
    alpha: number,
    _energy: number,
    godMode: boolean,
  ): void {
    const ctx = this.ctx;
    const viewport = this.camera.getViewport();
    const effScale = this.camera.getEffectiveScale();
    const camPos = this.camera.getPosition();

    this.camera.beginFrame(ctx);

    // 1. Scrapyard backdrop, dumped scrap, prop glow/shadows/bodies, and ambient dust
    const props = this.environment.getProps();
    this.environment.drawBackdrop(ctx);
    const dumpedScrap = this.fighters.getDumpedScrapParts();
    if (dumpedScrap.length > 0) {
      this.shadows.drawScrapShadows(ctx, dumpedScrap);
      this.fighters.drawScrapParts(ctx, this.totalTime, dumpedScrap);
    }
    this.lighting.drawPropGlows(ctx, props, this.totalTime);
    this.shadows.drawPropShadows(ctx, props);
    this.environment.drawProps(ctx, this.totalTime);
    this.vfx.drawDustAndEmbers(
      ctx,
      camPos.x,
      camPos.y,
      viewport.width / effScale,
      viewport.height / effScale,
      this.totalTime,
    );

    const blue = this.fighters.interpolateFighter(prev.blue, curr.blue, alpha);
    const red = this.fighters.interpolateFighter(prev.red, curr.red, alpha);
    const segDanger = this.electricity.computeSegmentDanger(blue, red);
    const rimPower = this.cleanup.getRimPower();

    // 2. Arena platform shadow, baked floor, combat decals, floor lighting & electric rim
    this.shadows.drawPlatformShadow(ctx);
    this.environment.drawArenaFloor(ctx);
    this.decals.draw(ctx);
    this.lighting.drawArenaAtmosphereDim(ctx);
    this.lighting.drawRimWallLight(
      ctx,
      blue,
      red,
      this.electricity.getRimSegments(),
      segDanger,
      this.totalTime,
      godMode,
      rimPower,
    );
    this.lighting.drawSpotlightFloorPools(ctx, this.totalTime);
    this.electricity.drawRimTubesAndArcs(ctx, segDanger, this.totalTime, godMode, rimPower);

    // 3. Ground VFX & loose arena scrap underneath cleaner/spectator bots
    this.vfx.drawGroundVfx(ctx);
    const activeScrap = this.fighters.getActiveScrapParts();
    const looseScrap = activeScrap.filter((p) => p.status !== 'carried');
    const carriedScrap = activeScrap.filter((p) => p.status === 'carried');
    if (looseScrap.length > 0) {
      this.shadows.drawScrapShadows(ctx, looseScrap);
      this.fighters.drawScrapParts(ctx, this.totalTime, looseScrap);
    }

    // 4. Reactive spectator / cleaner bots (shadows -> bodies -> carried scrap -> welding sparks & chants)
    const spectators = this.environment.getSpectators();
    this.shadows.drawSpectatorShadows(ctx, spectators, blue, red, this.totalTime);
    this.environment.drawSpectators(ctx, blue, red, this.totalTime);
    if (carriedScrap.length > 0) {
      this.shadows.drawScrapShadows(ctx, carriedScrap);
      this.fighters.drawScrapParts(ctx, this.totalTime, carriedScrap);
    }
    this.lighting.drawPitSmog(ctx, this.totalTime);
    this.vfx.drawCrowdVfx(ctx);

    // 5. Fighters (shadows -> halo -> body -> rim sheen -> fighter electricity)
    const roundOverElapsed = curr.roundOver ? ROUND_END_DELAY - curr.roundOverTimer : 0;
    const inCelebrationBeat =
      curr.roundOver && roundOverElapsed < getRoundRepositionStart(curr.lastEndReason);
    const blueCeleb =
      inCelebrationBeat && curr.lastWinner === 'blue' && !blue.ringOut && blue.hp > 0;
    const redCeleb =
      inCelebrationBeat && curr.lastWinner === 'red' && !red.ringOut && red.hp > 0;
    const blueVisual = this.fighters.getVisual('blue');
    const redVisual = this.fighters.getVisual('red');
    const blueElectro = blue.ringOut && blueVisual.electrocuteTime < ELECTROCUTE_DURATION;
    const redElectro = red.ringOut && redVisual.electrocuteTime < ELECTROCUTE_DURATION;
    const bluePose = this.fighters.computeTargetPose(blue, blueCeleb);
    const redPose = this.fighters.computeTargetPose(red, redCeleb);
    const spotlights = this.lighting.getSpotlights();

    const drawFighterPass = (
      f: FighterState,
      isGodActive: boolean,
      celebrating: boolean,
      electrocuting: boolean,
    ) => {
      const v = this.fighters.getVisual(f.id);
      const pose = f.id === 'blue' ? bluePose : redPose;
      if (v.shattered) return;
      this.shadows.drawFighterShadows(
        ctx,
        f,
        v,
        pose,
        isGodActive,
        celebrating,
        electrocuting,
        this.totalTime,
        spotlights,
      );
      if (celebrating && !f.ringOut && f.dropTimer <= 0) {
        this.shadows.drawCelebrationHandShadows(ctx, f, v, pose, isGodActive, this.totalTime);
      }
      this.electricity.drawFighterGodHalo(ctx, f, pose, isGodActive, celebrating, this.totalTime);
      this.fighters.drawFighterBody(ctx, f, pose, isGodActive, this.totalTime, celebrating, electrocuting);
      this.lighting.drawFighterRimSheen(ctx, f, electrocuting, rimPower);
      this.electricity.drawFighterElectricity(
        ctx,
        f,
        v,
        pose,
        isGodActive,
        celebrating,
        electrocuting,
        this.totalTime,
      );
      this.vfx.drawFighterStunHalo(ctx, f, v);
    };

    const blueGod = (godMode || blue.godMode) && !blue.ringOut;
    if (red.ringOut && !blue.ringOut) {
      drawFighterPass(red, false, redCeleb, redElectro);
      drawFighterPass(blue, blueGod, blueCeleb, blueElectro);
    } else {
      drawFighterPass(blue, blueGod, blueCeleb, blueElectro);
      drawFighterPass(red, false, redCeleb, redElectro);
    }

    // 6. Combat lightning, shockwaves, sparks, volumetric spotlight beams & player marker
    this.electricity.drawRimReachingLightning(ctx, blue, red, this.totalTime, rimPower);
    this.electricity.drawGodActivationConvergence(ctx, blue, curr.godActivationTimer, this.totalTime);
    this.electricity.drawBlockLightningBolts(ctx, blue, red, this.totalTime);
    this.vfx.drawTopVfx(ctx);
    this.lighting.drawVolumetricBeams(ctx, this.totalTime);
    this.vfx.drawPlayerTriangle(ctx, blue, blueVisual.shattered, this.totalTime);

    this.camera.endWorld(ctx);

    // 7. Screen-space atmospheric vignette (Analog), God Mode vignette & flying credit popups
    if (getUiTheme() === 'analog') {
      this.lighting.drawAtmosphereVignette(ctx, viewport, this.totalTime, godMode);
    }
    if (godMode) {
      this.vfx.drawGodVignette(ctx, viewport.width, viewport.height, this.totalTime);
    }
    this.vfx.drawScreenCreditPopups(ctx);

    this.camera.endFrame(ctx);
  }
}
