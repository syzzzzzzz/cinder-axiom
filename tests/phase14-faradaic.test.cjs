const assert = require('node:assert/strict');
const { test } = require('node:test');
const { cell, galvanicCell } = require('../scripts/phase14-electrolysis-fixture.cjs');
const M = require('../.test-build/core/materials');
const { loadCheckpoint, saveCheckpoint } = require('../.test-build/game/SimulationCheckpoint');
const { faradaicFor } = require('../.test-build/physics/FaradaicChemistry');
const { electromagneticFor } = require('../.test-build/physics/ElectromagneticCoupling');

test('paired dissolved-water charge produces gas at the cathode, enriched anode air, and real flash', () => {
  const high = cell(80), low = cell(1), brine = cell(16, M.BRINE);
  let first = 0, shallow = 99, minBirth = 99, burned = 0;
  high.w.traceConversion = (i, a, b) => {
    if (b === M.HYDROGEN) minBirth = Math.min(minBirth, Math.floor(i / high.w.width));
    if (a === M.HYDROGEN && b === M.STEAM) burned++;
  };
  for (let tick = 1; tick <= 80; tick++) {
    high.sim.step();
    low.sim.step();
    brine.sim.step();
    for (let i = 0; i < high.w.size; i++) if (high.w.mat[i] === M.HYDROGEN) {
      if (!first) first = tick;
      shallow = Math.min(shallow, Math.floor(i / high.w.width));
    }
  }
  assert.ok(first > 0 && first < 30);
  assert.ok(shallow < minBirth, 'released gas actually rose beyond the original contact');
  for (const positive of [high, brine]) {
    const q = positive.faradaic;
    assert.ok(q.hydrogenParcels > 0 && q.oxygenRetained > 0);
    assert.equal(2 * q.hydrogenParcels + q.oxygenQuanta, 18 * q.waterParcels);
    assert.ok(q.alkalinityAt(24, 15) > 0 || q.alkalinityAt(24, 18) > 0);
    assert.ok(q.chargeAt(5, 15) > 0 || q.spentCharge > 0);
  }
  assert.equal(low.faradaic.hydrogenParcels, 0);
  assert.equal(low.faradaic.oxygenQuanta, 0);
  const spark = high.w.mat.findIndex((m, i) => i >= high.w.width && m === M.HYDROGEN &&
    high.w.mat[i - high.w.width] === M.AIR);
  assert.ok(spark >= high.w.width);
  high.w.set(spark % high.w.width, Math.floor(spark / high.w.width) - 1, M.SPARK, true);
  high.sim.dirty.touch(spark % high.w.width, Math.floor(spark / high.w.width) - 1);
  for (let n = 0; n < 8; n++) high.sim.step();
  assert.ok(burned > 0, 'spark converts actual H₂ into combustion steam');
  console.log({ electrolysis: { first, shallow, minBirth, burned, water: high.faradaic.waterParcels,
    brine: brine.faradaic.waterParcels, oxygenRetained: high.faradaic.oxygenRetained, low: 0 } });
});

test('no-source copper–iron loop has nonzero current, microheat and Faradaic anode loss; controls zero', () => {
  function measure(material, cut) {
    const { sim, em, faradaic } = galvanicCell(material, cut);
    let peak = 0, heat = 0;
    for (let n = 0; n < 400; n++) {
      sim.step();
      peak = Math.max(peak, Math.abs(em.electric.currentX(10, 5)));
      heat = Math.max(heat, em.electric.heatAt(10, 5));
    }
    return { peak, heat, dissolved: faradaic.dissolvedParcels, q: faradaic.spentCharge };
  }
  const on = measure(M.IRON, false), cut = measure(M.IRON, true), same = measure(M.COPPER, false);
  assert.ok(on.peak > .001 && on.heat > 0 && on.dissolved > 0);
  assert.deepEqual(cut, { peak: 0, heat: 0, dissolved: 0, q: 0 });
  assert.deepEqual(same, cut);
  console.log({ galvanic: { on, cut, same } });
});

test('Faraday remainder and AC induction survive a checksummed cold restore', async () => {
  const a = cell(80, M.WATER, true);
  for (let i = 0; i < 17; i++) a.sim.step();
  const packet = await saveCheckpoint(a.sim, a.structures);
  const b = await loadCheckpoint(packet);
  assert.deepEqual(await saveCheckpoint(b.sim, b.structures), packet);
  assert.equal(faradaicFor(b.sim.world).faces.size, a.faradaic.faces.size);
  assert.ok(electromagneticFor(b.sim.world).magnetic.totalHeat > 0);
  for (let i = 0; i < 21; i++) { a.sim.step(); b.sim.step(); }
  assert.deepEqual(await saveCheckpoint(a.sim, a.structures), await saveCheckpoint(b.sim, b.structures));
});
