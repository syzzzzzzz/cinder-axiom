const test=require('node:test'),assert=require('node:assert/strict');
const {PuzzleManager}=require('../.test-build/puzzle/PuzzleManager');
const {OBSIDIAN,ACID}=require('../.test-build/core/materials');
function run(id,allow,observe){
 const p=new PuzzleManager();p.load(id);p.start();
 while(p.status==='running'){
  for(const a of p.level.solutionSteps.filter(a=>a.tick===p.elapsed&&allow(a)))assert.ok(p.toolLine(a.tool,a.x1,a.y1,a.x2,a.y2,a.radius));
  p.step();observe?.(p);
 }
 const result={status:p.status,cores:p.entities.cores.map(c=>c.destroyed)};p.dispose();return result;
}
test('熔岩造桥: actual obsidian spans trench before ball release; without coolant ball dies',()=>{
 assert.equal(run(3,()=>true,p=>{
  if(p.elapsed!==300)return;
  const w=p.sim.world;let cooled=0;for(let x=210;x<252;x++)for(let y=170;y<210;y++)if(w.mat[y*w.width+x]===OBSIDIAN){cooled++;break;}
  assert.equal(cooled,42);assert.ok(p.entities.balls[0].x<105);
 }).status,'won');
 assert.equal(run(3,a=>a.tick!==0).status,'failed');
});
test('酸液手术: displaced acid reaches flume and the spark is independently necessary',()=>{
 let seen=false;assert.equal(run(4,()=>true,p=>{
  if(p.elapsed!==150)return;
  const w=p.sim.world;for(let y=95;y<175;y++)for(let x=163;x<237;x++)if(w.mat[y*w.width+x]===ACID)seen=true;
 }).status,'won');assert.ok(seen);
 assert.deepEqual(run(4,a=>a.tool!=='ACID').cores,[false,true]);
 assert.deepEqual(run(4,a=>a.tool!=='SPARK').cores,[true,false]);
});
