const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { saveCheckpoint, loadCheckpoint } = require('../.test-build/game/SimulationCheckpoint');
const { setHydrostatic, hydrostaticFor } = require('../.test-build/physics/HydrostaticPressure');
const { seedHydrostaticFixtures } = require('../.test-build/physics/HydrostaticFixtures');

const tickA = 48, tickB = 112;

async function run() {
  const [mode, file] = process.argv.slice(2);
  if (!mode) {
    const dir = mkdtempSync(join(tmpdir(), 'pressure-cold-')), file = join(dir, 'control.phs3');
    const runChild = mode => {
      const result = spawnSync(process.execPath, [__filename, mode, file], { encoding: 'utf8' });
      if (result.status !== 0) throw Error(result.stderr);
      const info = JSON.parse(result.stdout);
      console.log(result.stdout.trim());
      return info;
    };
    try {
      const control = runChild('control');
      const saved = runChild('save');
      const next = runChild('resume');
      assert.equal(new Set([control.pid, saved.pid, next.pid]).size, 3);
      assert.equal(saved.ticks, tickA);
      assert.equal(next.loadedAt, tickA);
      assert.equal(next.ticks, tickB);
      assert.equal(next.hash, control.hash);
      return;
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }

  let scene, loadedAt = null;
  if (mode === 'resume') {
    scene = await loadCheckpoint(readFileSync(file));
    loadedAt = scene.sim.ticks;
    assert.ok(hydrostaticFor(scene.sim.world).pressureAt(60, 180) > 0);
  } else {
    const sim = new SimulationEngine(480, 270);
    scene = { sim, structures: new GameStructures(sim) };
    seedHydrostaticFixtures(sim.world);
    sim.dirty.curr.rect(0, 0, 479, 269);
    setHydrostatic(sim.world, true);
  }
  const until = mode === 'save' ? tickA : tickB;
  while (scene.sim.ticks < until) scene.sim.step();
  const bytes = await saveCheckpoint(scene.sim, scene.structures);
  if (mode === 'save') writeFileSync(file, bytes);
  console.log(JSON.stringify({ mode, pid: process.pid, loadedAt, preLoadSteps: 0, historyCommands: 0, ticks: until,
    hash: createHash('sha256').update(bytes).digest('hex') }));
}

run().catch(e => { console.error(e); process.exitCode = 1; });
