import type { FractureOrigin } from '../physics/RigidBody2D';
import type { Enemy } from '../gameplay/EnemyBody';
export class StructureContactIndex {
  private cols=0;
  private rows=0;
  private head=new Int16Array(0);
  private readonly next=new Int16Array(256);
  private readonly hits=new Int32Array(128*256);
  private enemies:readonly Enemy[]=[];
  prepare(enemies:readonly Enemy[],width:number,height:number) {
    const cols=Math.ceil(width/64),rows=Math.ceil(height/64);
    if(cols!==this.cols || rows!==this.rows){
      this.cols=cols;this.rows=rows;this.head=new Int16Array(cols*rows);
    }
    this.enemies=enemies;
    if(!enemies.length)return;
    this.head.fill(-1);
    for(let i=0;i<enemies.length&&i<256;i++){
      const e=enemies[i];
      const x=(e.x+e.width/2)>>6,y=(e.y+e.height/2)>>6;
      if(e.dead || x<0 || x>=cols || y<0 || y>=rows)continue;
      const k=y*cols+x;
      this.next[i]=this.head[k];this.head[k]=i;
    }
  }
  strike(x:number,y:number,speed:number,slot:number,tick:number,origin:FractureOrigin) {
    if(!this.enemies.length)return false;
    let damaged=false;
    for(let cy=Math.max(0,(y-16)>>6);cy<=Math.min(this.rows-1,(y+16)>>6);cy++){
      for(let cx=Math.max(0,(x-16)>>6);cx<=Math.min(this.cols-1,(x+16)>>6);cx++){
        for(let i=this.head[cx+cy*this.cols];i>=0;i=this.next[i]){
          const e=this.enemies[i],stamp=(slot<<8)|i;
          if(e.dead || this.hits[stamp]===tick || x+1<=e.x || y+1<=e.y ||
            x>=e.x+e.width || y>=e.y+e.height)continue;
          this.hits[stamp]=tick;
          const hp=e.hp;
          e.hurt(Math.min(100,Math.round(speed*11)),origin==='collapse'?'环境坍塌':'环境刚体砸击');
          if(e.hp<hp)damaged=true;
          e.vx+=(x<e.x+e.width/2?1:-1)*Math.min(4,speed*0.65);
          e.vy=Math.min(-1,e.vy);
        }
      }
    }
    return damaged;
  }
}
