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

interface BotSpriteSheet {
  image: HTMLImageElement;
  loaded: boolean;
  flashCanvas: HTMLCanvasElement | null;
  shockCanvas: HTMLCanvasElement | null;
}

function buildTintedSheet(img: HTMLImageElement, color: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w <= 0 || h <= 0) return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const cctx = canvas.getContext('2d');
  if (!cctx) return null;
  cctx.drawImage(img, 0, 0);
  cctx.globalCompositeOperation = 'source-in';
  cctx.fillStyle = color;
  cctx.fillRect(0, 0, w, h);
  return canvas;
}

export class BotSpriteAtlas {
  private sheets: Record<FighterId, BotSpriteSheet | null> = {
    blue: null,
    red: null,
  };

  constructor() {
    if (typeof Image === 'undefined') return;
    this.loadSheet('blue', './assets/bots/blue.png');
    this.loadSheet('red', './assets/bots/red.png');
  }

  private loadSheet(id: FighterId, src: string): void {
    const img = new Image();
    const sheet: BotSpriteSheet = {
      image: img,
      loaded: false,
      flashCanvas: null,
      shockCanvas: null,
    };
    img.onload = () => {
      sheet.loaded = true;
      sheet.flashCanvas = buildTintedSheet(img, '#E0F2FE');
      sheet.shockCanvas = buildTintedSheet(img, '#0F172A');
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

    const source =
      mode === 'flash'
        ? sheet.flashCanvas ?? sheet.image
        : mode === 'shock'
          ? sheet.shockCanvas ?? sheet.image
          : sheet.image;

    const r = BOT_SPRITE_PARTS[partId];
    ctx.drawImage(source, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
    return true;
  }
}
