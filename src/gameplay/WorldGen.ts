import { reinforceDungeon } from './DungeonFoundations';
import { decorateDungeon, paintDungeonBackdrop, type DungeonFixture } from './DungeonDecor';
import { paintDungeonMasonry } from './DungeonMasonry';
import type { BiomeId } from './Biomes';
import { SimulationEngine } from '../core/SimulationEngine';
import {
  AIR,
  STONE,
  WATER,
  WOOD,
  OIL,
  LAVA,
  ACID,
  GUNPOWDER,
  METAL,
  OBSIDIAN,
  GLASS,
  W,
  H,
} from '../core/materials';

export type EnemyKind = import('./enemies/AbyssNativeEnemies').NativeKind
  | import('./enemies/BiomeInteractiveEnemies').InteractiveEnemyKind
  | 'OIL_SLIME' | 'FIRE_WISP' | 'STONE_TURRET' | 'POWDER_BEETLE' | 'MIST_DAMPENER'
  | 'MASON_GOLEM' | 'FROST_MOTH' | 'ACID_CARRIER'
  | 'ARC_DRONE' | 'GAS_STALKER' | 'ICE_CHARGER' | 'PRISM_TURRET' | 'CRYSTAL_SPIRIT';
export type EnemySpawn = { kind: EnemyKind; x: number; y: number; encounter?: number; elite?: boolean };
export type FloorLayout = {
  title: string;
  spawn: { x: number; y: number };
  exit: { x: number; y: number; width: number; height: number };
  enemies: EnemySpawn[];
  fixtures?: DungeonFixture[];
};

