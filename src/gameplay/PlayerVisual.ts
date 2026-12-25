import { reducedMotion } from '../ui/MotionPreference';
import type { Player } from './Player';
import { playerPuppet, type PlayerPuppet } from './PlayerPuppet';

type Ctx=CanvasRenderingContext2D;
const hitInk=()=>reducedMotion()?'#bf9eab':white;
const dark='#1f162d',lining='#513f83',violet='#8d72d9',gold='#ffd47d',aqua='#95fff1',white='#ffffff';
const hues=['',violet,gold,aqua,'#ffe7ae','#93eaff','#ffad61'];
const spark=['#ffdc81','#ff8948'];

function bar(c:Ctx,x:number,y:number,w:number,h:number,color:string){
  c.fillStyle=color;
  c.fillRect(Math.floor(x),Math.floor(y),w,h);
}
// Mirror half-open pixels around the actor's centre, not an arbitrary sprite anchor.
function sideBar(c:Ctx,x:number,y:number,offset:number,w:number,h:number,color:string,side:number){
  bar(c,x+(side>0?offset:-offset-w),y,w,h,color);
}
/** Connected integer samples, avoiding partially transparent coverage at subpixel angles. */
function thread(c:Ctx,x:number,y:number,tx:number,ty:number,color:string,width=1){
  const n=Math.max(1,Math.ceil(Math.max(Math.abs(tx-x),Math.abs(ty-y))));
  c.fillStyle=color;
  for(let j=0;j<=n;j++){
    c.fillRect(Math.floor(x+(tx-x)*j/n),Math.floor(y+(ty-y)*j/n),width,width);
  }
}

function mantle(c:Ctx,a:PlayerPuppet){
  const ink=a.ink,alpha=c.globalAlpha;
  for(let i=0;i<ink.capacity;i++){
    if(!ink.life[i])continue;
    c.globalAlpha=alpha*ink.life[i]*.16;
    thread(c,ink.x[i],ink.y[i],ink.endX[i],ink.endY[i],hues[ink.kind[i]],ink.kind[i]===1?2:1);
  }
  c.globalAlpha=alpha;
  for(let i=a.x.length-1;i>0;i--){
    const x=a.x[i],y=a.y[i],u=a.x[i-1],v=a.y[i-1];
    thread(c,x,y,u,v,a.flash?hitInk():lining);
    if(a.trim[i])thread(c,x+a.facing,y,u+a.facing,v,a.flash?hitInk():i===6?gold:i>2?violet:'#b89bff');
  }
}

function boot(c:Ctx,a:PlayerPuppet,p:Player,x:number,y:number,near:boolean){
  const k=near?1:-1,side=a.facing*k;
  const walk=a.gait+(near?0:Math.PI);
  const swing=Math.sin(walk)*a.stride,step=Math.max(0,Math.cos(walk))*a.stride;
  const kick=near&&a.kick?Math.sin(a.kick*Math.PI/6):0;
  const airborne=p.grounded?0:near?1:2;
  const toe=x+side+2*swing+side*(kick*6-airborne*.5),foot=y-1-step*1.8-kick*3-airborne;
  thread(c,x+side,y-4,toe,foot,a.flash?hitInk():dark);
  bar(c,toe+(a.facing<0?-1:0),foot,2,1,a.flash?hitInk():near?'#ffb765':'#9883d3');
}

