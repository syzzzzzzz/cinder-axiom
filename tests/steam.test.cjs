const test=require('node:test'),assert=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const M=require('../.test-build/core/materials');
const index=(x,y)=>y*M.W+x;
test('steam displaces water upward inside a capped fluid column without losing either pixel',()=>{
 const s=new SimulationEngine();const w=s.world;
 for(let y=70;y<=89;y++){w.set(99,y,M.STONE);w.set(101,y,M.STONE);w.set(100,y,M.WATER);}
 w.set(100,90,M.STONE);w.set(100,89,M.STEAM);s.dirty.curr.rect(98,68,102,91);
 const water=w.mat.reduce((n,m)=>n+(m===M.WATER),0);
 for(let n=0;n<8;n++)s.step();
 const steam=w.mat.indexOf(M.STEAM);assert.ok(steam>=0&&Math.floor(steam/M.W)<87);
 assert.equal(w.mat.reduce((n,m)=>n+(m===M.WATER),0),water);
});
test('hot obsidian can boil adjacent water without converting or erasing the crust',()=>{
 const s=new SimulationEngine(),w=s.world;
 w.set(150,100,M.WATER);w.temp[index(150,100)]=130;
 w.set(150,101,M.OBSIDIAN);w.temp[index(150,101)]=550;
 s.dirty.curr.rect(148,98,152,103);s.step();
 assert.equal(s.frameEvents.vaporizeCount,1);
 assert.equal(w.mat[index(150,101)],M.OBSIDIAN);assert.ok(w.mat.includes(M.STEAM));
});
test('cooling-lava preset vents across the chamber, not along a single dashed edge column',()=>{
 const s=new SimulationEngine();s.lab(2);for(let n=0;n<160;n++)s.step();
 const columns=new Set();let centre=0;
 for(let y=64;y<162;y++)for(let x=87;x<393;x++)if(s.world.mat[index(x,y)]===M.STEAM){
  columns.add(x);if(x>=180&&x<300)centre++;
 }
 assert.ok(columns.size>=100,'plume must spread across at least 100 columns');
 assert.ok(centre>60,'steam should break through the middle of the water, not just edge vents');
});
