import { drawChains } from './MultiActChainRuntime';
import { expanded, mechanism } from './ExpandedEvents';
import type { DungeonLab } from '../DungeonLab';
import { worldLabel } from '../../ui/WorldLettering';
import { eventText, line } from '../../i18n/Expedition';
import { nearestEvent, eventPrompt } from './RandomEventSolvers';

export function drawEvents(d: DungeonLab, c: CanvasRenderingContext2D) {
  drawChains(d,c);
  const now = d.run.activeTicks, nearest = nearestEvent(d);
  for (const q of d.run.expedition.events) {
    const { x, y, id, state } = q;
    if (state === 'failed') continue;
    if(q.field&&(Math.abs(x-d.wizard.player.x)>d.camera.width||Math.abs(y-d.wizard.player.y)>d.camera.height))continue;
    c.save();
    c.translate(x, y);
    const done = state === 'complete', wave = Math.sin(now / 17);
    const cursed = id === 'anoxic_obelisk' || id === 'glass_cannon_pact' || id === 'greed_oil_curse';
    const accent = cursed ? '#ff8963' : id === 'trapped_miner' ? '#ffe3a8' : '#8ef7e7';
    c.fillStyle = '#382c31';
    c.fillRect(-8, -3, 16, 2);
    c.strokeStyle = c.fillStyle = done ? '#7d877a' : accent;
    c.lineWidth = 1;
    c.fillRect(-9, -2, 18, 1);
    if (state === 'shop') {
      for (let i = 0; i < 3; i++) if (!(q.sold >> i & 1)) {
        c.fillRect(i * 10 - 12, -10, 4, 4);
        c.fillRect(i * 10 - 11, -12, 2, 2);
      }
    } else if(q.id==='gallery_key'){
      c.strokeRect(-6,-13,12,10);
      if(!done){
        c.save();c.translate(0,q.field?.key==='loose'?-3:-10);
        c.strokeStyle=c.fillStyle='#ffda78';c.strokeRect(-4,-2,3,3);c.fillRect(0,-1,6,1);c.fillRect(3,0,1,2);
        c.restore();
      }
    } else if(q.field?.assay){
      c.strokeRect(-5,-10,10,7);c.fillRect(q.powered?2:-4,-6,2,2);
    } else if (expanded(q) && !done) {
      mechanism(c,q,now);
    } else if (id === 'trapped_miner' || id === 'acid_trapped_smuggler') {
      c.fillRect(-6, -7, 4, 5);
      c.fillRect(-5, -10, 3, 3);
      c.fillRect(-7, -9, 7, 1);
    } else if (id === 'magnetic_roulette') {
      c.save();
      c.translate(0, -8);
      c.rotate(-((now + q.roll) % 180) * Math.PI / 90);
      for (const color of ['#ffd473', '#5dfcf6', '#ff7453']) {
        c.strokeStyle = color;
        c.lineWidth = 3;
        c.beginPath();
        c.arc(0, 0, 5, 0, 1.92);
        c.stroke();
        c.rotate(Math.PI * 2 / 3);
      }
      c.restore();
      c.fillRect(7, -9, 3, 2);
    } else if (id === 'unpowered_drone') {
      c.strokeRect(-4, -12 + wave, 8, 5);
      c.fillRect(-1, -11 + wave, 2, 2);
      for (const a of [-6, 5]) c.fillRect(a, -11 + wave, 1, 5);
    } else if (cursed) {
      c.beginPath();
      c.moveTo(0, -18);
      c.lineTo(4, -6);
      c.lineTo(0, -2);
      c.lineTo(-4, -6);
      c.closePath();
      c.stroke();
      c.fillRect(-1, -10 + wave, 2, 4);
    } else {
      if (id === 'bistable_box') c.strokeRect(-4, -8, 8, 6);
      if (id === 'overload_smelter') c.strokeRect(-6, -9, 12, 6);
      for (const a of [-7, 7]) c.fillRect(a, -8, 1, 6);
      c.fillRect(-1, -12 + wave, 2, 2);
    }
    if (!done) for (let i = 0; i < 5; i++) c.fillRect((i * 11) % 17 - 8, -3 - (i * 3 + now / 6) % 13, 1, 1);
    c.restore();
    if (nearest === q) {
      worldLabel(c, eventText(q.id) + ' · ' + eventPrompt(d, q), x, y - 21, 'action', accent);
    } else if (!done && Math.abs(x - d.wizard.player.x) < 76 && Math.abs(y - d.wizard.player.y) < 58) {
      worldLabel(c, state === 'shop' ? line('黑市', 'Market') : eventText(id), x, y - 21, 'trait', accent);
    }
  }
}
