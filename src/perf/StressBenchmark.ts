import type { Hardware } from './BootHardware';
import { sampleStats } from './BootScores';
import { W, H } from '../core/materials';

export interface StressStageSpec {
  readonly level: number;
  readonly label: string;
  readonly drawPasses: number;
  readonly simSteps: number;
  readonly durationMs: number;
}
export const STRESS_STAGES: readonly StressStageSpec[] = [
  { level: 1, label: '1× 满血 ULTRA 稳态基准', drawPasses: 1, simSteps: 1, durationMs: 5000 },
  { level: 2, label: '2× 双倍光追丝滑拉载', drawPasses: 2, simSteps: 1, durationMs: 5000 },
  { level: 3, label: '3× 满载光热持续拷机', drawPasses: 3, simSteps: 1, durationMs: 5000 },
  { level: 4, label: '峰值热稳压测（高密反应）', drawPasses: 3, simSteps: 1, durationMs: 5000 },
];
export interface StressStageResult {
  level: number;
  label: string;
  drawPasses: number;
  frames: number;
  avgFps: number;
  lowFps: number;
  gpuSteadyMs: number | null;
  gpuP95Ms: number | null;
  cpuSteadyMs: number;
  throughputMpx: number;
}
export interface StressLive {
  stage: number;
  totalStages: number;
  label: string;
  drawPasses: number;
  fraction: number;
  fps: number;
  gpuMs: number | null;
  cpuMs: number | null;
}
export interface StressReport {
  renderer: string;
  durationMs: number;
  totalFrames: number;
  totalDraws: number;
  peakThroughputMpx: number;
  minFps: number;
  avgFps: number;
  stages: StressStageResult[];
  contextLost: boolean;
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
export async function runStressTest(
  canvas: HTMLCanvasElement,
  hw: Hardware,
  onProgress: (live: StressLive) => void = () => {},
  signal?: AbortSignal,
): Promise<StressReport | null> {
  let scene: ReturnType<typeof import('./BootScene').bootScene> | undefined;
  let context: WebGL2RenderingContext | null = null;
  let release: WEBGL_lose_context | null = null;
  const totalBudget = STRESS_STAGES.reduce((acc, s) => acc + s.durationMs, 0);
  try {
    const { bootScene } = await import('./BootScene');
    if (signal?.aborted) return null;
    scene = bootScene(canvas);
    context = canvas.getContext('webgl2');
    release = context?.getExtension('WEBGL_lose_context') ?? null;
    const gl = scene.renderer;
    const rcOk = () => gl.effectiveBackend === 'rc' && !!context && !context.isContextLost();
    if (!rcOk()) return null;
    // Prime shader compile before starting the timed 10-second stress run.
    scene.step(); scene.draw();
    if (!rcOk() || signal?.aborted) return null;

    const runStart = performance.now();
    const hardEnd = runStart + totalBudget + 4000;
    const stages: StressStageResult[] = [];
    let totalFrames = 0, totalDraws = 0, peakMpx = 0, minFps = Infinity;
    let latestGpu: number | null = null, smoothDt = 16.7, elapsedBase = 0;

    for (let si = 0; si < STRESS_STAGES.length; si++) {
      const spec = STRESS_STAGES[si];
      const stageStart = performance.now(), stageEnd = stageStart + spec.durationMs;
      const frameDts: number[] = [], cpuSamples: number[] = [], gpuSamples: number[] = [];
      let prev = 0, stageDraws = 0;
      const collect = () => {
        for (const row of gl.drainGpuSamples()) {
          const ms = row.gpuTotalMs;
          if (row.mode === 'rc' && row.rcTraceMs !== null && ms !== null && Number.isFinite(ms) && ms > 0) {
            latestGpu = ms;
            gpuSamples.push(ms);
          }
        }
      };
      while (!signal?.aborted && performance.now() < stageEnd && performance.now() < hardEnd) {
        const t = await nextFrame(Math.min(stageEnd + 250, hardEnd), signal);
        if (t === null || document.hidden) return null;
        if (prev > 0 && t > prev) {
          const dt = t - prev;
          frameDts.push(dt);
          smoothDt = smoothDt * 0.78 + dt * 0.22;
        }
        prev = t;
        const c0 = performance.now();
        scene.stressPulse(spec.level);
        for (let s = 0; s < spec.simSteps; s++) scene.step();
        const cMs = performance.now() - c0;
        cpuSamples.push(cMs);
        const passes = spec.level === 4 && latestGpu !== null && latestGpu < 3.6 ? 4 : spec.drawPasses;
        for (let d = 0; d < passes; d++) { scene.draw(); stageDraws++; }
        if (!rcOk()) break;
        totalFrames++;
        collect();
        const elapsed = elapsedBase + Math.min(spec.durationMs, performance.now() - stageStart);
        onProgress({
          stage: spec.level, totalStages: STRESS_STAGES.length, label: spec.label,
          drawPasses: spec.drawPasses, fraction: Math.min(1, elapsed / totalBudget),
          fps: smoothDt > 0 ? Math.round(1000 / smoothDt) : 0, gpuMs: latestGpu, cpuMs: cMs,
        });
      }
      if (signal?.aborted) return null;
      const stageSec = Math.max(0.1, (performance.now() - stageStart) / 1000);
      totalDraws += stageDraws;
      const fStat = frameDts.length ? sampleStats(frameDts) : { p50: 16.7, p75: 16.7, p95: 16.7, steady: 16.7 };
      const cStat = cpuSamples.length ? sampleStats(cpuSamples) : { p50: 0, p75: 0, p95: 0, steady: 0 };
      const gStat = gpuSamples.length ? sampleStats(gpuSamples) : null;
      const avgFps = Math.round((frameDts.length || 1) / stageSec);
      const lowFps = Math.max(1, Math.round(1000 / Math.max(1, fStat.p95)));
      const throughputMpx = Number(((stageDraws * W * H) / (stageSec * 1e6)).toFixed(1));
      peakMpx = Math.max(peakMpx, throughputMpx);
      minFps = Math.min(minFps, lowFps);
      stages.push({
        level: spec.level, label: spec.label, drawPasses: spec.drawPasses, frames: frameDts.length,
        avgFps, lowFps, gpuSteadyMs: gStat ? gStat.steady : null, gpuP95Ms: gStat ? gStat.p95 : null,
        cpuSteadyMs: cStat.steady, throughputMpx,
      });
      elapsedBase += spec.durationMs;
      if (!rcOk()) break;
    }
    const totalSec = Math.max(0.1, (performance.now() - runStart) / 1000);
    return {
      renderer: hw.renderer, durationMs: performance.now() - runStart, totalFrames, totalDraws,
      peakThroughputMpx: peakMpx, minFps: Number.isFinite(minFps) ? minFps : 0,
      avgFps: Math.round(totalFrames / totalSec), stages, contextLost: Boolean(context?.isContextLost()),
    };
  } catch { return null; } finally {
    setTimeout(() => {
      try {
        scene?.dispose();
        if (context && release && !context.isContextLost()) {
          if (context.canvas instanceof HTMLCanvasElement) {
            context.canvas.dataset.benchmarkContextRetired = 'true';
          }
          release.loseContext();
        }
      } catch { /* disposable stress context */ }
    }, 0);
  }
}
