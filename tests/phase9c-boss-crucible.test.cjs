const test=require('node:test'), assert=require('node:assert/strict');
const { SimulationEngine }=require('../.test-build/core/SimulationEngine');
const M=require('../.test-build/core/materials');
const { Player }=require('../.test-build/gameplay/Player');
const { Enemies }=require('../.test-build/gameplay/Enemies');
const { Enemy }=require('../.test-build/gameplay/EnemyBody');
const { WizardLab }=require('../.test-build/gameplay/WizardLab');
const { generateMacroTower }=require('../.test-build/gameplay/MacroTower');
const { generateBossCathedral }=require('../.test-build/gameplay/BossCathedral');
const full={x:0,y:0,width:160,height:112};
function scene(kind) {
  const s=new SimulationEngine(160,112),p=new Player(),army=new Enemies();
  for(let x=0;x<160;x++) s.world.set(x,88,M.STONE);
  const h={MASON_GOLEM:13,FROST_MOTH:7,ACID_CARRIER:8}[kind];
  army.reset([{kind,x:55,y:kind==='FROST_MOTH'?48:88-h}]); p.reset(86,75);
  const enemy=army.targets[0]; enemy.timer=0;
  return {s,p,army,enemy};
}
function paint(s,x,y,w,h,m) {
  for(let j=y;j<y+h;j++) for(let i=x;i<x+w;i++) s.world.set(i,j,m);
  s.dirty.curr.rect(x,y,x+w-1,y+h-1);
}
const count=(s,m)=>s.world.mat.reduce((n,v)=>n+(v===m),0);
test('9C: mason warns before depositing a real 10×10 mud mass; material-specific weakness is 1.8×',()=>{
  const {s,p,army,enemy}=scene('MASON_GOLEM'), cues=[];
  assert.equal(enemy.hp,135);
  army.onWarning=k=>cues.push(k);
  for(let t=0;t<45;t++) army.step(s,p,{x:114,y:0,width:40,height:112});
  assert.equal(count(s,M.MUD),0); assert.deepEqual(cues,[]);
  for(let t=0;t<38;t++) army.step(s,p,full);
  assert.ok(cues.includes('stone')); assert.equal(count(s,M.MUD),0);
  for(let t=0;t<70&&count(s,M.MUD)===0;t++) army.step(s,p,full);
  assert.ok(count(s,M.MUD)>=75,'a physical patch or mound in playable cells');
  for(const kind of ['腐蚀','THERMITE_LANCE']) {
    const e=new Enemy('MASON_GOLEM',30,60), hp=e.hp;
    e.hurt(10,kind); assert.equal(hp-e.hp,18,kind);
  }
});
test('9C: frost moth warns, freezes actual water and creates downward Euler flow; fire damage doubles',()=>{
  const {s,p,army,enemy}=scene('FROST_MOTH'), cues=[];
  assert.equal(enemy.hp,75);
  army.onWarning=k=>cues.push(k);
  paint(s,28,78,88,9,M.WATER);
  for(let t=0;t<32;t++) army.step(s,p,full);
  assert.ok(cues.includes('frost')); assert.equal(count(s,M.ICE),0);
  let down=0;
  for(let t=0;t<30;t++){
    army.step(s,p,full); s.airflow.step();
    for(let y=48;y<87;y+=4) for(let x=32;x<117;x+=4) down=Math.max(down,s.airflow.velocityY(x,y));
  }
  assert.ok(count(s,M.ICE)>0); assert.ok(down>0.1,'downstream wind '+down);
  const hp=enemy.hp; enemy.hurt(8,'火焰'); assert.equal(hp-enemy.hp,16);
});
test('9C: carrier has a spatial sac hitbox; 25 damage only at its weak point splashes actual acid onto a neighbor',()=>{
  function hit(top,amount){
    const {s,p,army,enemy}=scene('ACID_CARRIER');
    assert.equal(enemy.hp,90);
    const targets=[{kind:'ACID_CARRIER',x:55,y:80},{kind:'STONE_TURRET',x:70,y:76}];
    army.reset(targets); const [carrier,neighbor]=army.targets, hp=neighbor.hp;
    carrier.hitAt(carrier.x+carrier.width/2,carrier.y+(top?2:carrier.height-1),amount,'SPARK_BOLT');
    army.step(s,p,full);
    return {acid:count(s,M.ACID),damage:hp-neighbor.hp};
  }
  assert.equal(hit(true,24).acid,0);
  assert.equal(hit(false,25).acid,0);
  const splash=hit(true,25);
  assert.ok(splash.acid>10 && splash.damage>0);
});

