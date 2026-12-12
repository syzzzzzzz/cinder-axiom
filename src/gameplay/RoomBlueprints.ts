import type { BiomeId } from './Biomes';

/** Full hand-authored tile stamps; shared doorway chisels are applied after choosing orientation. */
export const ROOM_BLUEPRINTS = {
  FLOOD_RESERVOIR_A: [
    '########################',
    '#......................#',
    '#....C............C....#',
    '#......................#',
    '#..V................V..#',
    '#===................===#',
    '#......................#',
    '#.....============.....#',
    '#..........E...........#',
    '#......................#',
    '#==..................==#',
    '#......#........#......#',
    '#......#~~~~~~~~#......#',
    '#..X...#~~~~~~~~#...X..#',
    '#......#~~~~~~~~#......#',
    '#......#~~~~~~~~#......#',
    '#..E...#~~~~~~~~#...E..#',
    '##########BBBB##########',
  ],
  BACKDRAFT_TRAP_A: [
    '########################',
    '#......................#',
    '#...C..............C...#',
    '#......................#',
    '#====....======....====#',
    '#........E....E........#',
    '#......................#',
    '#......##########......#',
    '#......#tttttttt#......#',
    '#..====#t..K...t#====..#',
    '#......#t.E..L.t#......#',
    '#......#tttttttt#......#',
    '#......##########......#',
    '#......................#',
    '#......................#',
    '#..V................V..#',
    '#..X.......E........X..#',
    '########################',
  ],
  START_HALL: [
    '########################',
    '#......................#',
    '#...C..............C...#',
    '#......................#',
    '#.====............====.#',
    '#......................#',
    '#.......======.........#',
    '#......................#',
    '#................C.....#',
    '#.=====...........====.#',
    '#......................#',
    '#........====..........#',
    '#..................V...#',
    '#...........=======....#',
    '#............#...#.....#',
    '#............#...#.....#',
    '#....P.......#...#...X.#',
    '########################',
  ],
  EXIT_SANCTUM: [
    '########################',
    '#......................#',
    '#...C..............C...#',
    '#......................#',
    '#...===..........===...#',
    '#......................#',
    '#........======........#',
    '#......................#',
    '#......C........C......#',
    '#......................#',
    '#..====..........====..#',
    '#......................#',
    '#......##......##......#',
    '#......##......##......#',
    '#......##..P...##......#',
    '#......##########......#',
    '#..E...##......##...E..#',
    '########################',
  ],
  COMBAT_GALLERY_A: [
    '########################',
    '#......................#',
    '#....C..........C......#',
    '#......................#',
    '#.======.......=====...#',
    '#......................#',
    '#..........C......X....#',
    '#.........====...=====.#',
    '#......................#',
    '#..E........X..........#',
    '#.======..====.........#',
    '#......................#',
    '#...............E......#',
    '#..............======..#',
    '#......==..............#',
    '#....X....#....#.......#',
    '#..E......#oooo#....X..#',
    '########################',
  ],
  COMBAT_GALLERY_B: [
    '########################',
    '#......................#',
    '#.......C...........C..#',
    '#......................#',
    '#.C......=====.........#',
    '#.................E....#',
    '#..............=======.#',
    '#......................#',
    '#...X.....E............#',
    '#.====..======.........#',
    '#..................C...#',
    '#......................#',
    '#...............X......#',
    '#...===.......======...#',
    '#......................#',
    '#.....#.....#..........#',
    '#..X..#ttttt#...E....X.#',
    '########################',
  ],
  FLOOD_RESERVOIR_B: [
    '########################',
    '#......................#',
    '#.....C..........C.....#',
    '#......................#',
    '#.V..................V.#',
    '#.====............====.#',
    '#......................#',
    '#......==========......#',
    '#......................#',
    '#....E............E....#',
    '#.======........======.#',
    '#...#....#....#....#...#',
    '#...#~~~~#....#~~~~#...#',
    '#...#~~~~#....#~~~~#...#',
    '#...#~~~~#....#~~~~#...#',
    '#...#~~~~#....#~~~~#...#',
    '#...#~~~~#....#~~~~#...#',
    '######BB########BB######',
  ],
  VERTICAL_SHAFT_A: [
    '########################',
    '#......................#',
    '#...C............C.....#',
    '#.======...............#',
    '#...............E......#',
    '#.............=======..#',
    '#...V..................#',
    '#.======...............#',
    '#.........====.........#',
    '#.................C....#',
    '#..............E.......#',
    '#.............=======..#',
    '#..E...................#',
    '#=======...............#',
    '#...........==.........#',
    '#..................V...#',
    '#..X...............X...#',
    '########################',
  ],
  VERTICAL_SHAFT_B: [
    '########################',
    '#......................#',
    '#....C............C....#',
    '#.............========.#',
    '#....E.................#',
    '#.======...............#',
    '#................V.....#',
    '#...............======.#',
    '#.........===..........#',
    '#....C.................#',
    '#....X.................#',
    '#.======...............#',
    '#................E.....#',
    '#..............=======.#',
    '#.........==...........#',
    '#...V..................#',
    '#..X..............X....#',
    '########################',
  ],
  PRISM_CORRIDOR: [
    '########################',
    '#......................#',
    '#...C............C.....#',
    '#.......pp........pc...#',
    '#.......cp........cp...#',
    '#.......p..........p...#',
    '#..====......====......#',
    '#......................#',
    '#..........C........C..#',
    '#...............X......#',
    '#.............======...#',
    '#....p.................#',
    '#...pp.................#',
    '#...cp...........p.....#',
    '#...pc..........pp.....#',
    '#...##.....==...cp.....#',
    '#.E.##..X.......##...E.#',
    '########################',
  ],
  SECRET_VAULT: [
    '########################',
    '#......................#',
    '#....C............C....#',
    '#......................#',
    '#..cc..............cc..#',
    '#..cc..............cc..#',
    '#..====..........====..#',
    '#......................#',
    '#........C....C........#',
    '#......................#',
    '#......===....===......#',
    '#......................#',
    '#...K.............X....#',
    '#..====..........====..#',
    '#..........L...........#',
    '#........######........#',
    '#...X....##..##....K...#',
    '########################',
  ],
} as const;
export type RoomBlueprintId = keyof typeof ROOM_BLUEPRINTS;
export type BlueprintCell = {
  row: number; col: number; index: number;
  role: 'start' | 'exit' | 'main' | 'branch' | 'secret' | 'filler';
  openMask: number;
};
export const BLUEPRINT_GLYPHS = '#=.~oalintecpBCVKXELP';
const glyphs = new Set(BLUEPRINT_GLYPHS);
export function assertRoomBlueprint(name: string, rows: readonly string[]) {
  if (rows.length !== 18) throw new Error(name + ': expected exactly 18 rows');
  rows.forEach((line, y) => {
    if (line.length !== 24) throw new Error(name + ': row ' + y + ' must contain 24 tiles');
    for (const ch of line) if (!glyphs.has(ch)) throw new Error(name + ': invalid glyph ' + ch + ' at row ' + y);
  });
}
for (const [id, rows] of Object.entries(ROOM_BLUEPRINTS)) assertRoomBlueprint(id, rows);

