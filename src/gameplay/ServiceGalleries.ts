import type { BiomeId } from './Biomes';
import type { GrammarCanvas } from './GrammarCanvas';
/** Break long auxiliary spans at irregular intervals. One succession may contain a sump bay,
 * a collapsed ceiling and a half-level loading niche, but not three adjacent copies of any of them. */
export function varyServiceGalleries(g:GrammarCanvas,id:BiomeId,protectedTile:(x:number,y:number)=>boolean){
  if(!['CORROSIVE','FOUNDRY','MINES'].includes(id))return;
  let previous=-1;
  for(const r of g.rooms){
    if(r.width<=14||r.height>10)continue;
    let x=r.x+7+Math.floor(g.rng()*5);
    while(x<r.x+r.width-2){
      const width=Math.min(6,r.x+r.width-x),roll=Math.floor(g.rng()*3);
      const kind=roll===previous?(roll+1)%3:roll;
      previous=kind;
      for(let col=0;col<width;col++){
        const xx=x+col,profile=col===0||col+1===width?1:2;
        const base=kind===2?r.y+r.height:r.y-profile;
        for(let y=base;y<(kind===2?base+profile:r.y);y++){
          if(y<3||y>=57||protectedTile(xx,y)||g.tiles[y][xx]!=='#')continue;
          g.put(xx,y,'.');
        }
        if(kind===1&&col>0&&col+1<width&&!protectedTile(xx,r.y+r.height-1)){
          const p=g.tiles[r.y+r.height-1][xx];
          if(p==='.')g.put(xx,r.y+r.height-1,id==='FOUNDRY'?'m':'#');
        }
      }
      x+=8+Math.floor(g.rng()*7);
    }
  }
}
/** An undercut lintel becomes a physical four-pixel breakaway seam; never claim water clearance
 * under a decorative painted board. Skip a placement rather than cutting a device or the critical route. */
export function wearLandmarkJoints(g:GrammarCanvas,id:BiomeId,locked:Uint8Array,route:{x:number;y:number}[]){
  const r=g.landmark,nearRoute=(x:number,y:number)=>route.some(p=>Math.abs(x-p.x)<2&&Math.abs(y-p.y)<2);
  const joints:{x:number;y:number;cost:number}[]=[];
  for(let y=r.y+2;y<Math.min(50,r.y+r.height-5);y++)for(let x=r.x+2;x<r.x+r.width-3;x++){
    if(!'wmicp#'.includes(g.tiles[y][x])||g.tiles[y][x+1]!==g.tiles[y][x])continue;
    let ok=true;
    for(let i=x;i<x+2&&ok;i++)for(let j=y;j<=y+5;j++){
      if(locked[j*100+i]===2||nearRoute(i,j)||j>y&&g.tiles[j][i]!=='.'){ok=false;break;}
    }
    if(ok)joints.push({x,y,cost:Math.abs(x-r.x-r.width*0.3)+Math.abs(y-r.y-r.height*0.4)});
  }
  const seam=joints.sort((a,b)=>a.cost-b.cost)[0];
  if(!seam)return;
  g.rect(seam.x,seam.y,2,1,'b');
  if(id==='CRYSTAL_HALL')g.rect(98-seam.x,seam.y,2,1,'b');
}