function random(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Skew each lattice cell into two equilateral triangles, blending its three gradient corners.
export function simplex(r: () => number) {
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  const f = (Math.sqrt(3) - 1) / 2,
    g = (3 - Math.sqrt(3)) / 6;
  const grad = [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  function corner(i: number, j: number, x: number, y: number) {
    const w = 0.5 - x * x - y * y;
    if (w <= 0) return 0;
    const v = grad[p[(i + p[j & 255]) & 255] & 7];
    return w ** 4 * (v[0] * x + v[1] * y);
  }
  return (x: number, y: number) => {
    const s = (x + y) * f,
      i = Math.floor(x + s),
      j = Math.floor(y + s),
      t = (i + j) * g,
      a = x - i + t,
      b = y - j + t,
      u = Number(a > b),
      v = 1 - u;
    return (
      70 *
      (corner(i, j, a, b) +
        corner(i + u, j + v, a - u + g, b - v + g) +
        corner(i + 1, j + 1, a - 1 + 2 * g, b - 1 + 2 * g))
    );
  };
}
const titles = ['坍塌矿道', '地下油库', '酸蚀废墟', '熔岩地核'];
const casts: EnemyKind[][] = [
  ['OIL_SLIME', 'POWDER_BEETLE'],
  ['FIRE_WISP', 'OIL_SLIME'],
  ['STONE_TURRET', 'POWDER_BEETLE'],
  ['FIRE_WISP', 'STONE_TURRET', 'OIL_SLIME', 'POWDER_BEETLE'],
];
export function generateFloor(sim: SimulationEngine, seed: string, floor: number): FloorLayout {
  if (!Number.isInteger(floor) || floor < 1 || floor > 4) throw RangeError('floor must be 1..4');
  sim.clear();
  const r = random(seed + '#' + floor),
    noise = simplex(r),
    flip = floor % 2 === 0;
  const X = (x: number) => (flip ? W - 1 - x : x);
  const cell = (x: number, y: number, m: number) => {
    if (x >= 0 && x < W && y >= 0 && y < H) sim.world.set(X(x), y, m);
  };
  const rect = (x: number, y: number, w: number, h: number, m: number) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) cell(i, j, m);
  };
  const rock = floor === 4 ? OBSIDIAN : STONE;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (
        x < 5 ||
        x >= W - 5 ||
        y < 4 ||
        y >= H - 5 ||
        noise(x / 62, y / 39) + 0.29 * noise(x / 19, y / 14) > 0.15
      )
        cell(x, y, rock);
    }
  // Hand-stamped galleries sit on seeded landings joined by a descending access drift.
  const levels = [45, ...[80, 113, 148, 181, 214].map((y) => y + Math.floor(r() * 13) - 6), 246];
  const centers = [26, 97, 166, 235, 304, 373, 451];
  const landing = 17;
  function bed(x: number) {
    let k = 0;
    while (k < 6 && x > centers[k] + landing) k++;
    if (k === 0 || x >= centers[k] - landing) return levels[k];
    const start = centers[k - 1] + landing,
      end = centers[k] - landing;
    return Math.floor(levels[k - 1] + ((levels[k] - levels[k - 1]) * (x - start)) / (end - start));
  }
  const tank = (x: number, y: number, w: number, h: number, m: number, wall = GLASS) => {
    rect(x, y, w, h, wall);
    rect(x + 2, y + 2, w - 4, h - 4, m);
  };
  // Ceiling-mounted cistern: the entire two-pixel bottom is a burnable plug.
  const hanging = (x: number, y: number, w: number, h: number, m: number) => {
    tank(x, y, w, h, m, STONE);
    rect(x + 2, y + h - 2, w - 4, 2, WOOD);
    rect(x, y - 3, 2, 3, METAL);
    rect(x + w - 2, y - 3, 2, 3, METAL);
  };
  // Linked powder locker and close-set oil casks on an elevated firing shelf.
  const trap = (x: number, y: number) => {
    rect(x, y, 25, 13, AIR);
    tank(x, y + 3, 9, 8, GUNPOWDER, WOOD);
    tank(x + 9, y, 8, 11, OIL, WOOD);
    tank(x + 17, y + 1, 8, 10, OIL, WOOD);
    rect(x, y + 11, 25, 2, WOOD);
  };
  // Real chasm, not a wood stripe painted over a stone floor.
  const bridge = (c: number, b: number, m: number) => {
    rect(c - 15, b, 31, 18, rock);
    rect(c - 13, b, 27, 15, AIR);
    rect(c - 13, b + 11, 27, 4, m);
    rect(c - 13, b + 2, 3, 13, WOOD);
    rect(c + 11, b + 2, 3, 13, WOOD);
    rect(c - 15, b, 31, 2, WOOD);
    if (m === ACID) {
      rect(c - 13, b + 10, 27, 6, GLASS);
      rect(c - 11, b + 10, 23, 4, ACID);
    }
  };
  for (let k = 1; k <= 5; k++) {
    const c = centers[k],
      b = levels[k],
      left = c - 22,
      top = b - 53;
    rect(left, top, 45, 54, AIR);
    if (floor === 1) {
      rect(left, top, 4, 52, STONE);
      rect(left + 3, top, 35, 3, WOOD);
      hanging(c - 12, top + 4, 20, 13, k === 4 ? OIL : WATER);
      if (k === 2) {
        rect(c - 16, top - 17, 30, 17, AIR);
        trap(c - 14, top - 16);
      }
    } else if (floor === 2) {
      rect(left, top + 1, 3, 45, WOOD);
      rect(left, top + 18, 43, 3, WOOD);
      if (k % 2) {
        hanging(c - 12, top + 2, 24, 15, OIL);
        rect(c - 19, top + 18, 39, 3, AIR);
      } else {
        tank(c - 16, top + 1, 29, 17, WATER);
        rect(c - 14, top + 3, 25, 5, OIL);
      }
      if (k === 2 || k === 4) {
        rect(c - 16, top - 17, 30, 17, AIR);
        trap(c - 14, top - 16);
      }
    } else if (floor === 3) {
      rect(left, top, 4, 52, METAL);
      rect(left, top, 43, 4, METAL);
      rect(c + 16, top, 3, 32, METAL);
      rect(left, top + 30, 42, 3, METAL);
      tank(c - 12, top + 4, 22, 18, ACID);
    } else {
      rect(left, top + 18, 15, 3, OBSIDIAN);
      rect(c + 4, top + 18, 18, 3, OBSIDIAN);
      tank(c - 16, b + 8, 35, 13, LAVA, OBSIDIAN);
      tank(c - 6, top + 1, 10, 24, LAVA, OBSIDIAN);
      cell(c - 2, top + 24, AIR);
      cell(c - 2, top + 23, AIR);
    }
  }
  // Last pass makes a continuous load-bearing surface and >=22 clear pixels of headroom;
  // no random stamp can seal a seed. Galleries above the belt remain open for exploration.
  for (let x = 6; x < W - 6; x++) {
    const y = bed(x),
      clear = floor === 3 ? 22 : 26;
    for (let j = y - clear; j < y; j++) cell(x, j, AIR);
    for (let j = y; j < y + 4; j++)
      cell(x, j, floor === 1 && x % 69 > 47 ? WOOD : floor === 3 && x % 69 < 30 ? METAL : rock);
  }
  for (let k = 1; k <= 5; k++) {
    if (floor === 1) bridge(centers[k], levels[k], k === 3 ? ACID : WATER);
    if (floor === 3 && k === 4) bridge(centers[k], levels[k], ACID);
  }
  if (floor === 4) {
    // A ledge-fed lava cascade empties into a continuous lower river, beneath the drift.
    rect(110, 219, 136, 32, OBSIDIAN);
    rect(113, 222, 130, 25, AIR);
    rect(113, 240, 130, 7, LAVA);
    rect(119, 225, 38, 3, OBSIDIAN);
    rect(119, 218, 3, 9, OBSIDIAN);
    rect(122, 221, 34, 4, LAVA);
    rect(156, 223, 3, 16, LAVA);
    rect(182, 229, 16, 3, OBSIDIAN);
    rect(206, 229, 19, 3, OBSIDIAN);
  }
  const enemies: EnemySpawn[] = [];
  const cast = casts[floor - 1],
    count = [5, 6, 6, 9][floor - 1];
  for (let i = 0; i < count; i++) {
    const q = Math.floor(97 + i * (325 / count) + r() * 12),
      x = X(q);
    enemies.push({
      kind: cast[i % cast.length],
      x: flip ? x - 5 : x,
      y: Math.min(bed(q - 6), bed(q)) - 12,
    });
  }
  sim.dirty.curr.rect(0, 0, W - 1, H - 1);
  sim.changed = true;
  const spawn = { x: flip ? X(26) - 5 : 26, y: levels[0] - 12 },
    exit = { x: flip ? X(467) : 435, y: levels[6] - 26, width: 33, height: 26 };
  const biome: BiomeId = (['MINES', 'MINES', 'CORROSIVE', 'FOUNDRY'] as const)[floor - 1],
    artSeed = seed + '|legacy|' + floor;
  const rooms = centers
    .slice(1, -1)
    .map((c, i) => ({
      x: Math.min(X(c - 34), X(c + 34)),
      y: Math.max(1, levels[i + 1] - 82),
      width: 69,
      height: 74,
    }));
  // Leave the continuous walking belt untouched; decorations belong in the alcoves, not the route.
  const protectedRoute = Array.from({ length: Math.ceil((W - 12) / 8) }, (_, k) => {
    const x = 6 + k * 8;
    return { x: Math.min(X(x), X(Math.min(W - 6, x + 7))), y: bed(x) - 14, width: 8, height: 21 };
  });
  paintDungeonBackdrop(sim.world, rooms, biome, artSeed);
  paintDungeonMasonry(sim.world, biome);
  const fixtures = decorateDungeon(sim.world, rooms, biome, {
    seed: artSeed,
    avoid: [spawn, exit, ...enemies, ...protectedRoute],
    backdropAlreadyPainted: true,
  });
  reinforceDungeon(sim.world, { spawn, exit });
  return { title: titles[floor - 1], spawn, exit, enemies, fixtures };
}

// Shared generation passes used by the three-storey tower and any authored room collection.
export { decorateDungeon, paintDungeonBackdrop, type DungeonFixture } from './DungeonDecor';
