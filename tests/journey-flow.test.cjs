const test = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
const { Player, pixelAABBBlocked } = require('../.test-build/gameplay/Player');
const { BIOME_IDS } = require('../.test-build/gameplay/Biomes');
const { leastEffortPath, journeyEffort, insideLandmark, landmarkJourney }=
  require('../.test-build/gameplay/RouteSearch');
const { journeyPosition, journeyTurn } = require('../.test-build/gameplay/JourneyProgress');
const { guideText } = require('../.test-build/gameplay/FirstDescent');
const M = require('../.test-build/core/materials');

const legacyDrops={MINES:532,FLOODED:337,CORROSIVE:252,FOUNDRY:400,FROZEN_VAULT:219,CRYSTAL_HALL:260};
function walkRamp(sim,piece){
  const {from:a,to:b}=piece, player=new Player(),dir=Math.sign(b.x-a.x);
  player.reset(a.x-3,a.y-12);
  const input={left:dir<0,right:dir>0,thrust:false};
  let advance=0,stalls=0;
  for(let n=0;n<Math.ceil(Math.abs(b.x-a.x)/.6)+40;n++){
    const old=player.x;
    player.step(sim,input);
    assert.equal(player.jetting,false);
    assert.equal(pixelAABBBlocked(sim,player.x,player.y,player.width,player.height),false);
    advance=(player.x+3-a.x)*dir;
    if(n>8&&Math.abs(player.x-old)<.1)stalls++;
    if(advance>=Math.abs(b.x-a.x)-5)break;
  }
  return {advance,stalls,goal:Math.abs(b.x-a.x)-5};
}

test('effort search chooses an actual walk rather than a shorter giant fall and climb',()=>{
  const pts=[{x:0,y:20},{x:30,y:20},{x:60,y:30},{x:90,y:40},{x:50,y:250}];
  const links=[[1,4],[2],[3],[],[3]];
  const path=leastEffortPath(pts.length,0,i=>i===3,function*(i){
    for(const to of links[i])yield {to,cost:journeyEffort(pts[i],pts[to],to!==4&&i!==4)};
  });
  assert.deepEqual(path,[0,1,2,3]);
});

test('real generated six-ecology D1 routes descend in encounter order and reduce old AUDIT-PLAIN fall burden',()=>{
  const sim=new SimulationEngine(32,32),rows=[];
  let ramps=0,successful=0,added=0;
  for(const biome of BIOME_IDS){
    const d=generateMacroTower(sim,'AUDIT-PLAIN',1,biome);
    assert.ok(d.validation.valid,biome);
    assert.ok(d.journey.length>2,biome);
    assert.ok(d.journey.some(p=>insideLandmark(p,d.landmark,.12)),biome+' route bypasses its core landmark');
    assert.ok(d.coreCache&&d.chests.some(q=>q.x===d.coreCache.x&&q.y===d.coreCache.y),biome+' real core reward');
    if(biome==='FOUNDRY'||biome==='CRYSTAL_HALL')
      assert.ok(d.regionalJourneys.some(r=>r.reward&&r.cache.x>900),biome+' east gallery remains unused');
    if(biome==='FLOODED')assert.ok(d.escapeTrail?.district==='east-reservoir'||
      d.regionalJourneys.some(r=>r.district==='east-reservoir'&&r.reward),'east reservoir remains unused');
    if(d.escapeTrail){
      assert.ok(d.validation.alternateExitValid);
      assert.deepEqual(d.escapeTrail.path[0],d.journey[d.escapeTrail.entry]);
    }
    for(const region of d.regionalJourneys??[]){
      assert.deepEqual(region.path[0],d.journey[region.entry]);
      assert.deepEqual(region.path.at(-1),region.cache);
      assert.deepEqual(region.returnPath[0],region.cache);
      assert.deepEqual(region.returnPath.at(-1),d.journey[region.returnAt]);
      if(region.reward)assert.ok(d.chests.some(q=>q.x===region.reward.x&&q.y===region.reward.y));
    }
    const route=d.journey,edges=route.slice(1).map((b,i)=>({dx:b.x-route[i].x,dy:b.y-route[i].y}));
    const maxDrop=Math.max(...edges.map(e=>e.dy));
    const largeRise=edges.filter(e=>e.dy< -48).length;
    assert.ok(maxDrop<legacyDrops[biome],`${biome}: ${maxDrop} vs ${legacyDrops[biome]}`);
    assert.equal(largeRise,0,biome+' route not requiring long ascent');
    assert.ok(d.encounters.length>=3,biome);
    assert.ok(d.journeyBranches.length>=1,biome+' no alternative');
    for(const branch of d.journeyBranches){
      assert.ok(branch.start<branch.end&&branch.offset>=76);
      assert.deepEqual(branch.path[0],route[branch.start]);
      assert.deepEqual(branch.path.at(-1),route[branch.end]);
      assert.equal(new Set(branch.path.map(p=>p.x+':'+p.y)).size,branch.path.length);
    }
    assert.ok(d.journeyBranches.some(b=>b.reward&&d.chests.some(q=>q.x===b.reward.x&&q.y===b.reward.y)),biome);
    const opener=walkRamp(sim,{from:{x:d.spawn.x+3,y:d.spawn.y+12},
      to:{x:d.encounters[0].x,y:d.encounters[0].y+6}});
    assert.ok(opener.advance>=opener.goal&&opener.stalls===0,JSON.stringify({biome,opener}));
    assert.equal(d.encounters[0].x,d.spawn.x+128*(d.openingDirection??1));
    const progression=d.encounters.filter(p=>!p.optional).map(p=>p.routeAt??journeyPosition(route,p).at)
      .sort((a,b)=>a-b);
    assert.ok(progression.every((q,i)=>!i||q>progression[i-1]),JSON.stringify({biome,progression}));
    const pieces=d.journeyTerrain??[];
    added+=pieces.length;
    for(const p of pieces.filter(p=>p.kind==='ramp')){
      ramps++;
      const trial=walkRamp(sim,p);
      if(trial.advance>=trial.goal&&trial.stalls===0)successful++;
    }
    rows.push({biome,drop:legacyDrops[biome]+'→'+maxDrop,largeRise,pieces:pieces.length,progression,
      opening:d.openingDirection,attempts:d.attempts});
  }
  assert.ok(added>=12,`${added} physical route pieces`);
  assert.ok(ramps>0&&successful>0,`real Player walking: ${successful}/${ramps}`);
  console.log('JourneyFlow '+JSON.stringify({rows,added,ramps,successful}));
});

