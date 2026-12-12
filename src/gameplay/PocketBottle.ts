import * as M from '../core/materials';
import type { DungeonLab } from './DungeonLab';
import { BOTTLES, type Element } from './AlchemyAnvil';

/** Spill a carried flask towards the most recent cursor aim; debris lands as actual material pixels. */
export function throwPocketBottle(d:DungeonLab, prefer?:Element) {
  if (d.run.state!=='playing' || d.wizard.player.dead) return false;
  const inventory=d.run.anvil.bottles;
  const bottle=prefer && inventory[prefer]>0 ? prefer : BOTTLES.find(id=>inventory[id]>0);
  if (!bottle) return false;
  const sim=d.sim, w=sim.world, p=d.wizard.player;
  const ox=p.x+p.width/2, oy=p.y+p.height/2, angle=Math.atan2(d.wizard.aimY-oy,d.wizard.aimX-ox);
  let released=0;
  for(let k=0;k<24;k++) {
    const a=angle+(k%8-3.5)*0.054, r=3+((k/8)|0);
    const x=Math.floor(ox+Math.cos(a)*r), y=Math.floor(oy+Math.sin(a)*r), i=y*w.width+x;
    if (x<0||y<0||x>=w.width||y>=w.height||w.mat[i]!==M.AIR) continue;
    sim.brush(x,y,0,M[bottle]);
    sim.particles.lift(i,Math.cos(a)*(3+k%3*0.3),Math.sin(a)*3-0.65);
    released++;
  }
  if (!released) return false;
  inventory[bottle]--; return true;
}
