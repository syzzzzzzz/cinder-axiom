import { english } from './locale';

const pair = (zh: string, en: string) => english ? en : zh;
export const abyssLabels = {
  HYPEROXIA: pair('富氧狂燃大气', 'Oxygen rush'),
  MAGNETIC_STORM: pair('超导地磁暴', 'Geomagnetic storm'),
  ACID_RAIN: pair('酸雨渗漏', 'Caustic seep'),
  BRITTLE_GEOLOGY: pair('脆性地质层', 'Faulted rock'),
  THERMAL_SIPHON: pair('热能虹吸过载', 'Thermal siphon'),
  HYPOXIC_POCKETS: pair('低压缺氧口袋', 'Airless pockets'),
};
export const abyssBriefs = {
  HYPEROXIA: pair('火爆增强，散热减慢', 'Hotter fire, slower cooling'),
  MAGNETIC_STORM: pair('金属带电，磁力翻倍', 'Live metal, double pull'),
  ACID_RAIN: pair('洞顶漏酸，腐穿薄台', 'Acid eats through ledges'),
  BRITTLE_GEOLOGY: pair('岩层半强度，塌方更远', 'Half-strength rock, wider collapse'),
  THERMAL_SIPHON: pair('高热提前，过载反噬', 'Early heat bonus, overload hurts'),
  HYPOXIC_POCKETS: pair('破壁通风，逃离暗区', 'Vent dark pockets to breathe'),
};
