import { drawRect as box } from './Blueprint';
import { STONE, WOOD, WATER, METAL, SAND, GUNPOWDER } from '../core/materials';
import type { PuzzleLevel, SolutionStep } from './PuzzleTypes';

const oilSteps: SolutionStep[] = [];
for (let y = 0; y < 5; y++)
  oilSteps.push({ tick: 0, tool: 'OIL', x1: 175, y1: 144 + y, x2: 210, y2: 144 + y });
for (let y = 0; y < 5; y++)
  oilSteps.push({ tick: 110, tool: 'WATER', x1: 166, y1: 139 + y, x2: 217, y2: 139 + y });
oilSteps.push({ tick: 250, tool: 'SPARK', x1: 269, y1: 170 });
export const LEVELS_12: readonly PuzzleLevel[] = [
  {
    id: 1,
    title: '油浮暗道',
    mechanic: '密度分层 · 隔墙引火',
    hint: '先把油倒进左槽，让它沿水面穿过石帘。再从左边补水，抬高油线，最后点燃油面。',
    quota: { OIL: 180, WATER: 260, SPARK: 2 },
    build(w) {
      box(w, 150, 192, 157, 14, STONE);
      box(w, 150, 114, 14, 78, STONE);
      box(w, 293, 114, 14, 78, STONE);
      box(w, 224, 79, 14, 86, STONE);
      box(w, 203, 73, 56, 7, STONE);
      box(w, 164, 174, 129, 18, WATER);
      box(w, 275, 168, 18, 3, WOOD);
      return {
        cores: [{ id: 'pilot', x: 280, y: 165, radius: 3 }],
        sensors: [
          {
            id: 'lit',
            label: '引燃右槽的核心',
            x: 272,
            y: 153,
            w: 21,
            h: 18,
            rule: 'DESTROY_CORE',
            coreIds: ['pilot'],
            threshold: 1,
          },
        ],
        lights: [
          { x: 154, y: 106, r: 176, g: 95, b: 34 },
          { x: 304, y: 108, r: 162, g: 92, b: 44 },
        ],
      };
    },
    solutionSteps: oilSteps,
  },
  {
    id: 2,
    title: '湿润导线',
    mechanic: '水膜导电 · 密室引爆',
    hint: '两段导线之间是 26 像素的干沙。把水浇在沙面，等水膜接上两端，再对左侧金属端子放电。',
    quota: { WATER: 180, ARC: 2 },
    build(w) {
      box(w, 100, 171, 246, 14, STONE);
      box(w, 124, 162, 84, 9, METAL);
      box(w, 234, 162, 68, 9, METAL);
      box(w, 208, 164, 26, 7, SAND); // The shallow trough retains a continuous water film.
      box(w, 266, 116, 80, 14, STONE);
      box(w, 266, 130, 14, 41, STONE);
      box(w, 332, 130, 14, 41, STONE);
      box(w, 258, 164, 46, 4, METAL); // Feed-through embedded in the sealed wall.
      box(w, 300, 163, 21, 8, GUNPOWDER);
      return {
        cores: [{ id: 'magazine', x: 317, y: 158, radius: 4 }],
        sensors: [
          {
            id: 'open',
            label: '引爆密室核心',
            x: 234,
            y: 130,
            w: 98,
            h: 41,
            rule: 'DESTROY_CORE',
            threshold: 1,
            coreIds: ['magazine'],
          },
        ],
        lights: [
          { x: 126, y: 147, r: 166, g: 124, b: 61 },
          { x: 334, y: 106, r: 143, g: 96, b: 37 },
        ],
      };
    },
    solutionSteps: [
      { tick: 0, tool: 'WATER', x1: 211, y1: 153, x2: 230, y2: 153, radius: 3 },
      { tick: 50, tool: 'ARC', x1: 129, y1: 162 },
    ],
  },
];
