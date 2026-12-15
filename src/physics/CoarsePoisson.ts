/** Vertices on a regular coarse grid, with +x/+y faces and zero-flux inactive neighbors. */
declare const __FIELD_SOLVER__: string | undefined;
const ABI = 1, LANES = 5;
type Solve = (nx: number, ny: number, sweeps: number, omega: number) => number;
let configured: WebAssembly.Module | null | undefined;
let nativeCalls = 0;
let browserBytes = 0;
export function configureFieldWasm(bytes: ArrayBuffer) {
  configured = new WebAssembly.Module(bytes);
  browserBytes = bytes.byteLength;
}
export const fieldWasmStatus = () => ({ loadedBytes: browserBytes, nativeCalls });

function wasmModule() {
  if (configured !== undefined) return configured;
  configured = null;
  if (typeof WebAssembly === 'undefined' ||
    typeof __FIELD_SOLVER__ === 'undefined' || !__FIELD_SOLVER__) return configured;
  try {
    const bytes = Uint8Array.from(atob(__FIELD_SOLVER__), ch => ch.charCodeAt(0));
    configured = new WebAssembly.Module(bytes);
  } catch { /* Optional backend; the same TS stencil is authoritative when Wasm is absent. */ }
  return configured;
}

function workspace(n: number, module: WebAssembly.Module | null) {
  if (module) {
    const { memory, field_abi: abi, allocate_field: alloc, solve_field: solve } =
      new WebAssembly.Instance(module).exports;
    if (!(memory instanceof WebAssembly.Memory) || typeof abi !== 'function' || abi() !== ABI ||
      typeof alloc !== 'function' || typeof solve !== 'function') throw new Error('Field solver ABI');
    const at = Number(alloc(n));
    if (!Number.isInteger(at) || at <= 0 || at % 8 !== 0 ||
      at + n * LANES * 8 > memory.buffer.byteLength) throw new Error('Field solver layout');
    const run: Solve = (nx, ny, sweeps, omega) => Number(solve(nx, ny, sweeps, omega));
    return { arena: new Float64Array(memory.buffer, at, n * LANES), solve: run };
  }
  return { arena: new Float64Array(n * LANES), solve: undefined };
}

export class CoarsePoisson {
  readonly potential: Float64Array;
  readonly kx: Float64Array;
  readonly ky: Float64Array;
  readonly rhs: Float64Array;
  /** 0 = inactive (zero flux), 1 = unknown, 2 = fixed Dirichlet. */
  readonly status: Float64Array;
  private readonly nativeSolve?: Solve;
  sweeps = 0;

  constructor(readonly nx: number, readonly ny: number, module = wasmModule()) {
    const n = nx * ny;
    if (!Number.isSafeInteger(nx) || !Number.isSafeInteger(ny) || nx < 1 || ny < 1 || n > 4194304) {
      throw new RangeError('Field dimensions');
    }
    let memory: ReturnType<typeof workspace>;
    try { memory = workspace(n, module); }
    catch { memory = workspace(n, null); }
    this.nativeSolve = memory.solve;
    const a = memory.arena;
    this.potential = a.subarray(0, n);
    this.kx = a.subarray(n, n * 2);
    this.ky = a.subarray(n * 2, n * 3);
    this.rhs = a.subarray(n * 3, n * 4);
    this.status = a.subarray(n * 4, n * 5);
  }

  get backend() { return this.nativeSolve ? 'wasm' : 'ts'; }

  reset() {
    this.potential.fill(0);
    this.kx.fill(0);
    this.ky.fill(0);
    this.rhs.fill(0);
    this.status.fill(0);
    this.sweeps = 0;
  }

  solve(sweeps: number, omega = 1): number {
    if (!Number.isInteger(sweeps) || sweeps < 0 || sweeps > 512 || !(omega > 0 && omega < 2)) {
      throw new RangeError('Field solver iteration budget');
    }
    this.sweeps = this.status.includes(1) ? sweeps : 0;
    if (!this.sweeps) return 0;
    if (!this.nativeSolve) return this.solveTs(omega);
    const residual = this.nativeSolve(this.nx, this.ny, this.sweeps, omega);
    nativeCalls++;
    return residual;
  }

  private solveTs(omega: number) {
    for (let step = 0; step < this.sweeps; step++) for (let color = 0; color < 2; color++) {
      for (let y = 0; y < this.ny; y++) for (let x = (y + color) & 1; x < this.nx; x += 2) {
        this.cell(x, y, omega);
      }
    }
    let max = 0;
    for (let y = 0; y < this.ny; y++) for (let x = 0; x < this.nx; x++) {
      max = Math.max(max, this.cell(x, y, 0));
    }
    return max;
  }

  private cell(x: number, y: number, omega: number) {
    const { potential: v, status, kx, ky, nx, ny, rhs } = this, i = y * nx + x;
    if (status[i] !== 1) return 0;
    let k = 0, weighted = 0;
    if (x && status[i - 1]) { k += kx[i - 1]; weighted += kx[i - 1] * v[i - 1]; }
    if (x + 1 < nx && status[i + 1]) { k += kx[i]; weighted += kx[i] * v[i + 1]; }
    if (y && status[i - nx]) { k += ky[i - nx]; weighted += ky[i - nx] * v[i - nx]; }
    if (y + 1 < ny && status[i + nx]) { k += ky[i]; weighted += ky[i] * v[i + nx]; }
    if (omega > 0) {
      if (k > 0) v[i] += omega * ((weighted - rhs[i]) / k - v[i]);
      return 0;
    }
    return Math.abs(weighted - k * v[i] - rhs[i]);
  }
}
