import { stageEncounters,stageDeeperEncounters } from './EncounterPlacement';
import { layTrail } from './TrailLights';
import type { GridWorld } from '../core/GridWorld';
import { ACID, ACID_GAS, AIR, ETHER, FIRE, LAVA, SOLID, SPARK, phase } from '../core/materials';
import { enemyStats } from './EnemyBody';
import type { BiomeId } from './Biomes';
import type { TowerLayout } from './TowerGen';
import type { EnemyKind } from './WorldGen';

type Point = { x: number; y: number };
const FIRST: Record<BiomeId, readonly [EnemyKind, EnemyKind]> = {
  MINES: ['OIL_SLIME', 'POWDER_BEETLE'],
  FLOODED: ['MIST_DAMPENER', 'ARC_DRONE'],
  CORROSIVE: ['GAS_STALKER', 'ACID_CARRIER'],
  FOUNDRY: ['FIRE_WISP', 'OIL_SLIME'],
  FROZEN_VAULT: ['FROST_MOTH', 'ICE_CHARGER'],
  CRYSTAL_HALL: ['CRYSTAL_SPIRIT', 'PRISM_TURRET'],
};

const forbidden = (m: number) => m === ACID || m === ACID_GAS || m === ETHER || m === FIRE || m === LAVA;
function air(w: GridWorld, x: number, y: number, a: number, b: number) {
  if (x < 0 || y < 0 || x + a >= w.width || y + b >= w.height) return false;
  for (let j = y; j < y + b; j++) for (let i = x; i < x + a; i++) {
    if (w.mat[j * w.width + i] !== AIR) return false;
  }
  return true;
}
function safeFooting(w: GridWorld, p: Point) {
  if (!air(w, p.x - 7, p.y - 13, 15, 13)) return false;
  for (let x = p.x - 3; x <= p.x + 3; x++) {
    const m = w.mat[p.y * w.width + x];
    if (m === AIR || m === SPARK || phase[m] !== SOLID) return false;
  }
  for (let dy = -16; dy <= 10; dy++) for (let dx = -16; dx <= 16; dx++) {
    if (forbidden(w.mat[(p.y + dy) * w.width + p.x + dx])) return false;
  }
  return true;
}

/** The starter cache is on the safe spawn apron. Real encounters occupy already reachable air.
 * This pass neither carves a route nor changes the layout of any later floor. */
export function stockFirstDepth(w: GridWorld, d: TowerLayout, positions: readonly Point[],
  path?: readonly Point[]) {
  if (!d.grammar) return true;
  if (d.depth !== 1) {
    if(path&&d.depth<=3)return stageDeeperEncounters(w,d,positions,path);
    if (path) layTrail(w, d, path);
    return true;
  }
  const spawn = d.spawn, feet = spawn.y + 12;
  const toward = d.openingDirection ?? (Math.sign(d.exit.x - spawn.x) || 1);
  const nearby = [...d.chests, ...d.enemies, ...(d.entities ?? []), ...(d.biomeDevices ?? [])];
  const free = (x: number, y: number, gap: number) =>
    !nearby.some(q => (q.x - x) ** 2 + (q.y - y) ** 2 < gap * gap);
  const chair = [{ x: spawn.x + 3 + toward * 23, y: feet },
    { x: spawn.x + 3 - toward * 22, y: feet }];
  const treasure = chair.find(p => safeFooting(w, p) && free(p.x, p.y - 4, 13)) ??
    positions.find(p => Math.abs(p.y - feet) < 16 && Math.abs(p.x - spawn.x) < 68 &&
      Math.abs(p.x - spawn.x) >= 23 && safeFooting(w, p) && free(p.x, p.y - 4, 13));
  const cache = treasure && { x: treasure.x, y: treasure.y - 4 };
  if (cache) { d.chests.push(cache); nearby.push(cache); }

  if (path) return stageEncounters(w, d, positions, path, FIRST[d.biomeId]);
  // Small authored practice layouts do not expose a generated tower route.
  let first: Point | undefined;
  for (const kind of FIRST[d.biomeId]) {
    const [width, height] = enemyStats[kind];
    let best: Point | undefined, cost = Infinity;
    for (const pose of positions) {
      const x = pose.x, y = pose.y;
      const distance = Math.hypot(x - spawn.x, y - spawn.y);
      if (distance < 105 || distance > 310 || y < spawn.y - 64 || y > spawn.y + 192) continue;
      if (first && Math.hypot(x - first.x, y - first.y) > 96) continue;
      if (!safeFooting(w, pose) || !air(w, x - (width >> 1), y - height, width, height)) continue;
      if (!free(x, y, 27)) continue;
      const score = Math.abs(distance - (first ? 176 : 126)) + Math.abs(y - feet) * .42 +
        (Math.sign(x - spawn.x) === toward ? 0 : 7);
      if (score < cost) { best = pose; cost = score; }
    }
    if (!best) continue;
    const actor = { kind, x: best.x - (width >> 1), y: best.y - height };
    d.enemies.push(actor);
    (d.entities ??= []).push({ x: actor.x, y: actor.y, kind: 'E' });
    nearby.push(actor);
    first ??= best;
  }
  return true;
}
