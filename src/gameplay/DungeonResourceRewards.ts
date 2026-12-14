import type { DungeonLab } from './DungeonLab';

export interface ShrineVitality {
  hp: number;
  maxHp?: number;
  growHealth?: (amount: number) => boolean;
  heal?: (amount: number) => number;
}

export function forgeVitality(player: ShrineVitality, modular: boolean) {
  if (modular) player.growHealth?.(8);
  const max = player.maxHp ?? 100, restore = Math.ceil(max / 2);
  if (player.heal) player.heal(restore);
  else player.hp = Math.min(max, player.hp + restore);
}

export function chestVitality(d: DungeonLab, chest: {x: number; y: number} | undefined, first: boolean) {
  if (!chest) return;
  const vault = d.tower?.vault, relic = vault?.open && chest.x === vault.reward.x && chest.y === vault.reward.y;
  if (!relic && (d.run.floor !== 1 || !first)) return;
  const gain = relic ? 14 : 6, player = d.wizard.player;
  if (!player.growHealth(gain)) return;
  if (relic) player.reinforceShell();
  d.juice.notify(`${relic ? '密库护壳' : '炼金晶核'} · +${gain} 生命上限`, chest.x, chest.y - 8);
}

export function environmentVitality(d: DungeonLab, count: number) {
  if (count <= 0) return;
  const player = d.wizard.player;
  player.recoverMomentum(Math.min(36, count * 14));
  player.salvageWound(Math.min(.85, count * .5));
  if (d.run.perks.lifesteal) player.heal(4 * count);
}
