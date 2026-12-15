import { noteProgramLoot } from './meta/CombatWitness';
import { originalPlan } from './WandRoute';
import { rigStats } from "./ModularWeapons";
import type { Wands } from './Wands';
import type { Projectile, WandSlot } from './WandCatalog';

// Keep the inventory packed. Empty positions are capacity, not dummy wands with a hidden attack.
export const BELT_SIZE = 4;
export const APPRENTICE_WAND = '学徒符杖';
const labels: Record<Projectile, string> = {
  SPARK_BOLT: '火矢 · 点油打怪',
  MINING_LASER: '光束 · 长按破岩',
  FIREBALL: '火球 · 爆燃清群',
  CHAIN_LIGHTNING: '闪电 · 沿水连击',
  WATER_FLASK: '水瓶 · 灭火导电',
  OIL_FLASK: '油瓶 · 铺油助燃',
  ACID_FLASK: '酸瓶 · 蚀穿岩壁',
  THERMITE_LANCE: '铝热 · 熔穿铁板',
  CRYO_JET: '冷雾 · 冻水架桥',
  TAR_WEB: '焦油 · 黏住敌人',
  ETHER_BOMB: '雾弹 · 遇火闪爆',
  MUD_GLOB: '泥球 · 堆墙挡路',
  PRISM_BEAM: '棱光 · 折射分束',
};
export function wandLabel(w: WandSlot) {
  if (w.rig) return rigStats(w.rig).name;
  if (originalPlan(w)) return w.name;
  if (w.program) return w.program[0] === 'ON_TIMER' ? '符阵 · 定时触发' : '符阵 · 命中触发';
  if (w.name === APPRENTICE_WAND) return APPRENTICE_WAND;
  if (w.projectile === 'SPARK_BOLT') {
    if (w.modifier === 'TRIGGER_LIGHTNING') return '电矢 · 命中放电';
    if (w.modifier === 'POWDER_PACK') return '火矢 · 附带爆破';
    if (w.modifier === 'TIMED_SPARK') return '火矢 · 延时引爆';
  }
  return labels[w.projectile];
}
export function wandColor(w: WandSlot) {
  if (w.rig) return rigStats(w.rig).color;
  if (originalPlan(w)) return w.name;
  if (w.program) return '#e5b1ff';
  switch (w.projectile) {
    case 'MINING_LASER': case 'CRYO_JET': case 'WATER_FLASK': return '#75edff';
    case 'SPARK_BOLT': return w.modifier === 'TRIGGER_LIGHTNING' ? '#c6b4ff' : '#ffad61';
    case 'FIREBALL': case 'THERMITE_LANCE': return '#ff935e';
    case 'ACID_FLASK': case 'ETHER_BOMB': return '#b5f791';
    case 'PRISM_BEAM': case 'CHAIN_LIGHTNING': return '#c6b4ff';
    default: return '#ffda84';
  }
}

export function equipLoot(wands: Wands, wand: WandSlot) {
  const empty = wands.slots.length < BELT_SIZE;
  // Equipping a relic always switches the active weapon. Preserve the physical rigs and
  // paid-for parts when both relic slots are occupied and the current grip is a rig.
  const selected = wands.slots[wands.selected];
  const index = empty ? wands.slots.length : selected.rig ?
    wands.slots.findIndex(s => !s.rig) : wands.selected;
  if (index === -1) return -1;
  noteProgramLoot(wand);
  wands.swapLoot(index, wand);
  return index;
}
