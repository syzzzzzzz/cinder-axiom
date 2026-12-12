const test=require('node:test'),assert=require('node:assert/strict');
const {PuzzleManager}=require('../.test-build/puzzle/PuzzleManager');
function run(id,omit){
 const p=new PuzzleManager();p.load(id);p.start();
 try{
  while(p.status==='running'){
   for(const a of p.level.solutionSteps)if(a.tick===p.elapsed&&a.tool!==omit)p.toolLine(a.tool,a.x1,a.y1,a.x2,a.y2,a.radius);
   p.step();
  }
  return {status:p.status,counts:p.sensors.map(s=>s.currentCount)};
 }finally{p.dispose();}
}
test('crystal lock requires sample from stone gate and a separate physical breach',()=>{
 assert.equal(run(7).status,'won');
 for(const tool of ['ACID','MINI_BOMB'])assert.equal(run(7,tool).status,'failed',tool);
});
test('symphony: disable any stage and the lava cannot be quenched',()=>{
 assert.equal(run(8).status,'won');
 for(const tool of ['ACID','WATER','ARC','SPARK']){
  const r=run(8,tool);assert.equal(r.status,'failed',tool);assert.equal(r.counts[1],0,tool+' must gate physical quenching');
 }
});
