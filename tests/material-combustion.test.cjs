const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const M = require('../.test-build/core/materials');
function rig(m) {
  const s = new SimulationEngine(40,40), w = s.world;
  w.set(21,21,m);
  return {s,w,i:21*40+21};
}
test('ordinary fuel ignition obeys local air for chemistry, brush, ember, blast and hot cells', () => {
  for (const lane of ['touch','brush','ember','blast','heat']) {
    for (const o of [0,1]) {
      const {s,w,i} = rig(M.OIL);
      s.atmosphere.oxygen.fill(o);
      if (lane === 'touch') s.chemistry.ignite(i);
      if (lane === 'brush') s.brush(21,21,0,M.SPARK);
      if (lane === 'ember') s.particles.touchFuel(i,true,0);
      if (lane === 'blast') s.explosions.ignite(i);
      if (lane === 'heat') { w.temp[i]=300; s.chemistry.cell(21,21); }
      assert.equal(!!(w.flags[i]&M.BURNING),!!o,lane+' '+o);
    }
  }
});
test('soaking prevents ignition even on first water contact; dry self-contained game fuel ignores external air',()=>{
  const {s,w,i} = rig(M.GUNPOWDER);
  s.atmosphere.oxygen.fill(0);
  w.set(20,21,M.WATER);
  s.brush(21,21,0,M.FIRE);
  assert.equal(w.flags[i]&M.BURNING,0);
  for (let t=0;t<6;t++) s.chemistry.cell(21,21);
  assert.ok(w.moisture[i] >= 200);
  w.set(20,21,M.AIR);
  s.explosions.ignite(i);
  assert.equal(w.flags[i]&M.BURNING,0);
  w.temp[i]=100;
  for (let t=0;t<24;t++) s.chemistry.cell(21,21);
  assert.equal(w.moisture[i],0);
  s.brush(21,21,0,M.SPARK);
  assert.ok(w.flags[i]&M.BURNING);
});
test('oxygen-rich wood leaves ash; sustained hot starved wood becomes charcoal; cooled control does not',()=>{
  const {s,w,i} = rig(M.WOOD);
  s.chemistry.ignite(i); w.burn[i]=1;
  s.chemistry.cell(21,21);
  assert.equal(w.mat[i],M.ASH);
  for (const hot of [false,true]) {
    w.set(21,21,M.WOOD);
    s.atmosphere.oxygen.fill(0);
    if (hot) w.temp[i]=360;
    for (let t=0;t<70;t++) s.chemistry.cell(21,21);
    assert.equal(w.mat[i],hot ? M.CHARCOAL : M.WOOD);
  }
});
test('only inert gas packets displace oxygen; oxygen-poor vapor does not flash before ventilation',()=>{
  for (const m of [M.COLD_NITROGEN,M.CARBON_DIOXIDE,M.AIR]) {
    const {s,w} = rig(m);
    for (let t=0;t<10;t++) s.chemistry.cell(21,21);
    assert.equal(s.atmosphere.oxygenAt(21,21),m===M.AIR ? 1 : 15/16);
    for (let y=20;y<24;y++) for (let x=20;x<24;x++) w.set(x,y,m);
    s.chemistry.cell(21,21);
    assert.equal(s.atmosphere.oxygenAt(21,21),m===M.AIR ? 1 : 0);
  }
  const {s}=rig(M.SPARK);
  s.atmosphere.feedVapor(21,21,1,true);
  s.atmosphere.oxygen.fill(0);
  assert.equal(s.atmosphere.vaporFlash(21,21),false);
  s.atmosphere.oxygen.fill(1);
  assert.equal(s.atmosphere.vaporFlash(21,21),true);
});

test('starved charcoal is not an inexhaustible gas source; hot starved oil spends a finite charge',()=>{
  for (const m of [M.OIL,M.CHARCOAL]) {
    const {s,w,i}=rig(m);
    s.atmosphere.oxygen.fill(0); w.temp[i]=400;
    for (let t=0;t<72;t++) {
      s.chemistry.cell(21,21);
      if (m===M.CHARCOAL) assert.equal(s.atmosphere.fuelAt(21,21),0);
    }
    if (m===M.OIL) {
      assert.notEqual(w.mat[i],m);
      s.atmosphere.fuelGas.fill(0);
      for (let t=0;t<12;t++) s.chemistry.cell(21,21);
      assert.equal(s.atmosphere.fuelAt(21,21),0);
    }
  }
});
test('trapped ordinary fuels need a gas face, unlike a self-contained fictional source or disabled air controls',()=>{
  for (const fuel of [M.WOOD,M.OIL]) for (const medium of [M.STONE,M.WATER]) {
    const {s,w,i}=rig(fuel);
    for (const [x,y] of [[20,21],[22,21],[21,20],[21,22]]) w.set(x,y,medium);
    s.chemistry.ignite(i); assert.equal(w.flags[i]&M.BURNING,0);
    w.flags[i]|=M.BURNING; w.temp[i]=350;
    s.chemistry.cell(21,21); assert.equal(w.flags[i]&M.BURNING,0);
    w.set(21,20,M.AIR);
    s.chemistry.ignite(i); assert.ok(w.flags[i]&M.BURNING);
    w.set(21,21,fuel); w.set(21,20,medium);
    s.atmosphere.enabled=false;
    s.chemistry.ignite(i); assert.ok(w.flags[i]&M.BURNING);
    s.atmosphere.enabled=true;w.set(21,21,M.THERMITE);w.temp[i]=700;
    s.chemistry.ignite(i); assert.ok(w.flags[i]&M.BURNING);
  }
});
