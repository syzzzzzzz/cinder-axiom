const test=require('node:test');
const assert=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {DungeonLab}=require('../.test-build/gameplay/DungeonLab');
const {WizardLab}=require('../.test-build/gameplay/WizardLab');
const {generateMacroTower}=require('../.test-build/gameplay/MacroTower');
const {generateBossCathedral}=require('../.test-build/gameplay/BossCathedral');
const {validateDungeonMap}=require('../.test-build/gameplay/MapValidator');
const {pixelAABBBlocked}=require('../.test-build/gameplay/Player');
const {Enemy}=require('../.test-build/gameplay/EnemyBody');
const {routeArc,projectCamps,enrichRouteEncounters}=require('../.test-build/gameplay/RouteEncounterCadence');
const {wayfinderTarget}=require('../.test-build/gameplay/EncounterTrail');
const {GameStructures}=require('../.test-build/game/GameStructures');
const M=require('../.test-build/core/materials');
const {resume}=require('./expedition.cjs');
const D=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function gap(t){
  const at=[0,...t.encounters.filter(c=>!c.optional).map(c=>c.routeAt).sort((a,b)=>a-b),routeArc(t.journey).at(-1)];
  return Math.max(...at.slice(1).map((b,i)=>b-at[i]));
}
test('placement splits the greatest physical gap without editing terrain or moving old guarded rewards',()=>{
  const s=new SimulationEngine(1600,320),w=s.world,y=180;
  for(let x=32;x<1568;x++)for(let v=y;v<y+8;v++)w.set(x,v,M.STONE,true);
  const journey=Array.from({length:91},(_,i)=>({x:56+16*i,y}));
  const encounters=[{x:184,y:y-6},{x:376,y:y-6},{x:1288,y:y-6}];
  const enemies=encounters.flatMap((p,encounter)=>[-16,0,16].map(dx=>({kind:'OIL_SLIME',
    x:p.x+dx-3,y:y-7,encounter}))),t={depth:1,biomeId:'MINES',grammar:{},journey,encounters,enemies,
    chests:[{x:88,y:y-7}],spawn:{x:56,y:y-12},exit:{x:1496,y:y-16,width:16,height:16},entities:[]};
  const before=Buffer.from(w.mat),roster=enemies.map(e=>({...e}));
  enrichRouteEncounters(w,t,journey);
  assert.ok(gap(t)<500);assert.ok(t.encounters.length>3&&t.encounters.length<=7);
  assert.deepEqual(t.enemies.slice(0,roster.length),roster);assert.deepEqual(Buffer.from(w.mat),before);
  for(const [i,p] of t.encounters.entries()){
    const group=t.enemies.filter(e=>e.encounter===i);
    assert.ok(p.supplemental?group.length>=1&&group.length<=2:group.length===3);
    assert.ok(group.every(e=>Enemy.atSpawn(e,1).onWatch));
  }
  const repeat=[{x:0,y:0},{x:16,y:0},{x:32,y:0},{x:16,y:0},{x:16,y:32}];
  assert.deepEqual(projectCamps(repeat,[{x:32,y:-6},{x:16,y:-6}]),[32,48]);
});
test('wide structural timber permits a quiet local scout, two-layer hanging planks get no added fight',()=>{
  const y=180,journey=Array.from({length:91},(_,i)=>({x:56+16*i,y}));
  for(const rows of [2,4]){
    const s=new SimulationEngine(1600,320),w=s.world;
    for(let x=32;x<1568;x++)for(let v=y;v<y+rows;v++)w.set(x,v,M.WOOD,true);
    const encounters=[{x:184,y:y-6},{x:376,y:y-6},{x:1288,y:y-6}];
    const enemies=encounters.flatMap((p,encounter)=>[-16,0,16].map(dx=>({kind:'OIL_SLIME',
      x:p.x+dx-3,y:y-7,encounter}))),t={depth:1,biomeId:'MINES',grammar:{},journey,encounters,enemies,
      chests:[],spawn:{x:56,y:y-12},exit:{x:1496,y:y-16,width:16,height:16},entities:[]};
    const before=Buffer.from(w.mat);enrichRouteEncounters(w,t,journey);assert.deepEqual(Buffer.from(w.mat),before);
    if(rows===2)assert.equal(t.enemies.length,9);
    else{
      assert.ok(t.enemies.length>9);assert.ok(gap(t)<500);
      assert.ok(t.enemies.slice(9).every(e=>e.kind==='rock_shell_carrier'));
    }
  }
});
test('BH9 real host adds route risk without flooding the opener or locking the ordinary exit',async()=>{
  let d=new DungeonLab(new SimulationEngine(),new WizardLab(),generateMacroTower,generateBossCathedral);
  d.start('BH9-00M',{large:true,starterKit:'oil'});
  const t=d.tower,world=d.sim.world,all=d.enemies.targets.slice(),poses=[];
  const report=validateDungeonMap(world,t,p=>poses.push(...p));assert.ok(report.valid);
  assert.ok(all.length>=12);assert.ok(gap(t)<=498);assert.equal(all.filter(e=>e.encounter===0).length,3);
  assert.equal(all.filter(e=>e.encounter===1).length,3);
  const added=t.encounters.filter(c=>c.supplemental&&!c.patrol);
  assert.ok(added.length>0,'safely added real main or side encounter');
  for(const c of added){
    const i=t.encounters.indexOf(c),members=all.filter(e=>e.encounter===i);
    assert.ok(poses.some(p=>D(p,{x:c.x,y:c.y+6})<1));
    assert.ok(members.length>0&&members.length<=5&&members.every(e=>e.onWatch));
    assert.ok(members.every(e=>!pixelAABBBlocked(d.sim,e.x,e.y,e.width,e.height)));
  }
  const sim=d.sim,stepping=new GameStructures(sim);stepping.bind(true);
  for(let i=0;i<90;i++){
    d.updateWindow();d.sim.step();stepping.step(d.wizard.player,d.enemies.audioTargets);d.step();
  }
  assert.equal(d.run.kills,0);assert.equal(d.wizard.wands.casts,0);assert.equal(d.wizard.player.hp,100);
  assert.equal(d.enemies.targets.length,all.length);
  const meta=JSON.parse(JSON.stringify(t.encounters));d=await resume(d);
  assert.deepEqual(d.tower.encounters,meta);assert.equal(d.enemies.targets.length,all.length);
  for(const c of d.tower.encounters)if(!c.optional)c.cleared=true;
  const exit=d.tower.exit,at=poses.find(v=>v.x-3<exit.x+exit.width&&v.x+3>exit.x&&
    v.y-12<exit.y+exit.height&&v.y>exit.y);
  assert.ok(at);d.wizard.player.reset(at.x-3,at.y-12);assert.ok(d.overExit);
  assert.equal(wayfinderTarget(d,false).kind,'exit');assert.equal(d.enter(),true);
  assert.equal(d.run.state,'rest');
  console.log('CADENCE-BH9',JSON.stringify({enemies:all.length,additional:added.length,gap:gap(t),
    optional:t.encounters.filter(c=>c.optional).length,reachable:report.reachableStances}));
});