test('wall-occluded goal directs to an actual reachable turn; open shortcut still wins',()=>{
  const s=new SimulationEngine(160,100),w=s.world;
  for(let y=10;y<55;y++)for(let x=55;x<66;x++)w.set(x,y,M.STONE);
  const path=[{x:30,y:33},{x:30,y:65},{x:80,y:65},{x:100,y:33}];
  const a={x:30,y:25},b={x:100,y:25};
  assert.deepEqual(journeyTurn(w,path,a,b),{x:30,y:57});
  for(let y=10;y<55;y++)for(let x=55;x<66;x++)w.set(x,y,M.AIR);
  assert.deepEqual(journeyTurn(w,path,a,b),b);
});

test('leftward entry tutorial names its real input direction rather than right-only prompts',()=>{
  assert.equal(guideText('right',true,true,-1),'左推摇杆，轻点跳跃');
  assert.equal(guideText('left',false,true,-1),'→ 回跳越过台阶');
});

test('Depth 2 and 3 retain physical route rewards but introduce ordered groups of local enemies',()=>{
  const sim=new SimulationEngine(32,32);
  for(const [depth,biome] of [[2,'MINES'],[2,'FOUNDRY'],[3,'CORROSIVE'],[3,'FROZEN_VAULT']]){
    const d=generateMacroTower(sim,'AUDIT-PLAIN',depth,biome);
    assert.ok(d.validation.valid);
    assert.ok(d.encounters.length>=2,biome);
    assert.ok(d.journeyBranches.length>=1,biome);
    const at=d.encounters.filter(q=>!q.optional).map(q=>q.routeAt??journeyPosition(d.journey,q).at).sort((a,b)=>a-b);
    assert.ok(at.every((v,i)=>!i||v>at[i-1]),JSON.stringify({depth,biome,at}));
    for(let i=0;i<d.encounters.length;i++){
      const members=d.enemies.filter(e=>e.encounter===i),site=d.encounters[i];
      assert.ok(site.supplemental?members.length>=1&&members.length<=2:members.length>=3);
      assert.ok(members.every(e=>Math.hypot(e.x-site.x,e.y-site.y)<70));
    }
    assert.ok(d.enemies.some(e=>e.elite));
    assert.ok(d.riggingStation);
  }
});

test('six secret curios only reveal their local message from inside the existing sealed chamber',()=>{
  const {SECRET_CURIOS,secretCurio,secretTreasure}=require('../.test-build/gameplay/SecretCurios');
  assert.equal(new Set(Object.values(SECRET_CURIOS).map(q=>q.id)).size,6);
  for(const biomeId of BIOME_IDS){
    const chest={x:170,y:100},tower={biomeId,grammar:{secretRoom:{x:128,y:72,width:96,height:72}}};
    let received=0,notices=[];
    const d={tower,wizard:{player:{x:70,y:20}},gear:{treasure(){received++;}},juice:{notify(v){notices.push(v);}}};
    assert.equal(secretCurio(tower,{x:10,y:100}),undefined);
    secretTreasure(d,chest);assert.equal(notices.length,0);
    d.wizard.player.x=160;d.wizard.player.y=100;
    secretTreasure(d,chest);assert.ok(notices[0].includes(SECRET_CURIOS[biomeId].name));
    assert.equal(received,1);
  }
});


