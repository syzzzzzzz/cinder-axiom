const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');
const { CollapseLab } = require('../.test-build/game/CollapseLab');
const { configureDepthGradient } = require('../.test-build/core/DepthGradient');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { STONE } = require('../.test-build/core/materials');
const { GameStructures } = require('../.test-build/game/GameStructures');
const { saveCheckpoint, loadCheckpoint } = require('../.test-build/game/SimulationCheckpoint');
const { queueSimulationCommand, stepSimulation } = require('../.test-build/game/SimulationCommands');
const { encodeSnapshot, decodeSnapshot } = require('../.test-build/sim-core/SnapshotCodec');

test('a moving body and depth climate load without rebinding the original observers', async () => {
  const a = new CollapseLab();
  configureDepthGradient(a.simulation, 3, { temperatureC: 3, oxygen: -.04 });
  a.apply('cut');
  for (let i = 0; i < 27; i++) a.step();
  assert.equal(a.structures.bodies.count, 1);
  const raw = await saveCheckpoint(a.simulation, a.structures);
  const { sim, structures } = await loadCheckpoint(raw);
  assert.equal(sim.ticks, 27);
  assert.equal(sim.world.depthGradient.depth, 3);
  assert.equal(typeof sim.world.settleClimate, 'function');
  assert.equal(structures.onSound, undefined);
  assert.deepEqual(await saveCheckpoint(sim, structures), raw);
  for (let i = 0; i < 55; i++) { a.step(); sim.step(); structures.step(); }
  assert.deepEqual(await saveCheckpoint(sim, structures), await saveCheckpoint(a.simulation, a.structures));
});

test('future commands retain sequence and execute once after a checkpoint', async () => {
  const a = new SimulationEngine(32, 28), scene = new GameStructures(a), pending = {};
  const rect = { x: 5, y: 7, material: STONE, width: 2, height: 2 };
  assert.equal(queueSimulationCommand(a, pending, { ...rect, tick: 3 }), 1);
  assert.equal(queueSimulationCommand(a, pending, { ...rect, tick: 2, x: 10 }), 2);
  assert.deepEqual(pending.pendingCommands.map(c => c.seq), [2, 1]);
  const raw = await saveCheckpoint(a, scene, pending);
  const b = await loadCheckpoint(raw);
  for (let i = 0; i < 8; i++) {
    stepSimulation(a, scene, pending);
    stepSimulation(b.sim, b.structures, b.runtime);
  }
  assert.equal(b.sim.world.mat[7 * 32 + 5], STONE);
  assert.equal(b.sim.world.mat[7 * 32 + 10], STONE);
  assert.deepEqual(b.runtime.pendingCommands, []);
  assert.deepEqual(await saveCheckpoint(a, scene, pending), await saveCheckpoint(b.sim, b.structures, b.runtime));
});

test('checksummed but semantically invalid lane directory and header reject atomically', async () => {
  const a = new CollapseLab();
  a.apply('cut'); a.step(); a.step();
  const bytes = await saveCheckpoint(a.simulation, a.structures);
  const parsed = await decodeSnapshot(bytes, { materialVersion: 1, requiredIds: [] });
  const relabeledSize = await encodeSnapshot({ ...parsed, width: parsed.width + 1 });
  await assert.rejects(loadCheckpoint(relabeledSize), /PHS3/);
  const manifest = JSON.parse(new TextDecoder().decode(parsed.sections[0].bytes));
  manifest.find(node => node[0] === 'lane')[2] = 65536;
  const changed = parsed.sections.map((section, i) => i ? section : {
    ...section, bytes: new TextEncoder().encode(JSON.stringify(manifest)),
  });
  const recomputed = await encodeSnapshot({ ...parsed, sections: changed });
  await assert.rejects(loadCheckpoint(recomputed), /lane directory/);
  assert.deepEqual(await saveCheckpoint(a.simulation, a.structures), bytes);
});


test('three independent processes verify PHS3 recovery across the cold scenarios', () => {
  const script = join(__dirname, '../scripts/verify-phase13-cold.cjs');
  const log = execFileSync(process.execPath, [script, '--marker', '28917061'], { encoding: 'utf8', timeout: 45000 });
  assert.match(log, /PASS independent cold restore/);
  assert.match(log, /general PASS cold=500 final=1000 pendingCommands=168 remaining=0/);
});
