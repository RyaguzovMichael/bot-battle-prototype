import type { EnvPropKind, SpectatorKind } from './environment';
import { getUiTheme } from '../ui/uiTheme';

export type WorldPropSpriteId = EnvPropKind | 'generator';

export type WorldClutterSpriteId =
  | 'container_a'
  | 'container_b'
  | 'big_gear'
  | 'i_beam'
  | 'pipe_bundle'
  | 'tire_stack'
  | 'scrap_pile';

interface SpriteRect {
  readonly sx: number;
  readonly sy: number;
  readonly sw: number;
  readonly sh: number;
  readonly dx: number;
  readonly dy: number;
  readonly dw: number;
  readonly dh: number;
}

interface RawCrop {
  readonly sx: number;
  readonly sy: number;
  readonly sw: number;
  readonly sh: number;
}

function makeWorldRect(
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  pivotX: number,
  pivotY: number,
  pxPerWorld: number,
): SpriteRect {
  return {
    sx,
    sy,
    sw,
    sh,
    dx: (sx - pivotX) / pxPerWorld,
    dy: (sy - pivotY) / pxPerWorld,
    dw: sw / pxPerWorld,
    dh: sh / pxPerWorld,
  };
}

const SPECTATOR_RECTS: Readonly<Record<SpectatorKind, readonly [SpriteRect, SpriteRect]>> = {
  boxy: [
    makeWorldRect(79, 178, 172, 204, 165, 280, 8),
    makeWorldRect(79, 618, 172, 204, 165, 720, 8),
  ],
  cyclops: [
    makeWorldRect(297, 182, 196, 196, 395, 280, 8),
    makeWorldRect(297, 622, 196, 196, 395, 720, 8),
  ],
  spider: [
    makeWorldRect(531, 186, 188, 188, 625, 280, 8),
    makeWorldRect(531, 626, 188, 188, 625, 720, 8),
  ],
  welder: [
    makeWorldRect(765, 180, 180, 200, 855, 280, 8),
    makeWorldRect(765, 620, 180, 200, 855, 720, 8),
  ],
};

const PROP_RECTS: Readonly<Record<WorldPropSpriteId, SpriteRect>> = {
  generator: makeWorldRect(56, 58, 448, 304, 280, 210, 6),
  vending: makeWorldRect(642, 58, 196, 304, 740, 210, 6),
  charger: makeWorldRect(74, 550, 232, 280, 190, 690, 6),
  brazier: makeWorldRect(402, 592, 196, 196, 500, 690, 6),
  terminal: makeWorldRect(704, 574, 172, 232, 790, 690, 6),
};

const CLUTTER_CROPS: Readonly<Record<WorldClutterSpriteId, RawCrop>> = {
  container_a: { sx: 42, sy: 77, sw: 316, sh: 176 },
  container_b: { sx: 402, sy: 72, sw: 256, sh: 186 },
  big_gear: { sx: 62, sy: 377, sw: 256, sh: 256 },
  i_beam: { sx: 342, sy: 450, sw: 376, sh: 110 },
  pipe_bundle: { sx: 727, sy: 429, sw: 256, sh: 151 },
  tire_stack: { sx: 353, sy: 733, sw: 184, sh: 184 },
  scrap_pile: { sx: 627, sy: 717, sw: 296, sh: 216 },
};

interface LoadedImage {
  img: HTMLImageElement;
  loaded: boolean;
}

const WORLD_BAKED_PX_PER_WORLD = 2.5;

function bakeSpriteCrop(
  img: HTMLImageElement,
  r: SpriteRect,
  shadeColor?: string,
): HTMLCanvasElement {
  const bw = Math.max(8, Math.round(r.dw * WORLD_BAKED_PX_PER_WORLD));
  const bh = Math.max(8, Math.round(r.dh * WORLD_BAKED_PX_PER_WORLD));
  const canvas = document.createElement('canvas');
  canvas.width = bw;
  canvas.height = bh;
  const cctx = canvas.getContext('2d');
  if (cctx) {
    cctx.imageSmoothingEnabled = true;
    cctx.imageSmoothingQuality = 'high';
    cctx.drawImage(img, r.sx, r.sy, r.sw, r.sh, 0, 0, bw, bh);
    if (shadeColor) {
      // Sink studio-lit sprite albedo into cool underground pit shadow once at bake time
      cctx.globalCompositeOperation = 'source-atop';
      cctx.fillStyle = shadeColor;
      cctx.fillRect(0, 0, bw, bh);
      cctx.globalCompositeOperation = 'source-over';
    }
  }
  return canvas;
}

export class WorldSpriteAtlas {
  private arena: LoadedImage | null = null;
  private ground: LoadedImage | null = null;
  private spectators: LoadedImage | null = null;
  private props: LoadedImage | null = null;
  private clutter: LoadedImage | null = null;
  private bakedSpectators: Partial<Record<SpectatorKind, [HTMLCanvasElement, HTMLCanvasElement]>> = {};
  private bakedProps: Partial<Record<WorldPropSpriteId, HTMLCanvasElement>> = {};

