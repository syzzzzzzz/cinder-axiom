const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = process.env.MININOITA_TEST_BUILD || path.resolve(__dirname, '../.test-build');
const load = name => require(path.join(root, name));
const { SimulationEngine } = load('core/SimulationEngine');
const M = load('core/materials');

function fill(w, x0, y0, x1, y1, mat) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) w.set(x, y, mat);
}
const state = ['mat', 'colorRGBA', 'lightMetaRGBA', 'temp', 'tempFraction', 'phaseHeat', 'charge', 'life', 'burn'];
function snapshot(w, ids) {
  return Array.from(ids, i => [w.flags[i] & ~M.MOVED, ...state.map(key => w[key][i])].join(':')).sort();
}
function indices(w, predicate) {
  const out = [];
  for (let i = 0; i < w.size; i++) if (predicate(w.mat[i], i)) out.push(i);
  return out;
}

function supportFixture() {
  const s = new SimulationEngine(56, 60), w = s.world;
  fill(w, 18, 14, 29, 17, M.STONE);
  fill(w, 22, 18, 23, 59, M.WOOD);
  return s;
}
function notch(w, structure, x) {
  w.set(x, 20, M.AIR);
  structure.cut(x, 20);
}
test('one surviving strut carries the load; a full sever gives warning before collapse', () => {
  const s = supportFixture(), w = s.world, { structure, rigid } = getSystems(s);
  notch(w, structure, 22);
  for (let i = 0; i < 80; i++) structure.step(i);
  assert.equal(structure.collapseCount, 0);
  assert.equal(w.mat[14 * w.width + 18], M.STONE);
  notch(w, structure, 23);
  let warned = false;
  for (let i = 80; i < 180 && !structure.collapseCount; i++) {
    structure.step(i);
    if (structure.warningCount > 0 && !structure.collapseCount) {
      warned = true;
      assert.equal(w.mat[14 * w.width + 18], M.STONE);
    }
  }
  assert.ok(warned, 'a warning must be observable while the payload is still static');
  assert.equal(structure.collapseCount, 1);
  assert.equal(w.mat[14 * w.width + 18], M.AIR);
  assert.equal(rigid.count, 1);
});

test('restoring the support during its warning cancels collapse', () => {
  const s = supportFixture(), w = s.world, { structure, rigid } = getSystems(s);
  notch(w, structure, 22);
  notch(w, structure, 23);
  let tick = 0;
  while (!structure.warningCount && tick < 40) structure.step(tick++);
  assert.ok(structure.warningCount);
  w.set(22, 20, M.WOOD);
  for (; tick < 120; tick++) structure.step(tick);
  assert.equal(structure.collapseCount, 0);
  assert.equal(rigid.count, 0);
  assert.equal(w.mat[14 * w.width + 18], M.STONE);
});

function getSystems(s) {
  const { RigidBodySystem } = load('physics/RigidBody2D');
  const { StructuralIntegrity } = load('physics/StructuralIntegrity');
  const rigid = new RigidBodySystem(s.world, s.dirty);
  return { rigid, structure: new StructuralIntegrity(s.world, rigid) };
}
test('mixed-material body rotates, collides, settles and restores every transported payload once', () => {
  const { RigidBodySystem } = load('physics/RigidBody2D');
  const s = new SimulationEngine(80, 64), w = s.world;
  const rigid = new RigidBodySystem(w, s.dirty);
  fill(w, 0, 55, 79, 57, M.METAL);
  fill(w, 28, 8, 35, 11, M.ICE);
  fill(w, 31, 9, 34, 10, M.WOOD);
  const cells = indices(w, m => m === M.ICE || m === M.WOOD);
  let expectedMass = 0;
  for (const i of cells) {
    w.temp[i] = i - cells[0];
    w.tempFraction[i] = (i % 4) / 8;
    w.phaseHeat[i] = i % 29;
    w.flags[i] = i % 2 ? M.BURNING : M.ELECTRIC;
    w.charge[i] = i; w.burn[i] = i % 3; w.life[i] = i % 99;
    expectedMass += M.density[w.mat[i]];
  }
  const before = snapshot(w, cells);
  assert.ok(rigid.extract(cells, 0.7, 0, 0.05) >= 0);
  const b = rigid.bodies[0], originalY = b.y;
  assert.equal(b.mass, expectedMass);
  assert.ok(b.inertia > 0 && b.contours.length > 0);
  assert.ok(cells.every(i => w.mat[i] === M.AIR));
  for (let i = 0; i < 10; i++) rigid.step();
  assert.ok(b.y > originalY + 2 && Math.abs(b.angle) > 0.1);
  for (let i = 0; i < 500 && rigid.count; i++) rigid.step();
  assert.ok(b.contacts > 0);
  assert.equal(rigid.count, 0);
  assert.equal(rigid.settled, 1);
  const landed = indices(w, m => m === M.ICE || m === M.WOOD);
  assert.deepEqual(snapshot(w, landed), before);
  assert.ok(landed.every(i => Math.floor(i / w.width) >= 43 && Math.floor(i / w.width) < 55));
  assert.equal(indices(w, m => m === M.METAL).length, 80 * 3);
});

