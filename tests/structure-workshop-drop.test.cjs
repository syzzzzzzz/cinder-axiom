const test = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { WATER } = require('../.test-build/core/materials');
const { seedStructureWorkshop, cutStructureWorkshop } = require('../.test-build/ui/StructureShowcase');

const countWater = w => w.mat.reduce((n,m)=>n+(m===WATER?1:0),0);

test('the workshop button releases the main load into the catch basin', () => {
  const sim=new SimulationEngine(480,270), w=sim.world;
  seedStructureWorkshop(w);
  sim.dirty.curr.rect(0,0,w.width-1,w.height-1);
  const initialWater=countWater(w);
  const structures=new GameStructures(sim),sounds=[];
  structures.bind(true);
  structures.onSound=(kind,x,y)=>sounds.push({kind,x,y,tick:sim.ticks});
  assert.equal(cutStructureWorkshop(sim),true);
  let mainSize=0, mainWet=0, mainLow=0, mainFirstY=0;
  for(let tick=0;tick<300;tick++){
    sim.step();
    structures.step();
    for(const body of structures.bodies.bodies){
      if(body.n<1000)continue; // The two releases have very different masses.
      if(!mainSize){mainSize=body.n; mainFirstY=body.y;}
      mainLow=Math.max(mainLow,body.y);
      let wet=0;
      for(let j=0;j<body.n;j++){
        const x=Math.floor(body.x+body.cos*body.lx[j]-body.sin*body.ly[j]);
        const y=Math.floor(body.y+body.sin*body.lx[j]+body.cos*body.ly[j]);
        if(x>=36&&x<190&&y>=182&&y<227&&w.mat[y*w.width+x]===WATER)wet++;
      }
      mainWet=Math.max(mainWet,wet);
    }
  }
  assert.ok(mainSize>=1200,'main beam and stone cargo detached together');
  assert.ok(mainFirstY<100 && mainLow>181, 'the main mass physically passed the waterline');
  assert.ok(mainWet>=Math.floor(mainSize*.55),'most of the main body moved into real water');
  assert.ok(sounds.some(e=>e.kind==='splash'&&e.x<190),'main load emitted a left-basin splash');
  assert.ok(sounds.some(e=>e.kind==='splash'&&e.x>215),'secondary masonry still splashes');
  assert.equal(structures.snapshot().reRasterizedBodies,2);
  assert.equal(structures.snapshot().dynamicBodies,0);
  assert.equal(countWater(w),initialWater,'physical settlement preserves the actual water cells');
});