  constructor(
    onEnvAssetLoaded?: () => void,
    onArenaAssetLoaded?: () => void,
  ) {
    if (typeof Image === 'undefined') return;
    this.arena = this.load('./assets/world/arena-floor.png', onArenaAssetLoaded);
    this.ground = this.load('./assets/world/scrapyard-ground.png', onEnvAssetLoaded);
    this.spectators = this.load('./assets/world/spectators.png', () => this.bakeSpectatorCanvases());
    this.props = this.load('./assets/world/props.png', () => {
      this.bakePropCanvases();
      onEnvAssetLoaded?.();
    });
    this.clutter = this.load('./assets/world/scrap-clutter.png', onEnvAssetLoaded);
  }

  private bakeSpectatorCanvases(): void {
    if (typeof document === 'undefined' || !this.spectators?.loaded) return;
    const shade = 'rgba(7, 11, 20, 0.50)';
    for (const kind of Object.keys(SPECTATOR_RECTS) as SpectatorKind[]) {
      const [r0, r1] = SPECTATOR_RECTS[kind];
      this.bakedSpectators[kind] = [
        bakeSpriteCrop(this.spectators.img, r0, shade),
        bakeSpriteCrop(this.spectators.img, r1, shade),
      ];
    }
  }

  private bakePropCanvases(): void {
    if (typeof document === 'undefined' || !this.props?.loaded) return;
    const shade = 'rgba(7, 11, 20, 0.40)';
    for (const id of Object.keys(PROP_RECTS) as WorldPropSpriteId[]) {
      this.bakedProps[id] = bakeSpriteCrop(this.props.img, PROP_RECTS[id], shade);
    }
  }

  private load(src: string, onLoaded?: () => void): LoadedImage {
    const img = new Image();
    const entry: LoadedImage = { img, loaded: false };
    img.onload = () => {
      entry.loaded = true;
      onLoaded?.();
    };
    img.src = src;
    return entry;
  }

  drawArenaPlatform(ctx: CanvasRenderingContext2D, arenaRadius: number): boolean {
    if (getUiTheme() !== 'analog' || !this.arena?.loaded) return false;
    // Platform circle radius on the 1024x1024 sprite is 450px centered at (512, 512)
    const drawSize = arenaRadius * (1024 / 450);
    ctx.drawImage(this.arena.img, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
    return true;
  }

  drawGroundTiled(
    ctx: CanvasRenderingContext2D,
    worldW: number,
    worldH: number,
    tileWorldSize = 260,
  ): boolean {
    if (getUiTheme() !== 'analog' || !this.ground?.loaded) return false;
    const halfW = worldW * 0.5;
    const halfH = worldH * 0.5;
    for (let y = -halfH; y < halfH; y += tileWorldSize) {
      for (let x = -halfW; x < halfW; x += tileWorldSize) {
        ctx.drawImage(this.ground.img, x, y, tileWorldSize, tileWorldSize);
      }
    }
    return true;
  }

  drawSpectator(
    ctx: CanvasRenderingContext2D,
    kind: SpectatorKind,
    variant: 0 | 1,
  ): boolean {
    if (getUiTheme() !== 'analog' || !this.spectators?.loaded) return false;
    const r = SPECTATOR_RECTS[kind][variant];
    const baked = this.bakedSpectators[kind]?.[variant];
    if (baked) {
      ctx.drawImage(baked, r.dx, r.dy, r.dw, r.dh);
      return true;
    }
    ctx.drawImage(this.spectators.img, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
    return true;
  }

  drawProp(ctx: CanvasRenderingContext2D, id: WorldPropSpriteId): boolean {
    if (getUiTheme() !== 'analog' || !this.props?.loaded) return false;
    const r = PROP_RECTS[id];
    const baked = this.bakedProps[id];
    if (baked) {
      ctx.drawImage(baked, r.dx, r.dy, r.dw, r.dh);
      return true;
    }
    ctx.drawImage(this.props.img, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
    return true;
  }

  drawClutter(
    ctx: CanvasRenderingContext2D,
    id: WorldClutterSpriteId,
    worldWidth: number,
  ): boolean {
    if (getUiTheme() !== 'analog' || !this.clutter?.loaded) return false;
    const c = CLUTTER_CROPS[id];
    const aspect = c.sh / c.sw;
    const worldHeight = worldWidth * aspect;
    ctx.drawImage(
      this.clutter.img,
      c.sx,
      c.sy,
      c.sw,
      c.sh,
      -worldWidth * 0.5,
      -worldHeight * 0.5,
      worldWidth,
      worldHeight,
    );
    return true;
  }
}
