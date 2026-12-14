import { reinforceDungeon } from './DungeonFoundations';
import { paintLandmarkBackdrop } from './LandmarkBackdrop';
import type { ContraptionMark } from './Contraptions';
import type { LandmarkId } from './Landmarks';
import type { SimulationEngine } from '../core/SimulationEngine';
import * as M from '../core/materials';
import { BIOMES, type BiomeId } from './Biomes';
import { type MacroPlan } from './MacroLayout';
import { compileMacroTiles, pix, tx, ty } from './MacroTiles';
import { digest, hash } from './DungeonBackdrop';
import { decorateDungeon, paintDungeonBackdrop } from './DungeonDecor';
import { paintDungeonMasonry } from './DungeonMasonry';
import { registerOneWayPlatforms } from './Player';
import { enemyStats } from './EnemyBody';
import { buildSpawnRunway } from './DungeonLandings';
import { groundExit } from './TerminalWalk';
import type { TowerLayout } from './TowerGen';

type Point = { x: number; y: number };
export interface MacroDraft extends TowerLayout {
  macro: MacroPlan;
  secret: Point;
  secretWall: Point & { side: -1 | 1; width: number; height: number };
  breaches: TowerLayout['weakPoints'];
  entities: ContraptionMark[];
  blueprintIds: string[];
}
const palette: Record<string, number> = {
  '#': M.STONE, '=': M.WOOD, '~': M.WATER, o: M.OIL, a: M.ACID, l: M.LAVA, i: M.ICE,
  n: M.CRYO_GEL, t: M.STICKY_TAR, e: M.ETHER, c: M.CRYSTAL, p: M.PRISM_CRYSTAL, m: M.METAL,
};
export function stampMacroTower(sim: SimulationEngine, plan: MacroPlan, depth: number, biome: BiomeId,
  mutatorIds: readonly string[] = [], withArt = true, landmarkId?: LandmarkId): MacroDraft {
  sim.resize(1600, 960);
  const w = sim.world, B = BIOMES[biome];
  const { tiles, plugs, secretWall, blueprintIds, landmark } = compileMacroTiles(plan, biome, landmarkId);
  const seed = digest(plan.seed), surge = mutatorIds.includes('CRUDE_SURGE');
  const gate = biome === 'FROZEN_VAULT' ? M.ICE : biome === 'CRYSTAL_HALL' ? M.CRYSTAL : M.WOOD;
  const breaches = plugs.map(p => ({ ...p, material: gate, height: 4 }));
  const out: MacroDraft = {
    landmark, macro: plan, biomeId: biome, title: B.name, depth, blueprintIds, entities: [], rooms: [],
    fixtures: [], enemies: [], chests: [], pools: [], weakPoints: breaches, breaches, oneWayPlatforms: [],
    metalNodes: [], dripNodes: [], secretWall, secret: { x: 0, y: 0 }, spawn: { x: 0, y: 0 },
    exit: { x: 0, y: 0, width: 16, height: 16 }, testSpot: { x: 0, y: 0, aimX: 0, aimY: 0 },
  };
  const rect = (x: number, y: number, width: number, height: number, mat: number) => {
    for (let row = y; row < y + height; row++) for (let col = x; col < x + width; col++) w.set(col, row, mat);
  };
  rect(0, 0, 1600, 48, M.OBSIDIAN); rect(0, 912, 1600, 48, M.OBSIDIAN);
  rect(0, 48, 32, 864, M.OBSIDIAN); rect(1568, 48, 32, 864, M.OBSIDIAN);
  w.lockOuterShell(32, 48);
  const end = plan.branch[plan.branch.length - 1];
  for (const c of plan.cells) {
    const ox = tx(c.col), oy = ty(c.row);
    out.rooms.push({ x: pix(ox + 1), y: pix(oy + 1), width: pix(22), height: pix(16) });
    let branchChest: Point | undefined;
    for (let row = 0; row < 18; row++) for (let col = 0; col < 24; col++) {
      const x = pix(ox + col), y = pix(oy + row), key = tiles[oy + row][ox + col];
      const q = hash(x, y, seed), point = { x: x + 7, y: y + 8 };
      let m = palette[key];
      if (key === '~' && (!landmark || !c.reserved) && blueprintIds[c.index] === 'FLOOD_RESERVOIR_B') {
        m = biome === 'FROZEN_VAULT' ? M.CRYO_GEL : biome === 'CORROSIVE' ? M.ACID : B.waters[0];
      }
      if (m === M.WATER && surge) m = M.OIL;
      if (key === '=') {
        rect(x, y + 12, 16, 4, M.WOOD);
        out.oneWayPlatforms.push({ x, y: y + 12, width: 16, height: 4 });
      } else if (key === 'g') {
        rect(x, y, 16, 4, M.WOOD);
        if (tiles[oy + row][ox + col - 1] !== 'g') breaches.push({ x,y,width:48,height:4,material:M.WOOD });
      } else if (key === 'B') rect(x, y, 16, 4, gate);
      else if (m !== undefined) {
        rect(x, y, 16, 16, m);
        if (M.phase[m] === M.LIQUID) out.pools.push({ x, y, width: 16, height: 16, material: m });
      } else if (key === 'P') {
        if (c.index === plan.start) out.spawn = { x: x + 5, y: y + 4 };
        if (c.index === plan.exit) out.exit = { x, y, width: 16, height: 16 };
      } else if (key === 'X') {
        rect(x + 3, y + 5, 10, 11, M.WOOD);
        rect(x + 4, y + 6, 8, 9, (q & 1) ? M.OIL : M.GUNPOWDER);
      } else if (key === 'L') {
        out.chests.push(point);
        if (c.index === plan.secret) out.secret = point;
        if (c.index === end) branchChest = point;
      } else if ('ECVK'.includes(key)) {
        if (key === 'E') {
          const kind = B.enemies[q % B.enemies.length], elite = depth >= 3 && q % 7 === 0;
          point.x = x + ((16 - enemyStats[kind][0] - (elite ? 2 : 0)) >> 1);
          point.y = y + 16 - enemyStats[kind][1] - (elite ? 2 : 0);
          out.enemies.push({ ...point, kind, elite });
        }
        const mark: ContraptionMark = { ...point, kind: key };
        if (landmark && c.reserved) {
          if (key === 'C' && (landmark.id === 'CRYO_VAULT' || landmark.id === 'PRISM_SANCTUM')) {
            mark.payloadType = 'BRAZIER'; mark.chainMat = 'METAL';
          }
          if (key === 'V' && landmark.id === 'DISTILLATION_TOWER') {
            mark.dirX = point.x < landmark.x + landmark.width / 2 ? 1 : -1;
            mark.fluidType = mark.dirX > 0 ? 'STEAM' : 'ACID';
          }
        }
        out.entities.push(mark);
        if (key === 'V') {
          rect(x, y + 12, 4, 4, M.METAL);
          out.metalNodes.push({ x: x + 2, y: y + 12 });
          out.dripNodes.push({ x: x + 7, y: y + 6 });
        }
      }
    }
    if (c.index === end && !branchChest) {
      for (let x = ox + 2; x < ox + 22; x++) {
        if (tiles[oy + 16][x] !== '.' || tiles[oy + 17][x] !== '#') continue;
        out.chests.push({ x: pix(x) + 8, y: pix(oy + 17) - 5 }); break;
      }
    }
  }
  const runway = buildSpawnRunway(w, out.spawn, out.spawn.y + 12);
  const approach = groundExit(w, out);
  const artSeed = plan.seed + '|' + depth;
  if (withArt) {
    paintDungeonBackdrop(w, out.rooms, biome, artSeed);
    paintDungeonMasonry(w, biome);
    if (landmark) paintLandmarkBackdrop(w, landmark);
  }
  const safe = { x: out.spawn.x - 96, y: out.spawn.y - 96, width: 192, height: 192 };
  // The archived 9B chambers retain their original walk lanes and one-way shaft footprints.
  const lanes = plan.cells.flatMap(c => {
    const x = pix(tx(c.col)), y = pix(ty(c.row)), result = [];
    if (c.openMask & 10) result.push({x,y:y+13*16,width:24*16,height:4*16});
    if (c.openMask & 5) result.push({x:x+10*16,y,width:4*16,height:18*16});
    return result;
  });
  out.fixtures = decorateDungeon(w, out.rooms, biome, { seed: artSeed, surge, backdropAlreadyPainted: true,
    avoid: [safe, runway, approach ?? out.exit, out.secretWall, ...out.entities, ...out.chests, ...lanes,
      ...breaches.map(p => ({ ...p, height: 80 }))] });
  const { side, x: sx, y: sy } = secretWall, lip = sx + (side > 0 ? 15 : 0);
  for (let y = sy + 2; y < sy + 62; y++) {
    const i = y * w.width + lip - side * ((y >> 2) % 4);
    w.colorRGBA[i] = 0xff514951; w.lightMetaRGBA[i] = 0xff080e18;
  }
  for (let dx = 1; dx < 37; dx++) {
    const i = (sy + 18 + (dx > 21 ? 4 : 0)) * w.width + lip + side * dx;
    w.bgColorRGBA[i] = 0xff335776;
  }
  const air = (p: Point) => w.mat[p.y * w.width + p.x] === M.AIR;
  out.entities = out.entities.filter(p => air(p) && (p.kind !== 'E' ||
    Math.hypot(p.x - out.spawn.x, p.y - out.spawn.y) > 100));
  out.enemies = out.enemies.filter(e => {
    const [ew, eh] = enemyStats[e.kind], extra = e.elite ? 2 : 0;
    for (let y = e.y; y < e.y + eh + extra; y++) for (let x = e.x; x < e.x + ew + extra; x++) {
      if (w.mat[y * w.width + x] !== M.AIR) return false;
    }
    return out.entities.some(p => p.kind === 'E' && p.x === e.x && p.y === e.y);
  });
  out.entities = out.entities.filter(p => p.kind !== 'E' || out.enemies.some(e => p.x === e.x && p.y === e.y));
  for (const p of breaches) sim.registerWeakPoint(p.x, p.y, p.width, p.height);
  if (breaches.length) {
    const p = breaches[0];
    out.testSpot = { x: p.x - 12, y: p.y + 44, aimX: p.x + 8, aimY: p.y + 1 };
  } else out.testSpot = { ...out.spawn, aimX: out.spawn.x + 45, aimY: out.spawn.y };
  reinforceDungeon(w, out);
  registerOneWayPlatforms(w, out.oneWayPlatforms);
  sim.dirty.curr.rect(0, 0, 1599, 959);
  sim.changed = true;
  return out;
}
