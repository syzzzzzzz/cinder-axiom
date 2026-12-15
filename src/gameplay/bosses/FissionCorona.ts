import type { SimulationEngine } from '../../core/SimulationEngine';
import * as M from '../../core/materials';
import { DEBRIS } from '../../physics/ParticlePool';
import type { Shot } from '../ShotPool';
import type { Player } from '../Player';
import { enemyLineOfSight, put } from '../EnemyTerrain';
import type { Corona } from './AbyssBossVariants';

type Moving = { x:number; y:number; vx:number; vy:number };
const metal = (m: number) => m === M.IRON || m === M.COPPER || m === M.SOLDER || m === M.MAGNET ||
  m === M.METAL;
function pull(a: Moving, x: number, y: number, force: number) {
  const dx = x-a.x, dy = y-a.y, d = Math.max(1,Math.hypot(dx,dy));
  if (force < 0) {
    a.vx = force*dx/d;
    a.vy = force*dy/d;
  } else {
    a.vx = .91*a.vx + dx/d*force;
    a.vy = .91*a.vy + dy/d*force;
  }
}

function magneticSurge(s: SimulationEngine, shots: readonly Shot[], x: number, y: number,
  c: Corona, force: number) {
  const pool = s.particles;
  for (let j = 0; j < pool.count; j++) {
    const i = pool.active[j];
    if (pool.kind[i] !== DEBRIS || !metal(pool.mat[i])) continue;
    const dx = x-pool.x[i], dy = y-pool.y[i], d = Math.max(1,Math.hypot(dx,dy));
    pool.vx[i] = (force < 0 ? 0 : .9*pool.vx[i])+dx*force/d;
    pool.vy[i] = (force < 0 ? 0 : .9*pool.vy[i])+dy*force/d;
    c.deflections++;
  }
  for (const shot of shots) if (shot.rig?.CHASSIS === 'rail' || shot.rig?.PAYLOAD === 'iron') {
    pull(shot,x,y,force);
    c.deflections++;
  }
  for (const body of s.explosions.rigid?.bodies ?? []) {
    for (let i = 0; i < body.n; i++) if (metal(body.mat[i])) {
      body.rest = 0;
      pull(body,x,y,force);
      c.deflections++;
      break;
    }
  }
}

function castMetal(s: SimulationEngine, x: number, y: number, c: Corona) {
  const w = s.world;
  for (let d = -1; d <= 1; d+=2) for (let k = -2; k <= 2; k++) {
    const u = x+d*42, v = y+11+k, i = v*w.width+u;
    if (w.isBedrock(u,v) || w.mat[i] !== M.AIR) continue;
    put(s,u,v,M.MOLTEN_METAL);
    if (s.particles.lift(i,d*2.35,k*.34)) c.jets++;
  }
}

/** Only measured alternating flux steers the live metal packets; hitting a dry radiator does not count. */
export function focusFlux(c: Corona, rate: number) {
  if (!Number.isFinite(rate) || Math.abs(rate) <= .28) return;
  c.focus = 88;
  c.sign = Math.sign(rate);
}

function recycle(s: SimulationEngine, p: Player, x: number, y: number, c: Corona) {
  const pool = s.particles;
  for (let j = 0; j < pool.count; j++) {
    const i = pool.active[j];
    if (pool.kind[i] !== DEBRIS) continue;
    const m = pool.mat[i], u = pool.x[i], v = pool.y[i];
    if (m === M.STEAM || m === M.MOLTEN_METAL) {
      if (Math.abs(u-p.x-3)<4 && Math.abs(v-p.y-6)<7)
        p.hurt(m === M.STEAM ? 8 : 13,m === M.STEAM ? '日冕蒸汽' : '日冕熔金');
    }
    if (!c.focus || m !== M.MOLTEN_METAL) continue;
    const dx = x+c.sign*31-u, dy = y+11-v, d = Math.max(1,Math.hypot(dx,dy));
    if (d > 125 || !enemyLineOfSight(s,u,v,x+c.sign*31,y+11)) continue;
    if (d < 5) {
      c.exposed = 120;
      c.returns++;
      // Consume the flux window, not the material. The solver keeps the molten parcel and its heat.
      c.focus = 0;
      pool.vx[i] = c.sign*2;
      pool.vy[i] = 1.5;
      s.thermal.depositEnergy(x+c.sign*31,y+11,240);
    } else {
      pool.vx[i] = dx/d*3.2;
      pool.vy[i] = dy/d*3.2-.13;
    }
  }
  if (c.focus) c.focus--;
}

