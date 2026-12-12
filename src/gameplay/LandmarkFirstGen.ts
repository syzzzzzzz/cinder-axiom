import type { BiomeId } from './Biomes';
import { GrammarCanvas, type TileRect } from './GrammarCanvas';
import { BIOME_CARVERS } from './BiomeCarvers';
import { shapeRegionalRock } from './MapPacing';
import { routeLandmark,tieGasReturns } from './LandmarkRoute';
import { varyServiceGalleries,wearLandmarkJoints } from './ServiceGalleries';

const frames: Record<BiomeId, [number,number,number,number]> = {
  MINES:[42,31,52,24], FLOODED:[26,31,45,26], CORROSIVE:[46,30,46,26],
  FOUNDRY:[13,19,40,30], FROZEN_VAULT:[30,24,44,29], CRYSTAL_HALL:[27,25,46,26],
};
export const landmarkTitles:Record<BiomeId,string>={
  MINES:'坍塌的木构竖井卷扬塔', FLOODED:'倾覆的水轮水坝与淹没闸室', CORROSIVE:'爆裂的中央巨型反应釜与排风烟囱',
  FOUNDRY:'悬吊炼金熔炉核心与倾泻钢水溜槽', FROZEN_VAULT:'断裂的巨型冰川拱桥与冰封巨像残骸',
  CRYSTAL_HALL:'三层阶梯棱镜尖塔祭坛',
};
const near=(v:number,a:number,r:number)=>Math.abs(v-a)<r;
const between=(v:number,a:number,b:number)=>v>=a&&v<=b;

