import { reinforceDungeon } from './DungeonFoundations';
import * as M from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { TowerLayout } from './TowerGen';
import { BIOMES, type BiomeId } from './Biomes';
import { GrammarCanvas,pixelRect,type TileRect } from './GrammarCanvas';
import { materializeNaturalFluids, naturalBasinReadings } from './NaturalFluids';
import { BIOME_GRAMMAR } from './BiomeGrammar';
import { planLandmarkFirst,landmarkTitles } from './LandmarkFirstGen';
import { stampBiomeDevices } from './BiomeContraptions';
import { enemyStats } from './EnemyBody';
import { decorateDungeon,paintDungeonBackdrop } from './DungeonDecor';
import { paintDungeonMasonry } from './DungeonMasonry';
import { decorateLandmark } from './LandmarkScenography';
import { appendCanopyLamps } from './CanopyLamps';
import { registerOneWayPlatforms } from './Player';
import { lineBranch, installBlueprint, reachableRoom, inRoom, type InstalledRoom } from './GrammarBlueprints';
import { binaryBiomeTiles,computeBiomeMorphometrics,validateDungeonMap,type MapValidationInput } from './MapValidator';
import { finishTerminalWalk,groundExit } from './TerminalWalk';
import { cutOpeningWalk } from './EncounterPlacement';
import { buildSpawnRunway } from './DungeonLandings';
type Point={x:number;y:number};
type Draft=TowerLayout & MapValidationInput & {tileGrid:string[][];secret:Point;blueprintIds:string[];
  blueprintPlacement?:InstalledRoom;blueprintFallback?:string};
const palette:Record<string,number>={'#':M.STONE,'w':M.WOOD,'~':M.WATER,'o':M.OIL,a:M.ACID,l:M.LAVA,
  i:M.ICE,n:M.CRYO_GEL,t:M.STICKY_TAR,e:M.ETHER,c:M.CRYSTAL,p:M.PRISM_CRYSTAL,m:M.METAL,
  z:M.ACID_GAS,h:M.THERMITE};
const point=(p:Point)=>({x:p.x*16+8,y:p.y*16+9});
function seal(g:GrammarCanvas){
  const {x,y}=g.secretMouth;
  g.rect(x+1,y-4,8,6,'#');g.rect(x+2,y-3,6,4,'.');
  g.rect(x,y-3,1,4,'.');g.put(x,y+1,'#');
  return {chamber:pixelRect({x:x+2,y:y-3,width:6,height:4}),
    wall:{x:(x+1)*16,y:(y-3)*16,width:16,height:64,side:-1 as const},secret:point({x:x+5,y})};
}
function stands(g:GrammarCanvas) {
  const out:Point[]=[];
  for(let y=5;y<56;y++)for(let x=4;x<96;x++){
    if(g.tiles[y][x]!=='.'||g.tiles[y-1][x]!=='.'||!'#wimcp='.includes(g.tiles[y+1][x]))continue;
    if(Math.hypot(x-g.spawn.x,y-g.spawn.y)<8 || Math.hypot(x-g.exit.x,y-g.exit.y)<3)continue;
    if(x>=g.secretMouth.x && x<=g.secretMouth.x+9 && Math.abs(y-g.secretMouth.y)<6)continue;
    if(g.devices.some(d=>Math.abs(d.x/16-x)<4 && Math.abs(d.y/16-y)<3))continue;
    out.push({x,y});
  }
  for(let i=out.length-1;i>0;i--){const j=Math.floor(g.rng()*(i+1));[out[i],out[j]]=[out[j],out[i]];}
  return out;
}
export type FloorStage = 'terrain' | 'route' | 'art' | 'fixtures' | 'validation' | 'vault' | 'finish';
export function completeFloor<T>(steps: Generator<FloorStage, T>): T {
  let result = steps.next();
  while (!result.done) result = steps.next();
  return result.value;
}

export function stampGrammarTower(...args: Parameters<typeof grammarSteps>) {
  return completeFloor(grammarSteps(...args));
}

