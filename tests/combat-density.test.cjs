const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {reinforceEncounters}=require('../.test-build/gameplay/EncounterReinforcements');
const {battlePads,enemyFoot,canOccupy}=require('../.test-build/gameplay/EncounterPads');
const {routeArc}=require('../.test-build/gameplay/RouteEncounterCadence');
const {clearEncounter,wayfinderTarget}=require('../.test-build/gameplay/EncounterTrail');
const {enemyStats,Enemy}=require('../.test-build/gameplay/EnemyBody');
const {DungeonLab}=require('../.test-build/gameplay/DungeonLab');
const {WizardLab}=require('../.test-build/gameplay/WizardLab');
const {generateMacroTower}=require('../.test-build/gameplay/MacroTower');
const {generateBossCathedral}=require('../.test-build/gameplay/BossCathedral');
const {validateDungeonMap}=require('../.test-build/gameplay/MapValidator');
const {GameStructures}=require('../.test-build/game/GameStructures');
const {enemyLineOfSight}=require('../.test-build/gameplay/EnemyTerrain');
const {pixelAABBBlocked}=require('../.test-build/gameplay/Player');
const {resume}=require('./expedition.cjs');
const M=require('../.test-build/core/materials');
const D=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function linear(rows=4,terrain=M.STONE,depth=1){
  const s=new SimulationEngine(1600,320),w=s.world,y=180;
  for(let x=32;x<1568;x++)for(let v=y;v<y+rows;v++)w.set(x,v,terrain,true);
  const journey=Array.from({length:91},(_,i)=>({x:56+16*i,y}));
  const encounters=[184,376,804,1288].map(x=>({x,y:y-6,routeAt:x-56}));
  const enemies=encounters.flatMap((p,encounter)=>[-16,0,16].map(dx=>({kind:'OIL_SLIME',
    x:p.x+dx-4,y:y-7,encounter})));
  const t={depth,biomeId:'MINES',grammar:{},journey,encounters,enemies,spawn:{x:56,y:y-12},
    chests:[{x:88,y:y-7}],exit:{x:1496,y:y-16,width:16,height:16},entities:[]};
  return {s,w,t,journey};
}
function longest(t){
  const at=[0,...t.encounters.filter(c=>!c.optional).map(c=>c.routeAt).sort((a,b)=>a-b),routeArc(t.journey).at(-1)];
  return Math.max(...at.slice(1).map((b,i)=>b-at[i]));
}
function digest(w){return createHash('sha256').update(w.mat).update(w.flags).update(Buffer.from(w.temp.buffer)).digest('hex');}
test('enlarge authentic spacious rooms, fill main gaps, preserve first waves and all terrain',()=>{
  const {w,t,journey}=linear(),before=digest(w),old=structuredClone(t.enemies),gap=longest(t);
  const extra=reinforceEncounters(w,t,journey,[{x:1072,y:174,radius:36}]);
  assert.ok(extra.length>=10,JSON.stringify(extra));
  assert.ok(t.encounters.filter(c=>!c.optional).length>4&&longest(t)<gap);
  assert.deepEqual(t.enemies.slice(0,old.length),old);assert.equal(digest(w),before);
  assert.equal(t.enemies.filter(e=>e.encounter===0).length,3);assert.equal(t.enemies.filter(e=>e.encounter===1).length,3);
  assert.ok(extra.every(e=>Enemy.atSpawn(e,1).onWatch&&canOccupy(w,{x:e.x+(enemyStats[e.kind][0]>>1),y:enemyFoot(e).y},e.kind)));
  assert.ok(extra.every(e=>D(enemyFoot(e),{x:1072,y:174})>=36));
  assert.ok(t.encounters.some((c,i)=>!c.patrol&&t.enemies.filter(e=>e.encounter===i).length>=4));
  for(const [i,e] of extra.entries())assert.ok(extra.slice(i+1).every(q=>D(enemyFoot(e),enemyFoot(q))>=19));
  console.log('DENSITY-LINE',JSON.stringify({enemies:t.enemies.length,groups:t.encounters.length,gap:longest(t)}));
});
test('thin planks, sealed air pockets and hot fuel cannot manufacture extra ground or flying guards',()=>{
  const a=linear(2,M.WOOD),old=structuredClone(a.t.enemies);
  assert.equal(battlePads(a.w,a.journey,'FLOODED').length,0);
  reinforceEncounters(a.w,a.t,a.journey);assert.deepEqual(a.t.enemies,old);
  const b=linear(),w=b.w;
  for(let x=600;x<700;x++)w.set(x,179,M.OIL,true);
  const pads=battlePads(w,b.journey,'MINES');
  assert.ok(pads.length>0);assert.ok(pads.every(q=>q.p.x<585||q.p.x>714));
  const enclosed=battlePads(w,[{x:800,y:90}],'FLOODED');assert.equal(enclosed.length,0);
});
test('production first floor has materially more separate battles, no new idle deaths or save duplication',async()=>{
  let d=new DungeonLab(new SimulationEngine(),new WizardLab(),generateMacroTower,generateBossCathedral);
  d.start('AUDIT-PLAIN',{large:true,starterKit:'oil',biomeId:'MINES'});
  const t=d.tower,w=d.sim.world,all=d.enemies.targets.slice(),poses=[];
  const report=validateDungeonMap(w,t,p=>poses.push(...p));assert.ok(report.valid);
  assert.ok(all.length>=30&&all.length<=43,all.length);
  assert.equal(all.filter(e=>e.encounter===0).length,3);assert.equal(all.filter(e=>e.encounter===1).length,3);
  assert.ok(t.encounters.filter(c=>!c.optional).length>=8);
  assert.ok(t.encounters.some((c,i)=>!c.patrol&&all.filter(e=>e.encounter===i).length>=4));
  assert.ok(all.every(e=>!pixelAABBBlocked(d.sim,e.x,e.y,e.width,e.height)));
  const structures=new GameStructures(d.sim);structures.bind(true);
  const burn=()=>w.flags.reduce((n,f)=>n+Number(Boolean(f&M.BURNING)),0);
  const burning=burn();
  for(let i=0;i<90;i++){
    d.updateWindow();d.sim.step();structures.step(d.wizard.player,d.enemies.audioTargets);d.step();
  }
  assert.equal(d.run.kills,0);assert.equal(d.wizard.wands.casts,0);assert.equal(d.wizard.player.hp,100);
  assert.equal(d.enemies.targets.length,all.length);assert.equal(burn(),burning);
  const p=d.wizard.player,groups=t.encounters;
  const station=poses.find(v=>Math.abs(v.y-groups[2].y-6)<2&&D(v,{x:groups[2].x,y:groups[2].y+6})>28&&
    D(v,{x:groups[2].x,y:groups[2].y+6})<60&&!pixelAABBBlocked(d.sim,v.x-3,v.y-12,6,12)&&
    enemyLineOfSight(d.sim,v.x,v.y-6,groups[2].x,groups[2].y));
  assert.ok(station,'certified stance near a later real fight');
  // Controlled positioning only: use a real reachable stance to exercise actual watch and reward contracts.
  p.reset(station.x-3,station.y-12);d.camera.snap(w,p.x+3,p.y+6);d.updateWindow();
  d.enemies.step(d.sim,p,d.camera,t.biomeId);
  const awake=d.enemies.targets.filter(e=>!e.onWatch).length;
  assert.ok(awake>0&&awake<=9,awake);
  const state=d.enemies.targets.map(e=>({kind:e.kind,x:e.x,y:e.y,hp:e.hp,watch:e.onWatch,encounter:e.encounter}));
  const groupSnapshot=structuredClone(t.encounters);d=await resume(d);
  assert.deepEqual(d.tower.encounters,groupSnapshot);
  assert.deepEqual(d.enemies.targets.map(e=>({kind:e.kind,x:e.x,y:e.y,hp:e.hp,watch:e.onWatch,encounter:e.encounter})),state);
  const expanded=d.tower.encounters.findIndex((c,i)=>!c.patrol&&d.enemies.targets.filter(e=>e.encounter===i).length>=4);
  const pack=d.enemies.targets.filter(e=>e.encounter===expanded);
  assert.ok(pack.length>=4);
  for(const e of pack.slice(0,-1)){e.hp=0;assert.equal(clearEncounter(d,e),undefined);}
  const e=pack.at(-1);e.hp=0;assert.equal(clearEncounter(d,e),d.tower.encounters[expanded]);
  assert.equal(clearEncounter(d,e),undefined);
  const exit=d.tower.exit,landing=poses.find(v=>v.x-3<exit.x+exit.width&&v.x+3>exit.x&&
    v.y-12<exit.y+exit.height&&v.y>exit.y);
  assert.ok(landing);d.wizard.player.reset(landing.x-3,landing.y-12);assert.ok(d.overExit);
  assert.equal(d.enter(),true,'additional encounters never lock the normal exit');assert.equal(d.run.state,'rest');
  console.log('DENSITY-HOST',JSON.stringify({enemies:all.length,groups:groups.length,alive:state.length,awake,
    reachable:report.reachableStances,initialBurning:burning,station,expanded,expandedCount:pack.length}));
});
