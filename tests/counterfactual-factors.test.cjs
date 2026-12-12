const test = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { seedLabPhysics, setLabPhysics } = require('../.test-build/core/LabPhysics');
const { seedAtmosphereShowcase, pulseAtmosphereShowcase } = require('../.test-build/ui/AtmosphereShowcase');
const M = require('../.test-build/core/materials');

const active = { thermal: true, blastWind: true, atmosphere: true };
const step = (s, n) => { for (let i = 0; i < n; i++) s.step(); };

test('live heat cutoff stops transfer but not a local phase change; re-enable wakes cold neighborhood', () => {
  const a = new SimulationEngine(96,64), b = new SimulationEngine(96,64);
  const x = 30, y = 25, i = y*96+x;
  for (const s of [a,b]) {
    s.world.set(x,y,M.METAL);
    s.world.set(x+1,y,M.METAL);
    s.world.temp[i] = 325;
    s.world.set(x+10,y,M.ICE);
    s.thermal.depositEnergy(x+10,y,600);
    s.dirty.curr.rect(20,15,45,35);
  }
  setLabPhysics(b,{...active,thermal:false});
  step(a,1);
  step(b,1);
  assert.ok(a.world.temp[i+1] > 20);
  assert.equal(b.world.temp[i+1],20);
  assert.notEqual(b.world.mat[i+10],M.ICE);
  setLabPhysics(b,active);
  step(b,1);
  assert.ok(b.world.temp[i+1] > 20);
});

test('blast transmission toggle suppresses Euler forcing, not the physical explosion', () => {
  const launch = (enabled, seed) => {
    const s = new SimulationEngine(96,64);
    setLabPhysics(s,{...active,blastWind:enabled});
    seedLabPhysics(s,seed);
    for (let y=26; y<36; y++) for (let x=28; x<48; x++) s.world.set(x,y,M.STONE);
    s.explodeFromSpell(25,31,9,2);
    return s;
  };
  const on=launch(true,'baseline'), off=launch(false,'baseline'), different=launch(false,'control');
  assert.ok(on.explosions.count>0);
  assert.deepEqual(on.world.mat,off.world.mat);
  assert.equal(on.particles.count,off.particles.count);
  assert.notDeepEqual(off.particles.vx,different.particles.vx);
  step(on,1); step(off,1);
  assert.ok(on.airflow.pulse.some(p=>p>0));
  assert.equal(off.airflow.pulse.some(p=>p!==0),false);
});

test('same 7B seed and vent tick distinguish real backdraft from pressure and disabled controls', () => {
  const trial = (vent, atmosphere) => {
    const sim = new SimulationEngine();
    seedAtmosphereShowcase(sim.world);
    seedLabPhysics(sim,'7B');
    setLabPhysics(sim,{...active,atmosphere});
    sim.dirty.curr.rect(0,0,479,269);
    step(sim,48);
    const initial = [sim.atmosphere.oxygenAt(134,130),sim.atmosphere.fuelAt(134,130)];
    if(vent)pulseAtmosphereShowcase(sim);
    step(sim,16);
    return {initial,flash:sim.atmosphere.lastBackdraft?.tick??null,steam:sim.atmosphere.steam.breaks};
  };
  const vented=trial(true,true), sealed=trial(false,true), disabled=trial(true,false);
  assert.deepEqual(vented.initial,sealed.initial);
  assert.ok(vented.flash > 48 && vented.flash <= 64, 'flash follows the actual vent within the observation window');
  assert.equal(trial(true,true).flash,vented.flash,'the same seeded replay flashes on exactly the same tick');
  assert.equal(sealed.flash,null);
  assert.equal(disabled.flash,null);
  assert.ok(sealed.steam>0);
});
