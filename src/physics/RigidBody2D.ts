import { impulseBody, solveLinks, splitBody, type Link } from './RigidDynamics';
import { containsGrain, RigidGrainIndex } from './RigidGrainIndex';
import { DETACHED } from '../core/Acid';
import { FOUNDATION } from '../core/TerrainHardness';
import { mobilePhase, POWDER, properties } from '../core/materials';
import { rigidWindLoad } from './RigidWindLoad';
import { RigidOccupancy } from './RigidOccupancy';
import { AIR, GAS, LIQUID, WATER, OIL, CRYO_GEL, MOVED, SOLID, density, phase } from '../core/materials';
import type { GridWorld } from '../core/GridWorld';
import type { DirtyChunkManager } from '../core/DirtyChunkManager';
import type { AirflowField } from './AirflowField';
import { marchingSquares, type Contour } from './MarchingSquares';

export const BODY_CAP=128, PIXEL_CAP=4096, MIN_BODY=24;
export type FractureOrigin = 'collapse' | 'cut';
export const HARD_RIGID_STRIKE = 2.5; // pixels per simulation tick
export type BodyContact=(x:number,y:number,speed:number,mat:number,id:number,origin:FractureOrigin,slot:number)=>void;
export type RigidAudioCue = (kind:'collapse'|'splash',x:number,y:number,strength:number)=>void;
export class RigidBody2D {
  origin:FractureOrigin='cut';
  id=0; n=0; x=0; y=0; angle=0; vx=0; vy=0; omega=0; mass=0; inertia=0; radius=0;
  rest=0; contacts=0; age=0; landedSound=false; wetSound=false; dryTicks=0;
  contours:Contour[]=[];
  // Original immutable cell labels provide exact (hole-aware) point-in-body checks in inverse pose.
  mask=new Set<number>();
  originX=0; originY=0; cos=1; sin=0;
  readonly lx=new Float32Array(PIXEL_CAP);
  readonly ly=new Float32Array(PIXEL_CAP);
  readonly mat=new Uint8Array(PIXEL_CAP);
  readonly flags=new Uint8Array(PIXEL_CAP);
  readonly rgba=new Uint32Array(PIXEL_CAP);
  readonly light=new Uint32Array(PIXEL_CAP);
  readonly temp=new Int16Array(PIXEL_CAP);
  readonly frac=new Float32Array(PIXEL_CAP);
  readonly heat=new Float32Array(PIXEL_CAP);
  readonly burn=new Uint16Array(PIXEL_CAP);
  readonly charge=new Uint32Array(PIXEL_CAP);
  readonly life=new Uint8Array(PIXEL_CAP);
  readonly moisture=new Uint8Array(PIXEL_CAP);
  readonly acid=new Uint8Array(PIXEL_CAP);
  readonly flowDir=new Int8Array(PIXEL_CAP);
}
const clamp=(a:number,n:number)=>Math.min(n,Math.max(-n,a));
const valid=(w:GridWorld,x:number,y:number)=>x>=0&&y>=0&&x<w.width&&y<w.height;
export class RigidBodySystem {
  readonly bodies:RigidBody2D[]=[];
  private readonly free:RigidBody2D[]=[];
  private readonly dest=new Int32Array(PIXEL_CAP);
  private readonly occupied=new RigidOccupancy();
  private readonly fluidQueue=new Int32Array(1024);
  private readonly fluidVisited=new RigidOccupancy();
  private routeBudget=0;
  private readonly liquidAir=new Int32Array(PIXEL_CAP);
  private readonly nearby:RigidBody2D[]=[];
  private peer?:RigidBody2D;
  pairContacts=0;
  private seq=0;
  private hx=0; private hy=0;
  settled=0; extracted=0;
  // Existing bodies finish their motion when the admission budget drops; never erase matter.
  private limit=BODY_CAP;
  readonly links:Link[]=[];
  connect(a:number,b:number,breakStrain=.5) {
    if(a===b||this.links.length>=BODY_CAP||!Number.isFinite(breakStrain)||breakStrain<0)return false;
    const p=this.bodies.find(q=>q.id===a),q=this.bodies.find(q=>q.id===b);
    if(!p||!q||this.links.some(l=>l.a===a&&l.b===b||l.a===b&&l.b===a))return false;
    const length=Math.hypot(p.x-q.x,p.y-q.y);
    if(!length)return false;
    this.links.push({a,b,length,breakStrain});return true;
  }
  radialImpulse(x:number,y:number,r:number,power:number){
    if(!(r>0&&power>0&&Number.isFinite(x+y+r+power)))return;
    for(let i=this.count-1;i>=0;i--){
      const b=this.bodies[i],peak=impulseBody(b,x,y,r,power);
      if(this.count>=this.limit||b.n<2*MIN_BODY||peak<.75+properties[b.mat[0]].fractureStrength)continue;
      const child=this.free.pop()??new RigidBody2D();
      if(!splitBody(b,child,this.w.width,MIN_BODY,this.seq+1)){this.free.push(child);continue;}
      if(this.#grains)this.#grains.stale=true;
      this.seq++;this.bodies.push(child);
    }
  }
  get budget(){return this.limit;}
  setBudget(limit:number){
    if(Number.isFinite(limit)) this.limit=Math.max(0,Math.min(BODY_CAP,Math.trunc(limit)));
  }
  get count(){return this.bodies.length;}
  constructor(private w:GridWorld,private dirty:DirtyChunkManager){}
  onCutPoolImpact?:(x:number,y:number)=>void;
  clear(){
    while(this.bodies.length)this.free.push(this.bodies.pop()!);
    this.links.length=0;this.settled=this.extracted=this.pairContacts=0;
  }
  extract(indices:ArrayLike<number>,vx=0,vy=0,spin=0,length=indices.length,origin:FractureOrigin='cut'):number {
    if(!Number.isInteger(length)||length<MIN_BODY||length>PIXEL_CAP||length>indices.length||this.count>=this.limit){
      return -1;
    }
    if(!Number.isFinite(vx)||!Number.isFinite(vy)||!Number.isFinite(spin))return -1;
    const w=this.w, cells=new Set<number>();
    let mass=0,cx=0,cy=0;
    for(let j=0;j<length;j++){
      const i=indices[j], m=w.mat[i], x=i%w.width, y=Math.floor(i/w.width);
      if(!Number.isInteger(i)||i<0||i>=w.size||cells.has(i)||m===AIR||phase[m]!==SOLID||w.isBedrock(x,y))return -1;
      if (w.flags[i] & FOUNDATION) return -1;
      cells.add(i); mass+=density[m]; cx+=(x+.5)*density[m]; cy+=(y+.5)*density[m];
    }
    // A boundary can surround holes, but must describe just one 4-connected island.
    // Use the destination buffer as a temporary extraction BFS (no frame-time flood fills).
    const waiting=new Set(cells), stride=w.width;
    let tail=1;this.dest[0]=indices[0];waiting.delete(indices[0]);
    for(let head=0;head<tail;head++){
      const idx=this.dest[head],xx=idx%stride;
      if(xx>0 && waiting.delete(idx-1))this.dest[tail++]=idx-1;
      if(xx+1<stride && waiting.delete(idx+1))this.dest[tail++]=idx+1;
      if(waiting.delete(idx-stride))this.dest[tail++]=idx-stride;
      if(waiting.delete(idx+stride))this.dest[tail++]=idx+stride;
    }
    if(waiting.size)return -1;
    cx/=mass; cy/=mass;
    const b=this.free.pop()??new RigidBody2D();
    b.origin=origin;
    b.id=++this.seq; b.n=length; b.x=cx; b.y=cy; b.vx=clamp(vx,12); b.vy=clamp(vy,12); b.omega=clamp(spin,.25);
    b.mass=mass; b.angle=b.rest=b.contacts=b.age=b.inertia=b.radius=0;
    b.landedSound=b.wetSound=false;b.dryTicks=0;
    b.mask=cells;b.originX=cx;b.originY=cy;b.cos=1;b.sin=0;
    b.contours=marchingSquares(cells,w.width,cx,cy);
    for(let j=0;j<length;j++){
      const i=indices[j], x=i%w.width, y=Math.floor(i/w.width), m=w.mat[i];
      const dx=x+.5-cx,dy=y+.5-cy;
      b.lx[j]=dx;b.ly[j]=dy;b.mat[j]=m;b.rgba[j]=w.colorRGBA[i];b.light[j]=w.lightMetaRGBA[i];
      b.flags[j]=w.flags[i]&~MOVED;b.burn[j]=w.burn[i];b.life[j]=w.life[i];b.charge[j]=w.charge[i];
      w.settleClimate?.(i);
      b.moisture[j]=w.moisture[i];b.acid[j]=w.acidStrength[i];b.flowDir[j]=w.flowDir[i];
      b.temp[j]=w.temp[i];b.frac[j]=w.tempFraction[i];b.heat[j]=w.phaseHeat[i];
      b.inertia+=density[m]*(dx*dx+dy*dy+1/6);b.radius=Math.max(b.radius,Math.hypot(dx,dy)+.71);
      w.set(x,y,AIR);this.dirty.touch(x,y);
    }
    if(this.#grains)this.#grains.stale=true;
    this.bodies.push(b);this.extracted++;return b.id;
  }
  // Derived from poses only. Private scratch is not serialized into PHS3.
  #grains?: RigidGrainIndex;
  coversGrain(x:number,y:number){
    if(!this.count)return false;
    const grid=this.#grains??=new RigidGrainIndex(this.w.width,this.w.height,BODY_CAP);
    return grid.covers(this.bodies,x,y);
  }
  private solid(x:number,y:number,b:RigidBody2D,px:number,py:number,c:number,s:number){
    const w=this.w;
    if(!valid(w,x,y)||w.isBedrock(x,y))return true;
    const i=y*w.width+x,m=w.mat[i];
    if(m===AIR||phase[m]===GAS||phase[m]===LIQUID)return false;
    if(mobilePhase[m]!==POWDER && !(w.flags[i]&DETACHED))return true;
    // A simplified contour can sample grains resting on top as if they held up a falling basin.
    // Use the same centre convention as grain motion for contact with loose material.
    return containsGrain(b,w.width,x+.5-px,y+.5-py,c,s);
  }
  private collides(b:RigidBody2D,x:number,y:number,a:number) {
    const c=Math.cos(a),s=Math.sin(a);
    let n=0,sx=0,sy=0;
    this.peer=undefined;
    const nearby=this.nearby;
    // Walk the extracted, simplified polygon (including holes); long edges are sampled <= 0.7px apart.
    for(const poly of b.contours){
      let j=poly.x.length-1;
      for(let i=0;i<poly.x.length;j=i++){
        const ax=poly.x[j],ay=poly.y[j],dx=poly.x[i]-ax,dy=poly.y[i]-ay;
        const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/.7));
        for(let t=0;t<steps;t++){
          const lx=ax+dx*t/steps,ly=ay+dy*t/steps;
          // Bias the contact surface very slightly inside its own cell.
          const rx=(c*lx-s*ly)*.99999,ry=(s*lx+c*ly)*.99999;
          const wx=x+rx,wy=y+ry;
          if(this.solid(Math.floor(wx),Math.floor(wy),b,x,y,c,s)){sx+=rx;sy+=ry;n++;continue;}
          // A smoothed contour can bridge an empty concave notch occupied by its former sibling.
          if(nearby.length && !containsGrain(b,this.w.width,rx,ry,c,s))continue;
          for(let k=0;k<nearby.length;k++){
            const other=nearby[k],dx=wx-other.x,dy=wy-other.y;
            if(dx*dx+dy*dy>other.radius*other.radius)continue;
            const xx=Math.floor(other.originX+other.cos*dx+other.sin*dy);
            const yy=Math.floor(other.originY-other.sin*dx+other.cos*dy);
            if(xx<0||xx>=this.w.width||!other.mask.has(yy*this.w.width+xx))continue;
            if(!n || this.peer===other){this.peer=other;sx+=rx;sy+=ry;n++;}
            break;
          }
        }
      }
    }
    if(n){this.hx=sx/n;this.hy=sy/n;return true;}
    return false;
  }
  private impulse(b:RigidBody2D,nx:number,ny:number){
    const r=this.hx*ny-this.hy*nx, peer=this.peer;
    const rp=peer?(b.x+this.hx-peer.x)*ny-(b.y+this.hy-peer.y)*nx:0;
    const vn=b.vx*nx+b.vy*ny+b.omega*r-(peer?peer.vx*nx+peer.vy*ny+peer.omega*rp:0);
    if(vn>=0)return;
    const j=-1.18*vn/(1/b.mass+r*r/b.inertia+(peer?1/peer.mass+rp*rp/peer.inertia:0));
    if(peer){peer.vx-=nx*j/peer.mass;peer.vy-=ny*j/peer.mass;peer.omega-=j*rp/peer.inertia;this.pairContacts++;}
    b.vx+=nx*j/b.mass;b.vy+=ny*j/b.mass;b.omega+=j*r/b.inertia;
  }
  private fluidAcceleration(b: RigidBody2D) {
    const w=this.w, stride=Math.max(1,Math.ceil(b.n/96));
    let displaced=0, wet=0, samples=0;
    for(let j=0;j<b.n;j+=stride){
      const x=Math.floor(b.x+b.cos*b.lx[j]-b.sin*b.ly[j]), y=Math.floor(b.y+b.sin*b.lx[j]+b.cos*b.ly[j]);
      samples++;
      if(!valid(w,x,y))continue;
      const m=w.mat[y*w.width+x];
      if(phase[m]===LIQUID){displaced+=density[m];wet++;}
    }
    if(wet){const drag=1-.055*wet/samples;b.vx*=drag;b.vy*=drag;b.omega*=drag;}
    return .15*(1-displaced*b.n/(samples*b.mass));
  }
  step(airflow?:AirflowField,onImpact?:BodyContact,onAudio?:RigidAudioCue){
    if(this.#grains)this.#grains.stale=true;
    if(this.links.length)solveLinks(this.links,this.bodies);
    for(let i=this.bodies.length-1;i>=0;i--){
      const b=this.bodies[i];b.age++;
      const field=airflow && 'couplingEnabled' in airflow && !airflow.couplingEnabled?undefined:airflow;
      const u=field?.velocityX(b.x,b.y)??0,v=field?.velocityY(b.x,b.y)??0;
      const gravity=this.fluidAcceleration(b);
      if(field?.labWindActive) rigidWindLoad(b,field,this.w.width);
      b.vx=clamp(b.vx+(u-b.vx)*.008,8);b.vy=clamp(b.vy+gravity+(v-b.vy)*.006,8);
      b.omega=clamp(b.omega*.994,Math.min(.24,6/b.radius));
      const speed=Math.hypot(b.vx,b.vy)+Math.abs(b.omega)*b.radius;
      const steps=Math.max(1,Math.ceil(speed/.65));
      let support=false, slam=0, slamX=0, slamY=0;
      const entrySpeed=Math.max(0,b.vy)+Math.abs(b.omega)*b.radius*.28;
      // Peers are fixed during this body's substeps. Refresh the swept candidates on rebound.
      let refresh=true;
      for(let k=0;k<steps;k++){
        if(refresh){
          this.nearby.length=0;
          const reach=b.radius+Math.hypot(b.vx,b.vy)*(steps-k)/steps;
          for(const other of this.bodies){
            if(other===b)continue;
            const r=reach+other.radius;
            if((b.x-other.x)**2+(b.y-other.y)**2<=r*r)this.nearby.push(other);
          }
          refresh=false;
        }
        const x=b.x+b.vx/steps,y=b.y+b.vy/steps,a=b.angle+b.omega/steps;
        if(x===b.x||!this.collides(b,x,b.y,b.angle))b.x=x;
        else{refresh=true;this.impulse(b,-Math.sign(b.vx),0);b.contacts++;}
        if(!this.collides(b,b.x,y,b.angle))b.y=y;
        else{
          if(!b.landedSound&&b.vy>Math.max(slam,1.25)){
            slam=b.vy;slamX=b.x+this.hx;slamY=y+this.hy;
          }
          support ||= b.vy>=0;refresh=true;this.impulse(b,0,-Math.sign(b.vy));b.contacts++;
        }
        if(a===b.angle||!this.collides(b,b.x,b.y,a)){b.angle=a;b.cos=Math.cos(a);b.sin=Math.sin(a);}
        else{b.omega*=-.16;b.contacts++;}
      }
      this.peer=undefined;this.nearby.length=0;
      if(support){b.vx*=.7;b.omega*=.58;}
      this.soundContact(b,entrySpeed,slam,slamX,slamY,onAudio);
      if(onImpact&&speed>=1.5)this.contact(b,speed,onImpact,i);
      b.rest=support && Math.hypot(b.vx,b.vy)+Math.abs(b.omega)*b.radius<.45 ? b.rest+1 : 0;
      if(b.rest>=15&&(b.rest-15)%12===0&&this.deposit(b)){
        this.free.push(b);this.bodies.splice(i,1);this.settled++;
      }
    }
  }
  private soundContact(b:RigidBody2D,speed:number,slam:number,x:number,y:number,emit?:RigidAudioCue){
    // Bounded sampling only while awaiting a first ground strike or tracking a moving liquid crossing.
    if(b.landedSound&&!b.wetSound&&speed<.65)return;
    const w=this.w, step=Math.max(1,Math.ceil(b.n/96));
    let samples=0, wet=0, pooled=0, wx=0, wy=0;
    for(let i=0;i<b.n;i+=step){
      const tx=Math.floor(b.x+b.cos*b.lx[i]-b.sin*b.ly[i]);
      const ty=Math.floor(b.y+b.sin*b.lx[i]+b.cos*b.ly[i]);
      samples++;
      if(!valid(w,tx,ty)||phase[w.mat[ty*w.width+tx]]!==LIQUID)continue;
      wet++;wx+=tx;wy+=ty;
      const k=ty*w.width+tx, m=w.mat[k];
      if((m===WATER||m===OIL||m===CRYO_GEL) && ty+3<w.height &&
        w.mat[k+w.width]===m && w.mat[k+2*w.width]===m && w.mat[k+3*w.width]===m)pooled++;
    }
    const weight=Math.sqrt(b.mass/420);
    if(wet>=Math.max(2,samples*.045)){
      b.dryTicks=0;
      if(!b.wetSound){
        b.wetSound=true;
        if(b.origin==='cut' && speed>=HARD_RIGID_STRIKE && pooled>=Math.max(2,samples*.045) &&
          this.raiseSplash(wx/wet,wy/wet,speed,weight)) this.onCutPoolImpact?.(wx/wet,wy/wet);
        if(speed>=.65)emit?.('splash',wx/wet,wy/wet,Math.min(1,speed*weight/6));
      }
    }else if(wet<=samples*.015&&b.wetSound&&++b.dryTicks>=6)b.wetSound=false;
    else if(wet>samples*.015)b.dryTicks=0;
    if(slam){
      b.landedSound=true;
      if(wet<samples*.18&&!b.wetSound)emit?.('collapse',x,y,Math.min(1,slam*weight/6));
    }
  }
  private raiseSplash(cx:number,cy:number,speed:number,weight:number){
    // Pull a small edge fan out of the real meniscus. Swap whole cell state instead of inventing water.
    const w=this.w,limit=Math.min(8,Math.max(2,Math.ceil(speed*weight)));
    const x0=Math.round(cx), y0=Math.round(cy);
    let moved=0;
    for(let k=0;k<limit;k++){
      const sign=k&1?1:-1, x=x0+sign*(2+(k>>1)*2);
      if(!valid(w,x,y0))continue;
      let y=y0,m=w.mat[y*w.width+x];
      if(m!==WATER&&m!==OIL&&m!==CRYO_GEL)continue;
      while(y>1&&y0-y<12&&w.mat[(y-1)*w.width+x]===m)y--;
      if(w.mat[(y-1)*w.width+x]!==AIR)continue;
      const toX=x+sign*Math.min(4,Math.round(speed*.5)),toY=y-1-Math.min(5,Math.floor(speed*.57));
      if(!valid(w,toX,toY)||w.mat[toY*w.width+toX]!==AIR)continue;
      // No water can be thrown through a sealed lip.
      let clear=true;
      for(let j=y-1;j>=toY;j--)if(w.mat[j*w.width+x]!==AIR){clear=false;break;}
      for(let j=x;j!==toX&&clear;j+=sign)if(w.mat[toY*w.width+j]!==AIR)clear=false;
      if(!clear)continue;
      w.swap(y*w.width+x,toY*w.width+toX);
      w.chunks?.wakePixel(x,y);w.chunks?.wakePixel(toX,toY);
      this.dirty.touch(x,y);this.dirty.touch(toX,toY);moved++;
    }
    return moved>0;
  }
  private contact(b:RigidBody2D,speed:number,fn:BodyContact,slot:number){
    const c=Math.cos(b.angle),s=Math.sin(b.angle);
    for(let j=0;j<b.n;j++)fn(Math.floor(b.x+c*b.lx[j]-s*b.ly[j]),
      Math.floor(b.y+s*b.lx[j]+c*b.ly[j]),speed,b.mat[j],b.id,b.origin,slot);
  }
  forEachPixel(fn:(x:number,y:number,rgba:number,light:number,mat:number,temperature:number)=>void){
    for(const b of this.bodies){
      const c=Math.cos(b.angle),s=Math.sin(b.angle);
      for(let i=0;i<b.n;i++)fn(Math.floor(b.x+c*b.lx[i]-s*b.ly[i]),
        Math.floor(b.y+s*b.lx[i]+c*b.ly[i]),b.rgba[i],b.light[i],b.mat[i],b.temp[i]+b.frac[i]);
    }
  }
  // The fast column route can meet floating debris or a low ledge. Follow actual
  // connected fluid/air around it, bounded per packet. Never cross a sealed wall.
  private surfaceRoute(start:number,used:RigidOccupancy){
    const w=this.w,q=this.fluidQueue,seen=this.fluidVisited;
    let head=0,tail=1;
    q[0]=start;seen.clear();seen.add(start);
    while(head<tail&&this.routeBudget>0){
      this.routeBudget--;
      const i=q[head++],x=i%w.width;
      for(let d=0;d<4;d++){
        if((d===1&&x===0)||(d===2&&x+1===w.width))continue;
        const k=d===0?i-w.width:d===1?i-1:d===2?i+1:i+w.width;
        if(k<0||k>=w.size||seen.has(k)||w.isBedrock(k%w.width,Math.floor(k/w.width)))continue;
        const m=w.mat[k];
        if(m===AIR&&!used.has(k))return k;
        if((m!==AIR&&phase[m]!==LIQUID)||tail===q.length)continue;
        seen.add(k);q[tail++]=k;
      }
    }
    return -1;
  }
  private deposit(b:RigidBody2D) {
    const w=this.w,c=Math.cos(b.angle),s=Math.sin(b.angle),used=this.occupied;
    used.clear();this.routeBudget=16384;
    for(let j=0;j<b.n;j++){
      const px=b.x+c*b.lx[j]-s*b.ly[j],py=b.y+s*b.lx[j]+c*b.ly[j];
      const x=Math.floor(px),y=Math.floor(py);
      let best=-1;
      for(let ring=0;ring<=3 && best<0;ring++){
        let d=Infinity;
        for(let dy=-ring;dy<=ring;dy++)for(let dx=-ring;dx<=ring;dx++){
          if(Math.max(Math.abs(dx),Math.abs(dy))!==ring)continue;
          const xx=x+dx,yy=y+dy,idx=yy*w.width+xx;
          if(!valid(w,xx,yy)||w.isBedrock(xx,yy)||used.has(idx))continue;
          if(w.mat[idx]!==AIR&&phase[w.mat[idx]]!==LIQUID)continue;
          const dist=(xx+.5-px)**2+(yy+.5-py)**2;
          if(dist<d){best=idx;d=dist;}
        }
      }
      if(best<0)return false; // Retry later: never overwrite other matter or partially deposit a body.
      used.add(best);this.dest[j]=best;
    }
    // Volume-preserving column displacement: reserve a real reachable surface air cell
    // for each liquid packet, before changing any lane. Never cross a solid cap.
    for(let j=0;j<b.n;j++){
      const i=this.dest[j];
      this.liquidAir[j]=-1;
      if(w.mat[i]===AIR)continue;
      let top=i-w.width;
      for(;top>=0;top-=w.width){
        const m=w.mat[top];
        if(w.isBedrock(top%w.width,Math.floor(top/w.width))||(m!==AIR&&phase[m]!==LIQUID)){
          top=this.surfaceRoute(top+w.width,used);break;
        }
        if(m===AIR&&!used.has(top))break;
      }
      if(top<0)return false;
      used.add(top);this.liquidAir[j]=top;
    }
    for(let j=0;j<b.n;j++){
      const top=this.liquidAir[j];
      if(top<0)continue;
      w.swap(this.dest[j],top);
      const x=top%w.width,y=Math.floor(top/w.width);
      w.chunks?.wakePixel(x,y);this.dirty.touch(x,y);
    }
    for(let j=0;j<b.n;j++){
      const i=this.dest[j],x=i%w.width,y=Math.floor(i/w.width);
      w.set(x,y,b.mat[j]);w.colorRGBA[i]=b.rgba[j];w.lightMetaRGBA[i]=b.light[j];w.flags[i]=b.flags[j]|MOVED;
      w.moisture[i]=b.moisture[j];w.acidStrength[i]=b.acid[j];w.flowDir[i]=b.flowDir[j];
      w.temp[i]=b.temp[j];w.tempFraction[i]=b.frac[j];w.phaseHeat[i]=b.heat[j];
      w.charge[i]=b.charge[j];w.life[i]=b.life[j];w.burn[i]=b.burn[j];this.dirty.touch(x,y);
    }
    this.releaseOrphans(b.n);
    return true;
  }
  // Rotation and rounding can split a single resting contour into disconnected islands.
  // Only a four-connected path to a solid footing lets the new pixels become stationary again.
  // Reuse the spent liquid displacement scratch; never scan scenery or emit a second fracture.
  private releaseOrphans(n: number) {
    const w = this.w, width = w.width, cells = this.occupied, held = this.fluidVisited, queue = this.liquidAir;
    cells.clear();
    held.clear();
    for (let j = 0; j < n; j++) cells.add(this.dest[j]);
    let tail = 0;
    for (let j = 0; j < n; j++) {
      const i = this.dest[j], below = i + width;
      if (below < w.size && (cells.has(below) || !properties[w.mat[below]].loadBearing ||
        (w.flags[below] & DETACHED))) continue;
      held.add(i);
      queue[tail++] = i;
    }
    for (let head = 0; head < tail; head++) {
      const i = queue[head], x = i % width;
      for (let d = 0; d < 4; d++) {
        if ((d === 0 && !x) || (d === 1 && x + 1 === width)) continue;
        const k = d === 0 ? i - 1 : d === 1 ? i + 1 : d === 2 ? i - width : i + width;
        if (!cells.has(k) || held.has(k)) continue;
        held.add(k);
        queue[tail++] = k;
      }
    }
    for (let j = 0; j < n; j++) {
      const i = this.dest[j];
      if (!held.has(i)) w.flags[i] |= DETACHED;
    }
  }
}
