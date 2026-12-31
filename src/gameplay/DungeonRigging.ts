import { onBank, signal } from './meta/Campaign';
import { rigChanged } from './meta/CombatWitness';
import { metaBonuses } from './meta/MetaProgression';
import { AIR, IRON } from '../core/materials';
import { DETACHED } from '../core/Acid';
import { FOUNDATION } from '../core/TerrainHardness';
import { clear } from './PocketBottlePhysics';
import { cartridgeAccepts, tankLevel, TANK_CAPACITY } from './RigEnergy';
import type { DungeonLab } from './DungeonLab';
import { enemyLineOfSight } from './EnemyTerrain';
import { BASE_RIG, ALL_PARTS as PARTS, SLOTS, readyRig, type PartId, type RigSlot, type Rig } from './ModularWeapons';
import { addPart, editParts, FIELD_LOCK, mayAssemble, newToolbox, ownedParts,
  PORTABLE_WELDER, RELOAD_TICKS } from './PartsInventory';
import { bankParts, readPartsArchive, saveRigRecipe } from './PartsCodex';

export const isModular = (d: DungeonLab) => !!d.wizard.wands.slots[0]?.rig;
const playerAt = (d: DungeonLab) => ({ x: d.wizard.player.x + 3, y: d.wizard.player.y + 6 });
export function stations(d: DungeonLab) {
  if (!isModular(d) || !d.layout || d.boss) return [];
  const { x, y } = d.layout.spawn;
  const opening = { x: x + 15, y: y + 7, name: '装配终端', camp: -1 };
  const first = d.tower?.encounters?.[0];
  // The validated Depth 1 apron reaches past the first camp. Activate its bench on clear;
  // do not move level geometry or make the novice pass a second pack to spend the first drop.
  const dir=d.tower?.openingDirection??1;
  if (d.run.floor===1 && first?.x===x+128*dir && first.y===y+6+(d.tower?.openingDrop??0))
    return [opening,{x:first.x+20*dir,y:first.y,name:'安全炼金工坊',camp:0}];
  const before = d.tower?.riggingStation;
  if (before) return [opening, { ...before, name: '安全炼金工坊',
    camp:d.run.floor===1&&d.tower?.encounters?0:-1 }];
  const c = d.tower?.encounters?.[1];
  return c ? [opening, { x: c.x, y: c.y, name: '安全炼金工坊', camp: 1 }] : [opening];
}
export function nearbyStation(d: DungeonLab) {
  if (d.run.state !== 'playing' || d.wizard.player.dead) return;
  const p = playerAt(d);
  return stations(d).find(q => (q.camp < 0 || d.tower?.encounters?.[q.camp]?.cleared) &&
    Math.hypot(q.x - p.x, q.y - p.y) <= 26 && enemyLineOfSight(d.sim, p.x, p.y, q.x, q.y));
}
export function canBuild(d: DungeonLab) {
  return isModular(d) && (d.run.state === 'rest' || d.run.state === 'playing' &&
    !d.wizard.player.dead && (!!nearbyStation(d) || d.run.ascension.owned.includes(PORTABLE_WELDER)));
}
export function toolbox(d: DungeonLab) { return d.run.parts ??= newToolbox(BASE_RIG); }
const frames = (d: DungeonLab) => d.wizard.wands.slots.map(w => w.rig ?? {});
export function obtainPart(d: DungeonLab, id: PartId, x: number, y: number) {
  if (!addPart(toolbox(d), id)) return false;
  const part = PARTS[id];
  const where = part.slot === 'PAYLOAD' ? '野外快换' : '工坊装配';
  const suffix = part.hint + ' · ' + where;
  d.juice.notify(`已收容【${part.name}】 · ${suffix}`, x, y);
  d.onAudioCue?.('chest', x, y);
  return true;
}

