import { worldLabel } from '../ui/WorldLettering';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { Enemy } from './EnemyBody';

const N = 64, LIFE = 38;
const colors = ['#fff8e8', '#ffc05a', '#a4ff91', '#9cecff', '#ffe398'];
const worlds = new WeakMap<SimulationEngine, BattleMarks>();
const actors = new WeakMap<Enemy, { sim: SimulationEngine; marks: BattleMarks }>();
class BattleMarks {
  readonly x = new Float32Array(N);
  readonly y = new Float32Array(N);
  readonly labels = new Array<string>(N);
  readonly born = new Int32Array(N).fill(-LIFE - 1);
  readonly ink = new Uint8Array(N);
  cursor = 0;
  put(t: number, x: number, y: number, value: number, ink: number) {
    const k = this.cursor++ & (N - 1);
    this.x[k] = x; this.y[k] = y; this.born[k] = t; this.ink[k] = ink;
    this.labels[k] = ink === 4 ? '×' + value : String(value);
  }
  draw(c: CanvasRenderingContext2D, tick: number) {
    // Newest first: a hit in a very dense pack must not be displaced by a fading number.
    for (let k = 1; k <= N; k++) {
      const i = (this.cursor - k) & (N - 1), age = tick - this.born[i];
      if (age < 0 || age >= LIFE) continue;
      const ink = this.ink[i], kind = ink === 1 || ink === 4 ? 'critical' : 'damage';
      const y = this.y[i] - 7 - age * 0.3;
      worldLabel(c, this.labels[i], this.x[i], y, kind, colors[ink], Math.min(1, (LIFE - age) / 11));
    }
  }
}
function marksFor(sim: SimulationEngine) {
  const prior = worlds.get(sim);
  if (prior) return prior;
  const marks = new BattleMarks();
  worlds.set(sim, marks);
  return marks;
}
export function bindBattleActor(sim: SimulationEngine, enemy: Enemy) {
  const prior = actors.get(enemy);
  if (!prior || prior.sim !== sim) actors.set(enemy, { sim, marks: marksFor(sim) });
}
export function resetBattleMarks(sim: SimulationEngine) {
  const marks = worlds.get(sim);
  if (marks) { marks.born.fill(-LIFE - 1); marks.cursor = 0; }
}
export function emitBattleDamage(e: Enemy, amount: number, source: string, critical: boolean) {
  const item = actors.get(e);
  if (!item || amount <= 0) return;
  const ink = critical ? 1 : /腐蚀|酸/.test(source) ? 2 : /电|冰|涡/.test(source) ? 3 : 0;
  item.marks.put(item.sim.ticks, e.x + e.width / 2, e.y, Math.min(999, Math.ceil(amount)), ink);
}
export function markEnvironmentalKill(sim: SimulationEngine, x: number, y: number, multiplier: 2 | 3) {
  marksFor(sim).put(sim.ticks, x, y - 3, multiplier, 4);
}
export function drawBattleMarks(sim: SimulationEngine, c: CanvasRenderingContext2D) {
  worlds.get(sim)?.draw(c, sim.ticks);
}
