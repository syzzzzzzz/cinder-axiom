const test = require('node:test');
const assert = require('node:assert/strict');
const { DungeonSaveStore } = require('../.test-build/game/DungeonSaveStore');
const { bindContinueMenu } = require('../.test-build/game/ContinueMenu');

// Fail *after* put succeeds. IndexedDB can abort the transaction for quota even after request success.
function backend() {
  let data;
  const factory = {
    abortNext: false,
    open() {
      const req = { result: { transaction, close() {} } };
      queueMicrotask(() => req.onsuccess());
      return req;
    },
  };
  function transaction() {
    let pending = data;
    const tx = {
      objectStore: () => ({
        put(blob) { pending = blob; return { result: 'current' }; },
        count() { return { result: Number(data !== undefined) }; },
        get() { return { result: data }; },
        delete() { pending = undefined; return { result: undefined }; },
      }),
    };
    queueMicrotask(() => {
      if (factory.abortNext) {
        factory.abortNext = false;
        tx.onabort();
      } else {
        data = pending;
        tx.oncomplete();
      }
    });
    return tx;
  }
  return factory;
}

test('15.3 single-slot DB queues in order, snapshots the view and survives late transaction abort', async () => {
  const db = backend();
  const store = new DungeonSaveStore(() => db);
  assert.equal(await store.refresh(), false);
  const bytes = Uint8Array.of(0, 1, 2, 3);
  const saved = store.save(bytes.subarray(1, 3));
  bytes.fill(9);
  const pending = store.load();
  assert.equal(await saved, true);
  assert.deepEqual(await pending, Uint8Array.of(1, 2));
  db.abortNext = true;
  assert.equal(await store.save(bytes), false);
  assert.equal(store.status, 'error');
  assert.deepEqual(await store.load(), Uint8Array.of(1, 2));
  assert.equal(await store.save(new Uint8Array()), false);
  assert.deepEqual(await store.load(), Uint8Array.of(1, 2));
  const last = store.save(bytes);
  const clear = store.clear();
  assert.equal(await last, true);
  assert.equal(await clear, true);
  assert.equal(await store.load(), null);
  assert.equal(store.status, 'empty');
});

test('15.3 private storage denial is nonfatal and recoverable', async () => {
  let denied = true;
  const db = backend();
  const store = new DungeonSaveStore(() => {
    if (denied) throw new Error('SecurityError');
    return db;
  });
  assert.equal(await store.save(Uint8Array.of(1)), false);
  assert.equal(store.status, 'unavailable');
  assert.equal(await store.load(), null);
  denied = false;
  assert.equal(await store.save(Uint8Array.of(2)), true);
  assert.deepEqual(await store.load(), Uint8Array.of(2));
});

test('15.3 Continue cannot double-enter, restore after leaving menu, or erase a rejected checkpoint', async t => {
  const store = new DungeonSaveStore(() => db);
  const db = backend();
  await store.save(Uint8Array.of(3));
  const button = new EventTarget(), hub = {}, note = { dataset: {} };
  const nodes = { '#hubContinue': button, '#modeHub': hub, '#hubSaveStatus': note };
  const original = global.document;
  global.document = { querySelector: key => nodes[key] };
  t.after(() => { if (original === undefined) delete global.document; else global.document = original; });
  let calls = 0, menu = true;
  const detach = bindContinueMenu(() => { calls++; return false; }, () => menu, store, async bytes => assert.deepEqual(bytes, Uint8Array.of(3)));
  const click = () => button.dispatchEvent(new Event('click'));
  const settle = () => new Promise(resolve => setImmediate(resolve));
  await settle();
  assert.equal(button.hidden, false);
  click();
  menu = false;
  await settle();
  assert.equal(calls, 0);
  menu = true;
  click();
  click();
  assert.equal(hub.inert, true);
  await settle();
  assert.equal(calls, 1);
  assert.equal(hub.inert, false);
  assert.match(note.textContent, /已保留/);
  assert.deepEqual(await store.load(), Uint8Array.of(3));
  detach();
  click();
  await settle();
  assert.equal(calls, 1);
});

test('abandoned save intent is rejected after storage wait, leaving the previous checkpoint intact', async () => {
  const db = backend();
  const store = new DungeonSaveStore(() => db);
  assert.equal(await store.save(Uint8Array.of(7, 8)), true);
  let active = true;
  const earlier = store.refresh();
  const late = store.save(Uint8Array.of(9, 10), () => active);
  active = false;
  assert.equal(await earlier, true);
  assert.equal(await late, false);
  assert.equal(store.status, 'ready');
  assert.deepEqual(await store.load(), Uint8Array.of(7, 8));
});
