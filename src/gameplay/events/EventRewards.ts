import type { DungeonLab } from '../DungeonLab';
import { toolbox } from '../DungeonRigging';
import { addPart, ownedParts } from '../PartsInventory';
import { consumeWound } from '../LivingResources';
import { announce } from '../Expedition';
import { SLOTS, type PartId } from '../ModularWeapons';
import { eventText, line, partName } from '../../i18n/Expedition';
import * as M from '../../core/materials';
import type { EventSite } from './RandomEventRegistry';
import { refreshWeapon, TANK_CAPACITY } from '../RigEnergy';

export function prize(d: DungeonLab, q: {x: number; y: number}, id: PartId) {
  const box = toolbox(d);
  if (!addPart(box, id)) {
    d.gear.items.push({ kind: 'part', part: id, price: 0, x: q.x, y: q.y - 9, beacon: true });
  }
}

export function finish(d: DungeonLab, q: EventSite, result = '', failed = false) {
  q.state = failed ? 'failed' : 'complete';
  d.onAudioCue?.(failed ? 'heavy' : 'chest', q.x, q.y);
  announce(d, eventText(q.id) + ' · ' + (result || line('已激活', 'Active')));
}

export function repair(d: DungeonLab, q: EventSite) {
  const { wands, player } = d.wizard;
  for (const slot of wands.slots) {
    refreshWeapon(slot, Infinity);
    const material = slot.rig?.PAYLOAD;
    if (!material || material === 'empty') continue;
    slot.aliquot = TANK_CAPACITY - (material === 'oil' ? slot.oilReserve ?? 0 : 0);
    if (!slot.aliquot) { delete slot.aliquotMaterial; continue; }
    slot.aliquotMaterial ??= { brine: M.BRINE, mercury: M.MERCURY, oil: M.OIL, iron: M.IRON, acid: M.ACID }[
      material as 'oil' | 'iron' | 'brine' | 'acid' | 'mercury'
    ];
  }
  const w = d.sim.world;
  for (let a = q.x - 12; a <= q.x + 12; a++) {
    if (q.y < player.y + 12 && q.y >= player.y && a >= player.x && a < player.x + 6) continue;
    if (w.mat[q.y * w.width + a] !== M.AIR) continue;
    w.set(a, q.y, M.METAL, true);
    d.sim.dirty.touch(a, q.y);
  }
  d.run.expedition.rescues |= 2;
  finish(d, q, line('地面修复 · 满仓', 'Repaired and refilled'));
}

const premium: PartId[] = ['flux', 'rail', 'prism', 'vent', 'twin', 'galvanic', 'mercury', 'delay'];
export function smelt(d: DungeonLab, q: EventSite) {
  const box = toolbox(d), spare = ownedParts(box);
  if (box.reload) return false;
  for (const w of d.wizard.wands.slots) for (const slot of SLOTS) {
    const used = w.rig?.[slot];
    if (used && spare.includes(used)) spare.splice(spare.indexOf(used), 1);
  }
  const feed = spare.filter(id => !premium.includes(id)).slice(0, 2);
  if (feed.length !== 2) return false;
  const deck = premium.filter(id => (box.counts[id] ?? 0) < 2);
  if (!deck.length) return false;
  for (const id of feed) {
    if (box.counts[id] === 1) {
      delete box.counts[id];
      box.recovered = box.recovered.filter(part => part !== id);
    } else box.counts[id] = 1;
  }
  const part = deck[q.roll % deck.length];
  prize(d, q, part);
  d.run.expedition.smelts++;
  for (const offset of [-6, -3, 3, 6]) d.sim.brush(q.x + offset, q.y - 9, 0, M.MOLTEN_SOLDER);
  d.sim.airflow.impulse(q.x, q.y - 7, 9, 1.5);
  finish(d, q, partName(part));
  return true;
}

export function glassPact(d: DungeonLab) {
  const p = d.wizard.player, e = d.run.expedition;
  if (e.glass) return false;
  e.glass = true;
  p.resources.maxHealth = Math.floor(p.maxHp * .75);
  p.hp = Math.min(p.hp, p.maxHp);
  consumeWound(p.resources, p.hp + p.resources.wound - p.maxHp);
  return true;
}

export const blackMarket = ['magnet', 'brine', 'delay'] as const;
export function vendorIndex(d: DungeonLab, q: EventSite) {
  return Math.max(0, Math.min(2, Math.round((d.wizard.player.x + 3 - q.x) / 10) + 1));
}
export function buySmuggled(d: DungeonLab, q: EventSite) {
  const i = vendorIndex(d, q), part = blackMarket[i], gold = 12;
  if ((1 << i) & q.sold || d.run.gold < gold || !addPart(toolbox(d), part)) return false;
  d.run.gold -= gold;
  q.sold |= 1 << i;
  d.onAudioCue?.('chest', q.x, q.y);
  announce(d, line('半价入手 ', 'Half price: ') + partName(part));
  if (q.sold === 7) q.state = 'complete';
  return true;
}
