const { test } = require('node:test');
const a = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { LabProbes } = require('../.test-build/lab/LabProbes');

const fresh = () => new SimulationEngine(24, 24);
function observe(s, x = 0, y = 0, right = 23, bottom = 23) {
  const probe = new LabProbes();
  a.ok(probe.placeRegion(1, right, bottom, x, y, s));
  probe.beginMassLedger(1);
  return probe;
}
function thermal(s) {
  s.dirty.curr.rect(0, 0, 23, 23);
  s.thermal.step();
}
function closed(probe, expected) {
  const r = probe.massBalance();
  a.equal(r.initial, expected);
  a.equal(r.current, expected);
  a.equal(r.closed, true);
  a.equal(r.reactionDelta, 0);
  a.equal(r.unexplained, 0);
  a.equal(r.waterPixelError, 0);
  return r;
}

test('14.1 thermal: frozen and vaporised packets close independently at every plateau exit', () => {
  const s = fresh(), w = s.world;
  w.set(10, 10, M.WATER);
  const p = observe(s);
  for (const [before, t, after] of [
    [M.WATER, -5, M.ICE], [M.ICE, 32, M.WATER], [M.WATER, 135, M.STEAM], [M.STEAM, 70, M.WATER],
  ]) {
    a.equal(w.mat[250], before);
    // A maintained cold plate removes the vapor's full latent energy, not just its sensible heat.
    for (let step = 0; step < 45 && w.mat[250] === before; step++) {
      w.temp[250] = t;
      thermal(s);
      closed(p, 6);
    }
    a.equal(w.mat[250], after);
    const r = closed(p, 6);
    a.ok(r.conversions.some(c => c.from === before && c.to === after && c.count === 1));
  }
});

test('14.1 chemistry: weighted hydration and neutralisation, including a boiling bath', () => {
  const s = fresh(), w = s.world;
  w.set(9, 10, M.QUICKLIME);
  w.set(10, 10, M.WATER);
  w.set(10, 9, M.WATER);
  const p = observe(s);
  s.chemistry.cell(9, 10);
  const r = closed(p, 18 + 6 + 6);
  a.equal(r.channels.find(c => c.id === M.ALKALI).made, 2);
  thermal(s);
  a.equal(w.mat[226], M.STEAM);
  closed(p, 30);

  const t = fresh();
  t.world.set(8, 9, M.ACID);
  t.world.set(9, 9, M.ALKALI);
  const q = observe(t);
  t.chemistry.cell(8, 9);
  const brine = closed(q, 10 + 12).channels.find(c => c.id === M.SALTWATER);
  a.equal(brine.made, 2);
  a.equal(brine.weight, 11);
});

test('14.1 open steam escape: audit the outbound packet, not an inferred loss', () => {
  const s = fresh(), w = s.world;
  w.set(10, 11, M.STEAM);
  w.temp[274] = 160;
  s.dirty.paint(10, 11);
  const p = observe(s, 0, 11);
  for (let k = 0; k < 8 && !p.massBalance().outflow; k++) s.step();
  const r = p.massBalance();
  a.equal(r.closed, false);
  a.equal(r.balanced, true);
  a.equal(r.outflow, 6);
  a.equal(r.inflow, 0);
  a.equal(r.current, 0);
  a.equal(r.residual, 0);
  a.equal(r.channels.find(c => c.id === M.STEAM).outgoing, 1);
});

test('14.1 opposing exchanges count both ways, detach with region, coexist with flux line', () => {
  const s = fresh(), w = s.world;
  w.set(10, 10, M.WATER);
  w.set(11, 10, M.ALKALI);
  const p = observe(s, 11, 10, 11, 10);
  p.placeLine(1, 10, 0, 10, 20, s);
  w.swap(250, 251);
  p.removeProbe('line', 1);
  const r = p.massBalance();
  a.equal(r.inflow, 6);
  a.equal(r.outflow, 12);
  a.equal(r.current, 6);
  a.equal(r.balanced, true);
  a.equal(r.closed, false);
  p.removeProbe('region', 1);
  a.equal(w.traceSwap, undefined);
  a.throws(() => p.massBalance(), /no active/);
});

test('14.1 negative controls: deletion, broken reaction and equal-weight paint cannot self-balance', () => {
  const s = fresh(), w = s.world;
  w.set(10, 10, M.WATER);
  const p = observe(s);
  w.set(10, 10, M.AIR);
  const missing = p.massBalance();
  a.equal(missing.balanced, false);
  a.equal(missing.outflow, 0);
  a.equal(missing.residual, -6);
  w.set(10, 10, M.ICE);
  a.equal(p.massBalance().residual, 0);
  a.equal(p.massBalance().balanced, false);
  w.set(10, 10, M.WATER);
  w.reactAt(10, 10, M.ALKALI);
  const broken = p.massBalance();
  a.equal(broken.reactionDelta, 6);
  a.equal(broken.residual, 6);
  a.equal(broken.closed, false);
});

test('14.1 an unmodelled conversion with unchanged pixel count is never certified', () => {
  const s = fresh(), w = s.world;
  w.set(10, 10, M.WATER);
  const p = observe(s);
  w.reactAt(10, 10, M.WOOD);
  const r = p.massBalance();
  a.equal(r.residual, 0);
  a.equal(r.conversions[0].modelled, false);
  a.equal(r.balanced, false);
});