test('a dead-end gallery cannot masquerade as an alternate route',()=>{
  const {findRouteBranches}=require('../.test-build/gameplay/RouteBranches');
  const main=Array.from({length:12},(_,i)=>({x:i*64,y:120}));
  const nodes=[...main,{x:192,y:200},{x:192,y:240},{x:256,y:240}];
  const directed=Array.from({length:nodes.length},()=>[]);
  for(let i=0;i<main.length-1;i++)directed[i].push(i+1);
  directed[3].push(12);directed[12].push(13);directed[13].push(14);
  const edges=i=>directed[i].map(to=>({to,cost:64}));
  assert.deepEqual(findRouteBranches(nodes,main,edges),[]);
  directed[14].push(6);
  const result=findRouteBranches(nodes,main,edges);
  // Two real connectors and a detour, not just a disconnected decorative room.
  assert.ok(result.length);assert.ok(result[0].end>result[0].start);
});


test('core landmark has to appear in the actual route, despite a direct shortcut to the exit',()=>{
  const points=[{x:0,y:0},{x:240,y:0},{x:120,y:150},{x:120,y:60}];
  const graph=[[{to:1,cost:1},{to:3,cost:12}],[],[{to:1,cost:12}],[{to:2,cost:12}]];
  const route=landmarkJourney(points,0,i=>i===1,i=>graph[i],{x:90,y:120,width:60,height:60},[0],()=>0);
  assert.deepEqual(route,[0,3,2,1]);
  graph[2]=[];
  assert.deepEqual(landmarkJourney(points,0,i=>i===1,i=>graph[i],
    {x:90,y:120,width:60,height:60},[0],()=>0),[]);
});

test('a far exploratory gallery must have a real way back before receiving a reward',()=>{
  const {regionalJourneys}=require('../.test-build/gameplay/RegionalJourneys');
  const main=Array.from({length:8},(_,i)=>({x:40+i*32,y:80}));
  const points=[...main,{x:152,y:180},{x:152,y:280},{x:184,y:380}];
  const graph=points.map(()=>[]);
  for(let i=0;i<7;i++)graph[i].push({to:i+1,cost:32});
  graph[3].push({to:8,cost:100});graph[8].push({to:9,cost:100});graph[9].push({to:10,cost:100});
  assert.deepEqual(regionalJourneys(points,main,i=>graph[i],[],()=>true),[]);
  graph[10].push({to:9,cost:100});graph[9].push({to:8,cost:100});graph[8].push({to:3,cost:100});
  const areas=regionalJourneys(points,main,i=>graph[i],[],()=>true);
  assert.equal(areas.length,1);
  assert.deepEqual(areas[0].path[0],main[3]);assert.deepEqual(areas[0].returnPath.at(-1),main[3]);
});

test('an optional alternative descent is a real portal with the same living-player overlap contract',()=>{
  const {overFloorExit}=require('../.test-build/gameplay/DungeonExit');
  const p={x:200,y:40,width:6,height:12,dead:false},main={x:20,y:20,width:16,height:16};
  const alt={x:196,y:38,width:16,height:16};
  assert.equal(overFloorExit(p,main),false);assert.equal(overFloorExit(p,main,alt),true);
  assert.equal(overFloorExit({...p,dead:true},main,alt),false);
  assert.equal(overFloorExit({...p,x:212},main,alt),false);
});

test('a stranded district is offered a physical alternate descent, not a fictional loop',()=>{
  const {sectorEscape}=require('../.test-build/gameplay/SectorEscape');
  const main=[{x:0,y:0},{x:40,y:20},{x:80,y:40}];
  const points=[...main,{x:120,y:80},{x:180,y:260},{x:200,y:300}];
  const graph=[[{to:1,cost:40}],[{to:2,cost:40},{to:3,cost:50}],[],
    [{to:4,cost:190}],[{to:5,cost:50}],[]];
  const district={id:'east',x:160,y:220,width:100,height:120};
  const portal=p=>p.x===200?{x:p.x-8,y:p.y-16,width:16,height:16}:undefined;
  const side=sectorEscape(points,main,i=>graph[i],[district],[],portal);
  assert.equal(side.entry,1);assert.deepEqual(side.path,[points[1],points[3],points[4],points[5]]);
  assert.equal(side.district,'east');assert.equal(side.portal.x,192);
  assert.equal(sectorEscape(points,main,i=>graph[i],[district],[],()=>undefined),undefined);
});
