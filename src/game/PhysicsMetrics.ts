import type { SimulationEngine } from '../core/SimulationEngine';

/** Scalar diagnostics; never expose live mutable particle, field or GPU arrays. */
export function atmosphereMetrics(sim: SimulationEngine) {
  const a = sim.atmosphere;
  return {
    enabled: a.enabled,
    backdrafts: a.backdrafts,
    smolders: a.smolders,
    lastBackdraft: a.lastBackdraft ? { ...a.lastBackdraft } : null,
    steamBreaks: a.steam.breaks,
    steamPeak: a.steam.peak,
    lastSteamBreak: a.steam.lastBreak ? { ...a.steam.lastBreak } : null,
  };
}
