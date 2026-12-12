import type { GridWorld } from '../core/GridWorld';

type Ten = '01'|'02'|'03'|'04'|'05'|'06'|'07'|'08'|'09'|'10';
export type DiscoveryId = `T${Ten|'11'}` | `F${Ten|'11'}` | `L${Ten}` | `D${Ten|'11'|'12'}`;
type Sink = (id: DiscoveryId) => void;

const sinks = new WeakMap<GridWorld, Sink>();

/** Only a foreground game world is bound. Isolated GPU benchmarks and stale frames cannot unlock discoveries. */
export function bindDiscoveries(world: GridWorld, sink: Sink) {
  sinks.set(world, sink);
  return () => { if (sinks.get(world) === sink) sinks.delete(world); };
}

export function emitDiscovery(world: GridWorld, id: DiscoveryId) {
  sinks.get(world)?.(id);
}

export const discoveriesBound = (world: GridWorld) => sinks.has(world);
