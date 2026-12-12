const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const M = require('../.test-build/core/materials');
const { createMacroLayout } = require('../.test-build/gameplay/MacroLayout');
const { stampMacroTower } = require('../.test-build/gameplay/MacroStamp');

test('macro shell rejects actual brush/explosion mutations; secret brick remains destructible', () => {
  const sim = new SimulationEngine();
  const d = stampMacroTower(sim, createMacroLayout('shell-test', 'MINES'), 1, 'MINES', [], false);
  const w = sim.world, b = 500 * w.width + 31;
  assert.equal(w.mat[b], M.OBSIDIAN);
  sim.brush(31, 500, 6, M.AIR);
  sim.explodeFromSpell(33, 500, 25, 1);
  assert.equal(w.mat[b], M.OBSIDIAN);
  const { x, y } = d.secretWall;
  assert.equal(w.mat[y * w.width + x], M.STONE);
  sim.brush(x, y, 1, M.AIR);
  assert.equal(w.mat[y * w.width + x], M.AIR);
  assert.ok(d.chests.some(q => q.x === d.secret.x && q.y === d.secret.y));
});
