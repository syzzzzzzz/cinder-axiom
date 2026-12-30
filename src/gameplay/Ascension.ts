import { refreshWeapon } from './RigEnergy';
import { PORTABLE_WELDER } from './PartsInventory';
import { recipeHash } from './AlchemyAnvil';
import { benefitsSlot, globalPower } from './AscensionFit';
import { onKill, powers } from './AscensionPowers';
import type { DungeonLab } from './DungeonLab';
import { clearEncounter } from './EncounterTrail';
import type { Enemy } from './EnemyBody';

export const ESSENCE_CAP = 5;
interface Orb {
  x: number; y: number; ax: number; ay: number; bx: number; by: number;
  age: number; value: number;
}

// All persistent progress, including still-airborne essence, belongs to the run's save graph.
export function newAscension() {
  return {
    charge: 0, earned: 0, level: 0, cooldown: 0,
    owned: [] as string[], offers: [] as string[], orbs: [] as Orb[],
  };
}
const reserves = [
  { id: 'heal', title: '生机重铸', description: '立刻回复全部生命。' },
  { id: 'reload', title: '瞬间蓄能', description: '回满推进力，所有法杖立即充能。' },
  { id: 'mint', title: '点石成金', description: '收下 35 枚金币，留到圣山换装。' },
];
export const ascensionCard = (id: string) => powers.find(p => p.id === id) ?? reserves.find(p => p.id === id)!;

/** Old saves contain only "playing". Never publish or import a partial/damaged frozen choice. */
export function checkpointableRun(run: DungeonLab['run']) {
  if (run.state === 'playing') return true;
  const a = run.ascension;
  return run.state === 'ascend' && !!a && Number.isSafeInteger(a.level) && a.level >= 0 &&
    Number.isSafeInteger(a.charge) && a.charge >= ESSENCE_CAP && a.cooldown === 0 &&
    Array.isArray(a.owned) && a.owned.every(id => powers.some(p => p.id === id)) &&
    new Set(a.owned).size === a.owned.length && Array.isArray(a.offers) && a.offers.length === 3 &&
    new Set(a.offers).size === 3 && a.offers.every(id => !!ascensionCard(id) && !a.owned.includes(id));
}

function draft(d: DungeonLab) {
  const a = d.run.ascension;
  const portable = !!d.wizard.wands.slots[0]?.rig && a.level >= 1 &&
    recipeHash(d.run.seed + ':welder:' + a.level) % 20 === 0;
  const pool = powers.map(p => p.id).filter(id => !a.owned.includes(id) && id !== PORTABLE_WELDER);
  if (portable && !a.owned.includes(PORTABLE_WELDER)) a.offers.push(PORTABLE_WELDER);
  const held = d.wizard.wands.slots[d.wizard.wands.selected];
  const usable = pool.filter(id => benefitsSlot(id, held) || globalPower(id));
  // Teach a real benefit on first contact. Leave the other slots open for alternate builds.
  const first = !a.level && ['double', 'siphon', 'pyre'].find(id => usable.includes(id));
  const guaranteed = first || usable[recipeHash(d.run.seed + ':fit:' + a.level) % Math.max(usable.length, 1)];
  if (guaranteed) a.offers.push(...pool.splice(pool.indexOf(guaranteed), 1));
  else if (pool.length) a.offers.push('mint'); // No compatible powers left: usable even at full health.
  const double = pool.indexOf('double');
  if (!a.level && double >= 0 && d.wizard.wands.slots.some(w => benefitsSlot('double', w))) {
    a.offers.push(...pool.splice(double, 1)); // A visible alternative for the other hand, not the only useful card.
  }
  while (pool.length && a.offers.length < 3) {
    const hash = recipeHash(d.run.seed + ':ascend:' + a.level + ':' + a.offers.length);
    a.offers.push(...pool.splice(hash % pool.length, 1));
  }
  for (const card of reserves) if (a.offers.length < 3 && !a.offers.includes(card.id)) a.offers.push(card.id);
  d.wizard.stop();
  d.run.state = 'ascend';
}

