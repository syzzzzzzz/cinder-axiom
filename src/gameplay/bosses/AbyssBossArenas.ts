import type { SimulationEngine } from '../../core/SimulationEngine';
import * as M from '../../core/materials';
import type { TowerLayout } from '../TowerGen';
import { registerOneWayPlatforms } from '../Player';
import { hallBox, nodeFixture, nodeX, poolFixture } from '../PhysicalBossHall';
import { assertBossLandings } from '../DungeonLandings';
import { reinforceDungeon } from '../DungeonFoundations';
import { brushes, ink } from '../DungeonBackdrop';
import type { AbyssBossId } from './AbyssBossVariants';

export const arenas = {
  pascal_hydro_titan: ['AbyssSluiceArena', '深渊闸压仓', 'FLOODED'],
  crucible_fission_corona: ['FissionRingArena', '裂变环室', 'FOUNDRY'],
  faraday_superconducting: ['CapacitorWellArena', '电容深井', 'FROZEN_VAULT'],
} as const;

export function abyssArena(s: SimulationEngine, depth: number, id: AbyssBossId): TowerLayout {
  const [arena, title, biomeId] = arenas[id];
  s.resize(1600, 960);
  const w = s.world, well = arena === 'CapacitorWellArena', ring = arena === 'FissionRingArena';
  const left = well ? 532 : ring ? 264 : 408, right = 1600 - left, top = well ? 144 : ring ? 212 : 384;
  const spawn = { x: left + 34, y: well ? 428 : ring ? 396 : 638 };
  const portals = { victory: { x: 636, y: 851, width: 44, height: 29 },
    abyss: { x: 920, y: 851, width: 44, height: 29 } };
  const anchors = ring ? [680,800,920].map(x => ({x,y:336})) : nodeX.map(x => ({x,y:704}));
  const t: TowerLayout = {
    arena, title, depth, biomeId, spawn, rooms: [{ x: left, y: top, width: right-left, height: 880-top }],
    cathedral: { station: {x:spawn.x+24,y:spawn.y+5}, anchors, gates: [], portals },
    testSpot: {...spawn,aimX:800,aimY:610}, exit: portals.abyss, chests: [], enemies: [], fixtures: [],
    entities: [], weakPoints: [], metalNodes: [], dripNodes: [], pools: [], oneWayPlatforms: [],
  };
  const box = hallBox.bind(null,s);
  const bg = brushes(w), edge = ink(well ? [30,90,118] : ring ? [133,64,35] : [44,93,91]);
  bg.rect(left, top, right-left, 880-top, ink(well ? [11,17,43] : ring ? [35,15,18] : [8,29,36]));
  box(left-12,top-12,right-left+24,12,M.OBSIDIAN);
  box(left-12,880,right-left+24,12,M.OBSIDIAN);
  for (const x of [left-12,right]) box(x,top,12,880-top,M.OBSIDIAN);
  box(left,spawn.y+12,100,7,M.STONE);
  function seal(x:number,y:number,width:number,height:number,material:number) {
    box(x,y,width,height,material);
    t.weakPoints.push({x,y,width,height,material});
    s.registerWeakPoint(x,y,width,height);
  }
  function tank(x:number,y:number,width:number,height:number,material:number) {
    box(x-4,y,width+8,height+4,M.CERAMIC);
    box(x,y,width,height,material);
    t.pools.push({x,y,width,height,material});
  }
  for (let side=0;side<2;side++) {
    const at = (x:number,width=0) => side ? 1600-x-width : x;
    for (let y=spawn.y+61, i=0;y<852;y+=48,i++) {
      const x = at(left+36+(i%2)*55,62);
      box(x,y,62,4,well ? M.COPPER : M.OBSIDIAN);
      bg.line(x,top,x,y,edge);
    }
    if (well) {
      const x=at(588);
      for (const dx of [-12,12]) box(x+dx,top,3,255,M.COPPER);
      tank(at(672,42),555,42,45,M.BRINE);
      seal(at(686,12),600,12,4,M.GLASS);
      box(at(568,26),716,26,6,M.OBSIDIAN);
    } else if (ring) {
      for (const radius of [230,366]) {
        for (let k=0;k<=156;k++) {
          const a=k*.02, x=at(800-Math.round(radius*Math.sin(a))), y=520+Math.round(230*Math.cos(a));
          bg.rect(x-4,y-4,8,8,edge);
          if (k>52 && k<98) box(x,y,4,6,M.METAL);
        }
      }
      for (const y of [426,622]) {
        box(at(528,115),y,115,6,M.METAL);
        seal(at(606,9),y-40,9,40,M.CERAMIC);
      }
      tank(at(470,118),834,118,38,M.LAVA);
      tank(at(518,90),302,90,32,side ? M.CRYO_GEL : M.WATER);
      seal(at(540,40),334,40,4,M.WOOD);
    } else {
      const x=at(538,80);
      tank(x,504,80,76,M.WATER);
      seal(at(574,12),580,12,4,M.GLASS);
      box(at(568,16),584,16,7,M.COPPER);
      box(at(638,60),758,60,6,M.METAL);
      for (const y of [546,810]) {
        const a=at(510);
        bg.rect(a,y-32,3,64,edge);
        for (let dy=-32;dy<=32;dy+=8) bg.rect(a,y+dy,11,2,edge);
      }
      const pillar=at(733,20);
      seal(pillar+7,384,6,62,M.WOOD);
      box(pillar,446,20,24,M.STONE);
      box(at(572,24),824,24,32,M.OBSIDIAN);
      seal(at(572,24),856,24,24,M.GLASS);
    }
  }
  if (well) {
    for (const x of nodeX) {
      box(x-45,722,90,7,M.OBSIDIAN);
      nodeFixture(s,x);
    }
    poolFixture(s);
    t.pools.push({x:718,y:792,width:164,height:16,material:M.BRINE});
  } else if (ring) {
    for(const a of anchors) box(a.x-12,330,24,6,M.METAL);
  } else {
    const brass=ink([120,90,54]),pipe=ink([39,94,101]),lamp=ink([89,175,167]);
    for(const side of [-1,1]) {
      for(let j=0;j<4;j++){
        const x=800+side*(121+j*18);
        bg.rect(x-4,398,8,424,pipe);bg.rect(x-1,398,2,424,edge);
        for(let y=426+j*11;y<810;y+=90) {
          bg.rect(x-6,y,12,5,brass);bg.rect(x-2,y+1,4,2,lamp);
        }
      }
      for(let y=465;y<810;y+=48) bg.line(800+side*171,y,800+side*60,y+45,pipe);
      bg.rect(800+side*63,470,2,105,brass);
    }
    for(const radius of [88,93,105]) for(let k=0;k<360;k++){
      const angle=Math.PI*k/180;
      const x=800+Math.round(Math.cos(angle)*radius),y=662+Math.round(Math.sin(angle)*radius);
      bg.rect(x-1,y-1,2,2,radius===93?brass:pipe);
      if(radius===105 && !(k%10))bg.rect(x-2,y-2,4,4,k%30?edge:lamp);
    }
    box(790,372,20,12,M.AIR);
    tank(596,810,408,70,M.WATER);
    for (const x of [592,1004]) seal(x,856,4,23,M.GLASS);
    // The portal aprons must remain solid, with a free approach above them.
    for (const p of Object.values(portals)) box(p.x-3,p.y-6,50,35,M.AIR);
    for (const x of [564,1008]) box(x,880,28,6,M.AIR);
  }
  w.lockOuterShell(32,48);
  assertBossLandings(w,t.spawn,Object.values(portals));
  reinforceDungeon(w,t);
  registerOneWayPlatforms(w,[]);
  s.dirty.curr.rect(0,0,w.width-1,w.height-1);
  return t;
}
