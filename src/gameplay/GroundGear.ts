import { lootFactor } from './Expedition';
import { ALL_PARTS as PARTS, type PartId } from './ModularWeapons';
import { isModular, obtainPart, toolbox } from './DungeonRigging';
import { ownedParts, TOOLBOX_CAPACITY } from './PartsInventory';
import { choosePart } from './PartsCodex';
import { standardPool } from './meta/MetaProgression';
import type { VaultKind } from './PhysicalVault';
import { APPRENTICE_WAND, equipLoot } from './WandBelt';
import { routeWand } from './WandRoute';
import { AFFIX_NAMES, gearAffix } from './WandAffixes';
import type { DungeonLab } from './DungeonLab';
import { AIR, SOLID, phase } from '../core/materials';
import { wand, type Projectile, type WandSlot } from './WandCatalog';
import { ELEMENT_IDS } from './ElementSpellStats';
import { BOTTLES, recipeHash, type Element } from './AlchemyAnvil';

export interface GroundGear {
  beacon?: boolean;
  exchanged?: boolean;
  kind: 'scroll' | 'wand' | 'bottle' | 'part';
  part?: PartId;
  spell?: Projectile;
  wand?: WandSlot;
  bottle?: Element;
  x: number; y: number; price: number;
}
export class GroundGearPool {
  items: GroundGear[] = [];
  readonly market: GroundGear[] = [];
  restX = 0;
  private seed = 0;
  private kills = 0;
  private camps = 0;
  constructor(private lab: DungeonLab) {}
  private get w() { return this.lab.sim.world; }
  private get spells() { return ELEMENT_IDS; }
  private item(type: number, h: number, x: number, y: number, price = 0): GroundGear {
    if (type === 2 && isModular(this.lab)) return this.part(h, x, y, price);
    return this.legacyItem(type, h, x, y, price);
  }
  private legacyItem(type: number, h: number, x: number, y: number, price = 0): GroundGear {
    const spell = this.spells[h % this.spells.length];
    if (type === 0) return { kind: 'scroll', spell, x, y, price };
    if (type === 1) return { kind: 'bottle', bottle: BOTTLES[h % BOTTLES.length], x, y, price };
    const gear = wand('遗物 · 刻纹枝', 'NONE', spell, 8 + h % 6, 20 + h % 12, 95 + h % 75,
      29 + h % 24, h % 5, 3 + h % 3);
    gear.affix = gearAffix(h, price > 0 || this.lab.run.floor > 2);
    gear.rarity = price > 0 || this.lab.run.floor > 2 ? 'rare' : gear.affix ? 'uncommon' : 'common';
    if (gear.affix) gear.name = (gear.rarity === 'rare' ? '稀有 · ' : '') + AFFIX_NAMES[gear.affix];
    return { kind: 'wand', wand: gear, spell, x, y, price };
  }
  floor() {
    const { run, layout } = this.lab;
    this.seed = recipeHash(run.seed + '|' + run.floor + '|goods');
    this.items = []; this.restX = this.kills = this.camps = 0;
    this.market.length = 0;
    const priceDepth = Math.min(15, run.floor);
    const open = this.spells.filter(id => !run.projectiles.includes(id));
    const practical = this.item(1, this.seed + 7, 72, 0, 7 + priceDepth);
    const specialty = this.item(1, this.seed + 8, 72, 0, 9 + priceDepth);
    if (practical.bottle === specialty.bottle)
      specialty.bottle = BOTTLES[(BOTTLES.indexOf(practical.bottle!) + 1) % BOTTLES.length];
    this.market.push(practical, specialty);
    if (open.length) this.market.push({
      kind: 'scroll', spell: open[this.seed % open.length], x: 72, y: 0, price: 14 + priceDepth * 2,
    });
    this.market.push(this.item(2, this.seed + 1, 72, 0, 23 + priceDepth * 3));
    const tower = this.lab.tower, cathedral = tower?.cathedral;
    if (tower && isModular(this.lab) && (cathedral ? run.floor === 4 : run.floor === 2 || run.floor === 3)) {
      // Deeper floors have no opening encounter. Keep the guaranteed relic on a verified
      // workshop landing, or the entry terminal if generation could not place a second bench.
      const item = routeWand(run.floor)!;
      const point = cathedral ? { x: cathedral.station.x + 17, y: cathedral.station.y } :
        tower.riggingStation ?? { x: layout.spawn.x + 15, y: layout.spawn.y + 7 };
      this.items.push({ kind: 'wand', beacon: true, wand: item, spell: item.projectile, price: 0,
        x: Math.round(point.x), y: Math.round(point.y) });
    }
    if (cathedral) {
      this.items.push({kind:'scroll',spell:'CRYO_JET',...cathedral.station,price:0,beacon:run.floor===4});
      return;
    }
    const p = layout.spawn, sign = p.x < this.w.width / 2 ? 1 : -1;
    // The first landing already has a practice prop, a cache and an optional tutorial bottle.
    if (run.floor === 1 && this.lab.tower?.encounters?.length) return;
    for (let k = 0; k < 3; k++) {
      // Search an actual air cell above a walkable support. Do not bury loot inside a solid prop.
      const start = Math.round(p.x + sign * (45 + k * 37));
      let found = false;
      for (let n = 0; n < 56 && !found; n++) {
        const x = start + sign * n;
        if (x < 4 || x >= this.w.width - 4) continue;
        for (let dy = -20; dy < 245; dy++) {
          const y = Math.round(p.y + dy);
          if (y < 6 || y + 1 >= this.w.height) continue;
          const i = y * this.w.width + x;
          const support = this.w.mat[i + this.w.width];
          if (support === AIR || phase[support] !== SOLID || this.w.mat[i] !== AIR) continue;
          let clear = true;
          for (let b = 0; b < 6; b++)
            for (let a = -3; a <= 3; a++)
              if (this.w.mat[i - b * this.w.width + a] !== AIR) clear = false;
          if (!clear) continue;
          this.items.push(this.item(k, (this.seed + k) >>> 0, x, y - 3)); found = true;
          break;
        }
      }
    }
  }
  private part(hash: number, x: number, y: number, price = 0, special?: VaultKind | 'elite', first = false)
    : GroundGear {
    const owned = ownedParts(toolbox(this.lab));
    const part = choosePart(hash, standardPool(!!this.lab.run.campaign?.daily), special, first, owned);
    return { kind: 'part', part, x, y, price, beacon: true };
  }
  cursedWand(x: number, y: number) {
    const item = this.item(2, this.seed + 17, x, y - 4);
    if (item.part) { this.items.push(item); return; }
    if (!item.wand) return;
    item.wand.name = '诅咒遗物 · 封契枝';
    item.wand.origin = 'CURSED_WAND';
    this.items.push(item);
  }
  treasure(x: number, y: number, vault?: VaultKind) {
    if (isModular(this.lab)) {
      this.items.push(this.part(this.seed + 11, x, y - 4, 0, vault));
    }
    const q = this.legacyItem(2, this.seed + 11, x - (isModular(this.lab) ? 6 : 0), y - 4);
    if (q.wand) {
      q.beacon = true;
      q.wand.affix = gearAffix(this.seed + 11, true);
      q.wand.name = '秘藏 · ' + AFFIX_NAMES[q.wand.affix!];
      q.wand.rarity = 'rare';
      q.wand.mana = q.wand.manaMax += 60;
      q.wand.manaRegen += 8;
    }
    this.items.push(q);
  }
  drop(x: number, y: number, elite: boolean, camp?: { x: number; y: number }) {
    const h = recipeHash(this.seed + ':' + ++this.kills);
    if (camp || elite) {
      const opening = this.lab.run.floor === 1 && camp && camp === this.lab.tower?.encounters?.[0];
      const nextCampDrop = camp && ++this.camps === 1 && this.lab.run.floor === 1;
      const modular = isModular(this.lab);
      // The camp's grounded rally point remains reachable even if its last flier died in a shaft.
      const first = modular ? opening : nextCampDrop;
      if (modular) {
        this.items.push(this.part(h, Math.round(camp?.x ?? x), Math.round(camp?.y ?? y) - 3,
          0, elite ? 'elite' : undefined, !!first));
        if (!elite && !opening) return;
      }
      const starter = opening && modular ? APPRENTICE_WAND : '电矢 · 命中放电';
      const item = first ? wand(starter, 'TRIGGER_LIGHTNING', 'SPARK_BOLT', 6, 17, 160, 48, 1, 6)
        : h % 3 === 0 ? wand('三连火球', 'TRIPLE_CAST', 'FIREBALL', 11, 23, 185, 44, 4, 4)
        : h % 3 === 1 ? wand('冻流', 'NONE', 'CRYO_JET', 6, 18, 142, 42, 1, 6)
        : wand('导雷', 'WET_CRIT', 'CHAIN_LIGHTNING', 9, 16, 145, 48, 2, 5);
      item.rarity = first ? 'uncommon' : elite || h % 5 === 0 ? 'rare' : h % 2 ? 'uncommon' : 'common';
      if (first) item.affix = 'BRINE_SEAL';
      else if (item.rarity === 'rare') {
        item.affix = gearAffix(h, true);
        item.mana = item.manaMax += 50;
      }
      const offset = !modular ? 0 : opening ? 12 : elite ? 6 : 0;
      this.items.push({
        kind: 'wand', beacon: true, wand: item, spell: item.projectile, price: 0,
        x: Math.round(camp?.x ?? x) - offset,
        y: Math.round(camp?.y ?? y) - 3,
      });
      return;
    }
    const factor = lootFactor(this.lab);
    if (factor > 1 && h % 8 >= 2 && h % 8 < 2 * factor && this.items.length < 96) {
      this.items.push(this.part(h + 9, Math.round(x), Math.round(y), 0));
      return;
    }
    if (h % 4 !== 0 || this.items.length >= 96) return;
    const types = this.lab.run.floor === 1 && this.lab.tower?.encounters ? 2 : 3;
    this.items.push(this.item((h >>> 4) % types, h, Math.round(x), Math.round(y)));
  }
  step() {
    for (const q of this.items) {
      for (let i = 0; i < 2 && q.y < this.w.height - 4; i++) {
        const mat = this.w.mat[(q.y + 3) * this.w.width + q.x];
        if (mat !== AIR && phase[mat] === SOLID) break;
        q.y++;
      }
    }
  }
  get nearby() {
    const { run, wizard } = this.lab;
    if (run.state === 'rest') {
      return this.atMarket ? this.market.find(q => this.isAvailable(q)) : undefined;
    }
    if (run.state !== 'playing') return;
    let distance = 28, result: GroundGear | undefined;
    for (const q of this.items) {
      if (q.part && !this.isAvailable(q)) continue;
      const d = Math.hypot(wizard.player.x + 3 - q.x, wizard.player.y + 6 - q.y);
      // After a full-belt swap, leave the displaced wand on the floor but yield E at the
      // pickup point to the bench, exit or scroll. Step aside to deliberately reclaim it.
      if (q.exchanged && (d < 7 || this.lab.overExit)) continue;
      if (d >= 28 || (result?.beacon && !q.beacon)) continue;
      if (d < distance || (q.beacon && !result?.beacon)) { distance = d; result = q; }
    }
    return result;
  }
  get atMarket() { return this.lab.run.state === 'rest' && Math.abs(72 - this.restX) < 28; }
  isAvailable(q: GroundGear) {
    if (q.part) {
      const counts = toolbox(this.lab).counts;
      if ((counts[q.part] ?? 0) >= 2 || Object.values(counts).reduce((a, b) => a + b, 0) >= TOOLBOX_CAPACITY)
        return false;
    }
    return q.kind !== 'scroll' || !q.spell || !this.lab.run.projectiles.includes(q.spell);
  }
  buy(q: GroundGear) {
    const index = this.market.indexOf(q);
    if (index < 0 || !this.atMarket || !this.isAvailable(q) || !this.acquire(q)) return false;
    this.market.splice(index, 1);
    return true;
  }
  collect(expected?: GroundGear) {
    const q = this.nearby;
    if (!q || expected && q !== expected) return false;
    if (this.atMarket) return this.buy(q);
    if (this.lab.run.state !== 'playing' || !this.acquire(q)) return false;
    this.items.splice(this.items.indexOf(q), 1);
    return true;
  }
  private acquire(q: GroundGear) {
    const { run, wizard } = this.lab;
    if (q.price > run.gold) return false;
    if (q.part) {
      if (!obtainPart(this.lab, q.part, q.x, q.y)) return false;
    } else if (q.bottle) run.anvil.bottles[q.bottle]++;
    else if (q.kind === 'wand' && q.wand) {
      const before = wizard.wands.slots.slice(), index = equipLoot(wizard.wands, q.wand);
      if (index < 0) return false;
      const replaced = before[index];
      if (replaced && !replaced.rig) this.items.push({
        kind: 'wand', beacon: true, exchanged: true, wand: replaced, spell: replaced.projectile, price: 0,
        x: Math.round(wizard.player.x + 3), y: Math.round(wizard.player.y + 6),
      });
      wizard.resetCast();
      if (!run.modifiers.includes(q.wand.modifier)) run.modifiers.push(q.wand.modifier);
      if (q.beacon) this.lab.onAudioCue?.('chest', q.x, q.y);
      run.learnSpell(q.wand.projectile);
    } else if (q.spell) run.learnSpell(q.spell);
    else return false;
    if (q.spell) this.lab.onScrollPicked?.(q.spell);
    run.gold -= q.price;
    return true;
  }
  draw(c: CanvasRenderingContext2D) {
    for (const q of this.items) {
      if (q.part) {
        drawPartBeacon(c, q.part, q.x, q.y, this.lab.sim.ticks);
        continue;
      }
      if (q.beacon && q.wand) drawBeacon(c, q.wand, q.x, q.y, this.lab.sim.ticks);
      c.fillStyle = q.kind === 'wand' ? '#f2bc69' : q.kind === 'bottle' ? '#78ddd2' : '#c596ed';
      if (q.kind === 'bottle') { c.fillRect(q.x - 1, q.y - 4, 2, 2); c.fillRect(q.x - 2, q.y - 2, 5, 4); }
      else if (q.kind === 'wand') { c.fillRect(q.x - 3, q.y, 6, 2); c.fillRect(q.x + 2, q.y - 2, 3, 3); }
      else { c.fillRect(q.x - 2, q.y - 3, 5, 6); c.fillStyle = '#51335c'; c.fillRect(q.x - 1, q.y, 3, 1); }
    }
  }
}