// Coordinates are normalized to the reserved architect's elevation. Gaps are real walkable
// space, chords and ribs are terrain (not silhouettes painted on a billboard).
function gallery(id:BiomeId,x:number,y:number):string {
  const a=Math.abs(x);
  if(id==='MINES'){
    const tower=x+0.18+0.24*y;
    const foot=0.13+0.27*y;
    if(near(Math.abs(tower),foot,0.055)&&y>0.07||
      Math.abs(tower)<foot&&near(y%0.29,0.10,0.035)||
      y>0.10&&Math.abs(tower)<foot&&near(tower,foot*Math.sin(14*y),0.043))return 'w';
    if(near(y,0.10,0.044)&&between(x,-0.49,0.53))return 'w';
    if(near(x,0.41,0.027)&&between(y,0.12,0.49))return 'm';
    if(between(y,0.48,0.66)&&near(x,0.42,0.15-(y-0.48)*0.30))return 'm';
    if(y>0.93-0.26*Math.max(0,-x)&&y>0.77+0.08*Math.sin(14*x))return '#';
    if(y>0.87&&between(x,0.41,0.72))return 'o';
  }else if(id==='FLOODED'){
    const dx=(x+0.18)/0.50,dy=(y-0.45)/0.39,r=Math.hypot(dx,dy),ang=Math.atan2(dy,dx);
    if(r<1.06&&!(dx>0.32&&dy< -0.25)){
      if(r>0.82||r<0.19||Math.abs(Math.sin(4*ang+0.33))*r<0.105)return r<0.19?'m':'w';
      if(r>0.65 && Math.cos(8*ang-0.57)>0.6)return 'w';
    }
    const step=0.88-Math.floor((x-0.28)*5)*0.12;
    if(x>0.30&&y>step&&!(x>0.58&&x<0.77&&y>0.78&&y<0.91))return '#';
    if(y>0.90+0.06*Math.cos(7*x))return '#';
    if(y>0.79&&x<0.18)return '~';
  }else if(id==='CORROSIVE'){
    const dx=(x+0.19+(y-0.48)*0.45)/0.57,dy=(y-0.48)/0.40;
    const r=dx*dx+dy*dy;
    if(r<1.02&&!(dx>0.41&&dy>0.05&&dy<0.58)){
      if(r>0.66||near(dy,-0.15,0.08)||near(dx,-0.08,0.08))return 'm';
    }
    if(between(y,0.05,0.76)&&near(Math.abs(x-0.70),0.12,0.05))return 'm';
    if(x>0.50&&near(y,0.10,0.065))return 'm';
    if(x>0.02&&near(y,0.58+0.20*x,0.047))return 'm';
    if(y>0.92-0.04*Math.sin(12*x))return '#';
    if(y>0.83&&between(x,0.15,0.61))return 'a';
  }else if(id==='FOUNDRY'){
    const width=0.45-Math.max(0,y-0.44)*0.98;
    if(y>0.23&&y<0.72&&a<width){
      if(a>width-0.12||near(y,0.30,0.06)||near(y,0.60,0.06))return 'm';
      if(a<0.18&&y>0.44)return 'l';
    }
    if(y<0.29&&near(a,0.19+0.49*(0.29-y),0.047)||y<0.085&&a<0.91)return 'm';
    if(x>0.05&&near(y,0.71+0.17*x,0.037)||x<0.02&&near(y,0.86-0.08*x,0.04))return 'm';
    if(y>0.95-0.12*a)return '#';
  }else if(id==='FROZEN_VAULT'){
    if((x< -0.03||x>0.18)&&near(y,0.46-0.22*x+(x<0?0.13:0),0.072))return 'i';
    const arch=0.64+0.52*(x-0.10)**2;
    if((x< -0.12||x>0.24)&&y<arch+0.15&&y>arch)return 'i';
    if(near(x,0.54+0.15*y,0.03+0.08*y)&&y>0.08||
      near(x,-0.70+0.20*y,0.045+0.075*y)&&y>0.18)return 'i';
    if(Math.abs((x+0.28)/0.13)+Math.abs((y-0.76)/0.15)<1||
       near(y,0.89+0.12*x,0.056)&&between(x,-0.36,0.32))return 'c';
    if(y>0.96-0.12*a)return 'i';
    if(y>0.91&&a<0.31)return 'n';
  }else{
    if(y>0.972&&between(a,0.40,0.68))return '~';
    for(let t=0;t<3;t++){
      const half=0.92-t*0.22,base=0.93-t*0.22;
      if(a<half&&near(y,base,0.042))return 'c';
      const col=Math.abs(a-half*0.72);
      if(y<base&&y>base-0.21&&col<0.055+0.15*Math.abs(y-base))return 'p';
      if(a<half&&y>base-0.20&&y<base-0.13-0.04*Math.cos(a*15))return '#';
    }
    if(y>0.02&&y<0.58&&a<0.018+0.24*y)return 'p';
    if(near(a,0.72,0.05)&&between(y,0.29,0.62))return 'c';
    if(y>0.972&&between(a,0.40,0.68))return '~';
  }
  return '.';
}
function deviceFrame(g:GrammarCanvas,biome:BiomeId,x:number,y:number){
  if(biome==='FOUNDRY'&&between(x,48,59)&&between(y,35,40))return true;
  if(biome==='CRYSTAL_HALL'&&between(x,26,73)&&between(y,36,40))return true;
  for(const d of g.devices){
    if(d.kind==='vent'){
      const c=d.chamber;
      if(between(x,c.x/16-4,c.x/16+c.width/16+1)&&between(y,c.y/16-2,c.y/16+c.height/16+1))return true;
    }
    if(d.kind==='drain'&&between(x,d.x/16-5,d.x/16+6)&&between(y,d.y/16-5,d.y/16+7))return true;
  }
  return false;
}
export function planLandmarkFirst(g:GrammarCanvas,biome:BiomeId){
  const [x,y,width,height]=frames[biome],r:TileRect={x,y,width,height};
  // Pass 1 owns the live grid. Reserve and build the landmark before any rooms exist.
  g.landmark=r;
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    g.put(x+i,y+j,gallery(biome,(2*i+1)/width-1,(j+0.5)/height));
  }
  // Plan the service network separately; write only its exterior and the machinery easements
  // (sealed gas bells, real spillways or the working prism aisle). Ordinary rooms have no write
  // access to the reserved silhouette. The service walk subsequently targets the built landmark.
  const branches=new GrammarCanvas('',g.rng);
  BIOME_CARVERS[biome](branches);
  varyServiceGalleries(branches,biome,(x,y)=>deviceFrame(branches,biome,x,y));
  g.spawn=branches.spawn;g.exit=branches.exit;g.secretMouth=branches.secretMouth;
  g.detail=branches.detail;g.backdropDetail=branches.backdropDetail;
  g.devices.push(...branches.devices);g.rooms.push(...branches.rooms);
  const locked=new Uint8Array(6000);
  for(let j=3;j<57;j++)for(let i=2;i<98;i++){
    const k=j*100+i,device=deviceFrame(g,biome,i,j);
    const reserved=i>=x&&i<x+width&&j>=y&&j<y+height;
    if(!reserved||device)g.put(i,j,branches.tiles[j][i]);
    if(device){locked[k]=2;continue;}
    if(reserved)locked[k]=1;
    if(g.tiles[j][i]==='b')for(let yy=j-5;yy<j+7;yy++)for(let xx=i-1;xx<i+2;xx++)
      if(yy>=3&&yy<57)locked[yy*100+xx]=1;
  }
  // Deferred pixel erosion callbacks must see the composed cells, not an obsolete branch draft.
  for(let j=0;j<60;j++)branches.tiles[j]=g.tiles[j];
  g.rooms.push(r);
  const route=routeLandmark(g,biome,locked);
  shapeRegionalRock(g,biome,route,locked);
  if(biome==='CRYSTAL_HALL'){
    // Mirrored reflecting pools sit in the sacristies, beyond the active optical aisle.
    for(const x0 of [29,67])g.rect(x0,43,4,2,'~');
  }
  if(biome==='CORROSIVE')tieGasReturns(g,locked,route);
  wearLandmarkJoints(g,biome,locked,route);
  return route;
}
