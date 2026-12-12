import { reducedMotion } from '../ui/MotionPreference';
import { sensoryOf } from './SensoryDirector';
import type { GameSession } from './GameSession';
import type { WebGLRenderer } from '../render/WebGLRenderer';

const colors = { MINES: 1, FLOODED: 2, CORROSIVE: 3, FOUNDRY: 4, FROZEN_VAULT: 5, CRYSTAL_HALL: 6 };
export class PresentationOptics {
  private world?: GameSession['sim']['world'];
  private stamp = -1;
  private wave = 0;
  private x = 0;
  private y = 0;
  private at = -100;
  private amplitude = 0;
  update(s: GameSession, r: WebGLRenderer) {
    const sim = s.sim, inRun = s.isDungeon(), tick = sim.ticks, j = inRun ? s.dungeon.enemies.deaths : undefined;
    if (this.world !== sim.world) {
      this.world = sim.world; this.stamp = this.at = -100; this.wave = 0;
    }
    const biome = inRun ? s.dungeon.tower?.biomeId : undefined;
    r.gradeBiome = biome ? colors[biome] : 0;
    const nextWave = j && j.bossAge >= 0 ? j.bossWaves : 0;
    if (j && nextWave > this.wave) {
      this.x = j.bossX; this.y = j.bossY; this.at = tick; this.amplitude = 1;
    } else if (this.stamp !== tick && sim.frameEvents.explosionCount > 0) {
      const b = sim.explosions;
      this.x = b.centerX; this.y = b.centerY; this.at = tick;
      this.amplitude = Math.min(0.85, b.waveRadius / 26);
    }
    const cue = sensoryOf(s)?.image;
    if (cue?.tick === tick && (this.at !== tick || cue.strength > this.amplitude)) {
      this.x = cue.x; this.y = cue.y; this.at = tick; this.amplitude = cue.strength;
    }
    this.wave = nextWave;
    this.stamp = tick;
    const age = tick - this.at, v = s.viewport;
    r.postShock[0] = (this.x - v.x) / v.width;
    r.postShock[1] = (this.y - v.y) / v.height;
    r.postShock[2] = (6 + age * 4) / v.height;
    r.postShock[3] = !reducedMotion() && age < 16 ? this.amplitude * (1 - age / 16) : 0;
  }
}
