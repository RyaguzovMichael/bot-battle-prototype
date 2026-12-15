import {
  ARENA_RADIUS,
  CAMERA_CONFIG,
  ELECTROCUTE_DURATION,
  GOD_ACTIVATION_DURATION,
  PALETTE,
} from '../config';
import type { FighterState, SimEvent, SimState } from '../types';
import { CameraController } from './camera';
import { DecalLayer } from './decals';
import { ElectricitySystem } from './electricity';
import { EnvironmentScene } from './environment';
import { FighterRenderer } from './fighters';
import { LightingSystem } from './lighting';
import { ShadowRenderer } from './shadows';
import { VfxSystem } from './vfx';

/**
 * Top-level 2D Canvas render pipeline orchestrator.
 * Composes dedicated cross-cutting systems (camera, environment, decals,
 * shadows, lighting, electricity, fighters, VFX) in deterministic layer order.
 */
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

  private totalTime = 0;

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Failed to get 2D context');
    this.ctx = ctx;
    this.camera = new CameraController(canvas);
  }

  get hitstopTimer(): number {
    return this.camera.hitstopTimer;
  }

  set hitstopTimer(val: number) {
    this.camera.hitstopTimer = val;
  }

  setMobileMode(enabled: boolean): void {
    this.camera.setMobileMode(enabled);
  }

  resize(): void {
    this.camera.resize();
  }

  resetVisuals(): void {
    this.vfx.reset();
    this.fighters.reset();
    this.electricity.reset();
    this.decals.reset();
    this.lighting.reset();
    this.environment.resetRound();
    this.camera.reset();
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
          this.fighters.applyBlockedImpulse(ev.attacker, ev.target);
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

  updateVisuals(dt: number, sim: SimState): void {
    this.totalTime += dt;

    this.vfx.update(dt);
    this.electricity.update(dt);
    this.lighting.update(dt, sim.blue, sim.red);
    this.environment.update(dt, sim.blue, sim.red, this.totalTime, this.vfx);
    this.camera.update(dt, sim);
    this.fighters.updateScrap(dt);

    const blueCeleb =
      sim.roundOver && sim.lastWinner === 'blue' && !sim.blue.ringOut && sim.blue.hp > 0;
    const redCeleb =
      sim.roundOver && sim.lastWinner === 'red' && !sim.red.ringOut && sim.red.hp > 0;

    this.fighters.updateFighterVisual(dt, sim.blue, blueCeleb, this.vfx, this.decals);
    this.fighters.updateFighterVisual(dt, sim.red, redCeleb, this.vfx, this.decals);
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

    // 1. Scrapyard backdrop, prop glow/shadows/bodies, and ambient dust
    const props = this.environment.getProps();
    this.environment.drawBackdrop(ctx);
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

    // 2. Arena platform shadow, baked floor, combat decals, floor lighting & electric rim
    this.shadows.drawPlatformShadow(ctx);
    this.environment.drawArenaFloor(ctx);
    this.decals.draw(ctx);
    this.lighting.drawRimWallLight(
      ctx,
      blue,
      red,
      this.electricity.getRimSegments(),
      segDanger,
      this.totalTime,
      godMode,
    );
    this.lighting.drawSpotlightFloorPools(ctx, this.totalTime);
    this.lighting.drawGeneratorGlow(ctx, blue, godMode);
    this.electricity.drawOverrideCableSurge(ctx, blue, godMode, this.totalTime);
    this.electricity.drawRimTubesAndArcs(ctx, segDanger, this.totalTime, godMode);

    // 3. Reactive spectator crowd (shadows -> bodies -> welding sparks & chants)
    const spectators = this.environment.getSpectators();
    this.shadows.drawSpectatorShadows(ctx, spectators, blue, red, this.totalTime);
    this.environment.drawSpectators(ctx, blue, red, this.totalTime);
    this.vfx.drawCrowdVfx(ctx);

    // 4. Ground VFX (smoke, dash ghosts, attack afterimages) & KO scrap parts
    this.vfx.drawGroundVfx(ctx);
    const scrapParts = this.fighters.getScrapParts();
    this.shadows.drawScrapShadows(ctx, scrapParts);
    this.fighters.drawScrapParts(ctx, this.totalTime);

    // 5. Fighters (shadows -> halo -> body -> rim sheen -> fighter electricity)
    const blueCeleb = curr.roundOver && curr.lastWinner === 'blue' && !blue.ringOut && blue.hp > 0;
    const redCeleb = curr.roundOver && curr.lastWinner === 'red' && !red.ringOut && red.hp > 0;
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
      this.lighting.drawFighterRimSheen(ctx, f, electrocuting);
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
    this.electricity.drawRimReachingLightning(ctx, blue, red, this.totalTime);
    this.electricity.drawGodActivationConvergence(ctx, blue, curr.godActivationTimer, this.totalTime);
    this.electricity.drawBlockLightningBolts(ctx, blue, red, this.totalTime);
    this.vfx.drawTopVfx(ctx);
    this.lighting.drawVolumetricBeams(ctx, this.totalTime);
    this.vfx.drawPlayerTriangle(ctx, blue, blueVisual.shattered, this.totalTime);

    this.camera.endWorld(ctx);

    // 7. Screen-space God Mode vignette
    if (godMode) {
      this.vfx.drawGodVignette(ctx, viewport.width, viewport.height, this.totalTime);
    }

    this.camera.endFrame(ctx);
  }
}
