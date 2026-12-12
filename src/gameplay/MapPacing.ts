import type { BiomeId } from './Biomes';
import type { GrammarCanvas,TilePoint,TileRect } from './GrammarCanvas';
import type { GridWorld } from '../core/GridWorld';
import { AIR, SPARK, SOLID, phase } from '../core/materials';

export type Pacing = {global:number;entrance:number;middle:number;climax:number;
  landmarkArea:number;landmarkSolidity:number;sealedCount:number};
const inBox=(r:TileRect,x:number,y:number)=>
  x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height;

export function progressBands(path:readonly TilePoint[],mirror=false){
  const bands=new Uint8Array(6000);
  for(let y=3;y<57;y++)for(let x=2;x<98;x++){
    let best=Infinity,along=0;
    for(let k=0;k<path.length;k++){
      const p=path[k],dx=Math.abs(x-p.x),d=(mirror?Math.min(dx,Math.abs(x-99+p.x)):dx)**2+(y-p.y)**2;
      if(d<best){best=d;along=k/(path.length-1);}
    }
    bands[y*100+x]=along<0.25?0:along<0.7?1:2;
  }
  return bands;
}
const solidTile=(s:string)=>'#wmicp'.includes(s)?1:s==='='||s==='b'?0.25:0;
function contour(id:BiomeId,x:number,y:number){
  if(id==='MINES'){
    // Mine headings are blasted in rectilinear courses. Stagger the bays and vary roof heights;
    // do not grow isotropic circular caves out of a timber gallery.
    const course=Math.floor(y/3),bay=Math.floor((x+(course%3)*3)/8);
    return Math.sin(course*6.4+bay*1.7)*2.7+Math.cos(course*3.1+bay*2.2);
  }
  if(id==='FLOODED')return Math.cos(x/3+0.9*Math.sin(y/6))+Math.sin(x/7+y/13);
  if(id==='CORROSIVE')return Math.cos(x/5+Math.floor(y/4))+Math.sin(y/4)*1.25;
  if(id==='FOUNDRY')return Math.cos(x/7)+Math.sin(y/6+0.31*x/7);
  if(id==='FROZEN_VAULT')return Math.cos((x-y)/4)+Math.sin((x+y)/6);
  return Math.cos((x-49.5)/5)+Math.sin(y/3)*1.3;
}
export function shapeRegionalRock(g:GrammarCanvas,id:BiomeId,route:TilePoint[],lock:Uint8Array){
  const sym=id==='CRYSTAL_HALL',r=g.landmark,bands=progressBands(route,sym);
  const desired=[0.433,0.556,0.378];
  for(let b=0;b<3;b++){
    let total=0,mass=0;
    for(let y=3;y<57;y++)for(let x=2;x<98;x++)if(bands[y*100+x]===b){
      total++;mass+=solidTile(g.tiles[y][x]);
    }
    const target=total*desired[b],dig=mass>target;
    const options:{x:number;y:number;score:number}[]=[];
    const can=(x:number,y:number)=>{
      const i=y*100+x,k=g.tiles[y][x];
      if(lock[i]||bands[i]!==b||inBox(r,x,y))return false;
      const m=g.secretMouth;
      if(Math.abs(y-m.y)<6&&x>=m.x-2&&x<m.x+11)return false;
      if(Math.abs(x-g.spawn.x)<4&&Math.abs(y-g.spawn.y)<3)return false;
      return dig?k==='#':k==='.';
    };
    for(let y=3;y<57;y++)for(let x=2;x<(sym?50:98);x++){
      if(!can(x,y)||sym&&!can(99-x,y))continue;
      let d=10;
      for(let j=-6;j<=6;j++)for(let i=-6;i<=6;i++){
        const k=g.tiles[y+j]?.[x+i];
        if(k!==undefined&&!!solidTile(k)!==dig)d=Math.min(d,Math.hypot(i,j));
      }
      // Grow shelves from walls, or cut vaults adjacent to openings, retaining large coherent forms.
      const v=contour(id,x,y);
      options.push({x,y,score:(id==='MINES'?0.12:0.48)*d+(dig?v:-v)});
    }
    options.sort((u,v)=>u.score-v.score);
    for(const {x,y} of options){
      if(Math.abs(mass-target)<1||(dig?mass<=target:mass>=target))break;
      const k=dig?'.':id==='FROZEN_VAULT'?'i':'#';
      g.put(x,y,k);mass+=dig?-1:1;
      if(sym){g.put(99-x,y,k);mass+=dig?-1:1;}
    }
  }
}
/** Measure every interior material pixel, after reservoirs, bevels, decor and actor stamping. */
export function measurePacing(world:GridWorld,path:readonly TilePoint[],landmark:TileRect,
  mirror:boolean,sealed:boolean):Pacing{
  const b=progressBands(path,mirror),sum=[0,0,0],n=[0,0,0];
  let inside=0,filled=0;
  for(let y=48;y<world.height-48;y++)for(let x=32;x<world.width-32;x++){
    const m=world.mat[y*world.width+x],s=+(m!==AIR&&m!==SPARK&&phase[m]===SOLID);
    const band=b[(y>>4)*100+(x>>4)];sum[band]+=s;n[band]++;
    if(inBox(landmark,x,y)){inside++;filled+=s;}
  }
  const total=n[0]+n[1]+n[2];
  return {global:(sum[0]+sum[1]+sum[2])/total,entrance:sum[0]/n[0],middle:sum[1]/n[1],climax:sum[2]/n[2],
    landmarkArea:inside/total,landmarkSolidity:filled/inside,sealedCount:+sealed};
}
export function passesPacing(p:Pacing){
  const inRange=(v:number,lo:number,hi:number)=>v>=lo&&v<=hi;
  return inRange(p.global,0.38,0.62)&&inRange(p.entrance,0.36,0.50)&&inRange(p.middle,0.48,0.64)&&
    inRange(p.climax,0.30,0.46)&&p.middle>p.entrance&&inRange(p.landmarkArea,0.20,0.28)&&
    inRange(p.landmarkSolidity,0.22,0.42)&&p.sealedCount>=1;
}
