const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../.test-build/core/materials');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { Player, pixelAABBBlocked } = require('../.test-build/gameplay/Player');
const { Pickups } = require('../.test-build/gameplay/Pickups');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');
const { DungeonLab } = require('../.test-build/gameplay/DungeonLab');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');

const idle = { left: false, right: false, thrust: false };
function residue(w, x, y, width, height) {
  for (let j = y; j < y + height; j++)
    for (let i = x; i < x + width; i++) w.set(i, j, (i + j) % 5 ? M.ASH : M.CHARCOAL);
}

test('QA3 burnt debris cannot support or eject an actor, even after a fresh deposit', () => {
  const sim = new SimulationEngine(), p = new Player(), w = sim.world;
  for (let x = 10; x < 90; x++) w.set(x, 80, M.METAL);
  for (let y = 30; y < 80; y++) w.set(70, y, M.STONE);
  p.reset(20.75, 45);
  residue(w, 14, 40, 56, 40);
  const before = w.mat.slice();
  assert.equal(p.recoverFromTerrain(sim), false);
  assert.equal(p.grounded, false);
  for (let t = 0; t < 32; t++) p.step(sim, idle);
  assert.equal(p.y, 68);
  assert.ok(p.grounded);
  assert.equal(p.x, 20.75);
  for (let t = 0; t < 48; t++) p.step(sim, { ...idle, touchAxis: 1 });
  assert.ok(p.x > 63 && p.x + p.width <= 70);
  assert.deepEqual(w.mat, before, 'no dust deleted, no tunnel cut');
  for (const m of [M.SAND, M.ROCK, M.WOOD, M.METAL, M.STONE]) {
    w.set(60, 72, m);
    assert.ok(pixelAABBBlocked(sim, 60, 72, 1, 1), M.properties[m].symbol);
  }
  w.set(65, 74, M.STONE);
  assert.ok(p.recoverFromTerrain(sim));
  assert.equal(pixelAABBBlocked(sim, p.x, p.y, p.width, p.height), false);
});

test('QA3 a buried payout travels through ash and charcoal, not an intervening wall', () => {
  for (const wall of [false, true]) {
    const sim = new SimulationEngine(), q = new Pickups(), p = new Player();
    p.reset(30, 54);
    residue(sim.world, 36, 48, 24, 24);
    if (wall) for (let y = 42; y < 80; y++) sim.world.set(43, y, M.STONE);
    q.drop(54, 60, 4, false, 2);
    q.vx.fill(0); q.vy.fill(0);
    q.step(sim, p);
    assert.ok(q.x[0] < 54);
    assert.equal(q.gold, 0, 'magnetism, not instant credit');
    for (let t = 0; t < 30; t++) q.step(sim, p);
    assert.equal(q.count, wall ? 4 : 0);
    assert.equal(q.gold, wall ? 0 : 8);
  }
});

test('QA3 a flooded dungeon exit buried in residue remains reachable by analog movement and interact', () => {
  const sim = new SimulationEngine(1600, 960);
  const d = new DungeonLab(sim, new WizardLab(), generateMacroTower);
  d.start('LOOSE-RESIDUE', { large: true, biomeId: 'FLOODED' });
  const e = d.layout.exit, p = d.wizard.player;
  const floor = e.y + e.height;
  p.reset(e.x - p.width, floor - p.height);
  residue(sim.world, e.x, e.y, e.width, e.height);
  assert.equal(d.overExit, false);
  d.wizard.input.touchAxis = 1;
  for (let i = 0; i < 9; i++) d.step();
  assert.ok(p.x >= e.x && p.x + p.width <= e.x + e.width);
  assert.equal(p.y, floor - p.height);
  assert.ok(d.overExit);
  assert.equal(d.run.state, 'playing');
  assert.ok(d.enter());
  assert.equal(d.run.state, 'rest');
});
