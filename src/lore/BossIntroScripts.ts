import { en } from '../i18n/Dialogue.en';
import { zh } from '../i18n/Dialogue.zh';
import type { DramaBoss } from '../gameplay/bosses/BossDramaScript';
export type Voice='observer'|'surveyor'|'apprentice'|'relay'|'coil'|'sun'|'titan';
export type Speech={name:string;voice:Voice;text:string};
export type Scene={heading:string;subtitle:string;hint:string;lines:Speech[]};
const numerals=['','I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];

export function bossIntro(id:DramaBoss,depth:number,english:boolean):Scene {
  const [room,name,hint,...lines]=(english?en:zh).bosses[id];
  const voice=id.startsWith('faraday')?'coil':id==='pascal_hydro_titan'?'titan':'sun';
  return {heading:name,subtitle:'DEPTH '+(numerals[depth]??depth)+' · '+room+' / '+(english?zh:en).bosses[id][1],
    hint,lines:lines.map(text=>({voice,name,text}))};
}
