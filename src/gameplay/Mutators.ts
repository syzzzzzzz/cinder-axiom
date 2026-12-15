import type { SimulationEngine } from '../core/SimulationEngine';
import { AIR, WATER, METAL, SPARK, ACID, ICE, SOLID, phase, MOVED } from '../core/materials';

import { abyssLabels } from '../i18n/Abyss';
import { ABYSS_IDS, mountAbyss } from './AbyssMutators';

export const BASE_MUTATOR_IDS = [
  'PERPETUAL_DARKNESS',
  'ACID_DRIP',
  'CRUDE_SURGE',
  'VOLATILE_PRESSURE',
  'OVERCHARGED_GRID',
  'SUBZERO_FREEZE',
] as const;
export const MUTATOR_IDS = [...BASE_MUTATOR_IDS, ...ABYSS_IDS] as const;
export const available = (depth: number): readonly MutatorId[] => depth < 7 ? BASE_MUTATOR_IDS : MUTATOR_IDS;
export type MutatorId = (typeof MUTATOR_IDS)[number];
export const MUTATOR_NAMES: Record<MutatorId, string> = {
  get HYPEROXIA() { return abyssLabels.HYPEROXIA; },
  get MAGNETIC_STORM() { return abyssLabels.MAGNETIC_STORM; },
  get ACID_RAIN() { return abyssLabels.ACID_RAIN; },
  get BRITTLE_GEOLOGY() { return abyssLabels.BRITTLE_GEOLOGY; },
  get THERMAL_SIPHON() { return abyssLabels.THERMAL_SIPHON; },
  get HYPOXIC_POCKETS() { return abyssLabels.HYPOXIC_POCKETS; },
  PERPETUAL_DARKNESS: '永夜停电',
  ACID_DRIP: '酸雨渗透',
  CRUDE_SURGE: '高压油井',
  VOLATILE_PRESSURE: '高爆气压',
  OVERCHARGED_GRID: '过载电网',
  SUBZERO_FREEZE: '极寒霜冻',
};
/** Depth-2 pacts reuse combat-legible mutators; neither reshapes generation, so the floor itself stays the same. */
export const DEPTH_PACT_DEPTH = 2;
export const DEPTH_PACTS = [
  { id: 'ACID_DRIP', brief: '二层的天花板会周期性滴落酸液，沾到会腐蚀受伤。' },
  { id: 'VOLATILE_PRESSURE', brief: '二层所有爆炸的范围和冲击都会增强，油火与火药会炸得更大更远。' },
] as const;
export type DepthPactId = (typeof DEPTH_PACTS)[number]['id'];
export const isDepthPact = (id: string): id is DepthPactId => DEPTH_PACTS.some((p) => p.id === id);
type Point = { x: number; y: number };
type Rect = Point & { width?: number; height?: number; w?: number; h?: number };
interface MutationLayout {
  pools: readonly (Rect & { material: number })[];
  rooms: readonly Rect[];
  dripNodes: readonly Point[];
  metalNodes: readonly Point[];
  spawn: Point;
}
const width = (r: Rect) => r.width ?? r.w ?? 0,
  height = (r: Rect) => r.height ?? r.h ?? 0;
