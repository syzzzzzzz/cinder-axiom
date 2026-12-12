import { visualTexel, type TerrainStyle } from './TerrainTexture';
import {
  AIR,
  ACID,
  BURNING,
  CRYSTAL,
  PRISM_CRYSTAL,
  THERMITE,
  STICKY_TAR,
  ELECTRIC,
  ICE,
  OIL,
  W,
  WATER,
  burningColor,
  chargedColor,
} from '../core/materials';
import type { GridWorld } from '../core/GridWorld';

const rgba = (r: number, g: number, b: number) => 0xff000000 | (b << 16) | (g << 8) | r;
/** Same terrain texels in both render paths. The liquid glint reads the actual
 * free surface each frame, so carving open a basin never leaves a static sheen. */
export function terrainAlbedo(w: GridWorld, i: number, x: number, y: number, style?: TerrainStyle): number {
  const base = materialAlbedo(w, i, x, y);
  return style ? visualTexel(w, style, i, x, y, base) : base;
}
function materialAlbedo(w: GridWorld, i: number, x: number, y: number): number {
  const material = w.mat[i],
    color = w.colorRGBA[i],
    bg = w.bgColorRGBA[i],
    flags = w.flags[i];
  if (flags & ELECTRIC) return chargedColor;
  if (flags & BURNING) {
    if (material === THERMITE) return rgba(255, 208, 146);
    if (material === STICKY_TAR) return rgba(155, 52, 25);
    return burningColor;
  }
  if (material === AIR) return bg || color;
  if (bg && (material === ICE || material === CRYSTAL || material === PRISM_CRYSTAL)) {
    const a = material === ICE ? 5 : 3,
      b = 8 - a;
    return rgba(
      ((color & 255) * a + (bg & 255) * b) >> 3,
      (((color >>> 8) & 255) * a + ((bg >>> 8) & 255) * b) >> 3,
      (((color >>> 16) & 255) * a + ((bg >>> 16) & 255) * b) >> 3,
    );
  }
  if (
    w.width > W &&
    y > 0 &&
    (material === WATER || material === OIL || material === ACID) &&
    w.mat[i - w.width] === AIR
  ) {
    const run = Math.imul((x / 5) | 0, 13) ^ Math.imul(y, 19),
      spark = (run & 7) < 2;
    if (material === WATER) return spark ? rgba(96, 169, 209) : rgba(45, 114, 170);
    if (material === OIL) return spark ? rgba(153, 101, 63) : rgba(111, 68, 45);
    return spark ? rgba(126, 193, 97) : rgba(75, 155, 72);
  }
  return color;
}
