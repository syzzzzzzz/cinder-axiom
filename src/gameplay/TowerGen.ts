import { reinforceDungeon } from './DungeonFoundations';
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
  ACID_GAS,
  OBSIDIAN,
  ICE,
  CRYSTAL,
} from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import { BIOMES, type BiomeId } from './Biomes';
import { registerOneWayPlatforms } from './Player';
import { decorateDungeon, paintDungeonBackdrop, simplex } from './WorldGen';
import type { DungeonFixture } from './WorldGen';
import { paintDungeonMasonry } from './DungeonMasonry';
import type { FloorLayout, EnemySpawn } from './WorldGen';
type Point = { x: number; y: number };
export type TowerRect = Point & { width: number; height: number };
type Feature = TowerRect & { material: number };
export interface TowerLayout extends FloorLayout {
  native?: import('./biomes/AbyssNativeBiomes').Habitat;
  arena?: 'AbyssSluiceArena' | 'FissionRingArena' | 'CapacitorWellArena';
  riggingStation?: Point;
  openingDirection?: -1 | 1;
  openingDrop?: number;
  journey?: Point[];
  coreCache?: Point;
  journeyBranches?: import('./RouteBranches').JourneyBranch[];
  regionalJourneys?: import('./RegionalJourneys').RegionalJourney[];
  escapeTrail?: import('./SectorEscape').EscapeTrail;
  journeyTerrain?: import('./JourneyTerrain').JourneyPiece[];
  journeyRejected?: string[];
  encounters?: import('./EncounterTrail').Encounter[];
  vault?: import('./PhysicalVault').PhysicalVault;
  blueprintPlacement?: import('./GrammarBlueprints').InstalledRoom;
  biomeDevices?: import('./BiomeContraptions').BiomeDevice[];
  grammar?: {secretRoom:TowerRect;branchRoom:TowerRect;landmarkName:string;route?:Point[];
    challengeRoom?:TowerRect;challengeGate?:TowerRect;challengeCage?:boolean};
  plaque?: import('../lore/LandmarkPlaque').LandmarkPlaque;
  cathedral?: import('./BossCathedral').CathedralLayout;
  macro?: import('./MacroLayout').MacroPlan;
  secretWall?: TowerRect & {side:-1 | 1};
  entities?: import('./Contraptions').ContraptionMark[];
  landmark?: import('./Landmarks').PlacedLandmark;
  validation?: import('./MapValidator').MapValidationReport;
  attempts?: number;
  biomeId: BiomeId;
  depth: number;
  fixtures: DungeonFixture[];
  rooms: TowerRect[];
  oneWayPlatforms: TowerRect[];
  pools: Feature[];
  weakPoints: Feature[];
  metalNodes: Point[];
  dripNodes: Point[];
  chests: Point[];
  enemies: (EnemySpawn & { elite?: boolean })[];
  testSpot: Point & { aimX: number; aimY: number };
}
function rng(seed: string) {
  let s = 2166136261;
  for (const c of seed) s = Math.imul(s ^ c.charCodeAt(0), 16777619);
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let z = Math.imul(s ^ (s >>> 15), s | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}
export function generateTower(
  sim: SimulationEngine,
  seed: string,
  depth: number,
  biomeId: BiomeId,
  mutatorIds: readonly string[] = [],
): TowerLayout {
  const W = 1600,
    H = 960,
    B = BIOMES[biomeId];
  if (!B || !Number.isSafeInteger(depth) || depth < 1) throw RangeError('invalid tower');
  sim.resize(W, H);
  const world = sim.world,
    r = rng(seed + '|' + depth + '|' + biomeId),
    int = (n: number) => Math.floor(r() * n),
    surge = mutatorIds.includes('CRUDE_SURGE');
  const out: TowerLayout = {
    title: B.name,
    biomeId,
    depth,
    spawn: { x: 58, y: 90 },
    exit: { x: 1524, y: 902, width: 24, height: 28 },
    fixtures: [],
    rooms: [],
    oneWayPlatforms: [],
    pools: [],
    weakPoints: [],
    metalNodes: [],
    dripNodes: [],
    chests: [],
    enemies: [],
    testSpot: { x: 0, y: 0, aimX: 0, aimY: 0 },
  };
  const rect = (x: number, y: number, w: number, h: number, m: number) => {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) world.set(xx, yy, m);
  };
  const rockNoise = simplex(rng(seed + '|' + depth + '|rock'));
  // Preserve the structural random stream used by existing seeds.
  int(1000);
  rect(0, 0, W, 30, STONE);
  rect(0, 930, W, 30, STONE);
  rect(0, 30, 18, 900, STONE);
  rect(W - 18, 30, 18, 900, STONE);
  const slab = 14;
  for (const f of [320, 620]) rect(18, f, W - 36, slab, STONE);
  const barrel = (x: number, y: number, m: number) => {
    rect(x, y, 12, 13, WOOD);
    rect(x + 2, y + 2, 8, 9, m);
  };
  // Entrance overlook: a real quoined cantilever with a projecting lip and a stepped stone haunch.
  const platforms = (x: number, y: number) => {
    rect(17, y, x + 72 - 17, 13, STONE);
    rect(17, y + 13, x + 67 - 17, 3, STONE);
    for (let j = 0; j < 6; j++) rect(17, y + 16 + j * 3, x + 58 - 17 - 7 * j, 3, STONE);
  };
  platforms(37, 102);
  const cnt = 4 + int(2),
    edges = [
      18,
      ...Array.from(
        { length: cnt - 1 },
        (_, i) => Math.round(18 + ((i + 1) * 1564) / cnt) + int(35) - 17,
      ),
      1582,
    ];
  for (let d = 0; d < 3; d++) {
    const top = 30 + d * 300,
      bed = d === 2 ? 930 : top + 290;
    for (let k = 0; k < cnt; k++) {
      const l = edges[k],
        rr = edges[k + 1],
        w = rr - l,
        c = (l + rr) >> 1;

      out.rooms.push({ x: l + 1, y: top, width: w - 2, height: bed - top });
      if (k) {
        // Engaged piers with a 16px shaft, projecting impost mouldings and
        // sloping corbels. The entrance below remains a real 40px-high passage.
        rect(l - 8, top, 16, bed - top - 65, STONE);
        if (B.frame !== STONE) rect(l - 4, top + 9, 8, bed - top - 83, B.frame);
        for (let j = 0; j < 4; j++) rect(l - 19 + j * 3, top + j * 3, 38 - j * 6, 3, STONE);
        rect(l - 12, bed - 75, 24, 4, STONE);
        rect(l - 15, bed - 71, 30, 4, STONE);
        rect(l - 11, bed - 67, 22, 3, STONE);
        for (let j = 0; j < 5; j++) rect(l - 16 + j * 2, bed - 64 + j * 2, 32 - j * 4, 2, STONE);
        // Interrupted lower plinth creates a readable opening without a high step.
        for (let j = 0; j < 4; j++) rect(l - 17 + j * 3, bed - (j + 1) * 2, 34 - j * 6, 2, STONE);
        rect(l - 2, bed - 54, 4, 14, WOOD);
      }
      // Vault haunches are stepped stone/ice/crystal pixels around a broad arch,
      // not invisible rectangular colliders. Keep drain shafts clear at all deck boundaries.
      for (let u = 0; u < w; u++) {
        const edge = Math.min(u, w - 1 - u),
          overhang = Math.max(0, 22 - edge * 0.48);
        const h = Math.max(0, Math.round(overhang + 3 + rockNoise((l + u) / 27, top / 42) * 3));
        if (
          d > 0 &&
          ((l + u >= 1509 && l + u < 1559 && d === 1) || (l + u >= 45 && l + u < 95 && d === 2))
        )
          continue;
        if (
          d > 0 &&
          out.weakPoints.some((p) => p.y === top - 10 && l + u >= p.x - 3 && l + u < p.x + p.width + 3)
        )
          continue;
        if (h > 0)
          rect(
            l + u,
            top,
            1,
            h,
            biomeId === 'FROZEN_VAULT' ? ICE : biomeId === 'CRYSTAL_HALL' && edge < 22 ? CRYSTAL : STONE,
          );
      }
      // Metal lamp brackets serve as small targets for an overcharged grid even
      // outside foundries. Flooded chambers have additional full conductor meshes.
      rect(rr - 50, top + 9, 1, 21, METAL);
      rect(rr - 50, top + 29, 8, 2, METAL);
      out.metalNodes.push({ x: rr - 47, y: top + 29 });
      if (d === 0) {
        out.dripNodes.push({ x: c + 69, y: top + 1 });
        rect(c + 66, top - 8, 7, 18, AIR);
      }
      const ex = rr - 30;
      out.enemies.push({
        kind: B.enemies[int(B.enemies.length)],
        x: ex,
        y: bed - 17,
        elite: depth >= 3 && r() < Math.min(0.38, 0.08 + depth * 0.012),
      });
      // The upper two storeys contain load-bearing cisterns. Nothing below a gate
      // is painted solid; liquid therefore enters the lower hall immediately.
      if (d < 2) {
        const tankC = c + (d === 0 ? -38 : 41),
          span = 96 + int(35),
          h = 24 + int(18) + (biomeId === 'FLOODED' ? 13 : 0),
          x = tankC - (span >> 1),
          y = bed - h;
        const raw = B.waters[(d + k) % B.waters.length],
          m = surge && raw === WATER ? OIL : raw,
          wall = raw === ACID ? CRYSTAL : B.frame;
        rect(x - 4, y - 3, 4, h + 3, wall);
        rect(x + span, y - 3, 4, h + 3, wall);
        rect(x, y, span, h, m);
        out.pools.push({ x, y, width: span, height: h, material: m });
        if (biomeId === 'FLOODED' && m === WATER) rect(x, y, span, 2, OIL);
        if (biomeId === 'FROZEN_VAULT' && !surge && m === OIL) {
          const lower = Math.max(8, h >> 1);
          rect(x, bed - lower, span, lower, WATER);
          out.pools[out.pools.length - 1].height = h - lower;
          out.pools.push({ x, y: bed - lower, width: span, height: lower, material: WATER });
        }
        // A continuous optional route across each hazard. The timber truss and
        // abutments are independent foreground pixels: a fire destroys this path.
        if (biomeId === 'MINES' || biomeId === 'FLOODED' || biomeId === 'FOUNDRY') {
          const beam = biomeId === 'FOUNDRY' ? METAL : WOOD;
          rect(x - 13, y - 8, span + 26, 3, beam);
          for (const foot of [x - 11, x + span + 8]) rect(foot, y - 5, 3, h + 5, beam);
        }
        // Broken masonry stairs allow walking over high tank lips without mandatory jetpack use.
        for (let j = 0; j < Math.ceil((h + 10) / 3); j++) {
          const rise = (j + 1) * 3;
          rect(x - 14 - 3 * (Math.ceil((h + 10) / 3) - j), bed - rise, 3, rise, STONE);
          rect(x + span + 14 + 3 * (Math.ceil((h + 10) / 3) - 1 - j), bed - rise, 3, rise, STONE);
        }

        if (biomeId === 'FROZEN_VAULT') {
          rect(x - 4, y - 7, span + 8, 4, ICE);
          rect(x - 13, bed, span + 26, slab, ICE);
        }
        const gw = 26 + int(12),
          gx = tankC - (gw >> 1);
        rect(gx, bed, gw, slab, AIR);
        rect(gx, bed, gw, 4, B.gate);
        out.weakPoints.push({ x: gx, y: bed, width: gw, height: 4, material: B.gate });
        sim.registerWeakPoint(gx, bed, gw, 4);
        if (k === 0 && d === 0) {
          out.testSpot = { x: gx - 11, y: bed + 39, aimX: tankC, aimY: bed + 2 };
          rect(gx - 28, bed + 51, 28, 12, STONE);
        }
        if (biomeId === 'FROZEN_VAULT' && k === 0) {
          out.enemies.push({ kind: 'FIRE_WISP', x: tankC + 5, y: bed + 87 });
        }
      }
      if (biomeId === 'MINES') {
        rect(l + 48, top + 108, 85, 6, WOOD);
        rect(l + 48, top + 114, 4, 18, WOOD);
        rect(l + 129, top + 114, 4, 18, WOOD);
        rect(l + 55, top + 40, 2, 29, METAL);
        barrel(l + 50, top + 68, OIL);
      }
      if (biomeId === 'FLOODED' && d > 0) {
        for (let j = 0; j < 3; j++) rect(l + 28, bed - 17 - j * 12, 42, 1, METAL);
        for (let j = 0; j < 5; j++) rect(l + 28 + j * 10, bed - 41, 1, 42, METAL);
        out.metalNodes.push({ x: l + 38, y: bed - 17 });
      }
      if (biomeId === 'FLOODED' || biomeId === 'FOUNDRY') {
        rect(l + 35, top + 70, 3, 110, METAL);
        rect(l + 35, top + 177, 72, 3, METAL);
        out.metalNodes.push({ x: l + 36, y: top + 134 });
      }
      if (biomeId === 'CORROSIVE') {
        const px = l + 72;
        rect(px, top + 62, 42, 24, CRYSTAL);
        rect(px + 3, top + 65, 36, 18, ACID);
        rect(px + 11, top + 83, 20, 3, STONE);
        rect(px - 5, bed - 6, 16, 6, ACID_GAS);
      }
      if (biomeId === 'FOUNDRY') {
        rect(l + 55, top + 40, 7, 70, OBSIDIAN);
        rect(l + 62, top + 40, 8, 66, LAVA);
        rect(l + 70, top + 40, 4, 70, METAL);
        rect(l + 53, top + 163, 45, 4, OBSIDIAN);
        rect(l + 56, top + 155, 34, 8, surge ? OIL : WATER);
      }
      if (biomeId === 'FROZEN_VAULT' || surge) {
        rect(rr - 102, top + 104, 38, 4, B.frame);
        barrel(rr - 99, top + 91, GUNPOWDER);
        barrel(rr - 87, top + 91, OIL);
      }
      if (biomeId === 'CRYSTAL_HALL') {
        for (let a = 0; a < 3; a++) {
          const cx = l + 40 + a * 22;
          rect(cx, top + 5 * a, 7, 120 - a * 14, CRYSTAL);
          for (let j = 0; j < 7; j++) rect(cx + j, top + 118 - a * 9, 1, 7 - Math.abs(j - 3), CRYSTAL);
        }
        rect(rr - 75, top + 71, 5, 62, CRYSTAL);
      }
      if (d > 0) {
        const upper = out.weakPoints[k + (d - 1) * cnt];
        if (upper)
          out.enemies.push({
            kind: B.enemies[int(B.enemies.length)],
            x: upper.x + 8,
            y: top + 97,
            elite: depth >= 3 && r() < 0.17,
          });
      }
    }
    if (d < 2) {
      const sx = d === 0 ? 1509 : 45;
      rect(sx, bed, 50, slab, AIR);
      for (let j = 0; j < 4; j++) {
        const x = sx + (j % 2 ? 32 : 0),
          y = bed + 35 + j * 47;
        rect(x, y, 18, 3, WOOD);
        out.oneWayPlatforms.push({ x, y, width: 18, height: 3 });
      }
    }
  }
  // The entrance landing wins over ceiling ornaments (notably crystal stalactites).
  rect(36, 72, 74, 30, AIR);
  platforms(37, 102);
  // Pick genuinely walkable, backed-by-stone ground rather than burying loot
  // in a seeded abutment. This also excludes shafts and decorative metal grates.
  for (let d = 0; d < 3; d++) {
    const room = out.rooms[d * cnt + ((d * 2 + 1) % cnt)],
      floor = room.y + room.height;
    for (let j = 0; j < room.width - 24; j++) {
      const x = room.x + 12 + ((j + room.width - 65) % (room.width - 24));
      let free = true;
      for (let dx = -5; dx <= 5 && free; dx++) {
        if (world.mat[floor * W + x + dx] !== STONE) {
          free = false;
          break;
        }
        for (let y = floor - 15; y < floor; y++)
          if (world.mat[y * W + x + dx] !== AIR) {
            free = false;
            break;
          }
      }
      if (free) {
        out.chests.push({ x, y: floor - 5 });
        break;
      }
    }
  }
  const artSeed = seed + '|' + depth;
  paintDungeonBackdrop(world, out.rooms, biomeId, artSeed);
  paintDungeonMasonry(world, biomeId);
  out.fixtures = decorateDungeon(world, out.rooms, biomeId, {
    seed: artSeed,
    surge,
    avoid: [out.spawn, out.exit, ...out.chests, ...out.weakPoints, ...out.dripNodes, out.testSpot],
    backdropAlreadyPainted: true,
  });
  if (biomeId === 'FROZEN_VAULT') {
    // Start the vault at thermal equilibrium instead of surrounding every ice wall
    // with room-temperature stone and air. Keep the stored liquid water just above freezing.
    for (let i = 0; i < world.size; i++) {
      if (world.temp[i] <= 20) world.temp[i] = world.mat[i] === WATER ? 2 : -6;
    }
  }
  reinforceDungeon(world, out);
  registerOneWayPlatforms(world, out.oneWayPlatforms);
  sim.dirty.curr.rect(0, 0, W - 1, H - 1);
  sim.changed = true;
  return out;
}
