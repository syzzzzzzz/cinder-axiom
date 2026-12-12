import { biomeWallPixel } from '../render/BiomeWallStyles';
import { ACID, AIR, CRYSTAL, ICE, METAL, STONE, WOOD, color } from '../core/materials';
import type { GridWorld } from '../core/GridWorld';
import type { BiomeId } from './Biomes';

// Packed sRGB pixels: art is baked once, never regenerated in the per-frame renderer.
function ink(r: number, g: number, b: number) {
  return (0xff000000 | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
}
function hash(x: number, y: number) {
  let h = Math.imul(x + 37, 0x27d4eb2d) ^ Math.imul(y + 73, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}
const woods = [
  [143, 85, 51],
  [158, 97, 54],
  [151, 91, 48],
  [136, 80, 49],
  [157, 99, 60],
  [146, 89, 57],
];
export function masonryPixel(x: number, y: number) {
  return biomeWallPixel('CRYSTAL_HALL', x, y);
}
export function timberPixel(x: number, y: number) {
  const cy = (y / 5) | 0,
    v = y % 5,
    off = x + (cy & 1) * 11,
    cx = (off / 32) | 0,
    u = off % 32,
    h = hash(cx, cy),
    base = woods[h % woods.length];
  let d = v === 0 ? -18 : v === 1 ? 10 : v === 4 ? -9 : 0;
  const grain = (h >>> 13) % 8;
  if ((v === 2 && u > grain + 2 && u < grain + 12) || (v === 3 && u > grain + 12 && u < grain + 20))
    d -= 10;
  if ((h & 3) === 2 && u >= 22 && u <= 26 && v >= 2) d += v === 2 || u === 22 || u === 26 ? -13 : 5;
  if (!u) d -= 15;
  return ink(base[0] + d, base[1] + d, base[2] + d);
}
function shift(c: number, delta: number) {
  return ink(
    Math.max(0, Math.min(255, (c & 255) + delta)),
    Math.max(0, Math.min(255, ((c >>> 8) & 255) + delta)),
    Math.max(0, Math.min(255, ((c >>> 16) & 255) + delta)),
  );
}
const moss = [ink(85, 114, 91), ink(112, 143, 104)],
  frost = [ink(139, 181, 201), ink(174, 205, 216)],
  cinder = [ink(153, 99, 69), ink(186, 121, 77)];
/** Meshless auto-tiling / exposed-edge pass. Does not introduce any
 * collision from silhouettes or supports; chips carry painted colors when lifted. */
export function paintDungeonMasonry(w: GridWorld, biomeId: BiomeId) {
  const W = w.width,
    H = w.height,
    mat = w.mat,
    fg = w.colorRGBA,
    bg = w.bgColorRGBA;
  const accent =
    biomeId === 'FROZEN_VAULT'
      ? frost
      : biomeId === 'FOUNDRY'
        ? cinder
        : biomeId === 'MINES' || biomeId === 'FLOODED'
          ? moss
          : undefined;
  function back(x: number, y: number, c: number) {
    if (x >= 0 && x < W && y >= 0 && y < H && mat[y * W + x] === AIR) bg[y * W + x] = c;
  }
  for (let y = 0; y < H; y++)
    for (let x = 0, i = y * W; x < W; x++, i++) {
      const m = mat[i];
      const mineIron = m === METAL && biomeId === 'MINES';
      const structural = m === STONE || mineIron || m === METAL && (biomeId === 'FOUNDRY' || biomeId === 'CORROSIVE');
      const translucent = m === ICE && biomeId === 'FROZEN_VAULT' || m === CRYSTAL && biomeId === 'CRYSTAL_HALL';
      if (!structural && !translucent && m !== WOOD) continue;
      // Preserve custom palette dots from independent sprite decorators (casks, lamps…).
      if (fg[i] !== color(m, x, y) >>> 0) continue;
      if (m === WOOD) {
        fg[i] = timberPixel(x, y);
        continue;
      }
      let c = biomeWallPixel(biomeId, x, y);
      if (mineIron) {
        const rivet = (x & 15) === 2 && (y & 15) === 3;
        const foldedEdge = (x & 15) === 0 || (y & 15) === 15;
        const grit = hash(x >> 1, y >> 1) & 7;
        c = rivet ? ink(152, 135, 117) : foldedEdge ? ink(54, 48, 49) : ink(87 + grit, 78 + grit, 73 + grit);
      }
      if (translucent && m === CRYSTAL) {
        const facet = Math.abs(((x + (y >> 2)) % 31) - 15);
        c = facet < 2 ? ink(208, 186, 228) : shift(ink(117, 90, 148), 22 - facet * 2);
      }
      if (biomeId === 'CORROSIVE' && (y > H * 0.65 || mat[i + W] === ACID ||
          mat[i + 1] === ACID || mat[i - 1] === ACID || mat[i - W] === ACID)) {
        const ooze = hash(x >> 2, y >> 3);
        if ((ooze & 15) === 2 && (x + (y >> 3)) % 4 < 2) c = ink(78, 105, 51);
        if ((ooze & 7) === 3 && (hash(x, y) & 3) === 1) c = ink(44, 59, 42);
      }
      const top = y > 0 && mat[i - W] === AIR,
        sub = y > 1 && mat[i - W] === STONE && mat[i - 2 * W] === AIR,
        bottom = y + 1 < H && mat[i + W] === AIR,
        under = y + 2 < H && mat[i + W] === STONE && mat[i + 2 * W] === AIR;
      if (top || sub) {
        c = shift(c, top ? 25 : 11);
        const patch = hash(x >> 3, y - (sub ? 1 : 0));
        if (accent && patch % 9 < 3 && (x + patch) % 8 < 6 && (top || (x + patch) % 8 < 3))
          c = accent[top ? 1 : 0];
      } else if (bottom || under) c = shift(c, bottom ? -26 : -12);
      fg[i] = c;
      if (biomeId === 'FLOODED' && (top || sub)) {
        const fringe = hash(x >> 2, y - (sub ? 1 : 0));
        fg[i] = top ? ink(95, 145 + (fringe & 7), 127) : ink(50, 86 + (fringe & 7), 68);
      }
      const frozen = biomeId === 'FROZEN_VAULT';
      if (!bottom || hash(x, y) % (frozen ? 12 : 43) !== 0) continue;
      const h = hash(x + 5, y + 1),
        length = 4 + (h % (frozen ? 20 : 11)),
        vine = biomeId === 'FLOODED' || biomeId === 'CORROSIVE' || (biomeId === 'MINES' && h % 3 !== 0);
      for (let step = 1; step <= length; step++) {
        const dx = vine ? (((step >> 2) + (h & 1)) % 3) - 1 : 0;
        const thick = !vine && step <= length * 0.4 ? 2 : !vine && step < length * 0.78 ? 1 : 0;
        for (let j = -thick; j <= thick; j++)
          back(
            x + dx + j,
            y + step,
            vine ? ink(45, 63 + (step & 1) * 7, 59) :
              frozen ? (j === -thick ? ink(167, 202, 218) : ink(94, 141, 168)) :
              j === -thick ? shift(c, -9) : shift(c, -22),
          );
        if (vine && step % 4 === 1) {
          back(x + dx + 1, y + step, ink(70, 94, 77));
          back(x + dx - 1, y + step + 1, ink(53, 79, 68));
        }
      }
    }
  if (biomeId === 'FLOODED') {
    for (let y = 1; y < H - 5; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (mat[i] !== STONE || mat[i - W] !== AIR) continue;
      const cluster = hash(x >> 3, y);
      if (cluster % 5 || (x + cluster) % 8 >= 5) continue;
      const span = 2 + ((x + cluster) % 4);
      for (let dy = 1; dy <= span && mat[i + dy * W] === STONE; dy++)
        fg[i + dy * W] = ink(45, 85 - 4 * dy, 64);
    }
  }
  // Find the actual top contours of suspended planks; metal pin heads are
  // albedo on destructible wood. Background diagonal knees never block fluid.
  for (let y = 1; y < H - 3; y++)
    for (let x = 0; x < W; ) {
      const i = y * W + x;
      if (mat[i] !== WOOD || mat[i - W] !== AIR) {
        x++;
        continue;
      }
      const start = x++;
      while (x < W && mat[y * W + x] === WOOD && mat[(y - 1) * W + x] === AIR) x++;
      const width = x - start;
      if (width < 16) continue;
      const mid = start + (width >> 1);
      let foot = y;
      while (foot + 1 < H && mat[(foot + 1) * W + mid] === WOOD && foot - y < 16) foot++;
      if (foot - y >= 14 || foot + 1 >= H || mat[(foot + 1) * W + mid] !== AIR) continue;
      for (const [pin, dir] of [
        [start + 2, 1],
        [x - 3, -1],
      ]) {
        if (mat[(y + 1) * W + pin] === WOOD) fg[(y + 1) * W + pin] = ink(146, 156, 161);
        if (mat[(y + 2) * W + pin] === WOOD) fg[(y + 2) * W + pin] = ink(74, 75, 82);
        for (let k = 0, len = Math.min(20, (width >> 1) - 2); k < len; k++) {
          const xx = pin + (len - k) * dir,
            yy = foot + 1 + k;
          back(xx, yy, ink(112, 78, 58));
          back(xx, yy + 1, ink(87, 60, 49));
          back(xx, yy + 2, ink(65, 48, 48));
          back(pin, yy, ink(83, 61, 53));
          back(pin + dir, yy, ink(61, 48, 49));
        }
      }
    }
}
