import type { GridWorld } from '../core/GridWorld';
import { AIR, BURNING, FIRE, LAVA, WATER, OIL, ACID, SOLID, phase } from '../core/materials';

export type DangerCue = 'oil' | 'flood' | 'attack' | 'stone' | 'hiss' | 'frost';
export type FloodGate = { x: number; y: number; width: number; height: number };

export class IncidentTrail {
  private events: { tick: number; key: string; text: string }[] = [];

  reset() {
    this.events.length = 0;
  }
  record(tick: number, key: string, text: string) {
    const last = this.events.at(-1);
    if (last?.key === key && tick - last.tick < 120) {
      last.tick = tick;
      last.text = text;
      return;
    }
    this.events.push({ tick, key, text });
    if (this.events.length > 48) this.events.shift();
  }
  recent(tick: number) {
    return this.events.filter((e) => tick - e.tick < 120).slice(-5).map((e) => e.text);
  }
}

export function nearbyIgnition(w: GridWorld, cx: number, cy: number) {
  for (let y = Math.max(0, cy - 18); y <= Math.min(w.height - 1, cy + 18); y++)
    for (let x = Math.max(0, cx - 18); x <= Math.min(w.width - 1, cx + 18); x++) {
      const i = y * w.width + x;
      if ((x - cx) ** 2 + (y - cy) ** 2 > 324) continue;
      if (w.mat[i] === FIRE || w.mat[i] === LAVA || (w.flags[i] & BURNING)) return true;
    }
  return false;
}

// A dry, intact, or far-away floodgate must not generate a warning.
export function loadedFailingGate(w: GridWorld, gates: readonly FloodGate[], x: number, y: number) {
  for (const gate of gates) {
    if (y <= gate.y || y - gate.y > 190 || x < gate.x - 14 || x >= gate.x + gate.width + 14) continue;
    for (let gx = gate.x; gx < gate.x + gate.width; gx++) {
      const top = gate.y * w.width + gx;
      let wet = false;
      for (let dy = -4; dy <= 1; dy++) {
        const m = w.mat[top + dy * w.width];
        if (m === WATER || m === OIL || m === ACID || m === LAVA) wet = true;
      }
      if (!wet) continue;
      let intact = 0;
      for (let j = 0; j < gate.height; j++) {
        const i = top + j * w.width;
        if (w.mat[i] !== AIR && phase[w.mat[i]] === SOLID && !(w.flags[i] & BURNING)) intact++;
      }
      if (intact < gate.height) return true;
    }
  }
  return false;
}
