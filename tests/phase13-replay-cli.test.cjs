const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { decodeSnapshot } = require('../.test-build/sim-core/HeadlessReplay');
const { main } = require('../scripts/phase13-replay.cjs');

test('supported Node replay yields same sampled-state hashes in a fresh process; changing seed changes the result', async () => {
  const script = resolve('scripts/phase13-replay.cjs');
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 30000 });
  const a = run('0x13254085', '1000');
  assert.equal(a.status, 0, a.stderr || a.error?.message);
  const b = await main(['0x13254085', '1000']);
  assert.deepEqual(JSON.parse(a.stdout), b);
  assert.equal(b.restorable, false);
  assert.deepEqual(b.checkpoints.map(x => x.tick), [500, 1000]);
  assert.ok(b.checkpoints.every(x => /^[a-f0-9]{64}$/.test(x.sampledFieldSha256)));
  assert.notEqual(b.checkpoints[0].sampledFieldSha256, (await main(['0x13254086', '500'])).checkpoints[0].sampledFieldSha256);
  for (const args of [['-1'], ['foo'], ['1', '0'], ['1', '10001'], ['4294967296']]) {
    assert.equal(run(...args).status, 1);
  }
});


test('headless capture is bounded and distinguishable from a restorable snapshot', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'cinder-frame-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'frame.phs3');
  const run = await main(['1', '5', '--frame', file]);
  const bytes = readFileSync(file);
  const frame = await decodeSnapshot(bytes, { materialVersion: 1, requiredIds: [0x5101, 0x5103, 0x5110] });
  assert.equal(frame.tick, 5);
  assert.equal(frame.inputSequence, 1);
  assert.equal(frame.sections.length, 16);
  assert.equal(run.restorable, false);
  await assert.rejects(decodeSnapshot(bytes, { materialVersion: 1, requiredIds: [1] }));
  await assert.rejects(main(['1', '5', '--frame', file]), { code: 'EEXIST' });
});
