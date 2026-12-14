const test = require('node:test');
const assert = require('node:assert/strict');
const {TelemetryClient} = require('../.test-build/telemetry/TelemetryClient.js');
const flush = () => new Promise(r => setImmediate(r));
const pref = 'mininoita.telemetry.enabled', journal = 'mininoita.telemetry.events.v1';
function rig(cap = false, saved = {}) {
  let t=0, id=0, checks=0;
  const sent=[], discovery=[], posts=[], c = new TelemetryClient({
    now:()=>t, wall:()=>1700000000000+t, uuid:()=>String(++id),
    get:k=>saved[k]??null, store:(k,v)=>{saved[k]=v;},
    remove:k=>{delete saved[k];},
    discover:signal=>{checks++;discovery.push(signal);return typeof cap==='function'?cap():Promise.resolve(cap);},
    post:(e,signal)=>{posts.push(signal);sent.push(e);},
  });
  return {c,sent,saved,discovery,posts,ids:()=>id,step:ms=>{t+=ms;}, checks:()=>checks, events:()=>JSON.parse(c.exportJSON()).events};
}
function optedIn(cap) {
  const fixture = rig(cap);
  fixture.c.setEnabled(true);
  return fixture;
}
test('16.4 no consent means no ids, journal, discovery or sends even when old default logs exist', async()=>{
  for(const saved of [{}, {[pref]:'off'}, {[pref]:'invalid'}, {[journal]:'[{"sessionId":"legacy"}]'}]){
    const r=rig(true,saved);
    r.c.start(1,'MINES');r.c.finish('victory');
    r.c.benchmark({renderer:'AMD',cpuSubmitMs:1});
    await flush();
    assert.equal(r.c.enabled,false);
    assert.equal(r.ids(),0);
    assert.equal(r.checks(),0);
    assert.equal(r.sent.length,0);
    assert.deepEqual(r.events(),[]);
    assert.equal(saved[journal],undefined);
  }
});
test('16.4 same-stack opt-out invalidates deferred discovery before it starts',async()=>{
  const r=optedIn(true);
  r.c.start(1,'MINES');
  r.c.setEnabled(false);
  await flush();
  assert.equal(r.checks(),0);
  assert.equal(r.posts.length,0);
  assert.deepEqual(r.saved,{[pref]:'off'});
});
test('16.4 late discovery cannot flush an old queue; revoke aborts live POSTs and forgets identifiers',async()=>{
  const replies=[];
  const r=optedIn(()=>new Promise(resolve=>replies.push(resolve)));
  r.c.start(1,'MINES');
  await flush();
  const old=r.events()[0];
  r.c.setEnabled(false);
  assert.equal(r.discovery[0].aborted,true);
  r.c.setEnabled(true);
  r.c.start(2,'FLOODED');
  await flush();
  replies[0](true); await flush();
  assert.deepEqual(r.sent,[]);
  replies[1](true); await flush();
  assert.equal(r.sent.length,1);
  assert.equal(r.sent[0].depth,2);
  assert.notEqual(old.sessionId,r.sent[0].sessionId);
  assert.equal(r.posts[0].aborted,false);
  r.c.setEnabled(false);
  assert.equal(r.posts[0].aborted,true);
  assert.deepEqual(r.saved,{[pref]:'off'});
  assert.deepEqual(r.events(),[]);
  const reload=rig(true,r.saved);
  await flush();
  assert.equal(reload.checks(),0);
  assert.deepEqual(reload.events(),[]);
});
test('static origin and unavailable discovery keep local statistics, never POST',async()=>{
  for (const answer of [false,()=>Promise.reject(new Error('offline'))]) {
    const r=optedIn(answer);r.c.start(1,'MINES');await flush();r.c.finish('abandoned');
    assert.deepEqual(r.events().map(x=>x.type),['run_start','run_abandoned']);
    assert.equal(r.sent.length,0);
  }
});
test('capability confirmation gates in-flight events and opt-out cancels pending uploads',async()=>{
  let resolve;
  const r=optedIn(()=>new Promise(done=>{resolve=done;}));r.c.start(1,'MINES');
  await flush();assert.equal(r.sent.length,0);r.c.setEnabled(false);resolve(true);await flush();
  assert.deepEqual(r.events(),[]);assert.equal(r.sent.length,0);
  const next=rig(true,r.saved);await flush(); assert.equal(next.checks(),0);next.c.start(1,'MINES');
  assert.deepEqual(next.events(),[]);
});
test('hidden and paused time excluded; causal kill classes and death receipt are not double counted',async()=>{
  const r=optedIn(true);r.c.start(1,'MINES');await flush();
  r.step(500);r.c.setVisible(false);r.step(700);r.c.setPlaying(false);r.c.setVisible(true);
  r.step(500);r.c.setPlaying(true);r.step(250);r.c.location(3,'CORROSIVE');
  for(const k of ['direct','breach','environment','backdraft','physicalChain'])r.c.kill(k);
  r.c.pick('fireWard');r.c.pick('arbitrary user text');r.c.finish('death');r.c.finish('death');
  const [a,b,c,d]=r.sent;
  assert.deepEqual(r.sent.map(x=>x.type),['run_start','shrine_pick','player_death','run_end']);
  assert.equal(b.pick,'fireWard');assert.equal(c.activeMs,750);assert.equal(d.outcome,'death');
  assert.deepEqual([c.depth,c.biome,c.kills,c.environmentKills,c.breachKills,c.backdraftKills,c.physicalChainKills],
    [3,'CORROSIVE',5,4,1,1,1]);
  r.step(30000);r.c.start(1,'MINES');const restart=r.sent.at(-1);
  assert.equal(restart.restartedWithin30s,true);assert.equal(restart.previousDeathRunId,a.runId);
  r.c.finish('death');r.step(30001);r.c.start(1,'MINES');assert.equal(r.sent.at(-1).previousDeathRunId,undefined);
});
test('benchmark sanitizes GPU strings and missing GPU timing never becomes CPU timing',async()=>{
  const r=optedIn(true);await flush();
  r.c.benchmark({renderer:'SwiftShader secret driver details',hardwareAccelerated:true,
    gpuTimingSupported:false,gpuTotalMs:3,cpuSubmitMs:7.15});
  const e=r.sent[0];assert.equal(e.family,'software');assert.equal(e.hardwareAccelerated,false);
  assert.equal(e.gpuTotalMs,null);assert.equal(e.cpuSubmitMs,7.15);assert.ok(!r.c.exportJSON().includes('secret'));
});
test('tab-only identity, bounded local export and no debug completions',async()=>{
  const r=optedIn(false); await flush(); r.c.start(1,'MINES');r.c.discard();r.c.finish('victory');
  assert.equal(r.events().length,1);r.c.start(1,'MINES');
  for(let i=0;i<270;i++)r.c.pick('quick');
  assert.equal(r.events().length,256); assert.equal(new Set(r.events().map(e=>e.sessionId)).size,1);
  assert.ok(!Object.keys(r.saved).some(k=>k.includes('sessionId')));
});
test('two real loadouts and optional cache scrolls use categorical IDs, never arbitrary text',async()=>{
  const r=optedIn(true);await flush();
  r.c.start(1,'MINES','storm');r.c.pick('WATER_FLASK','cache');r.c.pick('relic');
  assert.equal(r.sent[0].kit,'storm');assert.equal(r.sent[1].source,'cache');assert.equal(r.sent[2].source,'shrine');
  r.c.finish('victory');r.c.start(1,'MINES','secret-seed');assert.equal(r.sent.at(-1).kit,undefined);
});
