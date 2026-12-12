import type { RigidBody2D } from './RigidBody2D';
import type { AirflowField } from './AirflowField';

/** Integrate normal traction on every exterior/interior contour. Static pressure is the projection multiplier.
 * The relative-wind stagnation term is separate; a moving body does not feel drag from air moving with it. */
export function rigidWindLoad(b:RigidBody2D,g:AirflowField,width:number) {
  if (!g.couplingEnabled) return;
  let fx=0,fy=0,torque=0;
  for(const poly of b.contours) {
    const count=poly.x.length;
    for(let a=0,k=count-1;a<count;k=a++) {
      const dx=poly.x[a]-poly.x[k],dy=poly.y[a]-poly.y[k],len=Math.hypot(dx,dy);
      if(!len) continue;
      let nx=dy/len,ny=-dx/len;
      const mx=(poly.x[a]+poly.x[k])*.5+b.originX,my=(poly.y[a]+poly.y[k])*.5+b.originY;
      if(b.mask.has(Math.floor(my+ny*.8)*width+Math.floor(mx+nx*.8))) {nx=-nx;ny=-ny;}
      const wx=b.cos*nx-b.sin*ny,wy=b.sin*nx+b.cos*ny;
      const n=Math.ceil(len/4);
      for(let j=0;j<n;j++) {
        const t=(j+.5)/n,lx=poly.x[k]+dx*t,ly=poly.y[k]+dy*t;
        const rx=b.cos*lx-b.sin*ly,ry=b.sin*lx+b.cos*ly;
        const x=b.x+rx+wx*2,y=b.y+ry+wy*2;
        if(!g.openAt(x,y)) continue;
        const u=g.velocityX(x,y)-b.vx+b.omega*ry,v=g.velocityY(x,y)-b.vy-b.omega*rx;
        const vn=Math.min(0,u*wx+v*wy);
        const traction=-(g.staticPressureAt(x,y)*.045+.045*vn*vn)*len/n;
        const tx=wx*traction,ty=wy*traction;
        fx+=tx;fy+=ty;torque+=rx*ty-ry*tx;
      }
    }
  }
  b.vx+=fx/b.mass;b.vy+=fy/b.mass;b.omega+=torque/b.inertia;
}
