import { PROFILE_FRAMES, type ProfilerSamples } from './ProfilerSamples';
import type { WebGLRenderer } from '../render/WebGLRenderer';

const COLORS = ['#e2b47c', '#ef7f6c', '#65c5cc', '#9b9feb'];
const NAMES = ['CA', 'HEAT', 'FLOW', 'DRAW'];
/** Read the continuously sampled ring at 5 Hz. Rendering this instrument is not part of measured draw submission. */
type GpuReader = () => ReturnType<WebGLRenderer['getGpuMetrics']> | null;
const ms = (value: number | null | undefined) => value == null ? '—' : value.toFixed(2);

export function createProfilerHUD(canvas: HTMLCanvasElement, samples: ProfilerSamples, readGpu: GpuReader) {
  canvas.height = 336;
  const g = canvas.getContext('2d'), data = [samples.ca, samples.thermal, samples.airflow, samples.render];
  const scratch = samples.snapshot();
  let next = 0;
  return (now: number, visible: boolean) => {
    if (canvas.hidden === visible) { canvas.hidden = !visible; next = 0; }
    if (!g || !visible || now < next) return;
    next = now + 200;
    const s = samples.snapshot(scratch), n = s.frameCount;
    const first = (samples.head + PROFILE_FRAMES - n) % PROFILE_FRAMES;
    let peak = 16.67;
    for (let j = 0; j < n; j++) {
      const i = (first + j) % PROFILE_FRAMES;
      peak = Math.max(peak, data[0][i] + data[1][i] + data[2][i] + data[3][i]);
    }
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.clearRect(0, 0, 330, 168);
    g.fillStyle = '#101727'; g.fillRect(0, 0, 330, 168);
    g.font = 'bold 11px monospace'; g.fillStyle = '#efc78b';
    g.fillText('F1  /  ENGINE PROFILER', 9, 15);
    g.fillStyle = '#aab9cf'; g.fillText(s.backend.toUpperCase(), 244, 15);
    g.font = '11px monospace'; g.fillStyle = '#e2e9f1';
    g.fillText(`${s.fps.toFixed(1)} FPS   P95 ${s.p95Ms.toFixed(1)}   P99 ${s.p99Ms.toFixed(1)} ms`, 9, 31);
    g.fillStyle = '#23314a'; g.fillRect(9, 39, 312, 36);
    for (let j = 0; j < n; j++) {
      const i = (first + j) % PROFILE_FRAMES, x = 9 + (PROFILE_FRAMES - n + j) * 2.6;
      let y = 75;
      for (let p = 0; p < 4; p++) {
        const h = 36 * data[p][i] / peak;
        g.fillStyle = COLORS[p]; g.fillRect(x, y - h, 2.65, h); y -= h;
      }
    }
    g.font = '10px monospace';
    for (let p = 0; p < 4; p++) {
      const v = p === 0 ? s.caMs : p === 1 ? s.thermalMs : p === 2 ? s.airflowMs : s.renderMs;
      g.fillStyle = COLORS[p]; g.fillText(NAMES[p] + ' ' + v.toFixed(1), 9 + 78 * p, 88);
    }
    g.fillStyle = '#93a7bd';
    g.fillText(`CPU ms/frame · ${n}/120 · scale ${peak.toFixed(1)} ms`, 9, 103);
    g.fillStyle = '#d1dce6';
    g.fillText(`Chunks ${s.activeChunksPct.toFixed(1)}%   Particles ${s.particles}   Audio ${s.audioNodes}`, 9, 117);
    const gpu = readGpu();
    g.fillStyle = '#6a7f9c'; g.fillRect(9, 125, 312, 1);
    g.fillStyle = '#b5c8ed';
    const submit = 'CPU submit ' + ms(gpu?.cpuSubmitMs) + ' ms';
    if (!gpu?.gpuTimingSupported) {
      g.fillText(submit, 9, 140);
      g.fillText('GPU timer unavailable', 9, 155);
    } else {
      const rate = gpu.validSampleRate === null ? '—' : Math.round(100 * gpu.validSampleRate) + '%';
      const backend = gpu.mode ?? 'pending';
      g.fillText(`${submit} · GPU[${backend}] ${ms(gpu.gpuTotalMs)} ms (${rate})`, 9, 139);
      g.fillText(
        `GPU trace ${ms(gpu.rcTraceMs)}  merge ${ms(gpu.rcMergeMs)}  resolve ${ms(gpu.rcResolveMs)}`, 9, 151,
      );
      g.fillText(`bloom/compose ${ms(gpu.bloomCompositeMs)}  SDF ${ms(gpu.jfaSdfMs)}`, 9, 162);
    }
  };
}
