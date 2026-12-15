import * as M from '../../core/materials';
import { FOUNDATION } from '../../core/TerrainHardness';
import type { SimulationEngine } from '../../core/SimulationEngine';
import { hydrostaticFor } from '../../physics/HydrostaticPressure';
import type { Enemy } from '../EnemyBody';
import type { Player } from '../Player';
import { enemyLineOfSight, put } from '../EnemyTerrain';
import type { ResponseState } from './BiomeInteractiveEnemies';
import { rupture } from './InteractiveHits';

export function changeCell(s: SimulationEngine, x: number, y: number, material: number) {
  const w = s.world;
  if (w.isBedrock(x, y) || (w.flags[y*w.width+x] & FOUNDATION)) return false;
  w.reactAt(x, y, material, true);
  s.dirty.touch(x, y);
  s.changed = true;
  return true;
}

export function ventGas(s: SimulationEngine, x: number, y: number) {
  const g = s.atmosphere, w = s.world;
  for (let v = -8; v <= 4; v += 4) for (let u = -8; u <= 8; u += 4) {
    const a = x+u, b = y+v, i = b*w.width+a;
    if (w.isBedrock(a,b) || !enemyLineOfSight(s,x,y,a,b)) continue;
    if (w.mat[i] !== M.AIR && M.phase[w.mat[i]] !== M.GAS && w.mat[i] !== M.SPARK) continue;
    if (g.feedVapor(a,b,.42,true)) {
      const j = (b>>2)*g.width+(a>>2);
      g.oxygen[j] = Math.max(0, g.oxygen[j] - .13);
    }
  }
}

// The halo is wider than the body. Only a hot parcel in this cyst's connected vapour can flash it.
function gasContact(s: SimulationEngine, x: number, y: number) {
  const w = s.world, g = s.atmosphere;
  for (let b = y-8; b <= y+5; b++) for (let a = x-8; a <= x+8; a++) {
    const i = b*w.width+a, m = w.mat[i];
    if (m !== M.FIRE && m !== M.SPARK && !(w.flags[i] & (M.BURNING|M.ELECTRIC)) && !(w.temp[i] > 350))
      continue;
    if (w.isBedrock(a,b) || g.fuelAt(a,b) <= .05) continue;
    // A live spark is a solid electrical port. Trace up to, not through, its lit face.
    const n = Math.max(1,Math.abs(a-x),Math.abs(b-y));
    if (enemyLineOfSight(s,x,y,a-Math.round((a-x)/n),b-Math.round((b-y)/n))) return true;
  }
  return false;
}

