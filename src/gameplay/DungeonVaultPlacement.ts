import { worldLabel } from '../ui/WorldLettering';
import type { GridWorld } from '../core/GridWorld';
import { AIR, LIQUID, phase } from '../core/materials';
import { recipeHash } from './AlchemyAnvil';
import { BIOME_IDS } from './Biomes';
import type { DungeonLab } from './DungeonLab';
import type { TowerLayout } from './TowerGen';
import { PhysicalVault, VAULT_H, VAULT_KINDS, VAULT_W } from './PhysicalVault';

type Pose = { x: number; y: number };
type Rect = Pose & { width: number; height: number };
const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

/** A side vault starts at a physically reachable standing pose; its landing must not bury existing content. */
export function placeDungeonVault(w: GridWorld, tower: TowerLayout, poses: readonly Pose[], seed: string) {
  if (!tower.grammar) return undefined;
  const blueprint = tower.blueprintPlacement;
  const protect: Rect[] = [
    tower.grammar.secretRoom, ...tower.journeyTerrain ?? [], ...tower.weakPoints, ...(tower.oneWayPlatforms ?? []),
    ...(tower.depth === 1 ? [{ x:tower.spawn.x+(tower.openingDirection===-1?-170:0),
      y:tower.spawn.y-34,width:170,height:51+(tower.openingDrop??0) }] : []),
    ...(blueprint ? [{ x: blueprint.x * 16, y: blueprint.y * 16, width: blueprint.width * 16,
      height: blueprint.height * 16 }] : []),
    ...(tower.biomeDevices ?? []).flatMap(d => 'chamber' in d && d.chamber ? [d.chamber] : [
      { x: d.x - 16, y: d.y - 16, width: 32, height: 32 },
    ]),
    ...(tower.landmark ? [tower.landmark] : []), ...(tower.secretWall ? [tower.secretWall] : []),
    ...[tower.spawn, tower.exit, ...tower.chests, ...tower.enemies, ...(tower.entities ?? [])].map(p => ({
      x: p.x - 28, y: p.y - 22, width: 56, height: 44,
    })),
  ];
  const zone = Math.max(0, BIOME_IDS.indexOf(tower.biomeId));
  const kind = VAULT_KINDS[(recipeHash(seed + '|physical-vault') + zone) % VAULT_KINDS.length];
  let best: Pose | undefined, bestScore = -Infinity;
  for (const p of poses) {
    const x = p.x + 6, y = p.y + 12 - 44, width = VAULT_W, height = VAULT_H;
    if (x < 50 || y < 62 || x + width >= w.width - 38 || y + height >= w.height - 54) continue;
    if ((x & 3) !== 0 && (x & 3) !== 2) continue;
    const rect = { x, y, width, height };
    if (protect.some(r => intersects(rect, r))) continue;
    let open = 0, total = 0, hazards = 0, entryClear = true;
    for (let j = 4; j < height - 4; j += 4) for (let i = 3; i < width - 4; i += 4) {
      const m = w.mat[(y + j) * w.width + x + i];
      if (m === AIR) open++;
      if (phase[m] === LIQUID) hazards++;
      total++;
      if (i <= 12 && j >= 26 && m !== AIR) entryClear = false;
    }
    if (!entryClear || hazards || open < total * .66) continue;
    const score = open / total * 10 - Math.abs(y / w.height - .55) * 1.5;
    if (score > bestScore) { bestScore = score; best = { x, y }; }
  }
  if (!best) return undefined;
  const gate = new PhysicalVault(best.x, best.y, kind);
  gate.stamp(w);
  return gate;
}

export function reachableVaultEntrance(poses: readonly Pose[], gate: PhysicalVault) {
  const feet = gate.y + 44;
  return poses.some(p => p.x >= gate.x - 30 && p.x <= gate.x + 18 && Math.abs(p.y + 12 - feet) <= 8);
}

export function stepDungeonDevices(lab: DungeonLab) {
  lab.biomeContraptions?.step();
  const tower = lab.tower, gate = tower?.vault, p = lab.wizard.player;
  if (!tower || !gate || gate.open || Math.abs(p.x - gate.x) > 220 || Math.abs(p.y - gate.y) > 170) return;
  if (!gate.step(lab.sim)) return;
  tower.chests.push({ ...gate.reward });
  lab.gear.treasure(gate.reward.x, gate.reward.y, gate.kind);
  lab.onAudioCue?.('chest', gate.target.x, gate.target.y);
}

function nearVault(lab: DungeonLab) {
  if (lab.run.state !== 'playing') return false;
  const gate = lab.tower?.vault, p = lab.wizard.player;
  return !!gate && !gate.open && !gate.supplied && Math.hypot(p.x + 3 - gate.target.x, p.y + 6 - gate.target.y) < 44;
}

export const VaultScene = {
  step: stepDungeonDevices,
  nearby: nearVault,
  collect(lab: DungeonLab) {
    if (nearVault(lab) && lab.tower?.vault?.supply(lab.sim)) return true;
    return lab.gear.collect();
  },
};

export function drawDungeonVault(lab: DungeonLab, c: CanvasRenderingContext2D) {
  const gate = lab.tower?.vault, p = lab.wizard.player;
  if (!gate || gate.open || Math.hypot(p.x - gate.target.x, p.y - gate.target.y) > 86) return;
  worldLabel(c, gate.hint, gate.target.x, gate.target.y - 8, 'action');
}
