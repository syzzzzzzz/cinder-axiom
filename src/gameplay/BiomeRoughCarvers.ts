import type { GrammarCanvas } from './GrammarCanvas';
import { AIR, ICE, STONE } from '../core/materials';
import type { GridWorld } from '../core/GridWorld';

const W = 100, H = 60;
const clamp = (n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
const roll = (g:GrammarCanvas,a:number,b:number)=>Math.floor(g.rng()*(b-a+1))+a;
function oval(g:GrammarCanvas,x:number,y:number,rx:number,ry:number) {
  for(let j=Math.max(3,y-ry);j<=Math.min(56,y+ry);j++) {
    const dx=Math.floor(rx*Math.sqrt(Math.max(0,1-((j-y)/ry)**2)));
    g.rect(x-dx,j,dx*2+1,1,'.');
  }
}
function shelf(g:GrammarCanvas,x:number,y:number,width:number) {
  g.rect(x,y-3,width,3,'.'); g.rect(x,y,width,1,'#');
}
function softenCave(g:GrammarCanvas) {
  let walls=Uint8Array.from(g.tiles.flat(),s=>s==='#'?1:0), dst=new Uint8Array(W*H);
  for(let pass=0;pass<2;pass++) {
    dst.set(walls);
    for(let y=3;y<57;y++) for(let x=2;x<98;x++) {
      const i=y*W+x;
      let neighbors=0;
      for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) neighbors+=walls[i+dy*W+dx];
      dst[i]=+(neighbors>=5);
    }
    const tmp=walls;walls=dst;dst=tmp;
  }
  for(let y=3;y<57;y++) for(let x=2;x<98;x++) g.tiles[y][x]=walls[y*W+x]?'#':'.';
}
type Cut = {x:number;y:number;sx:number;sy:number;ice:boolean};
function roundedPixels(g:GrammarCanvas,ice:boolean) {
  const cuts:Cut[]=[];
  for(let y=4;y<56;y++) for(let x=3;x<97;x++) {
    if(g.tiles[y][x] !== (ice?'i':'#'))continue;
    for(const sx of [-1,1]) for(const sy of [-1,1]) {
      if(g.tiles[y+sy][x]!=='.'||g.tiles[y][x+sx]!=='.'||g.tiles[y+sy][x+sx]!=='.')continue;
      cuts.push({x:x*16+(sx>0?15:0),y:y*16+(sy>0?15:0),sx,sy,ice});
    }
  }
  g.detail=(w:GridWorld)=>{
    for(const c of cuts) for(let y=0;y<16;y++) for(let x=0;x<16;x++) {
      if(c.ice?x+y>=15:(15-x)**2+(15-y)**2<=225)continue;
      const px=c.x-x*c.sx, py=c.y-y*c.sy;
      if(w.mat[py*w.width+px]===(c.ice?ICE:STONE))w.set(px,py,AIR);
    }
  };
}

