import type { BiomeId } from '../gameplay/Biomes';
import { english } from '../i18n/locale';
import { evidenceEn } from '../i18n/lore-en';
import { EVIDENCE, type Evidence } from '../i18n/lore-zh';

export const families = {
  fire: ['热能', 'heat'], collapse: ['塌方', 'collapse'], blast: ['爆燃', 'blast'], acid: ['酸蚀', 'acid'],
  water: ['水压', 'water'], shock: ['感电', 'shock'], frost: ['碎冰', 'frost'], prism: ['折射', 'prism'],
};
export type Family = keyof typeof families;
type Nodes = readonly [Evidence, Evidence, Evidence, Evidence];
export const evidenceText = (key: Evidence, en = english) => en ? evidenceEn[key] : EVIDENCE[key];
export const local = (zh: string, en: string) => english ? en : zh;

function chain(id: string, zh: string, en: string, family: Family, ...nodes: Nodes) {
  return { id, title: local(zh, en), family, nodes };
}

// The order is also the preferred lead for plaque, rescue, vault and physical takedown.
export const chains = {
  MINES: [
    chain('lamps', '先亮的横梁', 'Before the lamps', 'fire', 'MINES', 'P_MINES', 'F03', 'FIRE_BURN'),
    chain('arch', '失踪的拱心石', 'Missing keystone', 'collapse',
      'D11', 'STRUCTURAL_COLLAPSE', 'D12', 'RIGID_CRUSH'),
    chain('sling', '十步之外', 'Beyond ten paces', 'blast', 'PRESSURE_HIGH', 'TNT', 'D02', 'SELF_BLAST'),
    chain('seam', '封墙后的灯油', 'Behind the seal', 'fire', 'MUD_GLOB', 'T06', 'MINING_LASER', 'D03'),
  ],
  FLOODED: [
    chain('boots', '水闸回路', 'Gate circuit', 'shock', 'FLOODED', 'P_FLOODED', 'L06', 'ELECTROCUTION'),
    chain('breastplate', '甲上的水线', 'High-water mark', 'shock', 'L10', 'D01', 'D07', 'L07'),
    chain('cistern', '倒流的河', 'Inverted river', 'water', 'PRESSURE_WATER', 'TEMP_BOILING', 'T08', 'T09'),
    chain('valve', '闸后余压', 'Residual pressure', 'water', 'ARC_LIGHTNING', 'F10', 'F11', 'DEPTH_6'),
  ],
  CORROSIVE: [
    chain('seal', '无风熄灯', 'Still air', 'acid', 'CORROSIVE', 'P_CORROSIVE', 'OXYGEN_THIN', 'HYPOXIA_ACID'),
    chain('breath', '第二口呼吸', 'Second breath', 'blast', 'F01', 'F07', 'F02', 'BACKDRAFT'),
    chain('bile', '墙厚失效', 'Failing walls', 'acid', 'D06', 'F09', 'TAR_WEB', 'F04'),
    chain('wick', '越岸的火星', 'Drifting spark', 'fire', 'ETHER_BOMB', 'F05', 'F08', 'D04'),
  ],
  FOUNDRY: [
    chain('rib', '铁骨导热', 'Iron ribs', 'fire', 'FOUNDRY', 'P_FOUNDRY', 'T01', 'THERMAL_CONDUCTION'),
    chain('burial', '向下的火', 'Descending fire', 'blast', 'THERMITE_LANCE', 'T05', 'T02', 'L09'),
    chain('anchor', '三条空链', 'Empty chains', 'collapse', 'PHASE_1', 'D08', 'PHASE_2', 'BOSS_CRUCIBLE'),
    chain('sun', '日落之后', 'After sunset', 'fire', 'DEPTH_5', 'PHASE_3', 'D09', 'ENDING_CORE'),
  ],
  FROZEN_VAULT: [
    chain('joint', '冰桥遗骸', 'Brittle bridge', 'frost', 'FROZEN_VAULT', 'P_FROZEN_VAULT', 'T07', 'BRITTLE_FALL'),
    chain('spill', '泄漏与淬火', 'Leak and quench', 'fire', 'CRYO_JET', 'T03', 'T10', 'T04'),
    chain('lens', '冰火透镜', 'Ice lens', 'prism', 'L03', 'L04', 'F06', 'DEPTH_7'),
    chain('grave', '空缺的编号', 'Vacant number', 'fire', 'CURSED_WAND', 'DEFAULT', 'DEPTH_8', 'ENDING_ABYSS'),
  ],
  CRYSTAL_HALL: [
    chain('ambush', '三重伏击', 'Triple ambush', 'prism',
      'CRYSTAL_HALL', 'P_CRYSTAL_HALL', 'L01', 'REFRACTION_BEAM'),
    chain('lock', '无齿之锁', 'Keyless lock', 'prism', 'PRISM_BEAM', 'L08', 'L02', 'D05'),
    chain('handle', '借来的光', 'Borrowed light', 'fire', 'T11', 'L05', 'D10', 'N0'),
    chain('axiom', '最后的公式', 'Final formula', 'collapse', 'START', 'REFORGED_WAND', 'N1', 'N2'),
  ],
} satisfies Record<BiomeId, ReturnType<typeof chain>[]>;
export const allChains = Object.values(chains).flat();
