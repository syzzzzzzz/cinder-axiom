import type { PuzzleLevel } from './PuzzleTypes';
import { drawRect as rect, drawLine as line } from './Blueprint';
import { AIR, STONE, METAL, WATER, OIL, LAVA, ICE, WOOD } from '../core/materials';

export const LEVELS_56: readonly PuzzleLevel[] = [
  {
    id: 5,
    title: '翻墙甘霖',
    mechanic: '蒸发、越墙、冷凝',
    hint: '往左锅的岩浆表面加水。热蒸汽沿上升的管顶绕过石墙，在右侧冷凝板下化作雨滴。',
    quota: { WATER: 320 },
    build(w) {
      rect(w, 170, 157, 123, 14, STONE);
      rect(w, 170, 63, 14, 95, STONE);
      rect(w, 279, 60, 14, 98, STONE);
      rect(w, 223, 92, 14, 65, STONE);
      rect(w, 184, 137, 39, 20, LAVA);
      line(w, 183, 76, 238, 52, METAL, 4);
      line(w, 238, 52, 278, 64, METAL, 4);
      line(w, 277, 130, 241, 153, STONE, 5);
      return {
        sensors: [
          {
            id: 'rain',
            label: '冷凝雨扑灭炭火',
            x: 237,
            y: 75,
            w: 42,
            h: 82,
            rule: 'EXTINGUISH_AREA',
            threshold: 0,
          },
        ],
        embers: [{ x: 238, y: 155 }],
        thermostats: [
          { x: 183, y: 48, w: 54, h: 40, temperature: 105 },
          { x: 237, y: 48, w: 42, h: 25, temperature: 5 },
        ],
        lights: [
          { x: 203, y: 130, r: 180, g: 70, b: 22 },
          { x: 262, y: 73, r: 40, g: 112, b: 166 },
        ],
      };
    },
    solutionSteps: [{ tick: 0, tool: 'WATER', x1: 187, y1: 128, x2: 219, y2: 128, radius: 4 }],
  },
  {
    id: 6,
    title: '冰封泄洪',
    mechanic: '冰塞融穿 · 双液分流',
    hint: '点燃双槽底部的木质引火条，冰塞融化后，左槽水会扑灭安全火。让右槽原油流到核心，再点燃油面。',
    quota: { SPARK: 2, OIL: 80 },
    build(w) {
      rect(w, 143, 82, 14, 66, STONE);
      rect(w, 215, 82, 14, 66, STONE);
      rect(w, 287, 82, 14, 66, STONE);
      rect(w, 157, 136, 130, 12, ICE);
      rect(w, 239, 136, 40, 11, OIL);
      rect(w, 157, 111, 58, 25, WATER);
      rect(w, 229, 111, 58, 25, OIL);
      // A chilled feeder sits above each thin ice diaphragm; a dry wooden pilot heats their metal flange.
      rect(w, 203, 136, 12, 11, WATER);
      rect(w, 229, 136, 12, 11, OIL);
      rect(w, 155, 148, 48, 2, WOOD);
      rect(w, 211, 148, 20, 1, METAL);
      rect(w, 143, 149, 14, 62, STONE);
      rect(w, 215, 149, 14, 62, STONE);
      rect(w, 287, 149, 14, 62, STONE);
      rect(w, 143, 210, 158, 14, STONE);
      // A real lateral flue supplies the wick. Masonry shields the oil sump from the first flame.
      rect(w, 215, 149, 12, 5, AIR);
      rect(w, 215, 149, 12, 2, WOOD);
      // The vault starts cold once; never thermostat the seals or script a release by time.
      for (let y=72;y<158;y++) for (let x=142;x<302;x++) {
        const i=y*w.width+x;
        if (w.mat[i]!==ICE) w.temp[i]=4;
      }
      return {
        sensors: [
          {
            id: 'safety',
            label: '熄灭安全火',
            x: 157,
            y: 192,
            w: 58,
            h: 18,
            rule: 'EXTINGUISH_AREA',
            threshold: 0,
          },
          {
            id: 'vault',
            label: '引燃油槽核心',
            x: 265,
            y: 198,
            w: 22,
            h: 12,
            rule: 'DESTROY_CORE',
            coreIds: ['vault-core'],
            threshold: 1,
          },
        ],
        cores: [{ id: 'vault-core', x: 276, y: 205, radius: 3 }],
        embers: [{ x: 183, y: 208 }],
        lights: [
          { x: 164, y: 96, r: 70, g: 140, b: 190 },
          { x: 270, y: 95, r: 136, g: 100, b: 171 },
        ],
      };
    },
    solutionSteps: [
      { tick: 0, tool: 'SPARK', x1: 226, y1: 149 },
      { tick: 800, tool: 'SPARK', x1: 260, y1: 202 },
    ],
  },
];
