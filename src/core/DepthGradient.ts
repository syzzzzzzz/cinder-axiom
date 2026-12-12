import type { SimulationEngine } from './SimulationEngine';
import type { BiomeId } from '../gameplay/Biomes';

export interface DepthFieldSample {
  ambientTempC: number;
  ambientOxygen: number;
  ambientPressureAtm: number;
}
const temperature: Record<BiomeId, number> = {
  MINES: 0, FLOODED: -4, CORROSIVE: 8, FOUNDRY: 42, FROZEN_VAULT: -58, CRYSTAL_HALL: -6,
};
const oxygen: Record<BiomeId, number> = {
  MINES: 0, FLOODED: -0.02, CORROSIVE: -0.08, FOUNDRY: -0.04, FROZEN_VAULT: 0, CRYSTAL_HALL: 0,
};
export function sampleDepthField(depth: number, y: number, biome: BiomeId): DepthFieldSample {
  const d = Math.max(1, Number.isFinite(depth) ? depth : 1) - 1;
  const n = Math.max(0, Math.min(1, (y - 48) / 864));
  return {
    ambientTempC: 18 + d * 28 + n * 32 + temperature[biome],
    ambientOxygen: Math.max(0.28, Math.min(1, 1 - d * 0.08 - n * 0.12 + oxygen[biome])),
    ambientPressureAtm: Math.min(3, 1 + d * 0.22 + n * 0.28),
  };
}
/** Cache row coefficients once per floor: no trig, division, or allocations in the thermal stencil. */
export class DepthGradient {
  readonly temperature: Float32Array;
  readonly oxygen: Float32Array;
  readonly pressure: Float32Array;
  readonly boilingRise: Float32Array;
  constructor(readonly depth: number, readonly biome: BiomeId, height: number) {
    this.temperature = new Float32Array(height);
    this.oxygen = new Float32Array(height);
    this.pressure = new Float32Array(height);
    this.boilingRise = new Float32Array(height);
    for (let y = 0; y < height; y++) {
      const s = sampleDepthField(depth,y,biome);
      this.temperature[y] = Math.min(32000,s.ambientTempC);
      this.oxygen[y] = s.ambientOxygen; this.pressure[y] = s.ambientPressureAtm;
      this.boilingRise[y] = 6 * (s.ambientPressureAtm - 1);
    }
  }
}
/** Installed only on a new playable dungeon; world.clear removes it before other modes use the grid. */
export function configureDepthGradient(sim: SimulationEngine, depth: number, biome: BiomeId) {
  const g = new DepthGradient(depth,biome,sim.world.height);
  sim.world.depthGradient = g;
  sim.thermal.configureClimate();
  const air = sim.atmosphere;
  for (let row = 0; row < Math.ceil(sim.world.height / 4); row++)
    air.oxygen.fill(g.oxygen[Math.min(sim.world.height-1,row*4+2)],row*air.width,(row+1)*air.width);
  air.climateInlets.reseed();
  return g;
}
