const steps = [0, 2, 3, 5, 7, 10, 12, 14] as const;
export class ComboPitch {
  step = 0;
  private last = -Infinity;
  next(time: number) {
    if (!Number.isFinite(time)) return steps[this.step];
    this.step = time < this.last || time-this.last > 3.5 ? 0 : Math.min(7,this.step+1);
    this.last=time;
    return steps[this.step];
  }
  reset() { this.last=-Infinity; this.step=0; }
}
export const positionalPan = (x: number,centerX: number,width: number) =>
  !Number.isFinite(x-centerX) || !(width>0) ? 0 : Math.max(-.75,Math.min(.75,(x-centerX)*1.5/width));

export class SfxVoiceGuard {
  private ends: {key:string;end:number}[]=[];
  private last=new Map<string,number>();
  constructor(readonly globalLimit=16,readonly perKind=5) {}
  active(at: number) { this.ends=this.ends.filter(v=>v.end>at); return this.ends.length; }
  accept(key: string,at: number,duration: number,gap=key==='coin' ? .04 : .035) {
    if(!Number.isFinite(at) || !Number.isFinite(duration) || duration<=0 || this.active(at)>=this.globalLimit)
      return false;
    if(at-(this.last.get(key)??-Infinity)+1e-8<gap || this.ends.filter(v=>v.key===key).length>=this.perKind)
      return false;
    this.last.set(key,at);this.ends.push({key,end:at+duration});return true;
  }
  reset(){ this.last.clear();this.ends=[]; }
}
