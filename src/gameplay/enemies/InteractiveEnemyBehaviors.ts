import * as M from '../../core/materials';
import type { SimulationEngine } from '../../core/SimulationEngine';
import { FOUNDATION } from '../../core/TerrainHardness';
import type { Enemy } from '../EnemyBody';
import type { Player } from '../Player';
import type { BoltPool } from '../EnemyBolts';
import { enemyLineOfSight, hard, moveEnemy, put } from '../EnemyTerrain';
import { speciesBook, type ResponseState } from './BiomeInteractiveEnemies';
import { changeCell, contacts, discharge, repair, ventGas } from './FieldContacts';
import { rupture } from './InteractiveHits';

type Cue = (type:'stone'|'hiss'|'frost',x:number,y:number)=>void;
export const WINDUP = 36;

function wave(s: SimulationEngine, x: number, y: number) {
  const w = s.world;
  // Stop a ray at the first brittle face; no sound through intact stone or protected foundations.
  for (let d = 0; d < 56; d++) {
    const a = Math.cos(d*Math.PI/28), b = Math.sin(d*Math.PI/28);
    for (let r = 1; r < 33; r++) {
      const u = x + Math.round(a*r), v = y + Math.round(b*r), i = v*w.width+u;
      if (w.isBedrock(u,v) || (w.flags[i]&FOUNDATION)) break;
      const m = w.mat[i];
      if (m === M.GLASS || m === M.ICE || m === M.ROCK || m === M.CRYSTAL) {
        if (s.particles.lift(i,a*2,b*2)) s.changed = true;
        break;
      }
      if (m !== M.AIR && M.phase[m] === M.SOLID) break;
    }
  }
  s.airflow.impulse(x,y,28,.8);
}

function spit(s: SimulationEngine, x: number, y: number, dx: number, dy: number, m: number) {
  const length = Math.max(1,Math.hypot(dx,dy)), w = s.world;
  if (w.isBedrock(x,y) || w.mat[y*w.width+x] !== M.AIR) return;
  put(s,x,y,m);
  s.particles.lift(y*w.width+x,dx/length*2.8,dy/length*2.8-length*.018);
}

function attack(s: SimulationEngine, p: Player, e: Enemy, r: ResponseState, bolts: BoltPool,
  x: number, y: number, dx: number, dy: number, distance: number) {
  const kind = r.kind;
  e.timer = 94;
  switch (kind) {
    case 'arcing_hydra': discharge(s,e); return;
    case 'marsh_gas_cyst':
      ventGas(s,x,y);
      s.airflow.wake(x,y,e.lastSide*.6,-.15);
      if (distance <= 14) p.hurt(4,speciesBook[kind].name);
      return;
    case 'alkaline_spore_sac':
      for (let i = -2; i <= 2; i++) spit(s,x+i,y,dx,dy+i*2,i%2 ? M.STICKY_TAR : M.ALKALI);
      return;
    case 'acid_drip_leech':
      for (let i = -1; i <= 1; i++) spit(s,x+i,y,dx,dy,M.ACID);
      return;
    case 'resonant_tuning_warden':
      wave(s,x,y);
      if (distance < 33) p.hurt(9,speciesBook[kind].name);
      return;
    case 'refracting_prism_wraith':
      if (!r.clouded) bolts.fire(x,y,dx*3/distance,dy*3/distance,false,speciesBook[kind].name);
      return;
    case 'mag_lev_hammerguard':
      e.vy = 3.5;
      e.vx = .9*e.lastSide;
      break;
    default:
      e.vx += 1.9*e.lastSide;
      e.vy -= 1.1;
  }
  if (distance <= 15) p.hurt(kind === 'mag_lev_hammerguard' ? 12 : 6,speciesBook[kind].name);
}

function steer(s: SimulationEngine, e: Enemy, r: ResponseState, sees: boolean, dy: number, liquid: number) {
  const kind = r.kind;
  if (!r.rush) {
    const speed = r.deep ? 1.7 : kind === 'supercooled_brittle_spider' ? .97 : .58;
    const drive = sees && !r.crash ? e.lastSide*speed : 0;
    e.vx = kind === 'mag_lev_hammerguard' ? drive : e.vx*.82+drive*.18;
  }
  if (r.crash) e.vy = Math.min(4,Math.max(.85,e.vy+.28));
  else if (kind === 'acid_drip_leech') {
    e.vx = 0;
    e.vy = hard(s,e.x+e.width/2,e.y-1) ? 0 : -.9;
  } else if (kind === 'mag_lev_hammerguard' || kind === 'refracting_prism_wraith') {
    const offset = kind === 'mag_lev_hammerguard' ? 8 : 0;
    const target = sees ? Math.max(-.85,Math.min(.85,(dy-offset)*.055)) : Math.sin(e.tick*.07)*.16;
    e.vy = e.vy*.8+target*.2;
  } else if (kind === 'arcing_hydra') e.vy = e.vy*.76 + .1-liquid*.34;
  else if (kind === 'ballast_lurker' && liquid > .35) e.vy = e.vy*.85 + Math.sign(dy)*.08;
  else e.vy = Math.min(3,(e.vy+.1)*(1-liquid*.18));
  const prior = e.vx;
  moveEnemy(s,e);
  if (r.crash && e.vy === 0) {
    const reason = kind === 'ballast_lurker' ? '环境气囊坠毁' : '环境涡流坠毁';
    rupture(e,kind === 'acid_drip_leech' ? '环境坠落' : reason);
  } else if (r.rush > 0) {
    r.rush--;
    if (prior*e.vx < 0) rupture(e,kind === 'mag_lev_hammerguard' ? '环境电弧撞击' : '环境过压撞击');
  }
}

