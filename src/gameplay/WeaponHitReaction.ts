import type { Enemy } from './EnemyBody';
import { nativeKind } from './enemies/AbyssNativeEnemies';
import { markWeaponContact } from './BattleMarks';

// Normalized impulses on the actual hit target. This is not a terrain explosion or an elemental
// stun: a new recovery window is admitted at most once in 18 ticks, regardless of pellet count.
export function weaponHit(e: Enemy, before: number, x: number, y: number, projectile?: string,
  vx?: number, vy?: number) {
  const loss = Math.max(0, before - e.hp);
  const u = Number.isFinite(vx) && Number.isFinite(vy) ? vx! : e.x + e.width * .5 - x;
  const v = Number.isFinite(vx) && Number.isFinite(vy) ? vy! : e.y + e.height * .5 - y;
  const l = Math.hypot(u,v) || 1, dx = u/l, dy = v/l;
  markWeaponContact(e,x,y,dx,dy,loss,e.dead);
  // Refraction/electrical beams carry no mechanical projectile mass in this model.
  if (!loss || e.dead || !projectile || /BEAM|LASER|LIGHTNING|JET/.test(projectile) || nativeKind(e.kind)) return;
  if (e.tick < (e.impactReady ?? -1)) return;
  const heavy = e.magneticArmor || e.elite || e.width * e.height > 100;
  const speedScale=vx===undefined?1:Math.max(.5,Math.min(1.6,l/5));
  const delta = Math.min(heavy ? .24 : 1.2, loss * 12 * speedScale / (e.width * e.height));
  e.vx = Math.max(-3,Math.min(3,e.vx + delta * dx));
  e.vy = Math.max(-4,Math.min(4,e.vy + delta * (dy - .18)));
  e.impactReady = e.tick + 18;
  if (!heavy && loss >= 3) {
    e.stains.stunTicks = Math.max(e.stains.stunTicks, 6);
    e.charge = 0;
    e.turn = Math.max(e.turn,6);
  }
}
