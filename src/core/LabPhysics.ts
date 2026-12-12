import type { SimulationEngine } from './SimulationEngine';

export interface PhysicsFactors {
  thermal: boolean;
  blastWind: boolean;
  atmosphere: boolean;
}

/** Switch the causes, not the effect counters, so A/B runs use the same real solver. */
export function setLabPhysics(sim: SimulationEngine, flags: PhysicsFactors) {
  sim.thermal.setDiffusionEnabled(flags.thermal);
  sim.explosions.transferWind = flags.blastWind;
  if (sim.atmosphere.enabled && !flags.atmosphere) sim.atmosphere.clear();
  sim.atmosphere.enabled = flags.atmosphere;
}

/** Keep the exact 7B reference RNGs for the documented chamber test. */
export function seedLabPhysics(sim: SimulationEngine, seed: string) {
  if (seed === '7B') return;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  sim.chemistry.resetSeed(hash);
  sim.explosions.setSeed(hash ^ 0xcb8a71ed);
}
