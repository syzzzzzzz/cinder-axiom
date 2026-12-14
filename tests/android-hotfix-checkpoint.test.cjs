const test = require('node:test');
const assert = require('node:assert/strict');
const { PressureStencil } = require('../.test-build/physics/PressureStencil.js');

test('QA checkpoint detaches only idle pressure worker transport and never discards in-flight buffers', () => {
  let job;
  let terminated = 0;
  const worker = {
    postMessage(next) { job = next; },
    terminate() { terminated++; },
  };
  const stencil = new PressureStencil(3, 4, () => worker);
  stencil.refresh(new Uint8Array(12), 4);
  assert.equal(stencil.checkpointReady, false);
  assert.throws(() => stencil.withCheckpointData(() => assert.fail('copied a busy stencil')), /in flight/);
  job.out[3] = 0.25;
  worker.onmessage({ data: job });
  assert.equal(stencil.checkpointReady, true);
  const before = stencil.values;
  stencil.withCheckpointData(() => {
    assert.equal(stencil.worker, null);
    assert.equal(stencil.values, before);
    assert.equal(stencil.values[3], 0.25);
  });
  assert.equal(stencil.worker, worker);
  assert.throws(() => stencil.withCheckpointData(() => { throw Error('serialization error'); }), /serialization/);
  assert.equal(stencil.worker, worker);
  stencil.refresh(new Uint8Array(12), 5);
  assert.equal(job.revision, 5, 'live runtime retained asynchronous transport');
  assert.equal(terminated, 0);
});
