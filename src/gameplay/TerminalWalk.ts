import type { GridWorld } from '../core/GridWorld';
import { AIR,STONE } from '../core/materials';
import { terminalLandings, terminalSurvey } from './MapValidator';
import { dressExitApron, exitApron, exitLanding, portalAtLanding } from './DungeonLandings';
import type { TowerLayout,TowerRect } from './TowerGen';

type Point={x:number;y:number};
type Annex={secret:Point;wall:TowerRect & {side:-1|1};chamber:TowerRect};
const overlaps=(a:TowerRect,b:TowerRect)=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;

/** Resolve sub-tile footing against the real raster, including basins, not the empty room centroid.
 * The treasury must meet an accessible walk at a real landing; never waive the closed/open door tests. */
export function finishTerminalWalk(w:GridWorld,d:TowerLayout,s:Annex){
  const l=d.landmark!,walks:TowerRect[]=[];
  const survey = terminalSurvey(w,d.spawn,d.oneWayPlatforms);
  const poses = survey(d.exit);
  const inLandmark=(p:Point)=>p.x>=l.x&&p.x<l.x+l.width&&p.y>=l.y&&p.y<l.y+l.height+16;
  const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
  if(poses.length){
    const q=poses.filter(p=>inLandmark(p)&&dist(p,d.exit)<260)
      .sort((a,b)=>dist(a,d.exit)-dist(b,d.exit))[0];
    if(q){d.exit.x=q.x;d.exit.y=q.y-6;}
  }
  const face={x:s.wall.x-8,y:s.wall.y+s.wall.height-7};
  const inaccessible = survey(face);
  if(!inaccessible.length)return walks;
  const forbidden:TowerRect[]=[...d.pools,...d.weakPoints.map(p=>({...p,height:100})),
    ...d.enemies.map(e=>({...e,width:16,height:16})),...d.chests.map(e=>({...e,width:4,height:4})),
    ...(d.entities??[]).map(e=>({...e,width:8,height:12})),
    ...(d.biomeDevices??[]).map(dev=>dev.kind==='vent'?dev.chamber:{x:dev.x-15,y:dev.y-15,width:60,height:96})];
  const cand=inaccessible.filter(q=>inLandmark(q)&&dist(q,d.exit)<280)
    .sort((a,b)=>dist(a,d.exit)-dist(b,d.exit));
  for(const q of cand)for(const side of [-1,1] as const){
    const wx=side===-1?q.x+12:q.x-28,wy=q.y-64;
    const box={x:side===-1?wx:wx-64,y:wy-7,width:80,height:78};
    if(box.x<32||box.x+box.width>=w.width-32||box.y<48||box.y+box.height>=w.height-48)continue;
    if(forbidden.some(r=>overlaps(box,r)))continue;
    if(overlaps(box,{x:d.exit.x-4,y:d.exit.y-12,width:8,height:16}))continue;
    const ix=side===-1?wx+16:wx-58;
    for(let y=box.y;y<box.y+box.height;y++)for(let x=box.x;x<box.x+box.width;x++){
      const air=x>=ix&&x<ix+58&&y>=wy&&y<wy+64;
      w.set(x,y,air?AIR:STONE);
    }
    const outerX=side===-1?wx-12:wx+16;
    for(let y=q.y-22;y<q.y+4;y++)for(let x=outerX;x<outerX+12;x++)w.set(x,y,y<q.y?AIR:STONE);
    Object.assign(s.wall,{x:wx,y:wy,width:16,height:64,side});
    Object.assign(s.secret,{x:ix+29,y:q.y-7});
    Object.assign(s.chamber,{x:ix,y:wy,width:58,height:64});
    walks.push(box,{x:outerX-8,y:q.y-25,width:28,height:31});
    return walks;
  }
  return walks;
}

/** Ground the interaction rectangle on a real reachable lip, not merely a nearby airborne waypoint. */
export function groundExit(w: GridWorld, d: TowerLayout) {
  if (exitLanding(w, d.exit)) return exitApron(d.exit);
  const r = (d.grammar ? d.landmark : undefined) ?? { x: 32, y: 48, width: w.width - 64, height: w.height - 96 };
  const target = { x: d.exit.x + d.exit.width / 2, y: d.exit.y + d.exit.height };
  const distance = (p: Point) => Math.hypot(p.x - target.x, p.y - target.y);
  const poses = terminalLandings(w, d.spawn, d.oneWayPlatforms, d.exit, true)
    .filter(p => p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height + 16 &&
      distance(p) < 260)
    .sort((a, b) => distance(a) - distance(b) || a.y - b.y || a.x - b.x);
  const forbidden = [...d.pools, ...d.weakPoints.map(p => ({ ...p, height: 80 })),
    ...d.enemies.map(p => ({ ...p, width: 16, height: 16 })), ...d.chests.map(p => ({ ...p, width: 1, height: 1 })),
    ...(d.secretWall ? [d.secretWall] : []),
    ...(d.biomeDevices ?? []).map(p => p.kind === 'vent' ? p.chamber : {
      x: p.x - 16, y: p.y - 16, width: 64, height: 112,
    })];
  for (const reshape of [false, true]) for (const p of poses) {
    const portal = portalAtLanding(d.exit, p), apron = exitApron(portal);
    if (forbidden.some(reserved => overlaps(apron, reserved))) continue;
    if (reshape ? !dressExitApron(w, portal) : !exitLanding(w, portal)) continue;
    Object.assign(d.exit, portal);
    return apron;
  }
}
