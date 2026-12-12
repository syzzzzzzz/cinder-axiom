import { DETACHED } from '../core/Acid';
import { GAS, LIQUID, POWDER, phase } from '../core/materials';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { LightField } from '../render/LightField';
import { seedSteadyStress, stepSteadyStress } from './SteadyStress';
import {
  STRUCTURE_WORKSHOP,seedStructureWorkshop,lightStructureWorkshop,cutStructureWorkshop,
} from './StructureShowcase';
import { seedOpticalShowcase, lightOpticalShowcase } from './OpticalBench';
import { seedAtmosphereShowcase, pulseAtmosphereShowcase } from './AtmosphereShowcase';
import {
  seedThermalShowcase, seedWindShowcase, stepFieldShowcase, pulseWindShowcase,
} from './PresetsFields';
import {
  seedCathedralShowcase, seedStressShowcase, stepArenaShowcase, lightArenaShowcase, pulseArenaShowcase,
} from './PresetsArena';

import { WIND_TUNNEL, seedWindTunnel, lightWindTunnel } from './WindTunnelShowcase';
import { HYDROSTATIC_LAB, seedHydrostaticFixtures } from '../physics/HydrostaticFixtures';

import {
  INDUCTION_LAB, ELECTROCHEMISTRY_LAB, seedInduction, seedElectrochemistry,
} from './PresetsElectromagnetic';

export const SHOWCASES = [
  {
    id: 12, key: 'THERMAL_REACTOR', title: '隔墙导热炼金反应釜', tag: '热传导 / 相变',
    hint: '按 F2 看热沿金属桥穿过隔舱，再观察融冰、汽化和远端引爆。',
    action: '启动导热实验', ambient: 31, seed: seedThermalShowcase,
  },
  {
    id: 13, key: 'VORTEX_TUNNEL', title: '冲击波与涡旋风洞', tag: '压力 / 气流',
    hint: '按两次 F2 看风压；可手动点燃药包，或直接观察定时冲击波。',
    action: '点燃下一组药包', ambient: 25, seed: seedWindShowcase,
  },
  {
    id: 14, key: 'CRYSTAL_CATHEDRAL', title: '晶石与暗影大教堂', tag: '辐射级联 / A-B',
    hint: '在 F1 选 A/B 分屏，比较石柱阴影、晶石透光与高速火球。',
    action: '释放演示火球', ambient: 7, seed: seedCathedralShowcase,
  },
  {
    id: 15, key: 'STRESS_BENCHMARK', title: '十万像素极限压测场', tag: '帧耗时 / 脏区块',
    hint: '按 F1 看分项帧耗时。开始后持续求解，运行中不会清场重置。',
    action: '开始压测', ambient: 22, seed: seedStressShowcase,
  },
  {
    id: 16, key: 'STEADY_STATE_STRESS', title: '稳态多物理场压测炉', tag: '持续供料 / 稳态',
    hint: '顶部周期供料，底部排泄；按 F1 看长时间负载，不把启动峰值当成稳态。',
    action: '启动稳态压测', ambient: 25, seed: seedSteadyStress,
  },
  {
    id: 17, key: 'OPTICAL_BENCH', title: '晶石透镜光热台', tag: '折射 / 聚光升温',
    hint: '运行实验后，按 F2 看焦点升温。擦除透镜可比较未聚焦的光束。',
    action: '启动光热实验', ambient: 12, seed: seedOpticalShowcase,
  },
  {
    id: 18, key: 'ATMOSPHERE_CHAMBERS', title: '缺氧回燃与蒸汽压力舱', tag: '气体 / 结构破裂',
    hint: '运行后观察封舱；待明火减弱，再点「打开回燃舱」观察开口后的变化。',
    action: '运行／打开回燃舱', ambient: 16, seed: seedAtmosphereShowcase,
  },
  {
    id: STRUCTURE_WORKSHOP, key: 'STRUCTURE_WORKSHOP', title: '承重坍塌与液面倒影', tag: '刚体 / 倒影',
    hint: '切断承重柱的接梁处：先看预警，再看整条横梁掉进左侧集水池。右侧可对比水油倒影。',
    action: '切断承重柱', ambient: 22, seed: seedStructureWorkshop,
  },
  {
    id: WIND_TUNNEL, key: 'REALISTIC_WIND_TUNNEL', title: '拟真风洞实验室', tag: '绕流 / 文丘里 / 烟线',
    hint: '运行后观察烟线绕过试件。可换型、拖拽喷口定角，分别打开风速箭头与静压云图。',
    action: '运行风洞实验', ambient: 35, seed: seedWindTunnel,
  },
  {
    id: HYDROSTATIC_LAB, key: 'HYDROSTATIC_LAB', title: '连通器与水坝', tag: '静水压 / 溢流',
    hint: '左侧两支管只从底部连通；右侧蓄水跨过堰顶。开关压力耦合做对照。',
    action: '运行静水压实验', ambient: 38, seed: seedHydrostaticFixtures,
  },
  {
    id: INDUCTION_LAB, key: 'INDUCTION_LAB', title: '电磁感应与交叉场实验台', tag: '感应热 / 磁流体',
    hint: '左：隔气凝胶加热铁盘。中：永磁体。右：拖动电驱滑杆，观察密封槽内液态金属。',
    action: '运行感应实验', ambient: 52, seed: seedInduction,
  },
  {
    id: ELECTROCHEMISTRY_LAB, key: 'ELECTROCHEMISTRY_LAB', title: '电解与原电池化学台', tag: '电解 / 开路对照',
    hint: '左：水电解。中：低电势对照。右：铁铜原电池，擦断顶部石墨桥观察电流。',
    action: '运行电化学实验', ambient: 52, seed: seedElectrochemistry,
  },
] as const;

