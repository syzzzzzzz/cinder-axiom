const test=require('node:test'),assert=require('node:assert/strict');
const {PuzzleManager}=require('../.test-build/puzzle/PuzzleManager');
const {WATER,OIL,STEAM,ICE}=require('../.test-build/core/materials');
function count(w,mat,x,y,width,height){
 let n=0;for(let j=y;j<y+height;j++)for(let i=x;i<x+width;i++)n+=w.mat[j*w.width+i]===mat;
 return n;
}
function perform(p,a){assert.ok(p.toolLine(a.tool,a.x1,a.y1,a.x2,a.y2,a.radius));}
test('rain apparatus needs input: steam crosses the wall and condenses before the ember goes out',()=>{
 const p=new PuzzleManager();p.load(5);p.start();
 for(let i=0;i<450;i++)p.step();
 assert.equal(p.status,'running');assert.equal(p.entities.embers[0].out,false);
 p.reset();p.start();perform(p,p.level.solutionSteps[0]);let vaporized=0,condensed=0,crossed=false;
 while(p.status==='running'){p.step();const e=p.sim.chemistry.events;vaporized+=e.vaporizeCount;condensed+=e.condenseCount;
  if(!crossed)crossed=count(p.sim.world,STEAM,229,52,15,40)>0;}
 assert.ok(vaporized>0&&condensed>0&&crossed);assert.equal(p.entities.embers[0].out,true);assert.equal(p.status,'won');p.dispose();
});
test('ice vault: water from the melt releases safety; oil reaches the still-intact core before final ignition',()=>{
 const p=new PuzzleManager();p.load(6);p.start();
 const w=p.sim.world, ledger=()=>w.mat.reduce((n,m)=>n+(m===WATER||m===ICE||m===STEAM),0);
 const total=ledger(),fuel=count(w,OIL,0,0,w.width,w.height);
 for(let i=0;i<800;i++)p.step();
 assert.equal(count(w,WATER,157,162,58,48),0);assert.equal(count(w,OIL,229,162,58,48),0);
 assert.equal(ledger(),total);assert.equal(count(w,OIL,0,0,w.width,w.height),fuel);
 assert.equal(p.entities.embers[0].out,false);
 p.reset();p.start();perform(p,p.level.solutionSteps[0]);while(p.elapsed<800)p.step();
 assert.equal(ledger(),total,'melt must conserve all real water/steam/ice parcels');
 assert.equal(count(w,OIL,0,0,w.width,w.height),fuel,'first ignition must not consume the reserve oil');
 assert.equal(p.status,'running');assert.ok(p.entities.embers.every(e=>e.out));assert.ok(p.entities.cores.every(c=>!c.destroyed));
 assert.ok(count(p.sim.world,WATER,157,162,58,48)>150);assert.ok(count(p.sim.world,OIL,229,162,58,48)>150);
 perform(p,p.level.solutionSteps[1]);while(p.status==='running')p.step();assert.equal(p.status,'won');p.dispose();
});