export function* grammarSteps(sim:SimulationEngine,seed:string,depth:number,biome:BiomeId,
  mutators:readonly string[],art:boolean,fallback?:string): Generator<FloorStage, Draft> {
  yield 'terrain';
  sim.resize(1600,960);
  const g=new GrammarCanvas(seed+'|'+biome),cfg=BIOME_GRAMMAR[biome];
  const route=planLandmarkFirst(g,biome);
  const placed=fallback?undefined:installBlueprint(g,route,biome,seed);
  const s=seal(g),eligible=stands(g).filter(p=>!placed||!inRoom(placed,p.x,p.y));
  for(const glyph of ['L','C','V','K','E','E','E','E','E','E']){
    if (depth === 1 && glyph === 'E') continue; // Spawn packs on the proven walk, not on random ledges.
    const p=eligible.pop();if(p)g.put(p.x,p.y,glyph);
  }
  const w=sim.world,spawn=point(g.spawn),exit={...point(g.exit),width:16,height:16};
  const landmark={...pixelRect(g.landmark),id:cfg.id,ambientScale:biome==='CRYSTAL_HALL'?0.52:1};
  const rooms=g.rooms.length?g.rooms.map(pixelRect):[landmark];
  const branchRoom:TileRect={x:0,y:0,width:24,height:24};
  const out:Draft={biomeId:biome,depth,title:BIOMES[biome].name,tileGrid:g.tiles,spawn,exit,secret:s.secret,
    entities:[],chests:[],enemies:[],oneWayPlatforms:[],weakPoints:[],breaches:[],rooms,landmark,
    blueprintIds:[cfg.id],pools:[],fixtures:[],metalNodes:[],dripNodes:[],secretWall:s.wall,biomeDevices:g.devices,
    grammar:{secretRoom:s.chamber,branchRoom,landmarkName:landmarkTitles[biome],route},
    testSpot:{...spawn,aimX:spawn.x+40,aimY:spawn.y}};
  const rect=(x:number,y:number,width:number,height:number,m:number)=>{
    for(let j=y;j<y+height;j++)for(let i=x;i<x+width;i++)w.set(i,j,m);
  };
  yield 'terrain';
  const surge=mutators.includes('CRUDE_SURGE');
  for(let y=0;y<60;y++) for(let x=0;x<100;x++){
    if (x === 0 && y && y % 15 === 0) yield 'terrain';
    const k=g.tiles[y][x],px=x*16,py=y*16,cell=point({x,y});
    let m=palette[k];
    if(x<2||x>=98||y<3||y>=57)m=M.OBSIDIAN;
    if(m===M.WATER&&surge)m=M.OIL;
    if(m!==undefined) {
      if(M.phase[m]!==M.LIQUID)rect(px,py,16,16,m);
      if(m===M.METAL && (x+y)%5===0)out.metalNodes.push(cell);
    } else if(k==='='){
      rect(px,py+12,16,4,M.WOOD);out.oneWayPlatforms.push({x:px,y:py+12,width:16,height:4});
    } else if(k==='b'){
      rect(px,py,16,4,M.WOOD);
      if(g.tiles[y][x-1]!=='b'){
        let n=1;while(g.tiles[y][x+n]==='b')n++;
        out.weakPoints.push({x:px,y:py,width:n*16,height:4,material:M.WOOD});
      }
    } else if(k==='X'){
      rect(px+2,py+3,12,13,M.WOOD);rect(px+3,py+4,10,11,M.GUNPOWDER);
    } else if(k==='L')out.chests.push(cell);
    else if(k==='E'){
      if (depth === 1 && (!placed || !inRoom(placed,x,y))) continue;
      const kind=cfg.enemies[out.enemies.length%cfg.enemies.length],elite=depth>=3&&g.rng()<0.15;
      const [mw,mh]=enemyStats[kind];
      const actor={kind,elite,x:px+((16-mw-(elite?2:0))>>1),y:py+16-mh-(elite?2:0)};
      out.enemies.push(actor);out.entities.push({kind:'E',x:actor.x,y:actor.y});
    } else if(k==='V'||k==='K'||k==='C') {
      out.entities.push({kind:k,...cell});if(k==='V')out.dripNodes.push(cell);
    }
  }
  g.detail?.(w);
  if (placed)lineBranch(w,placed,biome,g);
  // A tar jacket needs a retaining lip above its hollow core, not a levitating liquid ceiling.
  if(placed?.id==='BACKDRAFT_TRAP_A')rect((placed.x+9)*16,(placed.y+9)*16,96,4,M.WOOD);
  out.pools=materializeNaturalFluids(w,g,biome,surge,out.weakPoints,seed,true);
  w.lockOuterShell(32,48);
  const runway = buildSpawnRunway(w, spawn, (g.spawn.y + 1) * 16);
  if(out.chests.length){
    branchRoom.x=out.chests[0].x-10;branchRoom.y=out.chests[0].y-10;
  }
  out.chests.push(s.secret);
  const avoid:(Point & {width?:number;height?:number})[]=[
    s.chamber,s.wall,...out.entities,...out.chests,...g.devices,out.exit,
    {x:spawn.x-100,y:spawn.y-100,width:200,height:200},...out.weakPoints.map(v=>({...v,height:88}))];
  if (depth === 1) avoid.push(cutOpeningWalk(w, out, placed));
  yield 'route';
  const landingWalk=finishTerminalWalk(w,out,s);
  avoid.push(runway, ...landingWalk);
  yield 'route';
  const apron = groundExit(w,out);
  if (apron) avoid.push(apron);
  if(art){
    for(const mob of out.enemies){
      const [width,height]=enemyStats[mob.kind],extra=mob.elite?2:0;
      avoid.push({x:mob.x,y:mob.y,width:width+extra,height:height+extra});
    }
    if(biome==='MINES'){
      // Narrow clearances below beams and around stair landings cannot host jutting wall furnishings.
      for(let y=4;y<56;y++)for(let x=2;x<98;x++){
        const a=g.tiles[y][x];
        if(a==='=' || a==='.' && g.tiles[y-1][x]==='w' && g.tiles[y+1][x]==='#')
          avoid.push({x:x*16,y:y*16,width:16,height:16});
      }
    }
    yield 'art';
    paintDungeonBackdrop(w,rooms,biome,seed);
    decorateLandmark(w,landmark,biome);
    yield 'art';
    paintDungeonMasonry(w,biome);
    yield 'fixtures';
    out.fixtures=decorateDungeon(w,rooms,biome,{seed,surge,avoid,backdropAlreadyPainted:true});
    appendCanopyLamps(w,biome,out.fixtures);
  }
  g.backdropDetail?.(w);
  stampBiomeDevices(sim,g.devices);
  for(const d of g.devices)if(d.kind==='drain')out.weakPoints.push({x:d.x,y:d.y,width:48,height:4,material:M.WOOD});
  out.breaches=out.weakPoints;
  for(const b of out.weakPoints)sim.registerWeakPoint(b.x,b.y,b.width,b.height);
  if(out.weakPoints.length){
    const b=out.weakPoints[0];out.testSpot={x:b.x-12,y:b.y+44,aimX:b.x+8,aimY:b.y+1};
  }
  for(let y=2;y<62;y++){
    const i=(s.wall.y+y)*1600+s.wall.x+((y>>2)%4);w.colorRGBA[i]=0xff514951;
  }
  for(let x=1;x<=38;x++)w.bgColorRGBA[(s.wall.y+18+(x>21?4:0))*1600+s.wall.x-x]=0xff335776;
  yield 'route';
  groundExit(w,out);
  reinforceDungeon(w, out);
  registerOneWayPlatforms(w,out.oneWayPlatforms);
  sim.dirty.curr.rect(0,0,1599,959);sim.changed=true;
  if(placed){
    yield 'validation';
    let accessible=false;
    const validation=validateDungeonMap(w,out,poses=>{accessible=reachableRoom(placed,poses);});
    // A branch can leave the exit reachable but split the common air return behind a vent.
    // Reject the entire draft in that case, never patch a hole into the sealed bell.
    const split=biome==='CORROSIVE' && computeBiomeMorphometrics(binaryBiomeTiles(w)).sealedVentChambers<
      g.devices.filter(d=>d.kind==='vent').length;
    const unsupported=naturalBasinReadings(w).some(b=>
      b.width>=24 && b.height>=7 && b.groundedColumns<.88*b.wetColumns);
    if(!validation.valid||!accessible||split||unsupported){
      const failed=Object.keys(validation).filter(key=>validation[key as keyof typeof validation]===false);
      const why=!accessible?'unreachable':split?'split return':unsupported?'unsupported pool':failed.join(',');
      const reason=placed.id+': '+why;
      return yield* grammarSteps(sim,seed,depth,biome,mutators,art,reason);
    }
    out.blueprintIds.push(placed.id);
    out.blueprintPlacement=placed;
  }else out.blueprintFallback=fallback??'no compatible site';
  return out;
}

