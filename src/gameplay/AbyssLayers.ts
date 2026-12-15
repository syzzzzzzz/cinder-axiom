import { BIOMES, type BiomeId } from './Biomes';
import { enemyStats } from './EnemyBody';
import { pixelAABBBlocked } from './PlayerCollision';
import { hash } from './RewardDealer';
import { pair } from './ExpeditionPlan';
import { alcove } from './events/EventRooms';
import { hybridNames, line } from '../i18n/Expedition';
import { term } from '../i18n/messages';
import type { EnemyKind } from './WorldGen';
import type { DungeonLab } from './DungeonLab';
import type { TowerLayout } from './TowerGen';
import * as M from '../core/materials';

interface Vent { x: number; y: number; ray: number }

export interface Hybrid {
  depth: number;
  primary: BiomeId;
  secondary: BiomeId;
  enemies: EnemyKind[];
  effects: readonly string[];
  vents: Vent[];
}

export function hybridLabel(h: Hybrid) {
  return hybridNames()[h.depth - 7] ??
    [h.primary, h.secondary].map(id => term(BIOMES[id].name)).join(line(' × ', ' / '));
}

function roster(id: BiomeId, n: number) {
  const a = BIOMES[id].enemies;
  return a.length < 4 ? a.slice(0, 2) : [a[n & 1], a[2 + (n >> 1 & 1)]];
}

function mixedSpawns(d: DungeonLab, t: TowerLayout, h: Hybrid) {
  let next = 0;
  for (const e of t.enemies) {
    const [width, height] = enemyStats[e.kind], grow = e.elite ? 2 : 0;
    const kind = h.enemies[next++ % 4];
    const [nw, nh] = enemyStats[kind];
    const x = e.x + Math.floor((width - nw) / 2), y = e.y + height - nh;
    let placed = false;
    for (let dy = 0; !placed && dy < 12; dy++) for (const dx of [0, 4, -4, 9, -9]) {
      if (pixelAABBBlocked(d.sim, x + dx, y - dy, nw + grow, nh + grow)) continue;
      Object.assign(e, { kind, x: x + dx, y: y - dy });
      placed = true;
      break;
    }
    if (!placed) {
      // Rare blocked perch: prefer relocation over an interpenetrating spawn.
      const q = alcove(d, [e], [t.spawn, t.exit], nw + grow, nh + grow);
      if (q) Object.assign(e, { kind, x: q.x, y: q.y - nh - grow });
      else e.kind = h.enemies.find(k => {
        const [a,b] = enemyStats[k];
        return !pixelAABBBlocked(d.sim,e.x,e.y,a + grow,b + grow);
      }) ?? e.kind;
    }
  }
}

// Only replace pixels that actually belong to a reservoir. Never redraw rectangular water or cut a seal.
function blendReservoirs(d: DungeonLab, t: TowerLayout, h: Hybrid) {
  const w = d.sim.world;
  const liquid = h.depth === 11 ? M.OIL : h.depth === 8 ? M.BRINE : BIOMES[h.secondary].waters[0];
  for (let n = 1; n < t.pools.length; n += 2) {
    const pool = t.pools[n], from = pool.material;
    if (M.phase[from] !== M.LIQUID || from === liquid) continue;
    let count = 0;
    for (let x = pool.x; x < pool.x + pool.width; x++) {
      let top = Infinity;
      for (let y = pool.y; y < pool.y + pool.height; y++) {
        const i = y * w.width + x;
        if (w.mat[i] !== from) continue;
        top = Math.min(top, y);
        const mat = h.depth === 11 && x % 18 < 7 && y === top ? M.ICE : liquid;
        if (h.depth !== 11 || y < top + 4) {
          w.set(x, y, mat, true);
          count++;
        }
      }
    }
    if (count) pool.material = liquid;
  }
}

function seedVent(d: DungeonLab, h: Hybrid, q: Vent) {
  const w = d.sim.world;
  function fill(x: number, z: number, m: number, temp?: number) {
    w.set(q.x + x, q.y - z, m, true);
    if (temp !== undefined) w.temp[(q.y - z) * w.width + q.x + x] = temp;
  }
  const frame = h.depth === 9 ? M.WOOD : h.depth === 10 ? M.METAL : M.CERAMIC;
  for (let x = -15; x <= 15; x++) fill(x, 1, frame);
  for (const x of [-15, 0, 15]) for (let z = 2; z <= 5; z++) fill(x, z, frame);
  for (let x = -14; x <= 14; x++) {
    if (!x) continue;
    for (let z = 2; z <= 4; z++) {
      switch (h.depth) {
        case 7:
          fill(x, z, x < 0 ? M.OIL : z === 2 ? M.METAL : M.LAVA, x < 0 ? -88 : 1120);
          break;
        case 8: fill(x, z, x < 0 ? M.WATER : M.BRINE, 18); break;
        case 9: fill(x, z, x < 0 ? M.WOOD : M.ACID); break;
        case 10: fill(x, z, M.METAL, 150); break;
        case 11:
          fill(x, z, z === 2 ? M.WATER : x % 12 < -6 ? M.ICE : M.OIL, -6);
          break;
        default: fill(x, z, BIOMES[x < 0 ? h.primary : h.secondary].waters[0]);
      }
    }
  }
  if (h.depth === 7) {
    for (let x = -12; x < -3; x++) fill(x, 5, M.ICE, -68);
    fill(0, 3, M.METAL, 670);
  }
  if (h.depth === 8 || h.depth === 10) {
    for (let z = 2; z <= 7; z++) fill(-15, z, M.PRISM_CRYSTAL);
    fill(15, 5, M.PRISM_CRYSTAL);
  }
  if (h.depth === 11) d.sim.atmosphere.seedChamber(q.x-15,q.y-7,30,8,.13);
}

