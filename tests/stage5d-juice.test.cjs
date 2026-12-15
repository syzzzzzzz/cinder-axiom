const test=require('node:test'),a=require('node:assert/strict');
const {JuiceEffects}=require('../.test-build/ui/JuiceEffects');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {Player}=require('../.test-build/gameplay/Player');
const {Wands}=require('../.test-build/gameplay/Wands');
const M=require('../.test-build/core/materials');
test('render frames consume hit-stop independently of elapsed time and distance damps shake',()=>{
 const j=new JuiceEffects(),far=new JuiceEffects();j.frame(100,20,20);far.frame(100,920,920);
 for(const item of [j,far])item.impact('blast',20,20,18);
 j.frame(116,20,20);far.frame(116,920,920);a.equal(j.hitStopped,true);a.ok(Math.abs(j.shakeX)+Math.abs(j.shakeY)>Math.abs(far.shakeX)+Math.abs(far.shakeY));
 j.frame(136,20,20);a.ok(j.hitStopped);j.frame(139,20,20);a.equal(j.hitStopped,false);
 j.impact('breach',20,20,42);for(let i=0;i<4;i++){j.frame(140+i*5,20,20);a.ok(j.hitStopped)}
 j.frame(300,20,20);a.equal(j.hitStopped,false);j.die();j.frame(1799,20,20);a.equal(j.deathScale,.25);a.equal(j.deathReportReady,false);
 j.frame(1800,20,20);a.equal(j.deathReportReady,true);a.equal(j.deathScale,0);a.ok(j.deathZoom>1);
 j.reset();a.equal(j.deathZoom,1);a.equal(j.deathReportReady,false);
});
test('only real large crystal clusters raise shatter signals; explicit blast power survives limits',()=>{
 const s=new SimulationEngine(),ev=[];s.explosions.onImpact=(...v)=>ev.push(v);
 for(const m of [M.ICE,M.CRYSTAL]){for(let x=28;x<=36;x++)for(let y=29;y<=34;y++)s.world.set(x,y,m);s.explosions.shatter(33,32,7);}
 a.equal(ev.filter(e=>e[0]==='crystal').length,1);s.explosions.triggerExplosion(40,40,2,18);a.ok(ev.find(e=>e[0]==='blast'&&e[3]>=18));
});
test('fatal oil ignition retains original jet cause after thrust is released',()=>{
 const s=new SimulationEngine(),p=new Player();p.reset(60,60);p.hp=1;p.stains.oiled=90;
 const idle={left:false,right:false,thrust:false};
 for(let n=0;n<4;n++)p.step(s,{...idle,thrust:true});
 for(let i=0;i<30&&!p.dead;i++)p.step(s,idle);a.ok(p.dead);a.match(p.lastDamageSource,/喷气.*原油/);
});
test('wand feeds no-mana and wet critical notices from actual cast and collision checks',()=>{
 const w=new Wands(),s=new SimulationEngine(),ev=[];w.onNotice=(...v)=>ev.push(v);
 w.configure(0,'WET_CRIT','MINING_LASER');w.slots[0].mana=0;
 w.step(s,30,30,60,30,true);a.equal(ev[0][0],'NO MANA');
 w.slots[0].mana=100;w.step(s,30,30,60,30,true,{x:40,y:21,width:8,height:18,wet:30,hurt(){}});
 a.ok(ev.find(e=>e[0]==='WET CRIT!'));
});
test('fatal shard is recorded by particle contact and retained in the floor report',()=>{
 const {DungeonLab}=require('../.test-build/gameplay/DungeonLab'),{WizardLab}=require('../.test-build/gameplay/WizardLab');
 const sim=new SimulationEngine(),w=new WizardLab(),lab=new DungeonLab(sim,w);lab.start('SHARD-LAB');lab.enemies.reset([]);
 w.player.hp=1;lab.juice.frame(200,0,0);
 a.ok(sim.particles.onShardContact(w.player.x+1,w.player.y+1,5,M.CRYSTAL));lab.step();
 const rep=lab.accidentReport();a.equal(rep.seed,'SHARD-LAB');a.equal(rep.cause,'高速碎晶');a.equal(rep.biome,'坍塌矿道');a.equal(rep.breachRatio,0);
 a.equal(lab.run.state,'dead');a.equal(lab.juice.deathReportReady,false);
 lab.release();a.equal(sim.particles.onShardContact,undefined);a.equal(sim.explosions.onImpact,undefined);a.equal(w.wands.onNotice,undefined);
});
