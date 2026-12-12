const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { GridWorld } = require('../.test-build/core/GridWorld');
const { DirtyChunkManager } = require('../.test-build/core/DirtyChunkManager');
const { Chemistry } = require('../.test-build/core/Chemistry');
const { ThermalEngine } = require('../.test-build/core/ThermalEngine');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');

function build(w, h) {
  const world = new GridWorld(w, h);
  const dirty = new DirtyChunkManager(w, h);
  const engine = new ThermalEngine(world, dirty, new Chemistry(world, dirty, () => false));
  dirty.curr.rect(0, 0, w - 1, h - 1);
  return { world, dirty, engine };
}

test('insulated heterogeneous grid conserves sensible heat and respects the maximum principle for 1000 steps', () => {
  const { world: w, dirty, engine } = build(35, 19);
  let initial = 0;
  function energy() {
    let sum = 0;
    for (let i = 0; i < w.size; i++) {
      const value = w.temp[i] + w.tempFraction[i];
      assert.ok(Number.isFinite(value) && value >= -499.001 && value <= 1100.001);
      sum += value * M.heatCapacity[w.mat[i]];
    }
    return sum;
  }
  for (let y = 0; y < w.height; y++)
    for (let x = 0; x < w.width; x++) {
      const i = y * w.width + x;
      w.set(x, y, x % 3 === 0 ? M.GLASS : M.METAL);
      w.temp[i] = (x + y) & 1 ? -499 : 1100;
    }
  initial = energy();
  for (let n = 0; n < 1000; n++) {
    engine.step();
    assert.ok(Math.abs(energy() - initial) < 0.1, 'pair flux must conserve energy');
    dirty.advance();
  }
  assert.ok(w.temp[0] > -499 && w.temp[1] < 1100);
});

test('10px continuous metal partition conducts heat to cold powder; no flame exists before ignition', () => {
  const s = new SimulationEngine(42, 12);
  const w = s.world,
    width = w.width;
  for (let y = 0; y < w.height; y++)
    for (let x = 0; x < width; x++) {
      w.set(x, y, x < 20 ? M.LAVA : x < 30 ? M.METAL : M.GUNPOWDER);
    }
  s.dirty.curr.rect(0, 0, w.width - 1, w.height - 1);
  let ignitionTick = 0,
    detonationTick = 0;
  const originalIgnite = s.chemistry.ignite.bind(s.chemistry);
  s.chemistry.ignite = (i) => {
    if (!ignitionTick && w.mat[i] === M.GUNPOWDER) {
      ignitionTick = s.ticks;
      assert.equal(i % width, 30, 'the first ignition is on the far face of the partition');
      assert.ok(w.temp[i] >= M.autoIgnitionTemp[M.GUNPOWDER]);
      for (let off = 1; off <= 10; off++) assert.equal(w.mat[i - off], M.METAL);
      assert.ok(w.temp[i - 1] > w.temp[i] && w.temp[i - 10] > w.temp[i - 1]);
    }
    originalIgnite(i);
  };
  for (let n = 1; n <= 450; n++) {
    if (!ignitionTick) assert.equal(w.mat.includes(M.FIRE), false);
    s.step();
    if (s.frameEvents.explosionCount) {
      detonationTick = n;
      break;
    }
  }
  assert.ok(ignitionTick > 10);
  assert.ok(detonationTick >= ignitionTick && detonationTick <= ignitionTick + 3);
});

test('latent heat accounts for a partial plateau; external warming can reverse it without changing phase', () => {
  const { world: w, dirty, engine } = build(1, 1);
  w.set(0, 0, M.LAVA);
  w.temp[0] = 1090;
  engine.step();
  assert.equal(w.temp[0], 1100);
  assert.equal(w.phaseHeat[0], -50);
  assert.equal(w.mat[0], M.LAVA);
  w.temp[0] += 12;
  engine.step();
  assert.equal(w.phaseHeat[0], 0);
  assert.equal(w.temp[0], 1102);
  for (let n = 0; n < 8 && w.mat[0] === M.LAVA; n++) {
    w.temp[0] = 600;
    engine.step();
  }
  assert.equal(w.mat[0], M.STONE);
  assert.ok(w.temp[0] > 600, 'solidification returns latent heat');
  for (let n = 0; n < 8 && w.mat[0] === M.STONE; n++) {
    w.temp[0] = 2300;
    engine.step();
  }
  assert.equal(w.mat[0], M.LAVA);
  assert.ok(w.temp[0] < 2300, 'melting consumes latent heat');
  dirty.advance();
});

test('field-driven water, steam, ice and glass transitions do not require contact emitters', () => {
  const cases = [
    [M.WATER, 140, M.STEAM],
    [M.STEAM, 0, M.WATER],
    [M.WATER, -4, M.ICE],
    [M.ICE, 20, M.WATER],
    [M.SAND, 1500, M.MOLTEN_GLASS],
  ];
  for (const [material, initial, expected] of cases) {
    const { world: w, engine } = build(1, 1);
    w.set(0, 0, material);
    for (let n = 0; n < 50 && w.mat[0] === material; n++) {
      w.temp[0] = initial;
      engine.step();
    }
    assert.equal(w.mat[0], expected);
    assert.equal(engine.phaseChanges[material], 1);
  }
});

