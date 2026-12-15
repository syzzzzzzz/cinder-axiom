import { selectChains } from './events/MultiActChains';
import { investigation, newInvestigation } from '../lore/Investigation';
import { expeditionState } from './Expedition';
import { perks, perkCards, starterMods, starterShots, shots, gear, hash } from './RewardDealer';
import { forgeVitality, type ShrineVitality } from './DungeonResourceRewards';
import { BASE_RIG, ALL_PARTS as PARTS } from './ModularWeapons';
import { isPart, newToolbox, addPart, type PartsInventory } from './PartsInventory';
import { choosePart } from './PartsCodex'; import { standardPool } from './meta/MetaProgression';
import { newAscension } from './Ascension';
import { grantOpeningRecipe, type OpeningRecipe } from './OpeningRecipe';
import { AlchemyAnvil } from './AlchemyAnvil';
import { ELEMENT_IDS } from './ElementSpellStats';
import { isStarterKit } from './StarterKits';
import { AMPS, type Amp, type START_KITS } from './WandChains';
import { MODIFIER_NAMES, PROJECTILE_NAMES, type Modifier, type Projectile, type Wands } from './Wands';
import { floorPlan, pactOrder } from './ExpeditionPlan';
import { available, type MutatorId as Mutation } from './Mutators';
import { pactOptions, selectPact, type FloorPlan } from './PactProgression';
import { record } from './RunRecords';
import { BIOME_IDS as biomeIds } from './Biomes';
type Biome = (typeof biomeIds)[number];
interface RunOptions {
  large?: boolean;
  direct?: boolean;
  biomeId?: string;
  mutatorIds?: readonly string[];
}
type RunState = 'playing' | 'ascend' | 'rest' | 'choice' | 'victory' | 'dead';
type Kind = 'spell' | 'wand' | 'perk' | 'part';
export interface RewardCard {
  id: string;
  title: string;
  description: string;
  kind: Kind;
}
export class RoguelikeRun {
  readonly anvil = new AlchemyAnvil();
  learnSpell(id: Projectile) {
    if (!Object.prototype.hasOwnProperty.call(PROJECTILE_NAMES, id) || this.projectiles.includes(id)) return false;
    this.projectiles.push(id); return true;
  }
  isSandboxed = false;
  debugAssisted = false;
  toggleCurrentMutator(id: string) {
    if (this.state !== 'playing' || !available(this.floor).includes(id as Mutation)) return false;
    const p = this.plan(this.floor),
      v = id as Mutation;
    p.mutatorIds = p.mutatorIds.includes(v) ? p.mutatorIds.filter((m) => m !== v) : [...p.mutatorIds, v];
    this.overrides.set(this.floor, p);
    this.isSandboxed = true;
    return true;
  }
  seed = '';
  floor = 1;
  savedMiners: Biome[] = [];
  expedition = expeditionState();
  ascension = newAscension();
  parts?: PartsInventory;
  workshopVisited = false;
  state: RunState = 'playing';
  gold = 0;
  kills = 0;
  envKills = 0;
  activeTicks = 0;
  choices: RewardCard[] = [];
  selected = -1;
  perks = perks();
  openingRecipe?: OpeningRecipe;
  private chainLoadout = false;
  amplifiers: Amp[] = ['BALANCED'];
  chooseKit(wands: Wands, id: keyof typeof START_KITS) {
    if (this.state !== 'playing' || !isStarterKit(id)) return false;
    this.chainLoadout = true;
    if (this.large) return grantOpeningRecipe(this, wands, id);
    wands.startRunKit(id);
    wands.ascensions = this.ascension.owned;
    for (const w of wands.slots) {
      if (!this.projectiles.includes(w.projectile)) this.projectiles.push(w.projectile);
      if (!this.modifiers.includes(w.modifier)) this.modifiers.push(w.modifier);
      if (!this.amplifiers.includes(w.amplifier)) this.amplifiers.push(w.amplifier);
    }
    return true;
  }
  modifiers = starterMods();
  projectiles = starterShots();
  rerollCount = 0;
  get rerollCost() {
    return 15 + 10 * this.rerollCount;
  }
  get rerolled() { return this.rerollCount > 0; }
  large = false;
  private initialBiome?: Biome;
  private overrides = new Map<number, FloorPlan>();
  private plan(depth: number): FloorPlan {
    const override = this.overrides.get(depth);
    if (override) return { ...override, mutatorIds: [...override.mutatorIds] };
    return floorPlan(this.seed, depth, this.initialBiome);
  }
  freezeLegacyFloor() {
    if (this.floor >= 7 && !this.overrides.has(this.floor)) {
      this.overrides.set(this.floor, floorPlan(this.seed, this.floor, undefined, true));
    }
  }
  get biomeId() {
    return this.plan(this.floor).biomeId;
  }
  get mutatorIds() {
    return this.plan(this.floor).mutatorIds;
  }
  nextPlan() {
    return this.plan(this.floor + 1);
  }
  private pactOrder(depth: number) {
    return pactOrder(this.seed, depth);
  }
  get pactOffers(): readonly Mutation[] {
    if (!this.large || (this.state !== 'rest' && this.state !== 'choice' &&
        !this.expedition.mountain?.active)) return [];
    return pactOptions(this.floor + 1, this.pactOrder(this.floor + 1));
  }
  /** Legacy one-slot readout; multi-select hosts should inspect nextPlan() / mutatorIds. */
  get pact(): Mutation | null {
    return (this.pactOffers.length ? this.nextPlan().mutatorIds : this.mutatorIds)[0] ?? null;
  }
  signStone() {
    if (!this.expedition.mountain?.active) return false;
    const p = this.nextPlan();
    if (!p.mutatorIds.length && this.pactOffers.length) p.mutatorIds.push(this.pactOffers[0]);
    if (!p.mutatorIds.length) return false;
    this.overrides.set(p.depth, p);
    this.expedition.bonusDepth = p.depth;
    if (this.campaign) this.campaign.pactFloor = p.depth;
    return true;
  }
  choosePact(id: Mutation | null) {
    const offers = this.pactOffers;
    if (!offers.length || (id !== null && !offers.includes(id))) return false;
    const p = this.nextPlan();
    p.mutatorIds = selectPact(p.depth, p.mutatorIds, id);
    this.overrides.set(p.depth, p);
    this.expedition.bonusDepth = p.mutatorIds.length ? p.depth : 0;
    if (this.campaign) this.campaign.pactFloor = p.mutatorIds.length ? p.depth : 0;
    return true;
  }
  /** Pre-dual saves derived the active abyss floor implicitly. Keep that floor's original rules. */
  restoreLegacyPacts(annex: boolean) {
    if (this.floor < 6 && !annex) return;
    const p = this.overrides.has(this.floor) || this.floor < 7
      ? this.plan(this.floor) : floorPlan(this.seed, this.floor, undefined, true);
    if (this.floor >= 6 && !this.overrides.has(this.floor)) {
      p.mutatorIds = pactOrder(this.seed, this.floor, true).slice(0, this.floor < 10 ? 1 : 2);
    }
    // Old Faraday halls ignored every solver mutation; only the renderer honored blackout.
    if (annex && !this.isSandboxed) p.mutatorIds = p.mutatorIds.filter(id => id === 'PERPETUAL_DARKNESS');
    this.overrides.set(this.floor, p);
  }
  jumpToDepth(depth: number, biomeId?: string, mutatorIds?: readonly string[]) {
    if (!Number.isSafeInteger(depth) || depth < 1 || depth >= Number.MAX_SAFE_INTEGER)
      throw new RangeError('Invalid depth');
    if (biomeId !== undefined && !biomeIds.includes(biomeId as Biome))
      throw new RangeError('Unknown biome: ' + biomeId);
    if (mutatorIds?.some((id) => !available(depth).includes(id as Mutation)))
      throw new RangeError('Unknown environmental mutation');
    this.expedition.mountain = undefined;
    this.overrides.delete(depth);
    const p = this.plan(depth);
    if (biomeId) p.biomeId = biomeId as Biome;
    if (mutatorIds) p.mutatorIds = [...new Set(mutatorIds as readonly Mutation[])];
    this.overrides.set(depth, p);
    this.large = true;
    this.floor = depth;
    this.workshopVisited = false;
    this.state = 'playing';
    this.selected = -1;
    this.rerollCount = 0;
    this.choices = [];
    if (!this.debugAssisted) record(depth);
    return p;
  }
  start(seed: string, opts: RunOptions = {}) {
    this.anvil.reset(); this.campaign=undefined;
    this.debugAssisted = false;
    this.isSandboxed = false;
    this.seed = seed;
    this.savedMiners = [];
    this.expedition = expeditionState();
    if(opts.large) this.expedition.chains=selectChains(seed);
    this.ascension = newAscension(); this.investigation = newInvestigation();
    this.workshopVisited = false;
    this.parts = opts.large ? newToolbox(BASE_RIG) : undefined;
    this.floor = 1;
    this.state = 'playing';
    this.gold = this.kills = this.envKills = this.activeTicks = 0;
    this.choices = [];
    this.selected = -1;
    this.perks = perks();
    this.openingRecipe = undefined;
    this.chainLoadout = false;
    this.amplifiers = ['BALANCED'];
    this.modifiers = starterMods();
    this.projectiles = starterShots();
    this.rerollCount = 0;
    this.large = !!opts.large;
    this.overrides.clear();
    this.initialBiome = undefined;
    if (this.large) {
      this.projectiles.push('MINING_LASER');
      if (!opts.direct && opts.biomeId && biomeIds.includes(opts.biomeId as Biome))
        this.initialBiome = opts.biomeId as Biome;
      this.jumpToDepth(opts.direct ? 5 : 1, opts.biomeId, opts.mutatorIds);
    }
  }
  tick() {
    if (this.state === 'playing') this.activeTicks++;
  }
  addLoot(gold: number, kills: number, envKills: number) {
    if (this.state !== 'playing') return;
    const n = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);
    this.gold += n(gold);
    this.kills += n(kills);
    this.envKills += Math.min(n(kills), n(envKills));
  }
  private relic() {
    const h = hash(JSON.stringify([this.seed, this.floor, this.rerollCount, 'relic']));
    return {
      name:
        ['星砂', '月珀', '夜潮', '霜羽'][h % 4] +
        ['秘杖', '法枝', '短杖'][(h >>> 4) % 3] +
        '·' +
        this.floor,
      manaMax: 180 + this.floor * 12 + ((h >>> 6) % 33),
      manaRegen: 39 + ((h >>> 10) % 13),
      castDelay: 5 + ((h >>> 14) % 5),
      rechargeTime: 15 + ((h >>> 18) % 11),
      spread: 0.5 + ((h >>> 22) % 4) / 4,
      burst: 4 + ((h >>> 25) % 3),
    };
  }
  private deal(previous: RewardCard[] = []) {
    const cards: RewardCard[] = [];
    const carriers: Projectile[] = this.chainLoadout || this.large ? [...shots, 'WATER_FLASK', ...ELEMENT_IDS] : shots;
    for (const p of carriers)
      if (!this.projectiles.includes(p))
        cards.push({
          id: p,
          title: PROJECTILE_NAMES[p],
          description: '解锁投射物，可在休息区装入法杖',
          kind: 'spell',
        });
    if (this.chainLoadout && !this.modifiers.includes('OIL_PRIMER'))
      cards.push({ id: 'OIL_PRIMER', title: '油引信', description: '命中油污释放完整爆燃', kind: 'spell' });
    if (!this.modifiers.includes('WET_CRIT'))
      cards.push({
        id: 'WET_CRIT',
        title: MODIFIER_NAMES.WET_CRIT,
        description: '解锁修饰符，对潮湿敌人造成暴击',
        kind: 'spell',
      });
    for (const [key, [title, description]] of Object.entries(perkCards))
      if (!this.perks[key as keyof typeof this.perks])
        cards.push({ id: key, title, description, kind: 'perk' });
    for (const [id, title, description] of gear) cards.push({ id, title, description, kind: 'wand' });
    for (const id of Object.keys(AMPS) as Amp[])
      if ((this.large || this.chainLoadout) && !this.amplifiers.includes(id))
        cards.push({ id, title: AMPS[id].split(' · ')[0], description: AMPS[id], kind: 'spell' });
    const relic = this.relic();
    cards.push({
      id: 'relic',
      title: relic.name,
      description:
        '替换当前法杖，保留已装法术；魔力 ' + relic.manaMax + '，回魔 ' + relic.manaRegen + '/秒',
      kind: 'wand',
    });
    let rng = hash(JSON.stringify([this.seed, this.floor, this.rerollCount]));
    const rand = (n: number) => {
      rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
      return Math.floor((rng / 4294967296) * n);
    };
    const choose = (kind: Kind) => {
      const all = cards.filter((c) => c.kind === kind),
        fresh = all.filter((c) => !previous.some((v) => v.id === c.id));
      const pool = fresh.length ? fresh : all;
      return pool[rand(pool.length)];
    };
    this.choices = [choose('spell'), choose('wand'), choose('perk')].filter(
      (card): card is RewardCard => !!card,
    );
    while (this.choices.length < 3) {
      const remaining = cards.filter((c) => !this.choices.some((v) => v.id === c.id));
      this.choices.push(remaining[rand(remaining.length)]);
    }
    for (let i = 2; i > 0; i--) {
      const j = rand(i + 1);
      [this.choices[i], this.choices[j]] = [this.choices[j], this.choices[i]];
    }
  }
  reachExit(player: ShrineVitality, modular = false, variant = false) {
    if (this.state !== 'playing' || player.hp <= 0) return false;
    if (this.floor === 4 || (this.floor >= 8 && variant)) {
      this.state = this.large ? 'choice' : 'victory';
      if (!this.large && !this.isSandboxed && !this.debugAssisted) record(4, true);
      return true;
    }
    this.state = 'rest';
    this.anvil.visit();
    forgeVitality(player, modular);
    this.selected = -1;
    this.rerollCount = 0;
    if (modular) this.dealParts();
    else this.deal();
    return true;
  }
  finishStandard() {
    if (this.state !== 'choice') return false;
    this.overrides.delete(5);
    this.state = 'victory';
    if (!this.isSandboxed && !this.debugAssisted) record(this.floor, true);
    return true;
  }
  enterAbyss() {
    if (this.state !== 'choice') return false;
    if (this.floor === 4) investigation(this).abyss = true;
    this.floor++;
    if (!this.debugAssisted) record(this.floor);
    this.state = 'playing';
    this.choices = [];
    this.selected = -1;
    return true;
  }
  private dealParts() {
    const box = this.parts ??= newToolbox(BASE_RIG);
    const used = Object.keys(box.counts).filter(isPart);
    const known = standardPool(!!this.campaign?.daily);
    const key = hash(this.seed + ':' + this.floor + ':shrine');
    const a = choosePart(key, known, undefined, false, used);
    const b = choosePart(key >>> 3, known, 'elite', false, [...used, a]);
    const cards = ([a,b] as const).map(id => ({
      id, title: PARTS[id].name, description: PARTS[id].hint, kind: 'part' as const,
    }));
    const ward = (Object.keys(perkCards) as (keyof ReturnType<typeof perks>)[]).find(id => !this.perks[id]);
    this.choices = ward ? [...cards, { id: ward, title: perkCards[ward][0],
      description: perkCards[ward][1], kind: 'perk' }] : [...cards,
      { id: 'coins', title: '带上路费', description: '获得 35 枚金币', kind: 'part' }];
  }
  reroll() {
    if (this.choices.some(q => q.kind === 'part')) return false;
    if (this.state !== 'rest' || this.selected !== -1 || this.gold < this.rerollCost) return false;
    this.gold -= this.rerollCost;
    this.rerollCount++;
    this.deal(this.choices);
    return true;
  }
  choose(index: number, _player: { hp: number }, wands: Wands) {
    if (
      this.state !== 'rest' ||
      this.selected !== -1 ||
      !Number.isInteger(index) ||
      !this.choices[index]
    )
      return false;
    const { kind, id } = this.choices[index];
    if (kind === 'part') {
      if (id === 'coins') this.gold += 35;
      else if (!isPart(id) || !addPart(this.parts ??= newToolbox(BASE_RIG), id)) return false;
    } else if (kind === 'spell') {
      if (Object.prototype.hasOwnProperty.call(AMPS, id)) this.amplifiers.push(id as Amp);
      else if (id === 'WET_CRIT' || id === 'OIL_PRIMER') this.modifiers.push(id);
      else this.projectiles.push(id as Projectile);
    } else if (kind === 'perk') this.perks[id as keyof typeof this.perks] = true;
    else {
      const w = wands.slots[wands.selected];
      if (!w) return false;
      if (id === 'relic') {
        const relic = this.relic();
        wands.slots[wands.selected] = {
          ...w,
          ...relic,
          mana: relic.manaMax,
          cooldown: 0,
          remaining: relic.burst,
        };
      }
      if (id === 'reservoir') {
        w.manaMax = Math.min(320, w.manaMax + 35);
        w.mana = Math.min(w.manaMax, w.mana + 35);
        w.manaRegen = Math.min(72, w.manaRegen + 6);
      }
      if (id === 'quick') {
        w.castDelay = Math.max(3, w.castDelay - 2);
        w.rechargeTime = Math.max(9, w.rechargeTime - 6);
      }
      if (id === 'focus') {
        w.spread = Math.max(0, w.spread - 0.75);
        w.manaRegen = Math.min(72, w.manaRegen + 10);
      }
    }
    this.selected = index;
    return true;
  }
  equip(wands: Wands, index: number, modifier: string, projectile: string, amp?: string, inWorkshop = false) {
    return (
      (this.state === 'rest' || this.state === 'playing' && inWorkshop) && !wands.slots[index]?.rig &&
      this.modifiers.includes(modifier as Modifier) &&
      this.projectiles.includes(projectile as Projectile) &&
      (amp === undefined || this.amplifiers.includes(amp as Amp)) &&
      wands.configure(index, modifier, projectile) &&
      (amp === undefined || wands.setAmplifier(index, amp))
    );
  }
  descend() {
    if (this.state !== 'rest' || this.selected === -1) return false;
    this.floor++;
    this.workshopVisited = false;
    if (!this.debugAssisted) record(this.floor);
    this.state = 'playing';
    this.choices = [];
    this.selected = -1;
    return true;
  }
  die() {
    if (this.state !== 'playing') return false;
    this.state = 'dead';
    return true;
  }
  summary(wands?: Wands) {
    return {
      ...(wands ? { wands: wands.slots.map((w) => ({ ...w })), selectedWand: wands.selected } : {}),
      isSandboxed: this.isSandboxed,
      seed: this.seed,
      floor: this.floor,
      state: this.state,
      activeTicks: this.activeTicks,
      seconds: Math.floor(this.activeTicks / 60),
      kills: this.kills,
      envKills: this.envKills,
      envRatio: this.kills ? this.envKills / this.kills : 0,
      gold: this.gold,
    };
  }
}