export function getShowcase(id: number): typeof SHOWCASES[number] | undefined {
  return SHOWCASES[id - 12];
}

export function resolveShowcase(key: string) {
  return SHOWCASES.find((entry) => entry.key === key.toUpperCase().replaceAll('-', '_'))?.id;
}

export function tickShowcase(sim: SimulationEngine, id: number) {
  if (id === 12 || id === 13) stepFieldShowcase(sim, id, sim.ticks);
  if (id === 14 || id === 15) stepArenaShowcase(sim, id, sim.ticks);
  if (id === 16) stepSteadyStress(sim, sim.ticks);
}

export function showArenaLighting(field: LightField, sim: SimulationEngine, id: number) {
  if (id === 14 || id === 15) lightArenaShowcase(field, sim, id);
  if (id === 17) lightOpticalShowcase(field);
  if (id === WIND_TUNNEL) lightWindTunnel(field);
  if (id === STRUCTURE_WORKSHOP) lightStructureWorkshop(field);
}

export function pulseShowcase(sim: SimulationEngine, id: number) {
  if (id === STRUCTURE_WORKSHOP) return cutStructureWorkshop(sim);
  if (id === 18) return pulseAtmosphereShowcase(sim);
  if (id === 17 || id === WIND_TUNNEL) return true;
  if (id === 13) {
    pulseWindShowcase(sim);
    return true;
  }
  if (id === 14) {
    pulseArenaShowcase(sim, id);
    return true;
  }
  return false;
}

/** Requested benchmark count: mobile particles in the dirty solver bounds, not pixels merely present. */
export function countActivePixels(sim: SimulationEngine) {
  const w = sim.world, r = sim.dirty.curr;
  let count = 0;
  for (let c = 0; c < r.x1.length; c++) {
    if (r.x1[c] < 0) continue;
    for (let y = r.y0[c]; y <= r.y1[c]; y++) {
      for (let x = r.x0[c], i = y * w.width + x; x <= r.x1[c]; x++, i++) {
        const m = phase[w.mat[i]];
        if (m === GAS || m === LIQUID || m === POWDER || (w.flags[i] & DETACHED)) count++;
      }
    }
  }
  return count;
}
