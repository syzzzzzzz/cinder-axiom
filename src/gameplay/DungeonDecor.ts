import type { GridWorld } from '../core/GridWorld';
import { AIR, STONE, WOOD, GLASS, OIL, WATER, ICE, CRYSTAL, OBSIDIAN } from '../core/materials';
import type { BiomeId } from './Biomes';
import { paintDungeonBackdrop, digest, hash, brushes, ink, type Rect } from './DungeonBackdrop';
import { DungeonDecorationBudget } from './DungeonDecorationBudget';
import { FIXTURE_STYLES } from './BiomeFixtureStyles';
export { paintDungeonBackdrop };
type Place = { x: number; y: number; width?: number; height?: number };
export type DungeonFixture = {
  x: number;
  y: number;
  anchorX: number;
  anchorY: number;
  material: number;
  phase: number;
  biome?: BiomeId;
  kind: 'torch' | 'brazier' | 'canopy' | 'waylight';
  altar?: boolean;
  branch?: boolean;
};
type Options = {
  seed?: string;
  surge?: boolean;
  avoid?: readonly Place[];
  backdropAlreadyPainted?: boolean;
};
export function decorateDungeon(
  w: GridWorld,
  rooms: readonly Rect[],
  biome: BiomeId,
  opt: Options = {},
): DungeonFixture[] {
  if (!opt.backdropAlreadyPainted) paintDungeonBackdrop(w, rooms, biome, opt.seed);
  const seed = digest(opt.seed || ''),
    { rect, line, p } = brushes(w),
    fixtures: DungeonFixture[] = [], budget = new DungeonDecorationBudget();
  const style=FIXTURE_STYLES[biome];
  const at = (x: number, y: number) => w.mat[y * w.width + x],
    avoids = opt.avoid || [];
  const clear = (x: number, y: number, ww: number, hh: number) => {
    if (x < 0 || y < 0 || x + ww > w.width || y + hh > w.height) return false;
    if (
      avoids.some(
        (q) =>
          x < q.x + (q.width ?? 1) + 7 &&
          x + ww > q.x - 7 &&
          y < q.y + (q.height ?? 1) + 7 &&
          y + hh > q.y - 7,
      )
    )
      return false;
    for (let yy = y; yy < y + hh; yy++)
      for (let xx = x; xx < x + ww; xx++) if (at(xx, yy) !== AIR) return false;
    return true;
  };
  const cell = (x: number, y: number, m: number, c?: number) => {
    w.set(x, y, m);
    if (c !== undefined) w.colorRGBA[y * w.width + x] = c;
  };
  for (const room of rooms) {
    const { x: l, y: t, width: rw, height: rh } = room,
      rr = l + rw,
      b = t + rh,
      q = hash(l, t, seed),
      num = Math.max(1, Math.round(rw / 95)),
      pitch = rw / num;
    function fixture(x: number, y: number, kind: DungeonFixture['kind'], k: number) {
      if (!clear(x - 4, y - 5, 9, 9)) return false;
      // A single wall torch is navigation lighting, not a repeated furnishing group.
      if (!budget.claim('fixture-' + kind, x, y, kind === 'torch' ? 28 : 14, kind === 'torch' ? 78 : 192)) return false;
      const metal = ink(style.housing),
        edge = ink(style.rim),
        shadow = ink([55, 49, 60]),
        anchorY = y + 1;
      if (kind === 'brazier') {
        // Two forked chains join just above the basket, not the flame cell.
        const yy = Math.max(t + 12, y - 43);
        for (let j = yy; j < y - 9; j += 3) {
          p(x - (j % 2), j, edge);
          rect(x, j + 1, 1, 2, shadow);
        }
        line(x, y - 10, x - 4, y, metal);
        line(x, y - 10, x + 4, y, metal);
      } else {
        rect(x - 6, y - 2, 3, 10, shadow);
        rect(x - 6, y - 2, 3, 2, metal);
        line(x - 5, y + 6, x + 1, y + 2, edge);
        line(x - 4, y + 6, x + 1, y + 3, metal);
      }
      for (let dx = -3; dx <= 3; dx++) {
        cell(x + dx, anchorY, GLASS, dx % 2 === 0 ? edge : metal);
        if (Math.abs(dx) < 3) cell(x + dx, anchorY + 1, GLASS, metal);
        if (Math.abs(dx) < 2) cell(x + dx, anchorY + 2, GLASS, shadow);
      }
      fixtures.push({ x, y, anchorX: x, anchorY, material: GLASS, phase: hash(x, k, q) % 360, kind, biome });
      return true;
    }
    for (let k = 0; k < num; k++) {
      const roll = hash(k, t, q);
      const x = l + Math.round(pitch * (k + 0.5)) + (roll % 23) - 11;
      const kind = roll % 3 === 0 ? 'brazier' : 'torch';
      // One rhythm near the overhead catwalks; the second row actually lights the traversable deck.
      for (const nominal of rh < 125 ? [t + 23] : [t + 72 + (k % 2) * 16, b - 31 - (k % 2) * 9]) {
        let ok = false;
        for (const dx of [0, -5, 5, -10, 10, -22, 22]) {
          for (const dy of [0, 7, -7, 16, -16]) {
            const xx = x + dx, yy = nominal + dy;
            if (fixture(xx, yy, kind, k) || kind === 'brazier' && fixture(xx, yy, 'torch', k)) {
              ok = true;
              break;
            }
          }
          if (ok) break;
        }
      }
    }
    function ground(x: number, y: number, ww: number) {
      for (let j = 0; j < ww; j++) {
        const m = at(x + j, y);
        if (m !== STONE && m !== WOOD && m !== OBSIDIAN && m !== ICE && m !== CRYSTAL) return false;
      }
      return true;
    }
    function crate(x: number, y: number) {
      if (!clear(x, y - 8, 8, 8) || !ground(x, y, 8)) return false;
      for (let j = 0; j < 8; j++)
        for (let u = 0; u < 8; u++) {
          const edge = u === 0 || j === 7 ? 0 : u === 7 || !j ? 2 : j === u || j + u === 7 ? 3 : 1;
          cell(
            x + u,
            y - 8 + j,
            WOOD,
            [ink([72, 48, 44]), ink([121, 76, 50]), ink([159, 111, 70]), ink([188, 132, 78])][edge],
          );
        }
      return true;
    }
    function cask(x: number, y: number) {
      if (!clear(x, y - 10, 9, 10) || !ground(x, y, 9)) return false;
      for (let j = 0; j < 10; j++)
        for (let u = 0; u < 9; u++) {
          if ((!j || j === 9) && (u === 0 || u === 8)) continue;
          if (j > 1 && j < 8 && u > 1 && u < 7) cell(x + u, y - 10 + j, OIL);
          else
            cell(
              x + u,
              y - 10 + j,
              WOOD,
              j === 2 || j === 7 ? ink([98, 81, 77]) : ink([129, 66 + (u % 3) * 4, 49]),
            );
        }
      return true;
    }
    function table(x: number, y: number) {
      if (!clear(x, y - 9, 15, 9) || !ground(x, y, 15)) return false;
      for (let u = 0; u < 15; u++)
        for (let j = 0; j < 6; j++)
          if (j < 2 || u === 1 || u === 12)
            cell(x + u, y - 6 + j, WOOD, j === 0 ? ink([167, 114, 70]) : ink([104, 69, 52]));
      for (let u = 0; u < 3; u++)
        for (let j = 0; j < 3; j++)
          cell(
            x + 8 + u,
            y - 9 + j,
            GLASS,
            u === 1 && j === 1 ? ink([210, 151, 69]) : ink([111, 94, 79]),
          );
      w.lightMetaRGBA[(y - 8) * w.width + x + 9] = 0x1424436a;
      return true;
    }
    function fungi(x: number, y: number) {
      if (!clear(x, y - 5, 6, 5) || !ground(x, y, 6)) return false;
      const cap =
        biome === 'CRYSTAL_HALL' || biome === 'FROZEN_VAULT'
          ? ink([126, 131, 211])
          : ink([95, 184, 161]);
      for (const [u, h] of [
        [1, 3],
        [4, 5],
      ]) {
        for (let v = 1; v < h; v++) cell(x + u, y - v, WOOD, ink([86, 117, 123]));
        for (let j = -1; j <= 1; j++) {
          cell(x + u + j, y - h + (j === 1 ? 1 : 0), WOOD, cap);
          w.lightMetaRGBA[(y - h + (j === 1 ? 1 : 0)) * w.width + x + u + j] = 0xfa312716;
        }
      }
      return true;
    }
    function puddle(x: number, y: number) {
      const ww = 12 + (hash(x, y, q) % 6),
        hh = 2 + (hash(y, x, q) % 3);
      if (
        !clear(x - 1, y - 1, ww + 2, 1) ||
        !ground(x - 1, y, ww + 2) ||
        avoids.some((a) => Math.abs(a.x - x) < (a.width || 1) + 24 && Math.abs(a.y - y) < 20)
      )
        return false;
      // Shallow recess is carved only from an intact solid bed, never through a pressure gate.
      for (let j = 0; j <= hh; j++)
        for (let u = -1; u <= ww; u++) if (at(x + u, y + j) !== STONE) return false;
      for (let j = 0; j < hh; j++)
        for (let u = j; u < ww - j; u++)
          cell(x + u, y + j, opt.surge || biome === 'FOUNDRY' ? OIL : WATER);
      return true;
    }
    const props = [crate, cask, table, fungi, puddle];
    function prop(kind: number, x: number, y: number) {
      const name = 'prop-' + kind;
      if (!budget.allows(name, x, y, 5) || !props[kind](x, y)) return false;
      budget.add(name, x, y);
      return true;
    }
    for (let k = 0; k < (rw > 270 ? 4 : 2); k++) {
      const roll = hash(k, b, q), type = roll % props.length;
      const offset = Math.round(rw * (0.14 + ((roll >>> 8) % 72) / 100));
      for (let j = 0; j < 34; j++) {
        const x = l + offset + (j % 2 ? -1 : 1) * Math.ceil(j / 2);
        if (x >= l + 8 && x <= rr - 18 && prop(type, x, b)) break;
      }
    }
    if (w.width > 800 && l < 40 && t < 60 && biome === 'FLOODED') {
      for (let x = l + 66; x < l + 80; x++) if (prop(4, x, t + 72)) break;
    }
    for (let k = 0; k < 2; k++) {
      const roll = hash(l + k, t, q);
      const a = l + Math.round(rw * (0.15 + (roll % 65) / 100));
      const yy = t + 64 + ((roll >>> 9) % 50), kind = (roll >>> 17) % 4;
      for (let y = yy; y < yy + 12; y++) {
        let ok = false;
        for (let x = a; x < Math.min(a + 30, rr - 15); x++) {
          if (prop(kind, x, y)) {
            ok = true;
            break;
          }
        }
        if (ok) break;
      }
    }
  }
  return fixtures;
}
