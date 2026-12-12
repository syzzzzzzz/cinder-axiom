const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
if (process.env.FIELD_WASM) global.__FIELD_SOLVER__ = readFileSync(process.env.FIELD_WASM).toString('base64');
const { cell } = require('./phase14-electrolysis-fixture.cjs');
const { saveCheckpoint, loadCheckpoint } = require('../.test-build/game/SimulationCheckpoint');
const { electromagneticFor } = require('../.test-build/physics/ElectromagneticCoupling');
const { faradaicFor } = require('../.test-build/physics/FaradaicChemistry');
const { WATER } = require('../.test-build/core/materials');

async function run() {
  const [mode, file] = process.argv.slice(2);
  if (!mode) {
    const dir = mkdtempSync(join(tmpdir(), 'faraday-cold-'));
    try {
      const jobs = ['control', 'save', 'load'].map(mode => {
        const child = spawnSync(process.execPath, [__filename, mode, join(dir, 'state.phs3')], { encoding: 'utf8' });
        assert.equal(child.status, 0, child.stderr);
        console.log(child.stdout.trim());
        return JSON.parse(child.stdout);
      });
      assert.equal(new Set(jobs.map(e => e.pid)).size, 3);
      assert.equal(jobs[2].hash, jobs[0].hash);
      assert.equal(jobs[2].loadedAt, 17);
      return;
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  const scene = mode === 'load' ? await loadCheckpoint(readFileSync(file)) : cell(80, WATER, true);
  const { sim, structures } = scene;
  const em = electromagneticFor(sim.world), chemistry = faradaicFor(sim.world);
  assert.ok(em && chemistry);
  const loadedAt = sim.ticks, until = mode === 'save' ? 17 : 38;
  if (mode === 'load') {
    assert.ok(chemistry.hydrogenParcels > 0 && chemistry.faces.size > 0);
    assert.ok(em.magnetic.totalHeat > 0);
  }
  while (sim.ticks < until) sim.step();
  const bytes = await saveCheckpoint(sim, structures);
  if (mode === 'save') writeFileSync(file, bytes);
  console.log(JSON.stringify({ mode, pid: process.pid, loadedAt, until, warmup: 0, historicalInputs: 0,
    hydrogen: chemistry.hydrogenParcels, oxygen: chemistry.oxygenRetained, faces: chemistry.faces.size,
    backend: em.magnetic.backend, hash: createHash('sha256').update(bytes).digest('hex') }));
}
run().catch(error => { console.error(error); process.exitCode = 1; });
