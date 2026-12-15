import { abyssBossAt } from './bosses/AbyssBossVariants';
import { unlockReconstruction } from './Endings';
import { bindInvestigation } from '../lore/Investigation';
import { chamberEntered, onBossDeath } from './meta/Campaign';
import type { DungeonLab } from './DungeonLab';
import { BossCrucible } from './BossCrucible';
import { PhysicalBoss } from './PhysicalBoss';
import { generatePhysicalBossHall } from './PhysicalBossHall';
import { bossAudio } from './DungeonAudioCues';

export { physicalBossDepth } from './PactProgression';
export const isPhysicalBossHall = (title?: string) => title === '法拉第熔核';
export const generateBossHall = generatePhysicalBossHall;
export function bindDungeonBoss(d: DungeonLab) {
  bindInvestigation(d);
  const b = d.boss;
  if (!b) return;
  bossAudio(d, b);
  b.onDefeated = () => {
    const { x, y } = b.snapshot();
    d.enemies.dropBossGold(x, y);
    onBossDeath(d);
  };
}
export function attachDungeonBoss(d: DungeonLab) {
  const id = abyssBossAt(d.run.floor);
  d.boss = !d.tower?.cathedral ? undefined : isPhysicalBossHall(d.tower.title)
    ? new PhysicalBoss(d.sim, d.run.floor === 3, id === 'faraday_superconducting')
    : new BossCrucible(d.sim, id === 'crucible_fission_corona');
  if (d.boss instanceof BossCrucible) d.boss.reconstructionEligible = unlockReconstruction(d.run);
  if (d.boss) chamberEntered(d);
  bindDungeonBoss(d);
}
export const supportsBossInteraction = (d: DungeonLab) => d.boss instanceof PhysicalBoss && !d.boss.dead;
