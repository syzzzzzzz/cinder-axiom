import type { GridWorld } from './GridWorld';
import type { MaterialChangeKind } from './MaterialChanges';

export interface ThermalObserver {
  reset(): void;
  flux(a: number, b: number, face: number): void;
  sample(i: number, temperature: number, tick: number): void;
  beforeIgnition(i: number, material: number): void;
  afterIgnition(i: number): void;
}

const events = [
  'quench', 'condensation', 'glassSolidified', 'steamBreach', 'oxygenStarved',
  'backdraft', 'etherSpark', 'oilIgnited', 'plumeLift',
] as const;
export type PhysicalEvent = typeof events[number];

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

// Stable wire IDs. Unlike the summary counters, this includes individual material hits.
export const observationCode = {
  quench: 1, condensation: 2, glassSolidified: 3, steamBreach: 4, oxygenStarved: 5,
  backdraft: 6, etherSpark: 7, oilIgnited: 8, plumeLift: 9,
  begin: 10, restart: 11, frozen: 12, baked: 13, drilled: 14, etched: 15, gas: 16, ember: 17,
  thermalReset: 18, flux: 19, extreme: 20, beforeIgnition: 21, afterIgnition: 22,
  iceMelt: 23, iceShatter: 24, crystalShatter: 25, woodBreak: 26,
  stress: 27, collapse: 28, splash: 29,
} as const;
type Visitor = (ring: PhysicalEventRing, slot: number) => void;
const sinks = new WeakMap<PhysicalEventRing, PhysicalObserver>();

/**
 * Fixed allocation, one retained batch per simulation tick. The next begin consumes the preceding batch.
 * A saturated batch keeps the newest observations and counts overwritten kinds, never solver commands.
 * Only data is enumerable: sinks live outside snapshots and never own or advance the canonical cursor.
 */
export class PhysicalEventRing {
  readonly ticks: Uint32Array;
  readonly sequences: Uint32Array;
  readonly kinds: Uint16Array;
  readonly x: Int32Array;
  readonly y: Int32Array;
  readonly cause: Uint16Array;
  readonly objectId: Int32Array;
  readonly a: Float64Array;
  readonly b: Float64Array;
  readonly c: Float64Array;
  readonly lostByKind = new Uint32Array(30);
  tick = 0;
  seq = 0;
  overflow = 0;
  head = 0;
  size = 0;

