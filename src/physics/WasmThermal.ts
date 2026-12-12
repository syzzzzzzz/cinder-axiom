import type { GridWorld } from '../core/GridWorld';
import { checkDimensions } from '../core/GridDimensions';
import type { Rects } from '../core/DirtyChunkManager';
import { MATERIAL_COUNT, METAL } from '../core/materials';

export type ThermalMode = 'ts' | 'wasm-scalar' | 'wasm-simd';
interface FluxSink { flux(i: number, j: number, face: number): void }
const WORDS = 36, ABI = 2;
const kernels = new WeakMap<GridWorld, ThermalKernel>();

function setup(mode: ThermalMode, bytes: Uint8Array<ArrayBuffer>, w: GridWorld) {
  checkDimensions(w.width, w.height);
  if (typeof WebAssembly === 'undefined' || !WebAssembly.validate(bytes)) throw Error('unsupported Wasm');
  const module = new WebAssembly.Module(bytes);
  const instance = new WebAssembly.Instance(module);
  const { memory, arena_base, abi_version, variant, flux } = instance.exports;
  if (!(memory instanceof WebAssembly.Memory) || !(memory.buffer instanceof ArrayBuffer) ||
      typeof arena_base !== 'function' || typeof abi_version !== 'function' || typeof variant !== 'function' ||
      typeof flux !== 'function' || abi_version() !== ABI || variant() !== Number(mode === 'wasm-simd')) {
    throw Error('thermal ABI or variant mismatch');
  }
  const base = Number(arena_base()), n = w.size, nx = Math.ceil(w.width / 16), ny = Math.ceil(w.height / 16);
  if (base < 16 || !Number.isInteger(base) || base % 16 || base > memory.buffer.byteLength) {
    throw Error('bad thermal arena');
  }
  const c = nx * ny, pairs = MATERIAL_COUNT * MATERIAL_COUNT;
  const lengths = [n, 2*n, 4*n, 4*n, 2*c, 2*c, 2*c, 2*c, 4*pairs, 8*n];
  let end = base + WORDS * 4;
  const ptr = lengths.map(len => { const p = Math.ceil(end / 16) * 16; end = p + len; return p; });
  const pages = Math.max(0, Math.ceil((end - memory.buffer.byteLength) / 65536));
  if (pages) memory.grow(pages);
  const buffer = memory.buffer, descriptor = new Uint32Array(buffer, base, WORDS);
  descriptor.set([0x54464c58, ABI, WORDS, 1, w.width, w.height, w.width, 0, 0, w.width - 1, w.height - 1,
    nx, ny, end, MATERIAL_COUNT, METAL]);
  for (let j = 0; j < lengths.length; j++) {
    descriptor[16 + j*2] = ptr[j];
    descriptor[17 + j*2] = lengths[j];
  }
  return {
    base, memory, buffer, flux, descriptor, exports: instance.exports, width: w.width, height: w.height,
    mat: new Uint8Array(buffer, ptr[0], n), temp: new Int16Array(buffer, ptr[1], n),
    frac: new Float32Array(buffer, ptr[2], n), delta: new Float32Array(buffer, ptr[3], n),
    x0: new Int16Array(buffer, ptr[4], c), y0: new Int16Array(buffer, ptr[5], c),
    x1: new Int16Array(buffer, ptr[6], c), y1: new Int16Array(buffer, ptr[7], c),
    k: new Float32Array(buffer, ptr[8], pairs), faces: new Uint32Array(buffer, ptr[9], n*2),
    coefficients: undefined as Float32Array | undefined,
  };
}

/** Only explicitly registered worlds have a backend. Never persist instrumentation or Wasm memory in world saves. */
class ThermalKernel {
  readonly stats = {
    nativeCalls: 0, tsCalls: 0, setupMs: 0, preparationMs: 0, kernelMs: 0, commitMs: 0, failures: 0,
    sparseBypass: 0, ownershipBytes: 0, copyInBytes: 0, copyOutBytes: 0, faceEvents: 0, arenaBytes: 0,
  };
  private arena?: ReturnType<typeof setup>;
  private tsStart = 0;
  effective: ThermalMode = 'ts';
  reason = '';

