import { readMeta, advanceMeta } from '../gameplay/meta/MetaProgression';
import { dailyBoard } from '../gameplay/DailyBoardStorage';
import { utcDay } from '../gameplay/DailyRun';
import { MUTATOR_IDS, MUTATOR_NAMES, type MutatorId } from '../gameplay/Mutators';
import { flags, rewards, SKINS, PART_TARGETS } from '../gameplay/meta/MetaMilestones';
import { term } from '../i18n/messages';
import { node, action, words, duration, endingName, stamp } from './ArchiveDOM';
import type { DungeonLab } from '../gameplay/DungeonLab';
import { ALL_PARTS } from '../gameplay/ModularWeapons';

export function showUnlocks(host:HTMLElement, startDaily:()=>void, startHeat:(mutator:MutatorId)=>void) {
  const m=readMeta(), unlocked=rewards(m), date=utcDay(), actual=dailyBoard(), milestones=flags(m);
  const grid=node('div','','archive-column');
  const left=node('section','','archive-card'), right=node('section','','archive-card');
  left.append(node('h3',words.parts+' '+m.count+'/23 · '+words.depth+' '+m.depth));
  const progress=node('progress'); progress.max=23; progress.value=m.count;
  progress.setAttribute('aria-label',words.parts);
  left.append(progress);
  const list=node('ul','','archive-milestones');
  for (const [i, enabled] of milestones.entries()) {
    const row=node('li', '',enabled?'earned':''); row.append(stamp(enabled),node('span',words.levels[i]));
    row.title=enabled ? words.unlocked : words.locked;
    list.append(row);
  }
  left.append(list);
  const choose=node('select');
  choose.setAttribute('aria-label',words.skin);
  const option=node('label',words.skin+' ');
  for (const skin of unlocked.skins) choose.add(new Option(words.skins[SKINS.indexOf(skin)],skin));
  choose.value=m.skin;
  choose.onchange=()=>{
    const skin=SKINS.find(id=>id===choose.value);
    if (skin) advanceMeta({skin});
  };
  option.append(choose); left.append(option);
  right.append(node('h3',words.daily),node('p','UTC '+date));
  if (!unlocked.daily) right.append(node('p',words.lockedDaily));
  else {
    const today=action(actual.some(q=>q.date===date) ? words.practice : words.today,startDaily);
    today.id='startDaily';
    right.append(today);
    const mutator=node('select'); mutator.setAttribute('aria-label',words.heat);
    for (const id of MUTATOR_IDS) mutator.add(new Option(term(MUTATOR_NAMES[id]), id));
    right.append(node('h3',words.heat),mutator,action(words.heat,()=>{
      const selected=MUTATOR_IDS.find(id=>id===mutator.value);
      if (selected) startHeat(selected);
    }));
  }
  right.append(node('h3',words.dayHistory));
  if (!actual.length) right.append(node('p',words.none));
  for (const r of actual) {
    const item=node('p',r.date+' · D'+r.depth+' · '+endingName[r.ending]+' · '+duration(r.ticks)+' · '+r.score);
    const names=Object.values(r.rig).map(id=>term(ALL_PARTS[id].name));
    if (names.length) item.append(node('small',names.join(' · ')));
    right.append(item);
  }
  grid.append(left,right);
  host.replaceChildren(grid);
}
export function writeDebrief(d:DungeonLab, host:HTMLElement|null) {
  const state=d.run.campaign;
  if (!state || !host) return;
  const m=readMeta(), n=Math.max(0,m.count-state.startCount);
  const target=PART_TARGETS.find(q=>q>m.count);
  const gained=flags(m).flatMap((on,i)=>on&&!state.startFlags[i]?[words.levels[i]]:[]);
  host.replaceChildren(node('strong',words.lastReward+' +'+n),
    node('small',gained.length ? gained.join(' · ') : words.newMilestones+' 0'));
  if (target) {
    const p=node('progress'); p.max=target; p.value=m.count;
    p.setAttribute('aria-label',words.next); host.append(node('small',words.next+' '+m.count+'/'+target),p);
  } else host.append(node('small',words.finalUnlock));
}
