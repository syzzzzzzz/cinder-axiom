import * as M from '../core/materials';
import { drawRect as rect, drawLine as line } from './Blueprint';
import type { PuzzleLevel } from './PuzzleTypes';
export const LEVELS_34: readonly PuzzleLevel[] = [
  {
    id: 3,
    title: '熔岩造桥',
    mechanic: '水冷凝岩 · 滚球',
    hint: '先点燃蓄水槽底部的木闸。等熔岩表面凝成黑曜石，再点燃绿球前的木挡板。',
    quota: { SPARK: 2 },
    build(w) {
      for (let x = 30; x < 210; x++) {
        const y = 73 + Math.floor((x - 30) * 0.55);
        rect(w, x, y, 1, 244 - y, M.STONE);
      }
      rect(w, 210, 175, 42, 67, M.LAVA);
      // A fresh pour has sensible heat above the freezing plateau. Set it only at generation;
      // otherwise the cold bank crusts as ordinary stone before the released water can quench its edge.
      for (let y = 175; y < 242; y++) w.temp.fill(1250, y*w.width+210, y*w.width+252);
      rect(w, 210, 242, 42, 4, M.STONE);
      for (let x = 252; x < 452; x++) {
        const y = Math.min(237, 177 + Math.floor((x - 252) * 0.45));
        rect(w, x, y, 1, 247 - y, M.STONE);
      }
      // A narrow replaceable stop sits in a shallow ash-catching recess.
      rect(w, 102, 112, 3, 6, M.AIR);
      rect(w, 103, 105, 1, 9, M.WOOD);
      rect(w, 207, 49, 3, 41, M.GLASS);
      rect(w, 252, 49, 3, 41, M.GLASS);
      rect(w, 210, 87, 42, 2, M.WOOD);
      // A split refractory weir distributes the real released water toward both banks.
      // No initial obsidian, cold source, or hand-created bridge cells.
      for (let k=0;k<6;k++) {
        rect(w,230-k*2,135+k,2,2,M.GLASS);
        rect(w,232+k*2,135+k,2,2,M.GLASS);
      }
      rect(w, 210, 81, 42, 6, M.WATER);
      return {
        balls: [{ id: 'seed', x: 82, y: 92 }],
        sensors: [
          {
            id: 'dock',
            label: '运送绿球',
            rule: 'ENTITY_GOAL',
            entityId: 'seed',
            x: 269,
            y: 158,
            w: 70,
            h: 60,
            threshold: 1,
          },
        ],
      };
    },
    solutionSteps: [
      { tick: 0, tool: 'SPARK', x1: 232, y1: 87 },
      { tick: 300, tool: 'SPARK', x1: 103, y1: 107 },
    ],
  },
  {
    id: 4,
    title: '酸液手术',
    mechanic: '蚀穿金属膜 · 排液活塞 · 分路点火',
    hint: '沿砂斗底部的薄金属膜注酸；下落的砂粒把酸液挤进导槽。等酸液冲开油闸，再点燃右方油路。',
    quota: { ACID: 35, SPARK: 1 },
    build(w) {
      // Granular displacement piston. The metal membrane is isolated from the acid bath until
      // the player primes it, so an undisturbed reservoir never self-opens.
      rect(w, 129, 26, 3, 47, M.CRYSTAL);
      rect(w, 152, 26, 3, 40, M.CRYSTAL);
      rect(w, 132, 37, 20, 25, M.SAND);
      rect(w, 132, 67, 23, 1, M.METAL);
      rect(w, 129, 70, 3, 51, M.CRYSTAL);
      rect(w, 132, 118, 25, 3, M.CRYSTAL);
      rect(w, 157, 97, 3, 24, M.CRYSTAL);
      rect(w, 132, 100, 25, 18, M.ACID);
      line(w, 157, 98, 236, 147, M.CRYSTAL, 4);
      rect(w, 234, 149, 5, 23, M.WOOD);
      rect(w, 206, 170, 33, 3, M.GLASS);
      rect(w, 206, 151, 3, 19, M.GLASS);
      rect(w, 209, 158, 25, 12, M.OIL);
      line(w, 239, 175, 300, 209, M.GLASS, 4);
      rect(w, 291, 211, 83, 4, M.CRYSTAL);
      rect(w, 370, 193, 4, 20, M.CRYSTAL);
      rect(w, 325, 205, 45, 6, M.OIL);
      rect(w, 376, 180, 44, 3, M.GLASS);
      rect(w, 376, 169, 3, 11, M.GLASS);
      rect(w, 417, 169, 3, 11, M.GLASS);
      rect(w, 379, 176, 38, 4, M.OIL);
      return {
        cores: [
          { id: 'neck', x: 249, y: 177 },
          { id: 'retort', x: 412, y: 173 },
        ],
        sensors: [
          {
            id: 'surgery',
            label: '摧毁两个核心',
            x: 245,
            y: 173,
            w: 10,
            h: 10,
            rule: 'DESTROY_CORE',
            coreIds: ['neck', 'retort'],
            threshold: 2,
          },
        ],
      };
    },
    solutionSteps: [
      { tick: 0, tool: 'ACID', x1: 135, y1: 65, x2: 151, y2: 65, radius: 1 },
      { tick: 206, tool: 'SPARK', x1: 392, y1: 179 },
    ],
  },
];
