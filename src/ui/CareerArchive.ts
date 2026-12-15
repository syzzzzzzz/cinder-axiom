import type { MutatorId } from '../gameplay/Mutators';
import { node, words, protect, action } from './ArchiveDOM';
import { showUnlocks } from './MetaUnlockModal';
import { showStatistics, showBadges } from './StatsModal';
import { dismissOnBackdrop } from './MobileDismiss';
import './career-archive.css';

export interface ArchiveControls {
  stop():void;
  daily():void;
  heat(id:MutatorId):void;
  clues?(host:HTMLElement):void;
}
export function mountArchive(c:ArchiveControls) {
  const d=node('dialog','','career-archive');
  d.id='careerArchive';
  d.setAttribute('aria-label',words.archive);
  const sheet=node('section','','archive-sheet'), header=node('header','','archive-header');
  const body=node('div','','archive-body'), tabs=node('nav','','archive-tabs');
  const button=node('button',words.archive+' ◇');
  button.id='hubArchive'; button.type='button';
  document.querySelector('#hubUtility')?.after(button);
  document.body.append(d); d.append(sheet);
  function close() { d.close(); protect(c.stop); }
  header.append(node('strong',words.archive),action(words.close,close));
  const pages=[
    [words.unlock,()=>showUnlocks(body,()=>{close();c.daily();},id=>{close();c.heat(id);})],
    [words.statistics,()=>showStatistics(body)],[words.achievements,()=>showBadges(body)],
    [words.clues,()=>{ if (c.clues) c.clues(body); else body.replaceChildren(node('p',words.pendingClues)); }],
  ] as const;
  const choose=(i:number)=>{
    pages[i][1]();
    body.scrollTop=0;
    for(const [k,b] of [...tabs.children].entries()) b.setAttribute('aria-pressed',String(k===i));
  };
  pages.forEach(([label],i)=>tabs.append(action(label,()=>choose(i))));
  sheet.append(header,tabs,body);
  button.onclick=()=>{ protect(c.stop); choose(0); d.showModal(); };
  d.addEventListener('keydown',e=>e.stopPropagation());
  d.addEventListener('cancel',e=>{e.preventDefault();close();});
  dismissOnBackdrop(d,close);
}
