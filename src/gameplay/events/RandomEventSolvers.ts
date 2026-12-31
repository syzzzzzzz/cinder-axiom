import { hitSurvey,solveSurvey,useSurvey,surveyPrompt } from './RegionalSamples';
import { hitChain } from './MultiActChainRuntime';
import { expanded } from './ExpandedEvents';
import { impactExpanded, solveExpanded, useExpanded } from './ExpandedEventSolvers';
import * as M from '../../core/materials';
import { line, partName, eventText } from '../../i18n/Expedition';
import type { DungeonLab } from '../DungeonLab';
import type { Rig } from '../ModularWeapons';
import { BIOMES } from '../Biomes';
import { announce } from '../Expedition';
import type { EventSite } from './RandomEventRegistry';
import { prize, finish, repair, smelt, glassPact, buySmuggled, blackMarket, vendorIndex } from './EventRewards';

export function nearestEvent(d: DungeonLab) {
  const p = d.wizard.player;
  return d.run.expedition.events.find(q => (q.state === 'active' || q.state === 'shop') &&
    Math.hypot(q.x - p.x - 3, q.y - p.y - 10) <= 19);
}

export function eventPrompt(d: DungeonLab, q: EventSite) {
  if(q.field?.assay)return surveyPrompt(d,q);
  if(q.id==='vacuum_pressure_bet' && q.progress) return Math.ceil((481-q.progress)/60)+' s';
  if (q.state !== 'shop') return eventText(q.id, true);
  const i = vendorIndex(d, q);
  return partName(blackMarket[i]) + ((q.sold >> i) & 1 ? line(' · 已售', ' · Sold') : ' · 12g');
}

export function useEvent(d: DungeonLab, q: EventSite) {
  if (q.state === 'shop') return buySmuggled(d, q);
  if (q.state !== 'active') return false;
  if(q.field?.assay)return useSurvey(d,q);
  if(expanded(q)) {
    const used=useExpanded(d,q);
    if(used!==undefined) return used;
  }
  const r = d.run, p = d.wizard.player, e = r.expedition;
  switch (q.id) {
    case 'thermal_altar':
      if (p.hp <= 15) return false;
      p.hp -= 15;
      d.sim.brush(q.x, q.y - 2, 0, M.FIRE);
      e.cooling++;
      break;
    case 'bistable_box':
      if (r.gold < 40) return false;
      r.gold -= 40;
      if (!(q.roll & 1)) {
        prize(d, q, (q.roll & 2) ? 'twin' : 'vent');
        finish(d, q, line('高阶阀门', 'Rare valve'));
      } else if (scan(d, q).coolant >= 3) {
        q.quenched = true;
        finish(d, q, line('陷阱浇熄', 'Doused'));
      } else {
        finish(d, q, line('油气爆燃', 'Oil blast'), true);
        d.sim.brush(q.x, q.y - 3, 2, M.OIL);
        d.sim.explodeFromSpell(q.x, q.y - 4, 18, 32);
      }
      return true;
    case 'overload_smelter': return smelt(d, q);
    case 'anoxic_obelisk': e.anoxic = r.floor + 1; break;
    case 'glass_cannon_pact': if (!glassPact(d)) return false; break;
    case 'greed_oil_curse': e.greed = r.floor + 2; break;
    default:
      announce(d, eventPrompt(d, q));
      return true;
  }
  finish(d, q);
  return true;
}

function scan(d: DungeonLab, q: EventSite) {
  const w = d.sim.world;
  let acid = 0, coolant = 0, arc = false, hot = false, gas = 0, rock = 0, brine = 0, head = 0;
  for (let dy = 1; dy <= 10; dy++) for (let dx = -8; dx <= 8; dx++) {
    const i = (q.y - dy) * w.width + q.x + dx, m = w.mat[i];
    if (m === M.FIRE || w.temp[i] >= 230 || (w.flags[i] & M.BURNING)) hot = true;
    if (m === M.SPARK || (w.flags[i] & M.ELECTRIC)) arc = true;
    if (m === M.ACID) acid++;
    if (m === M.ROCK && dx >= 0 && dx <= 6 && dy < 6) rock++;
    if (m === M.ALKALI || m === M.WATER || m === M.STEAM || m === M.BRINE) coolant++;
    if (m === M.HYDROGEN && Math.abs(dx) < 4 && dy >= 7) gas++;
    if (m === M.BRINE && dy <= 6) brine |= dx < 0 ? 1 : dx > 0 ? 2 : 0;
    if (M.phase[m] === M.LIQUID && dy <= 6) head += Math.sign(dx) * M.density[m];
  }
  return { acid, coolant, arc, hot, gas, rock, brine, head };
}

