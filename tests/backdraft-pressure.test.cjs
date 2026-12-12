const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { seedAtmosphereShowcase, pulseAtmosphereShowcase } = require('../.test-build/ui/AtmosphereShowcase');
const M = require('../.test-build/core/materials');

function room(options = {}) {
  const s = new SimulationEngine(),
    w = s.world;
  seedAtmosphereShowcase(w);
  if (options.openSteam || options.thick) {
    for (let y = 104; y < 112; y++)
      for (let x = 356; x < 392; x++) w.set(x, y, options.openSteam ? M.AIR : M.STONE);
  }
  s.atmosphere.enabled = options.enabled ?? true;
  s.dirty.curr.rect(0, 0, w.width - 1, w.height - 1);
  return s;
}
function flameCount(s, x0) {
  let count = 0;
  for (let x = x0; x < x0 + 48; x++)
    for (let y = 114; y < 146; y++) if (s.world.mat[y * s.world.width + x] === M.FIRE) count++;
  return count;
}

test('closed game furnace depletes O2, removes flames and stores fuel; vent causes a conditional flash', () => {
  const s = room(),
    a = s.atmosphere,
    start = flameCount(s, 88);
  pulseAtmosphereShowcase(s);
  assert.equal(
    s.world.mat[124 * s.world.width + 140],
    M.STONE,
    'starting the time control must not open the seal',
  );
  for (let i = 0; i < 48; i++) s.step();
  assert.ok(start > 500 && flameCount(s, 88) < start * 0.12);
  assert.ok(a.smolders > 0 && a.oxygenAt(134, 130) < 0.28 && a.fuelAt(134, 130) > 0.8);
  assert.equal(a.backdrafts, 0);
  pulseAtmosphereShowcase(s);
  for (let i = 0; i < 14; i++) s.step();
  const b = a.lastBackdraft;
  assert.equal(a.backdrafts, 1);
  assert.ok(b.x < 145 && b.x > 120 && b.tick > 48 && b.tick < 62);
  assert.ok(b.oxygen > 0.38 && b.fuel > 0.45 && b.temp > 260);
  assert.ok(a.oxygenAt(266, 130) < 0.28, 'sealed twin stays isolated from the newly opened room');
  assert.ok(a.fuelAt(266, 130) > 0.8 && flameCount(s, 220) < start * 0.12);
  assert.ok(s.airflow.pulse.some((p) => p > 0.05));
});

test('boiling loads the Euler grid for multiple ticks; thick/vented chambers do not rupture', () => {
  const closed = room(),
    open = room({ openSteam: true }),
    thick = room({ thick: true });
  for (let i = 0; i < 12; i++) {
    for (const s of [closed, open, thick]) s.step();
    if (i < 4) assert.equal(closed.atmosphere.steam.breaks, 0);
  }
  const p = closed.atmosphere.steam;
  assert.equal(p.breaks, 1);
  assert.equal(p.lastBreak.thick, 4);
  assert.equal(p.lastBreak.dy, -1);
  assert.ok(closed.particles.visiblePeak > 0);
  assert.ok(closed.thermal.phaseChanges[M.WATER] > 0);
  assert.equal(open.atmosphere.steam.peak, 0);
  assert.equal(open.atmosphere.steam.breaks, 0);
  assert.equal(thick.atmosphere.steam.breaks, 0);
  assert.ok(thick.atmosphere.steam.peak > 1);
});

test('gas transport samples the live wind field without jumping a closed stone cell', () => {
  const s = new SimulationEngine(96, 64),
    w = s.world,
    a = s.atmosphere;
  for (let y = 0; y < w.height; y++) w.set(48, y, M.STONE);
  w.set(31, 30, M.FIRE);
  s.dirty.curr.rect(0, 0, w.width - 1, w.height - 1);
  s.step();
  for (let y = 16; y < 48; y += 4)
    for (let x = 24; x < 32; x += 4) a.fuelGas[(x >> 2) + (y >> 2) * a.width] = 1;
  for (let t = 0; t < 8; t++) {
    s.airflow.vx.fill(2);
    a.step(t + 2);
  }
  assert.ok(a.fuelAt(42, 28) > 0.15, 'fuel must travel downwind');
  assert.equal(a.fuelAt(54, 28), 0, 'no diagonal or large-step transport through a sealed wall');
  assert.equal(a.oxygenAt(54, 28), 1);
  s.clear();
  assert.equal(a.fuelAt(42, 28), 0);
});
