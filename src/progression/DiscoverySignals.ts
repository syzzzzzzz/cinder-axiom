import { observePhysics, type PhysicalEvent } from '../core/PhysicalObservations';
import { ThermalWitness } from './ThermalWitness';
import { OilIgnitions } from './OilIgnitions';
import { BulkEvidence, DiscoveryEvidence, type NearObserver } from './DiscoveryEvidence';
import type { GridWorld } from '../core/GridWorld';

type Ten = '01'|'02'|'03'|'04'|'05'|'06'|'07'|'08'|'09'|'10';
export type DiscoveryId = `T${Ten|'11'}` | `F${Ten|'11'}` | `L${Ten}` | `D${Ten|'11'|'12'}`;
type Sink = (id: DiscoveryId) => void;
type Dispatch = (id: DiscoveryId, x?: number, y?: number) => boolean;
const sinks = new WeakMap<GridWorld, { dispatch: Dispatch; evidence?: DiscoveryEvidence }>();
const entries: Record<Exclude<PhysicalEvent, 'oilIgnited'>, DiscoveryId> = {
  quench: 'T04', condensation: 'T09', glassSolidified: 'T11', steamBreach: 'T08',
  oxygenStarved: 'F01', backdraft: 'F02', etherSpark: 'F04', plumeLift: 'F06',
};

// These events originate in a confirmed player action or objective rather than an ambient cell.
const direct = new Set<DiscoveryId>(['F11','L01','L02','L06','L07','D01','D03','D04','D05','D08','D09','D10']);

/** Game sessions supply proximity; standalone scientific observers receive the raw phenomenon stream. */
export function bindDiscoveries(world: GridWorld, sink: Sink, near?: NearObserver) {
  const oil = new OilIgnitions();
  const evidence = near && new DiscoveryEvidence(near);
  const q = world.observations;
  const frost = new BulkEvidence(20), mud = new BulkEvidence(15), corrosion = new BulkEvidence(30);
  const burning = new BulkEvidence(80);
  const send = (id: DiscoveryId) => {
    if (sinks.get(world)?.dispatch !== dispatch) return false;
    sink(id);
    return true;
  };
  const dispatch: Dispatch = (id, x, y) => {
    if (evidence && !direct.has(id) && !evidence.accept(id, x ?? -1, y ?? -1, q.tick)) return false;
    return send(id);
  };
  // The physical observer executes synchronously immediately after the ring appends the row,
  // before any other row is committed. Reading it here avoids rescanning the entire field.
  function local(id: DiscoveryId) {
    if (!evidence) return true;
    const row = (q.head + q.size - 1) % q.capacity;
    return q.size > 0 && evidence.accept(id, q.x[row], q.y[row], q.tick);
  }
  function signal(id: DiscoveryId) {
    if (local(id)) send(id);
  }
  function bulk(id: DiscoveryId, group: BulkEvidence) {
    if (!local(id)) return false;
    const row = (q.head + q.size - 1) % q.capacity;
    return group.add(q.tick, q.y[row] * q.width + q.x[row]);
  }
  sinks.set(world, { dispatch, evidence });
  const stop = observePhysics(world, {
    thermal: new ThermalWitness(world, (id, cell) => dispatch(id, cell % world.width, Math.floor(cell / world.width))),
    beginChemistry(tick) { oil.begin(tick); },
    resetChemistry() {
      oil.reset();
      evidence?.reset();
      frost.reset(); mud.reset(); corrosion.reset(); burning.reset();
    },
    event(kind) {
      if (kind !== 'oilIgnited') signal(entries[kind]);
      else if (evidence ? bulk('F08', burning) : oil.record()) send('F08');
    },
    // A distant reaction cannot prime a counter so that a single local pixel completes the discovery.
    frozen(total) { if (evidence ? bulk('T03', frost) : total === 20) send('T03'); },
    baked(total) { if (evidence ? bulk('T06', mud) : total === 15) send('T06'); },
    drilled(depth) { if (depth === 4) signal('T05'); },
    etched(total) { if (evidence ? bulk('F09', corrosion) : total === 30) send('F09'); },
    gasAdded(previous, current) { if (previous <= 0.55 && current > 0.55) signal('F03'); },
    emberIgnited(dx, dy) { if (Math.hypot(dx, dy) >= 40) signal('F05'); },
  });
  return () => {
    stop();
    if (sinks.get(world)?.dispatch === dispatch) sinks.delete(world);
  };
}

export function creditInteraction(world: GridWorld, x: number, y: number) {
  sinks.get(world)?.evidence?.action(x, y, world.observations.tick);
}

export function emitDiscovery(world: GridWorld, id: DiscoveryId, x?: number, y?: number) {
  return sinks.get(world)?.dispatch(id, x, y) ?? false;
}

export const discoveriesBound = (world: GridWorld) => sinks.has(world);
