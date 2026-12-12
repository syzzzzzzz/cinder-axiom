const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
if (process.env.FIELD_WASM) global.__FIELD_SOLVER__ = readFileSync(process.env.FIELD_WASM).toString('base64');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { saveCheckpoint, loadCheckpoint } = require('../.test-build/game/SimulationCheckpoint');
const { setElectromagnetism, electromagneticFor } = require('../.test-build/physics/ElectromagneticCoupling');
const M = require('../.test-build/core/materials');

function newScene() {
  const sim = new SimulationEngine(68, 100), structures = new GameStructures(sim), w = sim.world;
  structures.bind(true);
  const em = setElectromagnetism(w, true);
  for (let y = 0; y < 96; y++) for (let x = 16; x < 48; x++) {
    if (x < 24 || x >= 40) w.set(x, y, M.COPPER);
  }
  for (let x = 53; x <= 60; x++) w.set(x, 18, x === 53 ? M.VOLTAGE_SRC : x === 60 ? M.GROUND : M.SOLDER);
  const ids = [];
  for (let y = 8; y < 12; y++) for (let x = 29; x < 35; x++) { w.set(x, y, M.MAGNET); ids.push(y * w.width + x); }
  const id = structures.bodies.extract(ids);
  assert.ok(id > 0);
  em.setBodyPolarization(id, 0, 0, 1.7);
  em.magnetic.coilPeriod = 8;
  em.magnetic.coilAmplitude = 2;
  w.set(8, 22, M.AC_COIL);
  sim.dirty.curr.rect(0, 0, w.width - 1, w.height - 1);
  return { sim, structures };
}

async function run() {
  const [mode, file] = process.argv.slice(2);
  if (!mode) {
    const dir = mkdtempSync(join(tmpdir(), 'em-cold-'));
    try {
      const executions = ['control', 'save', 'load'].map(mode => {
        const child = spawnSync(process.execPath, [__filename, mode, join(dir, 'state.phs3')], { encoding: 'utf8' });
        assert.equal(child.status, 0, child.stderr);
        console.log(child.stdout.trim());
        return JSON.parse(child.stdout);
      });
      assert.equal(new Set(executions.map(e => e.pid)).size, 3);
      assert.equal(executions[2].hash, executions[0].hash);
      assert.equal(executions[2].from, 20);
    } finally { rmSync(dir, { recursive: true, force: true }); }
    return;
  }
  const { sim, structures } = mode === 'load' ? await loadCheckpoint(readFileSync(file)) : newScene();
  const em = electromagneticFor(sim.world);
  assert.ok(em);
  const from = sim.ticks, until = mode === 'save' ? 20 : 42;
  while (sim.ticks < until) { sim.step(); structures.step(); }
  const bytes = await saveCheckpoint(sim, structures);
  if (mode === 'save') writeFileSync(file, bytes);
  assert.ok(em.magnetic.totalHeat > 0 && structures.bodies.count > 0);
  console.log(JSON.stringify({ mode, pid: process.pid, from, until, preLoadSteps: 0, inputHistory: 0,
    backend: em.magnetic.backend, eddyHeat: em.magnetic.totalHeat, bytes: bytes.length,
    hash: createHash('sha256').update(bytes).digest('hex') }));
}
run().catch(e => { console.error(e); process.exitCode = 1; });
