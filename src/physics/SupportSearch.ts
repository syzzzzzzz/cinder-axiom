import { DETACHED } from '../core/Acid';
import type { GridWorld } from '../core/GridWorld';
import { isStructuralMaterial, type StructureWork } from './StructureWork';

const PAGE = 4096;
/** One cut-local, resumable BFS. Pages grow only as needed; a generation stamp avoids idle/full-map clears. */
export class SupportSearch {
  private readonly stamp: Uint32Array;
  private readonly pages: Int32Array[] = [];
  private generation = 0;
  private head = 0;
  private tail = 0;
  private low = 0;
  private x0 = 0;
  private x1 = 0;
  private activeSeed = -1;
  private dirty = false;
  cost = 0;
  oversized = false;
  constructor(private w: GridWorld, private seeds: StructureWork, private anchored: (k:number)=>boolean) {
    this.stamp = new Uint32Array(w.size);
  }
  get active() { return this.activeSeed >= 0; }
  stop() { this.activeSeed = -1; }
  edit(x:number,y:number) {
    if (!this.active || this.dirty) return;
    const w=this.w, k=y*w.width+x, seen=this.stamp, g=this.generation;
    this.dirty=seen[k]===g || (x>0 && seen[k-1]===g) || (x+1<w.width && seen[k+1]===g) ||
      (y>0 && seen[k-w.width]===g) || (y+1<w.height && seen[k+w.width]===g);
  }
  private nextGeneration() {
    this.generation = (this.generation+1)>>>0;
    if (!this.generation) { this.stamp.fill(0); this.generation=1; }
  }
  begin(seed:number) {
    this.activeSeed=seed; this.dirty=this.oversized=false; this.head=this.tail=0;
    this.low=seed; this.x0=this.x1=seed%this.w.width;
    this.nextGeneration(); this.add(seed);
  }
  private add(k:number) {
    if(this.stamp[k]===this.generation || !isStructuralMaterial(this.w.mat[k]) || (this.w.flags[k]&DETACHED))return;
    this.stamp[k]=this.generation;
    const i=this.tail++, p=i>>>12;
    (this.pages[p]??=new Int32Array(PAGE))[i&4095]=k;
    const x=k%this.w.width;
    this.x0=Math.min(this.x0,x);this.x1=Math.max(this.x1,x);
    if(k>this.low)this.low=k;
    this.seeds.remove(x,Math.floor(k/this.w.width));
  }
  advance(budget:number,out:Int32Array) {
    if(this.dirty)this.begin(this.activeSeed);
    const w=this.w, width=w.width;
    this.cost=0;
    while(this.head<this.tail && this.cost<budget){
      const i=this.head++, k=this.pages[i>>>12][i&4095], x=k%width; this.cost++;
      if(this.anchored(k)){this.stop();return 0;}
      if(x)this.add(k-1);
      if(x+1<width)this.add(k+1);
      if(k>=width)this.add(k-width);
      if(k<w.size-width)this.add(k+width);
    }
    if(this.head<this.tail)return -1;
    this.oversized=this.tail>PAGE;
    if(this.oversized && budget-this.cost<PAGE)return -1;
    this.stop();
    if(!this.oversized){
      if(this.tail)out.set(this.pages[0].subarray(0,this.tail));
      return this.tail;
    }
    // Peel a connected bottom strip so the first body falls away from the remaining static cells.
    const low=this.low, span=this.x1-this.x0+1, rows=Math.max(1,Math.floor(PAGE/span));
    const first=Math.max(0,Math.floor(low/width)-rows+1)*width, last=this.generation;
    this.nextGeneration();
    let n=1;out[0]=low;this.stamp[low]=this.generation;
    const take=(k:number)=>{
      if(n<PAGE && k>=first && this.stamp[k]===last){this.stamp[k]=this.generation;out[n++]=k;}
    };
    for(let h=0;h<n;h++){
      const k=out[h], x=k%width;
      if(x)take(k-1);
      if(x+1<width)take(k+1);
      take(k-width);take(k+width);
    }
    this.cost+=n;
    return n;
  }
}
