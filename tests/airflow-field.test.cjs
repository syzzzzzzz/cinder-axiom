const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { AirflowField } = require('../.test-build/physics/AirflowField');
const { GridWorld } = require('../.test-build/core/GridWorld');
const { DirtyChunkManager } = require('../.test-build/core/DirtyChunkManager');
const M = require('../.test-build/core/materials');

function smokeTrial(wall, blast) {
  const s = new SimulationEngine(224, 160),
    w = s.world;
  if (wall) for (let y = 0; y < w.height; y++) w.set(83, y, M.STONE);
  for (let y = 76; y < 83; y++)
    for (let x = 116; x < 123; x++) {
      w.set(x, y, M.SMOKE);
      w.life[y * w.width + x] = 245;
    }
  s.dirty.curr.rect(0, 0, 223, 159);
  if (blast) s.explosions.triggerExplosion(48, 80, 16, 1.6);
  let first = 0,
    peak = 0;
  for (let k = 1; k <= 18; k++) {
    s.step();
    const pressure = s.airflow.pressureAt(119, 79);
    if (!first && pressure > 1) first = k;
    peak = Math.max(peak, Math.abs(s.airflow.velocityX(119, 79)));
  }
  let count = 0,
    centroid = 0;
  // The explosion creates its own smoke near x=48. Count only the remote seeded cloud.
  for (let y = 0; y < w.height; y++)
    for (let x = 91; x < 218; x++) {
      if (w.mat[y * w.width + x] === M.SMOKE) {
        count++;
        centroid += x;
      }
    }
  return { count, centroid: centroid / count, first, peak };
}

test('a front transports real smoke 71px away; a one-pixel stone seal blocks both wind and pressure', () => {
  const open = smokeTrial(false, true),
    shield = smokeTrial(true, true),
    control = smokeTrial(false, false);
  assert.equal(open.count, 49);
  assert.equal(shield.count, control.count);
  assert.ok(open.first > 1 && open.first < 12, 'a finite-speed signal, not an instant teleport');
  assert.ok(open.peak > 1);
  assert.ok(open.centroid > control.centroid + 20, JSON.stringify({ open, control }));
  assert.equal(shield.peak, 0);
  assert.equal(shield.first, 0);
  assert.ok(Math.abs(shield.centroid - control.centroid) < 1);
});

test('Eulerian projection reduces divergence and a hot inlet sustains a buoyant plume', () => {
  const w = new GridWorld(128, 96),
    f = new AirflowField(w);
  for (let y = 70; y < 78; y++) for (let x = 50; x < 73; x++) w.set(x, y, M.LAVA);
  f.step();
  f.wake(58, 50, 8, 3);
  f.step();
  let before = 0,
    after = 0;
  for (let y = 2; y < f.height - 2; y++)
    for (let x = 2; x < f.width - 2; x++) {
      const i = y * f.width + x;
      before += f.divergence[i] ** 2;
      after += (f.vx[i] - f.vx[i - 1] + f.vy[i] - f.vy[i - f.width]) ** 2;
    }
  assert.ok(before > 1 && after < before * 0.4, JSON.stringify({ before, after }));
  for (let i = 0; i < 100; i++) f.step();
  assert.ok(f.velocityY(62, 66) < -0.15);
  for (const lane of [f.pressure, f.vx, f.vy, f.curl]) assert.ok(lane.every(Number.isFinite));
});

test('a wave follows a side opening, rather than crossing solid cells at the unblocked arrival time', () => {
  function arrival(sealed) {
    const w = new GridWorld(220, 160),
      f = new AirflowField(w);
    for (let y = 0; y < 160; y++) if (sealed || y < 36 || y >= 58) w.set(83, y, M.STONE);
    f.step();
    f.impulse(48, 80, 23, 2);
    for (let i = 1; i <= 30; i++) {
      f.step();
      if (f.pulse[(79 >> 2) * f.width + (119 >> 2)] > 0.2) return i;
    }
    return 0;
  }
  assert.ok(arrival(false) > 5);
  assert.equal(arrival(true), 0);
});

test('airflow window retains overlap, follows world-space coordinates and clears stale source state', () => {
  const w = new GridWorld(1600, 960),
    d = new DirtyChunkManager(1600, 960);
  const f = new AirflowField(w, d);
  assert.ok(f.width * f.height < 16000, 'not a world-sized flow allocation');
  const u = f.vx;
  f.step(0, 0, 530, 340);
  f.wake(480, 160, 5, 0);
  const a = f.velocityX(480, 160);
  f.step(128, 48, 650, 383);
  assert.ok(f.originX > 0 && f.originY > 0 && f.velocityX(480, 160) > 0 && a > 0);
  assert.equal(f.vx, u);
  assert.equal(f.velocityX(15, 120), 0);
  f.clear();
  f.step(1000, 480, 1530, 820);
  assert.ok(f.vx.every((v) => v === 0));
  const lab = new AirflowField(new GridWorld(480, 270));
  assert.equal(lab.width, 120);
  assert.equal(lab.height, 68);
});

test('independent thermal wakes update buoyancy even while all CA chunks sleep', () => {
  const w = new GridWorld(96, 96),
    d = new DirtyChunkManager(96, 96);
  const f = new AirflowField(w, d),
    heatDirty = new DirtyChunkManager(96, 96);
  f.step();
  for (let y = 62; y < 72; y++) for (let x = 34; x < 51; x++) w.temp[y * w.width + x] = 850;
  heatDirty.curr.rect(34, 62, 50, 71);
  assert.equal(d.curr.count + d.next.count, 0);
  for (let i = 0; i < 40; i++) f.step(0, 0, 95, 95, heatDirty.curr);
  assert.ok(f.velocityY(43, 59) < -0.1);
});

test('a real ember samples the wind; jet and fireball wakes excite surrounding air', () => {
  const { Player } = require('../.test-build/gameplay/Player');
  const { Wands } = require('../.test-build/gameplay/Wands');
  const s = new SimulationEngine(200, 128);
  s.airflow.step();
  s.airflow.wake(80, 60, 8, 0);
  s.particles.spark(80, 60, 0, 0, 50);
  const id = s.particles.active[0];
  s.particles.step();
  assert.ok(s.particles.x[id] > 80.2);
  const p = new Player();
  p.reset(65, 52);
  for (let n = 0; n < 4; n++) p.step(s, { left: false, right: false, thrust: true });
  assert.ok(s.airflow.velocityY(p.x + p.width / 2, Math.ceil(p.y + p.height)) > 0.1);
  const wand = new Wands();
  wand.configure(0, 'NONE', 'FIREBALL');
  wand.step(s, 30, 35, 160, 35, true);
  assert.ok(s.airflow.velocityX(30, 35) > 0.1);
});
