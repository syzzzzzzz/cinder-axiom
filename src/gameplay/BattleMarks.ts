import type { SimulationEngine } from '../core/SimulationEngine';
import type { Enemy } from './EnemyBody';

const N = 64, LIFE = 38;
const glyphs = [
  0b111101101101111, 0b010110010010111, 0b111001111100111, 0b111001111001111, 0b101101111001001,
  0b111100111001111, 0b111100111101111, 0b111001010010010, 0b111101111101111, 0b111101111001111,
  0b000101010101000,
];
const colors = ['#fff8e8', '#ffc05a', '#a4ff91', '#9cecff', '#ffe398'];
const worlds = new WeakMap<SimulationEngine, BattleMarks>();
const actors = new WeakMap<Enemy, { sim: SimulationEngine; marks: BattleMarks }>();
class BattleMarks {
  readonly x = new Float32Array(N);
  readonly y = new Float32Array(N);
  readonly value = new Uint16Array(N);
  readonly born = new Int32Array(N).fill(-LIFE - 1);
  readonly ink = new Uint8Array(N);
  cursor = 0;
  put(t: number, x: number, y: number, value: number, ink: number) {
    const k = this.cursor++ & (N - 1);
    this.x[k] = x; this.y[k] = y; this.value[k] = value; this.born[k] = t; this.ink[k] = ink;
  }
  draw(c: CanvasRenderingContext2D, tick: number) {
    c.save();
    for (let i = 0; i < N; i++) {
      const age = tick - this.born[i];
      if (age < 0 || age >= LIFE) continue;
      const ink = this.ink[i], scale = ink === 1 || ink === 4 ? 2 : 1;
      const n = this.value[i], count = n < 10 ? 1 : n < 100 ? 2 : 3;
      const x = Math.round(this.x[i]) - (ink === 4 ? 4 : count * 2) * scale;
      const y = Math.round(this.y[i] - 7 - age * 0.3);
      c.globalAlpha = Math.min(1, (LIFE - age) / 11);
      c.fillStyle = colors[ink];
      if (ink === 4) drawGlyph(c, 10, x, y, scale);
      let power = count === 1 ? 1 : count === 2 ? 10 : 100;
      for (let k = 0; k < count; k++, power /= 10)
        drawGlyph(c, Math.floor(n / power) % 10, x + (k + Number(ink === 4)) * 4 * scale, y, scale);
    }
    c.restore();
  }
}
function drawGlyph(c: CanvasRenderingContext2D, id: number, x: number, y: number, size: number) {
  const bits = glyphs[id];
  for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++)
    if (bits & (1 << (14 - j * 3 - i))) c.fillRect(x + i * size, y + j * size, size, size);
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
