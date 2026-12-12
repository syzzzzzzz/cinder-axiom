/** Stable save/wire IDs. Do not recycle IDs when adding reaction products. */
export const AIR = 0,
  STONE = 1,
  SAND = 2,
  WATER = 3,
  WOOD = 4,
  OIL = 5,
  LAVA = 6,
  ACID = 7,
  GUNPOWDER = 8,
  METAL = 9,
  FIRE = 10,
  SMOKE = 11,
  STEAM = 12,
  ACID_GAS = 13,
  SPARK = 14,
  OBSIDIAN = 15,
  GLASS = 16,
  ROCK = 17,
  ICE = 18,
  CRYSTAL = 19,
  CRYO_GEL = 20,
  THERMITE = 21,
  STICKY_TAR = 22,
  ETHER = 23,
  MUD = 24,
  PRISM_CRYSTAL = 25,
  ASH = 26,
  CHARCOAL = 27,
  HYDROGEN = 28,
  CARBON_DIOXIDE = 29,
  COLD_NITROGEN = 30,
  MOLTEN_GLASS = 31,
  CERAMIC = 32,
  MOLTEN_METAL = 33,
  SODIUM = 34, QUICKLIME = 35, ALKALI = 36, WHITE_PHOSPHORUS = 37, DRY_ICE = 38,
  MERCURY = 39, SOLDER = 40, WAX = 41, AEROGEL = 42, CARBON_BLACK = 43,
  MOLTEN_SOLDER = 44, MOLTEN_WAX = 45, WAX_VAPOR = 46, SALTWATER = 47, WHITE_FUME = 48,
  MAGNET = 49, VOLTAGE_SRC = 50, AC_COIL = 51, GROUND = 52, GRAPHITE = 53, COPPER = 54;
export const IRON = METAL, BRINE = SALTWATER;
export type ElectrolyteClass = 'NONE' | 'WATER' | 'BRINE' | 'ACID' | 'ALKALI';
export type FieldSource = 'NONE' | 'VOLTAGE' | 'AC_COIL' | 'GROUND';
type Magnetization = readonly [mx: number, my: number, mz: number];
const NONMAGNETIC: Magnetization = Object.freeze([0, 0, 0]);
export type MaterialPhase = 'SOLID' | 'POWDER' | 'LIQUID' | 'GAS' | 'FIRE';
export type AcidFamily = 'metal' | 'silicate' | 'carbonate' | 'organic' | 'inert';

export interface MaterialProperties {
  readonly id: number;
  readonly symbol: string;
  readonly nameZh: string;
  readonly phase: MaterialPhase;
  readonly density: number;
  readonly viscosity: number;
  readonly loadBearing: boolean;
  readonly fractureStrength: number;
  readonly thermalConductivity: number;
  readonly heatCapacity: number;
  readonly thermalEmission: number;
  /** Absorbed share of incident optical dose in the game model; distinct from visual opacity. */
  readonly lightAbsorption: number;
  readonly opticalOpacity: number;
  readonly emissionBgr: number;
  readonly pigmentRgb: number;
  /** Reference index, not the material ID used by the packed WebGL surface texture. */
  readonly refractiveIndex: number;
  readonly opticalShaderIndex: number;
  readonly meltTemp: number;
  readonly freezeTemp: number;
  readonly boilTemp: number;
  readonly condenseTemp: number;
  readonly meltTo: number | null;
  readonly freezeTo: number | null;
  readonly boilTo: number | null;
  readonly condenseTo: number | null;
  readonly latentFusion: number;
  readonly latentVaporization: number;
  readonly bakeTemp: number;
  readonly ignitionTemp: number;
  readonly oxygenDemand: number;
  readonly selfOxidizing: boolean;
  readonly wettable: boolean;
  readonly combustionEnthalpy: number;
  readonly burnProducts: readonly number[];
  readonly electricalConductivity: number;
  /** Quasistatic field conductivity, separate from the legacy arc propagation lane. */
  readonly sigma: number;
  readonly chiM: number;
  readonly remanence: Magnetization;
  readonly electrodePotential: number | null;
  readonly z: number;
  readonly electrolyteClass: ElectrolyteClass;
  readonly decompositionVoltage: number;
  readonly fieldSource: FieldSource;
  readonly acidResistance: number;
  readonly acidFamily: AcidFamily;
  readonly volatility: number;
  readonly looseGrain: boolean;
  readonly insulatingFace: boolean;
  readonly flameFume: number;
  readonly needsAirFace: boolean;
  readonly flashPulse: number;
  readonly sublimateTo: number | null;
  readonly sublimateTemp: number;
  readonly flow: number;
  readonly conductanceByte: number;
  readonly fuelTicks: number;
  readonly lifetime: number;
  readonly initialTemp: number;
  readonly tagMask: number;
}

