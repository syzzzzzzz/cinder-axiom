// Runs the compiled browser worker entry itself in a real isolate via a small port adapter.
const assert = require('node:assert/strict');
const { Worker } = require('node:worker_threads');
const { setTimeout: wait } = require('node:timers/promises');
const { PressureStencil } = require('../.test-build/physics/PressureStencil');
const entry = require.resolve('../.test-build/physics/PressureStencil.worker');
function factory() {
  const host = new Worker(`
    const {parentPort} = require('node:worker_threads');
    global.self = {postMessage: (job,opts) => parentPort.postMessage(job,opts.transfer)};
    require(${JSON.stringify(entry)});
    parentPort.on('message',data => self.onmessage({data}));
  `, { eval: true });
  const port = { postMessage: (j, t) => host.postMessage(j, t), terminate: () => host.terminate() };
  host.on('message', data => port.onmessage({ data }));
  host.on('error', err => { throw err; });
  return port;
}
(async () => {
  const w = 83, h = 47, mask = new Uint8Array(w * h);
  const async = new PressureStencil(w, h, factory), sync = new PressureStencil(w, h, () => null);
  try {
    for (let i = 0; i < mask.length; i++) mask[i] = Number(i % 7 === 0);
    async.refresh(mask, 1);
    mask[841] ^= 1;
    async.refresh(mask, 2);
    sync.refresh(mask, 2);
    for (let i = 0; i < 1000 && !async.ready(2); i++) {
      await wait(5);
      async.refresh(mask, 2);
    }
    assert.equal(async.accepted, 1);
    assert.equal(async.discarded, 1);
    assert.deepEqual(async.values, sync.values);
    console.log(JSON.stringify({ runtime: 'node:worker_threads', staleDiscarded: 1, byteIdentical: true }));
  } finally { async.dispose(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
