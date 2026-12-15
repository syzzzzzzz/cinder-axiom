import { hash } from './RewardDealer';
import { addPart } from './PartsInventory';
import { toolbox } from './DungeonRigging';
import type { DungeonLab } from './DungeonLab';
import type { Rig, PartId } from './ModularWeapons';
import { HolyMountainGuardian } from './HolyMountainGuardian';
import { announce } from './Expedition';
import { line, partName } from '../i18n/Expedition';
import { MODIFIER_NAMES, type Modifier } from './WandCatalog';
import { term } from '../i18n/messages';
import * as M from '../core/materials';

type Item = {x: number; y: number; sold: boolean; price: number; part?: PartId; mod?: Modifier; health?: number};
const parts: PartId[] = ['rail', 'flux', 'twin', 'mercury', 'vent', 'prism', 'delay'];
const mods: Modifier[] = ['WET_CRIT', 'FLAME_TRAIL', 'TRIGGER_LIGHTNING', 'TRIPLE_CAST'];

function shelves(d: DungeonLab, revision: number) {
  const r = d.run, n = hash(r.seed + ':shop:' + r.floor) + revision;
  const lot = (x: number, price: number) => ({ x, y: 192, price, sold: false });
  const choices = mods.filter(id => !r.modifiers.includes(id));
  const fresh = parts.filter(id => (r.parts?.counts[id] ?? 0) < 2);
  const pool = fresh.length ? fresh : parts;
  const goods: Item[] = [
    { ...lot(157, r.expedition.discount ? 12 : 24), part: pool[n % pool.length] },
    { ...lot(194, 16), mod: choices.length ? choices[n % choices.length] : mods[n % mods.length] },
    { ...lot(231, 21), health: 10 + 2 * (n % 4) },
  ];
  if(r.expedition.halfPrice===r.floor) for(const q of goods) q.price=Math.ceil(q.price/2);
  return goods;
}
export function holyMarket(d: DungeonLab) {
  return {
    depth: d.run.floor, goods: shelves(d, 0), revision: 0, carried: -1, locked: false,
    guardian: undefined as HolyMountainGuardian | undefined,
    healed: false, accepted: false, ward: [] as number[], active: true,
  };
}
export type Market = ReturnType<typeof holyMarket>;
export const activeMarket = (d: DungeonLab) => {
  const market = d.run.expedition.mountain;
  return market?.active ? market : undefined;
};
export const refreshCost = (d: DungeonLab, m: Market) =>
  d.run.expedition.freeRefresh && !m.revision ? 0 : 6 + 5 * m.revision;
export function goodTitle(q: Item) {
  if (q.sold) return line('已售', 'Sold');
  return (q.part ? partName(q.part) : q.mod ? term(MODIFIER_NAMES[q.mod]) : '+' + q.health + ' HP')
    + ' · ' + q.price + 'g';
}

export function buyItem(d: DungeonLab, m: Market, item: Item) {
  if (!m.active || m.locked || item.sold || d.run.gold < item.price || !m.goods.includes(item)) return false;
  if (item.part && !addPart(toolbox(d), item.part)) return false;
  if (item.mod) {
    const wands = d.wizard.wands;
    if (!d.run.modifiers.includes(item.mod)) d.run.modifiers.push(item.mod);
    else {
      const relic = wands.slots.find(w => !w.rig);
      if (!relic) return false;
      relic.modifier = item.mod;
    }
  }
  if (item.health && !d.wizard.player.growHealth(item.health)) return false;
  announce(d, goodTitle(item));
  if (m.goods[m.carried] === item) m.carried = -1;
  d.run.gold -= item.price;
  item.sold = true;
  d.onAudioCue?.('chest', item.x, item.y);
  return true;
}

export function refreshGoods(d: DungeonLab, m: Market) {
  const price = refreshCost(d, m);
  if (!m.active || m.carried >= 0 || m.locked || d.run.gold < price) return false;
  d.run.gold -= price;
  m.goods = shelves(d, ++m.revision);
  d.onAudioCue?.('reloadRig', 270, 190);
  return true;
}
export function alarm(d: DungeonLab, m: Market) {
  if (m.locked) return;
  m.locked = true;
  m.carried = -1;
  m.guardian = new HolyMountainGuardian(210, 115);
  d.onAudioCue?.('heavy', 210, 115);
  d.juice.impact('blast', 210, 115, 31);
  announce(d, line('触怒圣山 · 盐水或低温破盾', 'Alarm! Brine or cold breaks shield'));
}
export function carryGood(d: DungeonLab) {
  const m = activeMarket(d), p = d.wizard.player;
  if (!m || m.locked) return false;
  if (m.carried >= 0) {
    m.carried = -1;
    return true;
  }
  const i = m.goods.findIndex(q => !q.sold && Math.hypot(q.x - p.x - 3, q.y - p.y - 6) < 14);
  if (i < 0) return false;
  m.carried = i;
  announce(d, line('未付款 · 勿越金线', 'Unpaid · stay inside the gold line'));
  return true;
}

export function raid(d: DungeonLab, x: number, y: number, rig: Rig) {
  const m = activeMarket(d);
  if (!m) return;
  if (rig.FIELD_MOD === 'magnet') for (const q of m.goods) {
    if (q.sold || m.locked || Math.hypot(q.x - x, q.y - y) > 16) continue;
    q.x += Math.max(-32, Math.min(32, d.wizard.player.x - q.x));
  }
  const g = m.guardian;
  if (!g || Math.hypot(g.x + 7 - x, g.y + 8 - y) > 13) return;
  if (rig.FIELD_MOD === 'flux' || rig.FIELD_MOD === 'coolant' || rig.PAYLOAD === 'brine') g.shield = 0;
}

export function watchMarket(d: DungeonLab, m: Market) {
  const p = d.wizard.player, w = d.sim.world;
  if (m.carried >= 0) {
    const q = m.goods[m.carried];
    q.x = Math.floor(p.x + 3);
    q.y = Math.floor(p.y - 5);
  }
  if (!m.locked && (m.ward.some(i => w.mat[i] !== M.STONE) ||
    m.goods.some(q => !q.sold && (q.x < 131 || q.x > 255 || q.y < 158)))) alarm(d, m);
  m.guardian?.step(d);
  if (!m.healed && p.x > 292 && p.x < 335 && p.y >= 185 &&
      w.mat[Math.floor(p.y + 11) * w.width + Math.floor(p.x + 3)] === M.WATER) {
    p.heal(p.maxHp);
    p.recoverMomentum(100);
    m.healed = true;
    d.onAudioCue?.('chest', p.x, p.y);
    announce(d, line('圣泉 · 生命与气压恢复', 'Spring · HP and pressure restored'));
  }
}