function change(d: DungeonLab, index: number, slot: RigSlot, id: PartId | null, permitted: boolean) {
  const wands = d.wizard.wands, item = wands.slots[index];
  if (!item?.rig || (item.aliquot && slot === 'PAYLOAD' && id !== item.rig.PAYLOAD)) return false;
  const next = editParts(toolbox(d), frames(d), index, slot, id, permitted);
  if (!next || !wands.setRig(index, next)) return false;
  rigChanged(d,item.rig,next);
  d.wizard.resetCast();
  return true;
}

export function upgradeChassis(d:DungeonLab) {
  const i=d.wizard.wands.selected;
  return change(d,i,'CHASSIS','superrail',true);
}
export function changeAtBench(d: DungeonLab, index: number, slot: RigSlot, id: PartId | null) {
  return canBuild(d) && change(d, index, slot, id, true);
}
export function listCartridges(d: DungeonLab) {
  const box = toolbox(d), index = d.wizard.wands.selected, array = frames(d);
  return [...new Set(ownedParts(box))].filter(id =>
    PARTS[id].slot === 'PAYLOAD' && editParts(box, array, index, 'PAYLOAD', id, false));
}

export function beginReload(d: DungeonLab, id?: PartId) {
  if (d.run.state !== 'playing' || d.wizard.player.dead || !isModular(d)) return false;
  const box = toolbox(d), wands = d.wizard.wands, index = wands.selected, item = wands.slots[index];
  if (box.reload || !item.rig || !readyRig(item.rig) || item.aliquot) return false;
  const choices = listCartridges(d), old = item.rig.PAYLOAD;
  id ??= choices[(choices.findIndex(p => p === old) + 1) % choices.length];
  if (!id || id === old || !choices.includes(id)) return false;
  box.reload = { index, target: id, remaining: RELOAD_TICKS, source: item.rig };
  d.onAudioCue?.('reloadRig', ...position(d));
  return true;
}
function position(d: DungeonLab): [number, number] {
  const p = d.wizard.player;
  return [p.x, p.y];
}

export function stepRigging(d: DungeonLab) {
  const box = d.run.parts, q = box?.reload;
  if (!box || !q) return;
  const wands = d.wizard.wands, active = wands.slots[q.index], current = active?.rig, source = q.source;
  if (wands.selected !== q.index || d.wizard.player.dead || !current || active.aliquot ||
      (source && SLOTS.some(slot => source[slot] !== current[slot]))) {
    delete box.reload;
    return;
  }
  if (--q.remaining > 0) return;
  delete box.reload;
  const next = editParts(box, frames(d), q.index, 'PAYLOAD', q.target, false);
  if (next && wands.hotSwapPayload(q.index, next)) {
    rigChanged(d,current,next);
    d.onAudioCue?.('reloadRig', ...position(d));
  }
}

// Shared reachability and capacity for both prompt and actual intake. Probe exits at the first eligible cell.
function scanCartridge(d: DungeonLab, harvest: boolean) {
  const p = playerAt(d), w = d.sim.world, xi = Math.floor(p.x), yi = Math.floor(p.y);
  const slot = d.wizard.wands.slots[d.wizard.wands.selected], id = slot?.rig?.PAYLOAD;
  if (!id || id === 'empty' || d.run.state !== 'playing' || d.run.parts?.reload || d.wizard.player.dead) return;
  const limit = TANK_CAPACITY - tankLevel(slot);
  let count = 0, material = slot.aliquot ? slot.aliquotMaterial : undefined;
  if (slot.aliquot && material === undefined) return; // Old snapshots retain their prepaid dose.
  for (let r = 0; r <= 22 && count < limit; r++) {
    for (let y = Math.max(1, yi-r); y <= Math.min(w.height-2, yi+r) && count < limit; y++) {
      const across = Math.abs(y - yi) === r;
      // The interior rows only have two candidates; retain the same nearest-first order.
      for (let x = xi-r; x <= xi+r && count < limit; x += across ? 1 : Math.max(1, r*2)) {
        if (x < 1 || x >= w.width-1 || w.isBedrock(x, y)) continue;
        const i = y * w.width + x, mat = w.mat[i];
        if ((material !== undefined && mat !== material) || !cartridgeAccepts(id, mat) || w.flags[i] & FOUNDATION)
          continue;
        if (mat === IRON ? !(w.flags[i] & DETACHED) || !scrapReachable(w, p.x, p.y, x, y)
          : !clear(w, p.x, p.y, x+.5, y+.5)) continue;
        if (!harvest) return { x, y, count, material, found: true };
        w.set(x, y, AIR, true);
        if (w.mat[i] !== AIR) continue;
        d.sim.dirty.touch(x, y);
        material = mat;
        count++;
      }
    }
  }
  return { x: xi, y: yi, count, material, found: count > 0 };
}

