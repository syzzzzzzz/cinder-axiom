import { MUTATOR_NAMES } from './Mutators';
import { BIOMES } from './Biomes';
import type { OptionalRoom } from './OptionalRoom';
import type { DungeonLab } from './DungeonLab';
import { deathEpitaph } from '../lore/DeathEpitaph';
import { drawDungeonVault } from './DungeonVaultPlacement';
export { VaultScene } from './DungeonVaultPlacement';

export function drawDungeonPrompt(d: DungeonLab, c: CanvasRenderingContext2D, ox: number, oy: number,
  recentlyOpened: boolean) {
    drawDungeonVault(d,c);
    if (!d.boss && (d.overExit || d.chestNearby >= 0 || recentlyOpened)) {
      const p = d.wizard.player,
        l = d.overExit
          ? d.run.floor === 4
            ? '[E / ↓] 拾取炼金核心'
            : '[E / ↓] 进入圣山'
          : recentlyOpened
            ? '发现散落金币'
            : '[E / ↓] 打开宝箱',
        px = Math.max(ox + 47, Math.min(ox + d.camera.width - 47, p.x + 3)),
        py = Math.max(oy + 15, p.y - 9);
      c.font = '8px system-ui';
      c.textAlign = 'center';
      c.fillStyle = '#111125e8';
      c.fillRect(px - 43, py - 9, 86, 13);
      c.fillStyle = '#f0d7ff';
      c.fillText(l, px, py);
      c.textAlign = 'start';
    }
}

export function localContract(p: Point, room: OptionalRoom | undefined) {
  return room?.state !== 'claimed' && room?.nearby(p.x+3,p.y+6);
}
type Point = {x:number;y:number};

export function dungeonAccidentReport(d: DungeonLab) {
  const r = d.run, report = r.summary(d.wizard.wands), player = d.wizard.player, breach = d.runKillKinds.breach;
  const cause=player.lastDamageSource || '生命耗尽',causalChain=player.causalChain;
  return {...report,sandboxed:r.isSandboxed,causalChain,cause,epitaph:deathEpitaph(cause,causalChain),
    biome:d.layout?.title ?? BIOMES[r.biomeId].name,
    mutators:r.mutatorIds.map(id=>MUTATOR_NAMES[id]),breachKills:breach,breachRatio:report.kills?breach/report.kills:0};
}
