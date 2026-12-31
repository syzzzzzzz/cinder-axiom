import { regionalCacheLocked } from './events/RegionalSamples';
import { overFloorExit } from './DungeonExit';
import { abyssGate } from './bosses/AbyssBossVariants';
import { physicalBossDepth, crucibleDepth } from './PactProgression';
import { t } from '../i18n/messages';
import { worldLabel } from '../ui/WorldLettering';
import { MUTATOR_NAMES } from './Mutators';
import { BIOMES } from './Biomes';
import type { OptionalRoom } from './OptionalRoom';
import type { DungeonLab } from './DungeonLab';
import { deathEpitaph } from '../lore/DeathEpitaph';
import { drawDungeonVault } from './DungeonVaultPlacement';
export { VaultScene } from './DungeonVaultPlacement';

export function drawDungeonPrompt(d: DungeonLab, c: CanvasRenderingContext2D, ox: number, oy: number) {
    drawDungeonVault(d,c);
    const player = d.wizard.player;
    // Ongoing challenges are readable at their seal, but do not advertise an unavailable action.
    const room = d.contract;
    if (room && !room.actionable && (room.state === 'offered' || room.state === 'active') &&
        room.nearby(player.x + 3, player.y + 6)) {
      worldLabel(c, room.prompt, room.pos.x, room.pos.y - 12, 'trait', '#c8b799');
    }
    const valve = d.biomeContraptions?.nearPressure(player.x + 3, player.y + 6);
    if (valve && !d.overExit && d.chestNearby < 0) {
      const text = valve.d.kind === 'sluice' ? t('放水泄压') : valve.on ? t('关闭风阀') : t('开启风阀');
      worldLabel(c, '[E / ↓] ' + text, valve.d.x, valve.d.y - 13, 'action', '#dbbdff');
    }
    if (!d.boss && (d.overExit || d.chestNearby >= 0)) {
      const p = d.wizard.player,alt=d.tower?.escapeTrail?.portal,
        l = d.overExit
          ? d.run.floor === 4
            ? t('[E / ↓] 拾取炼金核心')
            : d.large && abyssGate(d.run) ? abyssGate(d.run)
          : d.large && physicalBossDepth(d.run.floor) ? t('[E / ↓] 进入法拉第牢笼')
            : d.large && crucibleDepth(d.run.floor) ? t('[E / ↓] 进入裂变圣堂') :
              alt&&overFloorExit(p,alt)?t('[E / ↓] 备用下降') : t('[E / ↓] 进入圣山')
          : regionalCacheLocked(d,d.tower?.chests[d.chestNearby])?t('[E / ↓] 锁箱 · 缺钥匙'):t('[E / ↓] 打开宝箱'),
        px = Math.max(ox + 47, Math.min(ox + d.camera.width - 47, p.x + 3)),
        py = Math.max(oy + 15, p.y - 9);
      worldLabel(c, l, px, py, 'action', '#dbbdff');
    }
}

export function localContract(p: Point, room: OptionalRoom | undefined) {
  return !!room && room.state !== 'claimed' && room.nearby(p.x + 3, p.y + 6);
}

export function actionableContract(d: DungeonLab) {
  return d.nearContract && !!d.contract?.actionable;
}
type Point = {x:number;y:number};

export function currentContract(p: Point, cursed: OptionalRoom | undefined, challenge: OptionalRoom | undefined) {
  if (localContract(p, cursed)) return cursed;
  if (localContract(p, challenge)) return challenge;
  return challenge?.state === 'ready' ? challenge : cursed;
}

export function dungeonAccidentReport(d: DungeonLab) {
  const r = d.run, report = r.summary(d.wizard.wands), player = d.wizard.player, breach = d.runKillKinds.breach;
  const cause=player.lastDamageSource || '生命耗尽',causalChain=player.causalChain;
  return {...report,sandboxed:r.isSandboxed,causalChain,cause,epitaph:deathEpitaph(cause,causalChain),
    biome:d.layout?.title ?? BIOMES[r.biomeId].name,
    mutators:r.mutatorIds.map(id=>MUTATOR_NAMES[id]),breachKills:breach,breachRatio:report.kills?breach/report.kills:0};
}
