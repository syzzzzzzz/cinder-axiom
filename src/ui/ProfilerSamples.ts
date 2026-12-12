/** One time-aligned column per presented frame. Costs are CPU elapsed time, not GPU queries. */
export const PROFILE_FRAMES = 120;
function totals() {
  return {
    frameCount: 0, fps: 0, p95Ms: 0, p99Ms: 0, caMs: 0, thermalMs: 0, airflowMs: 0, renderMs: 0,
    activeChunksPct: 0, particles: 0, audioNodes: 0, backend: 'unavailable',
  };
}
export class ProfilerSamples {
  readonly frame = new Float64Array(PROFILE_FRAMES);
  readonly ca = new Float64Array(PROFILE_FRAMES);
  readonly thermal = new Float64Array(PROFILE_FRAMES);
  readonly airflow = new Float64Array(PROFILE_FRAMES);
  readonly render = new Float64Array(PROFILE_FRAMES);
  private readonly sorted = new Float64Array(PROFILE_FRAMES);
  count = 0;
  head = 0;
  activeChunksPct = 0;
  particles = 0;
  audioNodes = 0;
  backend = 'unavailable';
  private caTotal = 0;
  private heatTotal = 0;
  private windTotal = 0;
  reset() {
    this.count = this.head = 0;
    this.begin();
  }
  begin() { this.caTotal = this.heatTotal = this.windTotal = 0; }
  tick(ca: number, heat: number, wind: number) {
    this.caTotal += ca;
    this.heatTotal += heat;
    this.windTotal += wind;
  }
  record(frameMs: number, renderMs: number) {
    const i = this.head;
    this.frame[i] = frameMs;
    this.ca[i] = this.caTotal;
    this.thermal[i] = this.heatTotal;
    this.airflow[i] = this.windTotal;
    this.render[i] = renderMs;
    this.head = (i + 1) % PROFILE_FRAMES;
    this.count = Math.min(this.count + 1, PROFILE_FRAMES);
  }
  /** UI/debug read only; no snapshots or sorting inside the sampler. Partial windows exclude previous runs. */
  snapshot(out = totals()) {
    const n = this.count, k = Math.max(1, n);
    let total = 0, ca = 0, heat = 0, wind = 0, render = 0;
    for (let i = 0; i < n; i++) {
      total += this.frame[i];
      ca += this.ca[i]; heat += this.thermal[i]; wind += this.airflow[i]; render += this.render[i];
    }
    this.sorted.set(this.frame);
    this.sorted.fill(Infinity, n);
    this.sorted.sort();
    out.frameCount = n;
    out.fps = total ? n * 1000 / total : 0;
    out.p95Ms = n ? this.sorted[Math.ceil(n * .95) - 1] : 0;
    out.p99Ms = n ? this.sorted[Math.ceil(n * .99) - 1] : 0;
    out.caMs = ca / k; out.thermalMs = heat / k; out.airflowMs = wind / k; out.renderMs = render / k;
    out.activeChunksPct = this.activeChunksPct; out.particles = this.particles;
    out.audioNodes = this.audioNodes; out.backend = this.backend;
    return out;
  }
}
