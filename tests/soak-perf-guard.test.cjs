const test = require('node:test');
const assert = require('node:assert/strict');
const { AdaptiveGovernor } = require('../.test-build/game/AdaptiveGovernor');
const { certifyGpuReport } = require('../.test-build/perf/HardwareCertification');

test('sustained foreground stalls lower tier without discarding the 250ms boundary', () => {
  for (const ms of [250, 400, 3000]) {
    const g = new AdaptiveGovernor('discrete');
    for (let i=0; i<7; i++) g.observe(ms);
    assert.equal(g.tier, 0);
    g.observe(ms); assert.equal(g.tier, 1);
    for (let i=0; i<8; i++) g.observe(ms);
    assert.equal(g.tier, 2);
  }
  // Intermittent severe stalls must not turn into a "fast" stream by disappearing.
  const g = new AdaptiveGovernor('integrated');
  for (let n=0; n<600; n++) g.observe(n%5===4 ? 400 : 16.67);
  assert.equal(g.tier,2);
});

test('one interruption, pause/visibility discontinuity and manual quality do not trigger false downshifts', () => {
  const g = new AdaptiveGovernor('discrete');
  for (let i=0; i<70; i++) g.observe(16.67);
  g.observe(120000);
  for(let i=0;i<100;i++) g.observe(16.67);
  assert.equal(g.tier,0);
  for (let n=0; n<8; n++) { for(let i=0;i<6;i++) g.observe(500); g.clearSamples(); }
  assert.equal(g.tier,0);
  g.setMode('highest'); for(let i=0;i<400;i++)g.observe(1000,500);
  assert.equal(g.tier,0);
});

test('hardware certification needs complete comparable work AND >=10 measured lighting frames on each real GPU leg',()=>{
  const leg=(n,complete=true,hardware=true,timers=true)=>({completed:complete,timedLightingFrames:n,
    hardware:{hardwareAccelerated:hardware,gpuTimingSupported:timers}});
  const cert=(a,b,completed=true,paired=true,profile='short')=>certifyGpuReport(profile,completed,paired,a,b);
  assert.equal(cert(leg(10),leg(10)),'hardware');
  for (const n of [0,1,9,NaN,Infinity]) {
    assert.equal(cert(leg(n),leg(15)),'insufficient-gpu-timing');
    assert.equal(cert(leg(18),leg(n)),'insufficient-gpu-timing');
  }
  assert.equal(cert(leg(90),leg(90),false,true,'full'),'incomplete');
  assert.equal(cert(leg(22,false),leg(22)),'incomplete');
  assert.equal(cert(leg(22),leg(22,false)),'incomplete');
  assert.equal(cert(leg(20),leg(20),true,false),'incomplete');
  assert.equal(cert(leg(20),leg(20),true,true,'smoke'),'smoke-only');
  assert.equal(cert(leg(20),leg(20,true,false)),'not-verified-hardware');
  assert.equal(cert(leg(20),leg(20,true,true,false)),'insufficient-gpu-timing');
});
