import type { FighterId } from '../types';
import { getUiTheme } from '../ui/uiTheme';

export type BotSpritePartId =
  | 'chassis'
  | 'head'
  | 'hand_left'
  | 'hand_right'
  | 'foot'
  | 'chassis_left'
  | 'chassis_right'
  | 'plate'
  | 'shard'
  | 'bolt'
  | 'gear';

export type BotSpriteRenderMode = 'normal' | 'flash' | 'shock';

interface SpritePartRect {
  readonly sx: number;
  readonly sy: number;
  readonly sw: number;
  readonly sh: number;
  readonly dx: number;
  readonly dy: number;
  readonly dw: number;
  readonly dh: number;
}

const PIXELS_PER_WORLD_UNIT = 10;
/**
 * Pre-bake each cropped sprite part at 2.5 px per world unit (~4x smaller in
 * each axis / 16x fewer pixels than the 1024x1024 source sheet) so every
 * 60 FPS drawImage call avoids runtime 5x-8x downsampling of huge PNGs.
 */
const BAKED_PX_PER_WORLD = 2.5;

function makeRect(
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  pivotX: number,
  pivotY: number,
): SpritePartRect {
  return {
    sx,
    sy,
    sw,
    sh,
    dx: (sx - pivotX) / PIXELS_PER_WORLD_UNIT,
    dy: (sy - pivotY) / PIXELS_PER_WORLD_UNIT,
    dw: sw / PIXELS_PER_WORLD_UNIT,
    dh: sh / PIXELS_PER_WORLD_UNIT,
  };
}

/**
 * Exact crop rects and pivots on the unified 1024x1024 bot sprite map
 * (generated from the shared red wireframe template at 10 px = 1 world unit).
 */
export const BOT_SPRITE_PARTS: Readonly<Record<BotSpritePartId, SpritePartRect>> = {
  chassis: makeRect(51, 66, 248, 368, 175, 250),
  head: makeRect(361, 146, 208, 208, 465, 250),
  hand_left: makeRect(631, 101, 153, 128, 695, 165),
  hand_right: makeRect(631, 271, 150, 128, 695, 335),
  foot: makeRect(851, 166, 98, 168, 865, 250),
  chassis_left: makeRect(156, 496, 228, 178, 270, 585),
  chassis_right: makeRect(536, 501, 228, 168, 650, 585),
  plate: makeRect(101, 776, 148, 118, 175, 835),
  shard: makeRect(336, 781, 153, 108, 410, 835),
  bolt: makeRect(566, 796, 98, 78, 615, 835),
  gear: makeRect(756, 776, 118, 118, 815, 835),
};

interface BakedPartCanvases {
  normal: HTMLCanvasElement;
  flash: HTMLCanvasElement;
  shock: HTMLCanvasElement;
}

interface BotSpriteSheet {
  image: HTMLImageElement;
  loaded: boolean;
  parts: Partial<Record<BotSpritePartId, BakedPartCanvases>>;
}

function bakePartCanvas(
  img: HTMLImageElement,
  r: SpritePartRect,
  tintColor?: string,
): HTMLCanvasElement {
  const bw = Math.max(8, Math.round(r.dw * BAKED_PX_PER_WORLD));
  const bh = Math.max(8, Math.round(r.dh * BAKED_PX_PER_WORLD));
  const canvas = document.createElement('canvas');
  canvas.width = bw;
  canvas.height = bh;
  const cctx = canvas.getContext('2d');
  if (!cctx) return canvas;
  cctx.imageSmoothingEnabled = true;
  cctx.imageSmoothingQuality = 'high';
  cctx.drawImage(img, r.sx, r.sy, r.sw, r.sh, 0, 0, bw, bh);
  if (tintColor) {
    cctx.globalCompositeOperation = 'source-in';
    cctx.fillStyle = tintColor;
    cctx.fillRect(0, 0, bw, bh);
  }
  return canvas;
}

