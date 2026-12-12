const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { SimulationEngine } = require('../.test-build/core/SimulationEngine');
const { absorbFluence, compatibleFrame, createOpticalSink } = require('../.test-build/render/OpticalDose');
const { seedOpticalShowcase, opticalBenchBeam } = require('../.test-build/ui/OpticalBench');
const M = require('../.test-build/core/materials');
const {bindDiscoveries}=require('../.test-build/progression/DiscoverySignals');

function make(caseName) {
  const sim = new SimulationEngine();
  sim.clear();
  seedOpticalShowcase(sim.world);
  const w = sim.world;
  for (let y = 95; y < 177; y++) for (let x = 148; x < 211; x++) {
    const i = y*w.width+x;
    if (w.mat[i] === M.CRYSTAL && caseName === 'empty') w.set(x,y,M.AIR);
    if (w.mat[i] === M.CRYSTAL && caseName === 'ice') w.set(x,y,M.ICE);
    if (caseName === 'blocked' && x === 186 && Math.abs(y-135) < 30) w.set(x,y,M.STONE);
  }
  sim.dirty.curr.rect(0,0,479,269);
  return sim;
}

test('optical readback rejects wrong generation, camera, simulation age or world', () => {
  const sim = make('crystal');
  const a = createOpticalSink(sim,0,0,5);
  assert.ok(compatibleFrame(a,{...a,tick:a.tick+3}));
  for (const b of [{epoch:4},{x:1},{y:1},{tick:a.tick-1},{tick:a.tick+16},{world:{}}]) {
    assert.equal(compatibleFrame(a,{...a,...b}),false);
  }
  const geometry = sim.world.mat.slice();
  assert.equal(compatibleFrame(a,{...a,tick:a.tick+24},geometry),true);
  assert.equal(compatibleFrame(a,{...a,tick:a.tick+121},geometry),false);
  sim.world.set(168,135,M.AIR);
  assert.equal(compatibleFrame(a,{...a,tick:a.tick+2},geometry),false);
});

test('production Snell shader focuses linear flux; same thermal and chemistry tick ignites isolated game powder', t => {
  const run = spawnSync('python3',['scripts/verify-optical-focus.py'],{encoding:'utf8',
    env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});
  if ((process.platform==='win32'&&run.status===9009)||run.error?.code === 'ENOENT' || /libEGL.so.1: cannot open|EGL unavailable/.test(run.stderr)) {
    return t.skip('Production GLES fixture unavailable on this host; no substitute optical measurement.');
  }
  assert.equal(run.status,0,run.stderr);
  const data=JSON.parse(run.stdout);
  const results={};
  for(const caseName of ['empty','blocked','crystal','ice','iceDark']){
    const name=caseName==='iceDark'?'ice':caseName;
    const sim=make(name),w=sim.world,buf=new Uint8Array(120*68*4),beam=opticalBenchBeam(480,270);
    for(const [, ,r,g,b,i,alpha] of data[name].hits)buf.set([r,g,b,alpha],i);
    const found=new Set(); bindDiscoveries(w,id=>found.add(id));
    let energy=0, max=20, iceEnergy=0, blast=0, melted=0;
    // Repeat the unchanged measured optical map until the first target reaction.
    // The browser live path reprojects against the evolving material texture each sample.
    for(let tick=0;tick<(name==='ice'?600:90);tick++){
      if(tick%3===0 && caseName!=='iceDark'){
        const sink=createOpticalSink(sim,0,0,1),original=sink.deposit;
        sink.deposit=(x,y,q)=>{const ice=w.mat[y*w.width+x]===M.ICE;
          const e=original(x,y,q);if(ice)iceEnergy+=e;return e;};
        energy+=absorbFluence(buf,120,beam,sink).energy;
        for(let y=131;y<=139;y++)for(let x=197;x<=204;x++){
          const i=y*w.width+x;if(w.mat[i]===M.GUNPOWDER)max=Math.max(max,w.temp[i]);
        }
      }
      sim.step();
      melted=sim.thermal.phaseChanges[M.ICE];
      if(sim.frameEvents.explosionCount){blast=tick+1;break;}
    }
    results[caseName]={energy,max,iceEnergy,blast,melted,found:[...found].filter(x=>x.startsWith('L')),peak:data[name].maxPacketsInTarget};
  }
  t.diagnostic(JSON.stringify(results));
  assert.deepEqual(results.empty.found,[]);
  assert.deepEqual(results.iceDark.found,[]);
  for(const id of ['L03','L04','L10']) assert(results.crystal.found.includes(id),id);
  assert(!results.blocked.found.includes('L04'));
  assert.equal(results.empty.blast,0);
  assert.equal(results.empty.energy,0);
  assert.equal(results.blocked.blast,0);
  assert.ok(results.crystal.blast>0);
  assert.ok(results.crystal.max>=M.ignition[M.GUNPOWDER]);
  assert.ok(results.ice.iceEnergy>0);
  assert.ok(results.ice.melted>results.iceDark.melted);
});
