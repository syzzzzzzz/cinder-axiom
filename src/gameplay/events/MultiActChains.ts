import { hash } from '../RewardDealer';

export const stories=['chain_surveyor_beacon','chain_runaway_apprentice','chain_galvanic_array'] as const;
export type StoryId=typeof stories[number];
export type StorySite={id:StoryId;x:number;y:number;live:boolean;charge:number;hazard:number;direction:number};
export function newStory(id:StoryId) {
  return {id,act:1,ally:false,hostile:false,power:false,frequency:0,stored:0,reward:'',lastFloor:0};
}
export type Story=ReturnType<typeof newStory>;
export function selectChains(seed:string) {
  const n=hash(seed+'|story'), first=n%3;
  const group=[newStory(stories[first])];
  if(n&8) group.push(newStory(stories[(first+1+(n&1))%3]));
  return group;
}
export function due(a:Story,depth:number) {
  if(a.lastFloor>=depth || a.act>3) return false;
  if(a.act===1) return depth<=2;
  if(a.act===2) return depth>=3;
  return depth>=(a.id===stories[0]?5:6);
}
export function validStories(group:Story[],sites:StorySite[],width:number,height:number) {
  return Array.isArray(group) && Array.isArray(sites) && group.length<=2 && sites.length<=group.length &&
    new Set(group.map(a=>a.id)).size===group.length && group.every(a=>stories.includes(a.id) &&
      Number.isInteger(a.act) && a.act>=1 && a.act<=4 && !(a.ally&&a.hostile) &&
      [a.ally,a.hostile,a.power].every(b=>typeof b==='boolean') &&
      [a.frequency,a.lastFloor,a.stored].every(n=>Number.isSafeInteger(n)&&n>=0)) &&
    sites.every(s=>group.some(a=>a.id===s.id) && s.x>=14 && s.y>=16 && s.x<width-14 && s.y<height &&
      [s.x,s.y,s.hazard,s.charge,s.direction].every(Number.isSafeInteger));
}
