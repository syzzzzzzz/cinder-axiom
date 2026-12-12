import type { Player } from './Player';
import type { Enemy } from './EnemyBody';

export function pushActor(actor:Player|Enemy,x:number,y:number,r:number,magnitude:number){
  if(actor.dead)return;
  const dx=actor.x+actor.width/2-x,dy=actor.y+actor.height/2-y,d=Math.hypot(dx,dy);
  if(!(d>0&&d<r))return;
  const kick=magnitude*(1-d/r)/d;
  actor.vx+=dx*kick;
  actor.vy+=dy*kick;
}
