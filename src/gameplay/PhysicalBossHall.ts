import { reinforceDungeon } from './DungeonFoundations';
import type { SimulationEngine } from '../core/SimulationEngine';
import * as M from '../core/materials';
import type { TowerLayout } from './TowerGen';
import { paintDungeonBackdrop, brushes, ink } from './DungeonBackdrop';
import { paintDungeonMasonry } from './DungeonMasonry';
import { registerOneWayPlatforms } from './Player';
import { assertBossLandings } from './DungeonLandings';

export const nodeX = [644, 800, 956], nodeY = 704;
export const poolX = 776, poolY = 764;
export function hallBox(s: SimulationEngine, x: number, y: number, width: number, height: number, mat: number) {
  for (let j = y; j < y + height; j++) for (let i = x; i < x + width; i++) s.world.set(i, j, mat, true);
  s.dirty.curr.rect(x - 1, y - 1, x + width, y + height);
  s.changed = true;
}
export function nodeFixture(s: SimulationEngine, cx: number) {
  const x = cx - 24, y = nodeY - 26;
  hallBox(s, x + 8, y + 28, 32, 16, M.AEROGEL);
  hallBox(s, x + 20, y + 32, 8, 4, M.SOLDER);
  hallBox(s, x + 18, y + 36, 12, 6, M.AIR);
  for (const a of [12, 35]) hallBox(s, x + a, y + 27, 1, 8, M.GRAPHITE);
  hallBox(s, x + 12, y + 33, 8, 1, M.GRAPHITE);
  hallBox(s, x + 28, y + 33, 8, 1, M.GRAPHITE);
  hallBox(s, x + 35, y + 26, 1, 1, M.GROUND);
}
export function poolFixture(s: SimulationEngine) {
  hallBox(s, 713, 785, 174, 27, M.GLASS);
  hallBox(s, 718, 785, 164, 23, M.AIR);
  hallBox(s, 718, 792, 164, 16, M.BRINE);
  // A submerged bridge between the two terminals leaves a common free surface above.
  hallBox(s, 790, 800, 1, 8, M.GRAPHITE);
  hallBox(s, 810, 800, 1, 8, M.GRAPHITE);
  hallBox(s, 810, 807, 1, 1, M.GROUND);
}

export function generatePhysicalBossHall(s: SimulationEngine, seed: string, depth = 8): TowerLayout {
  s.resize(1600, 960);
  const w = s.world, station = { x: 560, y: 715 };
  const rooms = [{ x: 448, y: 400, width: 704, height: 480 }];
  const portals = { victory: { x: 666, y: 851, width: 44, height: 29 },
    abyss: { x: 890, y: 851, width: 44, height: 29 } };
  const t: TowerLayout = { title: '法拉第熔核', depth, biomeId: 'FROZEN_VAULT',
    spawn: { x: 514, y: 710 }, exit: portals.abyss, rooms, fixtures: [], chests: [], enemies: [],
    weakPoints: [], oneWayPlatforms: [], metalNodes: [], dripNodes: [], entities: [],
    pools: [{ x: 718, y: 792, width: 164, height: 16, material: M.BRINE }],
    cathedral: { station, anchors: nodeX.map(x => ({ x, y: nodeY })), gates: [], portals },
    testSpot: { x: 548, y: 710, aimX: 644, aimY: 704 } };
  hallBox(s, 424, 376, 752, 24, M.OBSIDIAN);
  hallBox(s, 424, 880, 752, 32, M.OBSIDIAN);
  for (const x of [424, 1152]) hallBox(s, x, 400, 24, 480, M.OBSIDIAN);
  w.lockOuterShell(32, 48);
  paintDungeonBackdrop(w, rooms, t.biomeId, seed + '|faraday');
  const bg = brushes(w), brass = ink([95, 74, 63]), blue = ink([54, 86, 110]);
  for (const x of [448, 1012]) {
    for (const y of [510, 610, 722, 814]) hallBox(s, x, y, 140, 8, M.STONE);
  }
  for (const cx of nodeX) {
    bg.line(cx, 400, cx, nodeY, blue);
    bg.line(cx, nodeY, 800, 620, brass);
    hallBox(s, cx - 48, 722, 96, 7, M.OBSIDIAN);
    nodeFixture(s, cx);
    // A real hanging iron mass offset from the socket; remove its timber support to release it.
    hallBox(s, cx - 38, 400, 4, 123, M.WOOD);
    hallBox(s, cx - 41, 523, 10, 9, M.IRON);
    for (const y of [572, 588]) {
      hallBox(s, cx - 68, y, 52, 3, M.COPPER);
      t.metalNodes.push({ x: cx - 57, y });
    }
  }
  for (const x of [574, 980]) for (let i = 0; i < 5; i++) {
    const p = { x: x + (i % 2) * 18, y: 744 + i * 27, width: 28, height: 3 };
    t.oneWayPlatforms.push(p);
    hallBox(s, p.x, p.y, 28, 3, M.WOOD);
  }
  poolFixture(s);
  paintDungeonMasonry(w, t.biomeId);
  assertBossLandings(w, t.spawn, Object.values(portals));
  reinforceDungeon(w, t);
  registerOneWayPlatforms(w, t.oneWayPlatforms);
  s.dirty.curr.rect(0, 0, 1599, 959);
  return t;
}
