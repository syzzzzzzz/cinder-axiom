import TrialWorker from './ThermalTrial.worker?worker';
import type { TrialResult } from './ThermalTrial.worker';
import type { Modules } from '../perf/ThermalTrial';
import type { GridWorld } from '../core/GridWorld';
import { selectThermalKernel, thermalKernel } from '../physics/WasmThermal';

// Only locally compiled and bundled modules. No module URL, localStorage code or external binary fetch.
declare const __THERMAL_MODULES__: Partial<Record<keyof Modules, string>>;
const modules: Modules = {};
let result: TrialResult = { mode: 'ts', rows: [] };

export function startThermalTrial() {
  if (typeof __THERMAL_MODULES__ === 'undefined' || typeof WebAssembly === 'undefined' ||
      typeof Worker === 'undefined' || new URLSearchParams(location.search).get('skipBench') === '1') return;
  try {
    for (const key of ['wasm-scalar', 'wasm-simd'] as const) {
      const encoded = __THERMAL_MODULES__[key];
      if (encoded) modules[key] = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
    }
    if (!modules['wasm-scalar'] && !modules['wasm-simd']) return;
    const worker = new TrialWorker();
    const timer = setTimeout(() => worker.terminate(), 8000);
    const stop = () => { clearTimeout(timer); worker.terminate(); };
    worker.onerror = e => { e.preventDefault(); stop(); };
    worker.onmessageerror = stop;
    worker.onmessage = ({ data }: MessageEvent<TrialResult>) => { stop(); result = data; };
    worker.postMessage(modules);
  } catch { /* CSP, worker or module unavailable: retain plain TS. */ }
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
  };
}
