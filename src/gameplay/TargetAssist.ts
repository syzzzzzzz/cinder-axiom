import type { SimulationEngine } from '../core/SimulationEngine';
import type { SpellTarget } from './WandCatalog';
import { enemyLineOfSight } from './EnemyTerrain';

interface Box { x: number; y: number; width: number; height: number }

/** Select on the firing edge only; never home a projectile or steer a manual drag. */
export function targetAngle(sim: SimulationEngine, view: Box, player: Box & { facing: number },
  enemies: readonly SpellTarget[], core?: SpellTarget) {
  const x = player.x + player.width / 2, y = player.y + 5;
  let result = player.facing < 0 ? Math.PI : 0, best = Infinity;
  function consider(t: SpellTarget) {
    if (t.dead || (t.hp !== undefined && !(t.hp > 0))) return;
    const a = t.x + t.width / 2, b = t.y + t.height / 2;
    if (a < view.x || a >= view.x + view.width || b < view.y || b >= view.y + view.height) return;
    const dx = a - x, dy = b - y, d = Math.hypot(dx, dy);
    if (!(d > 0 && d <= 150)) return;
    const score = d * (dx * player.facing < 0 ? 1.45 : 1);
    if (score < best && enemyLineOfSight(sim, x, y, a, b, true)) {
      best = score;
      result = Math.atan2(dy, dx);
    }
  }
  for (const t of enemies) consider(t);
  if (core) consider(core);
  return result;
}
