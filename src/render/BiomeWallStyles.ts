import type { BiomeId } from '../gameplay/Biomes';

// All coordinates are world pixels. These kernels only paint albedo, never density or optical metadata.
const pack = (r: number, g: number, b: number) => (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
const grain = (x: number, y: number) => {
  let n = Math.imul(x + 77, 0x85ebca6b) ^ Math.imul(y + 19, 0x165667b1);
  n = Math.imul(n ^ (n >>> 14), 0x27d4eb2d);
  return (n ^ (n >>> 13)) >>> 0;
};
const tri = (a: number, n: number) => Math.abs(((a % (2 * n)) + 2 * n) % (2 * n) - n);
const shade = (r: number, g: number, b: number, d: number) => pack(r + d, g + d, b + d);

function rubble(x: number, y: number) {
  // Warp both axes before cutting discontinuous courses; larger blocks cross would-be joints.
  const rowY = y + (tri(x + (y >> 5) * 9, 11) >> 2) + (tri(x + 17, 27) >> 3);
  const row = rowY >> 4, v = rowY & 15, width = 14 + (grain(row, 4) % 15);
  const offset = (grain(row, 8) & 63) + (tri(v + row, 7) >> 1);
  const u = (x + offset) % width, h = grain(Math.floor((x + offset) / width), row);
  const d = (h % 24) - 11 + (grain(x >> 1, y >> 1) & 3);
  if (v === 0 || u === 0 || (u < 3 && v < 3)) return shade(62, 44, 36, d >> 1);
  if (u === 1 || v === 1 || (v === 2 && u < width / 2)) return shade(164, 130, 92, d);
  const chip = v > 11 && u + v > width + 5 ? -15 : u + 2 * v < width ? 8 : 0;
  return shade(128, 95 + (h & 3), 66, d + chip);
}

function stratum(x: number, y: number) {
  const fold = (tri(x + (y >> 6) * 15, 19) >> 2) + (tri(x + 11, 43) >> 2);
  const z = y + fold, seam = z % 19, bedding = (z + (tri(x + 9, 13) >> 2)) % 8;
  const d = (grain(x >> 3, z >> 1) & 7) - 3;
  if (seam <= 1) return shade(25, 48, 51, d);
  if (seam === 2) return shade(74, 117, 111, d);
  if (bedding <= 1) return shade(43, 77, 79, d);
  return shade(56, 91, 92, d + ((z >> 2) % 5));
}

function armor(x: number, y: number) {
  const row = y >> 5, xx = x + (row & 1) * 21, u = xx % 48, v = y & 31;
  const h = grain((xx / 48) | 0, row), d = (h & 7) + ((u + v) >> 5);
  if (u < 2 || v < 2) return pack(29, 44, 40);
  if (u === 2 || v === 2) return pack(116, 132, 108);
  const dx = Math.min(Math.abs(u - 5), Math.abs(u - 43));
  const dy = Math.min(Math.abs(v - 5), Math.abs(v - 27));
  if (dx + dy <= 2) return dx + dy < 2 ? pack(141, 151, 123) : pack(44, 52, 43);
  const stain = tri(u + (h & 15) + (v >> 2), 17) + tri(v + (h >>> 6), 11);
  if (stain < 6) return shade(100, 70, 45, (grain(x, y) & 7) - 3);
  if (u === 4 + (h & 31) && v > 14 && v % 7) return shade(56, 81, 50, d);
  return shade(75, 90, 78, d);
}

function forge(x: number, y: number) {
  const row = y >> 5, bay = x >> 6, u = x & 63, v = y & 31;
  const h = grain(bay, row);
  if (((bay + row) % 5) === 2) {
    const bx = (x + ((y >> 3) & 1) * 10) % 21, by = y & 7;
    if (!bx || !by) return pack(43, 34, 34);
    return shade(109, 65, 55, (grain((x - bx) | 0, y - by) % 12) + (by === 1 ? 8 : 0));
  }
  if ((h & 7) < 3 && u >= 16 && u <= 48 && v > 9 && v < 22) {
    if (v === 10 || v === 21 || u % 6 < 2) return pack(61, 54, 51);
    return u % 6 === 2 ? pack(130, 72, 44) : pack(153, 81, 45);
  }
  if (u < 5 || v < 4 || Math.abs(u - v * 2) < 3) {
    if ((u === 2 && (v & 7) === 3) || (v === 2 && (u & 15) === 7)) return pack(158, 135, 110);
    return u === 4 || v === 3 || u === v * 2 - 1 ? pack(101, 94, 89) : pack(75, 70, 70);
  }
  return shade(53, 53, 59, (h % 13) + (v >> 3));
}

function glacier(x: number, y: number) {
  const bend = (tri(y + 7, 49) >> 3), a = x + y + bend, b = x - y + 2048;
  const u = a % 31, v = b % 47, h = grain(Math.floor(a / 31), Math.floor(b / 47));
  const d = (h % 33) - 14 + (u >> 2);
  if (u === 0 || (v === 0 && u > 8)) return pack(82, 129, 168);
  if (u === 1 && (h & 3) || v === 1 && u > 8) return pack(210, 233, 240);
  if ((h & 7) <= 1 && u + (v >> 1) === 25) return pack(170, 206, 226);
  return shade(123, 165, 194, d + (v > u ? 4 : -5));
}

function temple(x: number, y: number) {
  const v = y & 63, u = (x + ((y >> 6) & 1) * 32) & 63;
  const a = Math.abs(u - 32), b = Math.abs(v - 36), r = a + b;
  if (v < 10) {
    const cut = ((x + (v >= 6 ? 6 : 0)) % 12) === 0;
    return cut || v === 0 || v === 6 ? pack(43, 32, 57) : pack(82, 64, 94);
  }
  if (u < 2 || v === 10 || v === 63) return pack(40, 28, 52);
  if (u === 2 || v === 11) return pack(125, 102, 130);
  if (r === 16 || r === 22 && b < 12) return pack(151, 125, 103);
  if (r === 17 || a === 24 && b < 13) return pack(107, 84, 134);
  if (a < 3 && b < 9 - a * 2) return a === 1 ? pack(181, 153, 204) : pack(129, 105, 165);
  return shade(66, 48, 82, (r < 16 ? 9 : 0) + (u > 32 ? 1 : 5) + ((x + y) >> 5 & 3));
}

const kernels = {
  MINES: rubble, FLOODED: stratum, CORROSIVE: armor, FOUNDRY: forge, FROZEN_VAULT: glacier, CRYSTAL_HALL: temple,
} satisfies Record<BiomeId, (x: number, y: number) => number>;
export const biomeWallPixel = (biome: BiomeId, x: number, y: number) => kernels[biome](x, y);

export function biomeBackdropPixel(biome: BiomeId, x: number, y: number) {
  // A second, larger-scale relief with its own composition and value range, below props and skylights.
  const ax = (x * 3 >> 2) + 41, ay = (y * 3 >> 2) + 69;
  let c: number;
  switch (biome) {
    case 'MINES': c = rubble(ax, ay + (x >> 4)); break;
    case 'FLOODED': c = stratum(ax, (y >> 1) + (tri(x, 41) >> 2)); break;
    case 'CORROSIVE': c = armor(ay + 16, ax); break;
    case 'FOUNDRY': c = forge(ax + (ay >> 2), ay); break;
    case 'FROZEN_VAULT': c = glacier(x >> 1, ay); break;
    case 'CRYSTAL_HALL': c = temple(ax, ay); break;
  }
  return pack(9 + ((c & 255) * 0.31 | 0), 10 + ((c >>> 8 & 255) * 0.32 | 0), 14 + ((c >>> 16 & 255) * 0.36 | 0));
}