/** Three sinuous karst chimneys. Water tables and the hydraulic throat are intentionally off the dry route. */
export function carveFloodedCavern(g:GrammarCanvas) {
  const b=roll(g,37,44),c=roll(g,66,72),wob=roll(g,0,6);
  for(let y=6;y<=54;y++) {
    const a=Math.round(16+2*Math.sin((y+wob)/8));
    oval(g,a,y,4+Math.round(1.3*Math.cos(y/7)),2);
    if(y>10) oval(g,Math.round(b+3*Math.sin((y+wob)/8)),y,3+(y%15<6?1:0),2);
    if(y>15) oval(g,Math.round(c+3*Math.cos((y+wob)/11)),y,4,2);
  }
  oval(g,14,10,10,6);oval(g,b,20,11,7);oval(g,c,32,12,9);oval(g,19,49,12,6);
  oval(g,28,26,15,4);oval(g,Math.floor((b+c)/2),37,Math.ceil((c-b)/2)+4,4);
  oval(g,c+9,46,12,6);
  softenCave(g);
  // Distinct stepped head reservoirs are closed on three sides. Nothing below the 48px plug blocks drainage.
  for(let i=0;i<2;i++){
    const x=i?c+4:b+5,y=i?32:18;
    g.rect(x-1,y-4,10,5,'.');g.rect(x,y-3,7,3,'~');
    g.rect(x-1,y-3,1,3,'#');g.rect(x+7,y-3,1,3,'m');g.rect(x-1,y,9,1,'#');
    g.rect(x+3,y,3,7,'.');g.rect(x+3,y+6,3,1,'#');
    g.devices.push({kind:'drain',x:(x+3)*16,y:y*16},{kind:'arc',x:(x+7)*16-1,y:y*16-8});
    g.rect(x+1,y-1,1,1,'m');g.put(x-1,y-5,'=');
  }
  for(let k=0;k<5;k++){
    const y=14+k*7,x=14+(k%2)*4;
    g.rect(x,y,3,1,'=');g.rect(b+(k%2?2:-3),y+3,2,1,'=');
  }
  // Natural speleothems hang from actual rock, not from a floating backdrop.
  for(let i=0;i<22;i++){
    const x=roll(g,5,92),y=roll(g,4,49);
    if(g.tiles[y][x]==='#'&&g.tiles[y+1][x]==='.')g.rect(x,y+1,1,roll(g,1,3),'#');
  }
  shelf(g,5,10,8);shelf(g,13,35,9);shelf(g,14,54,13);
  g.spawn={x:8,y:9};g.secretMouth={x:20,y:34};g.exit={x:20,y:53};
  g.landmark={x:b-12,y:11,width:c-b+27,height:37};
  roundedPixels(g,false);
}

/** A hanging fault and three intersecting diagonal ice galleries, with a brittle span over the abyss. */
export function carveFrozenCrystalline(g:GrammarCanvas) {
  const bias=roll(g,-2,2), crest=roll(g,24,29);
  const diagonal=(a:number,b:number,fn:(x:number)=>number,h:number)=>{
    for(let x=a;x<=b;x++){
      const center=fn(x);
      for(let y=Math.max(3,center-h);y<=Math.min(56,center+h);y++)g.put(x,y,'.');
    }
  };
  diagonal(4,44,x=>8+(x-4)+bias,5);
  diagonal(17,63,x=>52-(x-17)+bias,5);
  diagonal(51,92,x=>10+x-51,5);
  // A faceted, bottomless-looking rift cuts across the switchbacks; the bottom is a real coolant sump.
  for(let y=17;y<=56;y++){
    const center=crest+Math.floor((y-17)*0.24), half=Math.min(10,2+Math.floor((y-17)*0.42));
    g.rect(center-half,y,2*half+1,1,y>=55?'n':'.');
  }
  for(let y=4;y<57;y++) for(let x=3;x<97;x++){
    if(g.tiles[y][x]!=='#')continue;
    if(g.tiles[y-1][x]==='.'||g.tiles[y+1][x]==='.'||
      g.tiles[y][x-1]==='.'||g.tiles[y][x+1]==='.')g.put(x,y,'i');
  }
  // Deep asymmetric diamond fissures; unlike roof decoration, these are traversable diagonal routes.
  for(const [cx,cy,rx] of [[73,31,9],[13,41,8],[46,14,9]])for(let j=-rx;j<=rx;j++){
    const half=rx-Math.abs(j);g.rect(cx-half,cy+j,half*2+1,1,'.');
    g.put(cx-half-1,cy+j,'i');g.put(cx+half+1,cy+j,'i');
  }
  // Cantilever ice blades and narrow bridges, not a generic row of one-way wooden platforms.
  for(const [x,y,len] of [[23,26,15],[25,38,15],[27,47,12]])g.rect(x+bias,y,len,1,'i');
  for(let k=0;k<12;k++){
    const x=roll(g,16,84);
    for(let y=7;y<49;y++) if(g.tiles[y][x]==='i'&&g.tiles[y+1][x]==='.') {
      for(let j=1;j<=3;j++)g.rect(x-(3-j),y+j,(3-j)*2+1,1,'i');
      break;
    }
  }
  g.rect(5,6,10,6,'.');shelf(g,5,12,9);
  // A stepped rim on the rising fault lets the player exit the chasm without a flying reset.
  for(let x=38;x<=60;x+=3){
    const floor=52-(x-17)+bias+3;
    g.rect(x,floor-3,2,3,'.');g.rect(x,floor,2,1,'i');
  }
  // Deep side galleries branch to the eastern glacial face, or descend to the portal over the coolant.
  diagonal(66,84,x=>33+Math.floor((x-66)*0.62),4);
  g.rect(77,39,8,8,'.');shelf(g,76,47,11);
  g.rect(76,42,7,5,'.');shelf(g,28,53,14);
  g.spawn={x:8,y:11};g.exit={x:31,y:52};g.secretMouth={x:40,y:52};
  g.landmark={x:18,y:16,width:32,height:39};
  roundedPixels(g,true);
  const edgePass=g.detail;
  g.detail=(w:GridWorld)=>{
    edgePass?.(w);
    for(const [a,y,len] of [[23,26,15],[25,38,15],[27,47,12]]) {
      for(let dy=4;dy<16;dy++) for(let x=(a+bias)*16;x<(a+bias+len)*16;x++)
        if(w.mat[(y*16+dy)*w.width+x]===ICE)w.set(x,y*16+dy,AIR);
    }
  };
}

