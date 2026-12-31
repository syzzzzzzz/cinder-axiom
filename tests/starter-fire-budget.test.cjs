const test = require('node:test');
const assert = require('node:assert/strict');
const { sample } = require('../scripts/measure-starter-fire.cjs');
const M = require('../.test-build/core/materials');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { Wands } = require('../.test-build/gameplay/Wands');
const { STOCK } = require('../.test-build/gameplay/StarterCircuits');
const { rigStats } = require('../.test-build/gameplay/ModularWeapons');

test('stock circuit: six distinct ready kits, one blank frame, oil cannot be recharged from time', () => {
  const rigs = Object.values(STOCK);
  assert.equal(new Set(rigs.map(r => r.CHASSIS)).size, 6);
  for (const r of rigs) {
    const w = new Wands(); w.startRigKit(r);
    assert.deepEqual(w.slots.map(s => rigStats(s.rig).ready), [true, false]);
    assert.ok(rigStats(r).stock && /初式/.test(w.slots[0].name));
    assert.ok(rigStats({ ...r, PAYLOAD:'oil' }).stock, 'cartridge swap alone does not upgrade the nozzle');
  }
  const ordinary = sample('reloadOil'), rebuilt = sample('reloadOil', { upgrade:true });
  assert.equal(ordinary.oilReserve, 10);
  assert.equal(ordinary.peakOil, 2);
  assert.equal(rebuilt.oilReserve, 4);
  assert.equal(rebuilt.peakOil, 8);
  const empty = sample('reloadOil', { ticks:720, sustained:true });
  assert.ok(empty.casts > 6, 'kinetic safety shot must still fire when dry');
  assert.equal(empty.oilReserve, 0);
  assert.equal(empty.lostStone, 0);
});

test('one minute of fire on dry masonry: combat input never opens a hole or spawns combustion', () => {
  const r = sample('dry', { ticks:3600, sustained:true });
  assert.ok(r.casts > 50);
  assert.deepEqual([r.blasts, r.lostStone, r.peakBurn, r.peakFlame], [0,0,0,0]);
});

test('actual starter hit lights a local surface, not a room; oxygen, coolant and firebreaks matter', () => {
  const r = sample('wood');
  assert.ok(r.peakBurn > 1 && r.burntColumns >= 3, 'real burning fuel, not just cast particles');
  assert.ok(r.burntColumns < 40 && r.peakFlame < 32, JSON.stringify(r));
  assert.equal(r.lostStone + r.blasts, 0);
  for (const kind of ['wet','starved']) {
    const q = sample(kind);
    assert.equal(q.peakBurn + q.peakFlame, 0, JSON.stringify(q));
  }
  const gap = sample('firebreak', { ticks:360 });
  assert.ok(gap.rightmost < 67, JSON.stringify(gap));
});

function furnace(mode) {
  const sim = new SimulationEngine(80,48), w = sim.world, air = sim.atmosphere;
  for (let y=0;y<48;y++) for (let x=0;x<80;x++) {
    if (y<28 && y>=8 && x>=20 && x<60) continue;
    if (mode === 'vent' && x>=32 && x<48 && y<8) continue;
    w.set(x,y,M.STONE);
  }
  for (let x=22;x<58;x++) for (const y of [26,27]) w.set(x,y,mode === 'inert' ? M.STONE : M.OIL);
  if (mode === 'starved') air.oxygen.fill(0);
  sim.dirty.curr.rect(0,0,79,47);
  let peakBurn = 0, peakFlame = 0;
  for (let t=0;t<120;t++) {
    if (t===3) for (let x=22;x<58;x++) sim.thermal.depositEnergy(x,26,900);
    sim.step();
    let burning = 0, flame = 0;
    for (let i=0;i<w.size;i++) {
      if (w.flags[i]&M.BURNING) burning++;
      if (w.mat[i]===M.FIRE) flame++;
    }
    peakBurn = Math.max(peakBurn,burning); peakFlame = Math.max(peakFlame,flame);
  }
  return { peakBurn, peakFlame, pressure:air.steam.peak };
}

test('real fuel, finite heat and chamber geometry: ventilation sustains fire; confinement raises pressure', () => {
  const sealed = furnace('sealed'), vent = furnace('vent');
  assert.ok(sealed.peakBurn >= 18 && sealed.peakFlame >= 12 && sealed.pressure > .015, JSON.stringify(sealed));
  assert.ok(vent.peakBurn >= 20 && vent.peakFlame > sealed.peakFlame);
  assert.equal(vent.pressure, 0);
  for (const mode of ['starved','inert'])
    assert.deepEqual(furnace(mode), { peakBurn:0, peakFlame:0, pressure:0 });
});

test('cold restore conserves the starter reserve and both oil droplets already in flight', () => {
  const sim = new SimulationEngine(160,64), before = new Wands();
  before.startRigKit(STOCK.cinder); // twin stock nozzles each pay for a separate packet
  before.step(sim,12,25,140,25,true,[]);
  const snapshot = before.exportRuntime();
  assert.equal(snapshot.moving.length, 2);
  assert.deepEqual(snapshot.moving.map(s => s.aliquot), [2,2]);
  assert.equal(snapshot.slots[0].oilReserve, 8);
  const resumed = new Wands(); resumed.importRuntime(snapshot, [], sim);
  assert.deepEqual(resumed.exportRuntime(), snapshot);
  const forged = structuredClone(snapshot);
  forged.slots[0].oilReserve = 24; forged.slots[0].aliquot = 12;
  assert.throws(() => resumed.importRuntime(forged, [], sim), /Invalid wand runtime/);
  assert.deepEqual(resumed.exportRuntime(), snapshot, 'reject before changing the live rig');
  const legacy = structuredClone(snapshot); delete legacy.slots[0].oilReserve;
  resumed.importRuntime(legacy,[],sim);
  assert.equal(resumed.slots[0].oilReserve ?? 0, 0, 'old snapshots never mint a fresh factory fill');
});