  constructor(public width: number, readonly capacity = 2048) {
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 65536) throw RangeError('observation capacity');
    this.ticks = new Uint32Array(capacity);
    this.sequences = new Uint32Array(capacity);
    this.kinds = new Uint16Array(capacity);
    this.x = new Int32Array(capacity);
    this.y = new Int32Array(capacity);
    this.cause = new Uint16Array(capacity);
    this.objectId = new Int32Array(capacity);
    this.a = new Float64Array(capacity);
    this.b = new Float64Array(capacity);
    this.c = new Float64Array(capacity);
  }

  clear(width = this.width) {
    this.width = width;
    this.tick = this.seq = this.overflow = this.head = this.size = 0;
    this.lostByKind.fill(0);
    this.ticks.fill(0); this.sequences.fill(0); this.kinds.fill(0);
    this.x.fill(0); this.y.fill(0); this.cause.fill(0); this.objectId.fill(0);
    this.a.fill(0); this.b.fill(0); this.c.fill(0);
  }

  forEach(read: Visitor) {
    for (let i = 0, n = this.size; i < n; i++) read(this, (this.head + i) % this.capacity);
  }

  validate(width: number, height: number) {
    const u32 = (n: number) => n === (n >>> 0);
    const cap = this.capacity;
    if (this.width !== width || cap !== this.kinds.length || !u32(this.head) || this.head >= cap ||
      !u32(this.tick) || !u32(this.seq) || this.size !== Math.min(cap, this.seq) ||
      !Number.isSafeInteger(this.overflow) || this.overflow < Math.max(0, this.seq - cap) ||
      this.lostByKind[0] || this.lostByKind.reduce((sum, n) => sum + n, 0) !== this.overflow) {
      throw RangeError('invalid observation ring cursor');
    }
    let seq = this.seq - this.size;
    this.forEach((q, k) => {
      const x = q.x[k], y = q.y[k];
      if (q.ticks[k] !== this.tick || q.sequences[k] !== seq++ || !q.kinds[k] ||
        q.kinds[k] >= q.lostByKind.length || !Number.isFinite(q.a[k] + q.b[k] + q.c[k]) ||
        (!(x === -1 && y === -1) && (x < 0 || x >= width || y < 0 || y >= height))) {
        throw RangeError('invalid observation ring row');
      }
    });
  }

  private append(kind: number, cell = -1, a = 0, b = 0, c = 0, cause = 0, objectId = -1) {
    const k = (this.head + this.size) % this.capacity;
    if (this.size === this.capacity) {
      this.lostByKind[this.kinds[k]]++;
      this.overflow++;
      this.head = (this.head + 1) % this.capacity;
    } else this.size++;
    this.ticks[k] = this.tick;
    this.sequences[k] = this.seq++;
    this.kinds[k] = kind;
    this.x[k] = cell < 0 ? -1 : cell % this.width;
    this.y[k] = cell < 0 ? -1 : Math.floor(cell / this.width);
    this.cause[k] = cause;
    this.objectId[k] = objectId;
    this.a[k] = a; this.b[k] = b; this.c[k] = c;

    // Thermal contacts must be interpreted before the phase/ignition changes their neighbours.
    // The compatibility consumer reads the committed row synchronously, not a solver callback payload.
    const sink = sinks.get(this);
    if (sink) deliver(sink, this, k);
  }

  beginChemistry(tick: number) {
    if (tick !== this.tick) {
      this.head = (this.head + this.size) % this.capacity;
      this.size = this.seq = 0;
      this.tick = tick;
    }
    this.append(observationCode.begin);
  }
  resetChemistry() { this.clear(); this.append(observationCode.restart); }
  event(kind: PhysicalEvent, cell = -1, cause = 0) { this.append(observationCode[kind], cell, 0, 0, 0, cause); }
  material(kind: MaterialChangeKind, x: number, y: number) { this.append(observationCode[kind], y * this.width + x); }
  structure(kind: 'stress' | 'splash' | 'collapse', x: number, y: number, strength: number) {
    this.append(observationCode[kind], Math.floor(y) * this.width + Math.floor(x), x, y, strength);
  }
  frozen(total: number, cell: number) { this.append(observationCode.frozen, cell, total); }
  baked(total: number, cell: number) { this.append(observationCode.baked, cell, total); }
  drilled(depth: number, cell: number) { this.append(observationCode.drilled, cell, depth); }
  etched(total: number, cell: number) { this.append(observationCode.etched, cell, total); }
  gasAdded(previous: number, current: number, x: number, y: number) {
    this.append(observationCode.gas, Math.floor(y) * this.width + Math.floor(x), previous, current);
  }
  emberIgnited(dx: number, dy: number, cell: number, particle: number) {
    this.append(observationCode.ember, cell, dx, dy, 0, 0, particle);
  }
  reset() { this.append(observationCode.thermalReset); }
  flux(i: number, j: number, face: number) { this.append(observationCode.flux, i, i, j, face); }
  sample(i: number, t: number, tick: number) { this.append(observationCode.extreme, i, i, t, tick); }
  beforeIgnition(i: number, m: number) { this.append(observationCode.beforeIgnition, i, i, m, 0, m); }
  afterIgnition(i: number) { this.append(observationCode.afterIgnition, i, i); }
  combustionFlash(i: number, material: number) { this.append(observationCode.afterIgnition, i, i, 0, 0, material); }
}

function deliver(sink: PhysicalObserver, q: PhysicalEventRing, k: number) {
  const code = observationCode, kind = q.kinds[k], a = q.a[k], b = q.b[k], c = q.c[k];
  if (kind > 0 && kind <= events.length) return sink.event(events[kind - 1]);
  switch (kind) {
    case code.begin: return sink.beginChemistry(q.ticks[k]);
    case code.restart: return sink.resetChemistry();
    case code.frozen: return sink.frozen(a);
    case code.baked: return sink.baked(a);
    case code.drilled: return sink.drilled(a);
    case code.etched: return sink.etched(a);
    case code.gas: return sink.gasAdded(a, b);
    case code.ember: return sink.emberIgnited(a, b);
    case code.thermalReset: return sink.thermal?.reset();
    case code.flux: return sink.thermal?.flux(a, b, c);
    case code.extreme: return sink.thermal?.sample(a, b, c);
    case code.beforeIgnition: return sink.thermal?.beforeIgnition(a, b);
    case code.afterIgnition: if (!q.cause[k]) return sink.thermal?.afterIgnition(a);
  }
}

export function observePhysics(world: GridWorld, observer: PhysicalObserver) {
  const queue = world.observations;
  sinks.set(queue, observer);
  return () => { if (sinks.get(queue) === observer) sinks.delete(queue); };
}

/** Compatibility accessor for existing host bindings. Production solvers write exclusively to the ring. */
export function physicsObserver(world: GridWorld) {
  return sinks.get(world.observations);
}