function bakeAllParts(img: HTMLImageElement): Partial<Record<BotSpritePartId, BakedPartCanvases>> {
  if (typeof document === 'undefined') return {};
  const result: Partial<Record<BotSpritePartId, BakedPartCanvases>> = {};
  for (const partId of Object.keys(BOT_SPRITE_PARTS) as BotSpritePartId[]) {
    const r = BOT_SPRITE_PARTS[partId];
    result[partId] = {
      normal: bakePartCanvas(img, r),
      flash: bakePartCanvas(img, r, '#E0F2FE'),
      shock: bakePartCanvas(img, r, '#0F172A'),
    };
  }
  return result;
}

const SHIELD_WORLD_SIZE = 104;
const SHIELD_DX = -37.8;
const SHIELD_DY = -51.9;
const SHIELD_BAKED_SIZE = Math.round(SHIELD_WORLD_SIZE * BAKED_PX_PER_WORLD);

interface LoadedShieldSprite {
  image: HTMLImageElement;
  loaded: boolean;
  baked: HTMLCanvasElement | null;
}

function bakeShieldCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SHIELD_BAKED_SIZE;
  canvas.height = SHIELD_BAKED_SIZE;
  const cctx = canvas.getContext('2d');
  if (cctx) {
    cctx.imageSmoothingEnabled = true;
    cctx.imageSmoothingQuality = 'high';
    cctx.drawImage(img, 0, 0, SHIELD_BAKED_SIZE, SHIELD_BAKED_SIZE);
  }
  return canvas;
}

export class BotSpriteAtlas {
  private sheets: Record<FighterId, BotSpriteSheet | null> = {
    blue: null,
    red: null,
  };
  private shields: Record<FighterId, LoadedShieldSprite | null> = {
    blue: null,
    red: null,
  };

  constructor() {
    if (typeof Image === 'undefined') return;
    this.loadSheet('blue', './assets/bots/blue.png');
    this.loadSheet('red', './assets/bots/red.png');
    this.loadShield('blue', './assets/bots/shield-blue.png');
    this.loadShield('red', './assets/bots/shield-red.png');
  }

  private loadShield(id: FighterId, src: string): void {
    const img = new Image();
    const entry: LoadedShieldSprite = {
      image: img,
      loaded: false,
      baked: null,
    };
    img.onload = () => {
      entry.loaded = true;
      entry.baked = typeof document !== 'undefined' ? bakeShieldCanvas(img) : null;
    };
    img.src = src;
    this.shields[id] = entry;
  }

  private loadSheet(id: FighterId, src: string): void {
    const img = new Image();
    const sheet: BotSpriteSheet = {
      image: img,
      loaded: false,
      parts: {},
    };
    img.onload = () => {
      sheet.loaded = true;
      sheet.parts = bakeAllParts(img);
    };
    img.src = src;
    this.sheets[id] = sheet;
  }

  isLoaded(id: FighterId): boolean {
    return this.sheets[id]?.loaded === true;
  }

  drawPart(
    ctx: CanvasRenderingContext2D,
    id: FighterId,
    partId: BotSpritePartId,
    mode: BotSpriteRenderMode = 'normal',
  ): boolean {
    if (getUiTheme() !== 'analog') return false;
    const sheet = this.sheets[id];
    if (!sheet || !sheet.loaded) return false;

    const r = BOT_SPRITE_PARTS[partId];
    const baked = sheet.parts[partId];
    if (baked) {
      const canvas =
        mode === 'flash' ? baked.flash : mode === 'shock' ? baked.shock : baked.normal;
      ctx.drawImage(canvas, r.dx, r.dy, r.dw, r.dh);
      return true;
    }

    ctx.drawImage(sheet.image, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
    return true;
  }

  drawShield(ctx: CanvasRenderingContext2D, id: FighterId): boolean {
    if (getUiTheme() !== 'analog') return false;
    const shield = this.shields[id];
    if (!shield || !shield.loaded) return false;
    const source = shield.baked ?? shield.image;
    ctx.drawImage(source, SHIELD_DX, SHIELD_DY, SHIELD_WORLD_SIZE, SHIELD_WORLD_SIZE);
    return true;
  }
}