export function mirrorOpenMask(mask: number) {
  return (mask & 5) | ((mask & 2) << 2) | ((mask & 8) >> 2);
}
const mirroredRows = Object.fromEntries(Object.entries(ROOM_BLUEPRINTS).map(([id, rows]) =>
  [id, rows.map(row => Array.from(row).reverse().join(''))],
)) as Record<RoomBlueprintId, string[]>;
const galleries: readonly RoomBlueprintId[] = ['COMBAT_GALLERY_A', 'COMBAT_GALLERY_B'];
const reservoirs: readonly RoomBlueprintId[] = ['FLOOD_RESERVOIR_A', 'FLOOD_RESERVOIR_B'];
const ecology: Record<BiomeId, readonly RoomBlueprintId[]> = {
  MINES: [...galleries, 'BACKDRAFT_TRAP_A', 'FLOOD_RESERVOIR_A'],
  FLOODED: [...reservoirs, ...reservoirs, ...galleries],
  FROZEN_VAULT: [...reservoirs, ...reservoirs, 'COMBAT_GALLERY_B'],
  CORROSIVE: ['FLOOD_RESERVOIR_B', 'FLOOD_RESERVOIR_B', ...galleries],
  FOUNDRY: ['BACKDRAFT_TRAP_A', 'BACKDRAFT_TRAP_A', 'FLOOD_RESERVOIR_B', ...galleries],
  CRYSTAL_HALL: ['PRISM_CORRIDOR', 'PRISM_CORRIDOR', 'PRISM_CORRIDOR', ...galleries],
};
const N = 1, S = 4;
export interface SelectedBlueprint {
  id: RoomBlueprintId;
  rows: readonly string[];
  mirrored: boolean;
  openMask: number;
}
export function selectRoomBlueprint(cell: BlueprintCell, biome: BiomeId, entropy: number): SelectedBlueprint {
  let h = (entropy >>> 0) ^ Math.imul(cell.index + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = (h ^ (h >>> 15)) >>> 0;
  let id: RoomBlueprintId;
  if (cell.role === 'start') id = 'START_HALL';
  else if (cell.role === 'exit') id = 'EXIT_SANCTUM';
  else if (cell.role === 'secret') id = 'SECRET_VAULT';
  else if (cell.openMask & (N | S)) id = h & 1 ? 'VERTICAL_SHAFT_A' : 'VERTICAL_SHAFT_B';
  else {
    const choices = ecology[biome].filter(i => cell.row < 2 || !reservoirs.includes(i));
    id = choices[h % choices.length];
  }
  // Side rooms are entered through the authored west face; mirror east-only stubs
  // so the near stanchion and loot alcove face the actual entrance instead.
  const lateral = cell.openMask & 10;
  const mirrored = id !== 'START_HALL' && (lateral === 2 || (lateral !== 8 && !!(h & 0x100)));
  // Select authored orientation using the canonical interface mask; E and W flip with the art.
  const authoredMask = mirrored ? mirrorOpenMask(cell.openMask) : cell.openMask;
  const supported = id === 'SECRET_VAULT' ? 0
    : id.startsWith('VERTICAL_SHAFT') || id === 'START_HALL' || id === 'EXIT_SANCTUM' ? 15 : 10;
  if ((authoredMask & ~supported) !== 0) throw new Error(id + ': incompatible door mask ' + authoredMask);
  const openMask = mirrored ? mirrorOpenMask(authoredMask) : authoredMask;
  return { id, rows: mirrored ? mirroredRows[id] : ROOM_BLUEPRINTS[id], mirrored, openMask };
}
