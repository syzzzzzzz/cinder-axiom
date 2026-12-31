import type { Rig } from './ModularWeapons';

// Stock nozzles are physically identifiable combinations, not a level gate. Changing a
// cartridge does not remove the limiter; rebuilding the chamber/mod/valve can change the output.
const frame = <C extends string, P extends string, F extends string, V extends string>
  (CHASSIS: C, PAYLOAD: P, FIELD_MOD: F, COUPLER: V) => Object.freeze({ CHASSIS, PAYLOAD, FIELD_MOD, COUPLER });
export const STOCK = Object.freeze({
  oil: frame('jet','empty','igniter','direct'),
  storm: frame('rail','brine','electrode','direct'),
  frost: frame('prism','empty','coolant','direct'),
  cinder: frame('mortar','oil','igniter','twin'),
  lodestone: frame('pulse','iron','magnet','reverse'),
  auger: frame('drill','empty','flux','vent'),
});
const circuits: Readonly<Record<string, Rig>> = Object.fromEntries(Object.values(STOCK).map(r => [r.CHASSIS, r]));
export function stockCircuit(r: Rig) {
  const ref = r.CHASSIS && circuits[r.CHASSIS];
  return !!ref && ref.FIELD_MOD === r.FIELD_MOD && ref.COUPLER === r.COUPLER;
}
