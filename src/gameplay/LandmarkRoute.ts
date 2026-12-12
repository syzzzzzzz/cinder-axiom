import type { BiomeId } from './Biomes';
import type { GrammarCanvas,TilePoint } from './GrammarCanvas';

const inBounds=(x:number,y:number)=>x>=3&&x<=96&&y>=4&&y<=55;
const blocked='~oalntheXzb';
const number=(p:TilePoint)=>p.y*100+p.x;
// Dijkstra on integer tile travel costs. Excavation is expensive, device housings are inviolable.
// A grade change costs more than walking: the service walk uses existing ledges where possible.
function link(g:GrammarCanvas,a:TilePoint,b:TilePoint,locks:Uint8Array){
  const prev=new Int16Array(6000).fill(-1),dist=new Float64Array(6000).fill(Infinity);
  const q:{i:number;v:number}[]=[];
  const push=(i:number,v:number)=>{
    let j=q.length;q.push({i,v});
    while(j>0){
      const p=(j-1)>>1;if(q[p].v<=v)break;q[j]=q[p];j=p;
    }
    q[j]={i,v};
  };
  const pop=()=>{
    const top=q[0],tail=q.pop()!;
    if(q.length){
      let j=0;
      while(j*2+1<q.length){
        let c=j*2+1;if(c+1<q.length&&q[c+1].v<q[c].v)c++;
        if(q[c].v>=tail.v)break;q[j]=q[c];j=c;
      }
      q[j]=tail;
    }
    return top;
  };
  const start=number(a),end=number(b);dist[start]=0;push(start,0);
  while(q.length){
    const {i,v}=pop();if(v!==dist[i])continue;if(i===end)break;
    const x=i%100,y=(i/100)|0;
    for(const [dx,dy] of [[-1,0],[1,0],[0,1],[0,-1]]){
      const xx=x+dx,yy=y+dy;if(!inBounds(xx,yy))continue;
      const k=yy*100+xx,ch=g.tiles[yy][xx];
      if(blocked.includes(ch)&&k!==end)continue;
      const open='.=LECVK'.includes(ch);
      if(locks[k]===2&&!open&&k!==end)continue;
      const moving=dy===0?1:dy>0?1.1:2.5;
      const step=v+moving+(open?0:locks[k]?28:12);
      if(step>=dist[k])continue;
      dist[k]=step;prev[k]=i;push(k,step);
    }
  }
  if(!Number.isFinite(dist[end]))throw Error('Landmark service route blocked by a device');
  const out:TilePoint[]=[];
  for(let i=end;i>=0;i=prev[i]){
    out.push({x:i%100,y:(i/100)|0});if(i===start)break;
  }
  return out.reverse();
}
export function routeLandmark(g:GrammarCanvas,id:BiomeId,locked:Uint8Array){
  const r=g.landmark;
  const old=g.exit;
  // Honour the final approach instead of bypassing the landmark via the old auxiliary-room portal.
  const side=id==='FLOODED'||id==='FROZEN_VAULT'?-1:1;
  const toX=id==='CRYSTAL_HALL'?49:Math.min(82,r.x+(side===1?r.width-6:5));
  const toY=Math.min(51,r.y+r.height-3);
  const exit={x:toX,y:toY};
  const via={x:id==='CRYSTAL_HALL'?49:r.x+Math.floor(r.width*(side===1?0.22:0.66)),
    y:r.y+Math.floor(r.height*0.48)};
  const pins=[g.spawn,via,exit];
  const route:TilePoint[]=[];
  for(let i=1;i<pins.length;i++)route.push(...link(g,pins[i-1],pins[i],locked).slice(i===1?0:1));
  // Lock playable headroom after excavation. Paired one-way service steps do not block a downward traversal.
  const put=(x:number,y:number,s:string)=>{
    if(!inBounds(x,y)||locked[y*100+x]===2)return;
    g.put(x,y,s);locked[y*100+x]=1;
    if(id==='CRYSTAL_HALL'){g.put(99-x,y,s);locked[y*100+99-x]=1;}
  };
  const annex={x:id==='CRYSTAL_HALL'?73:exit.x+3,y:id==='CRYSTAL_HALL'?46:exit.y};
  const walk=link(g,exit,annex,locked);
  const full=[...route,...walk],space=new Set<number>();
  for(const p of full){
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=0;dy++){
      if(!inBounds(p.x+dx,p.y+dy))continue;
      const i=(p.y+dy)*100+p.x+dx;
      if(locked[i]===2)continue;
      space.add(i);put(p.x+dx,p.y+dy,'.');
    }
  }
  for(let j=0;j<full.length;j++){
    const p=full[j],q=full[j+1],below=number(p)+100;
    if(!space.has(below)&&!blocked.includes(g.tiles[p.y+1][p.x])){
      if(!'#mwicp'.includes(g.tiles[p.y+1][p.x]))put(p.x,p.y+1,'=');
      locked[below]=Math.max(locked[below],1);
    }
    if(q&&q.y!==p.y&&p.y%3===0)put(p.x+1,p.y,'=');
  }
  for(const p of [g.spawn,exit,annex]){
    for(let dx=-1;dx<=1;dx++){
      put(p.x+dx,p.y,'.');put(p.x+dx,p.y-1,'.');put(p.x+dx,p.y+1,'#');
    }
  }
  g.secretMouth=annex;g.exit=exit;
  if(id==='CRYSTAL_HALL'){
    const west=99-annex.x;
    g.rect(west-8,annex.y-4,8,6,'#');g.rect(west-7,annex.y-3,6,4,'.');
  }
  for(const p of [...full,old])for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
    if(inBounds(p.x+i,p.y+j)){
      const k=(p.y+j)*100+p.x+i;locked[k]=Math.max(1,locked[k]);
    }
  }
  return route;
}

/** Keep each control-side valve genuinely vented into the common service air network.
 * A sealed bell with its hatch abutting a second sealed closet is not a gas-release mechanism. */
export function tieGasReturns(g:GrammarCanvas,locks:Uint8Array,route:TilePoint[]){
  for(const v of g.devices){
    if(v.kind!=='vent')continue;
    const lip={x:(v.x>>4)-2,y:(v.y>>4)+1};
    const join=route.reduce((a,p)=>Math.hypot(p.x-lip.x,p.y-lip.y)<Math.hypot(a.x-lip.x,a.y-lip.y)?p:a);
    const walk=link(g,lip,join,locks);
    for(const p of walk)for(let y=p.y-1;y<=p.y;y++){
      if(locks[y*100+p.x]===2||blocked.includes(g.tiles[y][p.x]))continue;
      if('imw#='.includes(g.tiles[y][p.x]))g.put(p.x,y,'.');
    }
  }
}