export function takeAscension(d: DungeonLab, index: number) {
  const a = d.run.ascension, { player, wands } = d.wizard;
  const pick = a.offers[index];
  if (d.run.state !== 'ascend' || !pick || a.charge < ESSENCE_CAP) return false;
  if (pick === 'heal') player.heal(player.maxHp);
  else if (pick === 'reload') {
    player.recoverMomentum(100);
    for (const w of wands.slots) {
      w.cooldown = 0;
      refreshWeapon(w, Infinity);
      w.remaining = w.burst;
    }
  }
  else if (pick === 'mint') d.run.gold += 35;
  else a.owned.push(pick);
  wands.ascensions = a.owned;
  a.offers.length = 0;
  a.level++;
  a.charge -= ESSENCE_CAP;
  a.cooldown = 24;
  d.wizard.stop();
  d.run.state = 'playing';
  d.onAudioCue?.('chest', player.x, player.y);
  return true;
}

// Only live for the duration of Enemies.step(). Damaging other enemies in a death callback
// would let its compaction pass silently discard newly killed enemies without granting credit.
const pending = new WeakMap<DungeonLab, Enemy[]>();
export function bindAscension(d: DungeonLab) {
  const deaths: Enemy[] = [];
  pending.set(d, deaths);
  const a = d.run.ascension ??= newAscension();
  d.wizard.wands.ascensions = a.owned;
  d.enemies.onDropGear = (x, y, elite, e) => {
    a.orbs.push({ x, y, ax:x, ay:y, bx:x, by:y, age:0, value:e.env ? 2 : 1 });
    d.gear.drop(x, y, elite, clearEncounter(d, e));
    deaths.push(e);
  };
}

export function stepAscension(d: DungeonLab) {
  const deaths = pending.get(d), p = d.wizard.player;
  if (deaths?.length) {
    for (const e of deaths) onKill(d, e);
    deaths.length = 0;
  }
  if (p.dead || d.run.state !== 'playing') return;
  const a = d.run.ascension;
  let live = 0;
  for (const o of a.orbs) {
    o.bx = o.ax; o.by = o.ay; o.ax = o.x; o.ay = o.y; o.age++;
    const dx = p.x + 3 - o.x, dy = p.y + 6 - o.y;
    if (o.age < 7) {
      o.y -= (7 - o.age) * .48;
    } else if (o.age >= 32 || dx * dx + dy * dy < 9) {
      a.charge += o.value;
      a.earned += o.value;
      d.onAudioCue?.('essence', p.x, p.y);
      continue;
    } else {
      const gain = Math.max(1 / (32 - o.age), (o.age - 6) * .016);
      o.x += dx * gain;
      o.y += dy * gain - (1 - gain) * .75;
    }
    a.orbs[live++] = o;
  }
  a.orbs.length = live;
  if (a.cooldown > 0) a.cooldown--;
  if (!a.cooldown && a.charge >= ESSENCE_CAP) draft(d);
}

export function drawAscension(d: DungeonLab, c: CanvasRenderingContext2D) {
  if (!d.run.ascension.orbs.length) return;
  c.save();
  for (const o of d.run.ascension.orbs) {
    c.fillStyle = c.strokeStyle = o.value === 2 ? '#ffd17d' : '#42ffcf';
    c.globalAlpha = .55;
    c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(o.bx, o.by); c.lineTo(o.ax, o.ay); c.lineTo(o.x, o.y); c.stroke();
    const x = Math.round(o.x), y = Math.round(o.y);
    c.globalAlpha = .25;
    c.fillRect(x - 3, y - 3, 7, 7);
    c.globalAlpha = 1;
    c.fillRect(x - 1, y - 2, 3, 5); c.fillRect(x - 2, y - 1, 5, 3);
    c.fillStyle = '#f1fff4';
    c.fillRect(x - 1, y - 1, 2, 2);
  }
  c.restore();
}
