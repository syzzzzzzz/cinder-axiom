import * as M from '../core/materials';

/** Authored game contacts, in operand order. Compile once, not once per pixel. */
export const enum Contact { Quench = 1, Corrode, Ignite, Melt, Dilute, Freeze, ColdQuench, Absorb, Boilover, Convert }
export interface ReactionRule {
  readonly a: number;
  readonly b: number;
  readonly kind: Contact;
  readonly chance: number;
  readonly productA: number;
  readonly productB: number;
  readonly minTempA: number;
  readonly maxTempA: number;
  readonly enthalpyDelta: number;
  readonly pressureDelta: number;
  readonly minStrength: number;
  readonly lightProduct: boolean;
  readonly heatBath: boolean;
}
type Params = Partial<Omit<ReactionRule,'a'|'b'|'kind'>>;
const rules: ReactionRule[] = [];
function add(a: number,b: number,kind: Contact,params: Params = {}) {
  rules.push(Object.freeze({a,b,kind,chance:255,productA:-1,productB:-1,minTempA:-Infinity,
    maxTempA:Infinity,enthalpyDelta:0,pressureDelta:0,minStrength:0,lightProduct:false,heatBath:false,...params}));
}
add(M.LAVA,M.WATER,Contact.Quench,{productA:M.OBSIDIAN,productB:M.STEAM,
  enthalpyDelta:-M.latentVaporization[M.WATER],pressureDelta:1});
add(M.OIL,M.WATER,Contact.Boilover,{minTempA:M.boilPoint[M.WATER],productB:M.STEAM,
  enthalpyDelta:-M.latentVaporization[M.WATER],pressureDelta:1});
add(M.ACID,M.WATER,Contact.Dilute);
// Bounded parcel tokens in toy solver energy units (not thermochemical constants).
add(M.SODIUM,M.WATER,Contact.Convert,{productA:M.HYDROGEN,productB:M.ALKALI,enthalpyDelta:90,lightProduct:true});
add(M.QUICKLIME,M.WATER,Contact.Convert,{productA:M.ALKALI,productB:M.ALKALI,enthalpyDelta:4400,heatBath:true});
add(M.ACID,M.ALKALI,Contact.Convert,{productA:M.SALTWATER,productB:M.SALTWATER,enthalpyDelta:640,minStrength:1});
add(M.CRYO_GEL,M.WATER,Contact.Freeze,{productB:M.ICE,maxTempA:-10,chance:205,
  enthalpyDelta:M.latentFusion[M.ICE]});
add(M.CRYO_GEL,M.LAVA,Contact.ColdQuench,{productA:M.COLD_NITROGEN,productB:M.OBSIDIAN,
  enthalpyDelta:-M.latentVaporization[M.CRYO_GEL],pressureDelta:2});
add(M.MUD,M.WATER,Contact.Absorb,{productB:M.AIR});
for (const hot of [M.FIRE,M.LAVA]) add(M.ICE,hot,Contact.Melt,{enthalpyDelta:45*M.heatCapacity[M.ICE]});
for (const fuel of M.properties) {
  if (!Number.isFinite(fuel.ignitionTemp)) continue;
  add(M.FIRE,fuel.id,Contact.Ignite,{chance:195,enthalpyDelta:12*fuel.heatCapacity});
}
for (let m = 0; m < M.MATERIAL_COUNT; m++) {
  const p = M.properties[m];
  if (p.acidFamily === 'inert' || p.acidResistance >= 1) continue;
  const product = p.acidFamily === 'carbonate' ? M.CARBON_DIOXIDE : p.acidFamily === 'metal' ? M.HYDROGEN : M.AIR;
  add(M.ACID,m,Contact.Corrode,{chance:Math.max(1,Math.round(64*(1-p.acidResistance))),
    minStrength:16, enthalpyDelta:p.acidFamily === 'metal' ? 18 : 0, productA:M.ACID_GAS,productB:product});
}
export const reactionRules: readonly ReactionRule[] = Object.freeze(rules);
const stride = M.MATERIAL_COUNT, lut = new Int16Array(stride*stride);
for (let n = 0; n < rules.length; n++) {
  const {a,b} = rules[n];
  if (lut[a*stride+b]) throw new Error('duplicate material contact');
  lut[a*stride+b] = n+1;
  lut[b*stride+a] = -(n+1);
}
export const contactIndex = (a: number,b: number) => lut[a*stride+b];

/** Four authored unary operators; contact-only or inert IDs go through the common path. */
export const elementActivity = new Uint8Array(M.MATERIAL_COUNT);
for (const m of [M.THERMITE,M.STICKY_TAR,M.MUD,M.ETHER]) elementActivity[m] = 1;
