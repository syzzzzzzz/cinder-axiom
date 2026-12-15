import { worldLabel } from '../ui/WorldLettering';
import { reinforceDungeon } from './DungeonFoundations';
import * as M from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { TowerLayout, TowerRect } from './TowerGen';
import type { Player } from './Player';
import { registerOneWayPlatforms } from './Player';
import { decorateDungeon, paintDungeonBackdrop } from './DungeonDecor';
import { paintDungeonMasonry } from './DungeonMasonry';
import { brushes, ink } from './DungeonBackdrop';
import { assertBossLandings, exitApron, lobbyApron } from './DungeonLandings';
type Point = { x: number; y: number };
export interface CathedralLayout {
  station: Point;
  anchors: Point[];
  gates: TowerLayout['weakPoints'];
  portals: { victory: TowerRect; abyss: TowerRect };
}
export function generateBossCathedral(sim: SimulationEngine, seed: string, depth = 4): TowerLayout {
  sim.resize(1600,960);
  const w = sim.world;
  const rect = (x: number,y: number,width: number,height: number,m: number) => {
    for (let j=y;j<y+height;j++) for (let i=x;i<x+width;i++) w.set(i,j,m);
  };
  rect(0,0,1600,48,M.OBSIDIAN); rect(0,912,1600,48,M.OBSIDIAN);
  rect(0,48,32,864,M.OBSIDIAN); rect(1568,48,32,864,M.OBSIDIAN);
  w.lockOuterShell(32,48);
  const portals = { victory:{x:690,y:851,width:44,height:29}, abyss:{x:866,y:851,width:44,height:29} };
  const anchors = [680,800,920].map(x=>({x,y:336}));
  const gates: TowerLayout['weakPoints'] = [], station = { x:164, y:313 };
  const out: TowerLayout = { title:'炉心大圣堂', biomeId:'FOUNDRY',depth,spawn:{x:118,y:308},exit:portals.victory,
    rooms:[{x:32,y:48,width:1536,height:272},{x:32,y:336,width:1536,height:544}],
    fixtures:[],chests:[],pools:[],enemies:[],entities:[],oneWayPlatforms:[],weakPoints:gates,metalNodes:[],
    dripNodes:[],testSpot:{x:128,y:308,aimX:550,aimY:322},cathedral:{station,anchors,gates,portals} };
  rect(32,320,1536,16,M.STONE); rect(32,880,1536,32,M.STONE);
  for (const x of [192,1344]) {
    rect(x,320,64,16,M.AIR);
    for (let j=0;j<12;j++) {
      const q={x:x+32*(j%2),y:320+j*46,width:32,height:4};
      out.oneWayPlatforms.push(q);rect(q.x,q.y,q.width,q.height,M.WOOD);
    }
  }
  for (const [left, fluid] of [[480,M.WATER],[992,M.CRYO_GEL]]) {
    rect(left-6,219,6,101,M.CRYSTAL);rect(left+144,219,6,101,M.CRYSTAL);
    rect(left,224,144,96,fluid); out.pools.push({x:left,y:224,width:144,height:96,material:fluid});
    rect(left,320,144,16,M.AIR);rect(left,320,144,4,M.WOOD);
    gates.push({x:left,y:320,width:144,height:4,material:M.WOOD});
    sim.registerWeakPoint(left,320,144,4);
  }
  // Open, physically destructible sloped collectors: the liquids need no scripted teleport.
  for (let i=0;i<=313;i++) {
    const y=340+Math.floor(i*0.57);
    rect(470+i,y,1,6,M.CRYSTAL);
    rect(1140-i,y,1,6,M.CRYSTAL);
  }
  // Pre-chilled insulated collector: its thermal mass protects the volatile coolant during the fall.
  // This is a one-time initial condition; heat from combat still propagates normally and can spoil it.
  for (let x=816;x<=1150;x++) {
    const bottom=348+Math.floor((1140-x)*0.57);
    for (let y=210;y<Math.min(545,bottom+9);y++) w.temp[y*w.width+x]=-120;
  }
  for (const a of anchors) rect(a.x-10,330,22,6,M.METAL);
  rect(154,317,22,3,M.WOOD); rect(157,315,3,2,M.CRYSTAL); rect(171,315,3,2,M.CRYSTAL);
  for (let i=0;i<3;i++) {
    const y=482+125*i, off=46*(i%2);
    for (const side of [0,1]) {
      const x=side ? 1216+off : 96+off;
      const m=i===1 ? M.WOOD : M.STONE;
      rect(x,y,268,9,m); rect(x+20,y-17,13,17,m); rect(x+235,y-26,20,26,m);
      for(let step=0;step<6;step++) rect(x+38+step*19,y-26+step*4,19,3,M.WOOD);
    }
  }
  for (const x of [418,1176]) rect(x,742,12,138,M.PRISM_CRYSTAL);
  for (const [x,d] of [[337,1],[1257,-1]] as const) {
    rect(x-4,598,8,5,M.METAL);
    out.entities!.push({kind:'V',x,y:592,dirX:d,fluidType:'OIL'});
    out.metalNodes.push({x,y:600});
  }
  paintDungeonBackdrop(w,out.rooms,'FOUNDRY',seed+'|nave');
  paintDungeonMasonry(w,'FOUNDRY');
  const {line,rect:bg} = brushes(w), iron=ink([83,64,63]), shade=ink([57,46,61]);
  for(const x of [240,480,720,960,1200]) {
    line(x,871,x,547,iron);line(x,547,x+120,383,iron);line(x+120,383,x+235,547,iron);
    bg(x-5,545,11,325,shade);bg(x-8,543,17,10,iron);
  }
  out.fixtures=decorateDungeon(w,out.rooms,'FOUNDRY',{seed,backdropAlreadyPainted:true,
    avoid:[lobbyApron(out.spawn),...Object.values(portals).map(exitApron),station,...out.pools,...out.entities!,
      {x:450,y:318,width:710,height:235}]});
  assertBossLandings(w, out.spawn, Object.values(portals));
  reinforceDungeon(w, out);
  registerOneWayPlatforms(w,out.oneWayPlatforms);
  sim.dirty.curr.rect(0,0,1599,959);sim.changed=true;
  return out;
}

export function portalAt(site: CathedralLayout, p: Player) {
  for (const key of ['victory','abyss'] as const) {
    const r = site.portals[key];
    if (!p.dead && p.x + p.width > r.x && p.x < r.x + r.width &&
      p.y + p.height > r.y && p.y < r.y + r.height) return key;
  }
}
export function drawCathedralPortals(c: CanvasRenderingContext2D, site: CathedralLayout, t: number, final = true) {
  for (const id of ['victory','abyss'] as const) {
    const p=site.portals[id], x=p.x+22, y=p.y+8;
    c.fillStyle=id==='victory'?'#ffc35f':'#ab8aea';
    c.fillRect(x-10,y+1,3,19); c.fillRect(x+8,y+1,3,19); c.fillRect(x-8,y-3,17,3);
    c.fillStyle=id==='victory'?'#9f6638':'#5f407e';
    c.fillRect(x-6,y-1,13,20);
    c.fillStyle='#f5e4ae';c.fillRect(x-3+(t>>3)%6,y+6,2,4);
    worldLabel(c, final ? '炼金核心 · 选择去向' : '战后出口 · 前往圣山', x, y - 7, 'action');
  }
}
