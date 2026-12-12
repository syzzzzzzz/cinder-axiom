const test = require('node:test');
const assert = require('node:assert/strict');
const {TelemetryClient} = require('../.test-build/telemetry/TelemetryClient.js');
const flush = () => new Promise(r => setImmediate(r));
function rig(cap = false, saved = {}) {
  let t=0, id=0, checks=0;
  const sent=[], c = new TelemetryClient({
    now:()=>t, wall:()=>1700000000000+t, uuid:()=>String(++id),
    get:k=>saved[k]??null, store:(k,v)=>{saved[k]=v;},
    discover:()=>{checks++; return typeof cap==='function'?cap():Promise.resolve(cap);}, post:e=>sent.push(e),
  });
  return {c,sent,saved,step:ms=>{t+=ms;}, checks:()=>checks, events:()=>JSON.parse(c.exportJSON()).events};
}
test('static origin and unavailable discovery keep local statistics, never POST',async()=>{
  for (const answer of [false,()=>Promise.reject(new Error('offline'))]) {
    const r=rig(answer);r.c.start(1,'MINES');await flush();r.c.finish('abandoned');
    assert.deepEqual(r.events().map(x=>x.type),['run_start','run_abandoned']);
    assert.equal(r.sent.length,0);
  }
});
test('capability confirmation gates in-flight events and opt-out cancels pending uploads',async()=>{
  let resolve;
  const r=rig(()=>new Promise(done=>{resolve=done;}));r.c.start(1,'MINES');
  await flush();assert.equal(r.sent.length,0);r.c.setEnabled(false);resolve(true);await flush();
  assert.deepEqual(r.events(),[]);assert.equal(r.sent.length,0);
  const next=rig(true,r.saved);await flush(); assert.equal(next.checks(),0);next.c.start(1,'MINES');
  assert.deepEqual(next.events(),[]);
});
test('hidden and paused time excluded; causal kill classes and death receipt are not double counted',async()=>{
  const r=rig(true);r.c.start(1,'MINES');await flush();
  r.step(500);r.c.setVisible(false);r.step(700);r.c.setPlaying(false);r.c.setVisible(true);
  r.step(500);r.c.setPlaying(true);r.step(250);r.c.location(3,'CORROSIVE');
  for(const k of ['direct','breach','environment','backdraft'])r.c.kill(k);
  r.c.pick('fireWard');r.c.pick('arbitrary user text');r.c.finish('death');r.c.finish('death');
  const [a,b,c,d]=r.sent;
  assert.deepEqual(r.sent.map(x=>x.type),['run_start','shrine_pick','player_death','run_end']);
  assert.equal(b.pick,'fireWard');assert.equal(c.activeMs,750);assert.equal(d.outcome,'death');
  assert.deepEqual([c.depth,c.biome,c.kills,c.environmentKills,c.breachKills,c.backdraftKills],[3,'CORROSIVE',4,3,1,1]);
  r.step(30000);r.c.start(1,'MINES');const restart=r.sent.at(-1);
  assert.equal(restart.restartedWithin30s,true);assert.equal(restart.previousDeathRunId,a.runId);
  r.c.finish('death');r.step(30001);r.c.start(1,'MINES');assert.equal(r.sent.at(-1).previousDeathRunId,undefined);
});
test('benchmark sanitizes GPU strings and missing GPU timing never becomes CPU timing',async()=>{
  const r=rig(true);await flush();
  r.c.benchmark({renderer:'SwiftShader secret driver details',hardwareAccelerated:true,
    gpuTimingSupported:false,gpuTotalMs:3,cpuSubmitMs:7.15});
  const e=r.sent[0];assert.equal(e.family,'software');assert.equal(e.hardwareAccelerated,false);
  assert.equal(e.gpuTotalMs,null);assert.equal(e.cpuSubmitMs,7.15);assert.ok(!r.c.exportJSON().includes('secret'));
});
test('tab-only identity, bounded local export and no debug completions',async()=>{
  const r=rig(false); await flush(); r.c.start(1,'MINES');r.c.discard();r.c.finish('victory');
  assert.equal(r.events().length,1);r.c.start(1,'MINES');
  for(let i=0;i<270;i++)r.c.pick('quick');
  assert.equal(r.events().length,256); assert.equal(new Set(r.events().map(e=>e.sessionId)).size,1);
  assert.ok(!Object.keys(r.saved).some(k=>k.includes('sessionId')));
});
test('two real loadouts and optional cache scrolls use categorical IDs, never arbitrary text',async()=>{
  const r=rig(true);await flush();
  r.c.start(1,'MINES','storm');r.c.pick('WATER_FLASK','cache');r.c.pick('relic');
  assert.equal(r.sent[0].kit,'storm');assert.equal(r.sent[1].source,'cache');assert.equal(r.sent[2].source,'shrine');
  r.c.finish('victory');r.c.start(1,'MINES','secret-seed');assert.equal(r.sent.at(-1).kit,undefined);
});
