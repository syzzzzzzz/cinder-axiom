const test=require('node:test'),a=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {bindDiscoveries}=require('../.test-build/progression/DiscoverySignals');
const {DungeonDiscoveries}=require('../.test-build/progression/DungeonDiscoveries');
const {Player}=require('../.test-build/gameplay/Player');
const {Enemies}=require('../.test-build/gameplay/Enemies');
const M=require('../.test-build/core/materials');
function arena() {
  const s=new SimulationEngine(160,96),p=new Player(), events=[];
  bindDiscoveries(s.world,id=>events.push(id));
  for(let x=0;x<160;x++) s.world.set(x,80,M.STONE);
  p.reset(32,68);
  return {s,p,events};
}
const idle={left:false,right:false,jump:false,jet:false};
test('D03 requires actual traversal through a body-size opening in the designated sixteen-pixel wall',()=>{
  const {s,p,events}=arena(),track=new DungeonDiscoveries();
  const wall={x:64,y:16,width:16,height:64,side:-1};
  const tower={secretWall:wall,macro:{secret:0},rooms:[{x:80,y:16,width:49,height:64}]};
  for(let x=64;x<80;x++)for(let y=16;y<80;y++)s.world.set(x,y,M.STONE);
  for(let n=0;n<80;n++) {p.step(s,{...idle,right:true});track.observe(s.world,p,tower);}
  a.deepEqual(events,[]);
  for(let x=64;x<80;x++)for(let y=63;y<80;y++)s.brush(x,y,0,M.AIR);
  a.deepEqual(events,[]);
  for(let n=0;n<55;n++) {p.step(s,{...idle,right:true});track.observe(s.world,p,tower);}
  a.deepEqual(events,['D03']);
});
test('D04 needs 1500 live simulation ticks from an actual curse, death or reset cancels it',()=>{
  const {s,p,events}=arena(),t=new DungeonDiscoveries();
  t.curseFromChest(p);for(let n=0;n<100;n++){p.step(s,idle);t.observe(s.world,p,null);}
  p.hp=0;t.observe(s.world,p,null);p.reset(32,68);
  for(let n=0;n<1510;n++){p.step(s,idle);t.observe(s.world,p,null);}
  a.ok(!events.includes('D04'));
  t.curseFromChest(p);
  for(let n=0;n<1499;n++){p.step(s,idle);t.observe(s.world,p,null);}
  a.ok(!events.includes('D04'));
  p.step(s,idle);t.observe(s.world,p,null);
  a.deepEqual(events,['D04']);
});
test('D06 uses fatal damage to a distinct living neighbor, not the sac carrier death',()=>{
  const run=hp=>{
    const {s,p,events}=arena(),enemies=new Enemies();
    p.reset(120,68);enemies.reset([{kind:'ACID_CARRIER',x:40,y:72},{kind:'OIL_SLIME',x:54,y:72}]);
    const [carrier,neighbor]=enemies.targets;
    neighbor.hp=hp;
    carrier.hitAt(carrier.x+carrier.width/2,carrier.y+2,26,'THERMITE_LANCE');
    enemies.step(s,p);
    return events;
  };
  a.ok(!run(80).includes('D06'));a.ok(run(3).includes('D06'));
});
test('D07 requires a lit beetle and actual water or cryo contact; ambient wetness is insufficient',()=>{
  const run=(mat,fuse)=>{
    const {s,p,events}=arena(),enemies=new Enemies();
    enemies.reset([{kind:'POWDER_BEETLE',x:75,y:74}]);const e=enemies.targets[0];e.fuse=fuse;
    e.stains.wet=50;s.world.set(76,75,mat);enemies.step(s,p);
    return events;
  };
  a.ok(!run(M.AIR,90).includes('D07'));a.ok(!run(M.WATER,-1).includes('D07'));
  a.ok(run(M.WATER,90).includes('D07'));a.ok(run(M.CRYO_GEL,90).includes('D07'));
});
test('D08/D09 distinguish broken anchors from defeat; D10 is only the post-defeat abyss choice',()=>{
  const {DungeonLab}=require('../.test-build/gameplay/DungeonLab');
  const {WizardLab}=require('../.test-build/gameplay/WizardLab');
  const {generateBossCathedral}=require('../.test-build/gameplay/BossCathedral');
  const {generateTower}=require('../.test-build/gameplay/TowerGen');
  for(const exit of ['victory','abyss']){
    const {s}=arena(),d=new DungeonLab(s,new WizardLab(),generateTower,generateBossCathedral),events=[];
    d.jumpToBoss();bindDiscoveries(s.world,id=>events.push(id));
    const b=d.boss,r=d.tower.cathedral.portals[exit];
    d.wizard.player.reset(r.x+2,r.y+2);a.equal(d.enter(),false);
    b.core.hurt(150,'腐蚀'); // strips the 300-point shell; no D08 until all chains were really cut
    a.deepEqual(events,[]);
    for(const anchor of b.anchors)anchor.hurt(120,'采矿光束');
    a.deepEqual(events,['D08']);
    b.core.hurt(2000,'电弧');
    a.deepEqual(events,['D08','D09']);
    a.ok(d.enter()); a.equal(d.run.state,'choice');
    a.deepEqual(events,['D08','D09']);
    a.ok(exit==='abyss' ? d.enterAbyss() : d.finishStandard());
    a.deepEqual(events,exit==='abyss'?['D08','D09','D10']:['D08','D09']);
  }
});
