import type { SimulationEngine } from '../core/SimulationEngine';
import { calibrate } from '../core/WorldModifiers';
import * as M from '../core/materials';

export const ABYSS_IDS = [
  'HYPEROXIA', 'MAGNETIC_STORM', 'ACID_RAIN', 'BRITTLE_GEOLOGY', 'THERMAL_SIPHON', 'HYPOXIC_POCKETS',
] as const;
type Rect = { x: number; y: number; width?: number; height?: number; w?: number; h?: number };
type Layout = { rooms: readonly Rect[]; spawn: {x: number; y: number} };

export function mountAbyss(s: SimulationEngine, layout: Layout, ids: Set<string>, restore: boolean) {
  const w = s.world;
  const magnet = ids.has('MAGNETIC_STORM'), rain = ids.has('ACID_RAIN');
  const flame = ids.has('HYPEROXIA') ? 1.5 : 1, brittle = ids.has('BRITTLE_GEOLOGY');
  calibrate(w, { rock: brittle ? .5 : 1, flame, magnet: magnet ? 2 : 1 });
  if (!restore) {
    s.explosions.radiusScale *= flame * (brittle ? 1.6 : 1);
    if (flame > 1) s.explosions.velocityScale *= flame;
  }
  // A consuming generator gets one analytical atmosphere setup after the depth gradient is installed.
  const freshAir = () => {
    if (flame > 1) {
      w.depthGradient?.oxygen.fill(1);
      s.atmosphere.oxygen.fill(1);
    }
    if (!ids.has('HYPOXIC_POCKETS')) return;
    for (let i = 0; i < layout.rooms.length; i += 2) {
      const q = layout.rooms[i];
      const width = Math.min(q.width ?? q.w ?? 64, 96), height = Math.min(q.height ?? q.h ?? 32, 48);
      if (Math.abs(q.x + width / 2 - layout.spawn.x) < 120) continue;
      s.atmosphere.seedChamber(q.x, q.y, width, height, .08);
    }
  };
  // Stagger the recharge sweep in narrow stripes. Never serialize or rescan an index at resume time.
  function charge(first: number, end: number) {
    for (let i = first; i < end; i++) {
      const m = w.mat[i];
      if (m === M.METAL || m === M.COPPER || m === M.IRON || m === M.SOLDER) s.chemistry.energize(i, s.ticks);
    }
  }
  if (magnet && !restore) charge(0, w.size);
  if (!restore) freshAir();
  return {
    restoreOxygen() {
      // Climate inlets remember local pockets even when restoring a globally rich atmosphere.
      if (flame === 1 || restore) return;
      w.depthGradient?.oxygen.fill(1);
      s.atmosphere.oxygen.fill(1);
      s.atmosphere.climateInlets.reseed();
    },
    tick(age: number, roll: (limit: number) => number) {
      if (magnet) {
        const row = age % 24;
        charge(Math.floor(row * w.size / 24), Math.floor((row + 1) * w.size / 24));
      }
      if (!rain || age % 36) return;
      for (let n = 0; n < 4; n++) {
        const x = 4 + roll(w.width - 8);
        for (let y = 4; y < w.height - 5; y++) {
          const i = y * w.width + x;
          const roof = w.mat[i - w.width];
          if (w.mat[i] || w.mat[i + w.width] || !roof || M.phase[roof] !== M.SOLID) continue;
          s.brush(x, y, 0, M.ACID);
          break;
        }
      }
    },
  };
}
