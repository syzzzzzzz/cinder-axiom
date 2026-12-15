import TrialWorker from './ThermalTrial.worker?worker';
import type { TrialResult } from './ThermalTrial.worker';
import type { Modules } from '../perf/ThermalTrial';
import type { GridWorld } from '../core/GridWorld';
import { selectThermalKernel, thermalKernel } from '../physics/WasmThermal';

import { configureFieldWasm, fieldWasmStatus } from '../physics/CoarsePoisson';

declare const __RELEASE_WASM__: boolean;
const modules: Modules = {};
let result: TrialResult = { mode: 'ts', rows: [] };
let assetFailure: string | undefined;

async function loadFile(name: string, signal: AbortSignal) {
  const url = new URL(import.meta.env.BASE_URL + 'wasm/' + name + '.wasm', location.href);
  if (url.origin !== location.origin) throw Error('WASM asset must be same-origin');
  const response = await fetch(url, { credentials: 'same-origin', signal });
  if (!response.ok) throw Error('Cannot load ' + name + ': ' + response.status);
  return new Uint8Array(await response.arrayBuffer());
}

/** Load same-origin build outputs before any game scenes allocate their solver arenas. */
export async function prepareBrowserPhysics() {
  if (typeof __RELEASE_WASM__ === 'undefined' || !__RELEASE_WASM__ ||
      typeof WebAssembly === 'undefined') return;
  const load = new AbortController();
  const timer = setTimeout(() => load.abort(), 8000);
  try {
    const [scalar, simd, field] = await Promise.all([
      loadFile('thermal-scalar', load.signal), loadFile('thermal-simd', load.signal),
      loadFile('field-solver', load.signal),
    ]);
    if (!WebAssembly.validate(scalar)) throw Error('Thermal scalar WASM invalid');
    configureFieldWasm(field.buffer);
    modules['wasm-scalar'] = scalar;
    if (WebAssembly.validate(simd)) modules['wasm-simd'] = simd;
    result = { mode: 'wasm-scalar', rows: [] };
  } catch (error) {
    // Recover in the browser, but surface the reason so Release verification fails.
    assetFailure = error instanceof Error ? error.message : String(error);
  } finally { clearTimeout(timer); }
}

export function startThermalTrial() {
  if (!modules['wasm-scalar'] || typeof Worker === 'undefined' ||
      new URLSearchParams(location.search).get('skipBench') === '1') return;
  try {
    const worker = new TrialWorker();
    const timer = setTimeout(() => worker.terminate(), 8000);
    const stop = () => { clearTimeout(timer); worker.terminate(); };
    worker.onerror = e => { e.preventDefault(); stop(); };
    worker.onmessageerror = stop;
    worker.onmessage = ({ data }: MessageEvent<TrialResult>) => {
      stop();
      // Keep the correctness-checked built-in scalar if the worker times out or finds no parity sample.
      if (data.rows.length < 2) return;
      if (data.mode === 'ts' && data.rows.find(row => row.mode === 'wasm-scalar')?.exact) {
        result = { ...data, mode: 'wasm-scalar' };
      } else result = data;
    };
    worker.postMessage(modules);
  } catch { /* Worker unavailable: keep the loaded runtime choice. */ }
}

/** Bind at scene setup only, before any renderer captures the new SoA views. */
export function bindThermal(w: GridWorld) {
  const mode = result.mode;
  if (mode === 'ts' || thermalKernel(w) || !modules[mode]) return false;
  return !selectThermalKernel(w, mode, modules[mode], true).reason;
}

export function thermalStatus(w: GridWorld) {
  const backend = thermalKernel(w);
  return {
    recommended: result.mode, effective: backend?.effective ?? 'ts', failures: backend?.stats.failures ?? 0,
    nativeCalls: backend?.stats.nativeCalls ?? 0, trial: result.rows.map(row => ({ ...row })),
    scalarBytes: modules['wasm-scalar']?.byteLength ?? 0,
    simdBytes: modules['wasm-simd']?.byteLength ?? 0,
    field: fieldWasmStatus(), assetFailure,
  };
}
