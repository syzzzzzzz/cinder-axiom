import type { GridWorld } from '../core/GridWorld';
import { CRYSTAL, GUNPOWDER, ICE, METAL } from '../core/materials';
import type { OpticalBeam } from '../render/OpticalDose';
import type { LightField } from '../render/LightField';

export function opticalBenchBeam(w:number,h:number,ox=0,oy=0):OpticalBeam {
  return {x:Math.floor(w*.35)-60-ox,y:Math.floor(h*.50)+.5-oy,dx:1,dy:0,aperture:19,power:7};
}
export function seedOpticalShowcase(w:GridWorld) {
  const cx=Math.floor(w.width*.35),cy=Math.floor(w.height*.5);
  for(let y=0;y<w.height;y++)for(let x=0;x<w.width;x++){
    const dx=x-cx,dy=y-cy;
    const arch=Math.abs(Math.hypot((x%96)-48,(y%108)-54)-43)<1.6;
    const v=13+(arch?12:0)+(y%16===0||((x+(y>>4)*13)%32===0)?4:0);
    w.bgColorRGBA[y*w.width+x]=(0xff000000|((v+17)<<16)|((v+8)<<8)|v)>>>0;
    if((Math.abs(dx)+22)**2+dy*dy<32*32)w.set(x,y,CRYSTAL);
    if(dx>=24&&dx<=50&&dy===5)w.set(x,y,METAL);
    if(dx>=29&&dx<=36&&dy>=-4&&dy<5)w.set(x,y,GUNPOWDER);
    if(dx>=66&&dx<=75&&Math.abs(dy)<24)w.set(x,y,ICE);
    if(dx>=-67&&dx<=-62&&Math.abs(dy)<=21)w.set(x,y,METAL);
  }
}
export function lightOpticalShowcase(field:LightField) {
  const beam=opticalBenchBeam(field.width,field.height);
  field.point(beam.x-2,beam.y,252,157,56,23);
  for(let j=-19;j<=19;j++)field.emit(beam.x-1,beam.y+j,239,149,63);
}