export function contactEvent(d: DungeonLab, x: number, y: number, rig: Rig, blast = 0, slam = 0) {
  hitChain(d,x,y,rig,blast,slam);
  for (const q of d.run.expedition.events) {
    if (q.state !== 'active' || Math.hypot(x - q.x, y - q.y + 4) > Math.max(10, slam, blast)) continue;
    if(q.field?.assay){hitSurvey(d,q,rig,slam);continue;}
    if(expanded(q)) {impactExpanded(d,q,x,rig,blast,slam);continue;}
    if (q.id === 'trapped_miner') {
      if (blast || rig.PAYLOAD === 'acid') {
        q.damaged = true;
        finish(d, q, line('矿工遇难', 'Miner lost'), true);
      } else if (slam || rig.FIELD_MOD === 'magnet' || rig.CHASSIS === 'drill') {
        q.displaced = true;
        for (let a = 0; a <= 6; a++) for (let b = 2; b <= 6; b++) {
          const w = d.sim.world, i = (q.y - b) * w.width + q.x + a;
          if (w.mat[i] !== M.ROCK && w.mat[i] !== M.METAL) continue;
          if (!d.sim.particles.lift(i, .45 + a * .14, -.55 - b * .1)) {
            w.set(q.x + a, q.y - b, M.AIR, true);
            d.sim.dirty.touch(q.x + a, q.y - b);
          }
        }
      }
    }
    if (rig.FIELD_MOD === 'electrode' || rig.FIELD_MOD === 'galvanic') q.powered = 90;
    if (q.id === 'magnetic_roulette' && rig.PAYLOAD === 'iron') {
      const s = sector(d.run.activeTicks, q.roll);
      if (s === 0) d.run.gold *= 2;
      else if (s === 1) {
        d.run.ascension.charge += 3;
        d.run.ascension.earned += 3;
      } else if (!d.enemies.spawnOne(d.sim, BIOMES[d.run.biomeId].enemies[0], q.x, q.y - 18, true)) {
        return;
      }
      d.sim.brush(q.x, q.y - 7, 0, M.METAL);
      finish(d, q, [line('金币翻倍', 'Double gold'), line('精粹 +3', '+3 essence'), line('精英', 'Elite')][s]);
    }
  }
}

export const sector = (ticks: number, roll: number) => Math.floor((ticks + roll) % 180 / 60);

export function solveEvent(d: DungeonLab, q: EventSite) {
  if (q.state !== 'active') return;
  if(q.field){
    const p=d.wizard.player;
    if(Math.abs(q.x-p.x)>120||Math.abs(q.y-p.y)>90)return;
    if(q.field.assay)return solveSurvey(d,q);
    // Closed optional equipment must never pay a distant player from unattended ecology.
    if(!q.field.approach||Math.hypot(q.x-p.x-3,q.y-p.y-9)>76)return;
  }
  if(expanded(q)) return solveExpanded(d,q);
  const e = d.run.expedition, w = d.sim.world, field = scan(d, q);
  if (q.powered > 0) q.powered--;
  switch (q.id) {
    case 'thermal_altar':
      if (!field.hot) return;
      e.cooling++;
      finish(d, q, line('散热强化', 'Cooling +1'));
      break;
    case 'electrolysis_fountain':
      if (!q.progress && field.brine === 3 && (field.arc || q.powered)) q.progress = 80;
      if (!q.progress) return;
      q.progress--;
      if (field.gas >= 6) {
        prize(d, q, (q.roll & 1) ? 'flux' : 'galvanic');
        finish(d, q, line('获得场模', 'Field mod'));
      } else {
        // Move real packets from both cells into the inverted bell; dry arcs cannot charge it.
        for (let dx = -6; dx <= 6; dx++) {
          const i = (q.y - 2) * w.width + q.x + dx;
          if (w.mat[i] !== M.BRINE) continue;
          const target = q.x + (q.progress % 7) - 3;
          if (w.mat[(q.y - 8) * w.width + target] !== M.AIR) continue;
          w.set(q.x + dx, q.y - 2, M.AIR, true);
          w.set(target, q.y - 8, M.HYDROGEN, true);
          d.sim.dirty.touch(target, q.y - 8);
          break;
        }
      }
      break;
    case 'hydrostatic_scale':
      if (field.head < 5 * M.density[M.WATER]) return;
      for (let j = 2; j <= 5; j++) {
        w.set(q.x + 9, q.y - j, M.AIR, true);
        d.sim.dirty.touch(q.x + 9, q.y - j);
      }
      d.gear.treasure(q.x + 11, q.y);
      finish(d, q, line('宝库开启', 'Vault open'));
      break;
    case 'trapped_miner':
      if (field.acid || q.damaged) return finish(d, q, line('矿工遇难', 'Miner lost'), true);
      if (field.rock > 3 || (!q.displaced && field.rock > 0)) return;
      e.rescues |= 1;
      d.run.savedMiners.push(d.run.biomeId);
      prize(d, q, (q.roll & 1) ? 'rail' : 'prism');
      finish(d, q, line('稀有底架', 'Rare frame'));
      break;
    case 'unpowered_drone':
      if (field.arc || q.powered) repair(d, q);
      break;
    case 'acid_trapped_smuggler':
      if (!field.coolant) return;
      for (let b = 2; b <= 6; b++) for (let a = -7; a <= 7; a++) {
        const i = (q.y - b) * w.width + q.x + a;
        if (w.mat[i] !== M.ACID && w.mat[i] !== M.ACID_GAS) continue;
        w.set(q.x + a, q.y - b, M.WATER, true);
        d.sim.dirty.touch(q.x + a, q.y - b);
        return;
      }
      e.rescues |= 4;
      q.state = 'shop';
      d.onAudioCue?.('chest', q.x, q.y);
      announce(d, line('黑市开张 · 三件半价', 'Night market · half price'));
      break;
  }
}
