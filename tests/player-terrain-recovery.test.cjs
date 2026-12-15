const test = require('node:test');
const assert = require('node:assert/strict');
const { AIR, ROCK, STONE, WATER, WOOD } = require('../.test-build/core/materials');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { Player, pixelAABBBlocked, registerOneWayPlatforms } = require('../.test-build/gameplay/Player');
const { WizardLab } = require('../.test-build/gameplay/WizardLab');

const idle = { left: false, right: false, thrust: false };
const right = { ...idle, right: true };
function scene(w = 100, h = 100) {
  const sim = new SimulationEngine();
  sim.resize(w, h);
  const player = new Player();
  return { sim, player, world: sim.world };
}
function fill(world, x, y, w, h, material = STONE) {
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) world.set(i,j,material);
}
const collides = (sim, p) => pixelAABBBlocked(sim, p.x, p.y, p.width, p.height);
const stones = world => world.mat.filter(m => m === STONE).length;

test('fractional AABB includes crossed seventh column and exact exclusive edge', () => {
  const { sim, world } = scene();
  world.set(26, 24, STONE);
  assert.equal(pixelAABBBlocked(sim, 20, 20, 6, 12), false);
  assert.equal(pixelAABBBlocked(sim, 20.001, 20, 6, 12), true);
  world.set(26, 24, AIR);
  world.set(19, 24, STONE);
  assert.equal(pixelAABBBlocked(sim, 20 - 0.0000005, 20, 6, 12), true);
});

test('fractional shaft descent and edge stair walk never accept a solid pose', () => {
  const { sim, player: p, world } = scene();
  fill(world, 0, 66, 100, 34);
  fill(world, 0, 0, 26, 66);
  fill(world, 34, 0, 66, 42);
  fill(world, 34, 63, 28, 3, ROCK);
  p.reset(26.48, 9.75);
  for (let i = 0; i < 75; i++) {
    p.step(sim, i % 5 ? right : idle);
    assert.equal(collides(sim,p), false, 'shaft/stair pose at tick ' + i);
  }
  assert.ok(p.x > 45);
});

test('late solid reaction overlapping a floating pose ejects precisely, without deleting solid mass', () => {
  const { sim, world } = scene();
  const wizard = new WizardLab(), p = wizard.player;
  p.reset(30.25, 40);
  fill(world, 0, 52, 100, 48);
  const actual = wizard.wands.step.bind(wizard.wands);
  wizard.wands.step = (...args) => {
    actual(...args);
    for (let j = 47; j < 52; j++) world.reactAt(36, j, STONE);
  };
  wizard.step(sim);
  assert.equal(collides(sim,p), false);
  assert.equal(p.x, 30);
  assert.equal(p.y, 40);
  assert.equal(stones(world), 4805);
});

test('buried player chooses nearest clear pose deterministically without touching mass; roll resumes', () => {
  const { player: p, sim, world } = scene();
  p.reset(34, 42);
  fill(world, 0, 54, 100, 46);
  fill(world, 33, 39, 10, 15);
  const count = stones(world);
  assert.equal(p.recoverFromTerrain(sim), true);
  assert.equal(collides(sim,p), false);
  assert.deepEqual([p.x, p.y], [27, 42]);
  assert.equal(stones(world), count);
  const original = p.x;
  p.facing = -1;
  assert.equal(p.triggerRoll(), true);
  for (let t = 0; t < 7; t++) {
    p.step(sim, { ...idle, left: true });
    assert.equal(collides(sim,p), false);
  }
  assert.ok(p.x < original - 12);
});

test('wide burial ejects to a distant recent safe pose instead of clearing a sealed pocket', () => {
  const { sim, player: p } = scene();
  sim.resize(180, 120);
  const map = sim.world;
  fill(map, 0, 48, 32, 2);
  p.reset(16, 36);
  fill(map, 60, 0, 120, 120);
  p.x = 130; p.y = 49;
  const count = stones(map);
  assert.equal(p.recoverFromTerrain(sim), true);
  assert.deepEqual([p.x, p.y], [16, 36]);
  assert.equal(stones(map), count);
  assert.equal(collides(sim, p), false);
});

test('sealed emergency clears only local pocket and preserves the immutable shell and movement', () => {
  const { sim, player: p, world } = scene();
  fill(world, 0, 0, 100, 100);
  world.lockOuterShell(10, 10);
  p.reset(49.7, 47.3);
  assert.equal(p.recoverFromTerrain(sim), true);
  assert.equal(collides(sim,p), false);
  const removed = 10000 - stones(world);
  assert.ok(removed > 0 && removed <= 10 * 16);
  assert.equal(world.mat[3 * world.width + 53], STONE);
  const prior = p.x;
  for (let t = 0; t < 12; t++) p.step(sim, { ...idle, left: true, thrust: true });
  assert.equal(collides(sim,p), false);
  assert.ok(p.x < prior - 1);
});

test('fully buried against the immutable inner corner can exit away from the boundary', () => {
  const { sim, player: p, world } = scene();
  fill(world, 0, 0, 100, 100);
  world.lockOuterShell(10, 10);
  p.reset(10, 10);
  assert.equal(p.recoverFromTerrain(sim), true);
  assert.equal(collides(sim,p), false);
  for (let i = 0; i < 10; i++) p.step(sim, right);
  assert.ok(p.x > 11);
  assert.equal(collides(sim,p), false);
  assert.equal(world.mat[10 * world.width + 9], STONE);
});

test('one-way wooden catwalk remains intentionally permeable from below', () => {
  const { sim, player: p, world } = scene();
  fill(world, 10, 46, 60, 3, WOOD);
  registerOneWayPlatforms(world, [{ x:10, y:46, width:60, height:3 }]);
  p.reset(20.125, 55);
  for (let i = 0; i < 30; i++) p.step(sim, { ...idle, thrust: true });
  assert.ok(p.y + p.height < 46, 'jet should pass upward through the catwalk without a false rescue');
  assert.equal(world.mat[46 * world.width + 21], WOOD);
});

test('clear static and liquid AABBs are never carved to create artificial routes', () => {
  const { sim, player: p, world } = scene();
  fill(world, 20, 38, 8, 12, WATER);
  fill(world, 28, 36, 3, 16);
  p.reset(22, 38);
  assert.equal(p.recoverFromTerrain(sim), false);
  assert.equal(world.mat[40 * world.width + 28], STONE);
  assert.equal(world.mat[40 * world.width + 23], WATER);
});


test('AUDIT-PLAIN CORROSIVE exact shaft poses escape and continue accepting real control', () => {
  const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
  const { sim, player: p } = scene();
  const tower = generateMacroTower(sim, 'AUDIT-PLAIN', 1, 'CORROSIVE', [], false);
  assert.equal(tower.biomeId, 'CORROSIVE');
  // First coordinate preserves the crossed seventh column, second is the nine-stone report.
  for (const [x, y] of [[332.7387163930588, 254], [323.6483148944262, 258.16]]) {
    p.reset(x, y);
    for (let i = 0; i < 90; i++) {
      const drive = i < 45 ? right : { left: true, right: false, thrust: true };
      p.step(sim, drive);
      assert.equal(collides(sim,p), false, [x,y,i,p.x,p.y].join(','));
    }
    assert.ok(Math.hypot(x - p.x, y - p.y) > 1, 'valid input must escape shaft');
  }
});
