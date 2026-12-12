const test=require('node:test'),assert=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {W,WOOD,WATER,STONE,AIR,FIRE}=require('../.test-build/core/materials');
test('unlit cave resets exactly and places the match beside an opaque pillar and lake',()=>{
 const sim=new SimulationEngine();sim.lab(6);const cells=sim.world.mat,before=cells.slice();
 const at=(x,y)=>cells[y*W+x];
 assert.ok(cells.every(m=>[AIR,STONE,WATER,WOOD].includes(m)));
 assert.equal(at(158,184),WOOD);assert.equal(at(180,184),STONE);
 assert.equal(at(169,184),AIR);assert.equal(at(216,217),WATER);
 sim.brush(158,184,1,FIRE);assert.ok(cells.some(m=>m===FIRE)||sim.world.burn.some(v=>v>0));
 sim.lab(6);assert.deepEqual(cells,before);
});
