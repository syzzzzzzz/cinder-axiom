import * as M from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import { electromagneticFor } from '../physics/ElectromagneticCoupling';
import { enemyLineOfSight, put } from './EnemyTerrain';

export type Critical = '爆燃暴击' | '感电暴击' | '碎裂暴击' | '涡流过载';
export type PhysicalHit = 'heat' | 'arc' | 'impact' | 'flux' | 'other';
type Surface = {
  oiled: number; tarTicks: number; wet: number; brittleTicks: number;
  conductive?: boolean; anchored?: boolean; magneticArmor?: boolean;
};
export function classifyPhysicalHit(source: string, projectile?: string): PhysicalHit {
  switch (projectile ?? source) {
    case 'FIREBALL': case 'THERMITE_LANCE': case '火焰': case '熔岩': case '环境铝热剂': return 'heat';
    case 'CHAIN_LIGHTNING': case '电击': case '环境电弧': case '环境电极': return 'arc';
    case '踢击': case '下砸': case '环境碎片': case '环境落石': case '环境断链':
    case '环境爆燃': case '高速碎晶': case '冰屑': case 'RAIL_IMPULSE': return 'impact';
    case '环境涡流': case 'FLUX_PULSE': return 'flux';
    default: return 'other';
  }
}
export function physicalCritical(s: Surface, hit: PhysicalHit, conductive = s.conductive,
  anchored = s.anchored, magneticArmor = s.magneticArmor): Critical | undefined {
  if (hit === 'impact' && s.brittleTicks > 0) return '碎裂暴击';
  if (hit === 'heat' && (s.oiled > 8 || s.tarTicks > 0)) return '爆燃暴击';
  if (hit === 'arc' && (s.wet > 15 || conductive)) return '感电暴击';
  if (hit === 'flux' && (anchored || magneticArmor)) return '涡流过载';
}
export function magneticHit(sim: SimulationEngine, x: number, y: number) {
  const field = electromagneticFor(sim.world);
  if (!field) return false;
  const { rate } = field.magnetic.flux({ x0: x - 2, x1: x + 2, y0: y - 2, y1: y + 2 });
  return Math.abs(rate) > 0.28;
}
export function spreadCritical(sim: SimulationEngine, kind: Critical, x: number, y: number) {
  if (kind === '爆燃暴击') {
    for (let d = -5; d <= 5; d++) {
      if (!enemyLineOfSight(sim, x, y, x + d, y - 1)) continue;
      put(sim, x + d, y - 1, M.FIRE);
    }
  }
  if (kind === '碎裂暴击') {
    const w = sim.world;
    for (let d = -3; d <= 3; d++) {
      const bx = Math.floor(x + d), by = Math.floor(y - 2);
      if (sim.particles.count >= sim.particles.budget || bx < 0 || bx >= w.width || by < 0) break;
      if (w.mat[by * w.width + bx] !== M.AIR) continue;
      put(sim, bx, by, M.ICE);
      sim.particles.lift(by * w.width + bx, d * 1.15, -2.5 + Math.abs(d) * 0.2);
    }
  }
}
