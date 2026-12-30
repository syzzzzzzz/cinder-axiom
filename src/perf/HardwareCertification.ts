/** Certification is deliberately stricter than smoke/descriptive software measurements. */
export const MIN_CERTIFIED_QUERIES = 10;

type Leg = {
  completed: boolean;
  hardware: { hardwareAccelerated: boolean | null; gpuTimingSupported: boolean };
  timedLightingFrames: number;
};

export function certifyGpuReport(profile: string, completed: boolean, comparable: boolean, rc: Leg, legacy: Leg) {
  if (profile === 'smoke') return 'smoke-only';
  if (!rc.hardware.hardwareAccelerated || !legacy.hardware.hardwareAccelerated) return 'not-verified-hardware';
  if (!completed || !comparable || !rc.completed || !legacy.completed) return 'incomplete';
  for (const leg of [rc, legacy]) {
    if (!leg.hardware.gpuTimingSupported || leg.timedLightingFrames < MIN_CERTIFIED_QUERIES ||
        !Number.isInteger(leg.timedLightingFrames)) return 'insufficient-gpu-timing';
  }
  return 'hardware';
}
