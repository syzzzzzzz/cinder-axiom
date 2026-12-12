const test=require('node:test'), assert=require('node:assert/strict');
const {SimulationEngine}=require('../.test-build/core/SimulationEngine');
const {W,ELECTRIC,WATER,STONE,SPARK}=require('../.test-build/core/materials');
test('circuit fixture: grounded shelf, no isolated stone post, and wet contact after settling',()=>{
 for(const delay of [0,180]){
  const s=new SimulationEngine();s.lab(3);const w=s.world;
  for(let t=0;t<delay;t++)s.step();
  s.brush(100,167,2,SPARK);let fired=0,wet=false;
  for(let t=0;t<360;t++){
   s.step(); fired+=s.frameEvents.explosionCount;
   if(!wet)for(let y=174;y<208;y++)for(let x=260;x<300;x++){
    const i=y*W+x;if(w.mat[i]===WATER&&(w.flags[i]&ELECTRIC))wet=true;
   }
  }
  assert.ok(wet&&fired>0,'pulse must traverse the water even after the pool settles');
  for(let x=285;x<353;x++)for(let y=150;y<191;y++)
   assert.notEqual(w.mat[y*W+x],STONE,'no stone posts protrude from the waterline');
  for(let x=303;x<356;x++)for(let y=191;y<208;y++)
   assert.equal(w.mat[y*W+x],STONE,'shelf is anchored to the continuous floor');
 }
});

test('wand arc needs a continuous conductive path, not proximity across a dielectric', () => {
  const M = require('../.test-build/core/materials');
  const { conductiveArc } = require('../.test-build/gameplay/ConductiveArc');
  const s = new SimulationEngine(16, 12), w = s.world, y = 5;
  const strike = x => conductiveArc(s, x, y, 20, [], undefined, () => {}, () => {});
  const charged = x => !!(w.flags[y * w.width + x] & M.ELECTRIC);
  for (const [gap, expected] of [
    [M.GLASS, false], [M.WOOD, false], [M.OIL, false], [M.WATER, true], [M.METAL, true], [M.ACID, true],
  ]) {
    w.clear();
    for (let x = 3; x <= 8; x++) w.set(x, y, x === 5 ? gap : M.WATER);
    strike(3);
    assert.equal(charged(3), true, 'input water must energize');
    assert.equal(charged(8), expected, M.properties[gap].symbol);
    if (!expected) {
      w.flags.fill(0);
      strike(5);
      assert.ok(!charged(4) && !charged(6), 'a strike onto an insulator cannot seed either side');
    }
  }
});
