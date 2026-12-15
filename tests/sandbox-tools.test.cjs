const test=require('node:test'),a=require('node:assert/strict');
const {RoguelikeRun}=require('../.test-build/gameplay/RoguelikeRun');const {readRunRecords}=require('../.test-build/gameplay/RunRecords');
const {SandboxTools,paintWorldLine}=require('../.test-build/game/SandboxTools');
const {DungeonLab}=require('../.test-build/gameplay/DungeonLab');
const {WizardLab}=require('../.test-build/gameplay/WizardLab');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const M=require('../.test-build/core/materials');
test('no-op edits stay clean, clipped world-space lines and accepted elite drops taint only this run',()=>{
 const sim=new SimulationEngine(710,130),d=new DungeonLab(sim,new WizardLab()),t=new SandboxTools(d);
 a.equal(t.paintLine('STONE',-20,30,-15,30,2),false);a.equal(t.paintLine('AIR',55,40,56,42,0),false);
 a.equal(t.spawnEnemy('toString',120,30),false);a.equal(t.spawnEnemy('OIL_SLIME',708,30),false);
 a.equal(d.run.isSandboxed,false);a.equal(t.paintLine('ICE',600,90,900,90,0),true);
 a.equal(sim.world.mat[90*710+709],M.ICE);a.equal(d.run.isSandboxed,true);
 d.run.start('clean');a.equal(t.paintLine('ICE',600,90,709,90,0),false);a.equal(d.run.isSandboxed,false);
 a.equal(t.spawnEnemy('STONE_TURRET',601,50,true),true);a.equal(d.enemies.targets[0].elite,true);a.equal(d.run.summary().isSandboxed,true);
 a.equal(paintWorldLine(sim,'SPARK',600,90,600,90,0),false);
});
test('live mutations retain run, world and actor identity and apply/revoke real effects',()=>{
 const sim=new SimulationEngine(80,40),d=new DungeonLab(sim,new WizardLab()),t=new SandboxTools(d);
 d.tower={pools:[{x:10,y:12,width:3,height:1,material:M.WATER}],rooms:[],dripNodes:[],metalNodes:[],spawn:{x:1,y:1}};
 const w=sim.world,p=d.wizard.player;d.run.gold=17;w.set(10,12,M.WATER);w.set(35,22,M.WATER);
 a.equal(t.toggleMutator('invalid'),false);a.equal(d.run.isSandboxed,false);
 a.ok(t.toggleMutator('VOLATILE_PRESSURE'));a.equal(sim.explosions.radiusScale,1.25);
 a.ok(t.toggleMutator('CRUDE_SURGE'));a.equal(w.mat[12*80+10],M.OIL);a.equal(w.mat[22*80+35],M.WATER);
 a.ok(t.toggleMutator('VOLATILE_PRESSURE'));a.equal(sim.explosions.radiusScale,1);a.equal(d.run.gold,17);a.equal(sim.world,w);a.equal(d.wizard.player,p);
});
test('clean wins are persisted exactly once; abyss record never decreases and records survive corrupt storage',()=>{
 const db=new Map();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v)}});
 try{
 const run=new RoguelikeRun();run.start('a',{large:true});run.floor=4;run.reachExit({hp:100});run.finishStandard();run.finishStandard();a.equal(readRunRecords().cleanWins,1);
 run.start('b',{large:true});run.floor=4;run.isSandboxed=true;run.reachExit({hp:100});run.finishStandard();a.equal(readRunRecords().cleanWins,1);
 run.jumpToDepth(12);run.jumpToDepth(5);a.equal(readRunRecords().bestAbyssDepth,12);
 run.start('debug',{large:true});run.debugAssisted=true;run.jumpToDepth(99);run.jumpToDepth(4);run.reachExit({hp:100});run.finishStandard();a.deepEqual(readRunRecords(),{bestAbyssDepth:12,cleanWins:1});
 db.set('mininoita.records.v1','{broken');a.deepEqual(readRunRecords(),{bestAbyssDepth:0,cleanWins:0});
 }finally{delete globalThis.localStorage;}
});
