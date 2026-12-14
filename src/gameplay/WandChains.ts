import { CRACKED, FOUNDATION } from '../core/TerrainHardness';
import { emitDiscovery } from '../progression/DiscoverySignals';
import type { SimulationEngine } from '../core/SimulationEngine';
import { AIR, FIRE, SMOKE, ICE, OIL, ROCK, STONE } from '../core/materials';
import { wand } from './WandCatalog';

export const START_KITS = { oil: '油匠：铺油 → 余热点火', storm: '潮汐：布水 → 连锁放电' };
export const AMPS = {
  BALANCED: '平衡 · 无副作用',
  STABLE_FOCUS:'稳定聚焦 · 无散射，延长挖掘光束',
  HIGH_PRESSURE:'高压水箭 · 提升弹速及射程',
  OVERHEAT: '过载余热 · 扩大爆燃，身侧升温冒火',
  RECOIL: '高压反冲 · 冲击风场，施法者后退',
  BLOOD: '脆化血契 · 充能减半，潮湿与酸液伤害翻倍',
  FOCUS: '聚光聚焦 · 增程穿透，双倍耗魔且怕烟',
};
export type Amp = keyof typeof AMPS;
export function startPair(id: keyof typeof START_KITS) {
  const oil = id === 'oil';
  return [
    wand(oil ? '倾油壶' : '引潮壶', 'NONE', oil ? 'OIL_FLASK' : 'WATER_FLASK', 11, 25, 100, 32, 0, 4),
    Object.assign(wand(oil ? '余烬杖' : '震潮杖', oil ? 'OIL_PRIMER' : 'WET_CRIT',
      oil ? 'FIREBALL' : 'CHAIN_LIGHTNING', 15, 36, 110, 35, 0, 3),
    { amplifier: (oil ? 'OVERHEAT' : 'RECOIL') as Amp }),
  ];
}
export interface WandOwner { vx: number; vy: number; activateThrustOverheat?: () => void }

export function castCost(sim: SimulationEngine, amp: Amp, x: number, y: number, dx: number, dy: number,
  owner?: WandOwner) {
  if (amp === 'OVERHEAT') {
    owner?.activateThrustOverheat?.();
    const w = sim.world;
    for (let k = -3; k <= 3; k++) {
      const a = Math.floor(x + k), b = Math.floor(y - 2);
      if (a < 0 || a >= w.width || b < 0 || b >= w.height) continue;
      const i = a + b * w.width;
      w.temp[i] = Math.min(1000, w.temp[i] + 90);
      if (Math.abs(k) === 3 && w.mat[i] === AIR) sim.brush(a, b, 0, FIRE);
      sim.dirty.paint(a, b);
    }
  }
  if (amp === 'RECOIL') {
    const d = Math.hypot(dx, dy) || 1;
    sim.airflow.impulse(x + dx / d * 5, y + dy / d * 5, 18, 7);
    if (owner) {
      owner.vx -= 2.4 * dx / d; owner.vy -= 2.4 * dy / d;
      if (-(owner.vx*dx + owner.vy*dy)/d >= 2) emitDiscovery(sim.world,'F11');
    }
  }
}
export const smokeLoss = (cell: number, amp: Amp) => cell === SMOKE && amp === 'FOCUS' ? 14 : 0;

// A combat spark dislodges one pre-fractured brick. A fresh intact face stops repeated shots.
export function strikeCrack(sim: SimulationEngine, x: number, y: number, vx: number, vy: number) {
  const w = sim.world, i = y * w.width + x;
  if (w.mat[i] !== STONE || !(w.flags[i] & CRACKED) || w.isBedrock(x, y)) return;
  sim.markBreachSource(x, y, 0);
  sim.brush(x, y, 0, ROCK);
  sim.particles.lift(i, -vx * .2, -vy * .2 - .6);
}

// Transfer the fireball's heat into the contiguous ice face before the pressure wave.
export function thawFace(sim: SimulationEngine, x: number, y: number) {
  const w = sim.world,
    first = y * w.width + x;
  if (w.mat[first] !== ICE || (w.flags[first] & FOUNDATION)) return;
  const seen = new Set<number>([first]),
    queue = [first];
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k],
      a = i % w.width,
      b = Math.floor(i / w.width);
    w.temp[i] = Math.max(w.temp[i], 48);
    sim.chemistry.cell(a, b);
    sim.dirty.paint(a, b);
    for (const [u, v] of [
      [a - 1, b],
      [a + 1, b],
      [a, b - 1],
      [a, b + 1],
    ]) {
      if (u < 0 || v < 0 || u >= w.width || v >= w.height || (u - x) ** 2 + (v - y) ** 2 > 49) continue;
      const j = v * w.width + u;
      if (!seen.has(j) && w.mat[j] === ICE && !(w.flags[j] & FOUNDATION)) {
        seen.add(j);
        queue.push(j);
      }
    }
  }
}

export function oilPrimer(sim: SimulationEngine, x: number, y: number, oiled = 0) {
  if (oiled > 8) return true;
  const w = sim.world;
  for (let j = Math.max(0, y - 3); j <= Math.min(w.height - 1, y + 3); j++)
    for (let i = Math.max(0, x - 3); i <= Math.min(w.width - 1, x + 3); i++)
      if (w.mat[j * w.width + i] === OIL) return true;
  return false;
}

// Bend the tangential component at an axis-aligned interface; retain total internal reflection.
export function crystalBend(ray: { vx: number; vy: number }, faceX: boolean, entering: boolean) {
  const ratio = entering ? 1 / 1.55 : 1.55;
  const tangent = (faceX ? ray.vy : ray.vx) * ratio;
  if (Math.abs(tangent) >= 1) {
    if (faceX) ray.vx *= -1;
    else ray.vy *= -1;
    return false;
  }
  const sign = Math.sign(faceX ? ray.vx : ray.vy) || 1;
  const normal = sign * Math.sqrt(1 - tangent * tangent);
  ray.vx = faceX ? normal : tangent;
  ray.vy = faceX ? tangent : normal;
  return true;
}
