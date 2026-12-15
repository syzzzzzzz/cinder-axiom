import type { StencilJob } from './StencilKernel';
import { buildStencil } from './StencilKernel';

export interface StencilPort {
  onmessage: ((event: { data: StencilJob }) => void) | null;
  onerror: ((event: { preventDefault(): void }) => void) | null;
  onmessageerror: (() => void) | null;
  postMessage(job: StencilJob, transfer: ArrayBufferLike[]): void;
  terminate(): void;
}

export class PressureStencil {
  static workerFactory: () => StencilPort | null = () => null;
  values: Float32Array;
  private worker: StencilPort | null = null;
  private job: StencilJob;
  private revision = -1;
  private current = -1;
  private busy = false;
  private initialized = false;
  enabled = true;
  accepted = 0;
  discarded = 0;

  constructor(w: number, h: number, private factory: () => StencilPort | null = PressureStencil.workerFactory) {
    this.values = new Float32Array(w * h);
    this.job = { mask: new Uint8Array(w * h), out: new Float32Array(w * h), w, h, revision: -1 };
  }

  ready(revision: number) { return this.current === revision; }
  get checkpointReady() { return !this.busy; }

  /** Worker transport is not simulation data. Detach only across a synchronous graph copy. */
  withCheckpointData<T>(copy: () => T): T {
    if (this.busy) throw RangeError('PHS3 checkpoint: pressure stencil copy still in flight');
    const worker = this.worker;
    this.worker = null;
    try { return copy(); }
    finally { this.worker = worker; }
  }

  refresh(mask: Uint8Array, revision: number) {
    if (!this.enabled) return;
    this.revision = revision;
    if (this.ready(revision) || this.busy) return;
    try {
      if (!this.initialized) {
        this.initialized = true;
        this.worker = this.factory();
        if (this.worker) {
          this.worker.onmessage = e => this.receive(e.data);
          this.worker.onerror = e => { e.preventDefault(); this.dispose(); };
          this.worker.onmessageerror = () => this.dispose();
        }
      }
      const j = this.job;
      if (!this.worker) {
        this.sync(mask, revision);
        return;
      }
      j.mask.set(mask);
      j.revision = revision;
      this.busy = true;
      this.worker.postMessage(j, [j.mask.buffer, j.out.buffer]);
    } catch { this.dispose(); this.sync(mask, revision); }
  }

  private sync(mask: Uint8Array, revision: number) {
    const { w, h } = this.job;
    for (let c = 0; c < 4; c++) buildStencil(mask, w, h, this.values, c);
    this.current = revision;
  }

  private receive(j: StencilJob) {
    this.job = j;
    this.busy = false;
    if (this.revision !== j.revision) { this.discarded++; return; }
    const old = this.values;
    this.values = j.out;
    j.out = old;
    this.current = j.revision;
    this.accepted++;
  }

  dispose() {
    if (this.worker) this.worker.terminate();
    this.worker = null;
    this.busy = false;
    this.initialized = true;
  }
}
