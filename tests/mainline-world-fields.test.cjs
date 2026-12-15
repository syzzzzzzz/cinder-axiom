const assert = require('node:assert/strict');
const { test } = require('node:test');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { generateMacroTower } = require('../.test-build/gameplay/MacroTower');
const { BiomeContraptions } = require('../.test-build/gameplay/BiomeContraptions');
const { Enemy } = require('../.test-build/gameplay/EnemyBody');
const { preparePhysicalContact } = require('../.test-build/gameplay/EnemyPhysicalContact');
const { ScienceRaster } = require('../.test-build/render/ScienceRaster');
const M = require('../.test-build/core/materials');

test('standard production tower has idle-safe default EM and real pressure controls', () => {
  const sim = new SimulationEngine();
  const f = generateMacroTower(sim, 'AUDIT-PLAIN', 1, 'CORROSIVE');
  const em = sim.electromagnetism;
  assert.ok(em?.drivenOnly);
  const gauges = new BiomeContraptions(sim, f.biomeDevices);
  const blower = gauges.pressure.find(v => v.d.kind === 'blower').d;
  const sluice = gauges.pressure.find(v => v.d.kind === 'sluice').d;
  assert.equal(gauges.usePressure(blower.x + 60, blower.y), false);
  assert.equal(gauges.usePressure(blower.x, blower.y), true);
  sim.setActiveWindow(blower.x - 65, blower.y - 65, blower.x + 65, blower.y + 65);
  for (let n = 0; n < 6; n++) sim.step();
  assert.equal(sim.airflow.devices.fans, 1);
  assert.ok(sim.airflow.velocityX(blower.outletX, blower.outletY) > .08);
  assert.equal(gauges.usePressure(blower.x, blower.y), true);
  assert.equal(sim.airflow.devices.fans, 0);
  assert.equal(sim.world.mat[sluice.outletY * sim.world.width + sluice.outletX], M.METAL);
  const parcels = sim.particles.count;
  assert.equal(gauges.usePressure(sluice.x, sluice.y), true);
  assert.equal(sim.world.mat[sluice.outletY * sim.world.width + sluice.outletX], M.AIR);
  assert.ok(sim.particles.count > parcels, 'discharge lifts real water from the tank');
  assert.equal(gauges.usePressure(sluice.x, sluice.y), false);
});

test('a real alternating field produces overload on enemies while an unpowered cell does not', () => {
  const sim = new SimulationEngine(80, 64);
  sim.enableWorldElectromagnetism();
  const em = sim.electromagnetism;
  assert.equal(em.shouldStep(sim), false);
  const target = new Enemy('STONE_TURRET', 26, 20);
  const hp = target.hp;
  preparePhysicalContact(sim, target, 0);
  assert.equal(target.hp, hp);
  for (let y = 17; y < 22; y++) for (let x = 29; x < 34; x++) sim.world.set(x, y, M.AC_COIL);
  assert.equal(em.shouldStep(sim), true);
  for (let tick = 1; tick < 12; tick++) sim.step();
  const notices = [];
  // Bind a fresh target because the negative control already installed its sound callback.
  const live = new Enemy('STONE_TURRET', 26, 20);
  preparePhysicalContact(sim, live, 12, k => notices.push(k));
  assert.ok(em.magnetic.sources >= 25);
  assert.ok(live.hp < hp);
  assert.deepEqual(notices, ['涡流过载']);
});

test('thermal crop renders blue to purple to orange to white without bleaching ambient', () => {
  const raster = new ScienceRaster(5, 1);
  raster.thermal({width:5,temp:Int16Array.of(-120,20,150,850,2200)},0,0);
  const bytes = raster.bytes;
  assert.ok(bytes[0] < bytes[2] && bytes[4] > bytes[5] && bytes[6] > bytes[4]);
  assert.ok(bytes[8] >= bytes[10] && bytes[13] > bytes[14]);
  assert.ok(bytes[16] > 240 && bytes[17] > 240 && bytes[18] > 220);
});
