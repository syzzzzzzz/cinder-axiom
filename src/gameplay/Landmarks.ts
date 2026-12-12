import type { BiomeId } from './Biomes';
import { type MacroPlan, tileOrigin, TILE_SIZE } from './MacroLayout';

export const LANDMARK_IDS = ['ANCIENT_AQUEDUCT', 'DISTILLATION_TOWER', 'CRYO_VAULT', 'PRISM_SANCTUM'] as const;
export type LandmarkId = (typeof LANDMARK_IDS)[number];
export const LANDMARK_BIOMES: Record<LandmarkId, BiomeId> = {
  ANCIENT_AQUEDUCT: 'FLOODED', DISTILLATION_TOWER: 'FOUNDRY', CRYO_VAULT: 'FROZEN_VAULT',
  PRISM_SANCTUM: 'CRYSTAL_HALL',
};
export const LANDMARK_BLUEPRINTS: Record<LandmarkId, readonly string[]> = {
  ANCIENT_AQUEDUCT: [
    '################################################',
    '#..............................................#',
    '#===........................................===#',
    '#...#......................................#...#',
    '#...#............C.........................#...#',
    '#..=#~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~#=..#',
    '#...#~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~#...#',
    '#...#~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~#...#',
    '#===#~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~#===#',
    '#...###ggg############ggg#############ggg###...#',
    '#...###.......###............###.........###...#',
    '#..==#.........#..............#.V.........#==..#',
    '#..............................................#',
    '#..............................................#',
    '#===........................................===#',
    '#......E....#........E......#......#...E.......#',
    '#..mmmmmmm..#....mmmmmmmmm..#......#.mmmmmmm...#',
    '################################################',
  ],
  DISTILLATION_TOWER: [
    '################################################',
    '#..............................................#',
    '#===............cccccccccccccccc............===#',
    '#...............c..............c...............#',
    '#..======.......c..............c.======........#',
    '#..===..........c..............c..........===..#',
    '#...............caaaaaaaaaaaaaac...............#',
    '#........======.caaaaaaaaaaaaaac.......======..#',
    '#===..........V.caaaaaaaaaaaaaac............===#',
    '#...............caaaaaaaaaaaaaac...............#',
    '#..======.......caaaaaaaaaaaaaac.======........#',
    '#..===..........caaaaaaaaaaaaaac..........===..#',
    '#...............cccccccccccccccc.V.............#',
    '#.....E..======.c..............c.......======..#',
    '#===............c..............c............===#',
    '#...............c..............c...............#',
    '#..======.......ceeeeeeeeeeeeeec.======.E......#',
    '#..===..........ceeeeeeeeeeeeeec..........===..#',
    '#...............ceeeeeeeeeeeeeec...............#',
    '#........======.ceeeeeeeeeeeeeec.......======..#',
    '#===............ceeeeeeeeeeeeeec............===#',
    '#.............V.ceeeeeeeeeeeeeec...............#',
    '#..======.......cccccccccccccccc.======........#',
    '#..===..........c..............c..........===..#',
    '#...............c..............c...............#',
    '#........======.c..............c.......======..#',
    '#===............cttttttttttttttc............===#',
    '#...............cttttttttttttttc.V.............#',
    '#..======.......cttttttttttttttc.======........#',
    '#..===..........cttttttttttttttc..........===..#',
    '#...............cttttttttttttttc...............#',
    '#.......E======.cttttttttttttttc......E======..#',
    '#===............cttttttttttttttc............===#',
    '#...............cccccccccccccccc...............#',
    '#..............................................#',
    '################################################',
  ],
  CRYO_VAULT: [
    '################################################',
    '#..............................................#',
    '#===..........iiiiiiiiiiiiiiiiiiii..........===#',
    '#.........iiiinnnnnnnnniioooooooooiiii.........#',
    '#......iiinnnnnnnnnnnnniioooooooooooooiii......#',
    '#..=iiinnnnnnnnnnnnnnnniiooooooooooooooooiii=..#',
    '#...innnnnnnnnnnnnnnnnniiooooooooooooooooooi...#',
    '#...innnnnnnnnnnnnnnnnniiooooooooooooooooooi...#',
    '#===innnnnnnnnnnnnnnnnniiooooooooooooooooooi===#',
    '#...iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii...#',
    '#.................C.....C.....C................#',
    '#..===....................................===..#',
    '#..............................................#',
    '#........E............................E........#',
    '#===...iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii...===#',
    '#......ii.............i................ii......#',
    '#..............................................#',
    '################################################',
  ],
  PRISM_SANCTUM: [
    '################################################',
    '#.................#############................#',
    '#===.......#######.............#######......===#',
    '#...#######...#...............#.......######...#',
    '#.....................#........................#',
    '#..===#...........C.........C.........#...===..#',
    '#..............................................#',
    '#..............................................#',
    '#===........................................===#',
    '#..............p...............p...............#',
    '#..............p.......p.......p...............#',
    '#..===.p.......p.......p.......p.......p..===..#',
    '#......p.......p.......p.......p.......p.#####.#',
    '#......p.......p.......p.......p.......p.#ooo#.#',
    '#===...p.......p.......p.......p.......p.#ooo#=#',
    '#......pp....E.pp......pp..E...pp......pp#####.#',
    '#..............................................#',
    '################################################',
  ],
};

