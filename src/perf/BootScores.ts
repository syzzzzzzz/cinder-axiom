export type BootTier = 'ULTRA' | 'HIGH' | 'BALANCED' | 'LOW';
export type Grade = 'S+' | 'S' | 'A' | 'B' | 'C' | 'D';
export const GPU_REF_MS = 18;
export const CPU_REF_MS = 11;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function sampleStats(values: readonly number[]) {
  if (!values.length || values.some(v => !Number.isFinite(v) || v < 0)) throw new RangeError('Invalid samples');
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.ceil(p * sorted.length) - 1];
  const lo = Math.floor(sorted.length * 0.2), hi = Math.max(lo + 1, Math.ceil(sorted.length * 0.8));
  let sum = 0;
  for (let i = lo; i < hi; i++) sum += sorted[i];
  const steady = sum / (hi - lo);
  return { p50: at(.5), p75: at(.75), p95: at(.95), steady };
}
// Nearest-rank P90 ignores isolated display hitches (up to 10% of measured intervals).
export function cadenceP90(values: readonly number[]) {
  if (values.length < 10 || values.some(v => !Number.isFinite(v) || v <= 0))
    throw new RangeError('Incomplete display cadence');
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(0.9 * sorted.length) - 1];
}
export function rateScore(score: number, software: boolean): { grade: Grade; tier: BootTier } {
  if (software || score < 380) return { grade: 'D', tier: 'LOW' };
  if (score < 650) return { grade: 'C', tier: 'LOW' };
  if (score < 1000) return { grade: 'B', tier: 'BALANCED' };
  if (score < 1600) return { grade: 'A', tier: 'HIGH' };
  return { grade: score >= 2400 ? 'S+' : 'S', tier: 'ULTRA' };
}
// Linear below 1000 for honest low-end grading; gentle exponent above 1000 to avoid 1/x blowup.
export function axisScore(ms: number, refMs: number, minMs: number, maxMs: number) {
  const ratio = refMs / clamp(ms, minMs, maxMs);
  return Math.round(1000 * (ratio > 1 ? Math.pow(ratio, 0.75) : ratio));
}
export function computeScores(gpuMs: number, cpuMs: number, totalP50Ms: number, totalP95Ms: number,
  isSoftwareRenderer: boolean, cadenceP90Ms = totalP95Ms) {
  const gpuScore = axisScore(gpuMs, GPU_REF_MS, 1, 140);
  const cpuScore = axisScore(cpuMs, CPU_REF_MS, 0.5, 110);
  const jitterRatio = cadenceP90Ms / Math.max(.1, totalP50Ms);
  const stabilityScore = Math.round(1000 * clamp(1 - (jitterRatio - 1) * .8, .2, 1));
  const weighted = gpuScore * .55 + cpuScore * .35 + stabilityScore * .10;
  // Cadence is a veto on extreme recommendations, never a GPU-time estimator.
  const unreliableUltra = totalP50Ms > 22 || jitterRatio > 1.5;
  const totalScore = Math.round(Math.min(weighted, Math.min(gpuScore, cpuScore) * 1.25,
    unreliableUltra ? 1599 : Infinity));
  const bottleneck: 'GPU' | 'CPU' | 'BALANCED' = gpuMs <= 9 && cpuMs <= 5.5 ? 'BALANCED'
    : gpuScore < cpuScore * .75 ? 'GPU'
    : cpuScore < gpuScore * .75 ? 'CPU' : 'BALANCED';
  return { gpuScore, cpuScore, stabilityScore, totalScore, bottleneck, ...rateScore(totalScore, isSoftwareRenderer) };
}
export interface HardwareProfile extends ReturnType<typeof computeScores> {
  fingerprint: string; benchVersion: number; isSoftwareRenderer: boolean;
  manualLocked: boolean; manualTier?: BootTier; timestamp: number;
  gpuSteadyMs?: number; cpuSteadyMs?: number;
  gpuP50Ms: number | null; gpuP75Ms: number | null; gpuP95Ms: number | null;
  cpuP50Ms: number; cpuP75Ms: number; cpuP95Ms: number;
  totalP50Ms: number; totalP95Ms: number; cadenceP90Ms: number; renderProxyP75Ms: number | null;
  timingSource: 'gpu-query' | 'raf-proxy'; gpuTimingSupported: boolean; validGpuSamples: number;
  calibrationDurationMs?: number; cpuSamples?: number; frameSamples?: number;
}
