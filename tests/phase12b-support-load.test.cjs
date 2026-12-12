const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = process.env.MININOITA_TEST_BUILD || path.resolve(__dirname, '../.test-build');
const {SimulationEngine} = require(path.join(root,'core/SimulationEngine'));
const {RigidBodySystem} = require(path.join(root,'physics/RigidBody2D'));
const {StructuralIntegrity} = require(path.join(root,'physics/StructuralIntegrity'));
const {AIR,WOOD,STONE} = require(path.join(root,'core/materials'));

function systems(width,height,spall) {
  const s = new SimulationEngine(width,height), w = s.world;
  const rigid = new RigidBodySystem(w,s.dirty);
  const structure = new StructuralIntegrity(w,rigid,spall ? s.particles : undefined);
  w.onStructureCut = (x,y,from,to) => { if (to===AIR) structure.cut(x,y,from); };
  return {s,w,rigid,structure};
}
function rect(w,x,y,width,height,m) {
  for (let j=y;j<y+height;j++) for(let i=x;i<x+width;i++) w.set(i,j,m);
}
test('loss of a support creates excessive bending only when a slender span has a free end',()=>{
  for(const farPier of [false,true]) {
    const {w,rigid,structure} = systems(48,56);
    rect(w,5,10,31,3,WOOD);
    rect(w,5,13,1,43,STONE);
    rect(w,30,13,1,43,STONE);
    if(farPier) rect(w,35,13,1,43,STONE);
    w.set(30,13,AIR);
    for(let t=0;t<40;t++) structure.step(t);
    assert.equal(structure.collapseCount,farPier?0:1);
    assert.equal(rigid.count,farPier?0:1);
    assert.equal(w.mat[12*w.width+5],WOOD,'root pier and supported root remain');
    assert.equal(w.mat[12*w.width+25],farPier?WOOD:AIR);
  }
});
test('repeated support damage coalesces, spall comes from real material, idle ticks visit zero cells',()=>{
  const {s,w,rigid,structure} = systems(80,80,true);
  rect(w,20,20,16,3,STONE); rect(w,26,23,1,57,WOOD);
  w.set(26,23,AIR);
  const pending = structure.pendingCount;
  for(let i=0;i<200;i++) structure.cut(26,23);
  assert.equal(structure.pendingCount,pending);
  structure.step(0);
  assert.equal(structure.warningCount,1);
  assert.equal(structure.debrisCount,1);
  assert.equal(w.mat.reduce((n,m)=>n+(m===STONE),0)+s.particles.count,48);
  for(let i=1;i<=20;i++) structure.step(i);
  assert.equal(structure.collapseCount,1);
  assert.equal(rigid.bodies[0].n+s.particles.count,48);
  structure.step(24); assert.equal(structure.visitedLastStep,0);
});
test('an explicit anchor holds an island until the anchor is removed',()=>{
  const {w,structure} = systems(48,48);
  rect(w,8,8,8,6,STONE);
  structure.setAnchor(10,10);
  w.set(8,8,AIR);
  for(let i=0;i<35;i++) structure.step(i);
  assert.equal(structure.warningCount+structure.collapseCount,0);
  structure.setAnchor(10,10,false);
  for(let i=35;i<65;i++) structure.step(i);
  assert.equal(structure.collapseCount,1);
});
test('rigid capacity back-pressure retries the same warning without spending more mass on spall',()=>{
  const s = new SimulationEngine(44,48), w = s.world, rigid = new RigidBodySystem(w,s.dirty);
  let full = true;
  const port = {extract: (...args)=>full ? -1 : rigid.extract(...args)};
  const structure = new StructuralIntegrity(w,port,s.particles);
  rect(w,4,5,10,4,STONE); rect(w,8,9,1,39,WOOD);
  w.set(8,9,AIR); structure.cut(8,9);
  for(let t=0;t<70;t++) structure.step(t);
  assert.equal(structure.warningCount,1);
  assert.equal(structure.debrisCount,1);
  assert.equal(structure.collapseCount,0);
  full=false;
  for(let t=70;t<90;t++) structure.step(t);
  assert.equal(structure.collapseCount,1);
  assert.equal(rigid.bodies[0].n+s.particles.count,40);
});
test('a shaft cut releases a 15px cap as falling material; particle capacity never deletes it',()=>{
  const {s,w,structure}=systems(56,90,true);
  rect(w,21,12,5,3,STONE); rect(w,23,15,1,75,WOOD);
  w.set(23,15,AIR); s.particles.setBudget(12);
  for(let t=0;t<29;t++) structure.step(t);
  assert.equal(s.particles.count,0);
  assert.equal(w.mat.filter(m=>m===STONE).length,15);
  s.particles.setBudget(24);
  for(let t=29;t<42;t++){structure.step(t);s.particles.step();}
  assert.equal(structure.collapseCount,1);
  assert.equal(w.mat[12*w.width+21],AIR);
  assert.ok(s.particles.y[s.particles.active[0]]>15);
  assert.equal(s.particles.count+w.mat.filter(m=>m===STONE).length,15);
  assert.equal(w.mat[26*w.width+23],WOOD);
});
test('a 5200px cap on a severed column splits into moving bodies, never anchored scenery',()=>{
  for(const repaired of [false,true]){
    const {w,rigid,structure}=systems(140,180,false);
    rect(w,12,8,100,52,STONE);rect(w,48,60,1,120,WOOD);
    rect(w,48,60,1,60,AIR);
    structure.step(0); structure.step(1);
    assert.equal(structure.warningCount,1);
    if(repaired) rect(w,48,60,1,60,WOOD);
    const byId=new Map();
    for(let t=2;t<74;t++){
      structure.step(t);
      assert.ok(structure.visitedLastStep<=8192);
      for(const b of rigid.bodies){
        const row=byId.get(b.id)||{n:b.n,origin:b.y,drop:0};
        row.drop=Math.max(row.drop,b.y-row.origin);byId.set(b.id,row);
      }
      rigid.step();
    }
    if(repaired){
      assert.equal(byId.size,0);
      assert.equal(w.mat.filter(m=>m===STONE).length,5200);
    } else {
      assert.equal(byId.size,2);
      assert.equal([...byId.values()].reduce((sum,b)=>sum+b.n,0),5200);
      assert.ok([...byId.values()].every(b=>b.n<=4096 && b.drop>20));
      assert.equal(rigid.bodies.reduce((sum,b)=>sum+b.n,0)+w.mat.filter(m=>m===STONE).length,5200);
    }
    assert.equal(w.mat[145*w.width+48],WOOD);
  }
});
test('repair of a visited frontier invalidates a paused search before any body can detach',()=>{
  const {GameStructures}=require(path.join(root,'game/GameStructures'));
  const sim=new SimulationEngine(250,200),w=sim.world,rig=new GameStructures(sim);
  rect(w,10,12,225,130,STONE);rect(w,112,142,1,58,WOOD);
  rig.bind(true);
  w.set(112,142,AIR);
  sim.ticks++;rig.step();
  assert.ok(rig.support.pendingCount>0);
  assert.equal(rig.support.warningCount,0);
  // Reconnect an already visited part of the lower edge to the rooted stump.
  w.set(112,142,WOOD);
  for(let t=0;t<65;t++){
    sim.ticks++;rig.step();assert.ok(rig.support.visitedLastStep<=8192);
  }
  assert.equal(rig.support.collapseCount,0);
  assert.equal(rig.support.visitedLastStep,0);
  assert.equal(w.mat.filter(m=>m===STONE).length,29250);
});
