import type { BiomeId } from './Biomes';
import * as M from '../core/materials';
import { GrammarCanvas } from './GrammarCanvas';
import { carveFloodedCavern,carveFrozenCrystalline,carveCrystalSymmetry } from './BiomeRoughCarvers';

export function carveMinesArchitectural(g:GrammarCanvas) {
  const d=()=>Math.floor(g.rng()*4);
  const braces:{x:number;y:number;size:number;slope:number;rail:boolean}[]=[];
  let previous=-1;
  const gallery=(x:number,y:number,n:number,h:number)=>{
    g.room(x,y,n,h);
    for(let t=x+1;t<x+n-3;){
      let kind=Math.floor(g.rng()*4);if(kind===previous)kind=(kind+1)%4;previous=kind;
      const step=5+Math.floor(g.rng()*7),length=Math.min(step-1,x+n-t-1);
      // Broken lintels only span supported or collapsed bays. Cutbacks and clerestories
      // interrupt long, flat gallery ceilings without blocking the walking plane.
      if(kind===0){
        g.rect(t,y,length,1,'w');g.put(t,y+1,'w');
        if(length>5)g.put(t+length-1,y,'=');
      }else if(kind===1){
        g.rect(t,y-2,length,2,'.');g.put(t+length-1,y-1,'w');
      }else if(kind===2){
        g.rect(t,y+1,Math.min(3,length),1,'w');
        if(h>4)g.put(t+1,y+2,'w');
      }
      if(kind!==3)braces.push({x:t*16,y:(y+1)*16,size:(h-2)*11,slope:kind===0?1:-1,rail:kind===1});
      t+=step;
    }
  };
  g.backdropDetail=w=>{
    for(const a of braces){
      for(let t=0;t<a.size;t++){
        const y=a.y+t,x=a.x+Math.round(a.slope*t*0.67);
        for(let d=-2;d<=2;d++)w.bgColorRGBA[y*w.width+x+d]=d===-2?0xff416077:0xff293e51;
      }
      if(!a.rail)continue;
      for(let x=a.x;x<a.x+68;x++)for(let d=0;d<3;d++)
        w.bgColorRGBA[(a.y+a.size+4+d)*w.width+x]=d?0xff283447:0xff6a7378;
    }
  };
  gallery(4,7,52+d(),7);gallery(17,20,54+d(),7);gallery(6,31,43+d(),8);
  gallery(34,45,57-d(),8);gallery(64,30,26+d(),6);
  gallery(3,15,17+d(),3);gallery(58,9,33-d(),4);
  g.shaft(23+d(),10,24);g.shaft(38+d(),24,37);g.shaft(37+d(),36,50);
  g.shaft(66,25,34);g.shaft(80,34,50);g.shaft(16,11,17);
  // Return galleries form the other half of the mine's double-deck rail network.
  gallery(4,52,31,4);gallery(4,41,65,3);gallery(33,15,59,3);
  gallery(40,5,43,3);g.shaft(82,7,11,3);g.shaft(12,38,43,3);
  g.spawn={x:7,y:13};g.exit={x:85,y:52};g.secretMouth={x:69,y:26};
  g.rect(63,23,7,4,'.');g.rect(4,14,9,1,'#');
  g.landmark={x:15,y:7,width:41,height:20};
  // A suspended reservoir, carried by oak beams above the lower deck.
  g.rect(46,16,8,3,'~');g.rect(46,19,8,1,'#');g.rect(48,19,3,1,'b');
  g.rect(48,20,3,6,'.');
  g.put(23,26,'E');g.put(36,38,'E');g.put(68,35,'E');g.put(63,52,'E');
  g.put(20,26,'C');g.put(33,38,'K');g.put(67,52,'V');g.put(11,38,'L');
  g.rect(52,50,3,2,'o');g.put(57,52,'X');
}
export function carveCorrosiveDucts(g:GrammarCanvas) {
  const skew=Math.floor(g.rng()*4);
  // Central dogleg duct and its service returns. Gas bells have no open air connection at generation.
  g.room(4,9,36+skew,4);g.shaft(36+skew,10,26);
  g.room(15,23,48,4);g.shaft(16,24,40);g.room(11,38,68,4);
  g.shaft(73,39,53);g.room(65,50,27,4);
  g.room(7,17,12,3);g.shaft(15,17,25);
  g.spawn={x:7,y:12};g.exit={x:86,y:53};g.secretMouth={x:62,y:26};
  g.landmark={x:14,y:13,width:49,height:31};
  const chamber=(x:number,y:number,width:number,height:number)=>{
    g.rect(x-1,y-1,width+2,height+2,'#');g.room(x,y,width,height);
    g.rect(x+1,y+height-2,2,2,'a');g.rect(x+width-4,y+height-1,2,1,'t');
    g.rect(x+2,y+1,3,2,'z');
    // The window spans the full aperture; leave everything else in the shell sealed.
    const yy=y+height-3;
    g.rect(x-1,yy,1,2,'.');
    g.devices.push({kind:'vent',x:x*16-4,y:yy*16,width:4,height:32,dirX:1,
      chamber:{x:x*16,y:y*16,width:width*16,height:height*16}});
    g.rect(x-3,yy,2,2,'.');g.put(x+width-2,y+height-2,'E');
  };
  chamber(23+skew,15,8,5);chamber(42+skew,29,9,6);chamber(22+skew,44,8,7);
  // Dedicated vent branches meet only the outer lip, never the sealed sides.
  g.rect(16,17,6+skew,2,'.');g.rect(36,32,5+skew,2,'.');g.shaft(35,25,33,3);
  g.shaft(18,40,49,3);g.rect(18,48,3+skew,2,'.');
  g.put(27,26,'E');g.put(58,41,'E');g.put(84,53,'E');g.put(52,41,'C');
  g.put(25,12,'V');g.put(70,53,'K');g.put(12,41,'L');
  // Scalloped corrosion pocks eat into duct vaults without puncturing the gas bells.
  g.detail=w=>{
    for(let y=8;y<55;y++)for(let x=3;x<95;x++){
      if(g.tiles[y][x]!=='.'||g.tiles[y-1][x]!=='#'||g.tiles[y-2][x]!=='#')continue;
      if(g.devices.some(d=>d.kind==='vent' && x*16>d.chamber.x-45 && x*16<d.chamber.x+d.chamber.width+30
        && y*16>d.chamber.y-35 && y*16<d.chamber.y+d.chamber.height+45))continue;
      const r=4+((x*5+y*9)%6);
      for(let i=0;i<r*2;i++){
        const depth=Math.max(0,Math.floor(Math.sqrt(Math.max(0,r*r-(i-r)**2))*0.9));
        for(let j=1;j<=depth;j++)w.set(x*16+i,y*16-j,M.AIR);
      }
    }
  };
}
export function carveFoundryMegastructure(g:GrammarCanvas) {
  const sx=3+Math.floor(g.rng()*3),span=53+Math.floor(g.rng()*4);
  g.room(sx,6,span,45);g.landmark={x:sx,y:6,width:span,height:45};
  const stack=sx+span-1;
  g.room(stack,13,29,4);g.room(stack,34,34,5);g.room(stack-5,47,37,7);
  g.shaft(stack+22,15,37);g.shaft(stack+19,37,52);
  g.spawn={x:sx+11,y:10};g.rect(sx+7,11,10,1,'#');
  g.exit={x:stack+28,y:53};g.secretMouth={x:stack+25,y:16};
  g.rect(stack+22,13,5,4,'.');
  // Three staggered steel walkways pass through a single convection volume rather than room boxes.
  for(let floor=0;floor<3;floor++){
    const yy=16+floor*12, start=sx+(floor%2?13:3);
    g.rect(start,yy,span-15,1,'m');g.rect(start+1,yy+1,2,1,'m');
    g.rect(start+span-19,yy+1,2,1,'m');
  }
  g.rect(sx+1,5,4,9,'m');g.rect(sx+2,5,2,8,'l');
  g.rect(sx+span-16,16,20,1,'m');
  g.rect(sx+14,46,21,5,'l');g.rect(sx+20,45,8,1,'l');
  // Sloped refractory walls funnel molten slag into the central crucible. Cooling fins
  // step out from the vertical flues, leaving the high middle volume completely open.
  for(let q=0;q<12;q++){
    g.rect(sx+q,43+Math.floor(q/2),1,8-Math.floor(q/2),'m');
    g.rect(sx+span-1-q,42+Math.floor(q/2),1,7-Math.floor(q/2),'m');
  }
  for(let q=0;q<8;q++){
    g.rect(sx+span-1-q,7,1,8-q,'m');
    g.rect(sx+q,19,1,8-q,'m');
  }
  const bridgeX=stack-7;
  g.rect(bridgeX,26,1,15,'.');
  g.detail=w=>{
    for(let y=26*16;y<41*16;y++)for(let x=bridgeX*16;x<bridgeX*16+7;x++)w.set(x,y,M.METAL);
    const bx=bridgeX*16+7,by=38*16+6;
    // Thermite charge and powder locker share the hot side of the seven-pixel heat exchanger.
    for(let j=0;j<7;j++)for(let i=0;i<9;i++)w.set(bx+i,by+j,M.THERMITE);
    for(let i=0;i<20;i++)w.set(bx+i,by+7,M.METAL);
  };
  g.rect(bridgeX-4,37,4,2,'l');g.put(bridgeX+1,38,'X');g.put(bridgeX+2,38,'h');
  g.put(sx+15,15,'E');g.put(sx+34,27,'E');g.put(stack+12,53,'E');
  g.put(sx+21,13,'C');g.put(stack+12,37,'V');g.put(stack+15,52,'K');g.put(sx+40,50,'L');
}
export const BIOME_CARVERS:Record<BiomeId,(g:GrammarCanvas)=>void>={
  MINES:carveMinesArchitectural,FLOODED:carveFloodedCavern,CORROSIVE:carveCorrosiveDucts,
  FOUNDRY:carveFoundryMegastructure,FROZEN_VAULT:carveFrozenCrystalline,CRYSTAL_HALL:carveCrystalSymmetry,
};
