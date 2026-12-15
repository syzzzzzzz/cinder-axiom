import type { GridWorld } from './GridWorld';

// Host-selected solver coefficients. Rebound from saved floor ids, never inferred from the current seed.
const defaults = Object.freeze({ rock: 1, flame: 1, magnet: 1 });
type Coefficients = { rock: number; flame: number; magnet: number };
const fields = new WeakMap<GridWorld, Coefficients>();
export const coefficients = (world: GridWorld) => fields.get(world) ?? defaults;
export function calibrate(world: GridWorld, values: Coefficients) {
  fields.set(world, values);
}