/** Octagonal nave, double ambulatory and mirrored tiered altar about the x=800px plane. */
export function carveCrystalSymmetry(g:GrammarCanvas) {
  const outer=roll(g,33,38),vault=roll(g,9,12);
  for(let y=5;y<=54;y++){
    const half=clamp(9+2*(y-5),9,outer)-Math.max(0,y-45);
    for(let x=50-half;x<50+half;x++)g.put(x,y,'.');
  }
  for(const dx of [17,29]){
    for(const side of [-1,1]){
      const xx=side<0?49-dx:50+dx;
      for(let y=22;y<44;y++){
        const d=Math.abs(y-32),radius=d>=9?0:d>=7?1:2;
        g.rect(xx-radius,y,radius*2+1,1,'p');
      }
      const x=side<0?xx-5:xx-4;
      g.rect(x,44,10,1,'c');g.rect(x-1,45,12,1,'#');
    }
  }
  // The stepped crown and altar are architectural geometry, not a painted backdrop.
  for(let i=0;i<5;i++){
    g.rect(50-(vault-i*2),52-i,(vault-i*2)*2,1,'c');
    if(i<3)g.rect(50-(20-i*2),5+i,(20-i*2)*2,1,'c');
  }
  shelf(g,46,13,8);
  for(let level=0;level<4;level++){
    const y=20+level*7,k=level%2?9:14;
    g.rect(50-k-3,y,6,1,'c');g.rect(50+k-3,y,6,1,'c');
  }
  // A dry service gallery behind the piers. Digging its independent outer wall is always a fallback.
  g.rect(27,36,46,4,'.');g.rect(28,40,44,1,'#');
  for(const cx of [33,66])g.rect(cx,37,1,2,'p');
  // A baffle in both aisles preserves the silhouette until the player clears the west beam.
  g.put(30,38,'#');g.put(69,38,'#');
  const cy=38*16+8;
  g.devices.push({kind:'emitter',x:28*16+8,y:cy,angle:0},
    {kind:'photoDoor',x:40*16,y:36*16,width:16,height:64,sensorX:38*16+8,sensorY:cy});
  g.rect(20,42,9,5,'.');g.rect(71,42,9,5,'.');shelf(g,19,47,10);shelf(g,71,47,10);
  g.spawn={x:49,y:12};g.exit={x:49,y:47};g.secretMouth={x:73,y:46};
  g.landmark={x:50-outer,y:5,width:outer*2,height:49};
}
