import type { BossCrucible } from './BossCrucible';
import type { DungeonLab } from './DungeonLab';
import type { SimulationEngine } from '../core/SimulationEngine';
import { enemyLineOfSight } from './EnemyTerrain';
import type { Enemy } from './EnemyBody';

import type { SensoryKind } from '../game/SensoryDirector';
export type DungeonCue = import('./bosses/BossDramaScript').DramaCue |
  SensoryKind | 'reloadRig' | 'essence' | 'dash' | 'chest' |
  'chain' | 'slam' | 'bossDefeat' | 'heavy';

export function physicalNotice(label: string): DungeonCue | undefined {
  switch (label) {
    case '爆燃暴击': return 'critFire';
    case '感电暴击': return 'critArc';
    case '碎裂暴击': return 'critBrittle';
    case '涡流过载': return 'critFlux';
  }
}
export function bindSpellCues(d: DungeonLab) {
  d.wizard.wands.programs.onAction = (_event, result) => {
    if (result.card === 'RAIL_IMPULSE' && result.impulse > 0) d.onAudioCue?.('rail', result.x, result.y);
  };
}

export function bossAudio(dungeon: DungeonLab, boss: Pick<BossCrucible, 'onCue' | 'x' | 'y'>) {
  boss.onCue = (kind, x = boss.x, y = boss.y) => {
    if (kind === 'charge') dungeon.wizard.player.onDangerCue?.('attack');
    else if (kind === 'chain' || kind === 'slam') {
      dungeon.juice.impact('blast',x,y,30);
      dungeon.onAudioCue?.(kind,x,y);
    } else if (kind === 'death') dungeon.onAudioCue?.('bossDefeat',x,y);
  };
}

/** Reuse a single reading per session; off-camera, dead and occluded mobs do not drive music. */
export function readThreat(mobs: readonly Enemy[], px: number, py: number,
  view: {x:number;y:number;width:number;height:number}, sim: SimulationEngine,
  out: {eliteCount?:number;enemyCount:number;nearestEnemy:number;hit:boolean}, hits: WeakMap<Enemy,number>) {
  out.eliteCount=0; out.enemyCount = 0; out.nearestEnemy = Infinity; out.hit = false;
  for (const e of mobs) {
    const x = e.x + e.width / 2, y = e.y + e.height / 2;
    if (e.dead || x < view.x || x >= view.x + view.width || y < view.y || y >= view.y + view.height) continue;
    if (!enemyLineOfSight(sim,px,py,x,y)) continue;
    out.enemyCount++;
    if(e.elite)out.eliteCount++;
    out.nearestEnemy = Math.min(out.nearestEnemy,Math.hypot(x-px,y-py));
    if (e.lastPlayerHitTick < 0 || hits.get(e) === e.lastPlayerHitTick) continue;
    hits.set(e,e.lastPlayerHitTick);
    if (e.tick - e.lastPlayerHitTick <= 10) out.hit = true;
  }
}
