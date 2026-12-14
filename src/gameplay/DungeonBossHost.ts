import type { DungeonLab } from './DungeonLab';
import { BossCrucible } from './BossCrucible';
import { PhysicalBoss } from './PhysicalBoss';
import { generatePhysicalBossHall } from './PhysicalBossHall';
import { bossAudio } from './DungeonAudioCues';

export const physicalBossDepth = (n: number) => n === 3 || n >= 8 && n % 4 === 0;
export const isPhysicalBossHall = (title?: string) => title === '法拉第熔核';
export const generateBossHall = generatePhysicalBossHall;
export function bindDungeonBoss(d: DungeonLab) {
  const b = d.boss;
  if (!b) return;
  bossAudio(d, b);
  b.onDefeated = () => {
    const { x, y } = b.snapshot();
    d.enemies.dropBossGold(x, y);
  };
}
export function attachDungeonBoss(d: DungeonLab) {
  d.boss = !d.tower?.cathedral ? undefined :
    isPhysicalBossHall(d.tower.title) ? new PhysicalBoss(d.sim, d.run.floor === 3) : new BossCrucible(d.sim);
  bindDungeonBoss(d);
}
export const supportsBossInteraction = (d: DungeonLab) => d.boss instanceof PhysicalBoss && !d.boss.dead;
