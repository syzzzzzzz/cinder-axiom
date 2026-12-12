const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const root = process.env.MININOITA_TEST_BUILD || path.resolve(__dirname, '../.test-build');
const load = key => require(path.join(root, key));
const M = load('core/materials');
const { GameStructures } = load('game/GameStructures');
const { SimulationEngine } = load('core/SimulationEngine');
const { PhysicalVault, VAULT_KINDS } = load('gameplay/PhysicalVault');
const { electromagneticFor } = load('physics/ElectromagneticCoupling');

function fixture(kind) {
  const sim = new SimulationEngine(120, 72), w = sim.world, scene = new GameStructures(sim);
  const gate = new PhysicalVault(12, 12, kind);
  gate.stamp(w);
  scene.bind(true);
  sim.dirty.curr.rect(0, 0, 119, 71);
  const set = (x, y, m) => w.set(x + 12, y + 12, m, true);
  const at = (x, y) => w.mat[(y + 12) * w.width + 12 + x];
  function run(steps, lock = gate) {
    let openings = 0;
    for (let t = 0; t < steps; t++) {
      sim.step();
      scene.step();
      if (lock.step(sim)) openings++;
      assert.equal(lock.step(sim), false, 'same-tick poll must never duplicate a reward');
    }
    return openings;
  }
  return { sim, gate, run, set, at };
}

test('four physical vaults: one finite sample opens the door exactly once; no full-world EM operator', () => {
  const report = {};
  for (const kind of VAULT_KINDS) {
    const { sim, gate, run, at } = fixture(kind);
    assert.equal(gate.supply(sim), true);
    assert.equal(gate.supply(sim), false);
    assert.equal(gate.open, false);
    assert.equal(at(50, 30), M.OBSIDIAN);
    let count = 0;
    while (!gate.open && sim.ticks < 260) count += run(1);
    assert.equal(count, 1, kind);
    assert.equal(run(2), 0);
    for (let x = 48; x < 54; x++) for (let y = 12; y < 32; y++) assert.equal(at(x, y), M.AIR);
    assert.equal(electromagneticFor(sim.world), undefined);
    report[kind] = { openAt: sim.ticks - 2, travel: gate.travel, dose: gate.dose, signedJ: gate.current };
    if (kind === 'MAGNETIC') {
      assert.equal(gate.travel, 7);
      assert.equal(at(25, 37), M.OBSIDIAN);
      assert.equal(at(24, 37), M.AEROGEL);
      assert.equal(at(35, 37), M.AIR);
      for (let j = 36; j < 40; j++) for (let i = 28; i < 32; i++) assert.equal(at(i, j), M.IRON);
    }
    if (kind === 'FUSE') assert.ok(gate.molten && gate.dose > 0);
    if (kind === 'GALVANIC') assert.ok(gate.current < 0 && gate.charge >= .1);
    if (kind === 'THERMAL') assert.ok(gate.current > 0);
  }
  console.log(JSON.stringify(report));
});

test('ordinary blast to the door pays nothing in any room; no timed unlocking', () => {
  for (const kind of VAULT_KINDS) {
    const { sim, run, gate } = fixture(kind);
    sim.explodeFromSpell(60, 27, 6, 1);
    assert.equal(run(200), 0, kind);
    assert.equal(gate.open, false);
  }
});

test('thermal alternatives: committed phase change or severed load path, never ice erasure or an insulated bath', () => {
  const melt = fixture('THERMAL'), cut = fixture('THERMAL'), blocked = fixture('THERMAL');
  melt.sim.thermal.depositEnergy(35, 43, 250);
  assert.equal(melt.run(2), 1);
  cut.sim.explodeFromSpell(21, 49, 5, 2);
  assert.equal(cut.run(3), 1);
  assert.ok(blocked.gate.supply(blocked.sim));
  blocked.set(23, 31, M.AIR);
  for (let y = 33; y <= 42; y++) blocked.set(38, y, M.GLASS);
  assert.equal(blocked.run(100), 0);
});

test('magnetic bolt refuses an obstructed path, a pierced screen, or an electric decoy', () => {
  const blocked = fixture('MAGNETIC'), pierced = fixture('MAGNETIC'), voltage = fixture('MAGNETIC');
  blocked.set(32, 37, M.OBSIDIAN);
  blocked.gate.supply(blocked.sim);
  pierced.set(25, 37, M.AIR);
  pierced.gate.supply(pierced.sim);
  voltage.set(21, 36, M.VOLTAGE_SRC);
  assert.equal(voltage.gate.supply(voltage.sim), false);
  assert.equal(voltage.gate.supplied, false);
  for (const f of [blocked, pierced, voltage]) assert.equal(f.run(150), 0);
  assert.equal(blocked.gate.travel, 2);
  assert.equal(voltage.gate.travel, 0);
});

test('solder melts then loses continuity under Joule heating; DC, severed cold wire and external heat fail', () => {
  const hot = fixture('FUSE'), dc = fixture('FUSE'), cold = fixture('FUSE'), flame = fixture('FUSE');
  hot.set(12, 26, M.VOLTAGE_SRC);
  hot.run(12);
  assert.ok(hot.gate.current > 0 && hot.gate.dose > 0 && !hot.gate.open);
  assert.equal(hot.run(240), 1);
  assert.ok(hot.gate.molten && hot.gate.current === 0);
  dc.gate.setCoilPeriod(0);
  dc.gate.supply(dc.sim);
  for (let j = 32; j < 36; j++) {
    cold.set(23, j, M.AIR);
    flame.sim.thermal.depositEnergy(35, 12 + j, 900);
  }
  for (const f of [dc, cold, flame]) {
    assert.equal(f.run(250), 0);
    assert.equal(f.gate.dose, 0);
  }
});

test('galvanic shrine rejects cut bridge, identical metals, external power and dry contacts', () => {
  const cut = fixture('GALVANIC'), same = fixture('GALVANIC'), powered = fixture('GALVANIC');
  cut.set(22, 43, M.AIR);
  for (let y = 35; y < 43; y++) same.set(15, y, M.COPPER);
  powered.set(15, 35, M.VOLTAGE_SRC);
  for (const f of [cut, same, powered]) f.gate.supply(f.sim);
  for (const f of [cut, same, powered, fixture('GALVANIC')]) {
    assert.equal(f.run(80), 0);
    assert.equal(f.gate.charge, 0);
  }
});

test('vault state survives JSON cold transfer; a rejected restore cannot resupply or alter a live latch', () => {
  for (const kind of VAULT_KINDS) {
    const f = fixture(kind), control = fixture(kind);
    f.gate.supply(f.sim);
    control.gate.supply(control.sim);
    const t = { THERMAL: 4, MAGNETIC: 36, FUSE: 80, GALVANIC: 8 }[kind];
    f.run(t);
    control.run(t);
    const snapshot = JSON.parse(JSON.stringify(f.gate.snapshot()));
    const copy = new PhysicalVault(12, 12, kind);
    copy.restore(snapshot);
    assert.throws(() => copy.restore({ ...snapshot, magnetic: [0] }), RangeError);
    assert.equal(copy.supply(f.sim), false);
    assert.deepEqual(copy.snapshot(), snapshot);
    assert.equal(f.run(150, copy), 1);
    assert.equal(control.run(150), 1);
    assert.deepEqual(f.sim.world.mat, control.sim.world.mat);
    assert.deepEqual(f.sim.world.temp, control.sim.world.temp);
  }
});
