import type { Modifier, Projectile } from './Wands';
export const perks = () => ({ fireWard: false, insulated: false, jetTank: false, lifesteal: false });
export const perkCards: Record<keyof ReturnType<typeof perks>, [string, string]> = {
  fireWard: ['火焰护符', '减轻火焰伤害'],
  insulated: ['绝缘斗篷', '抵御电击'],
  jetTank: ['轻盈羽翼', '提升飞行续航'],
  lifesteal: ['生命汲取', '通过环境击败敌人时恢复生命'],
};
export const starterMods = (): Modifier[] => ['NONE', 'TRIPLE_CAST', 'TRIGGER_LIGHTNING', 'FLAME_TRAIL'];
export const starterShots = (): Projectile[] => ['FIREBALL', 'SPARK_BOLT', 'OIL_FLASK'];
export const shots: Projectile[] = ['ACID_FLASK', 'MINING_LASER', 'CHAIN_LIGHTNING'];
export const gear = [
  ['reservoir', '扩容杖芯', '提高当前法杖的魔力上限和恢复速度'],
  ['quick', '速咏杖芯', '缩短当前法杖的施法和充能间隔'],
  ['focus', '聚焦杖芯', '减少当前法杖的散射，增强魔力恢复'],
] as const;
export function hash(s: string) {
  let a = 2166136261;
  for (let i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619);
  return a >>> 0;
}
