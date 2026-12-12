import { SimulationEngine } from '../core/SimulationEngine';
import { selectThermalKernel, type ThermalMode } from '../physics/WasmThermal';
import { seedSteadyStress, stepSteadyStress } from '../ui/SteadyStress';

type Mode = Exclude<ThermalMode, 'ts'>;
export type Modules = Partial<Record<Mode, Uint8Array<ArrayBuffer>>>;
interface Measurement {
  mode: ThermalMode;
  p50: number;
  p95: number;
  exact: boolean;
  nativeCalls: number;
}

export function chooseThermalMode(rows: Measurement[]): ThermalMode {
  const reference = rows.find(r => r.mode === 'ts');
  if (!reference || !reference.exact || !(reference.p50 > 0)) return 'ts';
  let best = reference;
  for (const row of rows) {
    if (!row.exact || !row.nativeCalls || !(row.p50 > 0) || row.p95 < row.p50) continue;
    if (row.p50 < reference.p50 * .95 && row.p95 <= reference.p95 && row.p50 < best.p50) best = row;
  }
  return best.mode;
}

function setup(mode: ThermalMode, modules: Modules) {
  const sim = new SimulationEngine(256, 144);
  sim.airflow.stencil.enabled = false;
  seedSteadyStress(sim.world);
  sim.chemistry.resetSeed(0x142857);
  sim.explosions.setSeed(0xa9b7);
  sim.dirty.curr.rect(0, 0, sim.world.width - 1, sim.world.height - 1);
  const kernel = mode === 'ts' ? null : selectThermalKernel(sim.world, mode, modules[mode], true);
  return { sim, kernel, mode, samples: [] as number[], exact: !kernel?.reason };
}

function sameBytes(a: ArrayBufferView, b: ArrayBufferView) {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const y = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

/** Local capability/performance check; complements (does not replace) CI's exhaustive field parity gate. */
export function runThermalTrial(modules: Modules) {
  const runs = [setup('ts', modules)];
  for (const mode of ['wasm-scalar', 'wasm-simd'] as const) {
    const bytes = modules[mode];
    if (bytes && typeof WebAssembly !== 'undefined' && WebAssembly.validate(bytes)) {
      const run = setup(mode, modules);
      if (run.exact) runs.push(run);
    }
  }
  if (runs.length === 1) return { mode: 'ts' as const, rows: [] };
  const warm = 24, samples = 48;
  for (let tick = 0; tick < warm + samples; tick++) {
    for (let j = 0; j < runs.length; j++) {
      const run = runs[(tick + j) % runs.length];
      const start = performance.now();
      stepSteadyStress(run.sim, tick);
      run.sim.step();
      const ms = performance.now() - start;
      if (tick >= warm) run.samples.push(ms);
    }
    if ((tick + 1) % 8 === 0) {
      const ref = runs[0].sim.world;
      for (let i = 1; i < runs.length; i++) {
        const run = runs[i], world = run.sim.world;
        for (const key of ['mat', 'temp', 'tempFraction', 'tempNext', 'flags'] as const) {
          if (!sameBytes(ref[key], world[key])) run.exact = false;
        }
      }
    }
  }
  const rows = runs.map(({ mode, kernel, samples, exact }) => {
    samples.sort((a, b) => a - b);
    const rank = (q: number) => samples[Math.ceil(q * samples.length) - 1];
    return { mode, p50: rank(.5), p95: rank(.95), exact: exact && !kernel?.reason,
      nativeCalls: kernel?.stats.nativeCalls ?? 0 };
  });
  return { mode: chooseThermalMode(rows), rows };
}
