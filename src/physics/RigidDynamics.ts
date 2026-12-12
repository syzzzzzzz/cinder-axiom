import type { RigidBody2D } from './RigidBody2D';
import { marchingSquares } from './MarchingSquares';
import { density } from '../core/materials';
import type { ParticlePool } from './ParticlePool';

export interface Link { a:number; b:number; length:number; breakStrain:number }
export function solveLinks(links:Link[], bodies:RigidBody2D[]) {
  for(let i=links.length-1;i>=0;i--){
    const l=links[i], a=bodies.find(b=>b.id===l.a), b=bodies.find(b=>b.id===l.b);
    if(!a||!b){links.splice(i,1);continue;}
    const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
    if(d>l.length*(1+l.breakStrain)){links.splice(i,1);continue;}
    if(!d)continue;
    const nx=dx/d,ny=dy/d;
    const rate=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;
    const j=Math.max(-2,Math.min(2,.32*(d-l.length)+.7*rate))/(1/a.mass+1/b.mass);
    a.vx+=nx*j/a.mass;a.vy+=ny*j/a.mass;
    b.vx-=nx*j/b.mass;b.vy-=ny*j/b.mass;
    if(Math.abs(d-l.length)>.2)a.rest=b.rest=0;
  }
}

export function impulseParticles(pool:ParticlePool,x:number,y:number,r:number,power:number) {
  for(let k=0;k<pool.count;k++){
    const i=pool.active[k],dx=pool.x[i]-x,dy=pool.y[i]-y,d2=dx*dx+dy*dy;
    if(d2>=r*r||!d2)continue;
    const d=Math.sqrt(d2), f=2*power*(1-d/r)/d;
    pool.vx[i]+=dx*f;pool.vy[i]+=dy*f;
  }
}

/** Integrate only the exposed part inside the game wave, resolving off-centre torque. */
export function impulseBody(b:RigidBody2D,x:number,y:number,r:number,power:number) {
  if((b.x-x)**2+(b.y-y)**2>(r+b.radius)**2)return 0;
  let fx=0,fy=0,tau=0,peak=0;
  for(let j=0;j<b.n;j++){
    const rx=b.cos*b.lx[j]-b.sin*b.ly[j],ry=b.sin*b.lx[j]+b.cos*b.ly[j];
    const dx=b.x+rx-x,dy=b.y+ry-y,d2=dx*dx+dy*dy;
    if(d2>=r*r||!d2)continue;
    const d=Math.sqrt(d2), strength=power*(1-d/r), f=4*strength/d;
    peak=Math.max(peak,strength);
    fx+=dx*f;fy+=dy*f;tau+=(rx*dy-ry*dx)*f;
  }
  if(peak>0){
    b.rest=0;b.vx+=fx/b.mass;b.vy+=fy/b.mass;b.omega+=tau/b.inertia;
  }
  return peak;
}

// Split on the longer local axis using a two-source flood. Both children must be connected;
// retain the original object unchanged when either partition is too small.
export function splitBody(b:RigidBody2D, child:RigidBody2D, width:number,min:number,id:number) {
  const keys=Array.from(b.mask);
  let loX=0,hiX=0,loY=0,hiY=0;
  for(let i=1;i<b.n;i++){
    if(b.lx[i]<b.lx[loX])loX=i;
    if(b.lx[i]>b.lx[hiX])hiX=i;
    if(b.ly[i]<b.ly[loY])loY=i;
    if(b.ly[i]>b.ly[hiY])hiY=i;
  }
  const horizontal=b.lx[hiX]-b.lx[loX]>=b.ly[hiY]-b.ly[loY];
  const queue=[keys[horizontal?loX:loY],keys[horizontal?hiX:hiY]];
  const left=new Set([queue[0]]),right=new Set([queue[1]]);
  for(let h=0;h<queue.length;h++){
    const i=queue[h],side=left.has(i)?left:right;
    for(let k=0;k<4;k++){
      if((k===0&&i%width===0)||(k===1&&i%width===width-1))continue;
      const j=k===0?i-1:k===1?i+1:k===2?i-width:i+width;
      if(b.mask.has(j)&&!left.has(j)&&!right.has(j)){side.add(j);queue.push(j);}
    }
  }
  if(left.size<min||right.size<min||left.size+right.size!==b.n)return false;
  // Compact the reused parent's lanes last. Source order matches mask insertion order.
  child.id=id;child.origin=b.origin;child.age=child.contacts=0;
  child.landedSound=false;child.wetSound=b.wetSound;child.dryTicks=0;
  for(const dest of [child,b]){
    const side=dest===child?right:left;
    const mask=new Set<number>();
    let n=0,mass=0,x=0,y=0;
    for(let i=0;i<keys.length;i++){
      const key=keys[i];
      if(!side.has(key))continue;
      mask.add(key);
      const m=density[b.mat[i]];
      x+=(key%width+.5)*m;y+=(Math.floor(key/width)+.5)*m;mass+=m;
      for(const lane of lanes)dest[lane][n]=b[lane][i];
      n++;
    }
    x/=mass;y/=mass;
    const dx=x-b.originX,dy=y-b.originY,rx=b.cos*dx-b.sin*dy,ry=b.sin*dx+b.cos*dy;
    dest.angle=b.angle;dest.cos=b.cos;dest.sin=b.sin;
    dest.x=b.x+rx;dest.y=b.y+ry;
    dest.vx=b.vx-b.omega*ry;dest.vy=b.vy+b.omega*rx;dest.omega=b.omega;
    dest.originX=x;dest.originY=y;dest.mask=mask;dest.n=n;dest.mass=mass;
    dest.contours=marchingSquares(mask,width,x,y);
    dest.inertia=dest.radius=dest.rest=0;
    let j=0;
    for(const k of mask){
      const u=k%width+.5-x,v=Math.floor(k/width)+.5-y;
      dest.lx[j]=u;dest.ly[j]=v;
      dest.inertia+=density[dest.mat[j]]*(u*u+v*v+1/6);
      dest.radius=Math.max(dest.radius,Math.hypot(u,v)+.71);
      j++;
    }
  }
  const dx=child.x-b.x,dy=child.y-b.y;
  const impulse=.9/(Math.hypot(dx,dy)*(1/b.mass+1/child.mass));
  child.vx+=impulse*dx/child.mass;child.vy+=impulse*dy/child.mass;
  b.vx-=impulse*dx/b.mass;b.vy-=impulse*dy/b.mass;
  return true;
}
const lanes=['mat','flags','rgba','light','temp','frac','heat','burn','charge','life',
  'moisture','acid','flowDir'] as const;
