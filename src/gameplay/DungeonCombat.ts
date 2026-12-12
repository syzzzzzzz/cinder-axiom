import { drawFirstLesson, placeFirstLesson } from './DungeonLesson';
import type { DungeonLab } from './DungeonLab';
import { slamTargets } from './CombatVerbs';
import { EnvironmentalSupplies } from './EnvironmentalSupplies';
import { clearPocketFlights, drawPocketBottles, fillPocketBottle, kickPocketBottle,
  pourPocketBottle, stepPocketBottles, throwPocketBottle } from './PocketBottle';

const supplies = new WeakMap<DungeonLab, EnvironmentalSupplies>();
function floor(d: DungeonLab) {
  clearPocketFlights(d);
  placeFirstLesson(d);
  bind(d, new EnvironmentalSupplies());
}
function bind(d: DungeonLab, loot: EnvironmentalSupplies) {
  supplies.set(d, loot);
  d.enemies.onEnvironmentReward = (x, y) => loot.drop(x, y);
  d.wizard.player.onSlam = (x, y, r) => {
    slamTargets(d.sim, x, y, r, d.enemies.targets);
    d.juice.impact('blast', x, y, 19);
    d.onAudioCue?.('heavy', x, y);
  };
}
function step(d: DungeonLab) {
  stepPocketBottles(d);
  const p = d.wizard.player, w = d.wizard.wands;
  if (supplies.get(d)?.step(d.sim, p, w.slots[w.selected])) {
    d.juice.notify('炼金补给 +生命 / 法力', p.x, p.y);
  }
}
function draw(d: DungeonLab, c: CanvasRenderingContext2D) {
  supplies.get(d)?.draw(c);
  drawPocketBottles(d, c);
  drawFirstLesson(d, c);
}
function handle(d: DungeonLab, code: string) {
  if (d.run.state !== 'playing') return false;
  switch (code) {
    case 'KeyX': d.wizard.player.triggerDive(d.sim); return true;
    case 'KeyF': {
      const p = d.wizard.player;
      if (!p.triggerKick(d.sim, d.enemies.targets)) return true;
      kickPocketBottle(d);
      return true;
    }
    case 'KeyG': fillPocketBottle(d); return true;
    case 'KeyT': throwPocketBottle(d); return true;
    case 'KeyV': pourPocketBottle(d); return true;
    default: return false;
  }
}
export const DungeonCombat = { floor, step, draw, handle, bind, loot: (d: DungeonLab) => supplies.get(d) };