export enum MaterialTag {
  SOLID = 1, POWDER = 2, LIQUID = 4, GAS = 8, CRYOGENIC = 16, THERMIC = 32,
  CONDUCTIVE = 64, FLAMMABLE = 128, VISCOUS = 256, VOLATILE = 512, WET_ABSORB = 1024,
  REFRACTIVE = 2048, ACID_IMMUNE = 4096,
}
const T = MaterialTag;

// Both WebGL optical passes decode the same three byte classes; other translucent surfaces
// transmit/absorb but do not bend rays. The byte is shared with extinction, not a free index.
export const opticalClassIndex = (a: number) => a === 44 ? 1.33 : a === 75 ? 1.31 : a === 28 ? 1.55 : 1;
export const liquidReach = (viscosity: number) => Math.min(8, Math.max(1, Math.round(1 / viscosity)));
type Params = Pick<MaterialProperties, 'flow' | 'thermalConductivity' | 'heatCapacity'
  | 'conductanceByte' | 'fuelTicks' | 'lifetime' | 'initialTemp'>;
type Overrides = Partial<Omit<MaterialProperties, keyof Params | 'id' | 'symbol' | 'nameZh' | 'phase' | 'density'>>;

// Relative density: water = 1. Legacy fantasy materials retain their design densities.
// K, capacity, mobility, latent energies, burn rates and fracture are solver units, not lab constants.
// Null targets and infinite thresholds mean no transition supported, not spontaneous disappearance.
function row(id: number, symbol: string, nameZh: string, phase: MaterialPhase, density: number,
  transport: readonly [number, number, number, number, number, number, number],
  optics: readonly [number, number, number, number, number], spec: Overrides = {}): MaterialProperties {
  const [transportRate, thermalConductivity, heatCapacity, conductanceByte,
    fuelTicks, lifetime, initialTemp] = transport;
  // First lane: inverse lateral mobility (liquids), or diffusion reach in cells (gases).
  const viscosity = spec.viscosity ?? (phase === 'LIQUID' ? transportRate : 0);
  const flow = phase === 'LIQUID' ? liquidReach(viscosity) : transportRate;
  const [pigmentRgb, opticalOpacity, emissionBgr, refractiveIndex, lightAbsorption] = optics;
  const baseTag = phase === 'SOLID' ? T.SOLID : phase === 'POWDER' ? T.POWDER : phase === 'LIQUID' ? T.LIQUID : T.GAS;
  return Object.freeze({
    id, symbol, nameZh, phase, density, flow, thermalConductivity, heatCapacity, conductanceByte,
    pigmentRgb, opticalOpacity, emissionBgr, refractiveIndex, lightAbsorption, fuelTicks, lifetime, initialTemp,
    viscosity, opticalShaderIndex: opticalClassIndex(opticalOpacity),
    loadBearing: phase === 'SOLID', fractureStrength: 0, thermalEmission: 0,
    meltTemp: Infinity, freezeTemp: -Infinity, boilTemp: Infinity, condenseTemp: -Infinity,
    meltTo: null, freezeTo: null, boilTo: null, condenseTo: null, latentFusion: 0, latentVaporization: 0,
    bakeTemp: Infinity, ignitionTemp: Infinity, oxygenDemand: 0, selfOxidizing: false, wettable: false,
    combustionEnthalpy: 0, burnProducts: [], electricalConductivity: 0, acidResistance: 1, acidFamily: 'inert',
    sigma: spec.electricalConductivity ?? 0, chiM: 0, remanence: NONMAGNETIC,
    electrodePotential: null, z: 0, electrolyteClass: 'NONE', decompositionVoltage: Infinity, fieldSource: 'NONE',
    looseGrain: false, insulatingFace: false, needsAirFace: false, flameFume: SMOKE, flashPulse: 0,
    sublimateTo: null, sublimateTemp: Infinity, volatility: 0, ...spec, tagMask: baseTag | (spec.tagMask ?? 0),
  });
}

