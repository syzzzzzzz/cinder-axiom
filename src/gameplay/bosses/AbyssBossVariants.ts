import { term } from '../../i18n/messages';
import { hash } from '../RewardDealer';
/** ID and depth routing are part of the host contract, not the arena's localized title. */
export const abyssBossNames = {
  pascal_hydro_titan: '帕斯卡闸压巨构',
  faraday_superconducting: '法拉第熔核 · 超导过载型',
  crucible_fission_corona: '大圣堂熔金聚合炉心 · 裂变日冕型',
} as const;
export type AbyssBossId = keyof typeof abyssBossNames;

export function abyssBossAt(depth: number, seed = ''): AbyssBossId | undefined {
  if (!Number.isSafeInteger(depth) || depth < 7) return;
  if (depth % 8 === 7) return 'pascal_hydro_titan';
  // The fourth encounter of each eight-floor cycle rotates through all three, seeded per run.
  if (depth % 8 === 4) {
    const order: AbyssBossId[] = ['crucible_fission_corona','pascal_hydro_titan','faraday_superconducting'];
    return order[(hash(seed) + Math.floor((depth-12)/8)) % 3];
  }
  if (depth % 4 === 3) return 'faraday_superconducting';
  if (depth % 4 === 0) return 'crucible_fission_corona';
}

export const ringState = () => ({
  age: 0, inner: 60, outer: 60, jams: 0, shorts: 0, emp: 0,
  grounded: 0, redirected: 0, airTicks: 0, vents: 0, field: 1,
});
export type Rings = ReturnType<typeof ringState>;
export function restoreRings(data: Rings) {
  if (!data || !Object.keys(ringState()).every(key => Number.isSafeInteger(data[key as keyof Rings])) ||
      Object.values(data).some(v => v < 0) || data.inner > 100 || data.outer > 100 ||
      data.grounded > 24 || data.vents > 3 || data.airTicks > 210 || data.field > 1 ||
      Math.floor(data.age / 1500) !== data.emp) throw RangeError('Invalid superconducting cage');
  return { ...data };
}

export const coronaState = () => ({
  age: 0, cycles: 0, jets: 0, steam: 0, rain: 0, focus: 0, returns: 0,
  exposed: 0, cracks: 0, deflections: 0, sign: 1,
});
export type Corona = ReturnType<typeof coronaState>;
export function validateCorona(c: Corona) {
  if (!c || Object.keys(coronaState()).some(k => {
    const v = c[k as keyof Corona];
    return !Number.isSafeInteger(v) || (k === 'sign' ? Math.abs(v) !== 1 : v < 0);
  }) || c.focus > 88 || c.exposed > 120 || c.cracks > c.returns ||
    c.cycles !== Math.ceil(c.age/210)) throw RangeError('Invalid fission corona');
}

export function abyssGate(run:{floor:number;seed:string}) {
  const id=abyssBossAt(run.floor,run.seed);
  return id ? term(abyssBossNames[id])+' · E / ↓' : '';
}