function drawBeacon(c: CanvasRenderingContext2D, item: WandSlot, x: number, y: number, tick: number) {
  const tint = item.rarity === 'rare' ? '#ffcb49' : item.rarity === 'uncommon' ? '#67c2ff' : '#f5f8ff';
  drawLootLight(c, tint, x, y, tick);
}

export const partTint = { CHASSIS: '#ffb35e', PAYLOAD: '#78e7dd', FIELD_MOD: '#c1a4ff', COUPLER: '#ffdb7d' };
function drawPartBeacon(c: CanvasRenderingContext2D, id: PartId, x: number, y: number, tick: number) {
  const slot = PARTS[id].slot;
  drawLootLight(c, partTint[slot], x, y, tick);
  c.save();
  c.fillStyle = partTint[slot];
  if (slot === 'CHASSIS') { c.fillRect(x-4, y-3, 8, 4); c.fillStyle = '#252235'; c.fillRect(x+1, y-2, 2, 2); }
  if (slot === 'PAYLOAD') { c.fillRect(x-2, y-4, 5, 5); c.fillRect(x-1, y-6, 3, 2); }
  if (slot === 'FIELD_MOD') for (let i = -3; i <= 3; i += 3) c.fillRect(x+i, y-4, 2, 5);
  if (slot === 'COUPLER') { c.fillRect(x-4, y-3, 8, 2); c.fillRect(x-1, y-5, 2, 6); }
  c.restore();
}
function drawLootLight(c: CanvasRenderingContext2D, color: string, x: number, y: number, tick: number) {
  c.save();
  c.fillStyle = color;
  for (let i = 0; i < 8; i++) {
    c.globalAlpha = .14 - .015 * i;
    c.fillRect(x - 5, y - 6 * i - 6, 11, 6);
    c.globalAlpha *= 3;
    c.fillRect(x - 1, y - 6 * i - 6, 3, 6);
  }
  c.globalAlpha = .85;
  for (let j = 0; j < 5; j++) {
    const height = (Math.floor(tick / 2) + j * 11) % 42;
    c.fillRect(x + (j * 7 % 13) - 6, y - height, 1, 2);
  }
  c.translate(x + .5, y - 13);
  c.rotate(Math.PI / 4);
  c.fillRect(-3, -3, 6, 6);
  c.fillStyle = '#fcf7ea'; c.fillRect(-1, -1, 2, 2);
  c.restore();
}
