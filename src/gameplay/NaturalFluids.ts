import type { GridWorld } from '../core/GridWorld';
import type { LightField } from '../render/LightField';
import * as M from '../core/materials';
import type { GrammarCanvas,TileRect } from './GrammarCanvas';
import type { BiomeId } from './Biomes';
import { carveKarstLip,primeKarstLip,hangKarstCurtains } from './KarstSpillway';

type Pool = TileRect & {material:number};
export type BasinReading = Pool & {
  ticks:number; injected:number; retained:number; afterSpillInBasin:number;
  moves:number; floorRelief:number; fillFraction:number;
  groundedColumns:number; wetColumns:number; shorelineLevels:number; spillwayCharge:number; spillwayMoves:number;
};
type Site = {x:number;y:number;material:number;kind:'bubble'|'seep'|'ember'|'spring'|'lip'};
type Prepared = { readings:BasinReading[]; sites:Site[]; lane:Uint8Array };
const archive=new WeakMap<GridWorld,Prepared>();
export function naturalBasinReadings(w:GridWorld):readonly BasinReading[]{
  const p=archive.get(w);
  return p?.lane===w.mat?p.readings:[];
}
const liquids:Record<string,number>={'~':M.WATER,'o':M.OIL,'a':M.ACID,'l':M.LAVA,'n':M.CRYO_GEL,'t':M.STICKY_TAR,
  e:M.ETHER};
