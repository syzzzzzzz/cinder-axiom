import * as M from '../core/materials';
import type { GridWorld } from '../core/GridWorld';
import type { BiomeId } from '../gameplay/Biomes';

export type TerrainStyle = { biome: BiomeId; seed: number; patterns: boolean };
const styles = new WeakMap<GridWorld, TerrainStyle>();
export const terrainStyle = (w: GridWorld) => styles.get(w);
const SIDE = 16, TILE = SIDE * SIDE;
const tiles = new Int8Array(M.MATERIAL_COUNT * TILE);
const cl = (n: number) => Math.min(255, Math.max(0, n));
const rgba = (r: number, g: number, b: number) => (0xff000000 | cl(r) | cl(g) << 8 | cl(b) << 16) >>> 0;
const lum = (c: number) => ((c & 255) * 3 + (c >>> 8 & 255) * 6 + (c >>> 16 & 255)) / 10;
const tweak = (c: number, n: number) => rgba((c & 255) + n, (c >>> 8 & 255) + n, (c >>> 16 & 255) + n);
const metallic = new Set<number>([M.METAL, M.COPPER, M.GRAPHITE, M.SOLDER, M.MAGNET, M.AC_COIL, M.GROUND,
  M.VOLTAGE_SRC, M.MERCURY, M.MOLTEN_METAL, M.MOLTEN_SOLDER]);
const gem = new Set<number>([M.GLASS, M.ICE, M.CRYSTAL, M.PRISM_CRYSTAL, M.AEROGEL, M.DRY_ICE]);

// Geometry choices are material-specific. Reused lookup tiles avoid repeated hashing per viewport texel.
for (const m of M.properties) for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
  const id = m.id, grain = (Math.imul(x + (y >> 1), 23 + id) ^ Math.imul(y, 15 + id)) & 7;
  const brick = ((x + ((y >> 2) & 1) * 7) & 15) < 1 || (y & 7) === 0;
  let d = grain - 3;
  if (id === M.WOOD || id === M.CHARCOAL) d += (y + (x >> 3)) % 4 === 0 ? -11 : 3;
  else if (metallic.has(id)) d += (x + y + id) % 13 < 2 ? 14 : -2;
  else if (gem.has(id)) d += ((x * 2 + y + id) & 15) === 1 ? 13 : ((x + y * 2) & 7) === 3 ? -7 : 0;
  else if (m.phase === 'LIQUID') d += ((x >> 2) + y * 2 + id) % 7 < 2 ? 7 : -3;
  else if (m.phase === 'GAS' || m.phase === 'FIRE') d = (grain & 3) - 2;
  else if (m.loadBearing) d += brick ? -5 : (y & 7) === 1 ? 5 : 0;
  tiles[id * TILE + y * SIDE + x] = d;
}

const biomeEdges: Record<BiomeId, readonly [number, number, number, number]> = {
  MINES: [118, 89, 55, 1],
  FLOODED: [53, 106, 94, 2],
  CORROSIVE: [91, 111, 55, 3],
  FOUNDRY: [169, 75, 44, 4],
  FROZEN_VAULT: [142, 199, 230, 5],
  CRYSTAL_HALL: [133, 103, 182, 6],
};

export function setTerrainStyle(w: GridWorld, biome: BiomeId | undefined, seed: string, patterns: boolean) {
  if (!biome && !patterns) { styles.delete(w); return; }
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h, 31) + seed.charCodeAt(i) | 0;
  styles.set(w, { biome: biome ?? 'MINES', seed: h, patterns });
}

/** Each accessible motif differs in geometry even after complete desaturation. */
export function terrainMotif(mat: number, x: number, y: number) {
  switch (mat) {
    case M.WATER: case M.SALTWATER: return ((y + (x >> 3)) & 7) === 0;
    case M.OIL: case M.STICKY_TAR: return ((x + y) & 7) === 0;
    case M.ACID: case M.ACID_GAS: return ((x ^ y) & 7) === 0 || ((x + y) & 7) === 0;
    case M.LAVA: case M.FIRE: return (x & 7) === 2 || (x & 7) === 4;
    case M.MAGNET: case M.AC_COIL: return (Math.abs(x % 8 - 4) + y) % 8 === 3;
    case M.VOLTAGE_SRC: case M.GROUND: case M.SPARK: return (x & 3) === 0 && (y & 3) === 1;
    case M.MERCURY: return (x & 7) === 3 && (y & 3) !== 3;
    case M.CRYO_GEL: case M.ICE: return ((x - y) & 7) === 5 && (y & 7) > 1;
    default: return false;
  }
}

export function visualTexel(w: GridWorld, style: TerrainStyle, i: number, x: number, y: number, color: number) {
  const m = w.mat[i], e = biomeEdges[style.biome], X = x + style.seed, Y = y + (style.seed >> 8);
  if (m === M.AIR) {
    if ((X & 31) < 3 && y > 0 && M.properties[w.mat[i - w.width]].loadBearing)
      return rgba(e[0] >> 1, e[1] >> 1, e[2] >> 1);
    return color;
  }
  const material = M.properties[m], lane = m * TILE + (Y & 15) * SIDE + (X & 15);
  const shimmer = material.phase === 'LIQUID' && y > 0 && w.mat[i - w.width] === M.AIR ? 5 : 0;
  let c = tweak(color, tiles[lane] + shimmer);
  if (material.loadBearing && y > 0 && w.mat[i - w.width] === M.AIR && ((X * e[3] ^ Y) & 15) < 4) {
    c = rgba(((c & 255) + e[0]) >> 1, ((c >>> 8 & 255) + e[1]) >> 1, ((c >>> 16 & 255) + e[2]) >> 1);
  }
  if (!style.patterns) return c;
  return terrainMotif(m, x, y) ? tweak(c, lum(c) > 170 ? -67 : 78) : c;
}
