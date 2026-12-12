import type { BiomeId } from './Biomes';

export const TILE_SIZE = 16, GRID_TILES_W = 100, GRID_TILES_H = 60;
export const SHELL_X = 2, SHELL_Y = 3, MACRO_COLS = 4, MACRO_ROWS = 3;
export const ROOM_TILES_W = 24, ROOM_TILES_H = 18;
export const N = 1, E = 2, S = 4, W = 8;

export type CellRole = 'start' | 'exit' | 'main' | 'branch' | 'secret' | 'filler';
export interface MacroCell {
  col: number; row: number; index: number; openMask: number; role: CellRole; reserved: boolean;
}
export interface LandmarkSlot { col: number; row: number; width: 2; height: 1 | 2 }
export interface MacroPlan {
  seed: string; cells: MacroCell[]; start: number; exit: number; secret: number; secretNeighbor: number;
  main: number[]; branch: number[]; landmark: LandmarkSlot;
}
export function tileOrigin(col: number, row: number) {
  return { x: SHELL_X + col * ROOM_TILES_W, y: SHELL_Y + row * ROOM_TILES_H };
}
export function macroRandom(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return () => {
    h = (Math.imul(1664525, h) + 1013904223) >>> 0;
    return h / 4294967296;
  };
}
function neighbours(a: number) {
  const x = a % 4, y = Math.floor(a / 4);
  return [y ? a - 4 : -1, x < 3 ? a + 1 : -1, y < 2 ? a + 4 : -1, x ? a - 1 : -1].filter(i => i >= 0);
}
function walk(path: number[], row: number, start: number, end: number) {
  for (let x = start; ; x += Math.sign(end - start)) {
    path.push(row * 4 + x);
    if (x === end) break;
  }
}
type Option = Pick<MacroPlan, 'main' | 'landmark' | 'secret' | 'secretNeighbor'> & { forks: number[][] };
const cache = new Map<number, Option[]>();
// Enumerate monotone row walks, then sample only legal joint reservations. This avoids biased retries
// or a landmark that seals the single connecting shaft when its internal boundaries disappear.
function options(height: 1 | 2) {
  const hit = cache.get(height);
  if (hit) return hit;
  const result: Option[] = [];
  for (const start of [0, 3]) for (let a = 0; a < 4; a++)
    for (let b = 0; b < 4; b++) for (let exit = 0; exit < 4; exit++) {
      if (a === start || a === b || b === exit) continue;
      const main: number[] = [];
      walk(main, 0, start, a); walk(main, 1, a, b); walk(main, 2, b, exit);
      for (let y = 0; y <= 3 - height; y++) for (let x = 0; x < 3; x++) {
        const ids = [y * 4 + x, y * 4 + x + 1];
        if (height === 2) ids.push(ids[0] + 4, ids[1] + 4);
        const ln = main.indexOf(ids[0]);
        if (ln === -1 || ids.some(q => !main.includes(q) || q === start || q === exit + 8)) continue;
        const order = ids.map(q => main.indexOf(q));
        if (Math.max(...order) - Math.min(...order) + 1 !== ids.length) continue;
        for (const near of main) for (const secret of neighbours(near)) {
          if (Math.abs(secret - near) !== 1 || main.includes(secret) || ids.includes(near)) continue;
          const forks: number[][] = [];
          for (const host of main) {
            if (ids.includes(host) || host === start || host === exit + 8) continue;
            for (const head of neighbours(host)) {
              if (main.includes(head) || head === secret) continue;
              forks.push([host, head]);
              for (const tail of neighbours(head))
                if (tail !== secret && !main.includes(tail)) forks.push([host, head, tail]);
            }
          }
          if (forks.length) result.push({ main, secret, secretNeighbor: near, forks,
            landmark: { col: x, row: y, width: 2, height } });
        }
      }
    }
  if (!result.length) throw new Error('无合法的地标、隐藏室与支线组合');
  cache.set(height, result);
  return result;
}
export function createMacroLayout(seed: string, biomeId: BiomeId, height?: 1 | 2): MacroPlan {
  const rnd = macroRandom(seed + '|' + biomeId), pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const o = pick(options(height ?? (biomeId === 'FOUNDRY' || biomeId === 'CORROSIVE' ? 2 : 1)));
  const main = o.main.slice(), path = pick(o.forks), branch = path.slice(1), l = o.landmark;
  const cells: MacroCell[] = Array.from({ length: 12 }, (_, i) => {
    const col = i % 4, row = Math.floor(i / 4);
    return { col, row, index: i, role: 'filler', openMask: 0,
      reserved: col >= l.col && col < l.col + 2 && row >= l.row && row < l.row + l.height };
  });
  const link = (a: number, b: number) => {
    const n = b - a;
    cells[a].openMask |= n === -4 ? N : n === 1 ? E : n === 4 ? S : W;
    cells[b].openMask |= n === -4 ? S : n === 1 ? W : n === 4 ? N : E;
  };
  for (let i = 0; i < main.length; i++) {
    cells[main[i]].role = i === 0 ? 'start' : i === main.length - 1 ? 'exit' : 'main';
    if (i) link(main[i - 1], main[i]);
  }
  branch.forEach((id, i) => { cells[id].role = 'branch'; link(path[i], id); });
  cells[o.secret].role = 'secret';
  // Connect ordinary side galleries, never secret walls, branch endpoints, or a landmark's closed side.
  let changed = true;
  while (changed) {
    changed = false;
    for (const cell of cells) {
      if (cell.role !== 'filler' || cell.openMask) continue;
      const viable = neighbours(cell.index).filter(i => cells[i].openMask && !cells[i].reserved &&
        cells[i].role !== 'branch');
      if (viable.length) { link(pick(viable), cell.index); changed = true; }
    }
  }
  return { seed, cells, main, branch, start: main[0], exit: main[main.length - 1],
    secret: o.secret, secretNeighbor: o.secretNeighbor, landmark: { ...l } };
}