/** One bounded cut through the footprint. Deep water and smoke are actual contacts, not biome flags. */
export function contacts(s: SimulationEngine, e: Enemy, r: ResponseState, x: number, y: number, liquid: number) {
  const w = s.world, kind = r.kind;
  let fire = false, hot = false, arc = false, cold = false, wet = false, oil = false, smoke = 0;
  let acid = 0, steam = false, salt = -1, magnetic = false;
  for (let b = Math.max(0,Math.floor(e.y)-1); b <= Math.min(w.height-1,e.y+e.height); b++) {
    for (let a = Math.max(0,Math.floor(e.x)-1); a <= Math.min(w.width-1,e.x+e.width); a++) {
      const i = b*w.width+a, m = w.mat[i], t = w.temp[i];
      if (m === M.FIRE || m === M.LAVA || (w.flags[i]&M.BURNING)) fire = true;
      if (t >= 350) hot = true;
      if (m === M.SPARK || (w.flags[i]&M.ELECTRIC)) arc = true;
      if (m === M.CRYO_GEL || (m === M.WATER && t < 8)) cold = true;
      if (m === M.WATER || m === M.BRINE) wet = true;
      if (m === M.OIL) oil = true;
      if (m === M.STEAM && t >= 90) steam = true;
      if (m === M.MAGNET) magnetic = true;
      if (m === M.SMOKE) smoke++;
      if (m === M.BRINE) salt = i;
      if (m === M.ACID) acid++;
    }
  }
  switch (kind) {
    case 'rock_shell_carrier':
      if (fire || hot) rupture(e,'环境热裂');
      if (r.fracture === 90) {
        for (let a = x-4; a <= x+4; a++) for (let b = y-5; b >= Math.max(0,y-24); b--) {
          const i = b*w.width+a;
          if (w.isBedrock(a,b) || (w.flags[i]&FOUNDATION)) break;
          if (w.mat[i] === M.AIR) continue;
          if ((w.mat[i] === M.ROCK || w.mat[i] === M.STONE) && s.particles.lift(i,0,2.5)) s.changed = true;
          break;
        }
      }
      if (r.fracture > 0) r.fracture--;
      break;
    case 'marsh_gas_cyst':
      if (fire || hot || arc || gasContact(s,x,y)) rupture(e,'环境短路气爆');
      break;
    case 'arcing_hydra':
      if (salt >= 0) {
        s.chemistry.energize(salt,s.ticks+1);
        rupture(e,'环境盐水短路');
      } else if ((oil || e.stains.oiled) && (fire || hot)) rupture(e,'环境油火');
      break;
    case 'ballast_lurker': {
      const hydro = hydrostaticFor(w), half = Math.floor(e.width/2);
      const flow = s.airflow.velocityX(x, y);
      const head = hydro ? hydro.pressureAt(x-half,y) - hydro.pressureAt(x+half,y) : 0;
      r.deep = liquid > .62;
      if (cold) r.crash = true;
      if (wet && (Math.abs(head) > 12 || Math.abs(flow) > 1.7)) {
        r.rush = 24;
        e.vx = (Math.abs(head) > 12 ? Math.sign(head) : Math.sign(flow)) * 3.8;
      }
      break;
    }
    case 'alkaline_spore_sac':
      if (fire || hot) rupture(e,'环境脱水脆裂');
      else if (acid >= 7) {
        s.atmosphere.quenchPulse(x,y,4);
        rupture(e,'环境酸碱沸腾');
      } else if (acid && e.tick % 6 === 1) put(s,x,y,M.ALKALI);
      break;
    case 'acid_drip_leech':
      if (magnetic || e.magneticAnchorTicks > 0) r.crash = true;
      break;
    case 'mag_lev_hammerguard':
      if (arc && !r.rush) { e.vx = -4*e.lastSide; r.rush = 36; }
      break;
    case 'crucible_solderer':
      if (cold || wet) rupture(e,'环境急冷');
      else if (fire || e.stains.burning) rupture(e,'环境背罐殉爆');
      break;
    case 'cryo_oil_leech':
      if (cold || w.temp[y*w.width+x] < 0) r.armor = Math.min(18,r.armor+.25);
      if (fire || hot) rupture(e,'环境冻油燃烧');
      break;
    case 'supercooled_brittle_spider':
      if (steam) rupture(e,'环境热冲击');
      break;
    case 'refracting_prism_wraith':
      r.clouded = smoke >= 3;
      break;
  }
}

export function repair(s: SimulationEngine, p: Player, r: ResponseState, x: number, y: number) {
  if (!r.repairs) return;
  const w = s.world;
  for (let v = -6; v <= 7; v++) for (let u = -10; u <= 10; u++) {
    const a = x+u, b = y+v, i = b*w.width+a;
    if (w.isBedrock(a,b) || w.mat[i] !== M.AIR || w.isBedrock(a-1,b-1) || w.isBedrock(a+1,b+1)) continue;
    if (a+1 > p.x && a < p.x+p.width && b+1 > p.y && b < p.y+p.height) continue;
    if (!((metal(w.mat[i-1]) && metal(w.mat[i+1])) ||
          (metal(w.mat[i-w.width]) && metal(w.mat[i+w.width])))) continue;
    if (changeCell(s,a,b,M.SOLDER)) { w.temp[i] = 158; r.repairs--; return; }
  }
}
const metal = (m: number) => m === M.METAL || m === M.SOLDER || m === M.COPPER;

// Flood along connected wet pixels only. Reusable bounded scratch, not state carried across save points.
const wetPath = new Int32Array(720);
const visited = new Set<number>();
export function discharge(s: SimulationEngine, e: Enemy) {
  const w = s.world;
  let n = 0;
  visited.clear();
  for (let v = 0; v <= e.height; v++) for (let u = 0; u < e.width; u++) {
    const a = Math.floor(e.x)+u, b = Math.floor(e.y)+v, i = b*w.width+a;
    if (w.isBedrock(a,b) || (w.mat[i] !== M.WATER && w.mat[i] !== M.BRINE)) continue;
    if (b > 0 && w.mat[i-w.width] === M.OIL) continue;
    wetPath[n++] = i;
    visited.add(i);
  }
  for (let k = 0; k < n; k++) {
    const i = wetPath[k], x = i%w.width;
    s.chemistry.energize(i,s.ticks+1);
    for (let d = 0; d < 4 && n < wetPath.length; d++) {
      if ((!d && !x) || (d === 1 && x === w.width-1)) continue;
      const j = i + (d === 0 ? -1 : d === 1 ? 1 : d === 2 ? w.width : -w.width);
      if ((w.mat[j] !== M.WATER && w.mat[j] !== M.BRINE) || visited.has(j)) continue;
      wetPath[n++] = j;
      visited.add(j);
    }
  }
}
