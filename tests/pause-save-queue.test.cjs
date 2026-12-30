const test = require('node:test');
const assert = require('node:assert/strict');
const { PauseSaveQueue } = require('../.test-build/game/PauseSaveQueue');
const settle = () => new Promise(resolve => setImmediate(resolve));

function fixture() {
  const jobs = [], writes = [], committed = [], statuses = [];
  let world = 'D1', living = true;
  const queue = new PauseSaveQueue(
    target => living && target.world === world,
    target => new Promise((resolve, reject) => writes.push({
      target, finish(ok = true) {
        if (ok && living && target.world === world) committed.push(target);
        resolve(ok);
      }, reject,
    })),
    (job, explicit) => jobs.push({job, explicit}),
    status => statuses.push(status),
  );
  const request = (tick, explicit = true, keep = false) => queue.request({world, tick}, explicit, keep);
  return {jobs, writes, committed, statuses, request,
    run: async () => {jobs.shift().job(); await settle();},
    next: () => {world = 'D2';}, die: () => {living = false;},
    restart: () => {world = 'new-D1'; living = true;},
  };
}

test('periodic autosaves do not accumulate; newest explicit pause is retained behind the one writer', async () => {
  const f = fixture();
  f.request(600, false);
  await f.run();
  f.request(1200, false);
  f.request(1230);
  f.request(1275);
  f.request(1800, false);
  assert.equal(f.jobs.length, 0);
  assert.equal(f.writes.length, 1);
  assert.deepEqual(f.statuses, ['saving', 'saving']);
  f.writes[0].finish();
  await settle();
  assert.equal(f.jobs.length, 1);
  assert.equal(f.jobs[0].explicit, true);
  assert.equal(f.statuses.at(-1), 'saving');
  await f.run();
  assert.deepEqual(f.writes.map(x => x.target.tick), [600, 1275]);
  f.writes[1].finish();
  await settle();
  assert.deepEqual(f.committed.map(x => x.tick), [600, 1275]);
  assert.equal(f.statuses.at(-1), 'saved');
  assert.equal(f.jobs.length, 0);
});

test('queued pause is not rebound to another floor, even if the encoder finishes there', async () => {
  const f = fixture();
  f.request(100);
  await f.run();
  f.request(120);
  f.next();
  f.writes[0].finish();
  await settle();
  await f.run();
  assert.deepEqual(f.committed, []);
  assert.equal(f.writes.length, 1);
  assert.equal(f.statuses.at(-1), 'idle');
});

test('a new genuine pause on next floor may replace a stale old-floor intent', async () => {
  const f = fixture();
  f.request(100);
  await f.run();
  f.request(140);
  f.next();
  f.request(8);
  f.writes[0].finish();
  await settle();
  await f.run();
  f.writes[1].finish();
  await settle();
  assert.deepEqual(f.committed, [{world:'D2',tick:8}]);
  assert.equal(f.statuses.at(-1), 'saved');
});

test('death or a restart before scheduling cannot turn a prior pause into a new run save', async () => {
  for (const transition of ['die', 'restart']) {
    const f = fixture();
    f.request(70);
    f[transition]();
    await f.run();
    assert.deepEqual(f.writes, []);
    assert.equal(f.statuses.at(-1), 'idle');
  }
});

test('rejected encoder and failed commit release trailing writer and accurately finish its status', async () => {
  for (const reject of [true,false]) {
    const f = fixture();
    f.request(100);
    await f.run();
    f.request(120);
    if (reject) f.writes[0].reject(new Error('encoder rejected'));
    else f.writes[0].finish(false);
    await settle();
    assert.equal(f.statuses.at(-1), 'saving');
    await f.run();
    f.writes[1].finish();
    await settle();
    assert.deepEqual(f.committed, [{world:'D1',tick:120}]);
    assert.equal(f.statuses.at(-1), 'saved');
    f.request(145);
    await f.run();
    f.writes[2].finish(false);
    await settle();
    assert.equal(f.statuses.at(-1), 'failed');
  }
});

test('milestone behind periodic save is retained; it never preempts a trailing manual pause', async () => {
  for (const explicit of [false,true]) {
    const f = fixture();
    f.request(600, false);
    await f.run();
    if (explicit) f.request(601);
    f.request(602, false, true);
    f.writes[0].finish();
    await settle();
    assert.equal(f.jobs.length, 1);
    await f.run();
    assert.equal(f.writes[1].target.tick, explicit ? 601 : 602);
    f.writes[1].finish();
    await settle();
    assert.equal(f.committed.length, 2);
  }
});
