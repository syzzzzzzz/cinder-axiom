import { regionalCacheLocked,regionalCacheHint,claimRegionalCache } from './events/RegionalSamples';
import { announce } from './Expedition';
import { english } from '../i18n/locale';
import type { BiomeId } from './Biomes';
import type { DungeonLab } from './DungeonLab';
import type { TowerLayout, TowerRect } from './TowerGen';

type Point={x:number;y:number};
type Curio={id:string;name:string;en:string;note:string;enNote:string;color:string;shape:number};
// Hand-written micro-stories. These are local optional discoveries, not quest objectives or timed notices.
export const SECRET_CURIOS:Record<BiomeId,Curio>={
  MINES:{id:'shift-zero',name:'第零班工牌',en:'Zero-shift badge',note:'本班次：无限期休息。',
    enNote:'Shift status: indefinite break.',color:'#e4ad73',shape:0},
  FLOODED:{id:'brass-fish',name:'黄铜小鱼',en:'Brass fish',note:'水往下流，它偏要往上游。',
    enNote:'The water runs down. It insists on swimming up.',color:'#97d9e3',shape:1},
  CORROSIVE:{id:'acid-proof-manual',name:'耐酸说明书',en:'Acid-proof manual',note:'请勿用酸洗掉本说明。',
    enNote:'Do not acid-wash this instruction.',color:'#badf89',shape:2},
  FOUNDRY:{id:'cold-coffee',name:'炼金师的杯子',en:'Alchemist’s mug',note:'炉温1800°，咖啡还是凉的。',
    enNote:'Furnace: 1800°. Coffee: still cold.',color:'#ffc485',shape:3},
  FROZEN_VAULT:{id:'last-beetle',name:'冰封时钟虫',en:'Clockwork beetle',note:'冰里也刻着第九道计时痕。',
    enNote:'Nine score marks survive inside the ice.',color:'#a6e3ff',shape:4},
  CRYSTAL_HALL:{id:'reverse-inscription',name:'反写铭文',en:'Reverse inscription',note:'另一条路，也通往真相。',
    enNote:'Another path leads to the truth, too.',color:'#efd1ff',shape:5},
};
const inside=(r:TowerRect,p:Point)=>p.x>=r.x&&p.x<r.x+r.width&&p.y>=r.y&&p.y<r.y+r.height;
export const secretCurio=(tower:TowerLayout|undefined|null,p:Point)=>{
  const room=tower?.grammar?.secretRoom;
  return room&&inside(room,p)?SECRET_CURIOS[tower.biomeId]:undefined;
};

/** The actual hidden chest already yields equipment. Its curio is a one-shot local narrative bonus;
 * opened chest state is already cold-save compatible. Never reveal it from across the stone seal. */
export function canReachSecretChest(tower:TowerLayout|null|undefined,chest:Point,p:Point){
  const room=tower?.grammar?.secretRoom??(tower?.macro?tower.rooms[tower.macro.secret]:undefined);
  return !room||!inside(room,chest)||inside(room,p);
}
export function beforeTreasure(d:DungeonLab,chest:Point|undefined){
  if(!regionalCacheLocked(d,chest))return true;
  announce(d,regionalCacheHint(d));return false;
}
export function secretTreasure(d:DungeonLab,chest:Point|undefined){
  if(!chest||!d.tower)return;
  claimRegionalCache(d,chest);
  const tower=d.tower,room=tower.grammar?.secretRoom??(tower.macro?tower.rooms[tower.macro.secret]:undefined);
  if(!room||!inside(room,chest)||!canReachSecretChest(tower,chest,{x:d.wizard.player.x+3,y:d.wizard.player.y+6}))return;
  d.gear.treasure(chest.x,chest.y);
  const p=d.wizard.player,curio=secretCurio(tower,{x:p.x+3,y:p.y+6});
  if(curio)d.juice.notify(english?`Easter egg [${curio.en}] · ${curio.enNote}`:
    `彩蛋【${curio.name}】 · ${curio.note}`,chest.x,chest.y-12);
}

/** A tiny motif at the real secret chest, not a map icon visible through walls. */
export function drawSecretCurio(d:DungeonLab,c:CanvasRenderingContext2D){
  const p=d.wizard.player,t=d.tower,q=secretCurio(t,{x:p.x+3,y:p.y+6});
  if(!q||!t)return;
  const chest=t.chests.find(v=>secretCurio(t,v));
  if(!chest)return;
  const x=chest.x+7,y=chest.y-2;
  c.fillStyle='#242938';c.fillRect(x-4,y-4,9,7);c.fillStyle=q.color;
  if(q.shape===0){c.fillRect(x-3,y-3,6,5);c.fillStyle='#40352b';c.fillRect(x-1,y-2,2,2);}
  else if(q.shape===1){c.fillRect(x-3,y-1,5,3);c.fillRect(x+2,y-2,2,5);c.fillRect(x-2,y-2,2,1);}
  else if(q.shape===2){c.fillRect(x-2,y-3,5,6);c.fillStyle='#476046';c.fillRect(x-1,y-1,3,1);}
  else if(q.shape===3){c.fillRect(x-3,y-2,5,5);c.fillRect(x+2,y-1,2,3);}
  else if(q.shape===4){c.fillRect(x-3,y-3,6,6);c.fillStyle='#38556b';c.fillRect(x-1,y-2,2,4);}
  else{c.fillRect(x-1,y-4,2,7);c.fillRect(x-4,y-1,8,2);}
}
