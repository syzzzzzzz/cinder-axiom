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
  const { memory, arena_base, abi_version, variant, flux } = new WebAssembly.Instance(module).exports;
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
    base, memory, buffer, flux, descriptor, width: w.width, height: w.height,
    mat: new Uint8Array(buffer, ptr[0], n), temp: new Int16Array(buffer, ptr[1], n),
    frac: new Float32Array(buffer, ptr[2], n), delta: new Float32Array(buffer, ptr[3], n),
    x0: new Int16Array(buffer, ptr[4], c), y0: new Int16Array(buffer, ptr[5], c),
    x1: new Int16Array(buffer, ptr[6], c), y1: new Int16Array(buffer, ptr[7], c),
    k: new Float32Array(buffer, ptr[8], pairs), faces: new Uint32Array(buffer, ptr[9], n*2),
    coefficientsLoaded: false,
  };
}

/** Only explicitly registered worlds have a backend. Never persist instrumentation or Wasm memory in world saves. */
class ThermalKernel {
  readonly stats = {
    nativeCalls: 0, tsCalls: 0, setupMs: 0, preparationMs: 0, kernelMs: 0, commitMs: 0, failures: 0,
    copyInBytes: 0, copyOutBytes: 0, faceEvents: 0, arenaBytes: 0,
  };
  private arena?: ReturnType<typeof setup>;
  private tsStart = 0;
  effective: ThermalMode = 'ts';
  reason = '';

  constructor(w: GridWorld, readonly mode: ThermalMode, bytes?: Uint8Array<ArrayBuffer>) {
    if (mode === 'ts') return;
    const start = performance.now();
    try {
      if ((mode !== 'wasm-scalar' && mode !== 'wasm-simd') || !bytes) throw Error('mode or module missing');
      this.arena = setup(mode, bytes, w);
      this.stats.arenaBytes = this.arena.buffer.byteLength;
    } catch (err) { this.disable(err); }
    this.stats.setupMs = performance.now() - start;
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
    if (a) {
      let count: number;
      try {
        const start = performance.now();
        if (a.memory.buffer !== a.buffer || w.width !== a.width || w.height !== a.height) {
          throw Error('stale thermal arena');
        }
        const d = a.descriptor;
        d[7] = left; d[8] = top; d[9] = right; d[10] = bottom;
        if (!a.coefficientsLoaded) {
          a.k.set(k); a.coefficientsLoaded = true;
          stats.copyInBytes += k.byteLength;
        }
        a.mat.set(w.mat); a.temp.set(w.temp); a.frac.set(w.tempFraction); a.delta.set(w.tempNext);
        a.x0.set(rect.x0); a.y0.set(rect.y0); a.x1.set(rect.x1); a.y1.set(rect.y1);
        stats.copyInBytes += w.size * 11 + rect.x0.length * 8 + 16;
        const prepared = performance.now();
        stats.preparationMs += prepared - start;
        count = a.flux(a.base);
        stats.kernelMs += performance.now() - prepared;
        if (!Number.isInteger(count) || count < 0 || count > a.faces.length || a.memory.buffer !== a.buffer) {
          throw Error('thermal flux rejected descriptor: ' + count);
        }
      } catch (err) {
        this.disable(err);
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
      w.tempNext.set(a.delta);
      stats.commitMs += performance.now() - begin;
      stats.copyOutBytes += w.tempNext.byteLength;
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

/** Install trusted, bundled modules only. Calling this again replaces the arena at a fixed-step boundary. */
export function selectThermalKernel(w: GridWorld, mode: ThermalMode, bytes?: Uint8Array<ArrayBuffer>) {
  const backend = new ThermalKernel(w, mode, bytes);
  kernels.set(w, backend);
  return backend;
}
