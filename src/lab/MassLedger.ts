import type { GridWorld } from '../core/GridWorld';
import * as M from '../core/materials';

// Integer parcel weights in solver units, NOT SI density × occupied cells. AIR is a vacant slot.
// One water parcel = 6 units across all phases. Hydration: 18 + 6 → 2×12;
// neutralisation: 10 + 12 → 2×11. Other materials use one nominal parcel for transport;
// unmodelled transformations are reported, never certified by a coincidental equal count.
const weights = new Uint8Array(M.MATERIAL_COUNT).fill(6);
weights[M.AIR] = 0;
weights[M.QUICKLIME] = 18;
weights[M.ALKALI] = 12;
weights[M.ACID] = 10;
weights[M.SALTWATER] = 11;

function modelled(a: number, b: number) {
  const p = M.properties[a];
  return p.meltTo === b || p.freezeTo === b || p.boilTo === b || p.condenseTo === b || p.sublimateTo === b ||
    (a === M.QUICKLIME || a === M.WATER) && b === M.ALKALI ||
    (a === M.ACID || a === M.ALKALI) && b === M.SALTWATER ||
    a === M.LAVA && b === M.OBSIDIAN;
}

const counts = () => new Float64Array(M.MATERIAL_COUNT);

/**
 * Inclusive Eulerian box over grid packets only. Count BOTH directions of every face exchange
 * before swap; read end inventory independently. Painting, rigid extraction and particle
 * transfer are not reactions or boundary flux: a net untracked transfer fails the audit.
 */
export class MassLedger {
  private readonly initial = counts();
  private readonly inward = counts();
  private readonly outward = counts();
  private readonly consumed = counts();
  private readonly produced = counts();
  private readonly edges = new Float64Array(M.MATERIAL_COUNT ** 2);
  private readonly lane: Uint8Array;

  constructor(private readonly w: GridWorld, private readonly left: number, private readonly top: number,
    private readonly right: number, private readonly bottom: number) {
    if (![left, top, right, bottom].every(Number.isInteger) || left < 0 || top < 0 ||
        right < left || bottom < top || right >= w.width || bottom >= w.height) throw new RangeError('invalid box');
    this.lane = w.mat;
    this.inventory(this.initial);
  }

  private inventory(out: Float64Array) {
    if (this.w.mat !== this.lane) throw new Error('grid replaced during mass observation');
    for (let y = this.top; y <= this.bottom; y++) {
      let i = y * this.w.width + this.left;
      for (let x = this.left; x <= this.right; x++) out[this.lane[i++]]++;
    }
  }

  private inside(i: number) {
    const x = i % this.w.width, y = Math.floor(i / this.w.width);
    return x >= this.left && x <= this.right && y >= this.top && y <= this.bottom;
  }

  exchange(a: number, b: number) {
    const out = this.inside(a);
    if (out === this.inside(b)) return;
    this.outward[this.lane[out ? a : b]]++;
    this.inward[this.lane[out ? b : a]]++;
  }

  convert(i: number, from: number, to: number) {
    if (!this.inside(i)) return;
    this.consumed[from]++;
    this.produced[to]++;
    this.edges[from * M.MATERIAL_COUNT + to]++;
  }

  /** Explicit read only; no temporary reports or grid scans on the per-tick path. */
  report() {
    const end = counts(), channels = [], conversions = [];
    this.inventory(end);
    let initial = 0, current = 0, inflow = 0, outflow = 0, reactionDelta = 0, unexplained = 0;
    for (let m = 0; m < end.length; m++) {
      const before = this.initial[m], after = end[m], incoming = this.inward[m], outgoing = this.outward[m];
      const used = this.consumed[m], made = this.produced[m], weight = weights[m];
      if (!(before || after || incoming || outgoing || used || made)) continue;
      const discrepancy = after - before - incoming + outgoing + used - made;
      unexplained += Math.abs(discrepancy) * weight;
      initial += before * weight;
      current += after * weight;
      inflow += incoming * weight;
      outflow += outgoing * weight;
      reactionDelta += (made - used) * weight;
      channels.push({ id: m, weight, before, after, incoming, outgoing, used, made, discrepancy });
      if (used) for (let n = 0; n < end.length; n++) {
        const count = this.edges[m * end.length + n];
        if (count) conversions.push({ from: m, to: n, count, modelled: modelled(m, n) });
      }
    }
    // No reaction allowance in this equation: incomplete or lossy reactions MUST show a deficit.
    const residual = current - initial - inflow + outflow;
    // Do not let incomplete reactions across box edges compensate unrelated deficits.
    const count = (a: number, b: number) => this.edges[a * M.MATERIAL_COUNT + b];
    const paired = count(M.QUICKLIME, M.ALKALI) === count(M.WATER, M.ALKALI) &&
      count(M.ACID, M.SALTWATER) === count(M.ALKALI, M.SALTWATER);
    const balanced = paired && !residual && !unexplained && !reactionDelta && conversions.every(c => c.modelled);
    return { paired, initial, current, inflow, outflow, residual, reactionDelta, unexplained, balanced,
      closed: !inflow && !outflow && balanced, waterPixelError: Math.abs(residual) / weights[M.WATER],
      channels, conversions };
  }
}
