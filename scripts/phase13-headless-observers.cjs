const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');

function run(observed) {
  const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
  const { packGraph } = require('../.test-build/sim-core/CheckpointGraph');
  const M = require('../.test-build/core/materials');
  const sim = new SimulationEngine(96, 64), w = sim.world, q = w.observations;
  const discoveries = new Set();
  const stop = observed && require('../.test-build/progression/DiscoverySignals')
    .bindDiscoveries(w, id => discoveries.add(id));
  const events = createHash('sha256');
  const row = Buffer.alloc(80);
  let numEvents = 0;
  function hashEvent(q, k) {
    row.writeDoubleLE(q.ticks[k], 0);
    row.writeDoubleLE(q.sequences[k], 8);
    row.writeDoubleLE(q.kinds[k], 16);
    row.writeDoubleLE(q.x[k], 24);
    row.writeDoubleLE(q.y[k], 32);
    row.writeDoubleLE(q.cause[k], 40);
    row.writeDoubleLE(q.objectId[k], 48);
    row.writeDoubleLE(q.a[k], 56);
    row.writeDoubleLE(q.b[k], 64);
    row.writeDoubleLE(q.c[k], 72);
    events.update(row);
    numEvents++;
  }
  const i = 15 * w.width + 36;
  w.set(36, 15, M.GUNPOWDER);
  w.set(37, 15, M.METAL);
  w.temp[i] = M.autoIgnitionTemp[M.GUNPOWDER] - 1;
  w.temp[i + 1] = 1200;
  for (let x = 0; x < w.width; x++) w.set(x, 62, M.STONE);
  sim.dirty.curr.rect(0, 0, 95, 63);
  let seed = 0x13254085;
  const drops = [M.WATER, M.OIL, M.SAND, M.FIRE];
  for (let tick = 0; tick < 1000; tick++) {
    if (tick >= 15 && tick % 5 === 0) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const x = 12 + seed % 70;
      w.set(x, 10, drops[(seed >>> 8) % drops.length]);
      sim.dirty.paint(x, 10);
    }
    sim.step();
    q.validate(w.width, w.height);
    q.forEach(hashEvent);
  }
  if (stop) stop();
  assert.equal(discoveries.has('T02'), observed);
  assert.equal(sim.ticks, 1000);
  assert.equal(q.overflow, 0);
  assert.ok(numEvents > 1000);
  const { descriptor, data } = packGraph(sim, {
    ignore: (owner, field) => owner === 'SimulationEngine' && field === 'phaseMs',
  });
  const stateHash = createHash('sha256').update(descriptor).update(data).digest('hex');
  const modules = Object.keys(require.cache).map(x => x.replaceAll('\\', '/'));
  const audio = modules.filter(x => x.includes('/.test-build/audio/')).length;
  const dom = typeof document !== 'undefined' || typeof window !== 'undefined';
  assert.equal(audio, 0);
  assert.equal(dom, false);
  if (!observed) assert.ok(modules.every(x => !x.includes('/.test-build/progression/')));
  return { pid: process.pid, observed, dom, audio, ticks: sim.ticks, numEvents, overflow: q.overflow,
    discoveries: [...discoveries], stateHash, eventHash: events.digest('hex') };
}

if (process.argv[2]) console.log(JSON.stringify(run(process.argv[2] === 'bound')));
else {
  const rows = ['bare', 'bound'].map(mode => {
    const row = JSON.parse(execFileSync(process.execPath, [__filename, mode], { encoding: 'utf8' }));
    console.log(JSON.stringify(row));
    return row;
  });
  assert.notEqual(rows[0].pid, rows[1].pid);
  for (const key of ['numEvents', 'stateHash', 'eventHash']) assert.equal(rows[0][key], rows[1][key]);
  console.log('PASS 1000 ticks | full simulation state except wall-clock timers and event stream identical');
}
