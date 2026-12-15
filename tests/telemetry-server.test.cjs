const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

test('receiver: same-origin JSONL, private stats, bounded samples and paired restarts', async t => {
  const { makeServer } = await import('../server/telemetry-server.mjs');
  const dir = await mkdtemp(join(tmpdir(),'mini-stats-')), file = join(dir,'telemetry.jsonl');
  const token = randomUUID(), now = Date.now(), sessionId = randomUUID(), runId = randomUUID();
  const srv = makeServer({file, token, now: () => now});
  await new Promise((ok, bad) => srv.once('error',bad).listen(0,'127.0.0.1',ok));
  t.after(async () => {
    srv.closeAllConnections();
    await new Promise(ok => srv.close(ok));
    await rm(dir,{recursive:true,force:true});
  });
  const origin = 'http://127.0.0.1:'+srv.address().port;
  const headers = {origin, 'Content-Type':'application/json'};
  const call = async (body, h=headers) => (await fetch(origin+'/api/telemetry', {
    method:'POST',headers:h,body:JSON.stringify(body),
  })).status;
  const base = {v:1,sessionId,runId,at:now-60000};
  const pos = {depth:5,biome:'MINES'};
  const end = {...pos,activeMs:1200000,kills:6,environmentKills:3,breachKills:1,backdraftKills:1,physicalChainKills:1};
  const grant = {headers:{Authorization:'Bearer '+token}};
  assert.equal((await fetch(origin+'/api/stats')).status,401);
  const head = await fetch(origin+'/api/telemetry',{method:'HEAD'});
  assert.equal(head.headers.get('x-mininoita-telemetry'),'1');
  const read = async () => (await fetch(origin+'/api/stats',grant)).json();
  assert.equal(await call({...base,type:'run_start',...pos},{...headers,origin:'https://elsewhere.invalid'}),403);
  assert.equal(await call({...base,type:'run_start',...pos,note:'unwanted'}),422);
  assert.equal(await call('X'.repeat(4100)),413);
  assert.equal(await call({...base,type:'shrine_pick',...pos,pick:'unlisted'}),422);
  assert.equal(await call({...base,type:'player_death',...end,physicalChainKills:2}),422);
  assert.equal(await call({...base,type:'player_death',...end}),204);
  assert.equal(await call({...base,type:'run_end',...end,outcome:'death'}),204);
  assert.equal(await call({...base,type:'run_start',...pos,runId:randomUUID(),at:base.at+30000,
    previousDeathRunId:runId,restartedWithin30s:true}),204);
  assert.equal(await call({...base,type:'shrine_pick',...pos,pick:'RECOIL'}),204);
  const gpu = {...base,type:'gpu_benchmark',family:'software',hardwareAccelerated:false,
    gpuTimingSupported:false,gpuTotalMs:null,cpuSubmitMs:2.5};
  assert.equal(await call(gpu),204);
  assert.equal(await call({...gpu,gpuTotalMs:2.5}),422);
  const stats = await read();
  assert.equal(stats.observedRuns,1);
  assert.equal(stats.medianActiveMs,1200000);
  assert.deepEqual(stats.restartedWithin30s,{matched:1,eligible:1,pending:0,rate:1});
  assert.equal(stats.kills.environmentRate,0.5);
  assert.equal(stats.kills.physicalChain,1);
  assert.equal(stats.kills.physicalChainRate,1/6);
  assert.equal(stats.clientReportedGpu['software:software'].medianGpuMs,null);
  assert.deepEqual(stats.shrinePicks.choices,[['RECOIL',1]]);
  assert.equal((await fetch(origin+'/api/dashboard',grant)).status,200);
  assert.doesNotMatch(await readFile(file,'utf8'),/127\.0\.0\.1|unwanted|user-agent|Authorization/);
});

test('receiver: empty data gives no observations; rate budget blocks excess traffic', async t => {
  const { makeServer } = await import('../server/telemetry-server.mjs');
  const { aggregateFile } = await import('../server/telemetry-stats.mjs');
  const blank = await aggregateFile(join(tmpdir(),randomUUID()));
  assert.equal(blank.restartedWithin30s.rate,null);
  assert.equal(blank.medianActiveMs,null);
  const srv = makeServer({limit:1});
  await new Promise((ok,bad) => srv.once('error',bad).listen(0,'127.0.0.1',ok));
  t.after(async () => {srv.closeAllConnections(); await new Promise(ok=>srv.close(ok));});
  const origin = 'http://127.0.0.1:'+srv.address().port;
  async function send() {
    return (await fetch(origin+'/api/telemetry',{method:'POST',headers:{origin,'Content-Type':'application/json'},
      body:'null'})).status;
  }
  assert.equal(await send(),422);
  assert.equal(await send(),429);
});

test('cohort metrics are arrival-order independent; late, foreign and pending restarts are not matched', async t => {
  const { aggregateFile } = await import('../server/telemetry-stats.mjs');
  const { writeFile } = require('node:fs/promises');
  const dir = await mkdtemp(join(tmpdir(),'mini-cohort-')), path = join(dir,'sample');
  t.after(() => rm(dir,{recursive:true,force:true}));
  const now = Date.now(), sessionId = randomUUID();
  const common = {v:1,sessionId,depth:2,biome:'FLOODED'};
  const dead = (ago,activeMs) => ({...common,type:'player_death',runId:randomUUID(),at:now-ago,
    activeMs,kills:0,environmentKills:0,breachKills:0,backdraftKills:0});
  const open = (prev,delay,s=sessionId) => ({...common,sessionId:s,type:'run_start',runId:randomUUID(),
    previousDeathRunId:prev.runId,at:prev.at+delay,restartedWithin30s:true});
  const a=dead(90000,1000),b=dead(70000,1200000),c=dead(5000,1250000),d=dead(60000,1200000);
  const pick = (pick, i) => ({...common,type:'shrine_pick',runId:b.runId,at:b.at+i,pick});
  const rows=[{...open(a,30000),kit:'oil'},open(b,30001),open(d,15000,randomUUID()),a,b,c,d,
    pick('focus',0),{...pick('FIREBALL',1),source:'cache'}];
  await writeFile(path,rows.map(e=>JSON.stringify(e)).join('\n'));
  const stats=await aggregateFile(path,now);
  assert.deepEqual(stats.restartedWithin30s,{matched:1,eligible:3,pending:1,rate:1/3});
  assert.equal(stats.medianActiveMs,1200000);
  assert.equal(stats.shrinePicks.entropyBits,1);
  assert.deepEqual(stats.picksBySource,{shrine:{focus:1},cache:{FIREBALL:1}});
  assert.deepEqual(stats.startingKits,{oil:1});
  assert.deepEqual(stats.deathsByBiomeAndDepth,{'FLOODED:2':4});
  assert.equal(stats.kills.environmentRate,null);
});