function cathedral() {
  const { DungeonLab }=require('../.test-build/gameplay/DungeonLab');
  const s=new SimulationEngine(1600,960);
  const lab=new DungeonLab(s,new WizardLab(),generateMacroTower,generateBossCathedral);
  lab.jumpToBoss();
  assert.ok(lab.boss);
  return {s,lab,b:lab.boss,p:lab.wizard.player};
}
const finiteBoss=b=>[b.hp,b.shellHp,b.x,b.y,b.stunTicks,b.overloadTicks].every(Number.isFinite);

test('9C: live water gate, three physical anchor cuts, 300-tick overload, core phase and interactive exits',()=>{
  const {s,b,lab,p}=cathedral(), enemies=lab.enemies;
  const site=lab.tower.cathedral, water=site.gates[0];
  assert.equal(s.world.width,1600); assert.equal(s.world.height,960);
  assert.equal(lab.run.floor,4);
  assert.deepEqual([b.x,b.y,b.hp,b.shellHp],[800,520,1200,300]);
  assert.deepEqual(b.anchors.map(a=>a.hp),[120,120,120]);
  const goTo=k=>{ const r=site.portals[k]; p.reset(r.x+2,r.y+2); };
  for(const k of ['victory','abyss']) { goTo(k); assert.ok(!lab.bossPortal); assert.ok(!lab.enter()); }
  p.reset(160,302);
  const pre=b.hp;
  b.core.hurt(20,'SPARK_BOLT');
  assert.ok(b.shellHp===296 && b.hp===pre,'normal incoming damage receives the 80% shield reduction');
  assert.ok(finiteBoss(b));
  const before=b.shellHp, high=Math.min(1199,water.x+water.width), cap=800;
  assert.equal(water.height,4);
  assert.equal(s.world.mat[(water.y-1)*s.world.width+water.x+12],M.WATER);
  assert.equal(s.world.mat[water.y*s.world.width+water.x+12],M.WOOD);
  paint(s,water.x,water.y,water.width,water.height,M.AIR);
  s.setActiveWindow(high,447,845,540);
  let runoffTicks=0, crossing=false, coldSteam=false;
  for(;runoffTicks<cap&&b.shellHp>0;runoffTicks++){
    s.step(); b.step(p,enemies);
    for(let x=water.x;x<high&&!crossing;x+=3){
      crossing=s.world.mat[(water.y+5)*s.world.width+x]===M.WATER;
    }
    if(b.events.quenches>0&&!coldSteam){
      for(let y=468;y<=554&&!coldSteam;y+=2) for(let x=742;x<=858;x+=2){
        if(s.world.mat[y*s.world.width+x]===M.STEAM){coldSteam=true;break;}
      }
    }
    assert.ok(finiteBoss(b));
  }
  assert.ok(crossing,'water crossed the gate from above');
  assert.ok(before-b.shellHp>=210,'runoff: ticks='+runoffTicks+' shell='+b.shellHp+' quenches='+b.events.quenches);
  assert.equal(b.shellHp,0); assert.equal(b.phase,2);
  assert.equal(b.stunTicks,120);
  assert.ok(b.events.quenches>=6);
  assert.ok(coldSteam);
  const heatReport=stagesAfterShell({s,b,lab,p},'abyss');
  console.log('9C runoff and core:',JSON.stringify({runoffTicks,quenches:b.events.quenches,coldSteam,
    slams:b.events.slams,spawns:b.events.spawns,heatPulses:b.events.heatPulses,...heatReport}));
});

