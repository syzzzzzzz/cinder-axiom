import type { DungeonLab } from '../DungeonLab';
import type { Skin } from './MetaMilestones';

// One cached selection per expedition, no storage reads or material writes during draw.
const active = new WeakMap<DungeonLab, Skin>();
export function setFinish(d: DungeonLab, skin: Skin) { active.set(d, skin); }
export function drawFinish(d: DungeonLab, c: CanvasRenderingContext2D, tick: number) {
  const style = active.get(d);
  if (!style || style === 'default') return;
  const { player:p, wands:w, aimX, aimY } = d.wizard;
  if (p.dead || !w.slots[w.selected]?.rig) return;
  c.save();
  c.translate(p.x+3,p.y+6);
  c.rotate(Math.atan2(aimY-p.y-6,aimX-p.x-3));
  if (style === 'brass_obsidian') {
    c.fillStyle = '#241c1a'; c.fillRect(2,-1.5,8,3);
    c.fillStyle = '#dcaf62'; c.fillRect(3,-1,6,1);
    c.fillRect(8,-1.5,1,3); c.fillRect(4,-1.5,1,3);
  } else if (style === 'arc_trail') {
    c.lineWidth=.7; c.strokeStyle='#84e5ff';
    c.beginPath(); c.moveTo(8,0);
    for (let i=0;i<4;i++) c.lineTo(7-i*2,Math.sin(tick*.14+i*1.9)*1.4);
    c.stroke();
  } else {
    c.translate(7,0); c.rotate(tick*.04);
    c.lineWidth=.75; c.strokeStyle='#ffda88';
    for (let j=0;j<2;j++) { c.strokeRect(-1.7,-1.7,3.4,3.4); c.rotate(Math.PI/4); }
    c.fillStyle='#ffeecc'; c.fillRect(-.6,-.6,1.2,1.2);
  }
  c.restore();
}
