import { observePhysics, type PhysicalEvent } from '../core/PhysicalObservations';
import { ThermalWitness } from './ThermalWitness';
import { OilIgnitions } from './OilIgnitions';
import type { GridWorld } from '../core/GridWorld';

type Ten = '01'|'02'|'03'|'04'|'05'|'06'|'07'|'08'|'09'|'10';
export type DiscoveryId = `T${Ten|'11'}` | `F${Ten|'11'}` | `L${Ten}` | `D${Ten|'11'|'12'}`;
type Sink = (id: DiscoveryId) => void;

const sinks = new WeakMap<GridWorld, Sink>();
const entries: Record<Exclude<PhysicalEvent, 'oilIgnited'>, DiscoveryId> = {
  quench: 'T04', condensation: 'T09', glassSolidified: 'T11', steamBreach: 'T08',
  oxygenStarved: 'F01', backdraft: 'F02', etherSpark: 'F04', plumeLift: 'F06',
};

/** Only a foreground game world is bound. Isolated GPU benchmarks and stale frames cannot unlock discoveries. */
export function bindDiscoveries(world: GridWorld, sink: Sink) {
  const oil = new OilIgnitions();
  const dispatch: Sink = id => { if (sinks.get(world) === dispatch) sink(id); };
  sinks.set(world, dispatch);
  const stop = observePhysics(world, {
    thermal: new ThermalWitness(world, dispatch),
    beginChemistry(tick) { oil.begin(tick); },
    resetChemistry() { oil.reset(); },
    event(kind) {
      if (kind !== 'oilIgnited') dispatch(entries[kind]);
      else if (oil.record()) dispatch('F08');
    },
    frozen(total) { if (total === 20) dispatch('T03'); },
    baked(total) { if (total === 15) dispatch('T06'); },
    drilled(depth) { if (depth === 4) dispatch('T05'); },
    etched(total) { if (total === 30) dispatch('F09'); },
    gasAdded(previous, current) { if (previous <= 0.55 && current > 0.55) dispatch('F03'); },
    emberIgnited(dx, dy) { if (Math.hypot(dx, dy) >= 40) dispatch('F05'); },
  });
  return () => {
    stop();
    if (sinks.get(world) === dispatch) sinks.delete(world);
  };
}

export function emitDiscovery(world: GridWorld, id: DiscoveryId) {
  sinks.get(world)?.(id);
}

export const discoveriesBound = (world: GridWorld) => sinks.has(world);
