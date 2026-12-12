const test = require('node:test');
const assert = require('node:assert/strict');
const { VirtualProbes } = require('../.test-build/ui/VirtualProbes');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { METAL } = require('../.test-build/core/materials');

test('P1–P4 read committed game fields, do not paint and never add rows on a repaint', () => {
  const s = new SimulationEngine(64,48), p = new VirtualProbes(), x=22, y=18;
  s.world.set(x,y,METAL);
  const original = new Uint8Array(s.world.mat);
  for (let n=0;n<4;n++) assert.equal(p.place(x+n,y,s),n+1);
  assert.equal(p.place(60,16,s),null);
  assert.equal(p.place(-1,16,s,1),null);
  assert.equal(p.place(Infinity,16,s,1),null);
  assert.equal(p.place(32,16,s,5),null);
  assert.deepEqual(s.world.mat,original);
  assert.deepEqual(p.positions().map(({id})=>id),[1,2,3,4]);
  assert.equal(p.sample(s),false,'no row at planning tick zero');
  s.step();
  const i = y*s.world.width+x, z=(y>>2)*s.atmosphere.width+(x>>2);
  s.world.temp[i]=83; s.world.tempFraction[i]=0.125;
  s.atmosphere.oxygen[z]=0.25; s.atmosphere.fuelGas[z]=0.5;
  assert.equal(p.sample(s),true);
  const row=p.snapshot()[0].samples[0];
  assert.equal(row.tick,1);
  assert.equal(row.temperature,83.125);
  assert.equal(row.pressure,s.airflow.pressureAt(x,y));
  assert.equal(row.speed,Math.hypot(s.airflow.velocityX(x,y),s.airflow.velocityY(x,y)));
  assert.equal(row.oxygen,25); assert.equal(row.fuel,50);
  assert.equal(row.lux,null,'no ambient stand-in for a missing light readback');
  assert.equal(p.sample(s),false);
  assert.equal(p.snapshot()[0].samples.length,1);
  assert.deepEqual(s.world.mat,original);
  s.atmosphere.enabled=false;
  s.step(); p.sample(s);
  assert.equal(p.snapshot()[0].samples[1].oxygen,null);
});

test('light fills its source tick only; export preserves true zero and empty fields distinctly', () => {
  const s=new SimulationEngine(64,48), p=new VirtualProbes();
  p.place(20,20,s);
  for (let k=0;k<3;k++) { s.step(); p.sample(s); }
  const {generation}=p.positions()[0];
  assert.equal(p.acceptLight(1,generation,2,0,3,62),true);
  assert.equal(p.acceptLight(1,generation,2,99,3,63),false);
  assert.equal(p.acceptLight(1,generation,4,2,3,64),false);
  assert.equal(p.acceptLight(1,generation,1,NaN,3,62),false);
  const rows=p.snapshot()[0].samples;
  assert.equal(rows.length,3);
  assert.equal(rows[0].lux,null); assert.equal(rows[1].lux,0); assert.equal(rows[2].lux,null);
  assert.equal(rows[1].lightSourceFrame,62);
  assert.equal(rows[1].lightAvailableTick,3);
  const csv=p.toCSV().trimEnd().split('\r\n').map(l=>l.split(','));
  assert.deepEqual(csv[0].slice(-3),['illuminance_lux_rel','light_available_tick','light_source_frame']);
  assert.deepEqual(csv[1].slice(-3),['','','']);
  assert.deepEqual(csv[2].slice(-3),['0','3','62']);
  p.place(21,23,s,1);
  assert.equal(p.acceptLight(1,generation,2,24,3,65),false);
  assert.equal(p.snapshot()[0].samples.length,0);
});

test('300-row ring evicts oldest samples; reruns retain positions but invalidate old readbacks', () => {
  const s=new SimulationEngine(32,32), p=new VirtualProbes();
  p.place(10,11,s); p.place(15,16,s);
  const old=p.positions()[1];
  for (let i=0;i<307;i++) { s.step(); p.sample(s); }
  const rows=p.snapshot()[0].samples;
  assert.equal(rows.length,300);
  assert.equal(rows[0].tick,8); assert.equal(rows.at(-1).tick,307);
  assert.equal(p.acceptLight(2,old.generation,7,12,308,90),false);
  rows[0].temperature=-99999;
  assert.notEqual(p.snapshot()[0].samples[0].temperature,-99999);
  p.resetHistory();
  assert.deepEqual(p.positions().map(t=>[t.x,t.y]),[[10,11],[15,16]]);
  assert.notEqual(p.positions()[1].generation,old.generation);
  assert.equal(p.snapshot()[1].samples.length,0);
  s.ticks=1; p.sample(s);
  assert.equal(p.acceptLight(2,old.generation,1,17,1,91),false);
  assert.equal(p.remove(2),true); assert.equal(p.remove(2),false);
  assert.equal(p.place(11,12,s),2);
  p.clear();
  assert.equal(p.count,0);
  assert.equal(p.toCSV().trimEnd().split('\r\n').length,1);
});

test('per-tick export tags capture hot-switched conditions, escape seed cells and distinguish export settings', () => {
  const s=new SimulationEngine(32,32), p=new VirtualProbes();
  let heat=true;
  p.setContextProvider(()=>({preset:12,seed:'=unsafe,"note"',factors:{heat}})); p.place(12,12,s);
  s.step(); p.sample(s); heat=false; s.step(); p.sample(s);
  const lines=p.toCSV({preset:12,seed:'later'}).trimEnd().split('\r\n');
  assert.match(lines[0],/,preset,seed,factors_json,export_preset,export_seed,export_factors_json$/);
  assert.match(lines[1], /"'=unsafe,""note""","\{""heat"":true\}"/);
  assert.match(lines[2], /"'=unsafe,""note""","\{""heat"":false\}"/);
  assert.equal(p.snapshot()[0].samples[0].context.factors,'{"heat":true}');
});
