import { english } from '../i18n/locale';
import { metaText as zh } from '../i18n/meta-zh';
import { metaText as en } from '../i18n/meta-en';
import { badges as bzh } from '../i18n/achievements-zh';
import { badges as ben } from '../i18n/achievements-en';

export const words=english?en:zh;
export const badges=english?ben:bzh;
export function node<K extends keyof HTMLElementTagNameMap>(tag:K,text='',style='') {
  const n=document.createElement(tag); n.textContent=text; n.className=style;
  return n;
}
export function action(text:string,invoke:()=>void) {
  const b=node('button',text); b.type='button'; b.onclick=invoke; return b;
}
export function stamp(enabled:boolean) {
  const s=document.createElementNS('http://www.w3.org/2000/svg','svg');
  s.setAttribute('viewBox','0 0 25 25'); s.setAttribute('width','25'); s.setAttribute('height','25');
  s.setAttribute('aria-hidden','true');
  const p=document.createElementNS(s.namespaceURI!,'path');
  p.setAttribute('d','M12.5 1.5 23.5 12.5 12.5 23.5 1.5 12.5zM6 12.5l4 4 9-9');
  p.setAttribute('fill','none');
  p.setAttribute('stroke',enabled?'#e9c37c':'#746f63');
  p.setAttribute('stroke-width','1.3');
  s.append(p); return s;
}
export function protect(stop?:()=>void) {
  stop?.();
  document.dispatchEvent(new Event('cinder:cast-entry'));
}
export function duration(ticks:number) {
  if (!ticks) return '—';
  const seconds=Math.floor(ticks/60);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}
export const endingName={ A:words.finishA, B:words.finishB, C:words.finishC,
  death:words.death, abandoned:words.abandoned, playing:words.playing };
