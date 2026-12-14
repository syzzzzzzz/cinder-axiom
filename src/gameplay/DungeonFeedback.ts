import type { DungeonLab } from './DungeonLab';
import { ACID, ACID_GAS, FIRE, LAVA, BURNING } from '../core/materials';

type Hazard = 'heat' | 'air' | 'acid' | 'pressure';
type Sentiment = Hazard | 'hit' | 'loot';
type Signal = { tone: Sentiment; label: string; ticks: number };
interface Feedback {
  hp: number;
  hazard?: Hazard;
  hurt?: Signal;
  gold?: Signal;
}

const states = new WeakMap<DungeonLab, Feedback>();
const words: Record<Hazard, string> = {
  heat: '高温 · 离开火源', air: '缺氧 · 退到通风处',
  acid: '酸液腐蚀 · 用清水冲洗', pressure: '高压冲击 · 远离喷口',
};
const colors: Record<Sentiment, string> = {
  heat: '#ffac7b', air: '#a9e2ff', acid: '#d0f98b', pressure: '#dfbaff', hit: '#ffe0ab', loot: '#ffe3a0',
};

export function resetDungeonFeedback(d: DungeonLab) { states.delete(d); }
export function dungeonFeedback(d: DungeonLab): Readonly<Feedback> | undefined { return states.get(d); }
export const suffocationLimit = (biome: string) => biome === 'CORROSIVE' ? .34 : .26;

export function localHazard(d: DungeonLab): Hazard | undefined {
  const p = d.wizard.player, s = d.sim, w = s.world;
  const cx = p.x + p.width / 2, breath = p.y + 3;
  if (s.atmosphere.enabled && (d.run.biomeId === 'CORROSIVE' || w.depthGradient) &&
      s.atmosphere.oxygenAt(cx, breath) < suffocationLimit(d.run.biomeId)) return 'air';
  if (p.stains.corroded > 0) return 'acid';
  if (p.stains.burning > 0) return 'heat';
  const x0 = Math.max(0, Math.floor(p.x)), y0 = Math.max(0, Math.floor(p.y));
  const x1 = Math.min(w.width - 1, Math.floor(p.x + p.width)), y1 = Math.min(w.height - 1, Math.ceil(p.y + p.height));
  for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) {
    const i = y * w.width + x, m = w.mat[i];
    if (m === ACID || m === ACID_GAS) return 'acid';
    if (m === LAVA || m === FIRE || (w.flags[i] & BURNING) || p.stains.oiled && w.temp[i] >= 185) return 'heat';
  }
  // A transient pulse is a pressure hazard, not damage by itself. Never present static
  // hydrostatic/depth readouts as HP damage or let normal jet wake trigger this warning.
  const y = p.y + p.height / 2;
  if (s.airflow.blastAt(cx, y) || s.airflow.pressureAt(cx, y) - s.airflow.staticPressureAt(cx, y) >= 1.2)
    return 'pressure';
}
function damageTone(source: string): Sentiment {
  if (/缺氧/.test(source)) return 'air';
  if (/酸|腐蚀|毒气/.test(source)) return 'acid';
  if (/火|熔岩|铝热/.test(source)) return 'heat';
  if (/爆燃|爆炸|脉冲|甲虫|风压/.test(source)) return 'pressure';
  return 'hit';
}
function feedback(d: DungeonLab) {
  let state = states.get(d);
  if (!state) { state = { hp: d.wizard.player.hp }; states.set(d, state); }
  return state;
}
export function stepDungeonFeedback(d: DungeonLab, gold: number) {
  const p = d.wizard.player, f = feedback(d);
  if (f.hurt && --f.hurt.ticks <= 0) f.hurt = undefined;
  if (f.gold && --f.gold.ticks <= 0) f.gold = undefined;
  f.hazard = localHazard(d);
  if (p.hp < f.hp && p.lastDamageSource) {
    f.hurt = {
      tone: damageTone(p.lastDamageSource),
      label: p.lastDamageSource + ' −' + Math.max(1, Math.round(f.hp - p.hp)) + ' 生命',
      ticks: 84,
    };
  }
  f.hp = p.hp;
  if (gold > 0) noteDungeonGold(d, gold);
}
export function noteDungeonGold(d: DungeonLab, gold: number) {
  feedback(d).gold = { tone: 'loot', label: '+' + gold + ' 金币', ticks: 72 };
}

export function drawDungeonFeedback(d: DungeonLab, c: CanvasRenderingContext2D, x: number, y: number) {
  const f = states.get(d);
  if (!f || d.wizard.player.dead) return;
  const hurt = f.hurt, hazard = f.hazard, signal = hurt ?? f.gold;
  if (!hazard && !signal) return;
  const p = d.wizard.player, w = d.camera.width, h = d.camera.height;
  c.save();
  if (hazard || hurt) {
    // Solid high-contrast strips are legible without flashing and respect reduced-motion users.
    c.globalAlpha = hurt ? .74 : .52;
    c.fillStyle = colors[hazard ?? hurt?.tone ?? 'hit'];
    c.fillRect(x, y + 16, 2, h - 32);
    c.fillRect(x + w - 2, y + 16, 2, h - 32);
    c.globalAlpha = 1;
  }
  c.font = '8px system-ui';
  c.textAlign = 'center';
  const draw = (label: string, tone: Sentiment, level: number) => {
    const half = Math.ceil(c.measureText(label).width / 2) + 5;
    const px = Math.max(x + half + 3, Math.min(x + w - half - 3, p.x + 3));
    const py = Math.max(y + 47, p.y - 32) - level * 13;
    c.fillStyle = '#111524ef'; c.fillRect(px - half, py - 9, half * 2, 12);
    c.fillStyle = colors[tone]; c.fillText(label, px, py);
  };
  if (signal) draw(signal.label, signal.tone, 0);
  if (hazard && (!hurt || hurt.tone !== hazard)) draw(words[hazard], hazard, signal ? 1 : 0);
  c.restore();
}
