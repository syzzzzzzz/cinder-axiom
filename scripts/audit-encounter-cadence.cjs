// Real DungeonLab, including all furnishings and enemy resets. D2-3 are explicitly assisted depth loads.
const { DungeonLab }=require('../.test-build/gameplay/DungeonLab');
const { WizardLab }=require('../.test-build/gameplay/WizardLab');
const { SimulationEngine }=require('../.test-build/core/SimulationEngine');
const { GameStructures }=require('../.test-build/game/GameStructures');
const { generateMacroTower }=require('../.test-build/gameplay/MacroTower');
const { generateBossCathedral }=require('../.test-build/gameplay/BossCathedral');
const { BIOME_IDS,BIOMES }=require('../.test-build/gameplay/Biomes');
const { validateDungeonMap }=require('../.test-build/gameplay/MapValidator');
const fs=require('node:fs');
const {WOOD,BURNING,FIRE}=require('../.test-build/core/materials');
const {pixelAABBBlocked}=require('../.test-build/gameplay/Player');
const {enemyLineOfSight}=require('../.test-build/gameplay/EnemyTerrain');
const D=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const arc=p=>p.reduce((a,q,i)=>a.concat(i?a.at(-1)+D(q,p[i-1]):0),[]);
const center=e=>({x:e.x+e.width/2,y:e.y+e.height});
const offset=(p,q)=>p.reduce((a,v)=>Math.min(a,D(v,q)),Infinity);
function projected(camps,path,length){
  // Nondecreasing projection across authored camp order. The main trail intentionally doubles back.
  const n=path.length,m=camps.length;
  if(!m||!n)return [];
  const costs=Array.from({length:m},()=>new Float64Array(n).fill(Infinity));
  const past=Array.from({length:m},()=>new Int32Array(n).fill(-1));
  const d=(i,j)=>D({x:camps[i].x,y:camps[i].y+6},path[j]);
  for(let j=0;j<n;j++)costs[0][j]=d(0,j);
  for(let i=1;i<m;i++)for(let j=0;j<n;j++)for(let k=0;k<=j;k++){
    const v=costs[i-1][k]+d(i,j);if(v<costs[i][j]){costs[i][j]=v;past[i][j]=k;}
  }
  let j=costs[m-1].reduce((k,v,i)=>v<costs[m-1][k]?i:k,0),out=[];
  for(let i=m-1;i>=0;i--){out.push({index:j,at:length[j],offset:d(i,j),...camps[i]});j=past[i][j];}
  return out.reverse();
}
function one(d,depth,biome,seed){
  if(depth===1)d.start(seed,{large:true,starterKit:'oil',biomeId:biome});
  else{d.run.jumpToDepth(depth,biome,[]);d.load(false);}
  const start=Date.now(),t=d.tower,w=d.sim.world,all=d.enemies.targets.slice(),main=t.journey??[];
  const a=arc(main),total=a.at(-1)||0,campsMain=(t.encounters??[]).filter(q=>!q.optional);
  const placed=campsMain.every(q=>Number.isFinite(q.routeAt))?campsMain.map(q=>({...q,at:q.routeAt,
    offset:offset(main,{x:q.x,y:q.y+6})})).sort((a,b)=>a.at-b.at):projected(campsMain,main,a);
  const gaps=[0,...placed.map(q=>q.at),total].slice(1).map((v,i)=>v-[0,...placed.map(q=>q.at)][i]);
  const branches=(t.journeyBranches??[]).map(b=>b.path),regions=(t.regionalJourneys??[])
    .map(b=>[...b.path,...b.returnPath]);
  const paths=[...branches,...regions],assignment=all.map(e=>{
    const p=center(e),m=offset(main,p),r=paths.map(path=>offset(path,p));
    const v=r.reduce((i,x,j)=>i<0||x<r[i]?j:i,-1);
    return v>=0&&r[v]+24<m&&r[v]<65?v:-1;
  });
  const core=all.filter(e=>{
    const p=center(e),r=t.landmark;
    return r&&p.x>=r.x+r.width*.12&&p.x<=r.x+r.width*.88&&p.y>=r.y+r.height*.12&&p.y<=r.y+r.height*.88;
  });
  let reachable=t.validation?.reachableStances??0,stances=[];
  const geom=()=>{
    let fire=0,burning=0;
    for(let i=0;i<w.size;i++){if(w.mat[i]===FIRE)fire++;if(w.flags[i]&BURNING)burning++;}
    return {fire,burning};
  };
  const initialFire=geom();
  if(process.env.AUDIT_MAP){
    const report=validateDungeonMap(w,t,p=>stances=p);reachable=report.reachableStances;
    const prefix=process.env.AUDIT_MAP+'-'+seed+'-'+t.biomeId+'-'+depth;
    fs.writeFileSync(prefix+'.mat',Buffer.from(w.mat));
    fs.writeFileSync(prefix+'.json',JSON.stringify({seed,depth,biome:t.biomeId,path:main,branches,regions,
      landmark:t.landmark,spawn:t.spawn,exit:t.exit,
      guards:all.map(e=>({p:center(e),kind:e.kind,encounter:e.encounter})),stances,
      camps:t.encounters,placed,gaps,total,width:w.width,height:w.height,valid:report.valid,reachable}));
  }
  const visible=(p,e)=>D(p,center(e))<(e.encounter===0?56:124)&&
    enemyLineOfSight(d.sim,p.x,p.y-6,e.x+e.width/2,e.y+e.height/2);
  const arrival=stances.map(p=>({p,visible:all.filter(e=>visible(p,e)).length})).sort((a,b)=>b.visible-a.visible)[0];
  const byCamp={};for(const e of all)(byCamp[String(e.encounter??'unassigned')]??=[]).push(e);
  const camps=Object.entries(byCamp).map(([id,e])=>({id,n:e.length,types:e.map(a=>a.kind)}));
  const initial=all.map((e,i)=>({x:e.x,y:e.y,id:i,kind:e.kind,elite:e.elite,watch:!!e.onWatch,foot:center(e)}));
  const boards=[];
  for(const [id,c] of (t.encounters??[]).entries())if(c.supplemental&&!c.patrol){
    const y=c.y+6,cells=[];
    for(let b=y;b<y+4;b++)for(let x=c.x-28;x<=c.x+28;x++){
      const i=Math.round(b)*w.width+Math.round(x);if(w.mat[i]===WOOD)cells.push(i);
    }
    if(cells.length>=200)boards.push({id,c,cells});
  }
  const boardState=()=>boards.map(({id,c,cells})=>({id,x:c.x,y:c.y+6,original:cells.length,
    remaining:cells.filter(i=>w.mat[i]===WOOD).length,burning:cells.filter(i=>w.flags[i]&BURNING).length}));
  const structures=new GameStructures(d.sim);structures.bind(true);
  let maxNearby=0,maxActive=0,deadAt=[];
  const frame=()=>{
    d.updateWindow();d.sim.step();structures.step(d.wizard.player,d.enemies.audioTargets);d.step();
    const p=d.wizard.player;maxNearby=Math.max(maxNearby,all.filter(e=>!e.dead&&!e.onWatch&&D(p,e)<184).length);
    maxActive=Math.max(maxActive,all.filter(e=>!e.dead&&!e.onWatch).length);
    for(let i=0;i<all.length;i++)if(all[i].dead&&!deadAt.some(a=>a.id===i)){
      deadAt.push({id:i,tick:d.sim.ticks,kind:all[i].kind,cause:all[i].fatalSource});
    }
  };
  for(let n=0;n<90;n++)frame();
  const idle={ticks:90,kills:d.run.kills,deaths:deadAt.slice(),alive:d.enemies.targets.length,hp:d.wizard.player.hp,
    maxNearby,maxActive,casts:d.wizard.wands.casts,bridges:boardState(),fire:geom(),initialFire};
  let moved=null;
  if(depth===1){
    const p=d.wizard.player,x=p.x,dir=t.openingDirection??1;
    d.wizard.input[dir>0?'right':'left']=true;
    for(let n=1;n<=180;n++){
      frame();
      if(all.some(e=>!e.dead&&e.encounter===0&&!e.onWatch)||p.dead){
        moved={tick:n,x:p.x-x,dead:p.dead,active:all.filter(e=>!e.dead&&!e.onWatch).length,openingLive:all.filter(e=>!e.dead&&e.encounter===0).length};break;
      }
    }
    d.wizard.input[dir>0?'right':'left']=false;
  }
  let arrivalControl=null;
  if(process.env.NEAR_CONTROL){
    const group=depth===1?2:1,guards=all.filter(e=>e.encounter===group&&!e.dead);
    const options=stances.filter(v=>!pixelAABBBlocked(d.sim,v.x-3,v.y-12,6,12)&&
      guards.some(e=>D(v,center(e))>24&&D(v,center(e))<72&&visible(v,e)));
    const at=options.sort((a,b)=>guards.filter(e=>visible(b,e)).length-guards.filter(e=>visible(a,e)).length)[0];
    if(at){
      const p=d.wizard.player;d.wizard.stop();p.reset(at.x-3,at.y-12);d.camera.snap(w,p.x+3,p.y+6);d.updateWindow();
      const beforeFire=geom();let near=0,fighters=0,peak=0;
      for(let n=0;n<42;n++){
        frame();near=Math.max(near,all.filter(e=>!e.dead&&!e.onWatch&&D(p,e)<184).length);
        fighters=Math.max(fighters,guards.filter(e=>!e.dead&&!e.onWatch).length);
        peak=Math.max(peak,all.filter(e=>!e.dead&&!e.onWatch).length);
      }
      arrivalControl={assistedStation:at,group,pack:guards.length,near,fighters,peak,hp:p.hp,casts:d.wizard.wands.casts,
        beforeFire,afterFire:geom()};
    }
  }
  let encounterControl=null;
  if(boards.length&&process.env.BRIDGE_CONTROL){
    const {id,c}=boards[0],guard=all.find(e=>e.encounter===id&&!e.dead),p=d.wizard.player;
    const at=main.find(v=>Math.abs(v.y-c.y-6)<=4&&D(v,{x:c.x,y:c.y+6})>=28&&
      D(v,{x:c.x,y:c.y+6})<=58&&!pixelAABBBlocked(d.sim,v.x-3,v.y-12,6,12));
    if(at&&guard){
      d.wizard.stop();p.reset(at.x-3,at.y-12);d.camera.snap(w,p.x+3,p.y+6);d.updateWindow();
      const before=boardState(),health=guard.hp,casts=d.wizard.wands.casts,events=[];
      for(let n=0;n<100;n++){
        frame();if(n%10===0)events.push({n,watch:guard.onWatch,charge:guard.charge,timer:guard.timer});
      }
      encounterControl={assistedStation:at,actualPlayerFire:d.wizard.wands.casts-casts,guard:guard.kind,
        health,afterHp:guard.hp,
        before,after:boardState(),events,playerHp:p.hp};
    }
  }
  return {seed,depth,biome:t.biomeId,debugAssistedDepth:depth>1,valid:t.validation?.valid,reachable,attempts:t.attempts,
    total:Math.round(total),mainCampProjection:placed.map(p=>({...p,at:Math.round(p.at),offset:Math.round(p.offset)})),
    maxGap:Math.round(Math.max(...gaps)),gaps:gaps.map(Math.round),enemies:all.length,camps,core:core.length,
    mainGroups:campsMain.length,mainEnemies:all.filter(e=>e.encounter!==undefined&&!t.encounters[e.encounter]?.optional).length,
    optionalGroups:(t.encounters??[]).filter(c=>c.optional).length,arrival,arrivalControl,
    interactive:all.filter(e=>BIOMES[t.biomeId].enemies.slice(2).includes(e.kind)).length,initial,
    branchCounts:branches.map((_,i)=>assignment.filter(v=>v===i).length),
    regionCounts:regions.map((_,i)=>assignment.filter(v=>v===i+branches.length).length),
    idle,moved,encounterControl,ms:Date.now()-start};
}
const mode=process.argv[2]||'standard';
for(const [seed,biome] of mode==='random'?[['BH9-00M','FOUNDRY'],['LAYOVER-678','CORROSIVE'],
  ['RIVET-7F3','MINES']]:(process.env.BIOMES?.split(',')??BIOME_IDS).map(b=>['AUDIT-PLAIN',b])){
  const d=new DungeonLab(new SimulationEngine(),new WizardLab(),generateMacroTower,generateBossCathedral);
  const depths=process.env.DEPTHS?process.env.DEPTHS.split(',').map(Number):[1,2,3];
  if(depths[0]!==1)d.prepareStart(seed,{large:true,starterKit:'oil',biomeId:biome});
  for(const depth of depths){
    try{console.log(JSON.stringify(one(d,depth,biome,seed)));}
    catch(e){console.log(JSON.stringify({seed,biome,depth,error:String(e.stack??e)}));}
  }
}
