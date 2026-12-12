import type { GridWorld } from '../core/GridWorld';
import { AIR, ICE, WOOD, STONE } from '../core/materials';
import type { BiomeId } from './Biomes';
import type { GrammarCanvas, TilePoint, TileRect } from './GrammarCanvas';
import { macroRandom } from './MacroLayout';
import { selectRoomBlueprint, type SelectedBlueprint } from './RoomBlueprints';
import { progressBands } from './MapPacing';

const W = 24, H = 18;
export type InstalledRoom = SelectedBlueprint & TileRect & { entrance: TilePoint; side: number; span: number };
const solid = (k: string) => '#icpmw'.includes(k) ? 1 : '=bB'.includes(k) ? .25 : 0;
const inside = (r: TileRect, x: number, y: number) =>
  x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height;

/** Mask existing service rights-of-way before considering side rooms. No destructive trial digs. */
function reservations(g: GrammarCanvas, route: TilePoint[]) {
  const mask = new Uint8Array(6000);
  function block(x: number, y: number, width: number, height: number) {
    for (let j = Math.max(0,y); j < Math.min(y+height,60); j++)
      mask.fill(1, j*100+Math.max(0,x), j*100+Math.min(100,x+width));
  }
  const l = g.landmark;
  block(l.x,l.y,l.width,l.height);

  block(g.exit.x-3,g.exit.y-3,7,7);
  block(g.secretMouth.x-2,g.secretMouth.y-6,13,12);

  for (const d of g.devices) {
    if (d.kind === 'vent') {
      const c = d.chamber;
      block(c.x/16-4,c.y/16-2,c.width/16+7,c.height/16+5);
    } else block((d.x>>4)-6,(d.y>>4)-6,14,14);
  }
  for (let y=3;y<57;y++) for (let x=2;x<98;x++) {
    const k = g.tiles[y][x];
    if ('~oantleb'.includes(k)) block(x-1,y-1,3,k==='b'?8:3);
  }
  for (const p of route) {
    for (let j=p.y-1;j<=p.y+1;j++) if (!mask[j*100+p.x]) mask[j*100+p.x]=2;
  }
  return mask;
}

/** Find a lateral service connection to a real main-walk tile. Never excavate through the landmark. */
function doorSpans(g: GrammarCanvas, route: TilePoint[], mask: Uint8Array, side:number) {
  const spans=new Uint8Array(6000);
  for(const p of route){
    if (!'.='.includes(g.tiles[p.y][p.x])) continue;
    for(let d=1;d<=42;d++){
      const x=p.x-side*d, i=p.y*100+x;
      if(x<=2||x>=97)break;
      if(mask[i]===1||mask[i-100]===1||mask[i+100]===1)break;
      if(mask[i]===2)continue;
      if(!spans[i]||spans[i]>d)spans[i]=d;
    }
  }
  return spans;
}

