import { countActivePixels } from '../ui/Presets';
import { createBenchScene, replaySeed, stateHash, type Backend, type SceneKind } from './BenchmarkScene';
import { presentation } from './BenchmarkClock';
import { stats } from './BenchmarkStats';
import { certifyGpuReport } from '../perf/HardwareCertification';

export type BenchmarkOptions = {
  canvas: HTMLCanvasElement;
  profile: 'short' | 'full' | 'smoke';
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
};
const fields = [
  'jfaSdfMs', 'rcTraceMs', 'rcMergeMs', 'rcResolveMs', 'legacyMs', 'bloomCompositeMs', 'gpuTotalMs',
] as const;

async function runLeg(opts: BenchmarkOptions, kind: SceneKind, backend: Backend, target: number,
  skip: number, deadline: number, label: string) {
  opts.onProgress?.(label);
  await presentation(opts.signal);
  const scene = createBenchScene(opts.canvas, kind, backend, opts.profile === 'smoke');
  const { sim, gl } = scene;
  try {
    const hardware = { ...gl.getRendererInfo(), gpuTimingSupported: gl.getGpuMetrics().gpuTimingSupported };
    const active: number[] = [], frames: number[] = [], latency: number[] = [], cpu: number[] = [];
    const gpuRows: ReturnType<typeof gl.drainGpuSamples> = [];
    const wanted = new Set<number>();
    const effective = new Set<string>();
    const inputSamples: { tick: number; injectedAt: number; submittedAt: number; nextRafAt: number }[] = [];
    const initialHash = stateHash(sim);
    let before = await presentation(opts.signal);
    while (sim.ticks < target && performance.now() < deadline && gl.effectiveBackend === backend) {
      const age = sim.ticks;
      const measured = age >= skip;
      const stamp = kind === 'replay' && age % 20 === 0 ? performance.now() : null;
      if (stamp !== null) scene.input();
      scene.step();
      const submitted = performance.now();
      const m = gl.getGpuMetrics();
      effective.add(gl.effectiveBackend);
      if (measured) {
        wanted.add(m.currentFrame);
        if (m.cpuSubmitMs !== null) cpu.push(m.cpuSubmitMs);
        if (kind !== 'replay') active.push(countActivePixels(sim));
      }
      gpuRows.push(...gl.drainGpuSamples());
      const after = await presentation(opts.signal);
      if (measured) {
        frames.push(after - before);
        if (stamp !== null) {
          latency.push(after - stamp);
          inputSamples.push({ tick: age + 1, injectedAt: stamp, submittedAt: submitted, nextRafAt: after });
        }
      }
      before = after;
      if (age % 60 === 59) opts.onProgress?.(label + ' · ' + sim.ticks + '/' + target);
    }
    for (let i = 0; i < 12 && hardware.gpuTimingSupported && performance.now() < deadline; i++) {
      if (gpuRows.filter(r => wanted.has(r.sampleFrame)).length >= wanted.size) break;
      await presentation(opts.signal);
      gl.pollGpuFrame();
      gpuRows.push(...gl.drainGpuSamples());
    }
    const rows = gpuRows.filter(r => wanted.has(r.sampleFrame) && r.mode === backend);
    const gpu = Object.fromEntries(fields.map(k =>
      [k, stats(rows.flatMap(r => typeof r[k] === 'number' ? [r[k] as number] : []))]));
    const pass = backend === 'rc' ? 'rcTraceMs' : 'legacyMs';
    const timedLightingFrames = rows.filter(row => {
      const value = row[pass], total = row.gpuTotalMs;
      return value !== null && total !== null && value > 0 && total > 0 && Number.isFinite(value + total);
    }).length;
    const m = gl.getGpuMetrics();
    const effectiveBackend = gl.effectiveBackend;
    return {
      label, hardware, requestedBackend: backend, effectiveBackend, observedBackends: [...effective],
      completed: sim.ticks === target && effective.size === 1 && effective.has(backend) && effectiveBackend === backend,
      ticks: sim.ticks, target, firstSampleTick: skip + 1, width: scene.width, height: scene.height,
      initialHash, finalHash: stateHash(sim), frameMs: stats(frames), cpuSubmitMs: stats(cpu),
      inputToPresentMs: stats(latency), inputSamples, activePixelSeries: active, activePixels: stats(active),
      gpu, timedLightingFrames, gpuSampleCount: rows.length,
      gpuValidSampleRate: wanted.size ? rows.length / wanted.size : null,
      disjointFrames: m.disjointFrames, droppedFrames: m.droppedFrames, gpuTotalScope: m.gpuTotalScope,
    };
  } finally { gl.dispose(); }
}

export async function runBenchmark(opts: BenchmarkOptions) {
  const start = performance.now(), smoke = opts.profile === 'smoke', short = opts.profile === 'short';
  const target = smoke ? 8 : 180;
  const rc = await runLeg(opts, 'replay', 'rc', target, 0, short ? start + 5000 : Infinity, '固定步回放 RC');
  const legacy = await runLeg(opts, 'replay', 'legacy', target, 0,
    short ? start + 10000 : Infinity, '固定步回放 Legacy');
  const matching = rc.initialHash === legacy.initialHash && rc.finalHash === legacy.finalHash;
  const pairValid = matching && rc.completed && legacy.completed;
  let transient: Awaited<ReturnType<typeof runLeg>> | null = null;
  const steady: Awaited<ReturnType<typeof runLeg>>[] = [];
  if (!short) {
    transient = await runLeg(opts, 'transient', 'legacy', smoke ? 8 : 120, 0, Infinity, '瞬态泄洪峰值');
    for (let i = 0; i < (smoke ? 1 : 3); i++) {
      steady.push(await runLeg(opts, 'steady', 'legacy', smoke ? 10 : 600, smoke ? 2 : 120,
        Infinity, '稳态压测 ' + (i + 1)));
    }
  }
  const withinBand = steady.length ? steady.every(s => s.completed && s.activePixelSeries.every(
    n => n >= 20000 && n <= 45000)) : null;
  const completed = pairValid && (short || (transient?.completed === true && withinBand === true));
  return {
    schemaVersion: 2, recordedAt: new Date().toISOString(), profile: opts.profile, seed: replaySeed,
    hardware: rc.hardware, durationMs: performance.now() - start, framebuffer: [rc.width, rc.height],
    completed,
    replay: { rc, legacy, matching, comparable: pairValid && !smoke },
    stress: { transient, steady, withinBand, interval: 'full steady samples after ticks 121..600 inclusive' },
    latencyMethod: 'Synthetic world input to first rAF callback after draw submission; not physical display latency.',
    frameTimeMethod: 'Wall-clock start of one animation callback to the next; includes CPU, queueing and vsync.',
    certification: certifyGpuReport(opts.profile, completed, pairValid, rc, legacy),
  };
}
