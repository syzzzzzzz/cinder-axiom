const test=require('node:test'),assert=require('node:assert/strict');
const {PuzzleManager}=require('../.test-build/puzzle/PuzzleManager');
const M=require('../.test-build/core/materials');

test('oil tunnel: only water-raised oil reaches the igniter, and the pilot also needs ignition',()=>{
  for (const omit of [null,'WATER','OIL','SPARK']) {
    const p=new PuzzleManager();p.load(1);p.start();
    try {
      const spark=p.level.solutionSteps.find(a=>a.tool==='SPARK');
      while(p.status==='running') {
        if(p.elapsed===spark.tick) {
          const w=p.sim.world,below=(spark.y1+1)*w.width+spark.x1;
          assert.equal(w.mat[below]===M.OIL,omit!=='WATER'&&omit!=='OIL');
        }
        for(const a of p.level.solutionSteps)
          if(a.tick===p.elapsed && a.tool!==omit)assert.ok(p.toolLine(a.tool,a.x1,a.y1,a.x2,a.y2,a.radius));
        p.step();
      }
      assert.equal(p.status,omit?'failed':'won',omit||'full solution');
    } finally {p.dispose();}
  }
});
