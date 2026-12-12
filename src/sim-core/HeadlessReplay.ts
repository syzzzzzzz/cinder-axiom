import { SimulationEngine } from '../core/SimulationEngine';
import { FIRE, OIL, SAND, STONE, WATER } from '../core/materials';
export { encodeSnapshot, decodeSnapshot } from './SnapshotCodec';

const drops = [WATER, OIL, SAND, FIRE] as const;
const width = 96, height = 64;

export interface ReplayFrame {
  readonly tick: number;
  readonly width: number;
  readonly height: number;
  /** Named sampled lanes; these are deliberately not a restorable world snapshot. */
  readonly lanes: ReadonlyArray<readonly [number, ArrayBufferView]>;
}

function sample(sim: SimulationEngine): ReplayFrame {
  const w = sim.world, a = sim.airflow, g = sim.atmosphere;
  return { tick: sim.ticks, width, height, lanes: [
    [1, w.mat], [2, w.flags], [3, w.temp], [4, w.tempFraction], [5, w.phaseHeat],
    [6, w.moisture], [7, w.acidStrength], [8, w.charge], [9, w.burn], [10, w.life], [11, w.flowDir],
    [12, a.vx], [13, a.vy], [14, a.pressure], [15, g.oxygen], [16, g.fuelGas],
  ] };
}

/** Runs the production TS timestep, without browser, input devices, audio or renderer. */
export function replayHeadless(seed: number, ticks: number, visit: (frame: ReplayFrame) => void) {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw RangeError('Expected a uint32 seed');
  if (!Number.isSafeInteger(ticks) || ticks < 1 || ticks > 10000) throw RangeError('Expected 1..10000 ticks');
  const sim = new SimulationEngine(width, height), w = sim.world;
  sim.chemistry.resetSeed(seed);
  sim.explosions.setSeed(seed ^ 0x4fa128f1);
  for (let x = 0; x < width; x++) w.set(x, height - 2, STONE);
  sim.dirty.curr.rect(0, 0, width - 1, height - 1);
  let input = seed;
  for (let i = 0; i < ticks; i++) {
    if (i % 5 === 0) {
      input = (Math.imul(input, 1664525) + 1013904223) >>> 0;
      const x = 12 + input % 70, y = 10;
      w.set(x, y, drops[(input >>> 8) % drops.length]);
      sim.dirty.paint(x, y);
    }
    sim.step();
    if (sim.ticks % 500 === 0 || sim.ticks === ticks) visit(sample(sim));
  }
}