test('complex cross section retains the hole instead of fitting a solid bounding rectangle', () => {
  const { RigidBodySystem } = load('physics/RigidBody2D');
  const s = new SimulationEngine(36, 36), w = s.world;
  const rigid = new RigidBodySystem(w, s.dirty);
  fill(w, 6, 6, 17, 17, M.CRYSTAL);
  fill(w, 8, 8, 15, 15, M.AIR);
  const cells = indices(w, mat => mat === M.CRYSTAL);
  assert.ok(rigid.extract(cells) >= 0);
  assert.equal(rigid.bodies[0].contours.length, 2);
  assert.equal(rigid.bodies[0].n, 144 - 64);
});
test('out-of-range fragment and protected shell extraction fail atomically', () => {
  const { RigidBodySystem } = load('physics/RigidBody2D');
  const s = new SimulationEngine(72, 72), w = s.world, r = new RigidBodySystem(w, s.dirty);
  fill(w, 0, 0, 71, 71, M.STONE);
  const cells = indices(w, m => m === M.STONE);
  assert.equal(r.extract(cells.slice(0, 23)), -1);
  assert.equal(r.extract(cells.slice(0, 4097)), -1);
  w.lockOuterShell(1, 1);
  assert.equal(r.extract(cells.slice(0, 48)), -1);
  assert.equal(r.count, 0);
  assert.deepEqual(indices(w, m => m === M.STONE), cells);
});
test('SSR reach is finite, shortens in reduced quality, and is disabled on low tier or manual off', () => {
  const { reflectionSteps } = load('render/LiquidReflections');
  const on = [0, 1, 2].map(t => reflectionSteps(t, true));
  assert.ok(on.every(x => Number.isFinite(x) && x >= 0));
  assert.ok(on[0] > on[1] && on[1] > on[2]);
  assert.equal(on[2], 0);
  for (const tier of [0, 1, 2]) assert.equal(reflectionSteps(tier, false), 0);
});

test('a horizontal wind field changes body trajectory and fast debris sends moving hit samples', () => {
  const { RigidBodySystem } = load('physics/RigidBody2D');
  const trajectory = wind => {
    const s = new SimulationEngine(96, 96), w = s.world, r = new RigidBodySystem(w, s.dirty);
    fill(w, 40, 8, 47, 11, M.STONE);
    const id = r.extract(indices(w, m => m === M.STONE));
    s.airflow.vx.fill(wind);
    let reports = 0;
    for (let i = 0; i < 22; i++) r.step(s.airflow, (x, y, speed, mat, hitId) => {
      assert.equal(hitId, id);
      assert.equal(mat, M.STONE);
      assert.ok(Number.isFinite(speed) && x >= 0 && y >= 0 && x < 96 && y < 96);
      reports++;
    });
    assert.ok(reports > 0);
    return r.bodies[0].x;
  };
  assert.ok(trajectory(6) > trajectory(0) + 4);
});

test('scene wiring: cutting through GridWorld creates a falling load that strikes a target beneath it', () => {
  const { GameStructures } = load('game/GameStructures');
  const s = supportFixture(), w = s.world, scene = new GameStructures(s);
  scene.bind(true);
  const hits = [];
  const target = {
    x: 16, y: 33, width: 15, height: 4, vx: 0, vy: 0, dead: false,
    hurt(amount) { hits.push([s.ticks, amount]); return true; },
  };
  w.set(22, 20, M.AIR);
  w.set(23, 20, M.AIR);
  // Remove the top of the residual pillar so the payload can actually reach the target.
  fill(w, 22, 21, 23, 40, M.AIR);
  for (let i = 1; i < 120; i++) {
    s.ticks = i;
    scene.step(undefined, [target]);
  }
  assert.ok(scene.snapshot().collapsedComponents >= 1);
  assert.ok(hits.length > 0 && hits.every(([, damage]) => damage > 0 && damage <= 100));
  assert.equal(new Set(hits.map(([tick]) => tick)).size, hits.length, 'one strike per body per tick');
});

test('a slender overhang can fail even with a surviving pier; an intact two-pier bridge cannot', () => {
  const { cantilever } = load('physics/Cantilever');
  const s = new SimulationEngine(80, 60), w = s.world;
  fill(w, 10, 16, 55, 19, M.STONE);
  fill(w, 10, 20, 12, 59, M.WOOD);
  fill(w, 53, 20, 55, 59, M.WOOD);
  const out = new Int32Array(4096);
  assert.equal(cantilever(w, 40, 20, out), 0);
  fill(w, 53, 20, 55, 20, M.AIR);
  const n = cantilever(w, 54, 20, out);
  assert.ok(n > 24);
  const affected = out.subarray(0, n);
  assert.equal(new Set(affected).size, n);
  assert.ok(affected.every(i => w.mat[i] === M.STONE && i % w.width > 12));
});
