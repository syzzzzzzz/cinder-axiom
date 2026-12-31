import { surveyText } from './RegionalExpedition';
import { expandedText } from './ExpandedEvents';
import { english } from './locale';
import type { EventId } from '../gameplay/events/RandomEventRegistry';
import { term } from './messages';
import { ALL_PARTS as PARTS, type PartId } from '../gameplay/ModularWeapons';

export const line = (zh: string, en: string) => english ? en : zh;
const events: Record<EventId, readonly [string, string, string, string]> = {
  ...expandedText,...surveyText,
  thermal_altar: ['热力学献祭坛', 'Heat altar', '点火或献 15 血 · 永久散热', 'Ignite or pay 15 HP: cooling'],
  electrolysis_fountain: ['电解纯化泉', 'Volt spring', '双槽注盐水再通电', 'Brine both cells and shock'],
  hydrostatic_scale: ['静水压天平', 'Head lock', '右槽灌液开启锁舌', 'Fill the right tank'],
  trapped_miner: ['被困矿工', 'Pinned miner', '钻岩/磁吸/下砸 · 忌爆酸', 'Drill, pull or slam. No acid/blasts'],
  unpowered_drone: ['修补机', 'Repair drone', '通电修复地面并充能', 'Energize: mend & refill'],
  acid_trapped_smuggler: ['黑市走私客', 'Smuggler', '用水或碱中和酸池', 'Dilute with water or alkali'],
  bistable_box: ['双稳态盲盒', 'Oil wager', '40 金 · 阀门或爆炸，水防爆', '40g: valve or blast. Flood first'],
  overload_smelter: ['过载熔炼炉', 'Smelter', '熔 2 备件 · 小心飞溅', 'Fuse 2 spares. Stand clear'],
  magnetic_roulette: ['磁极轮盘', 'Spin magnet', '射铁丸 · 金币/精粹/精英', 'Hit with iron: gold/charge/elite'],
  anoxic_obelisk: ['窒息碑', 'Air tithe', '下层回气减半 · 穿甲+35%伤', 'Next: ½ air, pierce +35% dmg'],
  glass_cannon_pact: ['脆壳契约', 'Glass vow', '本局上限−25% · 加射一发', 'Run: −25% HP, +1 shot'],
  greed_oil_curse: ['油污诅咒', 'Greed', '两层渗油 · 双倍金币零件', 'Oily 2 floors: double loot'],
};
export function eventText(id: EventId, hint = false) {
  return events[id][(hint ? 2 : 0) + (english ? 1 : 0)];
}
export const partName = (part: PartId) => english ? part : term(PARTS[part].name);
export const summitName = () => line('圣山 · 风铸回廊', 'Holy Mountain');
export const hybridNames = () => [
  line('热震裂谷', 'Thermal Rift'), line('沉没光棱殿', 'Drowned Prism'),
  line('蚀骨深坑', 'Caustic Pit'), line('激光熔炉', 'Laser Forge'), line('浮油冰海', 'Frozen Slick'),
];