const fract=(x:number)=>x-Math.floor(x);
function noise(x:number,s:number){
  const i=Math.floor(x),f=fract(x),t=f*f*(3-2*f);
  const h=(i:number)=>fract(Math.sin((i+s)*78.233)*43758.5453);
  return h(i)*(1-t)+h(i+1)*t;
}
// A component of blueprint glyphs is a wetland allocation, NOT cells to be painted liquid.
function components(g:GrammarCanvas){
  const rows=g.tiles,cols=rows[0].length,seen=new Uint8Array(cols*rows.length);
  const groups:{cells:number[];glyph:string}[]=[];
  for(let r=3;r<rows.length-3;r++)for(let c=2;c<cols-2;c++){
    const at=r*cols+c,glyph=rows[r][c];
    if(seen[at]||!liquids[glyph])continue;
    const cells=[at];seen[at]=1;
    for(let head=0;head<cells.length;head++){
      const a=cells[head];
      for(const b of [a-1,a+1,a-cols,a+cols]){
        if(seen[b]||rows[Math.floor(b/cols)]?.[b%cols]!==glyph)continue;
        seen[b]=1;cells.push(b);
      }
    }
    groups.push({cells,glyph});
  }
  return groups;
}
function reservoir(w:GridWorld,g:GrammarCanvas,cells:number[],mat:number,biome:BiomeId,seed:number,
  sills:readonly TileRect[],data:Prepared):Pool|null{
  const cols=g.tiles[0].length;
  let x0=Infinity,x1=0,y0=Infinity,y1=0;
  for(const p of cells){
    const x=(p%cols)*16,y=Math.floor(p/cols)*16;
    x0=Math.min(x0,x);x1=Math.max(x1,x+16);y0=Math.min(y0,y);y1=Math.max(y1,y+16);
  }
  const width=x1-x0,height=y1-y0,size=width*height,allow=new Uint8Array(size);
  for(const p of cells){
    const left=(p%cols)*16-x0,top=Math.floor(p/cols)*16-y0;
    for(let j=0;j<16;j++)allow.fill(1,(top+j)*width+left,(top+j)*width+left+16);
  }
  const lining=mat===M.LAVA?M.OBSIDIAN:biome==='FROZEN_VAULT'?M.ICE:M.STONE;
  const ticks=32,level=Math.max(3,Math.floor(height*.19)),plane=y0+level;
  let injected=0,moves=0;
  // Leave holes/columns of machinery intact. Sloping shelves follow the available pore volume, not its AABB.
  for(let x=0;x<width;x++){
    const wx=x+x0;
    let bot=height-1;while(bot>=0&&!allow[bot*width+x])bot--;
    if(bot<0)continue;
    const u=(x+.5)/width;
    const gate=sills.find(s=>wx>=s.x && wx<s.x+s.width && Math.abs(s.y-(y0+bot+1))<=4);
    const rim=Math.pow(Math.abs(2*u-1),2.1);
    const stratum=Math.floor((noise(wx/17,seed)*.12+noise(wx/43,seed+13)*.07)*height/2)*2;
    const notch=mat===M.ACID?Math.floor(noise(wx/2.3,seed+2)*3):0;
    const rise=Math.max(2,Math.round((height-2)*rim*.93)+stratum-notch);
    const floor=gate?bot+1:Math.max(0,bot-rise);
    const head=Math.round(3*Math.sin(wx*.29+seed)+2*Math.sin(wx*.73));
    for(let y=0;y<=bot;y++){
      const i=y*width+x,wy=y0+y,at=wy*w.width+wx;
      if(!allow[i]||w.mat[at]!==M.AIR){ allow[i]=0;continue; }
      if(y>=floor){
        // Jagged quench skin, coarse refractory rock underneath; acid boundaries bear real 1–3px pocks.
        w.set(wx,wy,lining);
        if(mat===M.LAVA && y-floor<2)w.colorRGBA[at]=0xff293368+(Math.floor(noise(wx/4,seed)*14)<<8);
        allow[i]=0;
      }else if(y>=Math.max(1,level+head)){
        // Charge distributed inlet columns slightly above their rest positions. No final surface is painted.
        const lifted=y===floor-1 && ((wx+Math.floor(seed))%4===0);
        if(!lifted){w.set(wx,wy,mat);injected++;}
      }
    }
  }
  // Local gravity and free-surface equalisation. GridWorld.swap transports ALL material lanes;
  // no reactions, render, Actors, or unrelated cells advance while a new map loads.
  for(let tick=0;tick<ticks;tick++){
    const rev=(tick&1)!==0,d=rev?-1:1;
    for(let y=height-1;y>=0;y--)for(let t=0;t<width;t++){
      const x=rev?width-1-t:t,i=y*width+x,a=(y0+y)*w.width+x+x0;
      if(!allow[i]||w.mat[a]!==mat)continue;
      let to=0;
      if(y+1<height && allow[i+width] && w.mat[a+w.width]===M.AIR)to=w.width;
      else{
        for(let side=0;side<2 && !to;side++){
          const dx=side?-d:d;
          if(x+dx<0||x+dx>=width||!allow[i+dx]||w.mat[a+dx]!==M.AIR)continue;
          if(y+1<height && allow[i+width+dx] && w.mat[a+w.width+dx]===M.AIR)to=w.width+dx;
          else if(y>0 && w.mat[a-w.width]===mat)to=dx;
        }
      }
      if(to){w.swap(a,a+to);moves++;}
    }
  }
  let retained=0,wet=0,grounded=0,minBed=Infinity,maxBed=0,minX=width,maxX=0,minY=height,maxY=0;
  const beds=new Set<number>(),surfaces:number[]=[];
  for(let x=0;x<width;x++){
    let top=-1,last=-1;
    for(let y=0;y<height;y++){
      const i=y*width+x,a=(y+y0)*w.width+x+x0;
      if(!allow[i]||w.mat[a]!==mat)continue;
      if(top<0)top=y;
      retained++;last=y;
    }
    if(last<0)continue;
    const bottom=(y0+last+1)*w.width+x+x0;
    if(w.mat[bottom]!==M.AIR||sills.some(s=>s.y===y0+last+1 && x+x0>=s.x && x+x0<s.x+s.width))grounded++;
    beds.add(last);wet++;minBed=Math.min(minBed,last);maxBed=Math.max(maxBed,last);
    minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,top);maxY=Math.max(maxY,last);
    if(w.mat[(y0+top-1)*w.width+x+x0]===M.AIR)surfaces.push((y0+top)*w.width+x+x0);
  }
  if(!retained)return null;
  const pool={x:x0+minX,y:y0+minY,width:maxX-minX+1,height:maxY-minY+1,material:mat};
  const reading={...pool,ticks,injected,retained,afterSpillInBasin:retained,moves,floorRelief:maxBed-minBed,
    fillFraction:retained/(pool.width*pool.height),groundedColumns:grounded,wetColumns:wet,shorelineLevels:beds.size,
    spillwayCharge:0,spillwayMoves:0};
  data.readings.push(reading);
  const surface=surfaces[Math.floor(surfaces.length*.46)];
  if(surface!==undefined){
    const x=surface%w.width,y=Math.floor(surface/w.width)-1;
    if(mat===M.ACID)data.sites.push({x,y,material:mat,kind:'bubble'});
    if(mat===M.LAVA){
      for(let k=6;k<surfaces.length;k+=39){
        const hot=surfaces[k];
        data.sites.push({x:hot%w.width,y:Math.floor(hot/w.width)-1,material:mat,kind:'ember'});
      }
    }
    if(biome==='FLOODED' && mat===M.WATER){
      const spill=carveKarstLip(w,x0,x1-1,y+2);
      if(spill){
        const flow=primeKarstLip(w,spill,ticks);
        reading.spillwayCharge=flow.charge;reading.spillwayMoves=flow.swaps;
        let inventory=0;
        for(let py=pool.y;py<pool.y+pool.height;py++)for(let px=pool.x;px<pool.x+pool.width;px++)
          inventory+=Number(w.mat[py*w.width+px]===mat);
        reading.afterSpillInBasin=inventory;
        data.sites.push({x:spill.x,y:spill.y,material:mat,kind:'spring'});
      }
      // Find a real hanging ledge over the water. One drop falls through free air into the basin.
      for(let j=y-12;j>Math.max(48,plane-240);j--){
        if(w.mat[j*w.width+x]===M.AIR && w.mat[(j-1)*w.width+x]!==M.AIR){
          data.sites.push({x,y:j,material:mat,kind:'seep'});break;
        }
      }
      for(let k=0;k<surfaces.length;k++){
        const a=surfaces[k];
        if(noise((a%w.width)/8,seed)>.46)w.colorRGBA[a]=0xffa79652;
      }
    }
  }
  // Keep the original stone mask, sill opening and shore spring. Lift only the bottom water table.
  if(biome==='FLOODED' && mat===M.WATER && y0>w.height*.77){
    const limit=y0+Math.max(1,level-8);
    let extra=0,top=pool.y;
    for(let x=x0;x<x1;x++){
      for(let y=pool.y+3;y>=limit;y--){
        const a=y*w.width+x;
        if(w.mat[a]!==M.AIR || w.mat[a+w.width]!==M.WATER)continue;
        if(!allow[(y-y0)*width+x-x0] || x<pool.x || x>=pool.x+pool.width)continue;
        w.set(x,y,mat);top=Math.min(top,y);extra++;
      }
    }
    const dy=pool.y-top;
    pool.y=top;pool.height+=dy;
    Object.assign(reading,pool,{injected:injected+extra,retained:retained+extra,
      afterSpillInBasin:reading.afterSpillInBasin+extra,fillFraction:(retained+extra)/(pool.width*pool.height)});
  }
  // A submerged shelf reads through the liquid, but does not change the solid mask or seal a drain.
  const rightTank=biome==='FLOODED' && mat===M.WATER && x0>w.width*.55 && y0<w.height*.65;
  const leftBell=biome==='CORROSIVE' && mat===M.ACID && x0<w.width*.48;
  if(rightTank||leftBell){
    for(let x=0;x<width;x++){
      let y=height-1;
      while(y>=0 && w.mat[(y+y0)*w.width+x+x0]!==mat)y--;
      const lip=Math.round((rightTank?8:5)*(1+.62*Math.sin(x/width*6+seed)+.28*noise(x/6,seed)));
      for(let j=0;j<lip && y>=0;j++,y--){
        const a=(y+y0)*w.width+x+x0;
        if(w.mat[a]!==mat)break;
        const k=(1-j/lip)*(.70+.14*noise(x/4+y/2,seed));
        const tint=rightTank?[28,67,63]:[55,71,35],base=w.colorRGBA[a];
        const mix=(shift:number,to:number)=>Math.round(((base>>>shift)&255)*(1-k)+to*k);
        w.colorRGBA[a]=(0xff000000|mix(0,tint[0])|mix(8,tint[1])<<8|mix(16,tint[2])<<16)>>>0;
      }
    }
  }
  return pool;
}
export function materializeNaturalFluids(w:GridWorld,g:GrammarCanvas,biome:BiomeId,surge:boolean,
  weak:readonly TileRect[],seed:string,terracedRunoff=false):Pool[]{
  const data:Prepared={lane:w.mat,readings:[],sites:[]};archive.set(w,data);
  let h=0;for(const ch of seed)h=(Math.imul(h,31)+ch.charCodeAt(0))|0;
  const sills:TileRect[]=[...weak];
  for(const d of g.devices)if(d.kind==='drain')sills.push({x:d.x,y:d.y,width:48,height:4});
  const out:Pool[]=[];
  for(const [i,c] of components(g).entries()){
    const m=liquids[c.glyph],actual=surge && m===M.WATER?M.OIL:m;
    const p=reservoir(w,g,c.cells,actual,biome,((h>>>0)%7919)+i*83,sills,data);
    if(p)out.push(p);
  }
  if(terracedRunoff && biome==='FLOODED' && !surge){
    for(const p of hangKarstCurtains(w,h))data.sites.push({...p,kind:'lip',material:M.WATER});
  }
  return out;
}
export function tickNaturalFluidSites(w:GridWorld,tick:number,emit:(x:number,y:number,m:number)=>void){
  const data=archive.get(w);
  if(!data || data.lane!==w.mat)return;
  for(let i=0;i<data.sites.length;i++){
    const site=data.sites[i],{x,y}=site,a=y*w.width+x;
    if(site.kind==='lip'){
      const ledge=w.mat[a+w.width]===M.STONE || w.mat[a-w.width]===M.STONE;
      if((tick+i)%5===0 && w.mat[a]===M.AIR && ledge)emit(x,y,M.WATER);
    }else if(site.kind==='spring'){
      if((tick+i)%9===0 && w.mat[a]===M.AIR && w.mat[a+w.width]===M.WATER)emit(x,y,M.WATER);
    }else if(site.kind==='seep'){
      if((tick+i*19)%91===0 && w.mat[a]===M.AIR && w.mat[a-w.width]!==M.AIR)emit(x,y,site.material);
    }else if(site.kind==='bubble'){
      // Convert a real surface pixel, not an infinite gas emitter left behind after draining.
      if((tick+i*11)%145===0 && w.mat[a+w.width]===M.ACID && w.mat[a]===M.AIR)emit(x,y+1,M.ACID_GAS);
    }else if((tick+i*3)%6===0 && w.mat[a+w.width]===M.LAVA){
      w.colorRGBA[a+w.width]=(tick%18===0?0xff24acff:0xff247ff3)>>>0;
    }
  }
}

/** Low frequency shimmer rising just above a still-hot lava surface, never a lamp after it has cooled. */
export function lightNaturalFluidSites(w:GridWorld,tick:number,f:LightField){
  const d=archive.get(w);
  if(!d||d.lane!==w.mat)return;
  for(let i=0;i<d.sites.length;i++){
    const s=d.sites[i],a=(s.y+1)*w.width+s.x;
    if(s.kind!=='ember'||w.mat[a]!==M.LAVA||w.mat[a-w.width]!==M.AIR)continue;
    const pulse=Math.sin(tick*.089+i*1.61)*.5+.5;
    f.emit(s.x,s.y-Math.floor(pulse*2),47+12*pulse,15+9*pulse,4);
  }
}
