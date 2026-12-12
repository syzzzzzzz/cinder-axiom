import type { AdaptiveTier } from '../game/AdaptiveGovernor';

/** Maximum reflected ray reach in screen texels. Tier 2 performs no surface search or ray march. */
export function reflectionSteps(tier: AdaptiveTier, enabled = true) {
  return enabled ? tier === 0 ? 24 : tier === 1 ? 8 : 0 : 0;
}
