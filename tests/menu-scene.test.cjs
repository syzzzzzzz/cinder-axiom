const {test}=require('node:test'),assert=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {seedMenuScene,stepMenuScene}=require('../.test-build/ui/MenuScene');
const {CRYSTAL,WATER,LAVA,STEAM}=require('../.test-build/core/materials');
test('entry vault generates real steam from a replenished spring and magma vent',()=>{
 const sim=new SimulationEngine();seedMenuScene(sim);const w=sim.world;
 assert.equal(w.width,480);assert.equal(w.height,270);assert.ok(w.bgColorRGBA.some(x=>x!==0));assert.ok(w.mat.includes(CRYSTAL));
 assert.equal(w.mat.includes(STEAM),false);
 for(let period=0;period<3;period++){let boils=0;for(let n=0;n<60;n++){stepMenuScene(sim);sim.step();boils+=sim.frameEvents.vaporizeCount;}assert.ok(boils>0);assert.ok(w.mat.includes(WATER)&&w.mat.includes(LAVA)&&w.mat.includes(STEAM));}
});
