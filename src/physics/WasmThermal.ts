import type { GridWorld } from '../core/GridWorld';
import { checkDimensions } from '../core/GridDimensions';
import type { Rects } from '../core/DirtyChunkManager';
import { MATERIAL_COUNT, METAL } from '../core/materials';
import { bindResidentPacket } from '../core/ResidentPacket';

export type ThermalMode = 'ts' | 'wasm-scalar' | 'wasm-simd';
interface FluxSink { flux(i: number, j: number, face: number): void }
const WORDS = 36, ABI = 2;
const kernels = new WeakMap<GridWorld, ThermalKernel>();

function setup(mode: ThermalMode, bytes: Uint8Array<ArrayBuffer>, w: GridWorld, testPackets: boolean) {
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
  const { air_phase_tile: airPhase, swap_packet: swapPacket } = instance.exports;
  const extra = Math.ceil(end / 16) * 16, meta = extra + 12*n;
  const packet = meta + 40 + 4*w.height;
  const burn = Math.ceil((packet + 5*n) / 2) * 2, color = Math.ceil((burn + 2*n) / 4) * 4;
  const hasPacket = testPackets && typeof swapPacket === 'function' && typeof airPhase === 'function' && n >= 32768;
  const extent = hasPacket ? color + 12*n : typeof airPhase === 'function' ? packet : end;
  const pages = Math.max(0, Math.ceil((extent - memory.buffer.byteLength) / 65536));
  if (pages) memory.grow(pages);
  const buffer = memory.buffer, descriptor = new Uint32Array(buffer, base, WORDS);
  descriptor.set([0x54464c58, ABI, WORDS, 1, w.width, w.height, w.width, 0, 0, w.width - 1, w.height - 1,
    nx, ny, end, MATERIAL_COUNT, METAL]);
  for (let j = 0; j < lengths.length; j++) {
    descriptor[16 + j*2] = ptr[j];
    descriptor[17 + j*2] = lengths[j];
  }
  const air = typeof airPhase === 'function' ? {
    run: airPhase, latent: new Float32Array(buffer, extra, n), last: new Uint32Array(buffer, extra + 4*n, n),
    previous: new Float32Array(buffer, extra + 8*n, n), result: new Int32Array(buffer, meta, 10),
    rows: new Float32Array(buffer, meta + 40, w.height),
  } : undefined;
  const packets = hasPacket && typeof swapPacket === 'function' ? {
    run: swapPacket, flags: new Uint8Array(buffer, packet, n), life: new Uint8Array(buffer, packet + n, n),
    moisture: new Uint8Array(buffer, packet + 2*n, n), acidStrength: new Uint8Array(buffer, packet + 3*n, n),
    flowDir: new Int8Array(buffer, packet + 4*n, n), burn: new Uint16Array(buffer, burn, n),
    colorRGBA: new Uint32Array(buffer, color, n), charge: new Uint32Array(buffer, color + 4*n, n),
    lightMetaRGBA: new Uint32Array(buffer, color + 8*n, n),
  } : undefined;
  return {
    base, memory, buffer, flux, air, packets, descriptor, exports: instance.exports, width: w.width, height: w.height,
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
    airTiles: 0, airCells: 0, packetSwaps: 0, sparseBypass: 0, ownershipBytes: 0,
    copyInBytes: 0, copyOutBytes: 0, faceEvents: 0, arenaBytes: 0,
  };
  private arena?: ReturnType<typeof setup>;
  private tsStart = 0;
  private packetCleanup?: () => void;
  private nativeThisTick = false;
  effective: ThermalMode = 'ts';
  reason = '';

  constructor(w: GridWorld, readonly mode: ThermalMode, bytes?: Uint8Array<ArrayBuffer>,
    private readonly opportunistic = false) {
    if (mode === 'ts') return;
    const start = performance.now();
    try {
      if ((mode !== 'wasm-scalar' && mode !== 'wasm-simd') || !bytes) throw Error('mode or module missing');
      // Install only after allocation and migration succeed. Never grow after publishing views.
      // Full-step furnace tests show the native CA packet call is slower; production uses the JS swap.
      const a = setup(mode, bytes, w, !this.opportunistic);
      a.mat.set(w.mat); a.temp.set(w.temp); a.frac.set(w.tempFraction); a.delta.set(w.tempNext);
      this.stats.ownershipBytes = w.size * 11;
      this.stats.arenaBytes = a.buffer.byteLength;
      w.mat = a.mat; w.temp = a.temp; w.tempFraction = a.frac; w.tempNext = a.delta;
      if (a.air) {
        a.air.latent.set(w.phaseHeat); w.phaseHeat = a.air.latent;
        this.stats.ownershipBytes += a.air.latent.byteLength;
      }
      if (a.packets) {
        const { run, ...lanes } = a.packets;
        for (const key of Object.keys(lanes) as (keyof typeof lanes)[]) {
          const target = lanes[key]; target.set(w[key]);
          Object.assign(w, { [key]: target });
          this.stats.ownershipBytes += target.byteLength;
        }
        this.packetCleanup = bindResidentPacket(w, (i, j) => {
          if (this.opportunistic && !this.nativeThisTick || a.memory.buffer !== a.buffer) return false;
          if (run(a.base, i, j) !== 1) throw Error('resident particle packet rejected');
          this.stats.packetSwaps++;
          return true;
        });
      }
      this.arena = a;
    } catch (err) { this.disable(err); }
    this.stats.setupMs = performance.now() - start;
  }
  resident(w: GridWorld) {
    const a = this.arena;
    return a && w.mat === a.mat && w.temp === a.temp && w.tempFraction === a.frac && w.tempNext === a.delta
      && a.memory.buffer === a.buffer && w.width === a.width && w.height === a.height ? a : undefined;
  }
  detach() { this.packetCleanup?.(); this.packetCleanup = undefined; }
  private disable(err: unknown) {
    this.detach();
    this.arena = undefined;
    this.effective = 'ts';
    this.stats.failures++;
    this.reason = String(err);
  }

  tryFlux(w: GridWorld, rect: Rects, k: Float32Array, sink: FluxSink | undefined,
    left: number, top: number, right: number, bottom: number) {
    this.nativeThisTick = false;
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
      this.nativeThisTick = true;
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
  kernels.get(w)?.detach();
  const backend = new ThermalKernel(w, mode, bytes, opportunistic);
  kernels.set(w, backend);
  return backend;
}
