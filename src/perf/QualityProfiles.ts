export type QualityTier = 'ULTRA' | 'HIGH' | 'BALANCED' | 'LOW';
export interface QualityProfile {
  tier: QualityTier;
  rcScale: number;
  multiBounce: boolean;
  ssrSteps: 0 | 8 | 24;
  postProcessing: boolean;
  fieldStride: 1 | 2;
  rigidBudget: number;
  particleBudget: number;
  sleepTicks: number;
}
function preset(tier:QualityTier, rcScale:number, ssrSteps:0|8|24, rigidBudget:number,
  particleBudget:number, sleepTicks:number): Readonly<QualityProfile> {
  return Object.freeze({tier,rcScale,ssrSteps,rigidBudget,particleBudget,sleepTicks,
    multiBounce:rcScale===1,postProcessing:tier!=='LOW',fieldStride:rcScale===1?1:2});
}
export const QUALITY_PROFILES = Object.freeze({
  ULTRA:preset('ULTRA',1,24,128,4096,90),
  HIGH:preset('HIGH',1,8,20,4096,90),
  BALANCED:preset('BALANCED',.75,0,12,2048,55),
  LOW:preset('LOW',.5,0,6,1024,40),
});
const order = ['ULTRA','HIGH','BALANCED','LOW'] as const;
export function effectiveProfile(base:QualityTier, level:0|1|2, locked:boolean) {
  const offset=locked?0:level;
  return QUALITY_PROFILES[order[Math.min(3,order.indexOf(base)+offset)]];
}
