const test=require('node:test'),assert=require('node:assert/strict');
const {PuzzleManager}=require('../.test-build/puzzle/PuzzleManager'),M=require('../.test-build/core/materials');
const demo={id:99,title:'quota seam',mechanic:'',hint:'',quota:{WATER:4,ARC:1,SPARK:2,MINI_BOMB:1},solutionSteps:[],build(w){
 w.set(12,18,M.STONE);w.set(44,33,M.METAL);w.set(45,33,M.WOOD);
 return {sensors:[{id:'basin',label:'basin',rule:'COLLECT_MAT',targetMat:M.WATER,threshold:2,x:14,y:18,w:2,h:2}]};
}};
test('overlapping liquid strokes charge once per empty pixel and cannot paint sensor or solids',()=>{
 const p=new PuzzleManager();p.loadLevel(demo);assert.equal(p.toolLine('WATER',11,18,18,18),4);
 const w=p.sim.world,at=x=>w.mat[18*w.width+x];assert.equal(at(12),M.STONE);assert.equal(at(14),M.AIR);assert.equal(at(15),M.AIR);
 assert.equal(p.remaining.WATER,0);assert.equal(p.toolLine('WATER',1,1),0);
 assert.equal(p.toolLine('ARC',2,2),0);assert.equal(p.remaining.ARC,1);assert.equal(p.toolLine('ARC',44,33),1);
 assert.equal(p.toolLine('MINI_BOMB',14,19),0);assert.equal(p.remaining.MINI_BOMB,1);
});
test('reset restores every material lane, timers, budgets and planning state',()=>{
 const p=new PuzzleManager();p.loadLevel(demo);const w=p.sim.world,keys=['mat','temp','flags','burn','charge','life','colorRGBA','bgColorRGBA','lightMetaRGBA'];
 const baseline=keys.map(k=>w[k].slice());p.toolLine('SPARK',45,33);p.toolLine('ARC',44,33);p.toolLine('WATER',42,32);p.start();p.step();p.pause();p.step();assert.equal(p.elapsed,1);
 w.bgColorRGBA[0]=923;p.reset();for(let i=0;i<keys.length;i++)assert.deepEqual(w[keys[i]],baseline[i]);
 assert.deepEqual(p.remaining,demo.quota);assert.equal(p.elapsed,0);assert.equal(p.sim.ticks,0);assert.equal(p.status,'planning');
});
test('an arc pulses through contiguous water in simulation, not through dry air',()=>{
 const p=new PuzzleManager();p.loadLevel(demo);const w=p.sim.world;
 for(let x=56;x<=64;x++){w.set(x,41,M.METAL);w.set(x,40,M.WATER);}
 w.set(55,40,M.STONE);w.set(65,40,M.STONE);
 assert.equal(p.toolLine('ARC',55,40),0);assert.equal(p.toolLine('ARC',56,40),1);
 const i=40*w.width+56;assert.equal(w.charge[i],1);assert.ok(w.flags[i]&M.ELECTRIC);
 p.start();p.step();assert.ok(w.flags[i+1]&M.ELECTRIC);assert.ok(w.charge[i+1]>1);
});
test('verifier rejects reference actions that only appear to succeed after an early win',()=>{
 const {verifyPuzzle}=require('../.test-build/puzzle/PuzzleVerifier');
 const level={...demo,build(w){w.set(120,100,M.STONE);return {sensors:[{id:'test',label:'test',rule:'COLLECT_MAT',targetMat:M.STONE,threshold:1,x:120,y:100,w:1,h:1}]};},solutionSteps:[{tick:42,tool:'WATER',x1:20,y1:20}]};
 const result=verifyPuzzle(level);assert.equal(result.pass,false);assert.match(result.reason,/before all reference actions/);
});
