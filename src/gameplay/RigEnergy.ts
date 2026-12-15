import * as M from '../core/materials';
import type { GridWorld } from '../core/GridWorld';
import type { WandSlot } from './WandCatalog';

export const RIG_CAPACITY = 90;
export const TANK_CAPACITY = 24;
const AIR_RECHARGE = 0.24;
const SHALLOW_QUENCH = 9;
const MIST_QUENCH = 20;
const DEEP_QUENCH = 32;
const QUENCH_CELLS = 3;

/** The old mana lane is read only while migrating pre-resource snapshots. */
export const rigCharge = (w: WandSlot) => w.charge ?? Math.min(RIG_CAPACITY, w.mana);

export function refreshWeapon(w: Pick<WandSlot, 'rig' | 'charge' | 'mana' | 'manaMax'>, n: number) {
  if (w.rig) w.charge = Math.min(RIG_CAPACITY, (w.charge ?? Math.min(RIG_CAPACITY, w.mana)) + n);
  else w.mana = Math.min(w.manaMax, w.mana + n);
}
export type RigEnvironment = { thermal: number; electric: number; water: number; mist: number };

const axes = [-1, 0, 1] as const;
const solid = (m: number) => m !== M.AIR && m !== M.SPARK && M.phase[m] === M.SOLID;
const coolant = (m: number) => m === M.WATER || m === M.BRINE || m === M.CRYO_GEL;

/** Sample open paths from the weapon muzzle. A masonry wall can't act as a remote recharge cable. */
export function rigEnvironment(world: GridWorld, x: number, y: number, out: RigEnvironment) {
  const cx = Math.floor(x), cy = Math.floor(y), { width, height } = world;
  let thermal = 0, electric = 0, mist = 0, water = 0;
  for (const dy of axes) for (const dx of axes) {
    const max = dx || dy ? 9 : 0;
    for (let d = dx || dy ? 1 : 0; d <= max; d++) {
      const a = cx + dx * d, b = cy + dy * d;
      if (a < 0 || b < 0 || a >= width || b >= height) break;
      if (d && dx && dy) {
        const previousX = b * width + a - dx, previousY = (b - dy) * width + a;
        if (solid(world.mat[previousX]) || solid(world.mat[previousY])) break;
      }
      const i = b * width + a, m = world.mat[i], t = world.temp[i];
      if (d <= 2 && coolant(m)) water += d <= 1 ? 3 : 1;
      if (d <= 4 && m === M.STEAM && t < 100) mist++;
      if (m === M.FIRE || m === M.LAVA || world.flags[i] & M.BURNING)
        thermal = Math.max(thermal, 1 - d / 11);
      if (m === M.SPARK || world.flags[i] & M.ELECTRIC) electric = Math.max(electric, 1 - d / 11);
      else if (d <= 2 && m === M.ACID) electric = Math.max(electric, .55);
      if (solid(m)) break;
    }
  }
  out.thermal = thermal; out.electric = electric; out.water = water; out.mist = mist;
}

export function stepRigEnergy(w: WandSlot, thermal: number, electric: number, water: number, mist: number) {
  if (!w.rig) return;
  const passive = w.rig.FIELD_MOD === 'coolant' ? 1.45 : w.rig.FIELD_MOD === 'galvanic' ? .85 : .48;
  const quench = water >= QUENCH_CELLS ? DEEP_QUENCH : mist ? MIST_QUENCH : water ? SHALLOW_QUENCH : 0;
  // Heat scavenging accelerates charge but makes a dry hot gun cool more slowly.
  w.heat = Math.max(0, (w.heat ?? 0) - passive / (1 + thermal) - quench);
  if (w.heat <= 40) w.overheated = false;
  w.charge = Math.min(RIG_CAPACITY, rigCharge(w) + AIR_RECHARGE + thermal * .8 + electric * 1.15);
}

export function rigPower(w: WandSlot) {
  if (!w.rig) return 1;
  return 1 + Math.max(0, (w.heat ?? 0) - 45) * .005;
}

export function cartridgeAccepts(id: import('./ModularWeapons').PartId | undefined, material: number) {
  switch (id) {
    case 'oil': return material === M.OIL;
    case 'brine': return material === M.BRINE || material === M.WATER;
    case 'acid': return material === M.ACID;
    case 'mercury': return material === M.MERCURY;
    case 'iron': return material === M.IRON;
    default: return false;
  }
}
