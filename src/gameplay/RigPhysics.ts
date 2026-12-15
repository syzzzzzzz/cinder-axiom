import { rigPower } from './RigEnergy';
import type { WandFrames } from './WandFrames';
import * as M from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { WandOwner } from './WandChains';
import type { WandSlot, SpellTarget } from './WandCatalog';
import type { Shot } from './ShotPool';
import { rigStats, type Rig, type PartId } from './ModularWeapons';
import { clear } from './PocketBottlePhysics';
import { castFieldSpell, type FieldResult } from './WandFieldSpells';
import { FOUNDATION } from '../core/TerrainHardness';

export function tunedDischarge(w:WandSlot,dx:number,dy:number,t:WandFrames['tuning'],owner?:WandOwner) {
  const {overclock,cores}=t;
  const risk=!!(cores&2) && w.rig?.COUPLER==='twin';
  const power=rigPower(w,t.siphon)*(risk?1.45:cores&8 && w.rig?.FIELD_MOD==='flux'?1.25:1);
  const capacity=cores&4?Infinity:(overclock?1.2:1)*(cores&1?1.6:1);
  const venting=discharge(w,dx,dy,owner,capacity);
  if(w.overheated && (overclock||risk)) owner?.hurt?.(cores&1?3:11,'电弧反噬');
  return {power,venting};
}

export function discharge(w: WandSlot, dx: number, dy: number, owner?: WandOwner, capacity=1) {
  if (!w.rig) return false;
  const stats = rigStats(w.rig);
  if (owner) {
    const kick = stats.recoil / Math.max(.01, Math.hypot(dx, dy));
    owner.vx -= dx * kick;
    owner.vy -= dy * kick;
  }
  w.heat = Math.min(100, (w.heat ?? 0) + stats.heat / capacity);
  if (w.rig.COUPLER === 'vent' && w.heat >= 65) {
    w.heat -= 60;
    return true;
  }
  w.overheated = w.heat >= 100;
  return false;
}

const payloads: Partial<Record<PartId, number>> = {
  oil: M.OIL, iron: M.IRON, brine: M.BRINE, mercury: M.MERCURY, acid: M.ACID, thermite:M.THERMITE,
};
type Face = { x: number; y: number; dx: number; dy: number };
function face(s: Shot, x: number, y: number, px: number, py: number): Face {
  const vertical = x === px && y !== py || x === px && y === py && Math.abs(s.vy) > Math.abs(s.vx);
  return { x: px, y: py, dx: vertical ? 0 : Math.sign(s.vx), dy: vertical ? Math.sign(s.vy) : 0 };
}

// Emit from the incident side into free cells with supercover visibility. Never use a disk brush on solids.
// Leave the two contacts or the bimetal strip a dry mounting strip, touching the deposited fluid.
function scatter(sim: SimulationEngine, f: Face, m: number, n: number, hardware: PartId, speed: number,
  lightOil = false) {
  const { x, y, dx, dy } = f, w = sim.world;
  const iron = m === M.IRON;
  let volume = 0, last = -1;
  for (let k = 0; k < 12 && volume < n; k++) {
    for (let j = 0; j < 13 && volume < n; j++) {
      const offset = j % 2 ? -((j + 1) >> 1) : j >> 1;
      if (k === 1 && (hardware === 'electrode' && Math.abs(offset) === 3 ||
          hardware === 'galvanic' && offset >= -4 && offset < 4 || hardware === 'magnet' && !offset)) continue;
      const a = x - dx * k + Math.abs(dy) * offset, b = y - dy * k + Math.abs(dx) * offset;
      if (w.isBedrock(a, b) || w.mat[b * w.width + a] !== M.AIR || !clear(w, x+.5, y+.5, a+.5, b+.5)) continue;
      if (!sim.brush(a, b, 0, m)) continue;
      if (iron && !sim.particles.lift(b * w.width + a, dx * speed * .35 + dy * offset * .3,
        dy * speed * .35 + dx * offset * .3 - 1)) {
        w.set(a, b, M.AIR); // never leave a new solid in the launcher when the debris pool is full
        return volume;
      }
      last = b * w.width + a;
      volume++;
    }
  }
  // The last droplet lies on the exposed edge rather than the submerged contact point.
  // Combustion still checks the actual air face, wet state and oxygen.
  if (lightOil && last >= 0 && m === M.OIL) sim.chemistry.ignite(last);
  if (last >= 0 && m === M.THERMITE) sim.thermal.depositEnergy(last % w.width, Math.floor(last / w.width), 1800);
  return volume;
}

