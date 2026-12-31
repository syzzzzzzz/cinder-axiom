import { ELEMENT_IDS, ELEMENT_STATS, isElement, type ElementId } from './ElementSpellStats';
import type { Amp } from './WandChains';
/** Supported loadouts and timing values. Cast delays are fixed ticks, not milliseconds. */
export const MODIFIERS = [
  'NONE',
  'TRIPLE_CAST',
  'TRIGGER_LIGHTNING',
  'FLAME_TRAIL',
  'WET_CRIT',
] as const;
export const PROJECTILES = [
  'SPARK_BOLT',
  'FIREBALL',
  'OIL_FLASK',
  'ACID_FLASK',
  'MINING_LASER',
  'CHAIN_LIGHTNING',
] as const;
export const ALL_PROJECTILES = [...PROJECTILES, 'WATER_FLASK', ...ELEMENT_IDS] as const;
export const ROLE_MODS = ['POWDER_PACK','SHARD_IMPACT','ETHER_PRIMER','TIMED_SPARK'] as const;
export type Modifier = (typeof MODIFIERS)[number] | typeof ROLE_MODS[number] | 'OIL_PRIMER';
export type Projectile = (typeof PROJECTILES)[number] | 'WATER_FLASK' | ElementId;
export const MODIFIER_NAMES: Record<Modifier, string> = {
  NONE: '常规触发',
  POWDER_PACK:'炸药包', SHARD_IMPACT:'碎晶冲击', ETHER_PRIMER:'乙醚雾弹', TIMED_SPARK:'定时火星',
  OIL_PRIMER: '油引信 · 遇油完整爆燃',
  TRIPLE_CAST: '三重施法',
  TRIGGER_LIGHTNING: '命中触电',
  FLAME_TRAIL: '烈焰尾迹',
  WET_CRIT: '潮湿暴击',
};
export const PROJECTILE_NAMES: Record<Projectile, string> = {
  SPARK_BOLT: '火花弹',
  FIREBALL: '火球',
  OIL_FLASK: '油瓶',
  WATER_FLASK: '水瓶',
  THERMITE_LANCE: '铝热穿甲弹',
  CRYO_JET: '液氮喷流',
  TAR_WEB: '粘性焦油网',
  ETHER_BOMB: '乙醚雾弹',
  MUD_GLOB: '筑墙泥球',
  PRISM_BEAM: '折射聚光束',
  ACID_FLASK: '酸瓶',
  MINING_LASER: '采矿光束',
  CHAIN_LIGHTNING: '连锁闪电',
};
export interface SpellTarget {
  readonly combatant?: boolean;
  readonly wetConductor?: boolean;
  readonly magneticArmor?: boolean;
  readonly magneticAnchorTicks?: number;
  readonly hp?: number;
  x: number;
  y: number;
  width: number;
  height: number;
  wet: number;
  stains?: { oiled: number; burning?: number; brittleTicks?: number; tarTicks?: number };
  vx?: number;
  vy?: number;
  dead?: boolean;
  onRigImpact?(rig: import('./ModularWeapons').Rig): void;
  onShock?(): void;
  onFlux?(x: number, y: number, rate: number): void;
  onMagnet?(): void;
  onFieldHeat?(x:number,y:number,dose:number,kind:'eddy'|'joule'):void;
  containsPoint?(x: number, y: number): boolean;
  hitAt?(x: number, y: number, amount: number, source: string, projectile?: string, vx?:number, vy?:number): void;
  hurt(amount: number, source: string, projectile?: string): void;
}
export interface WandSlot {
  rig?: import("./ModularWeapons").Rig;
  charge?: number;
  heat?: number;
  overheated?: boolean;
  aliquot?: number;
  oilReserve?: number;
  aliquotMaterial?: number;
  program?: readonly import('./WandProgram').ProgramCard[];
  rarity?: 'common' | 'uncommon' | 'rare';
  affix?: import('./WandAffixes').WandAffix;
  origin?: import('../lore/ArtifactInscription').WandOrigin;
  infusion?: { element: 'THERMITE' | 'CRYO_GEL' | 'ETHER' | 'STICKY_TAR' | 'OIL'; remaining: number };
  amplifier: Amp;
  name: string;
  modifier: Modifier;
  projectile: Projectile;
  castDelay: number;
  rechargeTime: number;
  manaMax: number;
  manaRegen: number;
  spread: number;
  mana: number;
  burst: number;
  remaining: number;
  cooldown: number;
}
export const wand = (
  name: string,
  modifier: Modifier,
  projectile: Projectile,
  castDelay: number,
  rechargeTime: number,
  manaMax: number,
  manaRegen: number,
  spread: number,
  burst: number,
): WandSlot => ({
  name,
  amplifier: 'BALANCED',
  modifier,
  projectile,
  castDelay,
  rechargeTime,
  manaMax,
  manaRegen,
  spread,
  mana: manaMax,
  burst,
  remaining: burst,
  cooldown: 0,
});
export const defaults = () => [
  wand('琥珀枝', 'TRIPLE_CAST', 'OIL_FLASK', 15, 42, 150, 26, 2, 3),
  wand('霜纹杖', 'TRIGGER_LIGHTNING', 'SPARK_BOLT', 7, 28, 95, 32, 1, 5),
  wand('余烬杖', 'FLAME_TRAIL', 'FIREBALL', 20, 54, 160, 24, 3, 2),
];
export const castDelayTicks = (w: WandSlot) =>
  isElement(w.projectile) ? ELEMENT_STATS[w.projectile].delay * 60 : w.castDelay;
export const wandSpread = (w: WandSlot) =>
  w.amplifier === 'STABLE_FOCUS' ? 0 : isElement(w.projectile) ? ELEMENT_STATS[w.projectile].spread : w.spread;
function elemental(id: ElementId, gravity: number, r: number, g: number, b: number) {
  const s = ELEMENT_STATS[id];
  return [s.mana, s.damage, s.speed ? s.speed / 60 : 1, gravity, s.range, r, g, b] as const;
}
// mana cost, damage, px/tick, gravity, maximum distance, emissive RGB.
export const spells: Record<
  Projectile,
  readonly [number, number, number, number, number, number, number, number]
> = {
  THERMITE_LANCE: elemental('THERMITE_LANCE', 0.012, 255, 154, 64),
  CRYO_JET: elemental('CRYO_JET', 0.028, 100, 224, 245),
  TAR_WEB: elemental('TAR_WEB', 0.044, 143, 89, 120),
  ETHER_BOMB: elemental('ETHER_BOMB', 0.063, 180, 225, 142),
  MUD_GLOB: elemental('MUD_GLOB', 0.059, 150, 115, 72),
  PRISM_BEAM: elemental('PRISM_BEAM', 0, 192, 160, 255),
  SPARK_BOLT: [4, 8, 5, 0, 180, 255, 152, 51],
  FIREBALL: [22, 28, 2.9, 0.034, 165, 255, 103, 35],
  WATER_FLASK: [7, 2, 2.9, 0.055, 135, 82, 181, 246],
  OIL_FLASK: [9, 3, 2.9, 0.055, 135, 249, 178, 58],
  ACID_FLASK: [12, 4, 2.9, 0.055, 135, 114, 255, 86],
  MINING_LASER: [8, 9, 1, 0, 56, 61, 231, 255],
  CHAIN_LIGHTNING: [18, 12, 1, 0, 89, 110, 199, 255],
};
