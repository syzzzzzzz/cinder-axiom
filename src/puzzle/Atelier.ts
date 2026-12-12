import type { GridWorld } from '../core/GridWorld';
import { AIR, STONE, METAL, GLASS, ICE, CRYSTAL } from '../core/materials';
import { paintDungeonMasonry } from '../gameplay/DungeonMasonry';
import type { BiomeId } from '../gameplay/Biomes';
import type { PuzzleSetup } from './PuzzleTypes';
type RGB = readonly [number, number, number];
const rooms: readonly [BiomeId, RGB, RGB][] = [
  ['MINES', [44, 44, 62], [154, 95, 55]],
  ['FLOODED', [34, 48, 65], [60, 125, 145]],
  ['FOUNDRY', [52, 39, 46], [164, 89, 52]],
  ['CORROSIVE', [34, 50, 48], [101, 141, 88]],
  ['FOUNDRY', [40, 50, 63], [95, 134, 147]],
  ['FROZEN_VAULT', [36, 49, 72], [100, 146, 176]],
  ['CRYSTAL_HALL', [46, 37, 65], [147, 106, 165]],
  ['MINES', [46, 40, 60], [151, 124, 78]],
];
const pack = (r: number, g: number, b: number) =>
  (0xff000000 | ((b | 0) << 16) | ((g | 0) << 8) | (r | 0)) >>> 0;
function tint(c: RGB, d: number) {
  return pack(c[0] + d, c[1] + d, c[2] + d);
}
function hash(x: number, y: number, s: number) {
  let n = Math.imul(x + 433, 16777619) ^ Math.imul(y + 173, 73856093) ^ s;
  n = Math.imul(n ^ (n >>> 13), 2246822519);
  return (n ^ (n >>> 17)) >>> 0;
}

/** All set dressing is pigment, never collision or chemistry. Control-room
 * ornaments sit chiefly in the wings; the process bay is kept low contrast. */
