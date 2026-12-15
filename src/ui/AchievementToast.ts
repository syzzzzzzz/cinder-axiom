import type { AchievementId } from '../gameplay/achievements/AchievementCatalog';
import { badges, node, words } from './ArchiveDOM';
import './career-archive.css';

export function mountAchievementToast(sfx:()=>void) {
  const capsule=node('output','','achievement-toast');
  capsule.id='achievementToast'; capsule.hidden=true;
  capsule.setAttribute('role','status');
  document.body.append(capsule);
  const pending:AchievementId[]=[];
  let timer:number|undefined;
  const next=()=>{
    timer=undefined;
    capsule.hidden=true;
    if (!pending.length) return;
    const blocked='#bossDrama:not([hidden]),#discoveryToast:not([hidden]),#endingSequence[open]';
    const overlay='#mobileDepthCue:not([hidden]),#onboarding:not([hidden]),#hubPauseLayer:not([hidden])';
    const visible=[...document.querySelectorAll(blocked+','+overlay)].some(x=>x.getClientRects().length>0);
    if (document.hidden || visible) {
      timer=window.setTimeout(next,250); return;
    }
    capsule.textContent='◇ '+words.badge+' · '+badges[pending.shift()!][0];
    capsule.hidden=false; sfx();
    timer=window.setTimeout(next,2200);
  };
  return (id:AchievementId)=>{
    pending.push(id);
    if (timer===undefined) timer=window.setTimeout(next,100);
  };
}
