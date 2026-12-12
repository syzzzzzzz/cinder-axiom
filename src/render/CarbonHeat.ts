import { CARBON_BLACK, lightAbsorption } from '../core/materials';
import type { GridWorld } from '../core/GridWorld';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { CarbonTargets } from './CarbonTargets';
import { GLPasses, type GL, type Program, type Target } from './GLPasses';
import vertex from './shaders/fullscreen.vert?raw';
import gather from './shaders/carbon_absorption.frag?raw';

const CAP = 32, CADENCE = 3;
// Simulation energy per unit of linear relative irradiance per world tick, not SI watts or lux.
const DOSE = 0.75;
type Slot = { pbo: WebGLBuffer; fence: WebGLSync | null; cells: Uint32Array; count: number;
  mat: Uint8Array | null; epoch: number; tick: number; dose: number };

/** Bounded, opt-in RC → sensible heat bridge. No per-frame allocation, waits or scene-wide readbacks. */
class CarbonSampler extends GLPasses {
  private readonly p: Program;
  private readonly targetMap: Target;
  private readonly coords = new Int32Array(CAP * 2);
  private readonly bytes = new Uint8Array(CAP * 4);
  private readonly slots: Slot[] = [];
  private lastTick = -1;
  private world: GridWorld | null = null;
  private readonly occupied = new Uint8Array(2048);
  private readonly witness = { material: CARBON_BLACK, change: (cell: number) => {
    if (!this.occupied[cell & 2047]) return;
    for (const slot of this.slots) {
      if (!slot.mat) continue;
      for (let i = 0; i < slot.count; i++) if (slot.cells[i] === cell) slot.cells[i] = 0xffffffff;
    }
  } };
  private unwatch() {
    if (this.world?.placementWitness === this.witness) this.world.placementWitness = undefined;
    this.world = null;
  }
  private epoch = -1;
  private material: Uint8Array | null = null;
  readonly stats = { submitted: 0, accepted: 0, discarded: 0, energy: 0 };
  constructor(gl: GL) {
    super(); this.gl = gl;
    const v = this.shader(gl.VERTEX_SHADER, vertex, 'carbon receiver');
    try {
      this.p = this.program(v, gather, 'carbon incident irradiance', ['u_incident'], ['u_pixel[0]']);
      this.targetMap = this.target(CAP, 1, gl.RGBA8, gl.NEAREST);
      for (let i = 0; i < 3; i++) {
        const pbo = gl.createBuffer();
        if (!pbo) throw new Error('carbon PBO unavailable');
        this.slots.push({ pbo, cells: new Uint32Array(CAP), count: 0, fence: null,
          mat: null, epoch: -1, tick: -1, dose: 0 });
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
        gl.bufferData(gl.PIXEL_PACK_BUFFER, CAP * 4, gl.STREAM_READ);
      }
    } catch (error) { this.dispose(); throw error; }
    finally {
      gl.deleteShader(v); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  }
  cancel() {
    this.lastTick = -1; this.unwatch();
    // Never recycle a buffer whose command might still be in flight.
    for (const slot of this.slots) slot.mat = null;
  }
  private poll(slot: Slot, sim: SimulationEngine, epoch: number) {
    if (!slot.fence) return;
    const g = this.gl, state = g.clientWaitSync(slot.fence, 0, 0);
    if (state === g.TIMEOUT_EXPIRED) return;
    const w = sim.world, elapsed = sim.ticks - slot.tick;
    const ready = state === g.ALREADY_SIGNALED || state === g.CONDITION_SATISFIED;
    if (ready && slot.mat === w.mat && epoch === slot.epoch && elapsed >= 0 && elapsed <= 18) {
      g.bindBuffer(g.PIXEL_PACK_BUFFER, slot.pbo);
      g.getBufferSubData(g.PIXEL_PACK_BUFFER, 0, this.bytes);
      g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
      for (let i = 0; i < slot.count; i++) {
        const index = slot.cells[i];
        if (w.mat[index] !== CARBON_BLACK) continue;
        const flux = (this.bytes[4*i] * 256 + this.bytes[4*i+1]) * (4 / 65535);
        if (!(flux > 0)) continue;
        const q = flux * lightAbsorption[CARBON_BLACK] * DOSE * slot.dose;
        this.stats.energy += sim.thermal.depositEnergy(index % w.width, Math.floor(index / w.width), q);
      }
      this.stats.accepted++;
    } else this.stats.discarded++;
    g.deleteSync(slot.fence); slot.fence = null; slot.mat = null;
  }
  update(sim: SimulationEngine, epoch: number, t: CarbonTargets, texture: WebGLTexture) {
    const g = this.gl, w = sim.world, tick = sim.ticks;
    if (epoch !== this.epoch || w.mat !== this.material || tick < this.lastTick) {
      this.cancel(); this.epoch = epoch; this.material = w.mat;
    }
    this.world = w; w.placementWitness = this.witness;
    let slot: Slot | undefined;
    for (const s of this.slots) { this.poll(s, sim, epoch); if (!s.fence) slot = s; }
    if (!t.count || !t.pixels || !slot || (this.lastTick >= 0 && tick - this.lastTick < CADENCE)) return;
    const n = Math.min(CAP, t.count), start = t.cursor % t.count;
    for (let i = 0; i < n; i++) {
      const p = t.pixels[(start+i)%t.count], x = p%t.width, y = Math.floor(p/t.width);
      this.coords[2*i] = x; this.coords[2*i+1] = t.height-1-y;
      slot.cells[i] = (t.y+y)*w.width+t.x+x;
    }
    t.cursor = (start+n)%t.count;
    slot.count = n; slot.tick = tick; slot.epoch = epoch; slot.mat = w.mat;
    const elapsed = this.lastTick < 0 ? 1 : Math.min(CADENCE, tick-this.lastTick);
    // Rotating through a plate's exposed receivers: bounded quadrature; no offscreen time catch-up.
    slot.dose = Math.min(18, elapsed*t.count/n);
    this.lastTick = tick;
    this.use(this.p, this.targetMap); g.viewport(0, 0, n, 1);
    this.bind(0, texture); g.uniform2iv(this.p.u['u_pixel[0]'], this.coords); this.triangle();
    g.bindBuffer(g.PIXEL_PACK_BUFFER, slot.pbo);
    g.readPixels(0, 0, n, 1, g.RGBA, g.UNSIGNED_BYTE, 0);
    this.occupied.fill(0);
    for (const s of this.slots) if (s.mat) {
      for (let i = 0; i < s.count; i++) this.occupied[s.cells[i] & 2047] = 1;
    }
    slot.fence = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, null); g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, g.drawingBufferWidth, g.drawingBufferHeight); g.flush();
    if (slot.fence) this.stats.submitted++;
  }
  dispose() {
    this.unwatch();
    const g = this.gl;
    for (const s of this.slots) { if (s.fence) g.deleteSync(s.fence); g.deleteBuffer(s.pbo); }
    for (const p of this.programHandles) g.deleteProgram(p);
    this.rollbackTargets(0, 0);
  }
}

export class CarbonHeat {
  private sampler: CarbonSampler | null = null;
  private failed = false;
  get stats() { return this.sampler?.stats ?? null; }
  update(g: GL, sim: SimulationEngine, epoch: number, t: CarbonTargets, texture: WebGLTexture | null) {
    if (!texture || !t.count) { this.sampler?.cancel(); return; }
    if (this.failed) return;
    try {
      this.sampler ??= new CarbonSampler(g);
      this.sampler.update(sim, epoch, t, texture);
    } catch { this.release(); this.failed = true; }
  }
  release(lost = false) {
    this.sampler?.cancel();
    if (!lost) this.sampler?.dispose();
    this.sampler = null; this.failed = false;
  }
}