/** Position optional rewards on actual reachable floor poses, never an abstract cell centroid. */
export function attachGrammarRewards(w:SimulationEngine['world'],layout:TowerLayout,poses:readonly Point[]){
  const grammar=layout.grammar;if(!grammar)return;
  const blocked=[layout.spawn,layout.exit,...layout.enemies,...layout.chests,...(layout.entities??[])];
  const anchors:Point[]=[];
  for(const fraction of [0.39,0.76]){
    let winner:Point|undefined,best=-Infinity;
    for(const p of poses){
      const q={x:p.x,y:p.y-7};
      if (layout.depth === 1 && q.x >= layout.spawn.x && q.x <= layout.spawn.x + 180 &&
          Math.abs(q.y - layout.spawn.y) < 31) continue;
      if(anchors.some(a=>Math.hypot(q.x-a.x,q.y-a.y)<100))continue;
      if(blocked.some(a=>Math.hypot(q.x-a.x,q.y-a.y)<28))continue;
      let ok=true;
      for(let j=-12;j<=5&&ok;j+=2)for(let i=-11;i<=11;i+=2)
        if(w.mat[(q.y+j)*w.width+q.x+i]!==M.AIR){ok=false;break;}
      if(!ok)continue;
      const min=Math.min(...blocked.map(a=>Math.hypot(q.x-a.x,q.y-a.y)),100);
      const s=min-Math.abs(q.y/w.height-fraction)*130-Math.abs(q.x/w.width-(1-fraction))*15;
      if(s>best){winner=q;best=s;}
    }
    if(!winner)throw Error('No reachable side-contract anchor');
    anchors.push(winner);
  }
  const box=(p:Point)=>({x:p.x-9,y:p.y-8,width:18,height:16});
  grammar.branchRoom=box(anchors[0]);grammar.challengeRoom=box(anchors[1]);
  layout.chests.unshift(...anchors);
}
