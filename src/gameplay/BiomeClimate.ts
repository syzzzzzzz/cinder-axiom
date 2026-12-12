import * as climate from '../core/DepthGradient';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { BiomeId } from './Biomes';

const offsets: Record<BiomeId, climate.ClimateOffsets> = {
  MINES: { temperatureC: 0, oxygen: 0 },
  FLOODED: { temperatureC: -4, oxygen: -0.02 },
  CORROSIVE: { temperatureC: 8, oxygen: -0.08 },
  FOUNDRY: { temperatureC: 42, oxygen: -0.04 },
  FROZEN_VAULT: { temperatureC: -58, oxygen: 0 },
  CRYSTAL_HALL: { temperatureC: -6, oxygen: 0 },
};

export function sampleDepthField(depth: number, y: number, biome: BiomeId) {
  return climate.sampleDepthField(depth, y, offsets[biome]);
}

export function configureDepthGradient(sim: SimulationEngine, depth: number, biome: BiomeId) {
  return climate.configureDepthGradient(sim, depth, offsets[biome]);
}
