import { journeyPosition } from './JourneyProgress';
import { PhysicalBoss } from './PhysicalBoss';
import { stations } from './DungeonRigging';
import type { DungeonLab } from './DungeonLab';
import type { Enemy } from './EnemyBody';
import { reducedMotion } from '../ui/MotionPreference';

export type Encounter = { x: number; y: number; cleared?: boolean; routeAt?:number;
  optional?:true; supplemental?:true; patrol?:true;
  flare?: { x: number; y: number; vx: number; vy: number; tick: number } };
export type Objective = { x: number; y: number; kind: 'camp' | 'exit' | 'loot' | 'boss' | 'workshop' };

/** Aim at an actual surviving enemy, not an empty patrol centre. The exit remains available
 * even when the player deliberately bypasses a group. */
export function wayfinderTarget(d: DungeonLab, reward = true): Objective {
  const p = d.wizard.player;
  const px = p.x + 3, py = p.y + 6;
  let nearest = Infinity;
  const path=d.tower?.journey??[];
  const progress=journeyPosition(path,{x:px,y:py});
  const ahead=(x:number,y:number) => {
    if(!path.length)return true;
    const q=journeyPosition(path,{x,y});
    return q.at>=progress.at-90 && q.offset<120;
  };
  const target: Objective = { kind: 'exit', x: d.layout.exit.x + d.layout.exit.width / 2,
    y: d.layout.exit.y + d.layout.exit.height / 2 };
  function consider(kind: Objective['kind'], x: number, y: number) {
    const distance = (px-x)**2 + (py-y)**2;
    if (distance >= nearest) return;
    nearest = distance;
    target.kind = kind; target.x = x; target.y = y;
  }
  if (d.boss && !d.boss.dead) {
    const q = d.boss instanceof PhysicalBoss ? d.boss.supplyTarget(p, false) : undefined;
    return { kind: 'boss', x: q?.x ?? d.boss.x, y: q?.y ?? d.boss.y };
  }
  if (d.tower?.cathedral) {
    for (const q of Object.values(d.tower.cathedral.portals)) consider('exit', q.x+q.width/2, q.y+q.height/2);
    return target;
  }
  const forwardCamps=d.tower?.encounters?.map((q,i)=>({q,i})).filter(({q})=>!q.cleared&&!q.optional&&
    (q.routeAt===undefined?ahead(q.x,q.y):q.routeAt>=progress.at-90))
    .sort((a,b)=>(a.q.routeAt??a.i)-(b.q.routeAt??b.i));
  const nextCamp=path.length?forwardCamps?.[0]?.i:undefined;
  for (const e of d.enemies.audioTargets) {
    if (e.dead || (d.tower?.encounters && e.encounter === undefined)) continue;
    if(path.length&&(d.tower?.encounters?e.encounter!==nextCamp:!ahead(e.x,e.y)))continue;
    consider('camp', e.x + e.width/2, e.y + e.height/2);
  }
  const workshop = stations(d)[1];
  if (workshop && (workshop.camp < 0 || d.tower?.encounters?.[workshop.camp]?.cleared) &&
      !d.run.workshopVisited && ahead(workshop.x,workshop.y)) {
    consider('workshop', workshop.x, workshop.y);
  }
  const core=d.tower?.coreCache;
  if(core&&d.tower){
    const chest=d.tower.chests.findIndex(q=>q.x===core.x&&q.y===core.y);
    if(chest>=0&&!d.chestOpened(chest)&&ahead(core.x,core.y)&&
        (target.kind==='exit'||journeyPosition(path,core).at<journeyPosition(path,target).at)){
      target.kind='loot';target.x=core.x;target.y=core.y;
      nearest=(px-core.x)**2+(py-core.y)**2;
    }
  }
  // Once the player has left a drop behind it should not keep pulling them back indefinitely.
  if (reward) for (const q of d.gear.items) {
    if (q.beacon && Math.abs(px-q.x) < d.camera.width && Math.abs(py-q.y) < d.camera.height)
      consider('loot', q.x, q.y);
  }
  const side=d.tower?.escapeTrail;
  if(side){
    const s=journeyPosition(side.path,{x:px,y:py});
    if(s.at>80&&s.offset+35<progress.offset&&s.offset<100){
      target.kind='exit';target.x=side.portal.x+side.portal.width/2;target.y=side.portal.y+side.portal.height/2;
    }
  }
  return target;
}

export function clearEncounter(d: DungeonLab, e: Enemy) {
  if (e.encounter === undefined || !e.dead) return;
  const camp = d.tower?.encounters?.[e.encounter];
  if (!camp || camp.cleared || d.enemies.audioTargets.some(q => q.encounter === e.encounter && !q.dead)) return;
  camp.cleared = true;
  const next = wayfinderTarget(d, false), x = e.x + e.width / 2, y = e.y + e.height / 2;
  const length = Math.max(1, Math.hypot(next.x - x, next.y - y));
  camp.flare = { x, y, vx: (next.x - x) / length, vy: (next.y - y) / length, tick: d.sim.ticks };
  return camp.patrol?undefined:camp;
}

export function drawEncounterTrail(d: DungeonLab, c: CanvasRenderingContext2D) {
  const camps = d.tower?.encounters;
  if (!camps) return;
  const quiet = reducedMotion();
  c.save();
  for (const e of d.enemies.audioTargets) {
    if (e.dead || e.encounter === undefined || !e.onWatch) continue;
    const x = Math.round(e.x + e.width / 2), y = Math.round(e.y - 5);
    c.fillStyle = '#341924'; c.fillRect(x-3, y-1, 7, 3);
    c.fillStyle = '#ff9564'; c.fillRect(x-2, y, 5, 1); c.fillRect(x-1, y+1, 3, 1);
  }
  for (const q of camps) {
    const f = q.flare;
    if (!f) continue;
    const t = d.sim.ticks - f.tick;
    if (t < 0 || t >= 48) continue;
    for (let i = 0; i < 11; i++) {
      const a = t - i * 1.6;
      if (a < 0 || a > 32) continue;
      const offset = (quiet ? 12 : 82) * a / 32, spread = Math.sin(2.4*i + a*.12)*4;
      c.globalAlpha = Math.min(1, (32-a)/11);
      c.fillStyle = i % 2 === 0 ? '#fff8bf' : '#ffbf54';
      c.fillRect(Math.round(f.x + f.vx*offset - f.vy*spread),
        Math.round(f.y - 7 + f.vy*offset + f.vx*spread), 1 + (i%3===0 ? 1 : 0), 2);
    }
  }
  c.restore();
}