export const MATERIAL_PROPERTIES: readonly MaterialProperties[] = Object.freeze([
  row(AIR, 'AIR', '空气', 'GAS', 0.0012,
    [0, 0.01, 1, 5, 0, 0, 20],
    [0x0c101b, 0, 0x000000, 1, 0]),
  row(STONE, 'STONE', '硅酸盐砌石', 'SOLID', 2.65,
    [0, 0.055, 2.6, 18, 0, 0, 20],
    [0x606f85, 255, 0x000000, 1, 0.72], {
      fractureStrength: 0.72, acidFamily: 'silicate', acidResistance: 0.82,
      meltTemp: 1160, meltTo: LAVA, latentFusion: 14000, thermalEmission: 1,
    }),
  row(SAND, 'SAND', '石英砂', 'POWDER', 2.65,
    [0, 0.065, 2.3, 11, 0, 0, 20],
    [0xeeb65b, 255, 0x000000, 1, 0.55], {
      meltTemp: 1400, meltTo: MOLTEN_GLASS, latentFusion: 100,
    }),
  row(WATER, 'WATER', '矿物地下水', 'LIQUID', 1,
    [1 / 5, 0.38, 30, 33, 0, 0, 20],
    [0x2974b6, 44, 0x000000, 1.33, 0.02], {
      tagMask: T.CONDUCTIVE | T.REFRACTIVE, electricalConductivity: 0.15, freezeTemp: -1, freezeTo: ICE,
      boilTemp: 100, boilTo: STEAM, latentFusion: 28, latentVaporization: 900,
      electrolyteClass: 'WATER', decompositionVoltage: 2.0,
    }),
  row(WOOD, 'WOOD', '木材', 'SOLID', 0.65,
    [0, 0.023, 2.7, 10, 53, 0, 20],
    [0x985c35, 255, 0x000000, 1, 0.76], {
      tagMask: T.FLAMMABLE, fractureStrength: 0.34, acidFamily: 'organic', acidResistance: 0.55,
      ignitionTemp: 280, oxygenDemand: 1, combustionEnthalpy: 1, burnProducts: [SMOKE, ASH],
    }),
  row(OIL, 'OIL', '原油', 'LIQUID', 0.83,
    [1 / 4, 0.045, 3.8, 11, 36, 0, 20],
    [0x66402b, 88, 0x000000, 1.47, 0.85], {
      tagMask: T.FLAMMABLE, acidFamily: 'organic', ignitionTemp: 185, oxygenDemand: 1,
      combustionEnthalpy: 1.3, burnProducts: [SMOKE, STEAM],
    }),
  row(LAVA, 'LAVA', '熔岩', 'LIQUID', 2.7,
    [1, 0.05, 5, 44, 0, 0, 1100],
    [0xff5621, 205, 0x1264ff, 1, 0.8], {
      tagMask: T.THERMIC, freezeTemp: 1100, freezeTo: STONE, latentFusion: 14000, thermalEmission: 1,
    }),
  row(ACID, 'ACID', '非氧化性酸溶液', 'LIQUID', 1.2,
    [1 / 3, 0.21, 4.2, 27, 0, 0, 20],
    [0x6de261, 62, 0x175808, 1.34, 0.12], {
      tagMask: T.CONDUCTIVE, electricalConductivity: 0.75, electrolyteClass: 'ACID', decompositionVoltage: 1.8,
    }),
  row(GUNPOWDER, 'GUNPOWDER', '火药', 'POWDER', 1.7,
    [0, 0.055, 1.3, 11, 0, 0, 20],
    [0x60546b, 240, 0x000000, 1, 1], {
      tagMask: T.FLAMMABLE | T.VOLATILE, ignitionTemp: 165, selfOxidizing: true, wettable: true,
      combustionEnthalpy: 1.8, burnProducts: [SMOKE, ASH],
    }),
  row(METAL, 'METAL', '铁质金属', 'SOLID', 7.85,
    [0, 0.9, 1, 104, 0, 0, 20],
    [0xa0b4c5, 255, 0x000000, 1, 0.28], {
      tagMask: T.CONDUCTIVE, fractureStrength: 0.96, acidFamily: 'metal', acidResistance: 0.24,
      electricalConductivity: 1, meltTemp: 1538, meltTo: MOLTEN_METAL, latentFusion: 350, thermalEmission: 1,
      chiM: 1, electrodePotential: -0.44, z: 2,
    }),
  row(FIRE, 'FIRE', '火焰', 'FIRE', 0.0004,
    [2, 0.055, 1.2, 21, 0, 20, 760],
    [0xff9c33, 12, 0x258bff, 1, 0.02], {
      tagMask: T.THERMIC,
    }),
  row(SMOKE, 'SMOKE', '烟尘', 'GAS', 0.0008,
    [2, 0.016, 1, 8, 0, 97, 83],
    [0x68677e, 24, 0x000000, 1, 0.32]),
  row(STEAM, 'STEAM', '水蒸气', 'GAS', 0.0006,
    [3, 0.019, 1.4, 16, 0, 143, 97],
    [0xb2d7e8, 14, 0x000000, 1, 0.03], {
      condenseTemp: 96, condenseTo: WATER, latentVaporization: 900,
    }),
  row(ACID_GAS, 'ACID_GAS', '酸雾', 'GAS', 0.0015,
    [2, 0.015, 1, 8, 0, 104, 41],
    [0x64ba6f, 15, 0x0d2106, 1, 0.04]),
  row(SPARK, 'SPARK', '电火花', 'FIRE', 0.0004,
    [0, 0.11, 1, 14, 0, 6, 155],
    [0xb4e5ff, 0, 0xffc896, 1, 0], {
      tagMask: T.THERMIC,
    }),
  row(OBSIDIAN, 'OBSIDIAN', '黑曜石', 'SOLID', 2.4,
    [0, 0.085, 3.1, 19, 0, 0, 20],
    [0x403654, 255, 0x000000, 1, 0.84], {
      fractureStrength: 0.66, meltTemp: 1160, meltTo: LAVA, latentFusion: 14000, thermalEmission: 1,
    }),
  // Alpha 28 encodes the clear glass/crystal dielectric class in the existing WebGL optical prepass.
  row(GLASS, 'GLASS', '玻璃', 'SOLID', 2.5,
    [0, 0.055, 2.2, 12, 0, 0, 20],
    [0x77c3c4, 28, 0x000000, 1.5, 0.015], {
      tagMask: T.REFRACTIVE | T.ACID_IMMUNE, fractureStrength: 0.15, meltTemp: 1400,
      meltTo: MOLTEN_GLASS, latentFusion: 100, thermalEmission: 1,
    }),
  row(ROCK, 'ROCK', '石灰质碎岩', 'POWDER', 2.7,
    [0, 0.075, 2.8, 18, 0, 0, 20],
    [0x848da2, 255, 0x000000, 1, 0.62], {
      acidFamily: 'carbonate', acidResistance: 0.82, thermalEmission: 1,
    }),
  row(ICE, 'ICE', '冰', 'SOLID', 0.917,
    [0, 0.43, 3.2, 42, 0, 0, -20],
    [0x91c4d7, 75, 0x000000, 1.31, 0.65], {
      tagMask: T.REFRACTIVE, fractureStrength: 0.2, meltTemp: 5, meltTo: WATER, latentFusion: 28,
    }),
  row(CRYSTAL, 'CRYSTAL', '晶石', 'SOLID', 2.65,
    [0, 0.22, 2, 15, 0, 0, 20],
    [0x79b5c5, 28, 0x0c0704, 1.55, 0.025], {
      tagMask: T.REFRACTIVE | T.ACID_IMMUNE, fractureStrength: 0.26,
    }),
  row(CRYO_GEL, 'CRYO_GEL', '低温凝胶', 'LIQUID', 1.15,
    [1 / 4, 0.65, 3.2, 45, 0, 0, -120],
    [0x55d6e8, 90, 0x141106, 1.2, 0.06], {
      tagMask: T.CRYOGENIC, boilTemp: -40, boilTo: COLD_NITROGEN, latentVaporization: 120,
    }),
  row(THERMITE, 'THERMITE', '铝热剂', 'POWDER', 4.2,
    [0, 0.72, 1.4, 86, 210, 0, 20],
    [0x76574c, 255, 0x000000, 1, 0.73], {
      tagMask: T.THERMIC | T.CONDUCTIVE, ignitionTemp: 650, selfOxidizing: true, combustionEnthalpy: 2,
      burnProducts: [MOLTEN_METAL, CERAMIC], electricalConductivity: 0.18,
    }),
  row(STICKY_TAR, 'STICKY_TAR', '黏焦油', 'LIQUID', 1.35,
    [1, 0.12, 2.1, 8, 450, 0, 20],
    [0x35242e, 240, 0x000000, 1, 0.94], {
      tagMask: T.FLAMMABLE | T.VISCOUS, acidFamily: 'organic', ignitionTemp: 240, oxygenDemand: 1,
      combustionEnthalpy: 1.4, burnProducts: [SMOKE, ASH],
    }),
  row(ETHER, 'ETHER', '乙醚', 'LIQUID', 0.71,
    [1 / 6, 0.18, 1.6, 12, 20, 0, 20],
    [0xaa8bce, 45, 0x0a0407, 1.35, 0.015], {
      tagMask: T.FLAMMABLE | T.VOLATILE, acidFamily: 'organic', ignitionTemp: 120, oxygenDemand: 1,
      combustionEnthalpy: 1, volatility: 0.9, boilTemp: 35, burnProducts: [CARBON_DIOXIDE, STEAM],
    }),
  row(MUD, 'MUD', '湿泥', 'POWDER', 1.8,
    [0, 0.35, 2.8, 25, 0, 0, 20],
    [0x6a523b, 255, 0x000000, 1, 0.82], {
      tagMask: T.VISCOUS | T.WET_ABSORB, viscosity: 1, wettable: true, bakeTemp: 180, electricalConductivity: 0.05,
    }),
  row(PRISM_CRYSTAL, 'PRISM_CRYSTAL', '棱镜晶石', 'SOLID', 9.99,
    [0, 0.25, 2.2, 20, 0, 0, 20],
    [0x9ccfe9, 75, 0x090604, 1.6, 0.035], {
      tagMask: T.REFRACTIVE | T.ACID_IMMUNE, fractureStrength: 0.38, meltTemp: 1600, meltTo: MOLTEN_GLASS,
    }),
  row(ASH, 'ASH', '灰烬', 'POWDER', 0.55,
    [0, 0.03, 1.4, 8, 0, 0, 30],
    [0x87857d, 210, 0x000000, 1, 0.71]),
  row(CHARCOAL, 'CHARCOAL', '木炭', 'POWDER', 0.4,
    [0, 0.05, 2, 10, 80, 0, 30],
    [0x2d2825, 245, 0x000000, 1, 0.95], {
      tagMask: T.FLAMMABLE, ignitionTemp: 350, oxygenDemand: 1, combustionEnthalpy: 1.1,
      burnProducts: [CARBON_DIOXIDE, ASH],
    }),
  row(HYDROGEN, 'HYDROGEN', '氢气', 'GAS', 8.4e-05,
    [5, 0.13, 1.2, 14, 0, 0, 20],
    [0xa0b3c3, 2, 0x000000, 1, 0], {
      tagMask: T.FLAMMABLE, ignitionTemp: 550, oxygenDemand: 1, combustionEnthalpy: 1, burnProducts: [STEAM],
      flashPulse: 0.55,
    }),
  row(CARBON_DIOXIDE, 'CARBON_DIOXIDE', '二氧化碳', 'GAS', 0.00184,
    [3, 0.015, 1.1, 8, 0, 0, 20],
    [0x9da1a2, 4, 0x000000, 1, 0]),
  row(COLD_NITROGEN, 'COLD_NITROGEN', '冷氮气', 'GAS', 0.0021,
    [3, 0.024, 1.1, 9, 0, 0, -120],
    [0x9abfd2, 19, 0x000000, 1, 0]),
  row(MOLTEN_GLASS, 'MOLTEN_GLASS', '熔融玻璃', 'LIQUID', 2.3,
    [1, 0.1, 2.2, 19, 0, 0, 1500],
    [0xbf915e, 28, 0x000000, 1.5, 0.045], {
      tagMask: T.REFRACTIVE, freezeTemp: 1300, freezeTo: GLASS, latentFusion: 100, thermalEmission: 1,
    }),
  row(CERAMIC, 'CERAMIC', '陶砖', 'SOLID', 2.15,
    [0, 0.08, 2.8, 18, 0, 0, 20],
    [0xa55539, 255, 0x000000, 1, 0.75], {
      fractureStrength: 0.7, thermalEmission: 1,
    }),
  row(MOLTEN_METAL, 'MOLTEN_METAL', '熔融铁', 'LIQUID', 7.0,
    [1 / 2, 0.75, 1.4, 86, 0, 0, 1580],
    [0xe0753d, 250, 0x000000, 1, 0.36], {
      tagMask: T.CONDUCTIVE, electricalConductivity: 0.8, acidFamily: 'metal', acidResistance: 0.24,
      freezeTemp: 1490, freezeTo: METAL, latentFusion: 350, thermalEmission: 1,
    }),
  // Classroom-game parcels; transport and reaction energies are solver units, not process data.
  row(SODIUM, 'SODIUM', '轻金属钠', 'SOLID', 0.97, [0,.52,2,60,0,0,20],
    [0xa5adc1,255,0,1,.26], { looseGrain:true, loadBearing:false, electricalConductivity:.6,
      tagMask:T.CONDUCTIVE, electrodePotential:-2.71, z:1 }),
  row(QUICKLIME, 'QUICKLIME', '生石灰', 'POWDER', 3.3, [0,.08,2,12,0,0,20], [0xc6c1ad,255,0,1,.43]),
  row(ALKALI, 'ALKALI', '碱液', 'LIQUID', 1.14, [.25,.27,4,48,0,0,20],
    [0x969ecb,65,0,1,.06], {
      electricalConductivity:.7, tagMask:T.CONDUCTIVE, electrolyteClass:'ALKALI', decompositionVoltage:1.8,
    }),
  row(WHITE_PHOSPHORUS, 'WHITE_PHOSPHORUS', '白磷模拟粒', 'SOLID', 1.82,
    [0,.05,2,12,18,0,20], [0xe3d8a2,237,0,1,.39], {
      looseGrain:true, loadBearing:false, tagMask:T.FLAMMABLE, ignitionTemp:18, needsAirFace:true,
      oxygenDemand:1, combustionEnthalpy:.7, flameFume:WHITE_FUME, burnProducts:[WHITE_FUME],
    }),
  row(DRY_ICE, 'DRY_ICE', '干冰', 'SOLID', 1.55, [0,.12,1.5,12,0,0,-82], [0xd4e4ee,186,0,1,.05], {
    looseGrain:true, loadBearing:false, sublimateTemp:-76, sublimateTo:CARBON_DIOXIDE, latentVaporization:18,
  }),
  row(MERCURY, 'MERCURY', '水银', 'LIQUID', 13.55, [.25,.65,2.2,86,0,0,20],
    [0xb4c1cf,249,0,1,.17], { electricalConductivity:.8, tagMask:T.CONDUCTIVE }),
  row(SOLDER, 'SOLDER', '焊锡', 'SOLID', 7.4, [0,.55,2,62,0,0,20], [0xa1a8ad,255,0,1,.36], {
    electricalConductivity:.75, electrodePotential:-.14, z:2, tagMask:T.CONDUCTIVE, meltTemp:204, meltTo:MOLTEN_SOLDER,
    latentFusion:58, fractureStrength:.35,
  }),
  row(WAX, 'WAX', '固态蜡', 'SOLID', .9, [0,.035,2,8,0,0,20], [0xe1ce9e,171,0,1,.25], {
    meltTemp:64, meltTo:MOLTEN_WAX, latentFusion:24, fractureStrength:.14,
  }),
  row(AEROGEL, 'AEROGEL', '耐火气凝胶复材', 'SOLID', .18, [0,.0014,2,1,0,0,20], [0xa6c6be,34,0,1,.03], {
    insulatingFace:true, meltTemp:1800, meltTo:MOLTEN_GLASS, latentFusion:190, fractureStrength:.31,
    tagMask:T.ACID_IMMUNE,
  }),
  row(CARBON_BLACK, 'CARBON_BLACK', '吸光黑体碳', 'POWDER', 1.75, [0,.09,1.1,13,0,0,20],
    [0x24212e,255,0,1,.99]),
  row(MOLTEN_SOLDER, 'MOLTEN_SOLDER', '熔融焊锡', 'LIQUID', 7.1, [.4,.48,2,54,0,0,215],
    [0xa0a7af,242,0,1,.32], { freezeTemp:185, freezeTo:SOLDER, latentFusion:58,
      electricalConductivity:.63, tagMask:T.CONDUCTIVE }),
  row(MOLTEN_WAX, 'MOLTEN_WAX', '液蜡', 'LIQUID', .79, [.4,.05,2,8,0,0,78], [0xd7b77a,95,0,1,.22], {
    freezeTemp:54, freezeTo:WAX, latentFusion:24, boilTemp:235, boilTo:WAX_VAPOR, latentVaporization:96,
  }),
  row(WAX_VAPOR, 'WAX_VAPOR', '蜡蒸气', 'GAS', .00095, [3,.024,2,9,22,0,240], [0xcdbeaa,17,0,1,.04], {
    condenseTemp:205, condenseTo:MOLTEN_WAX, latentVaporization:96, ignitionTemp:310, oxygenDemand:1,
    combustionEnthalpy:1, tagMask:T.FLAMMABLE, burnProducts:[CARBON_DIOXIDE,STEAM],
  }),
  row(SALTWATER, 'SALTWATER', '中性盐水', 'LIQUID', 1.04, [.2,.37,28,58,0,0,20],
    [0x468aa7,44,0,1.33,.025], {
      electricalConductivity:.5, tagMask:T.CONDUCTIVE | T.REFRACTIVE,
      electrolyteClass:'BRINE', decompositionVoltage:2.4,
    }),
  row(WHITE_FUME, 'WHITE_FUME', '浅白反应烟', 'GAS', .0009, [3,.018,1,8,0,90,47], [0xe2e2d9,39,0,1,.1]),
  row(MAGNET, 'MAGNET', '永磁体', 'SOLID', 7.5,
    [0,.27,1.5,49,0,0,20], [0x92596d,255,0,1,.53], {
      sigma:.52, chiM:1.1, remanence:Object.freeze([1,0,0]), fractureStrength:.72,
    }),
  row(VOLTAGE_SRC, 'VOLTAGE_SRC', '电压端口', 'SOLID', 5,
    [0,.3,2,38,0,0,20], [0xd78958,255,0,1,.42], {
      sigma:1, fieldSource:'VOLTAGE', fractureStrength:.72,
    }),
  row(AC_COIL, 'AC_COIL', '交变磁场线圈', 'SOLID', 6.5,
    [0,.75,1.6,77,0,0,20], [0xb878a6,255,0,1,.42], {
      sigma:1.3, fieldSource:'AC_COIL', fractureStrength:.68,
    }),
  row(GROUND, 'GROUND', '接地端口', 'SOLID', 5,
    [0,.3,2,38,0,0,20], [0x67a58a,255,0,1,.42], {
      sigma:1, fieldSource:'GROUND', fractureStrength:.72,
    }),
  row(GRAPHITE, 'GRAPHITE', '石墨电极', 'SOLID', 2.2,
    [0,.45,1.8,42,0,0,20], [0x525464,255,0,1,.9], {
      sigma:.25, fractureStrength:.44, tagMask:T.ACID_IMMUNE,
    }),
  row(COPPER, 'COPPER', '铜', 'SOLID', 8.96,
    [0,1.15,1.25,117,0,0,20], [0xbd7951,255,0,1,.38], {
      sigma:1.6, electrodePotential:.34, z:2, fractureStrength:.9,
    }),
]);