function wandArm(c:Ctx,a:PlayerPuppet,x:number,y:number,preheat:boolean,frame:number){
  const u=Math.cos(a.angle),v=Math.sin(a.angle),r=4-a.recoil*2;
  const handX=x+u*r,handY=y+v*r;
  const tipX=handX+u*5,tipY=handY+v*5;
  thread(c,x,y,handX,handY,a.flash?hitInk():lining,2);
  thread(c,handX-u,handY-v,tipX,tipY,a.flash?hitInk():'#df9554');
  bar(c,handX,handY,1,1,a.flash?hitInk():gold);
  bar(c,tipX,tipY,2,2,a.flash?hitInk():a.gemColor);
  bar(c,tipX+u,tipY+v,1,1,white);
  // Draw only on the actor canvas: no SPARK material, heat, light-field feedback or blast impulse.
  if(preheat){
    const r=2+((frame>>1)%3);
    bar(c,tipX+r,tipY-1,1,1,'#ffd477');
    bar(c,tipX-r,tipY+1,1,1,'#ffd477');
    bar(c,tipX-1,tipY-r,1,1,'#ff9755');
    bar(c,tipX+1,tipY+r,1,1,'#ff9755');
  }
}

function tuck(c:Ctx,p:Player,a:PlayerPuppet){
  const x=p.x+3,y=p.y+8,t=a.roll*1.04*p.facing;
  bar(c,x-3,y-4,6,8,a.flash?hitInk():dark);
  bar(c,x-4,y-3,8,6,a.flash?hitInk():lining);
  bar(c,x-2,y-2,4,4,a.flash?hitInk():violet);
  thread(c,x,y,x+3*Math.sin(t),y-3*Math.cos(t),a.flash?hitInk():gold);
  bar(c,x+3*Math.cos(t),y+3*Math.sin(t),2,1,a.flash?hitInk():aqua);
}

export function drawPlayer(c:Ctx,p:Player,frame:number,preheat=false){
  if(p.dead)return;
  const a=playerPuppet(p),alpha=c.globalAlpha;
  if(p.flashing&&!a.flash&&!p.rolling&&!reducedMotion())c.globalAlpha*=.52;
  mantle(c,a);
  if(p.rolling)tuck(c,p,a);
  else{
    const x=Math.floor(p.x)+3,feet=Math.floor(p.y)+12;
    const h=Math.round(12*a.stretch),y=feet-h;
    const dir=a.facing,wide=a.stretch<.92?1:0;
    const hem=feet-3,head=y+Math.round(Math.sin(a.gait*2)*a.stride*.58);
    const edge=a.flash?hitInk():dark,robe=a.flash?hitInk():violet;
    boot(c,a,p,x,feet,false);
    boot(c,a,p,x,feet,true);
    // Flared, split robe and a gold sash. Feet stay planted as the torso changes height.
    bar(c,x-2,head+4,5,Math.max(1,hem-head-3),edge);
    bar(c,x-3-wide,hem-1,7+wide*2,2,edge);
    bar(c,x-2,head+4,4,Math.max(1,hem-head-4),robe);
    bar(c,x-1-dir,hem-1,2,2,robe);
    bar(c,x-2,hem-2,4,1,a.flash?hitInk():'#e98152');
    // Asymmetric hood/visor silhouette with a mirrored brow and forward-facing lens.
    bar(c,x-3,head,6,5,edge);
    bar(c,x-2,head-1,4,2,robe);
    sideBar(c,x,head,-3,3,1,a.flash?hitInk():'#bba3ff',dir);
    sideBar(c,x,head+1,-3,1,3,robe,dir);
    sideBar(c,x,head+1,2,2,2,edge,dir);
    sideBar(c,x,head+2,1,2,1,a.flash?hitInk():aqua,dir);
    bar(c,x-3,head+4,6,1,a.flash?hitInk():gold);
    bar(c,x-dir*3,head+5,1,2,a.flash?hitInk():'#f59c4c');
    wandArm(c,a,x,head+5,preheat,frame);
  }
  if(p.stains.burning>0)bar(c,p.x+((frame>>1)%5),p.y-1,1,2,spark[frame&1]);
  else if(p.stains.wet>20)bar(c,p.x+((frame>>3)%5),p.y+12,1,1,aqua);
  if(p.jetting)bar(c,p.x+2+(frame&1),p.y+11,1,2,p.hotJet?spark[frame&1]:aqua);
  c.globalAlpha=alpha;
}
