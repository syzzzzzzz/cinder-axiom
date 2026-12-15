import * as M from '../../core/materials';
import type { SimulationEngine } from '../../core/SimulationEngine';
import type { PhysicalBossNode } from '../PhysicalBossNode';
import { hallBox } from '../PhysicalBossHall';
import type { Rig } from '../ModularWeapons';
import type { Rings } from './AbyssBossVariants';

const ducts = [590,1008];
const central = 800, floor = 620;
export function installVents(s: SimulationEngine) {
  for (const x of ducts) {
    hallBox(s,x-8,646,18,2,M.COPPER);
    hallBox(s,x-8,662,18,2,M.COPPER);
    hallBox(s,x,648,2,14,M.WOOD);
    s.registerWeakPoint(x,648,2,14);
  }
}

export function cageImpact(r: Rings, rig: Rig) {
  if (rig.CHASSIS !== 'rail' || rig.PAYLOAD !== 'iron' || r.grounded) return;
  r.grounded = 24;
  r.jams++;
}

export function routeArc(r: Rings | undefined, amount: number, hit: string) {
  if (!r || amount <= 0 || !Number.isFinite(amount)) return false;
  if (hit !== '环境电弧' && hit !== '环境电极' && hit !== '电击' && hit !== 'CHAIN_LIGHTNING') return false;
  const lane = r.field ? 'outer' : 'inner';
  r[lane] = Math.min(100,r[lane]+Math.ceil(amount));
  r.redirected++;
  return true;
}

/** A contiguous slick above connected brine between the two existing graphite posts.
 * A dry circuit, isolated drops, oil below the bath, or a severed return path do nothing. */
function shortLayer(s: SimulationEngine) {
  const w = s.world, width = w.width;
  if (w.mat[800*width+790] !== M.GRAPHITE || w.mat[800*width+810] !== M.GRAPHITE) return false;
  let run = 0;
  for (let x = 790; x <= 810; x++) {
    let top = 799;
    if (w.mat[top*width+x] !== M.BRINE) return false;
    while (top > 779 && w.mat[(top-1)*width+x] === M.BRINE) top--;
    if (w.mat[(top-1)*width+x] === M.OIL) run = run >= 3 ? run : run+1;
    else if (run < 3) run = 0;
  }
  if (run < 3) return false;
  for (let x = 790; x <= 810; x++) s.chemistry.energize(799*width+x,s.ticks+1);
  return true;
}

/** Deposit in the original fuse, never award a broken link. The existing thermal solver and
 * PhysicalBossNode must actually melt/disconnect it before links, drops and storm advance. */
function feedback(s: SimulationEngine, nodes: PhysicalBossNode[], induced: boolean) {
  const w = s.world;
  for (const a of nodes) {
    if (a.broken) continue;
    for (let j = a.y+6; j <= a.y+9; j++) for (let i = a.x-3; i < a.x+3; i++) {
      if (w.mat[j*w.width+i] !== M.SOLDER) continue;
      const q = s.thermal.depositEnergy(i,j,310);
      if (induced) a.induction += q;
      else a.joule += q;
    }
  }
}

function air(s: SimulationEngine, r: Rings) {
  const g = s.atmosphere, w = s.world;
  if (r.age % 1500 === 0) {
    r.emp++;
    r.airTicks = 210;
    for (let y = 544; y <= 816; y += 4) for (let x = 584; x <= 1016; x += 4)
      g.oxygen[(y>>2)*g.width+(x>>2)] = 0;
    w.chunks?.wakeRect(584,544,1016,816);
    g.quenchPulse(800,620,5);
  }
  if (!r.airTicks) return;
  r.airTicks--;
  r.vents = 0;
  for (let n = 0; n < ducts.length; n++) {
    const x = ducts[n], dir = n ? -1 : 1;
    for (let y = 648; y < 662; y++) {
      const k = y*w.width+x;
      if (w.mat[k] !== M.AIR || w.mat[k+1] !== M.AIR) continue;
      r.vents |= 1<<n;
      if (r.airTicks % 6 === 0) {
        g.openVent(x,y,dir*3,0);
        s.airflow.wake(x,y,dir*3,0);
        for (let j = -10; j <= 10; j+=4) g.oxygen[((y+j)>>2)*g.width+(x>>2)] = 1;
      }
      break;
    }
  }
}

export function stepRings(s: SimulationEngine, r: Rings, nodes: PhysicalBossNode[], closed: boolean) {
  r.age++;
  r.field = (r.age%90 < 45) ? 1 : 0;
  air(s,r);
  if (!closed) { r.inner = r.outer = 0; return; }
  if (r.grounded) {
    r.grounded--;
    r.outer = Math.max(0,r.outer-6);
    if (!r.outer && r.grounded%4 === 0) feedback(s,nodes,true);
  }
  if (r.age%6 === 0 && shortLayer(s)) {
    if (r.inner > 0 && r.inner <= 25) r.shorts++;
    r.inner = Math.max(0,r.inner-25);
    if (!r.inner && r.age%18 === 0) feedback(s,nodes,false);
  }
  const p = s.particles;
  for (let u = 0; u < p.count; u++) {
    const i = p.active[u], dx = p.x[i]-central, dy = p.y[i]-floor;
    if (p.mat[i] !== M.IRON || Math.abs(dx) > 65 || Math.abs(dy) > 65) continue;
    const d = Math.hypot(dx,dy);
    if (d < 38 || d > 65) continue;
    const sign = r.field ? 1 : -1, strength = d < 51 ? -sign*r.inner : sign*r.outer;
    p.vx[i] -= dy * strength * .000038;
    p.vy[i] += dx * strength * .000038;
  }
}

export function cageHint(r: Rings) {
  if (r.airTicks) return '缺氧 · 破开两侧铜风道中的木闸';
  if (r.age%1500 > 1380) return 'EMP 即将抽氧 · 两侧木闸可通风';
  return '电弧回充 · 盐水覆油短路 / 铁轨弹卡环 / E 加装线圈';
}

export function drawCage(c: CanvasRenderingContext2D, r: Rings, closed: boolean) {
  if (!closed) return;
  for (const side of [-1,1]) {
    const strength = side === 1 ? r.outer : r.inner;
    if (!strength) continue;
    const radius = side === 1 ? 59 : 44;
    c.fillStyle = (side === 1) === !!r.field ? '#ff9977' : '#8efbff';
    for (let i = 0; i < 96; i++) {
      if (i%12 >= Math.ceil(strength*.1)+1) continue;
      const a = i*Math.PI/48+side*r.age*.016;
      c.fillRect(Math.round(Math.cos(a)*radius),Math.round(Math.sin(a)*radius),2,i%12?2:5);
    }
  }
}
