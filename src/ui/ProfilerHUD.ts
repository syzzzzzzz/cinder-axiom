import { PROFILE_FRAMES, type ProfilerSamples } from './ProfilerSamples';
import type { WebGLRenderer } from '../render/WebGLRenderer';

const COLORS = ['#e2b47c', '#ef7f6c', '#65c5cc', '#9b9feb'];
const NAMES = ['CA', 'HEAT', 'FLOW', 'DRAW'];
/** Read the continuously sampled ring at 5 Hz. Rendering this instrument is not part of measured draw submission. */
type GpuReader = () => ReturnType<WebGLRenderer['getGpuMetrics']> | null;
const ms = (value: number | null | undefined) => value == null ? '—' : value.toFixed(2);

export function createProfilerHUD(panel: HTMLElement, samples: ProfilerSamples, readGpu: GpuReader) {
  // Only the history bars are raster data. Metrics are native text, independent of the view scale.
  const line = (tag = 'div') => {
    const el = document.createElement(tag);
    panel.append(el);
    return el;
  };
  const title = line('strong'), frame = line(), canvas = document.createElement('canvas');
  canvas.width = 624;
  canvas.height = 72;
  canvas.setAttribute('aria-hidden', 'true');
  panel.append(canvas);
  const legend = line();
  const keys = COLORS.map(col => {
    const span = document.createElement('span');
    span.style.color = col;
    legend.append(span);
    return span;
  });
  const scale = line(), counters = line(), timing = line(), passes = line(), extra = line();
  const g = canvas.getContext('2d'), data = [samples.ca, samples.thermal, samples.airflow, samples.render];
  const scratch = samples.snapshot();
  let next = 0;
  return (now: number, visible: boolean) => {
    if (panel.hidden === visible) { panel.hidden = !visible; next = 0; }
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
    title.textContent = 'F1 · 帧性能 / ' + s.backend.toUpperCase();
    frame.textContent = `${s.fps.toFixed(1)} FPS   P95 ${s.p95Ms.toFixed(1)}   P99 ${s.p99Ms.toFixed(1)} ms`;
    g.fillStyle = '#23314a'; g.fillRect(0, 0, 312, 36);
    for (let j = 0; j < n; j++) {
      const i = (first + j) % PROFILE_FRAMES, x = (PROFILE_FRAMES - n + j) * 2.6;
      let y = 36;
      for (let p = 0; p < 4; p++) {
        const h = 36 * data[p][i] / peak;
        g.fillStyle = COLORS[p]; g.fillRect(x, y - h, 2.65, h); y -= h;
      }
    }
    for (let p = 0; p < 4; p++) {
      const v = p === 0 ? s.caMs : p === 1 ? s.thermalMs : p === 2 ? s.airflowMs : s.renderMs;
      keys[p].textContent = NAMES[p] + ' ' + v.toFixed(1);
    }
    scale.textContent = `CPU ms/frame · ${n}/120 · scale ${peak.toFixed(1)} ms`;
    counters.textContent = `Chunks ${s.activeChunksPct.toFixed(1)}%   Particles ${s.particles}   Audio ${s.audioNodes}`;
    const gpu = readGpu();
    const submit = 'CPU submit ' + ms(gpu?.cpuSubmitMs) + ' ms';
    if (!gpu?.gpuTimingSupported) {
      timing.textContent = submit;
      passes.textContent = 'GPU timer unavailable';
      extra.textContent = '';
    } else {
      const rate = gpu.validSampleRate === null ? '—' : Math.round(100 * gpu.validSampleRate) + '%';
      const backend = gpu.mode ?? 'pending';
      timing.textContent = `${submit} · GPU[${backend}] ${ms(gpu.gpuTotalMs)} ms (${rate})`;
      passes.textContent = `GPU trace ${ms(gpu.rcTraceMs)}  merge ${ms(gpu.rcMergeMs)}  resolve ${ms(gpu.rcResolveMs)}`;
      extra.textContent = `bloom/compose ${ms(gpu.bloomCompositeMs)}  SDF ${ms(gpu.jfaSdfMs)}`;
    }
  };
}
