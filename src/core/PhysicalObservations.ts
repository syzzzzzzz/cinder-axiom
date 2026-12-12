import type { GridWorld } from './GridWorld';

/** Synchronous, output-only observations. No history or per-event objects in the solver. */
export interface ThermalObserver {
  reset(): void;
  flux(a: number, b: number, face: number): void;
  sample(i: number, temperature: number, tick: number): void;
  beforeIgnition(i: number, material: number): void;
  afterIgnition(i: number): void;
}

export type PhysicalEvent = 'quench' | 'condensation' | 'glassSolidified' | 'steamBreach'
  | 'oxygenStarved' | 'backdraft' | 'etherSpark' | 'oilIgnited' | 'plumeLift';

export interface PhysicalObserver {
  readonly thermal?: ThermalObserver;
  event(kind: PhysicalEvent): void;
  beginChemistry(tick: number): void;
  resetChemistry(): void;
  frozen(total: number): void;
  baked(total: number): void;
  drilled(depth: number): void;
  etched(total: number): void;
  gasAdded(previous: number, current: number): void;
  emberIgnited(windX: number, windY: number): void;
}

const observers = new WeakMap<GridWorld, PhysicalObserver>();

export function observePhysics(world: GridWorld, observer: PhysicalObserver) {
  observers.set(world, observer);
  return () => { if (observers.get(world) === observer) observers.delete(world); };
}

export function physicsObserver(world: GridWorld) {
  return observers.get(world);
}
