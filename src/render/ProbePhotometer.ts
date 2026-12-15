import { GLPasses, type GL, type Program, type Target } from './GLPasses';
import fullscreen from './shaders/fullscreen.vert?raw';
import gather from './shaders/probe_photometer.frag?raw';

export interface Pin { id: number; x: number; y: number; generation: number }
export type Reading = (id: number, generation: number, tick: number, lux: number,
  available: number, frame: number, green: number, r: number, g: number, b: number, isRC: boolean) => void;

const PINS = 5; // Four user channels and a separate discovery witness.
const BUFFER_SIZE = PINS * 8;
interface Slot {
  ids: Int32Array; generations: Float64Array; rc: Uint8Array; count: number; epoch: number;
  tick: number; frame: number; sync: WebGLSync | null; buffer: WebGLBuffer;
}
function linear16(bytes: Uint8Array, i: number) {
  return (bytes[i] * 256 + bytes[i+4]) * (4 / 65535);
}

/** One two-texel RGB+luma packet per receiver. All scratch and tickets are allocated once. */
export class ProbePhotometer extends GLPasses {
  private p!: Program;
  private out!: Target;
  private readonly slots: Slot[] = [];
  private head = 0;
  private count = 0;
  private epoch = 0;
  private readonly bytes = new Uint8Array(BUFFER_SIZE);
  private readonly uv = new Float32Array(PINS * 2);
  // Consume the warm program before the pool closes. Failure only disables optional probe readings.
  static prepare(gl: GL) {
    try { return new ProbePhotometer(gl); }
    catch { return null; }
  }

  constructor(gl: GL) {
    super(); this.gl = gl;
    const v = this.shader(gl.VERTEX_SHADER, fullscreen, 'photometer vertex');
    try {
      this.p = this.program(v, gather, 'photometer', ['u_legacy', 'u_rc'], ['u_uv[0]', 'u_backend', 'u_split']);
      this.out = this.target(2*PINS, 1, gl.RGBA8, gl.NEAREST);
      for (let n = 0; n < 3; n++) {
        const buffer = gl.createBuffer();
        if (!buffer) throw new Error('photometer PBO unavailable');
        this.slots.push({buffer, ids: new Int32Array(PINS), generations: new Float64Array(PINS),
          rc: new Uint8Array(PINS), count: 0, epoch: -1, tick: -1, frame: -1, sync: null});
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
        gl.bufferData(gl.PIXEL_PACK_BUFFER, BUFFER_SIZE, gl.STREAM_READ);
      }
    } catch (error) { this.dispose(); throw error; }
    finally {
      gl.deleteShader(v); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  }
  get pending() { return this.count !== 0; }
  invalidate() { this.epoch++; }
  submit(pins: readonly Pin[], tick: number, frame: number, ox: number, oy: number, w: number, h: number,
    legacy: WebGLTexture, rc: WebGLTexture, backend: number, split: number) {
    if (this.count === this.slots.length || tick < 0) return;
    const s = this.slots[(this.head + this.count) % this.slots.length];
    let n = 0;
    for (let k = 0; k < pins.length && n < PINS; k++) {
      const p = pins[k];
      if (p.x < ox || p.x >= ox+w || p.y < oy || p.y >= oy+h) continue;
      this.uv[2*n] = (p.x-ox+.5)/w;
      this.uv[2*n+1] = 1-(p.y-oy+.5)/h;
      s.ids[n] = p.id; s.generations[n] = p.generation;
      s.rc[n] = Number(backend === 1 || (backend === 2 && this.uv[2*n] >= Math.fround(split)));
      n++;
    }
    if (!n) return;
    s.count = n; s.tick = tick; s.frame = frame; s.epoch = this.epoch;
    const g = this.gl;
    this.use(this.p, this.out); g.viewport(0, 0, 2*n, 1);
    this.bind(0, legacy); this.bind(1, rc);
    g.uniform2fv(this.p.u['u_uv[0]'], this.uv);
    g.uniform1i(this.p.u.u_backend, backend); g.uniform1f(this.p.u.u_split, split);
    this.triangle();
    g.bindBuffer(g.PIXEL_PACK_BUFFER, s.buffer);
    g.readPixels(0, 0, 2*n, 1, g.RGBA, g.UNSIGNED_BYTE, 0);
    s.sync = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (s.sync) this.count++;
    g.bindBuffer(g.PIXEL_PACK_BUFFER, null); g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, g.drawingBufferWidth, g.drawingBufferHeight); g.flush();
  }
  poll(tick: number, accept: Reading) {
    const gl = this.gl;
    while (this.count) {
      const s = this.slots[this.head], sync = s.sync!;
      const state = gl.clientWaitSync(sync, 0, 0);
      if (state === gl.TIMEOUT_EXPIRED) break;
      const ready = state === gl.ALREADY_SIGNALED || state === gl.CONDITION_SATISFIED;
      if (ready && s.epoch === this.epoch && tick >= s.tick) {
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, s.buffer);
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.bytes, 0, 8*s.count);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        for (let i = 0; i < s.count; i++) {
          const j = i*8, r = linear16(this.bytes,j), g = linear16(this.bytes,j+1), b = linear16(this.bytes,j+2);
          const lux = linear16(this.bytes,j+3), green = g / Math.max(1e-8, r+g+b);
          accept(s.ids[i], s.generations[i], s.tick, lux, tick, s.frame, green, r, g, b, Boolean(s.rc[i]));
        }
      }
      gl.deleteSync(sync); s.sync = null;
      this.head = (this.head+1)%this.slots.length; this.count--;
    }
  }
  dispose() {
    const g = this.gl;
    for (const s of this.slots) { if (s.sync) g.deleteSync(s.sync); g.deleteBuffer(s.buffer); }
    this.rollbackTargets(0, 0);
    for (const p of this.programHandles) g.deleteProgram(p);
  }
}
