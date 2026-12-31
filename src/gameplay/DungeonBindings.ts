import { bindBattleCue } from './BattleMarks';
import { raid } from './HolyMarket';
import { contactEvent } from './events/RandomEventSolvers';
import { CRYSTAL, ICE } from '../core/materials';
import { emitDiscovery } from '../progression/DiscoverySignals';
import { bindAscension } from './Ascension';
import { bindSpellCues, physicalNotice } from './DungeonAudioCues';
import type { DungeonLab } from './DungeonLab';

export function bindCombatNotifications(d: DungeonLab, onBreach: () => void) {
  const p = d.wizard.player; bindSpellCues(d);
  bindAscension(d);
  bindBattleCue(d.sim,(kind,x,y) => d.onAudioCue?.(kind,x,y));
  d.wizard.wands.onFixture = (x, y, rig) => {
    contactEvent(d, x, y, rig);
    raid(d, x, y, rig);
  };
  d.sim.explosions.onImpact = (kind, x, y, strength, radius) => {
    d.juice.impact(kind, x, y, strength);
    if (kind === 'blast') {
      contactEvent(d, x, y, {}, radius ?? 1);
      d.enemies.wave(d.sim,p,x,y,radius??0);
      p.recordNearbyBlast(x, y, strength);
      d.contraptions?.damageAt(x, y, radius ?? 0, strength);
      d.boss?.blast(x,y,radius ?? 0,strength);
    }
  };
  d.wizard.wands.onNotice = (text, x, y) => {
    if (text === 'WET CRIT!') {
      d.juice.impact('blast',x,y,21);
      d.onAudioCue?.('critArc',x,y);
    }
    d.juice.notify(text, x, y);
  };
  d.enemies.onNotice = (text, x, y) => {
    if (text === 'BREACH KILL! +3x GOLD') {
      onBreach();
      emitDiscovery(d.sim.world,'D01');
      d.juice.impact('breach', x, y, 42);
    }
    d.juice.notify(text, x, y); const cue = physicalNotice(text); if (cue) d.onAudioCue?.(cue,x,y);
  };
  d.enemies.onWarning = k => p.onDangerCue?.(k === 'stone' || k === 'frost' || k === 'hiss' ? k : 'attack');
  d.sim.particles.onShardContact = (x, y, speed, mat) => {
    if (d.enemies.shardContact(x, y, speed, mat)) return true;
    if (
      (mat === CRYSTAL || mat === ICE) &&
      speed > 2 &&
      x >= p.x &&
      x < p.x + p.width &&
      y >= p.y &&
      y < p.y + p.height
    )
      return p.hurt(Math.min(14, speed * 2.5), mat === CRYSTAL ? '高速碎晶' : '冰屑');
    return false;
  };
}
