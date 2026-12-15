export const FIXED_STEP_MS = 1000 / 60;
/** The decorative menu runs at 20 Hz and never queues a burst of missed ticks. */
export function menuDelta(ms: number) {
  return Math.min(3 * FIXED_STEP_MS, Math.max(0, ms)) / 3;
}
/** Snap coarsened 60 Hz rAF deltas (within +/-1.5 ms) to exact 1-tick cadence to prevent 0-1-2 beat judder. */
export function snapDisplayDelta(deltaMs: number, timeScale: number) {
  return timeScale === 1 && deltaMs >= FIXED_STEP_MS - 1.5 && deltaMs <= FIXED_STEP_MS + 1.5
    ? FIXED_STEP_MS
    : deltaMs;
}
/** All inputs use milliseconds. Bound catch-up work to five ticks; presentation can skip, physics cannot take a larger dt. */
export class FrameClock {
  accumulator = 0;
  reset() {
    this.accumulator = 0;
  }
  advance(deltaMs: number, timeScale: number, shouldStop: () => boolean, tick: () => void): number {
    if (shouldStop()) {
      this.reset();
      return 0;
    }
    this.accumulator += Math.min(100, Math.max(0, deltaMs)) * timeScale;
    let ticks = 0;
    // Exact display periods multiplied by 0.05/0.1 can round a few ulps below a full tick.
    while (ticks < 5 && this.accumulator >= FIXED_STEP_MS - 1e-9) {
      this.accumulator = Math.max(0, this.accumulator - FIXED_STEP_MS);
      tick();
      ticks++;
      if (shouldStop()) {
        this.reset();
        break;
      }
    }
    if (ticks === 5 && this.accumulator >= FIXED_STEP_MS - 1e-9) {
      this.accumulator %= FIXED_STEP_MS;
      if (this.accumulator >= FIXED_STEP_MS - 1e-9) this.reset();
    }
    return ticks;
  }
}

const wallMs = () => performance.now();
/** EWMA of one CPU-side phase in ms. Absence means the phase did not run, not a fabricated benchmark. */
export function samplePhase(
  previousMs: number,
  work?: () => void,
  now: () => number = wallMs,
): number {
  if (!work) return 0;
  const start = now();
  work();
  return previousMs * 0.82 + (now() - start) * 0.18;
}
