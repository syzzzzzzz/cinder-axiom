import { nearbyStation } from '../gameplay/DungeonRigging';
import { VaultScene } from '../gameplay/DungeonVaultPlacement';
import type { GameSession } from '../game/GameSession';
import { BOTTLES, ELEMENT_NAMES } from '../gameplay/AlchemyAnvil';
import { throwPocketBottle } from '../gameplay/PocketBottle';
import { enemyLineOfSight } from '../gameplay/EnemyTerrain';
import { interaction } from './TouchState';
export function nearInteraction(s: GameSession) {
  if (!s.isDungeon() || s.pendingStarter) return false;
  const d = s.dungeon;
  return interaction(d.run.state === 'playing', s.lore.plaqueAvailable(),
    d.overExit, d.chestNearby, !!d.nearContract, !!d.gear.nearby || !!nearbyStation(d) || VaultScene.nearby(d));
}
export function guidedAngle(s: GameSession, assist: boolean) {
  const p = s.wizard.player, x = p.x + p.width / 2, y = p.y + p.height / 2;
  let result = p.facing < 0 ? Math.PI : 0, best = Infinity;
  if (!assist) return result;
  const v = s.viewport;
  function consider(t: {x:number;y:number;width:number;height:number;dead?:boolean}) {
    const a = t.x + t.width / 2, b = t.y + t.height / 2, dx = a - x, dy = b - y, d = Math.hypot(dx, dy);
    if (t.dead || a < v.x || a >= v.x + v.width || b < v.y || b >= v.y + v.height || d > 150) return;
    const score = d * (dx * p.facing < 0 ? 1.45 : 1);
    if (score < best && enemyLineOfSight(s.sim, x, y, a, b)) { best = score; result = Math.atan2(dy, dx); }
  }
  if (!s.isDungeon()) consider(s.wizard.target);
  else {
    for (const t of s.dungeon.enemies.audioTargets) consider(t);
    if (s.dungeon.boss) consider(s.dungeon.boss.core);
  }
  return result;
}
export function touchFlask(s: GameSession) {
  let index = 0;
  function choose(advance: boolean) {
    const inv = s.dungeon.run.anvil.bottles;
    for (let i = 0; i < BOTTLES.length; i++) {
      const next = (index + i + Number(advance)) % BOTTLES.length;
      if (inv[BOTTLES[next]]) { index = next; return BOTTLES[next]; }
    }
  }
  return {
    cycle() { choose(true); },
    throw() { const item = choose(false); return throwPocketBottle(s.dungeon, item); },
    label() { const item = choose(false); return item ? ELEMENT_NAMES[item] + '×' + s.dungeon.run.anvil.bottles[item]
      : '空瓶'; },
  };
}
