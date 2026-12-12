// Fixed-capacity hash table for <=8192 simultaneous destinations. Tags avoid O(world) clearing.
export class RigidOccupancy {
  private readonly keys=new Int32Array(16384);
  private readonly tags=new Uint32Array(16384);
  private epoch=1;
  clear(){if(++this.epoch>=0xffffffff){this.tags.fill(0);this.epoch=1;}}
  private slot(key:number){
    let n=(Math.imul(key,0x9e3779b1)>>>16)&16383;
    while(this.tags[n]===this.epoch&&this.keys[n]!==key)n=(n+1)&16383;
    return n;
  }
  has(key:number){return this.tags[this.slot(key)]===this.epoch;}
  add(key:number){const n=this.slot(key);this.keys[n]=key;this.tags[n]=this.epoch;}
}
