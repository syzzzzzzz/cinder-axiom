import { en } from '../i18n/Dialogue.en';
import { zh } from '../i18n/Dialogue.zh';
import type { Scene, Voice } from './BossIntroScripts';
import type { EndingId } from '../gameplay/Endings';
import type { DungeonLab } from '../gameplay/DungeonLab';
import { ALL_PARTS, type PartId } from '../gameplay/ModularWeapons';
import { stories } from '../gameplay/events/MultiActChains';

// Uses local counters even if optional analytics are off. Nothing in this record is transmitted.
export function endingRecord(d:DungeonLab){
  const r=d.run,e=r.expedition,k=d.runKillKinds;
  const primary=Object.entries(e.chassis??{}).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]?.[0];
  const frame=primary??d.wizard.wands.slots[d.wizard.wands.selected]?.rig?.CHASSIS;
  const totals=[k.breach,k.backdraft,k.chain,r.envKills-k.breach-k.backdraft-k.chain,r.kills-r.envKills];
  const way=r.kills?totals.indexOf(Math.max(...totals)):5;
  const rescued=(index:number)=>e.chains.some(a=>a.id===stories[index]&&a.ally);
  return {frame,way,depth:r.floor,witness:Number(rescued(0))+Number(rescued(1))*2,
    relay:e.chains.some(a=>a.power && a.act===4)};
}

export function endingScript(id:EndingId,record:ReturnType<typeof endingRecord>,english:boolean):Scene {
  const dict=english?en:zh,{frame,depth,way,witness}=record;
  const part=frame && Object.hasOwn(ALL_PARTS,frame)?ALL_PARTS[frame as PartId]:undefined;
  const rig=part?(english?part.id:part.name):(english?'wand':'法杖');
  const lines=dict.endings[id].map(template=>{
    const who=template==='{witness}' && witness ? (witness&1?1:2) : template.includes('{rig}') && record.relay?3:0;
    const voice:Voice=(['observer','surveyor','apprentice','relay'] as const)[who];
    const text=template.replace('{rig}',rig).replace('{depth}',String(depth))
      .replace('{way}',dict.ways[way]).replace('{witness}',dict.witnesses[witness]);
    return {name:dict.voices[who],voice,text};
  });
  return {heading:'',subtitle:'',hint:'',lines};
}
