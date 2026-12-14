import type { DiscoveryId } from './DiscoverySignals';

export type NearObserver = (x: number, y: number, id: DiscoveryId) => boolean;

// Local contacts are noisy. Count three distinct cells in one short, spatially coherent reaction,
// not three polls of one pixel, three scattered rooms, or two contacts a minute apart.
// Other observations already have an energy, distance, damage, duration, or bulk requirement.
const contacts = new Set<DiscoveryId>(['T02', 'T04', 'T09', 'T10', 'T11', 'F01', 'F06', 'L10']);
const HISTORY = 12;
const WINDOW = 18;

/** One-shot bulk evidence from distinct qualifying events in the last two seconds. */
export class BulkEvidence {
  private readonly cells: Int32Array;
  private readonly ticks: Uint32Array;
  private size = 0;
  private found = false;

  constructor(threshold: number) {
    this.cells = new Int32Array(threshold);
    this.ticks = new Uint32Array(threshold);
  }

  reset() {
    this.size = 0;
    this.found = false;
  }

  add(tick: number, cell: number) {
    if (this.found) return false;
    for (let i = 0; i < this.size;) {
      const age = tick - this.ticks[i];
      if (age < 0 || age >= 120) {
        this.size--;
        this.cells[i] = this.cells[this.size];
        this.ticks[i] = this.ticks[this.size];
      } else if (this.cells[i] === cell) {
        this.ticks[i] = tick; // Repeated reports refresh time but cannot accumulate credit.
        return false;
      } else i++;
    }
    this.cells[this.size] = cell;
    this.ticks[this.size++] = tick;
    if (this.size < this.cells.length) return false;
    this.found = true;
    return true;
  }
}

class CellCluster {
  private opened = -Infinity;
  private x = 0;
  private y = 0;
  private secondX = -1;
  private secondY = -1;

  add(x: number, y: number, tick: number) {
    x = Math.floor(x);
    y = Math.floor(y);
    if (tick < this.opened || tick - this.opened > WINDOW ||
        Math.abs(x - this.x) > 16 || Math.abs(y - this.y) > 16) {
      this.opened = tick;
      this.x = x;
      this.y = y;
      this.secondX = -1;
      return false;
    }
    if (x === this.x && y === this.y) return false;
    if (this.secondX < 0) {
      this.secondX = x;
      this.secondY = y;
      return false;
    }
    return x !== this.secondX || y !== this.secondY;
  }
}

/** Host-only attribution. These records never change the physical ring or any solver timestamp. */
export class DiscoveryEvidence {
  private readonly clusters = new Map<DiscoveryId, CellCluster>();
  private readonly recent = new Float64Array(HISTORY * 3);
  private head = 0;
  private size = 0;

  constructor(private readonly near: NearObserver) {}

  reset() {
    this.head = this.size = 0;
    this.clusters.clear();
  }

  action(x: number, y: number, tick: number) {
    const slot = this.head * 3;
    this.recent[slot] = x;
    this.recent[slot + 1] = y;
    this.recent[slot + 2] = tick;
    this.head = (this.head + 1) % HISTORY;
    this.size = Math.min(this.size + 1, HISTORY);
  }

  accept(id: DiscoveryId, x: number, y: number, tick: number) {
    if (!(x >= 0 && y >= 0)) return false;
    if (!this.near(x, y, id) && !this.atAction(x, y, tick)) return false;
    if (!contacts.has(id)) return true;
    let cluster = this.clusters.get(id);
    if (!cluster) this.clusters.set(id, cluster = new CellCluster());
    return cluster.add(x, y, tick);
  }

  private atAction(x: number, y: number, tick: number) {
    // Credit the hit, not a remote cursor hover. Limit delayed reactions to a two-second footprint.
    for (let k = 0; k < this.size * 3; k += 3) {
      const age = tick - this.recent[k + 2];
      if (age < 0 || age > 120) continue;
      const dx = x - this.recent[k], dy = y - this.recent[k + 1];
      if (dx * dx + dy * dy <= 24 * 24) return true;
    }
    return false;
  }
}
