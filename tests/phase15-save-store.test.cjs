const test = require('node:test');
const assert = require('node:assert/strict');
const { DungeonSaveStore } = require('../.test-build/game/DungeonSaveStore');
const { bindContinueMenu } = require('../.test-build/game/ContinueMenu');

// Fail *after* put succeeds. IndexedDB can abort the transaction for quota even after request success.
function backend() {
  let data,reads=0;
  const factory = {
    abortNext: false,
    failReads:0,
    get reads(){return reads;},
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
        get() {
          reads++;
          if(data instanceof Blob && factory.failReads>0){
            factory.failReads--;
            const blob=data.slice();blob.arrayBuffer=async()=>{throw new DOMException('Injected read failure','NotReadableError');};
            return {result:blob};
          }
          return { result: data };
        },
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


test('cold read result distinguishes a missing slot, a refused read and a real existing legacy Blob',async()=>{
  const db=backend(),store=new DungeonSaveStore(()=>db);
  assert.deepEqual(await store.loadResult(),{state:'empty'});
  await store.save(Uint8Array.of(7,8,9));db.failReads=1;
  const failed=await store.loadResult();
  assert.equal(failed.state,'error');assert.match(failed.error,/NotReadableError/);
  assert.equal(store.status,'error');assert.match(store.lastError,/Injected read failure/);
  assert.equal(await store.refresh(),true,'read failure did not remove the key');
  assert.deepEqual(await store.loadResult(),{state:'ready',bytes:Uint8Array.of(7,8,9)});
  assert.equal(store.lastError,undefined);
});

test('Continue cold read retries exactly once; persistent errors and invalid content retain the committed bytes',async t=>{
  const db=backend(),store=new DungeonSaveStore(()=>db);
  await store.save(Uint8Array.of(7,8,9));db.failReads=1;
  const button=new EventTarget(),hub={},status={dataset:{}};
  const savedDocument=global.document;
  global.document={querySelector:key=>({'#hubContinue':button,'#modeHub':hub,'#hubSaveStatus':status})[key]};
  t.after(()=>{if(savedDocument===undefined)delete global.document;else global.document=savedDocument;});
  let validation=0,invalid=false;
  const detach=bindContinueMenu(()=>true,()=>true,store,async bytes=>{
    validation++;assert.deepEqual(bytes,Uint8Array.of(7,8,9));
    if(invalid)throw Error('PHS3 checksum');
  });
  const settle=()=>new Promise(resolve=>setImmediate(resolve));await settle();
  assert.equal(db.reads,2);assert.equal(validation,1);assert.equal(button.hidden,false);
  assert.equal(status.dataset.saveState,'ready');
  db.failReads=5;await store.refresh();await settle();
  assert.equal(db.reads,4,'permanent fault is not an unlimited retry loop');
  assert.equal(validation,1);assert.equal(button.hidden,true);assert.equal(status.dataset.saveState,'error');
  assert.match(status.dataset.saveError,/NotReadableError/);assert.notEqual(status.textContent,'');
  db.failReads=0; invalid=true;await store.refresh();await settle();
  assert.equal(db.reads,5,'invalid checkpoint is not a storage transport retry');
  assert.equal(validation,2);assert.equal(status.dataset.saveState,'invalid');
  assert.equal(button.hidden,true);assert.match(status.dataset.saveError,/checksum/);
  assert.deepEqual(await store.load(),Uint8Array.of(7,8,9));
  await store.clear();await settle();assert.equal(status.dataset.saveState,'missing');
  assert.equal(button.hidden,true);assert.equal(status.dataset.saveError,undefined);
  detach();
});
