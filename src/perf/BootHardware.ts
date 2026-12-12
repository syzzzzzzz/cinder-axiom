import type { HardwareProfile } from './BootScores';
import { computeScores } from './BootScores';
export const BENCH_VERSION = 3;
export const WARMUP_FRAMES = 36, SAMPLE_FRAMES = 60;
export const PROFILE_KEY = 'mininoita_hw_profile_v1';
export function detectHardware(gl: WebGL2RenderingContext | null) {
  let renderer = 'masked', maxTextureSize = 0;
  try { if (gl) maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0; } catch { /* privacy */ }
  try {
    const e = gl?.getExtension('WEBGL_debug_renderer_info');
    if (e && gl) renderer = String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL) || 'masked');
  } catch { /* the debug extension is optional */ }
  const nav = globalThis.navigator, devicePixelRatio = globalThis.devicePixelRatio || 1;
  const hardwareConcurrency = nav?.hardwareConcurrency || 1;
  const isMobile = /mobile|android|iphone|ipad/i.test(nav?.userAgent ?? '')
    || (nav?.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  const isSoftwareRenderer = /swiftshader|llvmpipe|softpipe|software|microsoft basic render|swrast/i.test(renderer);
  const fingerprint = JSON.stringify([renderer, maxTextureSize, devicePixelRatio, hardwareConcurrency, isMobile]);
  return { renderer, maxTextureSize, devicePixelRatio, hardwareConcurrency, isMobile, isSoftwareRenderer, fingerprint };
}
export type Hardware = ReturnType<typeof detectHardware>;
export function shouldSkipBenchmark(search: string, headless: boolean) {
  return headless || new URLSearchParams(search).get('skipBench') === '1';
}
export function getCachedProfile(hw: Hardware, store?: Pick<Storage, 'getItem'>): HardwareProfile | null {
  try {
    const p = JSON.parse((store ?? localStorage).getItem(PROFILE_KEY) ?? 'null') as HardwareProfile | null;
    if (!p || p.fingerprint !== hw.fingerprint || p.benchVersion !== BENCH_VERSION) return null;
    if (p.isSoftwareRenderer !== hw.isSoftwareRenderer || typeof p.manualLocked !== 'boolean') return null;
    if (p.manualLocked && !['LOW', 'BALANCED', 'HIGH', 'ULTRA'].includes(p.manualTier ?? p.tier)) return null;
    const gpu = p.gpuSteadyMs ?? p.gpuP75Ms;
    const cpu = p.cpuSteadyMs ?? p.cpuP75Ms;
    const minSamples = Math.ceil(SAMPLE_FRAMES / 2);
    if (p.timingSource !== 'gpu-query' || !p.gpuTimingSupported || p.renderProxyP75Ms !== null
      || !Number.isInteger(p.validGpuSamples)
      || p.validGpuSamples < minSamples || p.validGpuSamples > SAMPLE_FRAMES) return null;
    if (gpu === null || ![p.gpuP50Ms, p.gpuP75Ms, gpu, p.gpuP95Ms, cpu, p.cpuP75Ms,
      p.totalP50Ms, p.totalP95Ms, p.timestamp]
      .every(n => typeof n === 'number' && Number.isFinite(n) && n > 0)) return null;
    if (p.frameSamples !== SAMPLE_FRAMES || !Number.isFinite(p.cadenceP90Ms)
      || p.totalP50Ms > p.cadenceP90Ms || p.cadenceP90Ms > p.totalP95Ms) return null;
    const expected = computeScores(gpu, cpu, p.totalP50Ms, p.totalP95Ms, p.isSoftwareRenderer, p.cadenceP90Ms);
    for (const k of Object.keys(expected) as (keyof typeof expected)[]) if (expected[k] !== p[k]) return null;
    return p;
  } catch { return null; }
}
export function saveProfile(p: HardwareProfile, store?: Pick<Storage, 'setItem'>) {
  try { (store ?? localStorage).setItem(PROFILE_KEY, JSON.stringify(p)); } catch { /* quota/private browsing */ }
}