export function installBlueprint(g: GrammarCanvas, route: TilePoint[], biome: BiomeId, seed: string) {
  const rng=macroRandom(seed+'|authored|'+biome);
  const kind=Math.floor(rng()*8), entropy=Math.floor(rng()*4294967296);
  const role=kind===0?'start':kind===1?'exit':kind===2?'secret':'branch';
  const mask=reservations(g,route);
  const west=doorSpans(g,route,mask,-1), east=doorSpans(g,route,mask,1);
  const bands=progressBands(route,biome==='CRYSTAL_HALL');
  const sizes=[0,0,0];
  for (let y=3;y<57;y++) for (let x=2;x<98;x++) sizes[bands[y*100+x]]++;
  let best=Infinity, selected: InstalledRoom|undefined;
  for (let y=4;y<=38;y++) for (let x=3;x<=73;x++) {
    if(x<=g.spawn.x+6&&x+W>g.spawn.x-6&&y<=g.spawn.y+6&&y+H>g.spawn.y-6)continue;
    let blocked=false;
    for (let j=y;j<y+H;j++) if (mask.subarray(j*100+x,j*100+x+W).some(Boolean)) {
      blocked=true; break;
    }
    if (blocked) continue;
    for (const side of [-1,1]) {
      const outer=side===1?x+W:x-1;
      let door=-1, cost=Infinity, span=0;
      for (let v=3;v<=16;v++) {
        const t=y+v;
        const n=(side<0?west:east)[t*100+outer];
        if(!n)continue;
        const d=n*.28+Math.abs(v-13)*.06;
        if (d<cost) {door=t;cost=d;span=n;}
      }
      if (door<0) continue;
      const lateral=side===1?2:8;
      const openMask=role==='secret'?0:kind===3?lateral|1:lateral;
      const b=selectRoomBlueprint({row:y<33?1:2,col:x,index:Math.floor(entropy%12),role,openMask},biome,entropy);
      const delta=[0,0,0];
      for (let j=0;j<H;j++) for (let i=0;i<W;i++) {
        const idx=(y+j)*100+x+i;
        delta[bands[idx]]+=solid(b.rows[j][i])-solid(g.tiles[y+j][x+i]);
      }
      let gap=0;
      if (b.id.startsWith('FLOOD')) {
        if (y+H+5>57) continue;
        for (let j=y+H;j<y+H+5;j++) for (let i=0;i<W;i++) if (b.rows[17][i]==='B') {
          if (mask[j*100+x+i]) gap=Infinity;
          gap+=solid(g.tiles[j][x+i]);
        }
      }
      const target=role==='start'?g.spawn:role==='exit'?g.exit:g.secretMouth;
      const distance=Math.hypot(outer-target.x,door-target.y);
      const impact=Math.max(...delta.map((v,i)=>Math.abs(v)/sizes[i]));
      const score=230*impact+cost+distance*.038+rng()*2+gap*.2;
      if (score>=best) continue;
      best=score;
      selected={...b,x,y,width:W,height:H,side,span,entrance:{x:outer,y:door}};
    }
  }
  if (!selected) return;
  const room=selected, {x,y,rows,entrance,side}=room;
  for (let j=0;j<H;j++) for (let i=0;i<W;i++) {
    const k=rows[j][i];
    g.put(x+i,y+j,k==='B'?'b':k);
    if (k==='B') g.rect(x+i,y+H,1,5,'.');
  }
  const edge=entrance.x-side;
  if (room.id!=='SECRET_VAULT') g.rect(edge,entrance.y-2,1,3,'.');
  if (room.id!=='SECRET_VAULT' && entrance.y<y+16) g.put(edge,entrance.y+1,'=');
  for (let d=0;d<room.span;d++) {
    const u=entrance.x+d*side, v=entrance.y;
    if(mask[v*100+u] || (Math.abs(u-g.spawn.x)<4&&Math.abs(v-g.spawn.y)<4))continue;
    g.rect(u,v-1,1,2,'.');
    if(!mask[(v+1)*100+u] && g.tiles[v+1][u]==='.' && d%4!==3) g.put(u,v+1,'=');
    if(d%9<3 && !mask[(v-2)*100+u]) g.put(u,v-2,'.');
  }
  if(room.openMask&1) g.rect(x+10,y,4,1,'.');
  // The temple has two arcades flanking its nave. Carry the masonry through the other
  // gallery too, stopping at protected cuts. Never clone loot, actors or moving matter.
  if (biome==='CRYSTAL_HALL') for(let j=y;j<y+H;j++) for(let i=x;i<x+W;i++) {
    const mirror=99-i;
    if(mask[j*100+mirror] || Math.abs(mirror-g.spawn.x)<5)continue;
    const k=g.tiles[j][i];
    g.put(mirror,j,'#cp='.includes(k)?k:'.');
  }
  g.rooms.push({x,y,width:W,height:H});
  return room;
}

export function inRoom(r: InstalledRoom,x: number,y: number) {
  return inside(r,x,y);
}

/** P is the authored local landing. World spawn and exit remain owned by the biome route. */
export function reachableRoom(r: InstalledRoom, poses:readonly TilePoint[]) {
  const entrance=r.entrance;
  const approach=poses.some(p=>Math.abs(p.x-entrance.x*16-8)<=22 && Math.abs(p.y-entrance.y*16-16)<=46);
  if (!approach) return false;
  const insideRoom=poses.some(p=>inside(r,(p.x>>4),((p.y-1)>>4))
    && p.x>(r.x+2)*16 && p.x<(r.x+W-2)*16);
  return r.id==='SECRET_VAULT'?!insideRoom:insideRoom;
}

/** Shape only empty inner margins. Never replace an authored glyph or cap the service door. */
export function lineBranch(w: GridWorld,b: InstalledRoom,biome: BiomeId,g: GrammarCanvas) {
  if(biome!=='MINES' && biome!=='FROZEN_VAULT' && biome!=='FLOODED')return;
  const left=b.x*16, top=b.y*16, door=b.entrance.y*16;
  for(let y=16;y<272;y++) for(let x=16;x<368;x++){
    const row=b.y+(y>>4), col=b.x+(x>>4);
    if(g.tiles[row][col]!=='.'||w.mat[(top+y)*w.width+left+x]!==AIR)continue;
    const dx=Math.min(x-16,367-x),dy=Math.min(y-16,271-y);
    if(Math.abs(top+y-door)<40 && dx<86 && (x>192)===(b.side>0))continue;
    if((b.openMask&1) && y<80 && x>=158 && x<=225)continue;
    if (biome==='FROZEN_VAULT') {
      // Frost grows in faceted wedges from the corners, walls and central lintel.
      if(dx+dy<50 || dx+Math.abs(y-144)<55 || dy+Math.abs(x-192)<52)w.set(left+x,top+y,ICE);
    } else if (biome==='MINES') {
      // Corner stanchions and tenoned crossbeams, leaving the central shaft open.
      if((dx<77&&dy>49&&dy<58) || (dy<83&&dx>56&&dx<65))w.set(left+x,top+y,WOOD);
    } else if(dx<10+Math.sin(y/14)*8 || dy<10+Math.sin(x/14)*8) {
      w.set(left+x,top+y,STONE);
    }
  }
}
