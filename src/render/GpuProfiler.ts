/** Non-overlapping elapsed queries: GPU total is the sum of draw passes, excluding uploads and presentation. */
type TimerExtension = { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number };
type GL = WebGL2RenderingContext;
type Pass = 'jfaSdfMs' | 'rcTraceMs' | 'rcMergeMs' | 'rcResolveMs' | 'legacyMs' | 'bloomCompositeMs';
const blank = () => ({
  jfaSdfMs: null as number | null,
  rcTraceMs: null as number | null,
  rcMergeMs: null as number | null,
  rcResolveMs: null as number | null,
  legacyMs: null as number | null,
  bloomCompositeMs: null as number | null,
  gpuTotalMs: null as number | null,
});
type Sample = ReturnType<typeof blank> & { sampleFrame: number; mode: string };
type Slot = { frame: number; mode: string; used: Pass[]; pool: WebGLQuery[] };
const newSlot = (): Slot => ({ frame: -1, mode: '', used: [], pool: [] });

export function identifyRenderer(gl: GL) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const unmaskedVendor: string | null = info ? gl.getParameter(info.UNMASKED_VENDOR_WEBGL) : null;
  const unmaskedRenderer: string | null = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null;
  const software = /swiftshader|llvmpipe|lavapipe|softpipe|software|\bcpu\b|basic render driver|swrast|warp\b/i;
  const gpu = /nvidia|geforce|radeon|intel.*(?:graphics|iris|arc|uhd|hd)|apple (?:m\d|gpu)|adreno|mali|powervr/i;
  const hardwareAccelerated = software.test([unmaskedVendor, unmaskedRenderer].join(' ')) ? false
    : gpu.test(unmaskedRenderer ?? '') ? true : null;
  return { unmaskedVendor, unmaskedRenderer, hardwareAccelerated };
}

export class GpuProfiler {
  private ext: TimerExtension | null;
  private slots = Array.from({ length: 12 }, newSlot);
  private active: Slot | null = null;
  private open = false;
  private frame = 0;
  private displayTime: number | null = null;
  private attempted = 0;
  private valid = 0;
  private disjoint = 0;
  private dropped = 0;
  private latest: Sample | null = null;
  private ready: Sample[] = [];
  private cpu: number | null = null;
  private cpuStart = 0;
  private invalidClock = false;

  constructor(private gl: GL) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }

  /** Call once per draw, or from a fresh rAF for tail collection; never spin to flush. */
  poll(displayTime?: number | null) {
    if (typeof displayTime === 'number') {
      if (this.displayTime === displayTime) return;
      this.displayTime = displayTime;
    }
    ++this.frame;
    if (!this.ext) return;
    this.invalidClock = Boolean(this.gl.getParameter(this.ext.GPU_DISJOINT_EXT));
    if (this.invalidClock) {
      this.disjoint += this.slots.filter(slot => slot.frame >= 0).length;
      this.resetSlots(true);
      this.latest = null;
      return;
    }
    for (const slot of this.slots) {
      if (slot.frame < 0 || this.frame - slot.frame < 5) continue;
      const available = slot.used.every((_, i) =>
        this.gl.getQueryParameter(slot.pool[i], this.gl.QUERY_RESULT_AVAILABLE));
      if (!available) continue;
      const sample = { ...blank(), sampleFrame: slot.frame, mode: slot.mode };
      let total = 0;
      for (const [i, pass] of slot.used.entries()) {
        const elapsed = Number(this.gl.getQueryParameter(slot.pool[i], this.gl.QUERY_RESULT)) / 1e6;
        sample[pass] = (sample[pass] ?? 0) + elapsed;
        total += elapsed;
      }
      sample.gpuTotalMs = total;
      if (!this.latest || slot.frame > this.latest.sampleFrame) this.latest = sample;
      this.ready.push(sample);
      if (this.ready.length > 256) this.ready.shift();
      this.valid++;
      slot.frame = -1;
    }
  }

  beginFrame(mode: string, displayTime?: number | null) {
    this.poll(displayTime);
    this.cpuStart = performance.now();
    this.attempted++;
    if (!this.ext) return;
    if (this.invalidClock) { this.disjoint++; return; }
    const slot = this.slots[this.frame % this.slots.length];
    if (slot.frame >= 0) { this.dropped++; return; }
    slot.frame = this.frame;
    slot.mode = mode;
    slot.used.length = 0;
    this.active = slot;
  }

  /** A new stage closes its predecessor; traces and merges may interleave. */
  stage(pass: Pass) {
    this.close();
    const slot = this.active;
    if (!slot || !this.ext) return;
    const index = slot.used.length;
    const query = index < 16 && (slot.pool[index] ?? this.gl.createQuery());
    if (!query) { this.cancel(); return; }
    slot.pool[index] = query;
    slot.used.push(pass);
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, query);
    this.open = true;
  }

  private close() {
    if (this.open && this.ext) this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.open = false;
  }

  cancel() {
    this.close();
    if (this.active) {
      this.active.frame = -1;
      this.dropped++;
    }
    this.active = null;
  }

  endFrame() {
    this.close();
    if (this.active && !this.active.used.length) this.cancel();
    this.active = null;
    this.cpu = performance.now() - this.cpuStart;
  }

  drain() { return this.ready.splice(0).sort((a, b) => a.sampleFrame - b.sampleFrame); }

  snapshot() {
    return {
      ...blank(), sampleFrame: null as number | null, mode: null as string | null, ...this.latest,
      currentFrame: this.frame, gpuTimingSupported: !!this.ext, cpuSubmitMs: this.cpu,
      submittedFrames: this.attempted, validFrames: this.valid, disjointFrames: this.disjoint,
      droppedFrames: this.dropped, validSampleRate: this.ext && this.attempted ? this.valid / this.attempted : null,
      gpuTotalScope: 'sum of lighting, bloom and composite draws; excludes uploads, swap and presentation',
    };
  }

  private resetSlots(remove: boolean) {
    for (const slot of this.slots) {
      if (remove) for (const query of slot.pool) this.gl.deleteQuery(query);
      slot.pool.length = slot.used.length = 0;
      slot.frame = -1;
    }
    this.active = null;
    this.open = false;
  }

  dispose(lost = false) {
    if (!lost) this.close();
    this.resetSlots(!lost);
    this.ext = this.latest = this.cpu = null;
    this.ready.length = 0;
  }
}