function vaporize(s: SimulationEngine, p: Player, x: number, y: number, c: Corona) {
  const w = s.world;
  let jets = 0;
  // Sweep alternating rows. Count only actual evaporation; dry air cannot create a water barrage.
  for (let b = y-92+(c.age%4); b <= y+92 && jets < 12; b+=4) {
    for (let a = x-92; a <= x+92 && jets < 12; a++) {
      const i = b*w.width+a;
      if (w.mat[i] !== M.WATER || w.isBedrock(a,b) || (a-x)**2+(b-y)**2>92**2) continue;
      if (c.exposed && (a-x)**2+(b-y)**2<40**2) continue;
      w.reactAt(a,b,M.STEAM,true);
      w.temp[i] = 360;
      s.dirty.touch(a,b);
      s.changed = true;
      if (!jets) s.atmosphere.quenchPulse(a,b,4);
      const dx = p.x+3-a, dy = p.y+6-b, d = Math.max(1,Math.hypot(dx,dy));
      if (s.particles.lift(i,dx*4/d,dy*4/d-1)) c.steam++;
      jets++;
    }
  }
}

export function stepCorona(s: SimulationEngine, p: Player, shots: readonly Shot[],
  x: number, y: number, c: Corona) {
  c.age++;
  const stage = (c.age-1)%210;
  if (!stage) c.cycles++;
  if (stage <= 54) magneticSurge(s,shots,x,y,c,stage===54 ? -6 : .72);
  if (stage < 84 && stage%6 === 0) {
    for (let i = 0; i < 12; i++) {
      const u = x-168+i*28+(i*17+c.age*7)%26, v = y-104;
      if (!s.world.isBedrock(u,v) && s.world.mat[v*s.world.width+u] === M.AIR) {
        put(s,u,v,M.OIL);
        c.rain++;
      }
    }
  }
  if (c.exposed) c.exposed--;
  if (stage%42 === 0) castMetal(s,x,y,c);
  recycle(s,p,x,y,c);
  if (c.age%9 === 1) vaporize(s,p,x,y,c);
}

export function crack(s: SimulationEngine, x: number, y: number, c: Corona) {
  if (!c.exposed) return false;
  const w = s.world;
  for (let v = y-38; v <= y+38; v++) for (let u = x-38; u <= x+38; u++) {
    const i = v*w.width+u, m = w.mat[i];
    if (!(m === M.CRYO_GEL || m === M.WATER && w.temp[i] < 70) || (u-x)**2+(v-y)**2>38**2) continue;
    w.reactAt(u,v,m===M.CRYO_GEL ? M.COLD_NITROGEN : M.STEAM,true);
    s.dirty.touch(u,v);
    s.changed = true;
    s.atmosphere.quenchPulse(u,v,5);
    c.exposed = c.focus = 0;
    c.cracks++;
    return true;
  }
  return false;
}

export function drawCorona(c: CanvasRenderingContext2D, state: Corona) {
  const stage = (state.age-1)%210;
  c.fillStyle = state.exposed ? '#86f5fd' : state.focus ? '#f5b0ff' : '#ffac47';
  for (const sign of [-1,1]) {
    c.fillRect(sign*31-3,5,6,12);
    c.fillRect(sign*31-5,10,10,2);
  }
  if (stage < 68) for (let j = 0; j < 48; j++) {
    const a = j*Math.PI/24+state.age*.04, d = stage < 54 ? 94-stage : 40+(stage-54)*6;
    c.fillRect(Math.round(Math.cos(a)*d),Math.round(Math.sin(a)*d),3,2);
  }
}
