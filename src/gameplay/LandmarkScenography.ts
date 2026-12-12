import type { GridWorld } from '../core/GridWorld';
import { AIR } from '../core/materials';
import type { BiomeId } from './Biomes';
import { brushes, ink, type Rect } from './DungeonBackdrop';
import { FIXTURE_STYLES } from './BiomeFixtureStyles';

const lights = {
  MINES: [[-.58,.21], [.50,.52], [-.35,.77]],
  FLOODED: [[-.61,.39], [.23,.66], [.78,.54]],
  CORROSIVE: [[-.66,.66], [.35,.49], [.68,.31]],
  FOUNDRY: [[-.51,.38], [.45,.38], [.19,.75]],
  FROZEN_VAULT: [[-.56,.48], [.35,.72], [.59,.24]],
  CRYSTAL_HALL: [[-.48,.38], [.48,.38], [0,.13]],
} satisfies Record<BiomeId, number[][]>;
const lightColor: Record<BiomeId, number> = {
  MINES:0x00122c60, FLOODED:0x0031320d, CORROSIVE:0x00194026,
  FOUNDRY:0x000d3673, FROZEN_VAULT:0x00472916, CRYSTAL_HALL:0x004f2647,
};

/** One-off background machinery and in-world focal light at the real terrain landmark. */
export function decorateLandmark(w: GridWorld, r: Rect, id: BiomeId) {
  const b=brushes(w);
  const X=(s:number)=>Math.round(r.x+r.width*(s+1)*.5),Y=(s:number)=>Math.round(r.y+r.height*s);
  const line=(x:number,y:number,a:number,c:number,color:number)=>b.line(X(x),Y(y),X(a),Y(c),color);
  const rect=(x:number,y:number,a:number,c:number,color:number)=>b.rect(X(x),Y(y),X(a)-X(x),Y(c)-Y(y),color);
  const loop=(cx:number,cy:number,rx:number,ry:number,color:number)=>{
    for(let i=0;i<48;i++){
      const a=i*Math.PI/24,z=(i+1)*Math.PI/24;
      line(cx+rx*Math.cos(a),cy+ry*Math.sin(a),cx+rx*Math.cos(z),cy+ry*Math.sin(z),color);
    }
  };
  if(id==='MINES'){
    // Broken tracks lead the eye to the main edge of the hoist.
    const rail=ink([116,81,56]),dark=ink([62,48,44]);
    for(let row=0;row<2;row++){
      const y=.67+row*.022;
      line(-.98,y,.11,y+.13,rail);line(.11,y+.13,.72,y+.18,dark);
    }
    for(let x=-.96;x<.73;x+=.073+(x<0?.01:.03)){
      const y=.67+(x+.98)*.114;
      line(x,y-.012,x-.013,y+.035,dark);
    }
    for(const [dx,l] of [[-.48,.37],[.41,.50]]){
      line(dx,.08,dx+.08,l,dark);line(dx+.011,.08,dx+.09,l,rail);
    }
  }else if(id==='FLOODED'){
    const rim=ink([55,82,92]),rust=ink([90,79,63]);
    loop(-.18,.45,.48,.34,rim);loop(-.18,.45,.37,.26,rim);
    for(let t=0;t<6;t++){
      const a=t*Math.PI/3+.25;
      line(-.18,.45,-.18+.43*Math.cos(a),.45+.32*Math.sin(a),rust);
    }
    for(let y=.59;y<.89;y+=.086){
      line(.26,y,.77,y,rim);line(.77,y,.77,y+.025,rust);
    }
  }else if(id==='CORROSIVE'){
    const weld=ink([67,87,74]),rim=ink([90,107,67]);
    loop(-.28,.47,.46,.35,weld);loop(-.31,.47,.36,.28,rim);
    line(.33,.29,.64,.29,weld);line(.64,.29,.64,.11,rim);line(.64,.11,.96,.11,weld);
    line(.33,.32,.70,.32,rim);line(.70,.32,.70,.14,weld);line(.70,.14,.96,.14,rim);
    for(let x=.35;x<.7;x+=.08)line(x,.28,x,.33,rim);
  }else if(id==='FOUNDRY'){
    const rib=ink([102,76,60]),clink=ink([58,53,55]);
    for(const side of [-1,1]){
      line(.08*side,.09,.83*side,.32,rib);line(.09*side,.13,.83*side,.37,rib);
      line(.83*side,.32,.83*side,.69,clink);
      for(let t=0;t<5;t++){
        const x=side*(.13+t*.12);
        rect(x-.02,.43,x+.023,.64,clink);
        line(x,.45,x,.62,ink([99+t*6,59,49]));
      }
    }
  }else if(id==='FROZEN_VAULT'){
    const shade=ink([63,100,125]),edge=ink([99,147,171]);
    for(const [x,y,width] of [[-.59,.78,.09],[.28,.65,.08],[.57,.82,.14]]){
      line(x,y-.35,x-width,y-.06,edge);line(x,y-.35,x+width,y,shade);
      line(x-width,y-.06,x+width,y,shade);line(x,y-.35,x-.017,y-.034,edge);
    }
  }else{
    const edge=ink([111,89,141]),shade=ink([65,48,98]);
    for(let i=0;i<3;i++){
      const cx=.61-i*.28, cy=.78-i*.24, rr=.105-i*.018;
      for(const side of [-1,1]){
        const x=cx*side;
        line(x,cy-.14,x+rr,cy,edge);line(x+rr,cy,x,cy+.14,shade);
        line(x,cy+.14,x-rr,cy,shade);line(x-rr,cy,x,cy-.14,edge);
      }
    }
    line(-.84,.83,0,.18,shade);line(0,.18,.84,.83,shade);
  }
  for(const [u,v] of lights[id]){
    const x=X(u),y=Y(v);
    for(let delta=0;delta<=24;delta+=4){
      const i=(y+delta)*w.width+x;
      if(w.mat[i]!==AIR || w.lightMetaRGBA[i]!==0)continue;
      for(let j=0;j<4;j++)if(w.mat[i+j]===AIR && !w.lightMetaRGBA[i+j]){
        w.lightMetaRGBA[i+j]=lightColor[id];
        b.p(x+j,y+delta,ink(FIXTURE_STYLES[id].rim));
      }
      break;
    }
  }
}
