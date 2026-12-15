import type { SimulationEngine } from '../core/SimulationEngine';
import { ACID, ACID_GAS, AIR, OIL, FIRE, LAVA, STEAM, WATER } from '../core/materials';
import type { BiomeId } from './Biomes';
import type { Enemy } from './EnemyBody';
import { enemyLineOfSight, put } from './EnemyTerrain';
import type { Player } from './Player';
import { suffocationLimit } from './DungeonFeedback';

export type CombatView = { x: number; y: number; width: number; height: number };
export function visible(view: CombatView | undefined, x: number, y: number) {
  return !view || (x >= view.x && x < view.x + view.width && y >= view.y && y < view.y + view.height);
}
export function ecology(s: SimulationEngine, p: Player, biome: BiomeId, tick: number, view?: CombatView) {
  s.thermal.enhancedMetal = biome === 'FOUNDRY';
  s.chemistry.humidConductors = biome === 'FLOODED';
  s.world.crystalOptics = biome === 'CRYSTAL_HALL';
  if (biome === 'FLOODED') {
    p.stains.wet = Math.min(100, p.stains.wet + 0.13);
    p.stains.burning = Math.max(0, p.stains.burning - 0.3);
  }
  if (s.atmosphere.enabled && tick % 45 === 0 && (biome === 'CORROSIVE' || !!s.world.depthGradient)
    && s.atmosphere.oxygenAt(p.x + 3, p.y + 3) < suffocationLimit(biome))
    p.hurt(3, biome==='CORROSIVE'?'酸雾缺氧':'密室缺氧');
  if (biome !== 'FOUNDRY' && biome !== 'FROZEN_VAULT' && biome !== 'CORROSIVE') return;
  const w = s.world, left = Math.max(0, Math.floor(view?.x ?? p.x - 100));
  const top = Math.max(0, Math.floor(view?.y ?? p.y - 75));
  const right = Math.min(w.width, left + (view?.width ?? 200));
  const bottom = Math.min(w.height, top + (view?.height ?? 150));
  // Amortized spatial sweep. Sinks/plumes are anchored in world space, not emitter sprites.
  for (let y = top + ((tick >> 3) & 7); y < bottom; y += 8) {
    for (let x = left + (tick & 7); x < right; x += 8) {
      const i = y * w.width + x, m = w.mat[i];
      // Climate cools exposed air back to the vault's initial -6 °C, not stored or falling liquid directly.
      if (!w.depthGradient && biome === 'FROZEN_VAULT' && m === AIR && w.temp[i] > -6) {
        w.temp[i] -= Math.min(w.temp[i] + 6, 2);
        s.thermal.active.rect(x, y, x, y);
      }
      if (biome === 'FOUNDRY' && m === AIR && (x % 96 < 20 || w.mat[i + w.width] === LAVA))
        s.airflow.wake(x, y, 0, -1.1);
      if (biome !== 'CORROSIVE' || (m !== ACID && m !== ACID_GAS)) continue;
      for (let h = 0; h <= 12 && y >= h; h += 4) {
        const j = (x >> 2) + ((y - h) >> 2) * s.atmosphere.width;
        if (h && w.mat[i - h * w.width] !== AIR && w.mat[i - h * w.width] !== ACID_GAS) break;
        s.atmosphere.oxygen[j] = Math.max(0.12, s.atmosphere.oxygen[j] - 0.24);
      }
      if (m === ACID && (tick + x + y) % 13 === 0) put(s, x, y - 1, ACID_GAS);
    }
  }

}
export function slimeHearth(s: SimulationEngine, e: Enemy, allies: Enemy[]) {
  for (const a of allies)
    if (!a.dead && a.kind === 'FIRE_WISP' && Math.hypot(e.x - a.x, e.y - a.y) < 85
      && enemyLineOfSight(s, e.x + 3, e.y + 3, a.x + 3, a.y + 3)) return Math.sign(a.x - e.x);
  for (let dx = 4; dx <= 36; dx += 4) for (const side of [-1, 1]) for (const dy of [-2, 0, 3]) {
    const x = Math.floor(e.x + dx * side), y = Math.floor(e.y + dy);
    if (x < 0 || y < 0 || x >= s.world.width || y >= s.world.height) continue;
    if (s.world.mat[y * s.world.width + x] === FIRE && enemyLineOfSight(s, e.x + 3, e.y + 3, x, y))
      return side;
  }
  return 0;
}
export function mistPulse(s: SimulationEngine, e: Enemy, p: Player) {
  const x = Math.floor(e.x + 4), y = Math.floor(e.y + 3);
  const dx = p.x + 3 - x, dy = p.y + 4 - y, length = Math.hypot(dx, dy) || 1;
  for (let n = 3; n <= Math.min(68, length + 3); n += 2) {
    const a = x + dx * n / length, b = y + dy * n / length;
    if (!enemyLineOfSight(s, x, y, a, b)) break;
    for (let k = -2; k < 3; k++) put(s, a, b + k, k % 2 ? STEAM : WATER);
  }
}

export function oilScatter(s: SimulationEngine, e: Enemy, rand: () => number) {
    let n = 15 + Math.floor(rand() * 16);
    const cx = e.x + e.width / 2,
      cy = e.y + e.height / 2;
    for (let i = 0; i < 240 && n > 0; i++) {
      const dx = (rand() - 0.5) * 18,
        dy = (rand() - 0.5) * 14;
      if ((dx * dx) / 81 + (dy * dy) / 49 > 1) continue;
      const x = Math.floor(cx + dx),
        y = Math.floor(cy + dy);
      if (
        x < 0 ||
        x >= s.world.width ||
        y < 0 ||
        y >= s.world.height ||
        s.world.mat[y * s.world.width + x] !== AIR
      )
        continue;
      put(s, x, y, OIL);
      n--;
    }
  }
