import { AIR, ACID_GAS, SOLID, phase } from '../core/materials';
import type { GridWorld } from '../core/GridWorld';
import type { TowerLayout } from '../gameplay/TowerGen';

type Point={x:number;y:number};
export type LandmarkPlaque=Point & {biome:TowerLayout['biomeId']};

/** The path validator has already demonstrated that the real avatar can reach these landings. */
export function chooseLandmarkPlaque(w:GridWorld,tower:TowerLayout,poses:readonly Point[]):LandmarkPlaque|undefined {
  const r=tower.landmark;if(!r||!tower.grammar)return;
  const {width}=w;
  const cx=r.x+r.width/2,cy=r.y+r.height*.36;
  const enemies=tower.enemies;
  const marks=[tower.exit,...tower.chests,...tower.weakPoints,...(tower.entities??[]),tower.spawn];
  let out:LandmarkPlaque|undefined,best=Infinity;
  for(const p of poses){
    if(p.x<r.x+8||p.x>r.x+r.width-8||p.y<r.y+16||p.y>r.y+r.height||p.y>=w.height-5)continue;
    if(marks.some(q=>Math.hypot(p.x-q.x,p.y-7-q.y)<38))continue;
    let safe=true;
    for(let y=p.y-14;y<p.y&&safe;y++)for(let x=p.x-5;x<=p.x+5;x++){
      if(w.mat[y*width+x]!==AIR){safe=false;break;}
    }
    if(!safe||phase[w.mat[p.y*width+p.x]]!==SOLID)continue;
    for(let y=p.y-16;y<=p.y+5&&safe;y++)for(let x=p.x-8;x<=p.x+8;x++){
      const m=w.mat[y*width+x];
      if(m===ACID_GAS){safe=false;break;}
    }
    if(!safe)continue;
    const enemyDistance=enemies.reduce((n,e)=>Math.min(n,Math.hypot(e.x-p.x,e.y-p.y)),120);
    const score=Math.hypot(cx-p.x,cy-p.y)+Math.max(0,110-enemyDistance)*2.3;
    if(score<best){best=score;out={x:p.x,y:p.y-7,biome:tower.biomeId};}
  }
  return out;
}
export const nearLandmarkPlaque=(mark:LandmarkPlaque,x:number,y:number)=>(mark.x-x)**2+(mark.y-y)**2<24**2;
export function drawLandmarkPlaque(c:CanvasRenderingContext2D,p:LandmarkPlaque){
  c.fillStyle='#552f24';c.fillRect(p.x-3,p.y-3,7,6);
  c.fillStyle='#95603d';c.fillRect(p.x-2,p.y-4,5,6);
  c.fillStyle='#cda474';c.fillRect(p.x-2,p.y-3,4,1);
  c.fillStyle='#69452c';c.fillRect(p.x-1,p.y-1,3,1);
  c.fillStyle='#a78154';c.fillRect(p.x,p.y+1,3,1);
}