function iceTrail(s: SimulationEngine, p: Player, x: number, foot: number) {
  const w = s.world;
  for (let i = x-3; i <= x+3; i++) {
    const k = foot*w.width+i;
    if (w.isBedrock(i,foot)) continue;
    if (w.mat[k] === M.WATER) changeCell(s,i,foot,M.ICE);
    if (w.mat[k] === M.ICE && Math.abs(p.y+p.height-foot) < 2 && i >= p.x && i < p.x+p.width)
      p.stains.tarTicks = Math.max(24,p.stains.tarTicks);
  }
}

export function stepInteractive(s: SimulationEngine, p: Player, e: Enemy, r: ResponseState, sees: boolean,
  liquid: number, bolts: BoltPool, warn?: Cue) {
  const x = Math.floor(e.x+e.width/2), y = Math.floor(e.y+e.height/2);
  const dx = p.x+p.width/2-x, dy = p.y+p.height/2-y, d = Math.max(1,Math.hypot(dx,dy));
  const kind = r.kind;
  if (kind === 'marsh_gas_cyst' && e.tick%30 === 1 && d < 150) ventGas(s,x,y);
  contacts(s,e,r,x,y,liquid);
  if (e.dead) return;
  if (r.reflected) {
    bolts.fire(x,y,4*r.reflected,dy*4/d,false,speciesBook[kind].name);
    r.reflected = 0;
  }
  if (kind === 'supercooled_brittle_spider') iceTrail(s,p,x,Math.floor(e.y+e.height));
  if (kind === 'crucible_solderer' && e.tick%50 === 1 && d < 160) repair(s,p,r,x,y);
  if (kind === 'acid_drip_leech' && sees && e.tick%45 === 1) {
    const b = Math.floor(e.y+e.height);
    if (s.world.mat[b*s.world.width+x] !== M.OIL) put(s,x,b,M.ACID);
  }
  const mobile = sees && !e.stains.stunTicks && !r.crash && !r.rush;
  if (mobile && !e.turn) e.lastSide = Math.sign(dx) || e.lastSide;
  if (!mobile || (kind === 'refracting_prism_wraith' && r.clouded)) e.charge = 0;
  else if (e.timer <= 0) {
    if (!e.charge) {
      e.charge = WINDUP;
      const cue = kind === 'supercooled_brittle_spider' ? 'frost' : kind === 'marsh_gas_cyst' ? 'hiss' : 'stone';
      warn?.(cue,x,y);
    }
    if (--e.charge === 0) attack(s,p,e,r,bolts,x,y,dx,dy,d);
  }
  steer(s,e,r,mobile,dy,liquid);
}

/** Bounded chain walk. Every death releases its load once, before the ordinary journal admits it. */
export function releaseReaction(s: SimulationEngine, mobs: readonly Enemy[], p: Player) {
  for (let pass = 0; pass < mobs.length; pass++) {
    let again = false;
    for (const e of mobs) {
      const r = e.response;
      if (!e.dead || !r || r.released) continue;
      r.released = true;
      const x = Math.floor(e.x+e.width/2), y = Math.floor(e.y+e.height/2);
      const acid = r.kind === 'acid_drip_leech', oil = e.fatalSource === '环境冻油燃烧';
      const boiling = e.fatalSource === '环境酸碱沸腾' || e.fatalSource === '环境急冷';
      if (acid || oil || boiling) {
        for (let a = -6; a <= 6; a++) for (let b = -1; b <= 1; b++) {
          put(s,x+a,y+b,acid ? M.ACID : boiling ? M.STEAM : M.OIL);
          if (oil && !s.world.isBedrock(x+a,y+b)) s.chemistry.ignite((y+b)*s.world.width+x+a);
        }
        if (oil) put(s,x,y-2,M.FIRE);
      }
      if (e.fatalSource !== '环境短路气爆' && e.fatalSource !== '环境背罐殉爆') continue;
      again = true;
      s.atmosphere.vaporFlash(x,y);
      s.atmosphere.quenchPulse(x,y,3);
      put(s,x,y,M.FIRE);
      for (const other of mobs) {
        if (other.dead) continue;
        const a = other.x+other.width/2, b = other.y+other.height/2, d = Math.hypot(a-x,b-y);
        if (d < 29 && enemyLineOfSight(s,x,y,a,b)) other.hurt(42*(1-d/29),'环境爆燃');
      }
      if (Math.hypot(p.x-x,p.y-y) < 23 && enemyLineOfSight(s,x,y,p.x,p.y)) p.hurt(13,speciesBook[r.kind].name);
    }
    if (!again) break;
  }
}
