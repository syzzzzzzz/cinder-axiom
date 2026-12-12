const assert = require('node:assert/strict');
const { test } = require('node:test');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { DETACHED } = require('../.test-build/core/Acid');
const { setElectromagnetism } = require('../.test-build/physics/ElectromagneticCoupling');
const M = require('../.test-build/core/materials');

test('iron body and loose grain respond across a solid nonmagnetic wall; no source means no pull', () => {
  function measure(on) {
    const sim = new SimulationEngine(64, 40), w = sim.world, em = setElectromagnetism(w, true);
    const scene = new GameStructures(sim);
    scene.bind(true);
    for (let y = 0; y < w.height; y++) w.set(27, y, M.STONE);
    if (on) for (let y = 14; y < 24; y++) for (let x = 17; x < 23; x++) {
      w.set(x, y, M.MAGNET);
      em.magnetic.setPolarization(x, y, 3, 0, 0);
    }
    const ids = [];
    for (let y = 17; y <= 20; y++) for (let x = 32; x < 38; x++) {
      w.set(x, y, M.METAL);
      ids.push(y * w.width + x);
    }
    assert.ok(scene.bodies.extract(ids) > 0);
    w.set(34, 13, M.METAL);
    w.flags[13 * w.width + 34] |= DETACHED;
    for (let i = 0; i < 10; i++) { sim.ticks++; em.stepFields(sim); }
    const grain = w.mat.indexOf(M.METAL) % w.width;
    assert.equal(w.mat[13 * w.width + 27], M.STONE);
    return { grain, bodyVx: scene.bodies.bodies[0].vx };
  }
  const on = measure(true), off = measure(false);
  assert.ok(on.bodyVx < -.2);
  assert.ok(on.grain >= 28 && on.grain < off.grain);
  assert.deepEqual(off, { grain: 34, bodyVx: 0 });
  console.log({ magnetAcrossWall: { on, off } });
});

test('moving polarized body falls slower through copper than glass, with heat and work in copper', () => {
  const measure = material => {
    const s = new SimulationEngine(64, 170), w = s.world, scene = new GameStructures(s);
    const em = setElectromagnetism(w, true);
    scene.bind(true);
    for (let y = 0; y < 168; y++) for (let x = 16; x < 48; x++) {
      if (x < 24 || x >= 40) w.set(x, y, material);
    }
    const ids = [];
    for (let y = 8; y < 12; y++) for (let x = 29; x < 35; x++) {
      w.set(x, y, M.MAGNET);
      ids.push(y * w.width + x);
    }
    const id = scene.bodies.extract(ids);
    assert.ok(id > 0);
    em.setBodyPolarization(id, 0, 0, 2);
    const b = scene.bodies.bodies[0];
    let q = 0, mean = 0, peak = 20, brakeWork = 0;
    s.dirty.curr.rect(0, 0, 63, 169);
    for (let i = 0; i < 32; i++) {
      s.step();
      q += em.magnetic.totalHeat;
      brakeWork += em.magnetic.eddyWork;
      scene.step();
      if (i >= 19) mean += b.vy / 13;
    }
    for (let y = 0; y < 168; y++) for (let x = 16; x < 24; x++) peak = Math.max(peak, w.temp[y * 64 + x]);
    return { mean, q, peak, brakeWork };
  };
  const copper = measure(M.COPPER), glass = measure(M.GLASS);
  assert.ok(copper.mean > 0 && copper.mean < glass.mean * .65);
  assert.ok(copper.q > 20 && copper.peak > glass.peak && copper.brakeWork > 0);
  assert.equal(glass.q, 0);
  assert.equal(glass.brakeWork, 0);
  console.log({ inductionBrake: { copper, glass } });
});

test('AC flux heats iron and boils water across an aerogel barrier; DC stays cold', () => {
  function measure(period) {
    const s = new SimulationEngine(44, 40), w = s.world, em = setElectromagnetism(w, true);
    em.magnetic.coilPeriod = period;
    em.magnetic.coilAmplitude = 24;
    for (let x = 3; x < 41; x++) for (let y = 26; y < 29; y++) w.set(x, y, M.AEROGEL);
    for (let x = 12; x < 32; x++) {
      for (let y = 29; y < 34; y++) w.set(x, y, M.AC_COIL);
      for (let y = 20; y < 26; y++) w.set(x, y, M.METAL);
      w.set(x, 19, M.WATER);
    }
    for (let y = 14; y < 26; y++) { w.set(11, y, M.AEROGEL); w.set(32, y, M.AEROGEL); }
    s.dirty.curr.rect(0, 0, 43, 39);
    let boil = null, metal = 20, peakFluxRate = 0, heat = 0;
    for (let t = 1; t <= 230; t++) {
      s.step();
      heat += em.magnetic.totalHeat;
      const flux = em.magnetic.flux({ x0: 12, y0: 20, x1: 31, y1: 25 });
      peakFluxRate = Math.max(peakFluxRate, Math.abs(flux.rate));
      for (let i = 0; i < w.size; i++) {
        if (w.mat[i] === M.STEAM && boil === null) boil = t;
        if (w.mat[i] === M.METAL) metal = Math.max(metal, w.temp[i]);
      }
    }
    assert.equal(w.mat[27 * 44 + 20], M.AEROGEL);
    return { boil, metal, peakFluxRate, heat };
  }
  const ac = measure(4), dc = measure(0);
  assert.ok(ac.boil && ac.metal > 200 && ac.heat > 0 && ac.peakFluxRate > 0);
  assert.deepEqual(dc, { boil: null, metal: 20, peakFluxRate: 0, heat: 0 });
  console.log({ acrossAerogel: { ac, dc } });
});
