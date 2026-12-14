/// <reference types="vite/client" />
import { GLPasses, type GL, type Program, type Target } from './GLPasses';
import seedSource from './shaders/jfa_seed.frag?raw';
import floodSource from './shaders/jfa_flood.frag?raw';
import distanceSource from './shaders/jfa_distance.frag?raw';

export const distanceShaderSources = [seedSource, floodSource, distanceSource] as const;

/** Full-precision, top-origin distances in simulation pixels, never normalized/display-encoded. */
export class JumpFloodSDF extends GLPasses {
  private seed!: Program;
  private flood!: Program;
  private distance!: Program;
  private sites!: [Target, Target];
  private distances!: Target;
  private readonly startStride: number;
  private stale = true;

  constructor(gl: GL, vertex: WebGLShader, width: number, height: number) {
    super();
    this.gl = gl;
    this.startStride = 2 ** (Math.ceil(Math.log2(Math.max(width, height))) - 1);
    try {
      this.seed = this.program(vertex, seedSource, 'JFA optical seeds', ['u_lightMetaTex'], []);
      this.flood = this.program(vertex, floodSource, 'JFA nearest sites', ['u_sites'], ['u_stride']);
      this.distance = this.program(vertex, distanceSource, 'Euclidean distance certificate', ['u_sites'], []);
      const grid = () => this.target(width, height, gl.RGBA32F, gl.NEAREST);
      this.sites = [grid(), grid()];
      this.distances = this.target(width, height, gl.RG32F, gl.NEAREST);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  invalidate() { this.stale = true; }
  get dirty() { return this.stale; }
  get textureHandle() { return this.distances.texture; }

  update(lightMeta: WebGLTexture) {
    if (!this.stale) return;
    let front = 0;
    this.use(this.seed, this.sites[front]);
    this.bind(0, lightMeta);
    this.triangle();
    for (let stride = this.startStride; stride >= 1; stride /= 2) {
      this.use(this.flood, this.sites[1 - front]);
      this.bind(0, this.sites[front].texture);
      this.gl.uniform1i(this.flood.u.u_stride, stride);
      this.triangle();
      front = 1 - front;
    }
    this.use(this.distance, this.distances);
    this.bind(0, this.sites[front].texture);
    this.triangle();
    this.stale = false;
  }

  dispose() {
    this.rollbackTargets(0, 0);
    for (const p of this.programHandles) this.gl.deleteProgram(p);
    this.programHandles.length = 0;
  }
}
