import { bindBattleActor } from './BattleMarks';
import { stepElite } from './EliteTraits';
import { AIR, BRINE, MAGNET, MERCURY, STICKY_TAR } from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { Enemy } from './EnemyBody';
import { magneticHit, spreadCritical, type Critical } from './PhysicalCriticals';

const conductive = (m: number) => m === MERCURY || m === BRINE;
export function preparePhysicalContact(s: SimulationEngine, e: Enemy, tick: number,
  notice?: (kind: Critical, x: number, y: number) => void) {
  bindBattleActor(s, e);
  const w = s.world, x = Math.floor(e.x + e.width / 2), y = Math.floor(e.y + e.height / 2);
  const foot = Math.floor(e.y + e.height);
  const at = (y: number) => x < 0 || y < 0 || x >= w.width || y >= w.height ? AIR : w.mat[y * w.width + x];
  const surface = at(foot), center = at(y);
  e.wetConductor = conductive(surface) || conductive(center);
  if (e.trait) stepElite(s, e, x, y);
  if (surface === STICKY_TAR || center === STICKY_TAR) e.stains.tarTicks = 90;
  if (surface === MAGNET) e.magneticAnchorTicks = 25;
  else if (e.magneticAnchorTicks > 0) e.magneticAnchorTicks--;
  bindCritical(s, e, notice);
  if ((e.magneticArmor || e.magneticAnchorTicks > 0) && tick - e.lastFluxHit > 18 && magneticHit(s, x, y)) {
    e.lastFluxHit = tick;
    e.vy -= 0.8;
    e.hurt(11, '环境涡流');
  }
}

export function bindCritical(s: SimulationEngine, e: Enemy,
  notice?: (kind: Critical, x: number, y: number) => void) {
  if (!e.onCritical) {
    e.onCritical = kind => {
      const a = e.x + e.width / 2, b = e.y + e.height / 2;
      if (e.tick - e.lastCriticalTick < 12) return;
      e.lastCriticalTick = e.tick;
      notice?.(kind, a, b);
      spreadCritical(s, kind, a, b);
    };
  }
}