test('small edits wake the one-cell seam halo but never solve outside the active world window', () => {
  const { world: w, dirty, engine } = build(64, 2);
  for (let x = 0; x < 64; x++) w.set(x, 0, M.METAL);
  w.temp[15] = w.temp[46] = 100;
  dirty.curr.clear();
  dirty.curr.rect(15, 0, 15, 0);
  dirty.curr.rect(46, 0, 46, 0);
  engine.step(0, 0, 30, 1);
  assert.ok(w.temp[16] > 20 && w.temp[14] > 20);
  assert.equal(w.temp[45], 20);
  assert.equal(w.temp[46], 100);
});

test('a 10px sealed metal partition melts a cold-side ice sample and boils a water sample', () => {
  for (const [sample, result] of [[M.ICE, M.WATER], [M.WATER, M.STEAM]]) {
    const sim = new SimulationEngine(31, 8);
    const w = sim.world;
    for (let y = 0; y < w.height; y++) {
      for (let x = 0; x < w.width; x++) {
        w.set(x, y, x < 20 ? M.LAVA : x < 30 ? M.METAL : sample);
        if (x >= 20 && x < 30) w.temp[y * w.width + x] = 0;
      }
    }
    sim.dirty.curr.rect(0, 0, 30, 7);
    let crossed = false;
    for (let n = 0; n < 450 && !crossed; n++) {
      sim.step();
      for (let y = 0; y < w.height; y++) {
        const row = y * w.width;
        assert.equal(w.mat[row + 29], M.METAL);
        crossed ||= w.mat[row + 30] === result;
      }
    }
    assert.ok(crossed);
  }
});

test('glass and iron pay latent heat in both directions; hysteresis prevents threshold flicker', () => {
  for (const [initial, liquid, solid] of [[M.SAND, M.MOLTEN_GLASS, M.GLASS], [M.METAL, M.MOLTEN_METAL, M.METAL]]) {
    const {world:w, engine} = build(1, 1);
    w.set(0, 0, initial);
    const up = M.meltPoint[initial], down = M.freezePoint[liquid], lag = M.latentFusion[initial];
    w.temp[0] = up;
    engine.depositEnergy(0, 0, 0.5*lag);
    engine.step();
    assert.equal(w.mat[0], initial);
    assert.equal(w.temp[0], up);
    assert.ok(Math.abs(w.phaseHeat[0] - 0.5*lag) < 1e-4);
    engine.depositEnergy(0, 0, 0.5*lag+2*M.heatCapacity[liquid]);
    engine.step();
    assert.equal(w.mat[0], liquid);
    assert.ok(Math.abs(w.temp[0]+w.tempFraction[0]-up-2) < 1e-4);
    assert.equal(w.phaseHeat[0], 0);
    w.temp[0] = Math.round((up+down)/2);
    for (let k=0;k<12;k++) engine.step();
    assert.equal(w.mat[0], liquid);
    const cold = down - (M.latentFusion[liquid]+3*M.heatCapacity[solid]) / M.heatCapacity[liquid];
    w.temp[0] = Math.round(cold); w.tempFraction[0] = cold-w.temp[0];
    engine.step();
    assert.equal(w.mat[0], solid);
    assert.ok(Math.abs(w.temp[0]+w.tempFraction[0]-down+3) < 1e-4);
  }
});

test('coolant absorbs its vaporization budget, becomes nitrogen, and warms only through balanced flux', () => {
  const {world:w, engine} = build(2, 1);
  w.set(0, 0, M.CRYO_GEL); w.set(1, 0, M.AIR);
  const p = M.properties[M.CRYO_GEL];
  engine.setDiffusionEnabled(false);
  w.temp[0] = p.boilTemp;
  engine.depositEnergy(0, 0, 0.75*p.latentVaporization);
  engine.step();
  assert.equal(w.mat[0], M.CRYO_GEL);
  engine.depositEnergy(0, 0, 0.25*p.latentVaporization+1);
  engine.step();
  assert.equal(w.mat[0], M.COLD_NITROGEN);
  assert.ok(w.temp[0] < 0);
  const energy = () => (w.temp[0]+w.tempFraction[0])*M.heatCapacity[w.mat[0]]
    + (w.temp[1]+w.tempFraction[1])*M.heatCapacity[w.mat[1]];
  const previous = w.temp[0], initial = energy();
  engine.setDiffusionEnabled(true);
  for (let k=0;k<50;k++) engine.step();
  assert.ok(w.temp[0] > previous);
  assert.ok(Math.abs(initial-energy()) < 1e-4);
});