export function blendLayer(d: DungeonLab, t: TowerLayout) {
  const {seed, floor: depth} = d.run;
  const [a, b] = pair(seed, depth), primary = t.biomeId, secondary = primary === b ? a : b;
  const n = hash(seed + '/kin/' + depth);
  const h: Hybrid = {
    primary, secondary, depth, effects: d.run.mutatorIds,
    enemies: [...roster(primary, n), ...roster(secondary, n >>> 3)], vents: [],
  };
  mixedSpawns(d, t, h);
  blendReservoirs(d, t, h);
  const away = [t.spawn, t.exit, ...t.chests, ...t.enemies, ...(t.entities ?? []), ...d.run.expedition.events];
  if (t.riggingStation) away.push(t.riggingStation);
  const road = t.grammar?.route?.map(q => ({x: q.x * 16 + 8, y: q.y * 16 + 8})) ?? [];
  for (let i = 0; i < 5; i++) {
    const offset = Math.floor(road.length * (i + .45) / 5);
    const sites = [...road.slice(offset), ...road.slice(0,offset), ...t.rooms];
    const pt = alcove(d, sites, away, 15, 21);
    if (!pt) break;
    const q = { ...pt, ray: 0 };
    away.push(q);
    h.vents.push(q);
    seedVent(d, h, q);
  }
  d.run.expedition.hybrid = h;
}

// One ray geometry drives visible light, heat and blocked paths. A destroyed emitter cannot fire.
function trace(d: DungeonLab, q: Vent, depth: number) {
  const s = d.sim, w = s.world;
  q.ray = 0;
  if (w.mat[(q.y-6)*w.width + q.x-15] !== M.PRISM_CRYSTAL) return;
  for (let dx = 1; dx <= 30; dx++) {
    const x = q.x - 15 + dx, y = q.y - 6 + (dx > 15 ? 1 : 0);
    const i = y * w.width + x;
    q.ray = dx;
    if (M.phase[w.mat[i]] === M.SOLID && w.mat[i] !== M.AIR) break;
    const hit = i + w.width;
    if (depth === 8 && (w.mat[hit] === M.WATER || w.mat[hit] === M.BRINE)) s.chemistry.energize(hit,s.ticks);
    if (depth === 10 && w.mat[hit] === M.METAL) s.thermal.depositEnergy(x,y+1,72);
    const p = d.wizard.player;
    if (x >= p.x && x < p.x + p.width && y >= p.y && y < p.y + p.height) p.hurt(3,line('棱光','Prism'));
  }
}

export function stepHybrid(d: DungeonLab) {
  const h = d.run.expedition.hybrid, s = d.sim;
  if (!h || s.ticks % 12) return;
  for (const q of h.vents) {
    const i = (q.y - 3) * s.world.width + q.x;
    if (h.depth === 8 || h.depth === 10) trace(d,q,h.depth);
    if (h.depth === 7 && s.world.mat[i] === M.METAL) {
      s.thermal.depositEnergy(q.x,q.y-3,140);
      if (s.world.mat[i-11] === M.OIL) s.thermal.exchangeEnergy(q.x-11,q.y-3,-90);
    }
    if (h.depth === 9 && !(s.ticks % 120) && !s.world.mat[i-8-5*s.world.width]) s.brush(q.x-8,q.y-8,0,M.ACID);
  }
}

export function drawHybrid(d: DungeonLab, c: CanvasRenderingContext2D) {
  const h = d.run.expedition.hybrid;
  if (!h || (h.depth !== 8 && h.depth !== 10)) return;
  c.fillStyle = h.depth === 8 ? '#8ffcf0' : '#ffb761';
  for (const q of h.vents) {
    if (!q.ray) continue;
    c.fillRect(q.x-15,q.y-6,Math.min(16,q.ray),1);
    if (q.ray > 15) c.fillRect(q.x+1,q.y-5,q.ray-15,1);
  }
}
