import { PORTAL_SCORES } from './scores/Portals';
import { ECOLOGY_SCORES } from './scores/Ecology';
import { LANDMARK_A_SCORES } from './scores/LandmarksA';
import { NARRATIVE_A_SCORES } from './scores/NarrativeA';
import { LANDMARK_B_SCORES } from './scores/LandmarksB';
import { NARRATIVE_B_SCORES } from './scores/NarrativeB';
import { COMBAT_SCORES } from './scores/Combat';
import { noteMidi, type NoteStep, type TrackId } from './ScoreLibrary';
import { midiToHz } from './MusicTheory';

export interface CueInfo {readonly id:string;readonly title:string;readonly zone:string;readonly bpm:number;
  readonly mode:string;readonly meter:string}
interface ScoreInput extends CueInfo {
  tonic:string;color:'harp'|'glass'|'lead'|'marimba';pattern:string;
  bass:readonly string[];melody:readonly string[];
}
function bars(lines:readonly string[],steps:number){
  return lines.map(raw=>{
    const row=raw.trim().split(/\s+/);
    if(row.length!==steps)throw new RangeError('Unexpected bar length: '+raw);
    return row.map((token,i):NoteStep|null=>{
      if(token==='.'||token==='-')return null;
      let length=1;
      while(row[i+length]==='-')length++;
      return {hz:midiToHz(noteMidi(token)),accent:token.endsWith('!'),slide:token.startsWith('~'),length};
    });
  });
}
function compile(score:ScoreInput){
  const [beats,unit]=score.meter.split('/').map(Number);
  const steps=beats*16/unit;
  const melody=bars(score.melody,steps),bass=bars(score.bass,steps);
  if(melody.length!==8||bass.length<4)throw new RangeError(score.id+' has an incomplete form');
  const roots=bass.map(b=>b.find(note=>note!==null)?.hz??midiToHz(noteMidi(score.tonic)));
  return {...score,steps,melody,bass,roots,pitch:noteMidi(score.tonic)%12};
}
const originals:CueInfo[]=[
  {id:'mines',title:'矿道行军',meter:'4/4',zone:'MINES',bpm:122,mode:'D Phrygian'},
  {id:'frozen_crystal',title:'冰晶回廊',meter:'4/4',zone:'FROZEN_VAULT',bpm:114,mode:'F# Natural Minor'},
  {id:'boss_crucible',title:'炼金聚合炉心',meter:'4/4',zone:'BOSS',bpm:134,mode:'E Phrygian Dominant'},
  {id:'sanctum',title:'圣山休整',meter:'4/4',zone:'SANCTUM',bpm:84,mode:'D Minor 9'},
];
const scores=new Map<string,ReturnType<typeof compile>>();
const byId=new Map<string,CueInfo>();

function register(c:CueInfo){
  if(byId.has(c.id))throw new RangeError('Duplicate music id: '+c.id);
  const meta=Object.freeze({id:c.id,title:c.title,zone:c.zone,bpm:c.bpm,mode:c.mode,meter:c.meter});
  byId.set(c.id,meta);

}
for(const c of originals)register(c);
const banks=[PORTAL_SCORES, ECOLOGY_SCORES, LANDMARK_A_SCORES, NARRATIVE_A_SCORES,
  LANDMARK_B_SCORES, NARRATIVE_B_SCORES, COMBAT_SCORES];
for(const bank of banks)for(const c of bank){register(c);scores.set(c.id,compile(c));}
export const MUSIC_LIBRARY:readonly CueInfo[]=Object.freeze([...byId.values()]);
export const cueInfo=(id:string)=>byId.get(id);
export const cueScore=(id:string)=>scores.get(id);
export function backingTrack(zone:string):TrackId{
  if(zone==='BOSS')return 'boss_crucible';
  if(zone==='SANCTUM'||zone==='LAB')return 'sanctum';
  if(zone==='FROZEN_VAULT'||zone==='CRYSTAL_HALL')return 'frozen_crystal';
  return 'mines';
}
