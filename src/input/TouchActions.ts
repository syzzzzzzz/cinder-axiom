import { faradayTarget } from '../gameplay/DungeonBossHost';
import { actionableContract } from '../gameplay/DungeonInteractionPrompt';
import { nearbyStation } from '../gameplay/DungeonRigging';
import { VaultScene } from '../gameplay/DungeonVaultPlacement';
import type { GameSession } from '../game/GameSession';
import { BOTTLES, ELEMENT_NAMES } from '../gameplay/AlchemyAnvil';
import { throwPocketBottle } from '../gameplay/PocketBottle';
import { targetAngle } from '../gameplay/TargetAssist';
import { interaction } from './TouchState';
export function nearInteraction(s: GameSession) {
  if (!s.isDungeon() || s.pendingStarter) return false;
  const d = s.dungeon;
  if (d.run.state === 'playing' && faradayTarget(d)) return true;
  return interaction(d.run.state === 'playing', s.lore.plaqueAvailable(),
    d.overExit, d.chestNearby, actionableContract(d), !!d.gear.nearby || !!nearbyStation(d) || VaultScene.nearby(d));
}
export function guidedAngle(s: GameSession, assist: boolean) {
  const p = s.wizard.player;
  if (!assist) return p.facing < 0 ? Math.PI : 0;
  return s.isDungeon()
    ? targetAngle(s.sim, s.viewport, p, s.dungeon.enemies.audioTargets, s.dungeon.boss?.core)
    : targetAngle(s.sim, s.viewport, p, [], s.wizard.target);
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
