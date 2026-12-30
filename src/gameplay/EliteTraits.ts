import { worldLabel } from '../ui/WorldLettering';
import * as M from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { EnemyKind } from './WorldGen';
import type { Enemy } from './EnemyBody';
import { put } from './EnemyTerrain';
import type { PhysicalHit } from './PhysicalCriticals';

// D1 and old saves keep the four original cores. New catalysts cannot roll on their own.
export const traits = ['法拉第铁甲', '自燃体', '导电体', '电解水银核'] as const;
export const eliteTraits = [...traits, '焦油囊', '裂晶亡语'] as const;
export type Trait = typeof eliteTraits[number];
export const traitColors = ['#e1aaff', '#ff9349', '#83fbfb', '#ffdc84', '#ffa3a1', '#c5ecff'];
const weakness = ['磁通', '浇水', '湿电', '低温', '冷冻', '酸蚀'];

// These species die on contact with their own emitter (FieldContacts). Preserve their
// environmental weakness, not an impossible affix. Never consume extra patrol/loot RNG.
const heatFragile: ReadonlySet<EnemyKind> = new Set([
  'rock_shell_carrier', 'marsh_gas_cyst', 'alkaline_spore_sac', 'crucible_solderer', 'cryo_oil_leech',
]);
function compatible(kind: EnemyKind | undefined, trait: Trait) {
  if (trait === '自燃体' && kind && heatFragile.has(kind)) return false;
  return trait !== '导电体' || kind !== 'marsh_gas_cyst';
}
function fit(pool: readonly Trait[], start: number, kind?: EnemyKind, occupied?: Trait) {
  for (let offset = 0; offset < pool.length; offset++) {
    const trait = pool[(start + offset) % pool.length];
    if (trait !== occupied && compatible(kind, trait)) return trait;
  }
  throw new RangeError('No compatible elite trait');
}

/** Separate keyed draw: do not consume a patrol, loot or world-generation RNG value. */
export function rollElite(x: number, y: number, depth: number, seed?: number, kind?: EnemyKind) {
  x = Math.floor(x); y = Math.floor(y);
  const old = (x + 3 * y + depth) & 3;
  if (depth < 2) return { core: fit(traits, old, kind), second: undefined };
  let h = Math.imul((seed ?? 0) ^ x, 0x9e3779b1);
  h = Math.imul(h ^ y, 0x85ebca6b);
  h = Math.imul(h ^ depth ^ (h >>> 16), 0xc2b2ae35);
  h ^= h >>> 16;
  const index = seed === undefined ? old : h & 3;
  const pick = (h >>> 2) % (eliteTraits.length - 1);
  const core = fit(traits, index, kind);
  return { core, second: fit(eliteTraits, pick < index ? pick : pick + 1, kind, core) };
}

function response(t: Trait, e: Enemy, hit: PhysicalHit, directSpell: boolean) {
  switch (t) {
    case '法拉第铁甲': return hit === 'flux' ? 1.25 : directSpell && hit !== 'impact' ? .32 : 1;
    case '自燃体': return e.wet >= 20 ? 1.65 : hit === 'heat' ? .25 : 1;
    case '导电体': return hit === 'arc' && (e.wetConductor || e.wet > 15) ? 1.8 : 1;
    case '电解水银核': return e.stains.brittleTicks ? 1.5 : hit === 'arc' ? .5 : 1;
    default: return 1;
  }
}

export function eliteScale(e: Enemy, hit: PhysicalHit, directSpell: boolean) {
  if (!e.trait) return 1;
  const a = response(e.trait, e, hit, directSpell);
  if (!e.secondaryTrait) return a;
  const b = response(e.secondaryTrait, e, hit, directSpell);
  // A successful counter always beats the other resistance; never multiply two modifiers.
  return a > 1 || b > 1 ? Math.max(a, b) : Math.min(a, b);
}

function emit(s: SimulationEngine, x: number, y: number, material: number) {
  const w = s.world;
  if (x < 0 || x >= w.width || y < 0 || y >= w.height || w.mat[y * w.width + x] !== M.AIR) return false;
  put(s, x, y, material);
  return w.mat[y * w.width + x] === material;
}

export function stepElite(s: SimulationEngine, e: Enemy, x: number, y: number) {
  // A waiting guard must not drain its reservoir or ignite its room off-screen.
  if (e.onWatch && e.lastPlayerHitTick < 0) return;
  if (e.hasTrait('自燃体') && e.tick % 25 === 0 && e.wet < 20 && !e.stains.coolantContact) {
    put(s, x, e.y - 1, M.FIRE);
  }
  if (e.hasTrait('导电体') && e.tick % 36 === 0 && (e.wetConductor || e.wet > 15)) {
    put(s, e.hasTrait('自燃体') ? x + 2 : x, e.y - 1, M.SPARK);
  }
  if (e.mercuryStock && !e.stains.brittleTicks && e.tick % 18 === 0) {
    const px = x + (e.tick % 36 ? 1 : -1) * e.width;
    if (emit(s, px, y, M.MERCURY)) e.mercuryStock--;
  }
  const sac = e.tarSac;
  if (sac && sac.left && !e.stains.brittleTicks && e.lastPlayerHitTick >= 0 &&
      e.tick - e.lastPlayerHitTick <= 1 && e.tick >= sac.ready) {
    const bottom = Math.floor(e.y + e.height) - 1;
    for (let i = -1; i <= 1 && sac.left; i++) {
      if (emit(s, x + i, bottom, M.STICKY_TAR)) sac.left--;
    }
    sac.ready = e.tick + 30;
  }
}

export function drawEliteTraits(ctx: CanvasRenderingContext2D, targets: readonly Enemy[]) {
  for (const e of targets) {
    if (!e.trait || e.dead) continue;
    const index = eliteTraits.indexOf(e.trait), x = Math.round(e.x + e.width / 2), y = Math.floor(e.y) - 7;
    const second = e.secondaryTrait;
    const info = second ? e.trait + '＋' + second + ' · ' + weakness[index] + '/' +
      weakness[eliteTraits.indexOf(second)] : e.trait + ' · ' + weakness[index];
    worldLabel(ctx, info, x, y, 'trait', traitColors[index]);
  }
}