export function finishAtelier(w: GridWorld, id: number, setup: PuzzleSetup) {
  const [biome, wall, accent] = rooms[id - 1],
    W = w.width,
    H = w.height,
    bg = w.bgColorRGBA;
  const pad = (x: number, y: number, c: number) => {
    x = Math.round(x);
    y = Math.round(y);
    if (x >= 0 && x < W && y >= 0 && y < H) bg[y * W + x] = c;
  };
  const rect = (x: number, y: number, dx: number, dy: number, c: number) => {
    for (let j = Math.max(0, y | 0); j < Math.min(H, y + dy); j++)
      bg.fill(c, j * W + Math.max(0, x | 0), j * W + Math.min(W, (x + dx) | 0));
  };
  function line(ax: number, ay: number, bx: number, by: number, c: number) {
    const n = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1));
    for (let k = 0; k <= n; k++) pad(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, c);
  }
  function ellipse(x: number, y: number, rx: number, ry: number, c: number) {
    const n = Math.ceil(Math.max(rx, ry) * 6);
    for (let j = 0; j < n; j++) {
      const a = (j * 2 * Math.PI) / n;
      pad(x + rx * Math.cos(a), y + ry * Math.sin(a), c);
    }
  }
  const soot = tint(wall, -17),
    seam = tint(wall, -10),
    lip = tint(wall, 13),
    rim = tint(wall, 24),
    cu = pack(96, 76, 65),
    bolt = pack(146, 112, 78);
  const glass = pack(
    accent[0] * 0.58 + wall[0] * 0.42,
    accent[1] * 0.58 + wall[1] * 0.42,
    accent[2] * 0.58 + wall[2] * 0.42,
  );
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const cy = (y / 8) | 0,
        off = x + (cy & 1) * 9,
        h = hash((off / 18) | 0, cy, id);
      const center = (1 - Math.min(1, Math.abs(x - 240) / 170)) * 4;
      bg[y * W + x] = tint(
        wall,
        (h % 8) - 4 + center + (y % 8 === 0 || off % 18 === 0 ? -9 : y % 8 === 1 ? 2 : 0),
      );
    }
  // Upper mezzanine: pointed, leaded lancets and recessed arches at a slower rhythm than foreground machinery.
  for (let a = 0; a < 5; a++) {
    const x = 51 + a * 94,
      y = 25,
      h = 56;
    for (let dx = -34; dx <= 34; dx++) {
      const sy = y + Math.floor((Math.abs(dx) / 34) ** 1.45 * 27);
      rect(x + dx, sy, 1, h - (sy - y), seam);
      rect(x + dx, sy - 3, 1, 3, dx % 9 ? lip : soot);
    }
    for (let u = -8; u <= 8; u++)
      for (let v = 0; v < 27; v++)
        if (v >= Math.abs(u)) {
          const border = v === Math.abs(u) || Math.abs(u) === 8,
            bar = !u || v === 16;
          pad(
            x + u,
            y + 5 + v,
            border
              ? rim
              : bar
                ? seam
                : pack(66 + (26 - v) * 0.65, 84 + (26 - v) * 0.72, 101 + (26 - v) * 0.77),
          );
        }
    rect(x - 10, y + 32, 21, 2, lip);
    rect(x - 38, 50, 6, 190, seam);
    rect(x - 38, 51, 2, 188, lip);
    rect(x - 41, 48, 12, 3, rim);
    rect(x - 41, 238, 12, 4, lip);
  }
  // Rail and riveted dado distinguish the two accessible workbench planes.
  rect(13, 237, W - 26, 4, soot);
  rect(13, 236, W - 26, 1, lip);
  rect(13, 248, W - 26, 4, cu);
  for (let x = 25; x < W - 13; x += 16) {
    rect(x, 249, 2, 1, bolt);
    rect(x, 245, 1, 3, lip);
  }
  function pipe(x: number, y: number, h: number) {
    rect(x, y, 5, h, soot);
    rect(x + 1, y, 3, h, cu);
    for (let j = y + 3; j < y + h; j += 14) {
      rect(x - 1, j, 7, 2, lip);
      pad(x, j, bolt);
    }
  }
  function vessel(x: number, y: number, rx: number, ry: number) {
    for (let yy = -ry; yy <= ry; yy++) {
      const dx = Math.floor(rx * Math.sqrt(1 - (yy / ry) ** 2));
      rect(x - dx, y + yy, dx * 2 + 1, 1, soot);
      if (dx > 2) rect(x - dx + 2, y + yy, dx * 2 - 3, 1, yy > 2 ? glass : seam);
    }
    ellipse(x, y, rx, ry, lip);
    line(x - rx + 4, y - 5, x - rx + 4, y + 1, rim);
    rect(x - 4, y - ry - 7, 9, 8, cu);
    rect(x - 6, y - ry - 9, 13, 3, lip);
  }
  function machine(x: number, y: number, kind: number) {
    const c = tint(accent, -14);
    if (kind === 1) {
      // refinery: banded horizontal retort and its two manifold sight glasses
      for (const dx of [-11, 11]) {
        pipe(x + dx - 2, y - 36, 33);
        rect(x + dx - 3, y - 20, 7, 12, glass);
      }
      vessel(x, y + 9, 23, 17);
      for (const dx of [-11, 11]) rect(x + dx, y - 5, 3, 29, cu);
    } else if (kind === 2) {
      // induction gallery: copper coil around a ceramic spindle
      rect(x - 5, y - 33, 11, 65, lip);
      for (let k = -28; k <= 25; k += 6) {
        ellipse(x, y + k, 16, 3, c);
        line(x - 15, y + k + 1, x - 13, y + k + 4, cu);
      }
      rect(x - 18, y + 30, 37, 5, rim);
      pipe(x + 19, y - 23, 46);
    } else if (kind === 3) {
      // arched kiln and ferrous grate
      for (let u = -23; u <= 23; u++) {
        const top = y - 14 + Math.floor((u * u) / 38);
        rect(x + u, top, 1, y + 29 - top, soot);
        rect(x + u, top - 5, 1, 5, Math.abs(u) % 7 === 0 ? seam : cu);
      }
      for (let j = -15; j <= 15; j += 5) rect(x + j, y, 2, 26, cu);
      rect(x - 22, y + 25, 46, 3, c);
    } else if (kind === 4) {
      // pharmacist's cabinet of individually corked reagent bottles
      for (let k = 0; k < 2; k++) {
        for (let j = 0; j < 3; j++) {
          const xx = x - 16 + j * 16,
            yy = y - 10 + k * 27;
          vessel(xx, yy, 5 + (j & 1), 7);
          rect(xx - 2, yy - 12, 5, 3, bolt);
        }
        rect(x - 25, y + k * 27, 50, 3, cu);
      }
      rect(x - 27, y - 32, 3, 62, lip);
      rect(x + 25, y - 32, 3, 62, lip);
    } else if (kind === 5) {
      // compressor and riveted fan housing
      for (const r of [24, 21, 7]) ellipse(x, y, r, r, r === 21 ? seam : lip);
      for (let k = 0; k < 7; k++) {
        const a = k * 0.898;
        const xx = x + Math.cos(a) * 18,
          yy = y + Math.sin(a) * 18;
        for (let u = 0; u < 4; u++)
          line(
            x + Math.cos(a + 0.65) * 7,
            y + Math.sin(a + 0.65) * 7,
            xx + Math.cos(a + 1.57) * u,
            yy + Math.sin(a + 1.57) * u,
            glass,
          );
      }
      pipe(x + 26, y - 32, 50);
    } else if (kind === 6) {
      // insulated cold-store rack
      for (let j = -1; j <= 1; j++) {
        const xx = x + j * 14;
        rect(xx - 5, y - 23, 11, 51, soot);
        rect(xx - 3, y - 21, 7, 43, glass);
        line(xx - 2, y - 18, xx + 2, y - 9, rim);
        for (const yy of [y - 25, y - 6, y + 23]) rect(xx - 6, yy, 13, 3, cu);
      }
    } else if (kind === 7) {
      // faceted samples behind a mirror-frame
      for (let j = -1; j <= 1; j++) {
        const xx = x + j * 13,
          ht = 19 + (j === 0 ? 11 : 0);
        for (let i = 0; i < ht; i++)
          rect(
            xx - Math.min(6, i >> 1),
            y - ht + i,
            Math.min(6, i >> 1) * 2 + 1,
            1,
            i % 8 === 0 ? lip : glass,
          );
        line(xx, y - ht, xx + 2, y - 6, c);
        line(xx + 2, y - 6, xx - 3, y + 1, c);
      }
      rect(x - 25, y + 2, 50, 4, cu);
      ellipse(x, y - 9, 24, 32, lip);
    } else {
      // brass orrery with a tilted celestial track, axis and counterweights
      for (const r of [9, 18, 25]) ellipse(x, y, r, r, cu);
      ellipse(x, y, 28, 9, c);
      line(x - 23, y + 16, x + 23, y - 16, rim);
      for (const [a, b] of [
        [0, 0],
        [-20, 6],
        [12, -13],
      ]) {
        rect(x + a - 2, y + b - 2, 5, 5, c);
        pad(x + a - 1, y + b - 1, rim);
      }
      rect(x - 2, y + 25, 5, 7, cu);
    }
  }
  machine(56, 151, id);
  machine(423, 139, id === 8 ? 2 : id);
  for (const x of [28, 451]) {
    pipe(x, 65, 38);
    rect(x - 6, 101, 17, 3, cu);
    rect(x - 4, 104, 13, 4, soot);
    rect(x - 2, 105, 9, 2, glass);
  }
  // Projecting cast-iron feet visually ground the authored experiment solids without adding
  // a single collision pixel. Distinguish these darker supports from the usable front layer.
  for (let y = 48; y < H - 25; y++)
    for (let x = 82; x < W - 82; ) {
      const i = y * W + x,
        m = w.mat[i];
      if ((m !== STONE && m !== METAL) || w.mat[i + W] !== AIR) {
        x++;
        continue;
      }
      const start = x++;
      while (x < W - 80 && w.mat[y * W + x] === m && w.mat[(y + 1) * W + x] === AIR) x++;
      const len = x - start;
      if (len < 23) continue;
      for (let xx = start + 4; xx < x - 4; xx += 35) {
        const down = Math.min(13, 240 - y);
        if (down < 3) continue;
        line(xx, y + 1, xx, y + down, seam);
        line(xx + 12, y + 1, xx, y + down, lip);
        pad(xx + 1, y + down - 1, cu);
      }
    }
  paintDungeonMasonry(w, biome);
  for (let i = 0; i < w.size; i++) {
    const m = w.mat[i];
    if (m !== METAL && m !== GLASS && m !== CRYSTAL && m !== ICE) continue;
    const x = i % W,
      y = (i / W) | 0,
      top = y > 0 && w.mat[i - W] !== m,
      left = x > 0 && w.mat[i - 1] !== m;
    if (m === METAL)
      w.colorRGBA[i] = top
        ? pack(161, 173, 177)
        : left
          ? pack(115, 130, 139)
          : y % 6 === 0
            ? pack(72, 84, 97)
            : x % 15 === 2 && y % 6 === 2
              ? pack(162, 139, 97)
              : pack(102, 116, 128);
    else if (top || left)
      w.colorRGBA[i] =
        m === CRYSTAL ? pack(155, 174, 207) : m === ICE ? pack(156, 202, 216) : pack(113, 164, 168);
  }
  // Direction-neutral survey marks identify the sensor's real corners, without revealing a solution.
  for (const s of setup.sensors) {
    for (const [xx, yy, hx, hy] of [
      [s.x - 2, s.y - 2, 1, 1],
      [s.x + s.w + 1, s.y + s.h + 1, -1, -1],
    ]) {
      line(xx, yy, xx + 5 * hx, yy, bolt);
      line(xx, yy, xx, yy + 5 * hy, bolt);
    }
  }
}