function shock(sim: SimulationEngine, f: Face, targets: readonly SpellTarget[], steam: boolean, pulse: boolean) {
  const { x, y, dx, dy } = f;
  sim.airflow.impulse(x, y, steam ? 14 : 9, steam ? 2.4 : 1.5);
  if (steam) {
    scatter(sim, f, M.STEAM, 18, 'vent', 0);
    sim.atmosphere.quenchPulse(x, y, 3);
  }
  for (const t of targets) {
    if (t.dead || !t.combatant) continue;
    const a = t.x + t.width * .5, b = t.y + t.height * .5;
    const strength = 1 - Math.hypot(x - a, y - b) / 19;
    if (strength <= 0 || !clear(sim.world, x+.5, y+.5, a, b)) continue;
    if (pulse) t.onShock?.();
    if (t.vx !== undefined) t.vx += dx * 4.5 * strength;
    if (t.vy !== undefined) t.vy += (dy * 4 - 1.8) * strength;
    if (steam) t.hurt(14 * strength, '环境蒸汽');
  }
}

function spark(sim: SimulationEngine, x: number, y: number, px: number, py: number) {
  const w = sim.world, i = y * w.width + x;
  if (w.isBedrock(x, y) || w.flags[i] & FOUNDATION) return;
  if (w.mat[i] === M.ICE) sim.thermal.depositEnergy(x, y, 500);
  if (M.ignition[w.mat[i]]) sim.chemistry.ignite(i);
  if (px !== x || py !== y) {
    const j = py * w.width + px;
    if (M.ignition[w.mat[j]]) sim.chemistry.ignite(j);
  }
  if (!w.isBedrock(px, py) && w.mat[py * w.width + px] === M.AIR) sim.brush(px, py, 0, M.SPARK);
  sim.particles.spark(px+.5, py+.5, -.25, -.55, 8);
}

export function delayedFlash(sim: SimulationEngine, x: number, y: number) {
  // A delayed discharge must find actual fuel in reach. Gas can rise between contact and discharge.
  const w = sim.world;
  for (let j = -7; j <= 5; j++) for (let i = -5; i <= 5; i++) {
    const a = x + i, b = y + j;
    if (w.isBedrock(a, b)) continue;
    const k = b * w.width + a, m = w.mat[k];
    if (M.ignition[m] && clear(w, x+.5, y+.5, a+.5, b+.5)) sim.chemistry.ignite(k);
  }
  spark(sim, x, y, x, y);
}

export function rigContact(sim: SimulationEngine, s: Shot, x: number, y: number, px: number, py: number,
  targets: readonly SpellTarget[], rig: Rig): FieldResult | undefined {
  if (!rig.PAYLOAD || !rig.FIELD_MOD) return;
  const f = face(s, x, y, px, py), mod = rig.FIELD_MOD;
  const polarity = rig.COUPLER === 'reverse' ? -1 : 1, axial = Math.atan2(f.dy, f.dx);
  const material = payloads[rig.PAYLOAD];
  if (material) {
    const count = material === M.IRON ? 4 : material === M.ACID ? 10 : 22;
    const extra = s.aliquot ?? 0, loaded = s.aliquotMaterial ?? material;
    const velocity = Math.hypot(s.vx, s.vy);
    const lightOil = mod === 'igniter' && rig.COUPLER !== 'delay';
    scatter(sim, f, material, count + (loaded === material ? extra : 0), mod, velocity, lightOil);
    if (extra && loaded !== material) scatter(sim, f, loaded, extra, mod, velocity);
  }
  if (s.venting || rig.CHASSIS === 'pulse' || rig.CHASSIS === 'mortar')
    shock(sim, f, targets, !!s.venting, rig.CHASSIS === 'pulse');
  const a = px - f.dx, b = py - f.dy;
  let result: FieldResult | undefined;
  if (mod === 'electrode' || mod === 'galvanic' || mod === 'magnet') {
    const card = mod === 'electrode' ? 'ELECTRODE_PAIR' : mod === 'galvanic' ? 'GALVANIC_DUST' : 'MAGNET_PIN';
    result = castFieldSpell(sim, card, a, b, axial, polarity, targets, true);
  } else if (mod === 'flux') {
    result = castFieldSpell(sim, 'FLUX_PULSE', px, py, axial, polarity, targets);
  } else if (mod === 'coolant') {
    sim.thermal.exchangeEnergy(x, y, -225);
    const i = y * sim.world.width + x;
    if (sim.world.mat[i] === M.WATER || sim.world.mat[i] === M.BRINE) sim.dirty.touch(x, y);
    scatter(sim, f, M.CRYO_GEL, 4, mod, 0);
  } else if (mod === 'igniter' && rig.COUPLER !== 'delay') spark(sim, x, y, px, py);
  if (rig.CHASSIS === 'rail' || rig.CHASSIS === 'superrail') {
    const rail = castFieldSpell(sim, 'RAIL_IMPULSE', px, py, Math.atan2(s.vy, s.vx), polarity, targets);
    if (result) result.impulse += rail.impulse;
    else result = rail;
  }
  return result;
}