export interface PlacedLandmark {
  id: string; x: number; y: number; width: number; height: number; ambientScale: number;
}
export const landmarkForBiome = (b: BiomeId): LandmarkId => b === 'FROZEN_VAULT' ? 'CRYO_VAULT' :
  b === 'CRYSTAL_HALL' ? 'PRISM_SANCTUM' : b === 'FOUNDRY' || b === 'CORROSIVE' ? 'DISTILLATION_TOWER' :
    'ANCIENT_AQUEDUCT';

export function embedLandmark(tiles: string[][], plan: MacroPlan, id: LandmarkId): PlacedLandmark {
  const l = plan.landmark, origin = tileOrigin(l.col, l.row), rows = LANDMARK_BLUEPRINTS[id], h = rows.length;
  if (h !== l.height * 18 || rows.some(r => r.length !== 48)) throw Error('地标与预留槽尺寸不匹配');
  const put = (x: number, y: number, ch: string) => { tiles[origin.y + y][origin.x + x] = ch; };
  rows.forEach((line, y) => [...line].forEach((ch, x) => put(x, y, ch)));
  for (const c of plan.cells.filter(c => c.reserved)) {
    const ox = (c.col - l.col) * 24, oy = (c.row - l.row) * 18;
    for (const [mask, x] of [[8,0],[2,47]]) {
      if (!(c.openMask & mask) || (mask === 8) !== (ox === 0)) continue;
      for (let j = 13; j <= 16; j++) put(x, oy + j, '.');
    }
    for (const [mask,y] of [[1,0],[4,h-1]]) {
      if (!(c.openMask & mask) || (mask === 1 ? oy !== 0 : oy !== h-18)) continue;
      // A dry shaft through upper reservoirs is a real lined bypass: do not punch a hole in their contents.
      // The tower body (x16..31) is never touched; side galleries retain their helix platforms.
      const first = mask === 1 ? 0 : 13 + oy, last = mask === 1 ? Math.min(16, h - 2) : h - 1;
      for (let j = first; j <= last; j++) {
        for (const xx of [ox + 9, ox + 14]) {
          if ('~noeat'.includes(tiles[origin.y+j][origin.x+xx])) put(xx,j,id === 'CRYO_VAULT' ? 'i' : '#');
        }
        for (let x = ox+10; x <= ox+13; x++) {
          const board = j % 3 === 2 && (x < ox+12) === ((Math.floor(j/3) % 2) === 0);
          put(x,j, board ? '=' : '.');
        }
      }

    }
  }
  return { id, x: origin.x*TILE_SIZE, y: origin.y*TILE_SIZE, width: 768, height: h*TILE_SIZE,
    ambientScale: id === 'PRISM_SANCTUM' ? 0.12 : 1 };
}
