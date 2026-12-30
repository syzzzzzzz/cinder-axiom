import { refreshWeapon } from './RigEnergy';
import { AIR, OIL, STICKY_TAR } from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { DungeonLab } from './DungeonLab';
import type { Enemy } from './EnemyBody';
import type { Shot } from './ShotPool';
import type { Projectile, SpellTarget } from './WandCatalog';
import { strikeCrack } from './WandChains';
import { put } from './EnemyTerrain';
import { clear } from './PocketBottlePhysics';

import { PORTABLE_WELDER } from './PartsInventory';

export const powers: readonly { id: string; title: string; description: string }[] = [
  { id: PORTABLE_WELDER, title: '便携炼金焊台', description: '本局无需回安全点，可在野外改装结构和恢复配方。' },
  { id: 'double', title: '双重齐射', description: '火矢、火球一发变两发，不额外耗能。' },
  { id: 'pyre', title: '余烬葬礼', description: '敌人倒下时爆燃，附近的敌人也会受伤。' },
  { id: 'circuit', title: '引雷回路', description: '火矢、火球打中水或金属，沿路电击潮湿敌人。' },
  { id: 'hammer', title: '冲锤弹头', description: '火矢、火球飞得更快，击退敌人；火矢能震碎一排裂砖。' },
  { id: 'slick', title: '翻滚留油', description: '翻滚时在身后泼油，回身点火阻断追兵。' },
  { id: 'rapid', title: '法力过载', description: '按住急射火矢或火球，每发消耗双倍法力。' },
  { id: 'pierce', title: '穿阵火矢', description: '火矢穿过敌人，一箭打穿整排，遇墙才停。' },
  { id: 'tar', title: '焦油缚足', description: '火矢挂上黏焦油，拖慢敌人，再用火球引爆。' },
  { id: 'siphon', title: '猎魂换膛', description: '击杀即充满手中战斗杖的能量，并清除装填等待。' },
];

// Limit firepower multipliers to combat carriers. Never duplicate a flask, a blast tool,
// a paid trigger program, a mining beam or an infusion ticket.
export const isBolt = (p: Projectile) => p === 'SPARK_BOLT' || p === 'FIREBALL';
export function arcCells(s: Shot, owned: readonly string[]) {
  if (s.p === 'CHAIN_LIGHTNING') return 260;
  if (s.m === 'TIMED_SPARK') return 0;
  if (isBolt(s.p) && owned.includes('circuit')) return 192;
  if (s.m === 'TRIGGER_LIGHTNING') return 125;
  return s.p === 'SPARK_BOLT' ? 8 : 0;
}

export function boltContact(owned: readonly string[], sim: SimulationEngine, s: Shot,
  x: number, y: number, target?: SpellTarget) {
  if (!isBolt(s.p)) return;
  if (!target) {
    if (s.p !== 'SPARK_BOLT') return;
    strikeCrack(sim, x, y, s.vx, s.vy);
    if (!owned.includes('hammer')) return;
    const horizontal = Math.abs(s.vx) > Math.abs(s.vy), w = sim.world;
    for (let sign = -1; sign <= 1; sign += 2) {
      const a = x + (horizontal ? 0 : sign), b = y + (horizontal ? sign : 0);
      if (a >= 0 && b >= 0 && a < w.width && b < w.height) strikeCrack(sim, a, b, s.vx, s.vy);
    }
    return;
  }
  if (target.dead || !target.combatant) return;
  if (owned.includes('hammer')) {
    const push = 3.2 / (Math.hypot(s.vx, s.vy) || 1);
    if (target.vx !== undefined) target.vx += s.vx * push;
    if (target.vy !== undefined) target.vy += s.vy * push - .75;
  }
  if (s.p === 'SPARK_BOLT' && target.stains && owned.includes('tar')) {
    target.stains.tarTicks = Math.max(target.stains.tarTicks ?? 0, 120);
    // Deposit off-axis: a piercing bolt must not run into its own tar on the next sub-step.
    const alongX = Math.abs(s.vx) >= Math.abs(s.vy);
    const side = (alongX ? s.vy : s.vx) > 0 ? -1 : 1;
    put(sim, x + (alongX ? 0 : side), y + (alongX ? side : 0), STICKY_TAR);
  }
}

export function onDash(d: DungeonLab) {
  const { wands, player: p } = d.wizard;
  if (!wands.ascensions.includes('slick')) return;
  const dir = p.facing > 0 ? -1 : 1, w = d.sim.world;
  const start = dir < 0 ? Math.floor(p.x) - 1 : Math.ceil(p.x + p.width);
  const y = Math.floor(p.y + p.height - 2);
  for (let k = 0; k < 12; k++) {
    const x = start + dir * k;
    if (x < 0 || x >= w.width || y < 0 || y >= w.height || w.mat[y * w.width + x] !== AIR) break;
    put(d.sim, x, y, OIL);
    if (k % 2 === 0) put(d.sim, x, y - 1, OIL);
  }
}

// Apply splash only after the enemy pool has finished counting this tick's dead.
// New casualties are handled by next tick's usual reward path, not a recursive burst.
export function onKill(d: DungeonLab, enemy: Enemy) {
  const wands = d.wizard.wands, slot = wands.slots[wands.selected];
  if (wands.ascensions.includes('siphon') && !slot.program && slot.projectile !== 'MINING_LASER') {
    refreshWeapon(slot, Infinity);
    slot.cooldown = 0;
    slot.remaining = slot.burst;
  }
  if (!wands.ascensions.includes('pyre')) return;
  const x = Math.floor(enemy.x + enemy.width / 2), y = Math.floor(enemy.y + enemy.height / 2);
  const sim = d.sim, before = sim.explosions.count;
  sim.explodeFromSpell(x, y, 13, 1.35, 'combat');
  if (before === sim.explosions.count) return;
  for (const target of d.enemies.audioTargets) {
    if (target.dead || target === enemy) continue;
    const dx = target.x + target.width / 2 - x, dy = target.y + target.height / 2 - y;
    const range = Math.hypot(dx, dy);
    if (range > sim.explosions.waveRadius) continue;
    if (clear(sim.world, x + .5, y + .5, x + dx, y + dy)) target.hurt(18, '环境爆燃');
  }
}
