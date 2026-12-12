import * as M from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { Enemy } from './EnemyBody';
import { put } from './EnemyTerrain';
import type { PhysicalHit } from './PhysicalCriticals';

export const traits = ['法拉第铁甲', '自燃体', '导电体', '电解水银核'] as const;
export type Trait = typeof traits[number];
const colors = ['#b6baff', '#ff9463', '#8ef8ff', '#fcdd82'];
const weakness = ['磁通', '浇水', '湿电', '低温'];
export function eliteScale(e: Enemy, hit: PhysicalHit, directSpell: boolean) {
  switch (e.trait) {
    case '法拉第铁甲': return hit === 'flux' ? 1.25 : directSpell && hit !== 'impact' ? .32 : 1;
    case '自燃体': return e.wet >= 20 ? 1.65 : hit === 'heat' ? .25 : 1;
    case '导电体': return hit === 'arc' && (e.wetConductor || e.wet > 15) ? 1.8 : 1;
    case '电解水银核': return e.stains.brittleTicks ? 1.5 : hit === 'arc' ? .5 : 1;
    default: return 1;
  }
}

export function stepElite(s: SimulationEngine, e: Enemy, x: number, y: number) {
  if (e.trait === '自燃体' && e.tick % 25 === 0 && e.wet < 20 && !e.stains.coolantContact) {
    put(s, x, e.y - 1, M.FIRE);
  }
  if (e.trait === '导电体' && e.tick % 36 === 0 && (e.wetConductor || e.wet > 15)) {
    put(s, x, e.y - 1, M.SPARK);
  }
  // One finite charge of mercury. Every emission is a real conductive parcel.
  if (e.trait === '电解水银核' && e.mercuryStock && !e.stains.brittleTicks && e.tick % 18 === 0) {
    const px = x + (e.tick % 36 ? 1 : -1) * e.width;
    if (s.world.mat[y * s.world.width + px] !== M.AIR || px < 0 || px >= s.world.width) return;
    put(s, px, y, M.MERCURY);
    if (s.world.mat[y * s.world.width + px] === M.MERCURY) e.mercuryStock--;
  }
}

export function drawEliteTraits(ctx: CanvasRenderingContext2D, targets: readonly Enemy[]) {
  ctx.save();
  ctx.font = '8px system-ui';
  ctx.textAlign = 'center';
  for (const e of targets) {
    if (!e.trait || e.dead) continue;
    const index = traits.indexOf(e.trait), x = Math.round(e.x + e.width / 2), y = Math.floor(e.y) - 7;
    ctx.fillStyle = '#101224cd';
    ctx.fillRect(x - 35, y - 8, 70, 10);
    ctx.fillStyle = colors[index];
    ctx.fillText(e.trait + ' · ' + weakness[index], x, y);
  }
  ctx.restore();
}
