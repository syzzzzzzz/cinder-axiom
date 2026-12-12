import type { GridWorld } from '../core/GridWorld';
import { AIR, SOLID, phase } from '../core/materials';
import type { BiomeId } from './Biomes';
import { brushes, ink } from './DungeonBackdrop';
import type { DungeonFixture } from './DungeonDecor';
import { FIXTURE_STYLES } from './BiomeFixtureStyles';

const voidSamples=[0,-7,7,-15,15];
/** Roof lamps use the existing raster as an anchor. The suspension is backdrop only. */
export function appendCanopyLamps(w:GridWorld,biome:BiomeId,fixtures:DungeonFixture[]){
  if(biome!=='FLOODED' && biome!=='CRYSTAL_HALL')return;
  const flooded=biome==='FLOODED',style=FIXTURE_STYLES[biome],b=brushes(w);
  const ceilings=flooded?[.17,.43,.65]:[.33,.5,.67];
  const at=(x:number,y:number)=>w.mat[y*w.width+x];
  for(const pin of ceilings){
    const center=Math.round(pin*w.width);
    let bx=0,by=0,roof=0,best=Infinity;
    for(let x=center-91;x<=center+91;x+=7){
      for(let top=58;top<=318;top++){
        if(phase[at(x,top)]!==SOLID||at(x,top+1)!==AIR)continue;
        const drop=18+(x%13),y=top+drop;
        let open=true;
        for(let j=top+1;j<=y+55;j+=4)if(at(x,j)!==AIR){open=false;break;}
        if(!open||voidSamples.some(dx=>at(x+dx,y)!==AIR||at(x+dx,y+13)!==AIR))continue;
        if(fixtures.some(a=>Math.hypot(a.x-x,a.y-y)<(a.kind==='canopy'?145:65)))continue;
        const score=Math.abs(x-center)*.56+Math.abs(y-(flooded?205:175));
        if(score<best){bx=x;by=y;roof=top;best=score;}
      }
    }
    if(!bx)continue;
    const housing=ink(style.housing),rim=ink(style.rim);
    for(let y=roof+1;y<by-4;y++){
      b.p(bx,y,housing);
      if(y%3===0)b.p(bx+1,y,rim);
    }
    b.rect(bx-3,by-4,7,2,rim);
    b.rect(bx-3,by+1,7,2,housing);
    fixtures.push({x:bx,y:by,anchorX:bx,anchorY:roof,material:at(bx,roof),phase:bx%360,
      biome,kind:'canopy'});
  }
}
