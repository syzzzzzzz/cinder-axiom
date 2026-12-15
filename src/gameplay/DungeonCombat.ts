import { carryGood } from './HolyMarket';
import { contactEvent } from './events/RandomEventSolvers';
import { drawAscension } from './Ascension';
import { onDash } from './AscensionPowers';
import { drawEncounterTrail } from './EncounterTrail';
import { reducedMotion } from '../ui/MotionPreference';
import { drawBattleMarks, markEnvironmentalKill, resetBattleMarks } from './BattleMarks';
import { placeFirstLesson } from './DungeonLesson';
import type { DungeonLab } from './DungeonLab';
import { slamTargets } from './CombatVerbs';
import { EnvironmentalSupplies } from './EnvironmentalSupplies';
import { clearPocketFlights, drawPocketBottles, fillPocketBottle, kickPocketBottle,
  pourPocketBottle, stepPocketBottles, throwPocketBottle } from './PocketBottle';

const supplies = new WeakMap<DungeonLab, EnvironmentalSupplies>();
function floor(d: DungeonLab) {
  clearPocketFlights(d); resetBattleMarks(d.sim);
  placeFirstLesson(d);
  bind(d, new EnvironmentalSupplies());
}
function bind(d: DungeonLab, loot: EnvironmentalSupplies) {
  supplies.set(d, loot);
  d.enemies.onEnvironmentReward = (x, y, multiplier = 2) => {
    loot.drop(x, y); markEnvironmentalKill(d.sim, x, y, multiplier);
  };
  d.wizard.player.onSlam = (x, y, r, strength) => {
    contactEvent(d, x, y, {}, 0, r);
    slamTargets(d.sim, x, y, r, d.enemies.targets, undefined, strength);
    d.juice.impact('blast', x, y, 19 * strength);
    d.onAudioCue?.('heavy', x, y);
  };
}
function step(d: DungeonLab) {
  stepPocketBottles(d);
  const p = d.wizard.player, w = d.wizard.wands;
  if (supplies.get(d)?.step(d.sim, p, w.slots[w.selected])) {
    d.juice.notify(w.slots[w.selected].rig ? '炼金补给 +生命 / 蓄能' : '炼金补给 +生命 / 法力', p.x, p.y);
  }
}
function bossWaves(d: DungeonLab, c: CanvasRenderingContext2D) {
  const j = d.enemies.deaths;
  if (j.bossAge < 0) return;
  c.save();
  c.lineWidth = 1;
  for (let n = 0; n < j.bossWaves; n++) {
    const t = j.bossAge - n * 3, r = 8 + 10 * t;
    c.globalAlpha = Math.max(0.12, .82 - t * .075) * (reducedMotion() ? .34 : 1);
    for (let k = 0; k < 3; k++) {
      c.strokeStyle = k === 0 ? '#a3edff' : k === 1 ? '#d7aeff' : '#ffc77a';
      c.beginPath();
      const a = k * Math.PI * 2 / 3 + t * .09;
      c.arc(j.bossX + k - 1, j.bossY, r + k * 2, a, a + 1.84);
      c.stroke();
    }
  }
  c.restore();
}
function draw(d: DungeonLab, c: CanvasRenderingContext2D) {
  supplies.get(d)?.draw(c); drawBattleMarks(d.sim, c);
  drawPocketBottles(d, c);
  drawAscension(d, c);
  bossWaves(d, c);
  drawEncounterTrail(d, c);
}
function handle(d: DungeonLab, code: string) {
  if (d.run.state !== 'playing') return false;
  switch (code) {
    case 'AirSlam': return d.wizard.player.triggerDive(d.sim, true);
    case 'DashKick': {
      const p = d.wizard.player, wasRolling = p.rolling;
      if (!p.triggerDashKick(d.sim, d.enemies.targets)) return false;
      if (!wasRolling) {
        onDash(d);
        d.onAudioCue?.('dash', p.x, p.y);
      }
      kickPocketBottle(d);
      return true;
    }
    case 'KeyX': d.wizard.player.triggerDive(d.sim); return true;
    case 'KeyF': {
      const p = d.wizard.player;
      if (!p.triggerKick(d.sim, d.enemies.targets)) return true;
      kickPocketBottle(d);
      return true;
    }
    case 'KeyG': if (!carryGood(d)) fillPocketBottle(d); return true;
    case 'KeyT': throwPocketBottle(d); return true;
    case 'KeyV': pourPocketBottle(d); return true;
    default: return false;
  }
}
export const DungeonCombat = { floor, step, draw, handle, bind, loot: (d: DungeonLab) => supplies.get(d) };
