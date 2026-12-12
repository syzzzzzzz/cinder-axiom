import { BENCH_VERSION, SAMPLE_FRAMES, WARMUP_FRAMES, type Hardware } from './BootHardware';
import { cadenceP90, computeScores, sampleStats, type HardwareProfile } from './BootScores';
export * from './BootHardware';
export * from './BootScores';

export type CalibrationIssue = 'unsupported' | 'insufficient' | 'incomplete';
export interface CalibrationLive {
  phase: 'compile' | 'warmup' | 'sample' | 'drain';
  fraction: number;
  fps: number;
  gpuMs: number | null;
  cpuMs: number | null;
}
export function gpuStats(values: readonly number[]) {
  return values.length >= Math.ceil(SAMPLE_FRAMES / 2) ? sampleStats(values) : null;
}
export function isSampleFrame(index: number) {
  return Number.isInteger(index) && index >= WARMUP_FRAMES && index < WARMUP_FRAMES + SAMPLE_FRAMES;
}
export function measuredStats(frames: readonly number[]) {
  if (frames.length !== WARMUP_FRAMES + SAMPLE_FRAMES) throw new RangeError('Incomplete calibration');
  return sampleStats(frames.filter((_, index) => isSampleFrame(index)));
}
function nextFrame(end: number, signal?: AbortSignal): Promise<number | null> {
  return new Promise(resolve => {
    if (signal?.aborted || performance.now() >= end) { resolve(null); return; }
    const stop = () => done(null);
    const done = (t: number | null) => {
      cancelAnimationFrame(id); clearTimeout(timer);
      signal?.removeEventListener('abort', stop); resolve(t);
    };
    const id = requestAnimationFrame(t => done(t));
    const timer = setTimeout(stop, Math.max(0, end - performance.now()));
    signal?.addEventListener('abort', stop, { once: true });
  });
}
export async function runCalibration(canvas: HTMLCanvasElement, hw: Hardware,
  onProgress: (fraction: number, live?: CalibrationLive) => void = () => {}, signal?: AbortSignal,
  issue: (why: CalibrationIssue) => void = () => {}): Promise<HardwareProfile | null> {
  const initStart = performance.now(), initDeadline = initStart + 9000;
  let scene: ReturnType<typeof import('./BootScene').bootScene> | undefined;
  let context: WebGL2RenderingContext | null = null;
  let release: WEBGL_lose_context | null = null;
  const cpu: number[] = [], frames: number[] = [], gpu: number[] = [], wanted = new Set<number>();
  try {
    onProgress(0.02, { phase: 'compile', fraction: 0.02, fps: 0, gpuMs: null, cpuMs: null });
    const { bootScene } = await import('./BootScene');
    if (signal?.aborted || performance.now() >= initDeadline) return null;
    scene = bootScene(canvas);
    // Acquire this extension before queueing work: a fresh getExtension can synchronously
    // drain the whole queued GPU workload on software drivers.
    context = canvas.getContext('webgl2');
    release = context?.getExtension('WEBGL_lose_context') ?? null;
    const gl = scene.renderer;
    const rcValid = () => gl.effectiveBackend === 'rc' && !!context && !context.isContextLost();
    const healthy = () => rcValid() && context!.getError() === context!.NO_ERROR;
    if (!healthy()) return null;
    if (!gl.getGpuMetrics().gpuTimingSupported) { issue('unsupported'); return null; }
    // Prime cold shader compilation outside the timed measurement deadline.
    scene.step(); scene.draw();
    if (!rcValid() || signal?.aborted || performance.now() >= initDeadline) return null;

    const start = performance.now(), deadline = start + 5200;
    let prev = 0, latestGpu: number | null = null, latestCpu: number | null = null, smoothDt = 16.7;
    const collect = () => {
      for (const row of gl.drainGpuSamples()) {
        const ms = row.gpuTotalMs;
        if (row.mode !== 'rc' || row.rcTraceMs === null || ms === null || !Number.isFinite(ms) || ms <= 0) continue;
        latestGpu = ms;
        if (wanted.delete(row.sampleFrame)) gpu.push(ms);
      }
    };
    const totalFrames = WARMUP_FRAMES + SAMPLE_FRAMES;
    for (let frame = 0; frame <= totalFrames; frame++) {
      const t = await nextFrame(deadline, signal);
      if (t === null || performance.now() >= deadline || document.hidden) return null;
      if (prev > 0 && t > prev) smoothDt = smoothDt * 0.8 + (t - prev) * 0.2;
      if (isSampleFrame(frame - 1)) frames.push(t - prev);
      prev = t;
      if (frame === totalFrames) break;
      const before = performance.now(); scene.step();
      latestCpu = performance.now() - before;
      cpu.push(latestCpu);
      // Adaptive keep-warm: prevent fast GPUs from dropping into P8 idle clocks at 60Hz,
      // while adding zero extra draws on slower hardware (>= 7.2ms).
      const probe = latestGpu ?? 6;
      const extra = frame < 16 ? (probe < 9 ? 1 : 0) : probe < 4.5 ? 2 : probe < 7.2 ? 1 : 0;
      for (let k = 0; k < extra; k++) scene.draw();
      scene.draw();
      if (!rcValid()) return null;
      if (isSampleFrame(frame)) wanted.add(gl.getGpuMetrics().currentFrame);
      collect();
      const frac = 0.05 + 0.90 * ((frame + 1) / totalFrames);
      onProgress(frac, {
        phase: frame < WARMUP_FRAMES ? 'warmup' : 'sample',
        fraction: frac,
        fps: smoothDt > 0 ? Math.round(1000 / smoothDt) : 0,
        gpuMs: latestGpu,
        cpuMs: latestCpu,
      });
    }
    const supported = gl.getGpuMetrics().gpuTimingSupported;
    const drainDeadline = Math.min(deadline, performance.now() + 1200);
    while (!signal?.aborted && performance.now() < drainDeadline && supported && gpu.length < SAMPLE_FRAMES) {
      gl.pollGpuFrame(); collect();
      onProgress(0.97, {
        phase: 'drain', fraction: 0.97,
        fps: smoothDt > 0 ? Math.round(1000 / smoothDt) : 0,
        gpuMs: latestGpu, cpuMs: latestCpu,
      });
      if (await nextFrame(drainDeadline, signal) === null) break;
    }
    if (!healthy() || signal?.aborted || document.hidden || !frames.every(ms => ms > 0)) return null;
    const c = measuredStats(cpu), f = sampleStats(frames), g = gpuStats(gpu);
    if (!g) { issue('insufficient'); return null; }
    const cadenceP90Ms = cadenceP90(frames);
    return {
      ...computeScores(g.steady, c.steady, f.p50, f.p95, hw.isSoftwareRenderer, cadenceP90Ms), cadenceP90Ms,
      fingerprint: hw.fingerprint, isSoftwareRenderer: hw.isSoftwareRenderer, benchVersion: BENCH_VERSION,
      gpuSteadyMs: g.steady, cpuSteadyMs: c.steady,
      gpuP50Ms: g.p50, gpuP75Ms: g.p75, gpuP95Ms: g.p95,
      cpuP50Ms: c.p50, cpuP75Ms: c.p75, cpuP95Ms: c.p95, totalP50Ms: f.p50, totalP95Ms: f.p95,
      renderProxyP75Ms: null, timingSource: 'gpu-query',
      validGpuSamples: gpu.length, gpuTimingSupported: supported, manualLocked: false, timestamp: Date.now(),
      calibrationDurationMs: performance.now() - start,
      cpuSamples: cpu.length - WARMUP_FRAMES, frameSamples: frames.length,
    };
  } catch { return null; } finally {
    setTimeout(() => {
      try {
        scene?.dispose();
        if (context && release) releaseWhenIdle(context, release);
      } catch { /* A lost context may already have reclaimed all its resources. */ }
    }, 0);
  }
}

function releaseWhenIdle(gl: WebGL2RenderingContext, release: WEBGL_lose_context) {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) return;
  gl.flush();
  const until = performance.now() + 30000;
  const poll = () => {
    if (gl.isContextLost()) return;
    const state = gl.clientWaitSync(fence, 0, 0);
    if (state === gl.TIMEOUT_EXPIRED && performance.now() < until) { setTimeout(poll, 100); return; }
    gl.deleteSync(fence);
    if (state === gl.ALREADY_SIGNALED || state === gl.CONDITION_SATISFIED) {
      if (gl.canvas instanceof HTMLCanvasElement) gl.canvas.dataset.benchmarkContextRetired = 'true';
      release.loseContext();
    }
  };
  setTimeout(poll, 100);
}
