import { FOUNDATION } from '../core/TerrainHardness';
import type { FractureOrigin } from './RigidBody2D';
import type { GridWorld } from '../core/GridWorld';
import type { ParticlePool } from './ParticlePool';
import { SupportSearch } from './SupportSearch';
import { cantilever } from './Cantilever';
import { isStructuralMaterial, StructureWork } from './StructureWork';
export { isStructuralMaterial } from './StructureWork';

const MIN = 24, MAX = 4096, SLOTS = 16, BUDGET = MAX*2;
interface RigidSink {
  extract(indices: ArrayLike<number>, vx?: number, vy?: number, spin?: number, length?: number,
    origin?: FractureOrigin): number;
}
export interface StressWarning {
  x: number; y: number; x0: number; x1: number; y0: number; y1: number;
  startTick: number; dueTick: number; count: number; seed: number; beam: boolean; origin:FractureOrigin;
}

/** Destructive edits queue a local four-connected frontier. No floating scenery is scanned at generation or idle. */
export class StructuralIntegrity {
  private readonly seeds: StructureWork;
  private readonly beamCuts: StructureWork;
  private readonly removed = new Set<number>();
  private readonly marks: Uint8Array;
  private readonly anchors: Uint8Array;
  private readonly scan: SupportSearch;
  private jobSlot = -1;
  private jobSeed = -1;
  private readonly flood = new Int32Array(MAX + 1);
  private oversized = false;
  private readonly members = new Int32Array(MAX * SLOTS);
  private readonly warnings: StressWarning[] = Array.from({length:SLOTS}, () => ({
    x:0,y:0,x0:0,x1:0,y0:0,y1:0,startTick:0,dueTick:0,count:0,seed:-1,beam:false,origin:'cut',
  }));
  private tick = 0;
  warningCount = 0;
  collapseCount = 0;
  debrisCount = 0;
  visitedLastStep = 0;
  busy = false;
  onWarning?: (x: number, y: number, pixels: number) => void;
  constructor(private w: GridWorld, private rigid: RigidSink, private particles?: ParticlePool) {
    this.seeds = new StructureWork(w.width, w.height);
    this.beamCuts = new StructureWork(w.width, w.height);
    this.scan = new SupportSearch(w,this.seeds,k=>this.anchored(k));
    this.marks = new Uint8Array(w.size);
    this.anchors = new Uint8Array(Math.ceil(w.size / 8));
  }
  get pendingCount() { return this.seeds.count + this.beamCuts.count + Number(this.scan.active); }
  get collapsedCount() { return this.collapseCount; }
  warningAt(slot: number) { const a = this.warnings[slot]; return a?.count ? a : null; }
  forEachWarning(fn: (x: number, y: number, remaining: number) => void) {
    for (const a of this.warnings) if (a.count) fn(a.x, a.y, Math.max(0, a.dueTick-this.tick));
  }
  stressAt(x: number, y: number) {
    if (x < 0 || y < 0 || x >= this.w.width || y >= this.w.height) return false;
    return (this.marks[(x|0)+(y|0)*this.w.width] & 127) !== 0;
  }
  setAnchor(x: number, y: number, on = true) {
    if (x < 0 || y < 0 || x >= this.w.width || y >= this.w.height) return;
    const k = (x|0) + (y|0) * this.w.width, mask = 1 << (k & 7);
    this.edit(x,y);
    if (on) this.anchors[k >> 3] |= mask;
    else { this.anchors[k >> 3] &= ~mask; this.cut(x,y); this.seed(x,y); }
  }
  private anchored(k: number) {
    return !!(this.w.flags[k] & FOUNDATION) || k >= this.w.size-this.w.width || !!(this.anchors[k>>3] & (1<<(k&7))) ||
      this.w.isBedrock(k%this.w.width,(k/this.w.width)|0);
  }
  clear() {
    this.scan.stop(); this.jobSlot = -1;
    this.removed.clear(); this.seeds.clear(); this.beamCuts.clear(); this.marks.fill(0); this.anchors.fill(0);
    for (const a of this.warnings) a.count = 0;
    this.warningCount = this.collapseCount = this.debrisCount = this.visitedLastStep = 0;
    this.tick = 0;
  }
  private seed(x: number, y: number) {
    if (x >= 0 && y >= 0 && x < this.w.width && y < this.w.height &&
      isStructuralMaterial(this.w.mat[y*this.w.width+x])) this.seeds.add(x,y);
  }
  edit(x:number,y:number) { if (!this.busy) this.scan.edit(x,y); }
  cut(x: number, y: number, oldMaterial?: number) {
    if (this.busy || (oldMaterial !== undefined && !isStructuralMaterial(oldMaterial))) return;
    if (x < 0 || y < 0 || x >= this.w.width || y >= this.w.height) return;
    this.edit(x,y);
    this.removed.add(y*this.w.width+x);
    const badge = this.marks[y*this.w.width+x] & 127;
    if (badge) {
      const slot = badge-1, a = this.warnings[slot];
      if(this.scan.active && this.jobSlot===slot)this.scan.stop();
      for (let j = 0; j < a.count; j++) this.marks[this.members[slot*MAX+j]] = 0;
      if (a.beam) this.beamCuts.add(a.seed%this.w.width,(a.seed/this.w.width)|0);
      else this.seed(a.seed%this.w.width,(a.seed/this.w.width)|0);
      a.count = 0; this.warningCount--;
    }
    this.seed(x-1,y); this.seed(x+1,y); this.seed(x,y-1); this.seed(x,y+1);
    if (y > 0 && isStructuralMaterial(this.w.mat[(y-1)*this.w.width+x])) this.beamCuts.add(x,y);
  }
  private beam(seed: number) {
    this.oversized = false;
    const n = cantilever(this.w,seed%this.w.width,(seed/this.w.width)|0,this.flood);
    for (let i = 0; i < n; i++) if (this.anchored(this.flood[i])) return 0;
    return n;
  }
  private start(n: number, seed: number, beam: boolean, slot: number) {
    const w = this.w, q = this.flood, a = this.warnings[slot];
    for (let j = 0; j < n; j++) if (this.marks[q[j]] & 127) return;
    a.x0 = w.width; a.y0 = w.height; a.x1 = a.y1 = -1;
    let sx = 0, sy = 0;
    for (let j = 0; j < n; j++) {
      const k = q[j], x = k % w.width, y = (k / w.width) | 0;
      this.marks[k] = slot+1;
      this.members[slot*MAX+j] = k;
      sx += x; sy += y;
      a.x0 = Math.min(a.x0,x); a.x1 = Math.max(a.x1,x);
      a.y0 = Math.min(a.y0,y); a.y1 = Math.max(a.y1,y);
    }
    a.seed = beam ? seed : q[0]; a.beam = beam; a.count = n; a.startTick = this.tick; a.dueTick = this.tick+16;
    a.x = sx/n; a.y = sy/n;
    // A severed lower support carried this mass; a sever above/alongside merely released the cut piece.
    a.origin=beam?'collapse':'cut';
    for(let j=0;!beam && j<n;j++){
      const k=q[j];
      if(Math.floor(k/w.width)>=a.y && this.removed.has(k+w.width) && !isStructuralMaterial(w.mat[k+w.width])){
        a.origin='collapse';break;
      }
    }
    this.warningCount++;
    this.onWarning?.(a.x,a.y,n);
    // A real loose edge pixel transfers into the existing debris pool, never a duplicate.
    if (!beam && !this.oversized && this.particles && n > MIN+2) {
      for (let j = n-1; j > 0; j--) {
        const k = q[j], x = k%w.width, y = (k/w.width)|0;
        if (!x || x+1 >= w.width || y+1 >= w.height || isStructuralMaterial(w.mat[k+w.width])) continue;
        const left = isStructuralMaterial(w.mat[k-1]), right = isStructuralMaterial(w.mat[k+1]);
        if (left && right) continue;
        // Never remove an articulation or the seed needed to revalidate this warning.
        if (k === seed || (y && isStructuralMaterial(w.mat[k-w.width]) && (left || right) &&
          !isStructuralMaterial(w.mat[k-w.width+(left?-1:1)]))) continue;
        this.busy = true;
        try { if (this.particles.lift(k, x < a.x ? -0.13 : 0.13, 0.18)) this.debrisCount++; }
        finally { this.busy = false; }
        break;
      }
    }
  }
  private release(slot: number) {
    const a = this.warnings[slot];
    if (!a.beam) {
      this.jobSeed=a.seed; this.jobSlot=slot; this.scan.begin(a.seed);
    } else this.finishRelease(slot,this.beam(a.seed));
  }
  private finishRelease(slot:number,n:number) {
    const a=this.warnings[slot];
    for (let j = 0; j < a.count; j++) this.marks[this.members[slot*MAX+j]] = 0;
    let retry = false;
    if (n > 0) {
      this.busy = true;
      try {
        const spin = ((a.seed & 1) ? 1 : -1) * 0.009;
        if (n < MIN) {
          // Transfer the whole chip or wait; a partially emitted chip could lose its support seed.
          if (!this.particles || this.particles.budget-this.particles.count < n) retry = true;
          else {
            for (let j=0;j<n;j++) if (this.particles.lift(this.flood[j],0,0.15)) this.debrisCount++;
            this.collapseCount++;
          }
        } else if (this.rigid.extract(this.flood, 0, 0.15, spin, n, a.origin) > 0) {
          this.collapseCount++;
        }
        else retry = true;
        if(!retry && this.oversized) for (let j=0;j<n;j++) {
          const k=this.flood[j], x=k%this.w.width, y=(k/this.w.width)|0;
          this.seed(x-1,y); this.seed(x+1,y); this.seed(x,y-1); this.seed(x,y+1);
        }
      } finally { this.busy = false; }
    }
    if (retry) {
      // A saturated rigid pool is back-pressure, not another fracture or a source of endless dust.
      a.count = n; a.dueTick = this.tick+12;
      for (let j = 0; j < n; j++) {
        this.marks[this.flood[j]] = slot+1;
        this.members[slot*MAX+j] = this.flood[j];
      }
    } else { a.count = 0; this.warningCount--; }
  }
  step(tick: number) {
    this.tick = tick;
    this.visitedLastStep = 0;
    let released=0, nextSlot=0;
    for(let work=0;work<28 && this.visitedLastStep<BUDGET;work++){
      if(this.scan.active){
        const n=this.scan.advance(BUDGET-this.visitedLastStep,this.flood);
        this.visitedLastStep+=this.scan.cost;
        if(n<0)break;
        this.oversized=this.scan.oversized;
        if(this.jobSlot>=0)this.finishRelease(this.jobSlot,n);
        else if(n)this.warn(n,this.jobSeed,false);
        continue;
      }
      let due=-1;
      while(released<2 && nextSlot<SLOTS){
        const slot=nextSlot++, a=this.warnings[slot];
        if(a.count && a.dueTick<=tick){due=slot;break;}
      }
      if(due>=0){this.release(due);released++;continue;}
      if(this.warningCount===SLOTS)break;
      const beam=work%4===0 || !this.seeds.count ? this.beamCuts.take() : -1;
      if(beam>=0){
        const n=this.beam(beam);
        if(n)this.warn(n,beam,true);
        continue;
      }
      const seed=this.seeds.take();
      if(seed<0)break;
      if(this.marks[seed])continue;
      this.jobSlot=-1;this.jobSeed=seed;this.scan.begin(seed);
    }
    if(!this.pendingCount)this.removed.clear();
  }
  private warn(n:number,seed:number,beam:boolean) {
    let slot=0;while(this.warnings[slot].count)slot++;
    this.start(n,seed,beam,slot);
  }
}
