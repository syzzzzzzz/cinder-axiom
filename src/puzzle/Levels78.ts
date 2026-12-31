import {
  ACID,
  AIR,
  CRYSTAL,
  PRISM_CRYSTAL,
  ICE,
  LAVA,
  METAL,
  OBSIDIAN,
  OIL,
  SAND,
  STONE,
  WATER,
} from '../core/materials';
import { drawRect as r } from './Blueprint';
import type { PuzzleLevel, SolutionStep } from './PuzzleTypes';

const finale: SolutionStep[] = [
  { tick: 0, tool: 'ACID', x1: 133, y1: 74, x2: 142, y2: 74, radius: 2 },
  ...Array.from(
    { length: 5 },
    (_, j): SolutionStep => ({ tick: 60, tool: 'WATER', x1: 119, y1: 52 + j, x2: 158, y2: 52 + j }),
  ),
  { tick: 145, tool: 'ARC', x1: 108, y1: 130 },
  { tick: 650, tool: 'SPARK', x1: 291, y1: 137 },
];
export const LEVELS_78: readonly PuzzleLevel[] = [
  {
    id: 7,
    title: '晶石抗酸窗',
    mechanic: '耐酸与脆裂 · 两条泄流管',
    hint: '左侧紫窗抗酸，只吃冲击。先用酸穿透右侧灰色薄板，再炸开晶窗，把主罐引向下方核心。',
    quota: { ACID: 30, MINI_BOMB: 1 },
    build(w) {
      r(w, 123, 46, 7, 66, CRYSTAL);
      r(w, 221, 46, 7, 66, CRYSTAL);
      r(w, 130, 80, 91, 27, ACID);
      r(w, 130, 107, 91, 5, CRYSTAL);
      r(w, 159, 111, 27, 1, AIR);
      r(w, 221, 108, 70, 4, CRYSTAL);
      r(w, 248, 108, 22, 2, AIR);
      r(w, 248, 110, 22, 1, STONE);
      r(w, 248, 111, 22, 1, AIR);
      r(w, 238, 75, 5, 33, CRYSTAL);
      r(w, 275, 75, 5, 33, CRYSTAL);
      r(w, 144, 120, 6, 90, CRYSTAL);
      r(w, 196, 120, 6, 90, CRYSTAL);
      r(w, 144, 209, 58, 6, CRYSTAL);
      r(w, 234, 145, 5, 55, CRYSTAL);
      r(w, 277, 145, 5, 55, CRYSTAL);
      r(w, 234, 198, 48, 5, CRYSTAL);
      return {
        cores: [{ id: 'prism', x: 169, y: 203 }],
        sensors: [
          {
            id: 'acid-key',
            label: '薄板下方的取样槽',
            x: 239,
            y: 167,
            w: 38,
            h: 31,
            rule: 'COLLECT_MAT',
            targetMat: ACID,
            threshold: 3,
          },
          {
            id: 'prism',
            label: '晶窗后的核心',
            x: 152,
            y: 176,
            w: 41,
            h: 32,
            rule: 'DESTROY_CORE',
            threshold: 1,
            coreIds: ['prism'],
          },
        ],
      };
    },
    solutionSteps: [
      { tick: 0, tool: 'ACID', x1: 250, y1: 105, x2: 266, y2: 105, radius: 1 },
      { tick: 100, tool: 'MINI_BOMB', x1: 173, y1: 108 },
    ],
  },
  {
    id: 8,
    title: '炼金交响曲',
    mechanic: '酸蚀闸门 → 湿沙电桥 → 火油融冰 → 蒸汽冷凝',
    hint: '先腐蚀左上漏斗的灰闸，灌水润湿沙床，再触发左侧露出的金属电极。接着点燃冰塞下方的油槽，让冷却水冲入熔炉。',
    quota: { ACID: 30, WATER: 200, ARC: 1, SPARK: 1 },
    build(w) {
      // Cistern above a narrow sandy gap between opposing electrode tips.
      r(w, 113, 44, 5, 39, CRYSTAL);
      r(w, 161, 44, 5, 39, CRYSTAL);
      r(w, 118, 78, 43, 5, CRYSTAL);
      r(w, 135, 78, 9, 4, AIR);
      r(w, 135, 82, 9, 1, STONE);
      // Low sump catches residual reagent. Crystal guards the terminals but leaves
      // their inner contact faces open: only a filled basin bridges the real gap.
      r(w, 98, 130, 19, 2, METAL);
      r(w, 163, 130, 50, 2, METAL);
      r(w, 113, 120, 54, 19, CRYSTAL);
      r(w, 117, 120, 46, 15, AIR);
      r(w, 117, 134, 46, 1, SAND);
      r(w, 113, 130, 13, 3, METAL);
      r(w, 154, 130, 13, 3, METAL);
      r(w, 117, 126, 10, 4, CRYSTAL);
      r(w, 153, 126, 10, 4, CRYSTAL);
      r(w, 117, 133, 9, 1, CRYSTAL);
      r(w, 154, 133, 9, 1, CRYSTAL);
      r(w, 132, 134, 13, 3, AIR);
      r(w, 211, 130, 2, 55, METAL);
      r(w, 211, 183, 57, 2, METAL);
      // A shallow refractory cup keeps burning oil in contact with the ice throat.
      r(w, 271, 57, 6, 83, CRYSTAL);
      r(w, 315, 57, 6, 83, CRYSTAL);
      r(w, 277, 75, 38, 57, WATER);
      // The sealed feeder contains chilled coolant; this keeps its ice throat intact
      // until the player actually heats it, even with continuous heat diffusion.
      for (let y = 75; y < 132; y++) w.temp.fill(2, y * w.width + 277, y * w.width + 315);
      // A ceramic floor leaves a five-cell coolant throat. The vented oil cup is beside
      // the throat, not sandwiched between the ice cap and an unbroken wooden drain floor.
      r(w, 277, 132, 38, 4, CRYSTAL);
      r(w, 294, 132, 5, 2, WATER);
      for (let y = 132; y < 134; y++) w.temp.fill(2, y * w.width + 294, y * w.width + 299);
      r(w, 294, 134, 5, 2, ICE);
      r(w, 277, 139, 17, 2, METAL);
      r(w, 293, 136, 1, 3, METAL);
      r(w, 277, 137, 16, 2, OIL);
      r(w, 291, 135, 3, 1, METAL);
      // The relay sends real embers upward. A passive drip shield separates the
      // oil workshop; released cooling water runs over its right edge instead.
      r(w, 252, 144, 64, 3, PRISM_CRYSTAL);
      r(w, 266, 153, 5, 81, CRYSTAL);
      r(w, 322, 153, 5, 81, CRYSTAL);
      r(w, 266, 233, 61, 5, CRYSTAL);
      r(w, 260, 150, 35, 4, STONE);
      r(w, 266, 183, 5, 2, METAL);
      r(w, 271, 183, 51, 3, CRYSTAL);
      r(w, 271, 222, 51, 11, LAVA);
      return {
        cores: [
          { id: 'relay', x: 271, y: 184 },
          { id: 'condenser', x: 300, y: 207, trigger: 'STEAM' },
        ],
        sensors: [
          {
            id: 'relay',
            label: '湿沙桥末端继电核心',
            x: 263,
            y: 175,
            w: 16,
            h: 20,
            rule: 'DESTROY_CORE',
            threshold: 1,
            coreIds: ['relay'],
          },
          {
            id: 'quenched',
            label: '熔炉淬成黑曜石',
            x: 269,
            y: 211,
            w: 56,
            h: 23,
            rule: 'COLLECT_MAT',
            threshold: 8,
            targetMat: OBSIDIAN,
          },
          {
            id: 'condenser',
            label: '终端冷凝核心',
            x: 286,
            y: 196,
            w: 29,
            h: 24,
            rule: 'DESTROY_CORE',
            threshold: 1,
            coreIds: ['condenser'],
          },
        ],
      };
    },
    solutionSteps: finale,
  },
];
