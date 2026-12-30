/** The governor never treats CPU submit time as GPU time. Call once per presented frame. */
export type AdaptiveTier = 0 | 1 | 2;
export type QualityMode = 'auto' | 'highest' | 'eco';
export type DeviceClass = 'discrete' | 'integrated' | 'mobile' | 'software' | 'unknown';

export function classifyDevice(renderer: string, mobile: boolean): DeviceClass {
  if (/swiftshader|llvmpipe|software|lavapipe|softpipe/i.test(renderer)) return 'software';
  if (mobile || /adreno|mali|powervr|apple gpu/i.test(renderer)) return 'mobile';
  if (/intel|radeon.*(?:graphics|vega [3-9])|apple m\d/i.test(renderer)) return 'integrated';
  if (/geforce|quadro|radeon.*(?:rx|pro)|nvidia/i.test(renderer)) return 'discrete';
  return 'unknown';
}

export class AdaptiveGovernor {
  private readonly window = new Float64Array(60);
  private head = 0;
  private count = 0;
  private sum = 0;
  private slow = 0;
  private fast = 0;
  private hold = 0;
  private severe = 0;
  private level: AdaptiveTier;
  private policy: QualityMode = 'auto';

  constructor(readonly device: DeviceClass = 'unknown') {
    this.level = device === 'software' ? 2 : device === 'mobile' || device === 'integrated' ? 1 : 0;
  }
  resetHeadroom() {
    this.level = 0;
    this.clearSamples();
  }
  /** Preserve the selected tier, discard timing evidence across a menu/visibility discontinuity. */
  clearSamples() {
    this.window.fill(0);
    this.head = this.count = this.sum = this.slow = this.fast = this.hold = this.severe = 0;
  }
  get tier() { return this.level; }
  get mode() { return this.policy; }
  get meanMs() { return this.count ? this.sum / this.count : 0; }

  setMode(mode: QualityMode) {
    if (mode !== 'highest' && mode !== 'eco' && mode !== 'auto') return;
    if (this.policy === mode) return;
    this.policy = mode;
    if (mode === 'highest') this.level = 0;
    if (mode === 'eco' && this.level === 0) this.level = 1;
    this.clearSamples();
  }

  observe(frameMs: number, gpuTotalMs?: number | null): AdaptiveTier {
    // Caller excludes menu, hidden and paused frames. A *visible* 1 fps frame is still evidence.
    if (this.policy === 'highest' || !Number.isFinite(frameMs) || frameMs <= 0) {
      return this.level;
    }
    const gpu = typeof gpuTotalMs === 'number' && Number.isFinite(gpuTotalMs) ? gpuTotalMs : 0;
    // Bound each observation. One OS interruption must not poison the 60-frame mean for a full window.
    const ms = Math.min(80, Math.max(frameMs, gpu));
    this.severe = frameMs >= 250 ? Math.min(8, this.severe + 1) : 0;
    if (this.severe >= 8 && this.level < 2) {
      this.level = this.level === 0 ? 1 : 2;
      this.clearSamples();
      this.hold = 120;
      return this.level;
    }
    this.sum += ms - this.window[this.head];
    this.window[this.head] = ms;
    this.head = (this.head + 1) % this.window.length;
    this.count = Math.min(this.count + 1, this.window.length);
    if (this.count < this.window.length) return this.level;
    if (this.hold > 0) { this.hold--; return this.level; }
    // A locked 60 Hz display reports 16.7 ms even with ample headroom. Allow recovery
    // there unless an available GPU sample says the GPU is near saturation.
    const mean = this.meanMs;
    this.fast = mean < 17.4 && gpu < 14.5 ? this.fast + 1 : 0;
    this.slow = mean > 20.5 ? this.slow + 1 : 0;
    const floor = this.policy === 'eco' ? 1 : 0;
    if (this.slow >= 45 && this.level < 2) this.level = this.level === 0 ? 1 : 2;
    else if (this.fast >= 240 && this.level > floor) this.level = this.level === 2 ? 1 : 0;
    else return this.level;
    this.slow = this.fast = 0;
    this.hold = 120;
    return this.level;
  }
}
