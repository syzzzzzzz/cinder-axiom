import { AIR, ICE, CRYSTAL, WATER, OIL, ACID, SPARK, THERMITE, STICKY_TAR,
  MATERIAL_PROPERTIES as properties } from '../physics/MaterialProperties';
export * from '../physics/MaterialProperties';
export { properties };
export const MATERIAL_COUNT = properties.length;
export const W = 480,
  H = 270,
  SIZE = W * H,
  CH = 16,
  CX = Math.ceil(W / CH),
  CY = Math.ceil(H / CH);
export const BAKED_MUD = 0x80;
export const MOVED = 1,
  BURNING = 2,
  ELECTRIC = 4;
export const SOLID = 0,
  POWDER = 1,
  LIQUID = 2,
  GAS = 3;
// AIR is an empty-cell sentinel; SPARK is a short-lived effect advanced by its own solver.
const phaseCode = { SOLID, POWDER, LIQUID, GAS, FIRE: GAS };
export const phase = Uint8Array.from(properties, p => p.id === AIR || p.id === SPARK ? SOLID : phaseCode[p.phase]);
export const mobilePhase = Uint8Array.from(properties, p => p.looseGrain ? POWDER : phase[p.id]);
export const density = Float64Array.from(properties, p => p.density);
export const flow = Uint8Array.from(properties, p => p.flow);
export const electricalConductivity = Float32Array.from(properties, p => p.electricalConductivity);
export const conducts = (m: number) => electricalConductivity[m] > 0;
export const conductiveLiquid = (m: number) => phase[m] === LIQUID && conducts(m);
export const conductivity = Uint8Array.from(properties, p => p.conductanceByte);
export const ignition = Int16Array.from(properties, p => Number.isFinite(p.ignitionTemp) ? p.ignitionTemp : 0);
export const fuel = Uint16Array.from(properties, p => p.fuelTicks);
export const aging = Uint8Array.from(properties, p => p.lifetime);
export const startTemperature = Int16Array.from(properties, p => p.initialTemp);
export const tags = Uint16Array.from(properties, p => p.tagMask);
export const lightAbsorption = Float32Array.from(properties, p => p.lightAbsorption);
export const thermalEmission = Uint8Array.from(properties, p => p.thermalEmission);
const RGB = new Uint8Array(MATERIAL_COUNT * 3);
for (const p of properties) {
  RGB[3 * p.id] = p.pigmentRgb >>> 16;
  RGB[3 * p.id + 1] = p.pigmentRgb >>> 8;
  RGB[3 * p.id + 2] = p.pigmentRgb;
}
const OPACITY = Uint8Array.from(properties, p => p.opticalOpacity);
const LIGHT = Uint32Array.from(properties, p => p.emissionBgr);
export const meta = (m: number) => (OPACITY[m] << 24) | LIGHT[m];
const clamp = (n: number) => Math.max(0, Math.min(255, n));
export const chargedColor = 0xfffee0a6;
export const burningColor = 0xff3f91ff;
export function color(m: number, x: number, y: number) {
  let n = Math.imul(x + 123, 374761393) ^ Math.imul(y + 457, 668265263) ^ Math.imul(m, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = (n ^ (n >>> 16)) >>> 0;
  const j = m * 3,
    d =
      m === AIR
        ? (n % 8) - 4
        : m === ICE || m === CRYSTAL || m === WATER || m === OIL || m === ACID
          ? (n % 9) - 4
          : (n % 32) - 16;
  return (255 << 24) | (clamp(RGB[j + 2] + d) << 16) | (clamp(RGB[j + 1] + d) << 8) | clamp(RGB[j] + d);
}
export function cssColor(m: number) {
  const j = m * 3;
  return 'rgb(' + RGB[j] + ',' + RGB[j + 1] + ',' + RGB[j + 2] + ')';
}

export const thermalConductivity = Float32Array.from(properties, p => p.thermalConductivity);
export const heatCapacity = Float32Array.from(properties, p => p.heatCapacity);
export const meltPoint = Float32Array.from(properties, p => p.meltTemp);
export const freezePoint = Float32Array.from(properties, p => p.freezeTemp);
export const boilPoint = Float32Array.from(properties, p => p.boilTemp);
export const condensePoint = Float32Array.from(properties, p => p.condenseTemp);
export const autoIgnitionTemp = Float32Array.from(properties, p => p.ignitionTemp);
export const latentFusion = Float32Array.from(properties, p => p.latentFusion);
export const latentVaporization = Float32Array.from(properties, p => p.latentVaporization);
export const bakeTemp = Float32Array.from(properties, p => p.bakeTemp);
export const thermalK = thermalConductivity;
export const materialDensity = density;
export const boilingPoint = boilPoint;
export function burningMeta(m: number) {
  const light = m === THERMITE ? 0x83c9f2 : m === STICKY_TAR ? 0x0e278c : 0x258bff;
  return (meta(m) & 0xff000000) | light;
}
