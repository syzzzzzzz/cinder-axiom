import type { SfxKind } from '../audio/SfxMaterials';
import type { GameSession } from './GameSession';

export const sensoryKinds = [
  'strike','guard','stress', 'collapse', 'splash', 'critFire', 'critArc', 'critBrittle', 'critFlux',
  'impact', 'brittle', 'acid', 'arc', 'crush', 'boss', 'bossPhase', 'rail', 'hydrogen', 'pressure', 'backdraft',
] as const;
export type SensoryKind = typeof sensoryKinds[number];
const CAP = 64;
const codes = new Map(sensoryKinds.map((k, i) => [k, i]));
const voices: Readonly<Record<SensoryKind, SfxKind>> = {
  strike:'strike',guard:'guard',stress: 'stress', collapse: 'collapse', splash: 'splash',
  critFire: 'thermite', critArc: 'spark', critBrittle: 'brittle', critFlux: 'inductionHit',
  impact: 'pixel', brittle: 'cryo', acid: 'acidBurst', arc: 'spark', crush: 'collapse', boss: 'chain',
  bossPhase: 'prism', rail: 'inductionHit', hydrogen: 'hydrogenFlash', pressure: 'breach', backdraft: 'backdraft',
};
const impact: Readonly<Record<SensoryKind, number>> = {
  strike:.12, guard:.04,
  stress: .05, collapse: .88, splash: .28, critFire: .54, critArc: .42, critBrittle: .62, critFlux: .56,
  impact: .15, brittle: .45, acid: .16, arc: .33, crush: .72, boss: 1, bossPhase: .81, rail: .7,
  hydrogen: .73, pressure: .74, backdraft: .95,
};

type Visit = (kind: SensoryKind, voice: SfxKind, x: number, y: number, strength: number, seq: number) => void;
/** A presentation-only FIFO. Different distant events at the same tick never share a material slot. */
export class SensoryDirector {
  private readonly xs = new Float32Array(CAP);
  private readonly ys = new Float32Array(CAP);
  private readonly power = new Float32Array(CAP);
  private readonly time = new Uint32Array(CAP);
  private readonly seq = new Float64Array(CAP);
  private readonly kind = new Uint8Array(CAP);
  private used = 0;
  private head = 0;
  private next = 0;
  drops = 0;
  readonly image = { x: 0, y: 0, tick: -100, strength: 0 };
  get count() { return this.used; }
  emit(tick: number, kind: SensoryKind, x: number, y: number, strength = 1) {
    const id = codes.get(kind);
    if (id === undefined || !Number.isSafeInteger(tick) || tick < 0 ||
      !Number.isFinite(x + y + strength) || !(strength > 0)) return false;
    strength = Math.min(1, strength);
    for (let n = 0; n < this.used; n++) {
      const k = (this.head + this.used - 1 - n) & (CAP - 1);
      if (this.time[k] !== tick) break;
      if (this.kind[k] === id && (this.xs[k] - x) ** 2 + (this.ys[k] - y) ** 2 < 14 ** 2) {
        if (strength > this.power[k]) this.power[k] = strength;
        return false;
      }
    }
    const k = (this.head + this.used) & (CAP - 1);
    if (this.used === CAP) { this.head = (this.head + 1) & (CAP - 1); this.drops++; }
    else this.used++;
    this.xs[k] = x; this.ys[k] = y; this.power[k] = strength;
    this.kind[k] = id; this.time[k] = tick; this.seq[k] = ++this.next;
    const n = impact[kind] * strength, f = this.image;
    const prior = f.strength * Math.max(0, 1 - (tick - f.tick) / 12);
    if (n >= .3 && n >= prior) { f.x = x; f.y = y; f.tick = tick; f.strength = n; }
    return true;
  }
  drain(visit: Visit) {
    const n = this.used;
    for (let j = 0; j < n; j++) {
      const k = this.head, kind = sensoryKinds[this.kind[k]];
      this.head = (this.head + 1) & (CAP - 1); this.used--;
      visit(kind, voices[kind], this.xs[k], this.ys[k], this.power[k], this.seq[k]);
    }
  }
  clear() { this.used = this.head = 0; }
  reset() { this.clear(); this.next = this.drops = 0; this.image.tick = -100; this.image.strength = 0; }
}

const perSession = new WeakMap<GameSession, SensoryDirector>();
export const sensoryOf = (s: GameSession) => perSession.get(s);
export function bindSensory(s: GameSession) {
  const d = new SensoryDirector(); perSession.set(s, d); return d;
}