  constructor(w: GridWorld, readonly mode: ThermalMode, bytes?: Uint8Array<ArrayBuffer>,
    private readonly opportunistic = false) {
    if (mode === 'ts') return;
    const start = performance.now();
    try {
      if ((mode !== 'wasm-scalar' && mode !== 'wasm-simd') || !bytes) throw Error('mode or module missing');
      // Install only after allocation and migration succeed. Never grow after publishing views.
      const a = setup(mode, bytes, w);
      a.mat.set(w.mat); a.temp.set(w.temp); a.frac.set(w.tempFraction); a.delta.set(w.tempNext);
      this.stats.ownershipBytes = w.size * 11;
      this.stats.arenaBytes = a.buffer.byteLength;
      w.mat = a.mat; w.temp = a.temp; w.tempFraction = a.frac; w.tempNext = a.delta;
      this.arena = a;
    } catch (err) { this.disable(err); }
    this.stats.setupMs = performance.now() - start;
  }
  resident(w: GridWorld) {
    const a = this.arena;
    return a && w.mat === a.mat && w.temp === a.temp && w.tempFraction === a.frac && w.tempNext === a.delta
      && a.memory.buffer === a.buffer && w.width === a.width && w.height === a.height ? a : undefined;
  }
  private disable(err: unknown) {
    this.arena = undefined;
    this.effective = 'ts';
    this.stats.failures++;
    this.reason = String(err);
  }

  tryFlux(w: GridWorld, rect: Rects, k: Float32Array, sink: FluxSink | undefined,
    left: number, top: number, right: number, bottom: number) {
    const a = this.arena, stats = this.stats;
    if (a && this.opportunistic && rect.count <= 24) {
      stats.sparseBypass++;
      this.effective = 'ts';
      this.tsStart = performance.now();
      return false;
    }
    if (a) {
      let count: number;
      let executing = false;
      try {
        const start = performance.now();
        if (!this.resident(w) || rect.width !== w.width || rect.height !== w.height || a.k.length !== k.length) {
          throw Error('stale thermal arena');
        }
        const d = a.descriptor;
        d[7] = left; d[8] = top; d[9] = right; d[10] = bottom;
        if (a.coefficients !== k) {
          a.k.set(k); a.coefficients = k;
          stats.copyInBytes += k.byteLength;
        }
        a.x0.set(rect.x0); a.y0.set(rect.y0); a.x1.set(rect.x1); a.y1.set(rect.y1);
        stats.copyInBytes += rect.x0.length * 8 + 16;
        const prepared = performance.now();
        stats.preparationMs += prepared - start;
        executing = true;
        count = a.flux(a.base);
        // ABI v2 returns negative codes only before the first write. Never replay a partial trap.
        executing = !(Number.isInteger(count) && count < 0);
        stats.kernelMs += performance.now() - prepared;
        if (!Number.isInteger(count) || count < 0 || count > a.faces.length || a.memory.buffer !== a.buffer) {
          throw Error('thermal flux rejected descriptor: ' + count);
        }
      } catch (err) {
        this.disable(err);
        if (executing) throw err;
        this.tsStart = performance.now();
        return false;
      }
      // No fallback after dispatch starts: replaying on a partial exception could duplicate a receiver's event.
      const begin = performance.now();
      if (sink) for (let p = 0; p < count; p++) {
        const key = a.faces[p], i = key >>> 1, j = i + ((key & 1) ? w.width : 1);
        const difference = (w.temp[j] + w.tempFraction[j]) - (w.temp[i] + w.tempFraction[i]);
        sink.flux(i, j, difference * k[w.mat[i] * MATERIAL_COUNT + w.mat[j]]);
      }
      stats.commitMs += performance.now() - begin;
      stats.faceEvents += count;
      stats.nativeCalls++;
      this.effective = this.mode;
      return true;
    }
    this.tsStart = performance.now();
    return false;
  }

  recordTs() {
    this.stats.kernelMs += performance.now() - this.tsStart;
    this.stats.tsCalls++;
  }
}

export function thermalKernel(w: GridWorld) { return kernels.get(w); }

/** Additional kernels must share the fixed arena; do not grow its memory or retain views across resize. */
export function thermalArena(w: GridWorld) { return kernels.get(w)?.resident(w); }

/** Install trusted, bundled modules only. Calling this again replaces the arena at a fixed-step boundary. */
export function selectThermalKernel(
  w: GridWorld, mode: ThermalMode, bytes?: Uint8Array<ArrayBuffer>, opportunistic = false,
) {
  const backend = new ThermalKernel(w, mode, bytes, opportunistic);
  kernels.set(w, backend);
  return backend;
}
