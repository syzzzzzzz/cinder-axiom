import { PhysicalBoss, type FaradayAction } from '../gameplay/PhysicalBoss';
import { faradayTarget } from '../gameplay/DungeonBossHost';
import { nearestChain } from '../gameplay/events/MultiActChainRuntime';
import { mountainAction } from '../gameplay/HolyMountain';
import { nearestEvent } from '../gameplay/events/RandomEventSolvers';
import { line } from '../i18n/Expedition';
import { nearbyStation, nearbyCartridge } from '../gameplay/DungeonRigging';
import { VaultScene } from '../gameplay/DungeonVaultPlacement';
import type { GameSession } from '../game/GameSession';

import { lootAction, type LootAction } from './MobileLootAction';

type Point = { x: number; y: number };
type BossAction = Point & { kind: 'boss'; label: string; socket: FaradayAction };
export type FieldAction = (Point & { kind: 'use' | 'bench' | 'fill'; label: string }) | LootAction | BossAction;

export function mobileDungeonAction(s: GameSession, refill?: Point): FieldAction | undefined {
  const d = s.dungeon, p = d.wizard.player;
  if (d.run.state !== 'playing' || p.dead || s.pendingStarter) return;
  const target = (q: Point, label: string, kind: 'use' | 'bench' | 'fill' = 'use'): FieldAction =>
    ({ x: q.x, y: q.y, kind, label });
  const gear = d.gear.nearby;
  if (gear?.beacon) return lootAction(d, gear);
  const socket = faradayTarget(d);
  if (socket) {
    const label = socket.kind === 'repair' ? line('修节点', 'Repair') :
      socket.kind === 'coil' ? line('装线圈', 'Coil') : line('放磁锚', 'Magnet');
    return { x: socket.x, y: socket.y, label, kind: 'boss', socket };
  }
  if (d.overExit) return target(d.boss?.core ?? d.layout.exit, '下潜');
  const offer = mountainAction(d);
  if (offer) return target(offer, offer.label);
  const chain=nearestChain(d);
  if(chain) return target(chain,line('交互','Use'));
  const site = nearestEvent(d);
  if (site) return target(site, site.state === 'shop' ? line('购买', 'Buy') : line('交互', 'Use'));
  const contract = d.contract;
  if (d.nearContract && contract?.actionable) return target(contract.pos, contract.state === 'ready' ? '领取' : '开启');
  const chest = d.tower?.chests[d.chestNearby];
  if (chest) return target(chest, '开箱');
  if (VaultScene.nearby(d) && d.tower?.vault) return target(d.tower.vault, '取样');
  const pressure = d.biomeContraptions?.nearPressure(p.x + 3, p.y + 6);
  if (pressure) return target(pressure.d, '开关');
  const bench = nearbyStation(d);
  const distance = (q: Point) => Math.hypot(q.x - p.x - 3, q.y - p.y - 6);
  if (refill && (!bench || distance(refill) + 3 < distance(bench))) return target(refill, '灌装', 'fill');
  if (bench) return target(bench, '改装', 'bench');
  if (s.lore.plaqueAvailable()) return target({ x: p.x + 3, y: p.y - 2 }, '阅读');
  if (gear) return lootAction(d, gear);
}

export function nearbyMobileMedium(s: GameSession) { return nearbyCartridge(s.dungeon); }

export function useFaradayAction(s: GameSession, socket: FaradayAction | undefined) {
  const d = s.dungeon;
  if (!socket || d.run.state !== 'playing' || d.wizard.player.dead || d.gear.nearby?.beacon) return false;
  return d.boss instanceof PhysicalBoss && d.boss.supply(d.wizard.player, socket);
}