export function nearbyCartridge(d: DungeonLab) {
  const hit = scanCartridge(d, false);
  return hit?.found ? hit : undefined;
}

export function fillCartridge(d: DungeonLab) {
  const slot = d.wizard.wands.slots[d.wizard.wands.selected];
  const { count, material } = scanCartridge(d, true) ?? { count: 0, material: undefined };
  if (count) {
    signal(d,{kind:'siphon'});
    d.sim.changed = true;
    slot.aliquot = (slot.aliquot ?? 0) + count;
    slot.aliquotMaterial = material;
    d.wizard.resetCast();
    d.onAudioCue?.('reloadRig', ...position(d));
  }
  return count;
}

// The endpoint is the piece to be collected, not an obstacle; its adjacent air face has to be reachable.
function scrapReachable(w: DungeonLab['sim']['world'], a: number, b: number, x: number, y: number) {
  for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1])
    if (Math.abs(dx) + Math.abs(dy) === 1 && Math.abs(a - x - dx) + Math.abs(b - y - dy) <
      Math.abs(a - x) + Math.abs(b - y) && clear(w, a, b, x + dx + .5, y + dy + .5)) return true;
  return false;
}

const canSave = (d: DungeonLab) => canBuild(d) && !d.run.parts?.reload;
export function saveMountedRig(d: DungeonLab, index: number, name: string) {
  const rig = d.wizard.wands.slots[index]?.rig;
  const saved = canSave(d) && !!rig && saveRigRecipe(name,rig,metaBonuses(d.run.isSandboxed).recipes);
  if (saved && d.run.state==='rest') signal(d,{kind:'recipe'});
  return saved;
}
export function restoreRigRecipe(d: DungeonLab, index: number, name: string) {
  if (!canSave(d)) return false;
  const slot = d.wizard.wands.slots[index];
  const recipe = readPartsArchive().recipes.find(q => q.name === name);
  if (!slot?.rig || !recipe || (slot.aliquot && slot.rig.PAYLOAD !== recipe.rig.PAYLOAD) ||
      !mayAssemble(toolbox(d), frames(d), index, recipe.rig)) return false;
  d.wizard.resetCast();
  const mounted=d.wizard.wands.setRig(index,recipe.rig);
  if (mounted) rigChanged(d,slot.rig,recipe.rig);
  return mounted;
}
export function settleParts(d: DungeonLab) {
  if (isModular(d) && !d.run.debugAssisted && !d.run.isSandboxed && bankParts(toolbox(d).recovered)) {
    toolbox(d).recovered.length = 0;
    onBank(d);
  }
}
export function drawRiggingStations(d: DungeonLab, c: CanvasRenderingContext2D) {
  for (const q of stations(d)) {
    c.save();
    c.fillStyle = '#252235';
    c.fillRect(q.x-9, q.y-10, 18, 17);
    c.fillStyle = '#6d6258';
    c.fillRect(q.x-7, q.y-8, 14, 4);
    c.fillStyle = q.camp < 0 || d.tower?.encounters?.[q.camp]?.cleared ? '#8ae8cd' : '#d39455';
    c.fillRect(q.x-6, q.y-7, 12, 2);
    c.fillRect(q.x-1, q.y-2, 2, 5);
    c.restore();
  }
}
