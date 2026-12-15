import { physicalReactions } from './enemies/InteractiveHits';
import type { Enemy } from './EnemyBody';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { KillKind } from '../telemetry/TelemetryClient';

const fallingMatter = new Set(['环境坍塌', '环境刚体砸击', '环境落石', '环境碎片', '环境断链', '环境坠落']);
const carriedHazards = new Set(['环境溺水', '环境水汽', '熔岩', '腐蚀', '火焰']);
const linkedFields = new Set(['环境电弧', '环境涡流', '环境爆燃', '环境蒸汽', '环境铝热剂','环境腐蚀']);

export function enemyKillKind(sim: SimulationEngine, enemy: Enemy, x: number, y: number): KillKind {
  if (!enemy.env) return 'direct';
  const source = enemy.fatalSource, falling = fallingMatter.has(source);
  if ((falling || carriedHazards.has(source)) && sim.isBreachKill(x, y)) return 'breach';
  if (source === '环境回燃') return 'backdraft';
  return falling || linkedFields.has(source) || physicalReactions.has(source) ? 'physicalChain' : 'environment';
}
