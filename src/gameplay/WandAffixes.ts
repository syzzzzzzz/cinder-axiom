import * as M from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { SpellTarget } from './WandCatalog';
import { put } from './EnemyTerrain';
import { spreadCritical } from './PhysicalCriticals';

export type WandAffix = 'CINDER_OATH' | 'BRINE_SEAL' | 'OIL_SIGIL' | 'FRACTURED_EDGE' | 'FLUX_WAKE';
export const AFFIX_NAMES: Record<WandAffix, string> = {
  CINDER_OATH: '炽印·燃烧易伤',
  BRINE_SEAL: '盐封·命中洒盐水',
  OIL_SIGIL: '油纹·命中洒原油',
  FRACTURED_EDGE: '裂边·撞墙碎片',
  FLUX_WAKE: '磁葬·击杀释放交流磁脉冲',
};
const order: readonly WandAffix[] = ['CINDER_OATH', 'BRINE_SEAL', 'OIL_SIGIL', 'FRACTURED_EDGE', 'FLUX_WAKE'];
export function gearAffix(h: number, rare: boolean) {
  return rare || h % 3 === 0 ? order[Math.floor(h / 3) % order.length] : undefined;
}
export function affixMana(affix?: WandAffix) {
  return affix === 'BRINE_SEAL' || affix === 'OIL_SIGIL' ? 4 : affix ? 2 : 0;
}
export function affixDamage(affix: WandAffix | undefined, t: SpellTarget) {
  return affix === 'CINDER_OATH' && (t.stains?.burning ?? 0) > 0 ? 1.45 : 1;
}
export function affixImpact(s: SimulationEngine, affix: WandAffix | undefined,
  direct: SpellTarget | undefined, x: number, y: number, prevX: number, prevY: number) {
  if (direct && (affix === 'BRINE_SEAL' || affix === 'OIL_SIGIL')) {
    const m = affix === 'BRINE_SEAL' ? M.BRINE : M.OIL;
    put(s, prevX, prevY, m);
    put(s, prevX, prevY - 1, m);
    put(s, prevX, prevY + 1, m);
  } else if (!direct && affix === 'FRACTURED_EDGE' && x >= 0 && y >= 0 && x < s.world.width &&
    y < s.world.height && s.world.mat[y * s.world.width + x] !== M.AIR &&
    M.phase[s.world.mat[y * s.world.width + x]] === M.SOLID) {
    spreadCritical(s, '碎裂暴击', prevX, prevY + 2);
  }
}
