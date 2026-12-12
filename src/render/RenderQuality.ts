import type { QualityProfile } from '../perf/QualityProfiles';
import type { LightingBackend } from './WebGLRenderer';

/** Motion spends fewer RC samples; only capability and explicit comparison may change algorithm. */
export function selectLightingBackend(requested: LightingBackend, available: boolean) {
  return !available ? 'legacy' : requested === 'auto' ? 'rc' : requested;
}
export function motionProbeScale(scale: number, motion: boolean) {
  return motion ? Math.max(0.5, scale * 0.84) : scale;
}
export function postQuality(profile: Readonly<QualityProfile> | null) {
  return profile?.tier === 'ULTRA' ? 1 : profile?.tier === 'HIGH' || !profile ? 2 : 3;
}
