import { biomeBackdropPixel } from '../render/BiomeWallStyles';
import type { GridWorld } from '../core/GridWorld';
import { AIR } from '../core/materials';
import type { BiomeId } from './Biomes';
import { DungeonDecorationBudget } from './DungeonDecorationBudget';

export type Rect = { x: number; y: number; width: number; height: number };
type RGB = readonly [number, number, number];
const pack = (r: number, g: number, b: number) => 0xff000000 | (b << 16) | (g << 8) | r;
export const ink = (c: RGB, d = 0) => pack(c[0] + d, c[1] + d, c[2] + d);
const palette: Record<BiomeId, RGB> = {
  MINES: [45, 51, 68],
  FLOODED: [37, 58, 71],
  CORROSIVE: [41, 53, 61],
  FOUNDRY: [52, 44, 57],
  FROZEN_VAULT: [44, 56, 78],
  CRYSTAL_HALL: [45, 39, 66],
};
export function digest(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
export const hash = (x: number, y: number, s: number) => {
  let h = Math.imul(x + 1, 0x27d4eb2d) ^ Math.imul(y + 3, 0x165667b1) ^ s;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
};
export function brushes(w: GridWorld) {
  const p = (x: number, y: number, c: number) => {
    if (x >= 0 && y >= 0 && x < w.width && y < w.height) w.bgColorRGBA[y * w.width + x] = c;
  };
  const rect = (x: number, y: number, dx: number, dy: number, c: number) => {
    const left = Math.max(0, Math.min(x, w.width));
    const right = Math.max(0, Math.min(x + dx, w.width));
    for (let j = Math.max(0, y); j < Math.min(w.height, y + dy); j++)
      w.bgColorRGBA.fill(c, j * w.width + left, j * w.width + right);
  };
  function line(x: number, y: number, xx: number, yy: number, c: number) {
    const dx = Math.abs(xx - x),
      dy = Math.abs(yy - y),
      sx = x < xx ? 1 : -1,
      sy = y < yy ? 1 : -1;
    let e = dx - dy;
    for (;;) {
      p(x, y, c);
      if (x === xx && y === yy) break;
      const d = e * 2;
      if (d > -dy) {
        e -= dy;
        x += sx;
      }
      if (d < dx) {
        e += dx;
        y += sy;
      }
    }
  }
  return { p, rect, line };
}
export function paintDungeonBackdrop(w: GridWorld, rooms: readonly Rect[], biome: BiomeId, seed = '') {
  const { p, rect, line } = brushes(w),
    s = digest(seed),
    base = palette[biome];
  const budget = new DungeonDecorationBudget();
  for (let y = 0; y < w.height; y++) {
    for (let x = 0; x < w.width; x++) {
      w.bgColorRGBA[y * w.width + x] = biomeBackdropPixel(biome, x, y);
    }
  }
  for (const room of rooms) {
    const { x: l, y: t, width: rw, height: rh } = room,
      b = t + rh,
      rr = l + rw,
      seedRoom = hash(l, t, s),
      pitch = biome === 'CRYSTAL_HALL' ? 94 : 101;
    const shadow = ink(base, -17),
      shade = ink(base, -10),
      mid = ink(base, 3),
      lit = ink(base, 13),
      rim = ink(base, 22);
    // Background bays span two column pitches. The stone blocks follow the arch
    // profile; a recessed ogee, offset jambs and buttress cap read as three planes.
    const start = l + 12 + (seedRoom % 23);
    for (let a = start; a < rr - 37; a += pitch + (hash(a, t, seedRoom) % 51)) {
      if (!budget.claim('arch', a, t, 12, 124)) continue;
      if (biome === 'CORROSIVE' || biome === 'FOUNDRY') {
        const height = Math.min(rh - 26, 68 + (hash(a, t, s) % 41));
        const y = t + 20, width = 38 + (hash(a, b, s) % 21);
        rect(a, y, width, height, shade);
        rect(a - 3, y, 5, height, mid);
        rect(a, y + height - 4, width, 5, lit);
        for (let j = 4; j < width - 3; j += 7) rect(a + j, y + 8, 3, height - 15, shadow);
        continue;
      }
      if (biome === 'MINES' || biome === 'FROZEN_VAULT') continue;
      const cx = a + 32,
        archY = t + 44,
        h = Math.min(107, rh - 40);
      for (let u = -30; u <= 30; u++) {
        const z = Math.abs(u) / 30,
          arch = archY + Math.round(27 * (0.36 * z + 0.64 * z * z));
        const xx = cx + u;
        if (xx >= rr) break;
        for (let y = arch; y < t + h; y++) {
          const i = y * w.width + xx,
            v = w.bgColorRGBA[i],
            j = y - arch < 3 || Math.abs(u) > 27 ? 12 : 6;
          w.bgColorRGBA[i] = pack(
            Math.max(0, (v & 255) - j), Math.max(0, ((v >>> 8) & 255) - j), Math.max(0, ((v >>> 16) & 255) - j),
          );
        }
        const joint = (Math.abs(u) + 3) % 8 < 1,
          ton = joint ? shade : Math.abs(u) % 8 === 5 ? lit : mid;
        p(xx, arch - 6, lit);
        for (let i = 1; i <= 5; i++) p(xx, arch - i, ton);
        p(xx, arch, shadow);
      }
      rect(a - 3, t + 63, 8, Math.max(1, rh - 65), shade);
      rect(a - 2, t + 64, 2, rh - 68, lit);
      rect(a + 2, t + 64, 1, rh - 68, mid);
      for (let j = t + 79; j < b - 10; j += 15) rect(a - 2, j, 6, 1, shadow);
      rect(a - 6, t + 61, 13, 3, rim);
      rect(a - 5, t + 64, 11, 3, mid);
      rect(a - 5, b - 8, 11, 4, mid);
      rect(a - 7, b - 4, 15, 4, lit);
      // Upper lancet windows, divided by mullions and an iron crossbar.
      if (cx + 10 < rr && budget.claim('lancet', cx, t + 22, 5)) {
        const top = t + 22,
          bottom = top + 35;
        for (let u = -9; u <= 9; u++) {
          const sy = top + Math.round(Math.abs(u) * 0.95);
          for (let y = sy; y < bottom; y++) {
            const v = (y - top) / 35,
              edge = Math.abs(u) > 7 || y === sy,
              bar = u === 0 || y === bottom - 12;
            const c = edge
              ? rim
              : bar
                ? shade
                : pack(88 - Math.floor(v * 37), 124 - Math.floor(v * 46), 151 - Math.floor(v * 49));
            p(cx + u, y, c);
            const idx = y * w.width + cx + u;
            if (!edge && !bar && w.mat[idx] === AIR) w.lightMetaRGBA[idx] = 0x00090602;
          }
        }
        rect(cx - 11, bottom, 23, 2, lit);
        rect(cx - 9, bottom + 2, 19, 2, shade);
      }
    }
    if (rh > 175 && biome === 'FOUNDRY' && budget.claim('service-gallery', l + rw / 2, t + rh / 2, 2)) {
      // A half-sunken service gallery breaks the blank mid-storey without making a fake platform:
      // a recessed iron grille, weathered timber lintel, and asymmetrical crane with a free hook.
      const y = t + Math.floor(rh * 0.57),
        x = l + Math.floor(rw * 0.36),
        grille = ink(base, -12),
        metal = ink(base, 9);
      for (let u = 0; u < 44; u++) {
        const h = 25 + Math.round(9 * Math.sin((Math.PI * u) / 43));
        rect(x + u, y - h, 1, h, grille);
        if (u % 7 === 3) rect(x + u, y - h, 1, h, metal);
        p(x + u, y - h - 2, lit);
        p(x + u, y - h - 1, mid);
      }
      rect(x - 2, y - 12, 48, 2, metal);
      rect(x - 4, y, 52, 3, shade);
      rect(x - 7, y + 3, 58, 3, ink([80, 65, 58]));
      rect(x - 9, y + 6, 62, 2, shade);
      for (let j = 0; j < 2; j++) {
        const xx = x + 2 + j * 29;
        line(xx, y + 8, xx + 9, y + 18, shade);
        line(xx + 1, y + 8, xx + 9, y + 16, mid);
      }
      const craneX = l + Math.floor(rw * 0.74),
        yy = y + 20,
        beam = ink([82, 66, 60]),
        iron = ink([88, 87, 91]);
      rect(craneX, yy + 1, 4, 27, beam);
      rect(craneX - 24, yy, 29, 3, beam);
      line(craneX - 20, yy + 3, craneX, yy + 22, shade);
      line(craneX - 19, yy + 3, craneX, yy + 21, beam);
      for (let j = 0; j < 11; j++) {
        const ax = craneX - 21 + (j % 2);
        rect(ax, yy + 3 + j * 2, 1, 2, iron);
      }
      p(craneX - 20, yy + 25, iron);
      p(craneX - 19, yy + 25, iron);
      p(craneX - 18, yy + 24, iron);
    }
    if (biome === 'MINES') {
      for (let x = l + 18 + (seedRoom % 63); x < rr - 30; ) {
        const q = hash(x, t, seedRoom);
        if (budget.claim('timber', x, t, 10, 80) && (q & 3) !== 0) {
          const y = t + 13 + (q % 10), length = 20 + (q % 41);
          const wood = ink([108, 74, 51]), grain = ink([140, 98, 60]);
          const end = x + (q & 4 ? length : -Math.min(length, x - l - 3));
          line(x, y + 2, end, y - (q % 6), wood);
          line(x, y + 1, end, y - 1 - (q % 6), grain);
          if (q & 8) {
            line(x, y + 24, x + 13, y, shade);
            line(x + 2, y + 23, x + 15, y, wood);
          }
        }
        x += (5 + q % 7) * 16;
      }
    }
    for (let a = l + 27 + seedRoom % 34; a < rr - 31; a += 80 + hash(a, b, seedRoom) % 64) {
      const q = hash(a, t, seedRoom),
        Y = t + Math.min(rh - 65, 45 + (q % 76)),
        type = biome === 'CORROSIVE' && q % 3 === 0 ? 1 :
          biome === 'FROZEN_VAULT' && q % 2 === 0 ? 4 : (q >>> 7) % 5;
      if (!budget.claim('furnishing-' + type, a, Y, 4)) continue;
      if (type === 0) {
        // interlocking oxidized links and a notched woven banner
        for (let k = 0; k < 11 + (q % 12); k++) {
          const y = t + 17 + k * 3;
          rect(a + (k & 1), y, 1, 3, rim);
          p(a + 2, y + 1, shade);
        }
        const flag =
          biome === 'FROZEN_VAULT'
            ? ([54, 80, 98] as RGB)
            : biome === 'CORROSIVE'
              ? ([65, 76, 58] as RGB)
              : ([91, 52, 59] as RGB);
        rect(a + 7, t + 30, 21, 2, ink([105, 79, 60]));
        for (let j = 0; j < 16; j++) {
          const len = 30 + (j < 5 ? j * 2 : j > 10 ? (16 - j) * 2 : 1) - (j % 7 === 0 ? 4 : 0);
          rect(a + 9 + j, t + 32, 1, len, ink(flag, (j % 5 === 0 ? 7 : 0) - (j % 4 === 0 ? 8 : 0)));
        }
        line(a + 12, t + 42, a + 17, t + 48, ink(flag, 20));
        line(a + 17, t + 48, a + 21, t + 42, ink(flag, 20));
      } else if (type === 1) {
        // copper pipe with wheel valve
        const drop = 24 + (q % 24), bend = 13 + (q % 19);
        rect(a, Y, 4, drop + 2, shade);
        rect(a, Y, 1, drop, lit);
        rect(a, Y + drop, bend + 4, 4, shade);
        rect(a + 4, Y + drop, bend, 1, lit);
        const cx = a + 2,
          cy = Y + Math.round(drop / 2);
        for (let dx = -5; dx <= 5; dx++)
          for (let dy = -5; dy <= 5; dy++) {
            const d = dx * dx + dy * dy;
            if ((d >= 17 && d <= 28) || ((!dx || !dy) && d < 20)) p(cx + dx, cy + dy, ink([97, 73, 66]));
          }
      } else if (type === 2) {
        const y = b - 26;
        rect(a, y, 34, 26, shade);
        for (let k = 0; k < 2; k++) {
          const h = y + k * 11;
          rect(a + 1, h + 10, 32, 2, ink([91, 73, 68]));
          for (let j = 0; j < 8; j++) {
            const hh = 4 + (hash(j, k, q) % 5);
            rect(
              a + 3 + j * 3,
              h + 10 - hh,
              2,
              hh,
              ink(
                [
                  [74, 66, 83],
                  [64, 81, 81],
                  [94, 73, 66],
                ][j % 3] as [number, number, number],
              ),
            );
          }
        }
      } else if (type === 3) {
        rect(a, Y, 2, 56, ink([76, 64, 59]));
        rect(a + 11, Y, 2, 56, ink([76, 64, 59]));
        for (let i = 3; i < 56; i += 7) rect(a + 2, Y + i, 9, 2, mid);
      } else {
        let xx = a,
          yy = Y;
        for (let i = 0; i < 5; i++) {
          const nx = xx + ((q >>> (i * 3)) % 7) - 2,
            ny = yy + 4;
          line(xx, yy, nx, ny, shadow);
          xx = nx;
          yy = ny;
        }
        const y = b - 17;
        for (let j = 0; j < 15; j++) {
          const inset = j < 2 || j > 12 ? 2 : 0;
          rect(a + inset, y + j, 13 - inset * 2, 1, j === 4 || j === 11 ? lit : ink([67, 55, 57]));
        }
      }
    }
  }
}
