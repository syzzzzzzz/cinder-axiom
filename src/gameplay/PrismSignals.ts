import type { GridWorld } from '../core/GridWorld';
import type { PrismRay } from './ElementSpells';

type Sink = (rays: readonly PrismRay[]) => void;
const observers = new WeakMap<GridWorld, Sink>();
export function observePrismLight(world: GridWorld, sink: Sink) {
  observers.set(world, sink);
  return () => { if (observers.get(world) === sink) observers.delete(world); };
}
export function signalPrismLight(world: GridWorld, rays: readonly PrismRay[]) {
  observers.get(world)?.(rays);
}