function random(seed: string) {
  let n = 2166136261;
  for (let i = 0; i < seed.length; i++) n = Math.imul(n ^ seed.charCodeAt(i), 16777619);
  return n >>> 0;
}
export type MutatorState = { age: number; drip: number; random: number; metal: Point[][] };
export function applyMutators(
  sim: SimulationEngine,
  layout: MutationLayout,
  ids: readonly string[],
  seed: string | number,
  state?: MutatorState,
) {
  const has = new Set(ids),
    w = sim.world,
    W = w.width,
    H = w.height;
  if (state && (![state.age, state.drip, state.random].every(Number.isSafeInteger) ||
    state.age < 0 || state.drip < 120 || state.random < 0 || state.random > 0xffffffff ||
    !Array.isArray(state.metal))) throw new RangeError('Invalid mutator checkpoint');
  let rng = state?.random ?? random(String(seed));
  const roll = (limit: number) => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return Math.floor((rng / 4294967296) * limit);
  };
  if (!state) sim.chemistry.ambientTemperature = has.has('SUBZERO_FREEZE') ? -5 : 20;
  if (!state) sim.explosions.radiusScale = has.has('VOLATILE_PRESSURE') ? 1.25 : 1;
  if (!state) sim.explosions.velocityScale = has.has('VOLATILE_PRESSURE') ? 1.3 : 1;
  const deep = mountAbyss(sim, layout, has, !!state);
  const solid = (i: number) => w.mat[i] !== AIR && phase[w.mat[i]] === SOLID;
  // CRUDE_SURGE is a generation-time mutation: TowerGen changes each natural
  // reservoir and stamps sealed powder casks without ever rewriting player water.
  const metal: Point[][] = state?.metal ?? [];
  if (!state && has.has('OVERCHARGED_GRID')) {
    // Index connected metal structures only once, sampling potential arc nodes on
    // their boundaries. Even disjoint structures outside the viewport discharge.
    const seen = new Uint8Array(w.size),
      queue = new Int32Array(w.size);
    for (let i = 0; i < w.size; i++) {
      if (w.mat[i] !== METAL || seen[i]) continue;
      let end = 1;
      queue[0] = i;
      seen[i] = 1;
      const nodes: Point[] = [];
      let surface = 0;
      for (let head = 0; head < end; head++) {
        const p = queue[head],
          x = p % W,
          y = Math.floor(p / W);
        let exposed = false;
        for (let k = 0; k < 4; k++) {
          const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0),
            ny = y + (k === 2 ? 1 : k === 3 ? -1 : 0);
          if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
          const j = ny * W + nx;
          if (w.mat[j] !== METAL) {
            exposed = true;
            continue;
          }
          if (!seen[j]) {
            seen[j] = 1;
            queue[end++] = j;
          }
        }
        if (exposed && surface++ % 4 === 0) nodes.push({ x, y });
      }
      if (nodes.length) metal.push(nodes);
    }
  }
  const freeze = has.has('SUBZERO_FREEZE'),
    rain = has.has('ACID_DRIP'),
    shock = has.has('OVERCHARGED_GRID');
  let age = state?.age ?? 0, drip = state?.drip ?? 120 + roll(121);
  return {
    restoreOxygen: deep.restoreOxygen,
    checkpoint: () => ({ age, drip, random: rng, metal }),
    step(engine: SimulationEngine) {
      if (engine !== sim || engine.world !== w) return;
      age++;
      deep.tick(age, roll);
      if (rain && age >= drip) {
        drip = age + 120 + roll(121);
        const nodes = layout.dripNodes;
        if (nodes.length) {
          const n = nodes[roll(nodes.length)];
          for (let dy = 0; dy < 8; dy++) {
            const y = n.y + dy;
            if (y < 1 || y >= H - 1) continue;
            if (w.mat[y * W + n.x] !== AIR) continue;
            for (let dx = -1; dx <= 1; dx++)
              if (w.mat[y * W + n.x + dx] === AIR) sim.brush(n.x + dx, y, 0, ACID);
            break;
          }
        }
      }
      if (shock && age % 180 === 0)
        for (const nodes of metal) {
          let k = roll(nodes.length);
          for (let i = 0; i < nodes.length; i++, k = (k + 1) % nodes.length) {
            const n = nodes[k];
            if (w.mat[n.y * W + n.x] !== METAL) continue;
            sim.brush(n.x, n.y, 0, SPARK);
            for (const [dx, dy] of [
              [0, -1],
              [1, 0],
              [-1, 0],
              [0, 1],
            ]) {
              const x = n.x + dx,
                y = n.y + dy;
              if (x >= 0 && x < W && y >= 0 && y < H && w.mat[y * W + x] === AIR) {
                sim.brush(x, y, 0, SPARK);
                break;
              }
            }
            break;
          }
        }
      if (freeze && age % 12 === 0) {
        // Sample original reservoir columns as well as new water outside their old
        // bounds. A supported exposed surface freezes, never the bulk or a waterfall.
        for (let s = 0; s < 8; s++) {
          const p = layout.pools.length && s < 5 ? layout.pools[roll(layout.pools.length)] : null;
          const x = p ? p.x + roll(Math.max(1, width(p))) : roll(W),
            start = p ? Math.max(1, p.y - 5) : 1,
            end = p ? Math.min(H - 1, p.y + height(p) + 12) : H - 1;
          for (let y = start; y < end; y++) {
            const i = y * W + x;
            if (w.mat[i] !== WATER || w.mat[i - W] !== AIR || w.flags[i] & MOVED || w.temp[i] > 30)
              continue;
            const under = i + W;
            if (w.mat[under] !== WATER && !solid(under)) continue;
            // A still column must eventually rest on a floor rather than falling through a breach.
            let b = under;
            while (b < w.size && w.mat[b] === WATER) b += W;
            if (b >= w.size || !solid(b)) continue;
            sim.brush(x, y, 0, ICE);
            break;
          }
        }
      }
    },
  };
}
