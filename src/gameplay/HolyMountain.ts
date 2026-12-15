import * as M from '../core/materials';
import { line, summitName } from '../i18n/Expedition';
import { term } from '../i18n/messages';
import { worldLabel } from '../ui/WorldLettering';
import type { DungeonLab } from './DungeonLab';
import type { TowerLayout } from './TowerGen';
import { registerOneWayPlatforms } from './Player';
import { paintDungeonBackdrop } from './DungeonBackdrop';
import { paintDungeonMasonry } from './DungeonMasonry';
import { announce } from './Expedition';
import { wand } from './WandCatalog';
import { APPRENTICE_WAND } from './WandBelt';
import { MUTATOR_NAMES } from './Mutators';
import { activeMarket, buyItem, goodTitle, holyMarket, refreshCost, refreshGoods } from './HolyMarket';

export function buildMountain(d: DungeonLab): TowerLayout {
  const m = d.run.expedition.mountain = holyMarket(d);
  d.sim.resize(480, 270);
  const w = d.sim.world;
  const rooms = [{x: 16, y: 34, width: 448, height: 166}];
  const t: TowerLayout = {
    title: summitName(), depth: d.run.floor, biomeId: 'CRYSTAL_HALL',
    spawn: { x: 42, y: 188 }, exit: { x: 423, y: 180, width: 28, height: 20 },
    fixtures: [], rooms, enemies: [], chests: [], entities: [], weakPoints: [],
    oneWayPlatforms: [], metalNodes: [], dripNodes: [], testSpot: {x: 42, y: 188, aimX: 90, aimY: 180},
    pools: [{x: 295, y: 201, width: 40, height: 4, material: M.WATER}],
  };
  const fill = (x: number, y: number, a: number, b: number, mat: number) => {
    for (let j = y; j < y+b; j++) for (let i = x; i < x+a; i++) w.set(i, j, mat, true);
  };
  fill(0, 0, 480, 34, M.STONE);
  fill(0, 200, 480, 70, M.STONE);
  for (const x of [0, 464]) fill(x, 34, 16, 166, M.STONE);
  for (const x of [16, 113, 269, 362, 447]) {
    fill(x, 34, 17, 62, M.STONE);
    for (let i = 0; i < 9; i++) fill(x-12+i, 33+i*4, 41-i*2, 4, M.STONE);
    fill(x+5, 94, 7, 8, M.CRYSTAL);
  }
  for (const x of [15, 464]) for (let j = 102; j < 200; j++) m.ward.push(j * w.width + x);
  for (let i = 16; i < 464; i++) m.ward.push(32 * w.width + i, 207 * w.width + i);
  fill(295, 200, 40, 5, M.AIR);
  fill(295, 201, 40, 4, M.WATER);
  for (const q of m.goods) fill(q.x - 5, 197, 11, 3, M.METAL);
  fill(377, 195, 7, 5, M.CRYSTAL);
  w.lockOuterShell(3, 3);
  paintDungeonBackdrop(w, rooms, t.biomeId, d.run.seed + ':summit');
  paintDungeonMasonry(w, t.biomeId);
  registerOneWayPlatforms(w, []);
  const slots = d.wizard.wands.slots;
  if (!slots.some(q => !q.rig)) slots.push(wand(APPRENTICE_WAND, 'NONE', 'SPARK_BOLT', 6, 17, 150, 45, 1, 6));
  return t;
}

/** The same next-floor override as the exit menu. Declining or removing the last pact cancels the bonus. */
export function contractPreview(d: DungeonLab) {
  const r = d.run, next = r.nextPlan();
  const ids = next.mutatorIds.length ? next.mutatorIds : r.pactOffers.slice(0, 1);
  return ids.map(id => term(MUTATOR_NAMES[id])).join(' + ');
}

export function mountainAction(d: DungeonLab) {
  const m = activeMarket(d), p = d.wizard.player;
  if (!m || d.overExit || p.dead) return;
  const near = (x: number) => Math.hypot(p.x + 3 - x, p.y + 6 - 192) < 17;
  if (!m.locked) {
    const item = m.goods.find(q => !q.sold && near(q.x));
    if (item) return { x: item.x, y: item.y, label: line('购买', 'Buy'), hint: goodTitle(item),
      activate: () => buyItem(d, m, item) };
    if (near(270)) return {
      x: 270, y: 190, label: line('刷新', 'Roll'), hint: line('刷新', 'Roll') + ' · ' + refreshCost(d,m) + 'g',
      activate: () => refreshGoods(d, m),
    };
  }
  if (near(380) && !m.accepted) return {
    x: 380, y: 190, label: line('签约', 'Pact'), hint: contractPreview(d) + line(' · 战利品↑', ' · loot↑'),
    activate: () => {
      if (!d.run.signStone()) return false;
      m.accepted = true;
      announce(d, line('已签约 · 下层奖励增加', 'Pact signed · next floor loot↑'));
      d.onAudioCue?.('chest', 380, 190);
      return true;
    },
  };
}

export function drawMountain(d: DungeonLab, c: CanvasRenderingContext2D) {
  const m = activeMarket(d);
  if (!m) return;
  const action = mountainAction(d);
  const accent = m.locked ? '#f16d60' : '#ffd38a', t = d.run.activeTicks;
  c.save();
  c.strokeStyle = accent;
  c.fillStyle = accent;
  for (const x of [131, 255]) {
    for (let i = 0; i < 10; i++) c.fillRect(x, 198 - i*4, 1, 2);
  }
  for (const [i, q] of m.goods.entries()) {
    if (q.sold) continue;
    c.save();
    c.translate(q.x, q.y - 2 + Math.sin(i + t / 22));
    c.rotate(Math.PI / 4);
    c.strokeRect(-4,-4,8,8);
    c.fillStyle = ['#81d4fd','#ae8dff','#ffa78e'][i];
    c.fillRect(-2,-2,4,4);
    c.restore();
    if (action?.x !== q.x) worldLabel(c, m.locked ? '×' : q.price + 'g', q.x, q.y - 15, 'trait', accent);
  }
  c.fillRect(267, 196, 7, 3);
  c.beginPath();
  c.moveTo(270,196);
  c.lineTo(274,187);
  c.stroke();
  c.fillRect(272,185,4,3);
  c.strokeRect(375,180,11,16);
  c.fillRect(379,184,3,7);
  for (let i = 0; i < 8; i++) c.fillRect(298+i*4, 198 - ((i*7+t/7)%12), 1, 1);
  if (action) worldLabel(c, action.hint, action.x, 162, 'action', accent);
  if (!m.healed) worldLabel(c, line('圣泉', 'Spring'), 315, 183, 'trait', '#82deff');
  m.guardian?.draw(c);
  c.restore();
}
