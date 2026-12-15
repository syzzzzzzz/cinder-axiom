import { CAUSES, rankings, readCareer } from '../gameplay/meta/CareerStatsStore';
import { isPart } from '../gameplay/PartsInventory';
import { ALL_PARTS } from '../gameplay/ModularWeapons';
import { badges, duration, node, words, stamp } from './ArchiveDOM';
import { term } from '../i18n/messages';
import { ACHIEVEMENTS } from '../gameplay/achievements/AchievementCatalog';
import { readBadges } from '../gameplay/achievements/SteamAchievementBridge';

export function showStatistics(host:HTMLElement) {
  const r=readCareer(), grid=node('div','','archive-column');
  const left=node('section','','archive-card'), right=node('section','','archive-card');
  const counters=[
    [words.runs,r.runs],[words.depth,r.deepest],[words.fastest,duration(r.best)],
    [words.kills,r.total],[words.physical,r.physical],
    [words.finishA,r.A],[words.finishB,r.B],[words.finishC,r.C],
  ];
  for (const [label,value] of counters) {
    const q=node('p','','archive-stat'); q.append(node('span',String(label)),node('strong',String(value)));
    left.append(q);
  }
  right.append(node('h3',words.detail));
  for (const [i,k] of CAUSES.entries()) {
    const pct=r.total ? Math.round(100*r.kills[k]/r.total) : 0;
    const bar=node('progress'); bar.max=100; bar.value=pct; bar.setAttribute('aria-label',words.causes[i]);
    right.append(node('p',words.causes[i]+' · '+pct+'%'),bar);
  }
  for (const [title,rows] of [[words.chassis,r.chassis],[words.load,r.loads]] as const) {
    const {favorite,best}=rankings(rows);
    const name=(id?:string)=> isPart(id) ? term(ALL_PARTS[id].name) : '—';
    const pct=best ? Math.round(best.wins*100/best.used) : 0;
    right.append(node('h3',title), node('p',words.favorite+' · '+name(favorite?.id)),
      node('p',words.best+' · '+name(best?.id)+(best?' '+pct+'%':'')));
  }
  grid.append(left,right); host.replaceChildren(grid);
}
export function showBadges(host:HTMLElement) {
  const own=readBadges(), grid=node('div','','archive-column');
  for (const [i,title] of words.categories.entries()) {
    const q=node('section','','archive-card');
    q.append(node('h3',title));
    const list=node('ul','','archive-milestones');
    for (const id of ACHIEVEMENTS.slice(i*9,i*9+9)) {
      const [name,hint]=badges[id], item=node('li','',own.has(id)?'earned':'');
      const copy=node('span',name); copy.append(node('small',hint));
      item.append(stamp(own.has(id)),copy); list.append(item);
    }
    q.append(list); grid.append(q);
  }
  host.replaceChildren(grid);
}