test('9C: shell responds to real local coolant in counted tens, acid at 2.2×, never recounts consumed cells',()=>{
  const {s,b,lab,p}=cathedral();
  b.core.hurt(10,'法杖','ACID_FLASK');
  assert.equal(b.shellHp,278);
  paint(s,b.x-4,b.y,9,1,M.CRYO_GEL);
  b.step(p,lab.enemies);
  assert.equal(b.shellHp,278);
  assert.equal(b.events.quenches,0);
  s.world.set(b.x,b.y+1,M.CRYO_GEL);
  b.step(p,lab.enemies);
  assert.equal(b.shellHp,243);
  assert.equal(b.events.quenches,1);
  assert.equal(s.world.mat[(b.y+1)*s.world.width+b.x],M.STEAM);
  b.step(p,lab.enemies);
  assert.equal(b.shellHp,243);
});

function stagesAfterShell({s,b,lab,p},exit) {
  const enemies=lab.enemies,site=lab.tower.cathedral;
  for(let i=0;i<120;i++) b.step(p,enemies);
  assert.equal(b.stunTicks,0);
  for(const anchor of b.anchors){
    const hp=b.hp, y=anchor.y+10;
    const x=Array.from({length:anchor.width+1},(_,n)=>anchor.x+n).find(q=>
      anchor.containsPoint(q,y)&&s.world.mat[y*1600+q]===M.METAL);
    assert.notEqual(x,undefined);
    s.brush(x+1,y,4,M.AIR); b.step(p,enemies);
    assert.equal(anchor.hp,0);
    assert.equal(hp-b.hp,60);
    assert.ok(finiteBoss(b));
  }
  const preSlam=b.hp;
  for(let t=0;t<240&&b.events.slams===0;t++){ b.step(p,enemies); assert.ok(finiteBoss(b)); }
  assert.equal(b.events.slams,1);
  assert.ok(Math.abs(b.y-840)<30);
  assert.equal(preSlam-b.hp,180);
  assert.equal(b.overloadTicks,300);
  const over=b.hp;
  b.core.hurt(10,'SPARK_BOLT');
  assert.equal(over-b.hp,18);
  for(let t=0;t<300;t++) b.step(p,enemies);
  assert.equal(b.overloadTicks,0);
  b.core.hurt(b.hp-449,'SPARK_BOLT');
  assert.equal(b.hp,449); assert.equal(b.phase,3);
  const heat=b.events.heatPulses;
  let hottest=0;
  for(let t=0;t<2200;t++){
    b.step(p,enemies);
    if(t%20===0) for(let j=-40;j<=40;j+=4) for(let i=-40;i<=40;i+=4) {
      hottest=Math.max(hottest,s.world.temp[(Math.floor(b.y)+j)*1600+Math.floor(b.x)+i]);
    }
    assert.ok(finiteBoss(b));
    assert.ok(enemies.targets.filter(e=>!e.dead).length<=3,'support cap');
  }
  assert.ok(b.events.heatPulses>=heat+80 && hottest>25);
  assert.ok(b.events.spawns>0 && enemies.targets.some(e=>!e.dead),'actual spawned combat entities');
  const goTo=k=>{ const r=site.portals[k]; p.reset(r.x+2,r.y+2); };
  goTo('victory'); assert.ok(!lab.bossPortal);
  b.core.hurt(999,'SPARK_BOLT'); b.step(p,enemies);
  assert.equal(b.dead,true);
  for(const k of ['victory','abyss']) { goTo(k); assert.equal(lab.bossPortal,k); }
  goTo(exit);
  assert.ok(lab.enter());
  assert.equal(lab.run.floor,4);
  assert.equal(lab.run.state,'choice');
  if(exit==='abyss') { assert.ok(lab.enterAbyss()); assert.equal(lab.run.floor,5); }
  else { assert.ok(lab.finishStandard()); assert.equal(lab.run.state,'victory'); }
  return {hottest};
}
test('9C: an acid-stripped core follows the same chain, falling, overheat and victory-portal route',()=>{
  const scene=cathedral(), b=scene.b;
  for(let i=0;i<15;i++) b.core.hurt(10,'法杖','ACID_FLASK');
  assert.equal(b.phase,2);
  assert.equal(b.stunTicks,120);
  stagesAfterShell(scene,'victory');
});
