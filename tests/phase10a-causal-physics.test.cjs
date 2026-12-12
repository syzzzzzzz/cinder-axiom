const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { bindDiscoveries } = require('../.test-build/progression/DiscoverySignals');
function lab(width=80,height=40) {
  const s = new SimulationEngine(width,height), w = s.world, ids = new Set();
  bindDiscoveries(w,id=>ids.add(id));
  return {s,w,ids};
}
test('T01 requires conducted energy across six contiguous metal cells rather than hot endpoints',()=>{
  for (const thickness of [5,6]) {
    const {s,w,ids} = lab();
    for(let y=0;y<40;y++) for(let x=24;x<24+thickness;x++) w.set(x,y,M.METAL);
    for(let t=0;t<100;t++) {
      for(let y=0;y<40;y++) w.temp[y*80+23]=1500;
      s.dirty.curr.rect(20,0,35,39);s.step();
    }
    assert.equal(ids.has('T01'),thickness===6);
  }
});
test('F05 observes a real downstream ignition after blast-wind transport, not a ballistic hit',()=>{
  for(const wind of [false,true]){
    const {s,w,ids}=lab(144,80);
    for(let y=0;y<80;y++) w.set(80,y,M.WOOD);
    s.explosions.transferWind=wind;
    for(let j=0;j<4;j++)s.particles.spark(15,42+j,0,0,110);
    for(let t=0;t<80;t++){
      if(t<48 && t%7===0)s.explosions.triggerExplosion(9+t,42,30,3);
      s.step();
    }
    assert.equal(ids.has('F05'),wind);
  }
});
test('T10 requires opposite extrema at the same location within 120 simulation ticks',()=>{
  for(const gap of [100,122]){
    const {s,w,ids}=lab();s.thermal.setDiffusionEnabled(false);
    w.set(20,20,M.METAL); w.set(21,20,M.METAL);
    const i=20*80+20;w.temp[i]=400;w.temp[i+1]=-80;
    s.dirty.curr.rect(18,18,24,22);s.step();
    assert.ok(!ids.has('T10'),'adjacent extremes are not a thermal swing');
    w.temp[i]=20;
    for(let t=0;t<gap;t++){s.dirty.curr.rect(18,18,24,22);s.step();}
    w.temp[i]=-80;s.dirty.curr.rect(18,18,24,22);s.step();
    assert.equal(ids.has('T10'),gap===100);
  }
});
test('F10 waits for three seconds of actual spraying and wind from a broken valve',()=>{
  const {Contraptions} = require('../.test-build/gameplay/Contraptions');
  const {s,ids}=lab(144,128);
  const c=new Contraptions(s,[{kind:'V',x:72,y:55,dirX:1,fluidType:'OIL'}],'MINES');
  c.damageAt(72,55,3,25);
  for(let i=0;i<179;i++){c.step([]);s.step();}
  assert.ok(!ids.has('F10'));
  c.step([]);s.step();assert.ok(ids.has('F10'));
});
test('T02 distinguishes heat entering a fuel pixel from a directly heated pixel',()=>{
  for(const conduction of [false,true]){
    const {s,w,ids}=lab();
    const x=36,y=15,i=y*w.width+x;
    w.set(x,y,M.GUNPOWDER);w.set(x+1,y,M.METAL);w.temp[i+1]=1200;
    w.temp[i]=conduction?M.autoIgnitionTemp[M.GUNPOWDER]-1:M.autoIgnitionTemp[M.GUNPOWDER]+1;
    s.dirty.curr.rect(x-1,y-1,x+2,y+1);s.step();
    assert.equal(ids.has('T02'),conduction);
  }
});
