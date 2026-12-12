import { AIR, STONE, WATER } from '../core/materials';
import type { GridWorld } from '../core/GridWorld';

export type Spillway={x:number;y:number;outletX:number;outletY:number};
const hard=(m:number)=>m===STONE;
/** Find a short path through the limestone lip to an actual free fall; never cut metal or a puzzle sluice. */
export function carveKarstLip(w:GridWorld,left:number,right:number,level:number):Spillway|undefined{
  for(const side of [-1,1]){
    let inner=side<0?left:right;
    while(inner>=left && inner<=right && w.mat[level*w.width+inner]!==WATER)inner-=side;
    if(inner<left||inner>right)continue;
    for(let n=3;n<=48;n++){
      const x=inner+side*n,y=level+Math.floor(n/8),a=y*w.width+x;
      if(x<=32||x>=w.width-32)break;
      const value=w.mat[a],roof=w.mat[a-w.width];
      if(value!==AIR && value!==WATER && !hard(value))break;
      if(roof!==AIR && roof!==WATER && !hard(roof))break;
      if(value!==AIR)continue;
      let drop=0;
      while(drop<16 && w.mat[a+(drop+1)*w.width]===AIR)drop++;
      if(drop<12)continue;
      for(let step=1;step<=n;step++){
        const sx=inner+side*step,sy=level+Math.floor(step/8);
        for(let dy=-1;dy<=0;dy++)if(hard(w.mat[(sy+dy)*w.width+sx]))w.set(sx,sy+dy,AIR);
      }
      return {x:inner,y:level-1,outletX:x,outletY:y};
    }
  }
}
/** A shore spring charges the notch while gravity takes its runoff into the actual lower cavern. */
export function primeKarstLip(w:GridWorld,p:Spillway,ticks:number){
  const dir=Math.sign(p.outletX-p.x),bottom=Math.min(w.height-49,p.outletY+ticks);
  const ew=w.width;
  let charge=0,swaps=0;
  for(let t=0;t<ticks;t++){
    if(w.mat[p.y*ew+p.x]===AIR){w.set(p.x,p.y,WATER);charge++;}
    for(let y=bottom;y>=p.y;y--){
      for(let x=p.outletX+dir;x!==(p.x-dir);x-=dir){
        const a=y*ew+x;
        if(w.mat[a]!==WATER)continue;
        if(w.mat[a+ew]===AIR){w.swap(a,a+ew);swaps++;}
        else if(w.mat[a+dir]===AIR){
          const next=w.mat[a+ew+dir]===AIR?a+ew+dir:a+dir;
          w.swap(a,next);swaps++;
        }
      }
    }
  }
  return {charge,swaps};
}

// Find existing open ledges; never cut a new channel through a puzzle reservoir or its gate.
export function hangKarstCurtains(w:GridWorld,seed:number){
  const sites:{x:number;y:number}[]=[];
  for(let band=0;band<3;band++){
    let best=-1,lipX=0,lipY=0,side=1,fall=0;
    const left=Math.floor(w.width*(.08+.26*band)),right=left+Math.floor(w.width*.24);
    for(let y=95;y<w.height*.43;y+=1)for(let x=left;x<right;x++){
      const a=y*w.width+x;
      if(w.mat[a]!==AIR || w.mat[a+w.width]!==STONE)continue;
      for(const d of [-1,1]){
        if(w.mat[a-d]!==AIR || w.mat[a-d+w.width]!==STONE || w.mat[a+d]!==AIR)continue;
        let h=1;
        while(h<108 && w.mat[a+d+h*w.width]===AIR && w.mat[a+2*d+h*w.width]===AIR)h++;
        if(h<32)continue;
        const score=h+12*Math.sin(x*.07+y*.11+seed);
        if(score>best){best=score;lipX=x;lipY=y;side=d;fall=h;}
      }
    }
    // A closed dam must not be pierced: use the intact overhanging rim as a roof-fed cascade instead.
    if(best<0){
      for(let y=65;y<w.height*.50;y++)for(let x=left;x<right;x++){
        const a=y*w.width+x;
        if(w.mat[a]!==AIR || w.mat[a-w.width]!==STONE)continue;
        let h=0;
        while(h<96 && w.mat[a+h*w.width]===AIR && w.mat[a+1+h*w.width]===AIR)h++;
        if(h<28)continue;
        const score=h+8*Math.sin(x*.08+y*.11+seed);
        if(score>best){best=score;lipX=x;lipY=y;fall=h;side=0;}
      }
    }
    if(best<0)continue;
    for(let i=0;i<2;i++)w.set(lipX-i*side,lipY,WATER);
    const x=lipX+side;
    for(let j=0;j<fall;j++){
      w.set(x,lipY+j,WATER);
      if(j>1 && (j+band)%15<8)w.set(x+(side||1),lipY+j,WATER);
    }
    sites.push({x:lipX,y:lipY});
  }
  return sites;
}
