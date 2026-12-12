import { AFFIX_NAMES, gearAffix } from './WandAffixes';
import type { DungeonLab } from './DungeonLab';
import { AIR, SOLID, phase } from '../core/materials';
import { wand, type Projectile, type WandSlot } from './WandCatalog';
import { ELEMENT_IDS } from './ElementSpellStats';
import { BOTTLES, recipeHash, type Element } from './AlchemyAnvil';

export interface GroundGear {
  kind: 'scroll' | 'wand' | 'bottle';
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
  constructor(private lab: DungeonLab) {}
  private get w() { return this.lab.sim.world; }
  private get spells() { return ELEMENT_IDS; }
  private item(type: number, h: number, x: number, y: number, price = 0): GroundGear {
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
    this.items = []; this.restX = this.kills = 0;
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
    const cathedral = this.lab.tower?.cathedral;
    if (cathedral) {
      this.items.push({kind:'scroll',spell:'CRYO_JET',...cathedral.station,price:0});
      return;
    }
    const p = layout.spawn, sign = p.x < this.w.width / 2 ? 1 : -1;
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
  cursedWand(x: number, y: number) {
    const item = this.item(2, this.seed + 17, x, y - 4);
    if (!item.wand) return;
    item.wand.name = '诅咒遗物 · 封契枝';
    item.wand.origin = 'CURSED_WAND';
    this.items.push(item);
  }
  treasure(x: number, y: number) {
    const q = this.item(2, this.seed + 11, x, y - 4);
    if (q.wand) {
      q.wand.name = '秘藏 · 星刻法杖';
      q.wand.mana = q.wand.manaMax += 60;
      q.wand.manaRegen += 8;
    }
    this.items.push(q);
  }
  drop(x: number, y: number, elite: boolean) {
    const h = recipeHash(this.seed + ':' + ++this.kills);
    if (!elite && h % 4 !== 0 || this.items.length >= 96) return;
    this.items.push(this.item(elite ? (h % 2 ? 0 : 2) : h % 3, h, Math.round(x), Math.round(y)));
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
      const d = Math.hypot(wizard.player.x + 3 - q.x, wizard.player.y + 6 - q.y);
      if (d < distance) { distance = d; result = q; }
    }
    return result;
  }
  get atMarket() { return this.lab.run.state === 'rest' && Math.abs(72 - this.restX) < 28; }
  isAvailable(q: GroundGear) {
    return q.kind !== 'scroll' || !q.spell || !this.lab.run.projectiles.includes(q.spell);
  }
  buy(q: GroundGear) {
    const index = this.market.indexOf(q);
    if (index < 0 || !this.atMarket || !this.isAvailable(q) || !this.acquire(q)) return false;
    this.market.splice(index, 1);
    return true;
  }
  collect() {
    const q = this.nearby;
    if (!q) return false;
    if (this.atMarket) return this.buy(q);
    if (this.lab.run.state !== 'playing' || !this.acquire(q)) return false;
    this.items.splice(this.items.indexOf(q), 1);
    return true;
  }
  private acquire(q: GroundGear) {
    const { run, wizard } = this.lab;
    if (q.price > run.gold) return false;
    if (q.bottle) run.anvil.bottles[q.bottle]++;
    else if (q.kind === 'wand' && q.wand) {
      wizard.wands.slots[wizard.wands.selected] = q.wand;
      run.learnSpell(q.wand.projectile);
    } else if (q.spell) run.learnSpell(q.spell);
    else return false;
    if (q.spell) this.lab.onScrollPicked?.(q.spell);
    run.gold -= q.price;
    return true;
  }
  draw(c: CanvasRenderingContext2D) {
    for (const q of this.items) {
      c.fillStyle = q.kind === 'wand' ? '#f2bc69' : q.kind === 'bottle' ? '#78ddd2' : '#c596ed';
      if (q.kind === 'bottle') { c.fillRect(q.x - 1, q.y - 4, 2, 2); c.fillRect(q.x - 2, q.y - 2, 5, 4); }
      else if (q.kind === 'wand') { c.fillRect(q.x - 3, q.y, 6, 2); c.fillRect(q.x + 2, q.y - 2, 3, 3); }
      else { c.fillRect(q.x - 2, q.y - 3, 5, 6); c.fillStyle = '#51335c'; c.fillRect(q.x - 1, q.y, 3, 1); }
    }
  }
}
