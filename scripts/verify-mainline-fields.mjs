import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { audioBrowser } from './audio-browser.cjs';

const launch = await preview({ build: { outDir:process.env.FLOW_DIST || 'dist' },
  preview:{ host:'127.0.0.1', port:0, open:false } });
let browser;
const report = {};
try {
  browser = await chromium.launch({ executablePath:audioBrowser(chromium),
    args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const desktop = await browser.newPage({viewport:{width:1280,height:720}});
  await desktop.goto(launch.resolvedUrls.local[0] + '?skipBench=1');
  await desktop.waitForFunction(() => window.__GAME_API__);
  report.fields = await desktop.evaluate(async () => {
    const api = window.__GAME_API__;
    await api.startRoguelike('AUDIT-PLAIN', {chooseKit:true, biomeId:'CORROSIVE'});
    api.chooseStarter('storm');
    api.setPaused(true);
    const d = window.__MININOITA__.dungeon, s = d.sim, w=s.world, p=d.wizard.player;
    const e = s.electromagnetism;
    const base={ depth:d.run.floor, biome:d.tower.biomeId, grammar:Boolean(d.tower.grammar),
      em:Boolean(e), idleAware:e?.drivenOnly, light:api.getLightingState() };
    const timedTicks = n => {
      const times = [];
      for (let i = 0; i < n; i++) {
        const begin=performance.now();
        api.stepTicks(1);
        times.push(performance.now()-begin);
      }
      times.sort((a,b)=>a-b);
      return { p50:times[n>>1], p95:times[Math.ceil(n*.95)-1] };
    };
    api.stepTicks(4);
    const idleStepMs=timedTicks(12);
    const measure = (kind, fn) => {
      const q=d.biomeContraptions.pressure.find(a=>a.d.kind===kind);
      if (!q) throw Error('Missing live generated ' + kind);
      const v=q.d;
      p.x=v.x-3;p.y=v.y-6;d.camera.snap(w,p.x+3,p.y+6);d.updateWindow();
      return fn(v);
    };
    const blower = measure('blower', v=>{
      const activate=d.enter();
      api.stepTicks(7);
      const value=s.airflow.velocityX(v.outletX,v.outletY);
      const pressure=s.airflow.pressureAt(v.outletX,v.outletY);
      const count=s.airflow.devices.fans, deactivate=d.enter(), remaining=s.airflow.devices.fans;
      return {activate,deactivate,count,pressure,value,remaining};
    });
    const sluice = measure('sluice', v=>{
      const cell = v.outletY*w.width+v.outletX;
      const before=w.mat[cell], count=s.particles.count;
      const release=d.enter();
      return {before,after:w.mat[cell],release,parcels:s.particles.count-count};
    });
    const target=d.enemies.audioTargets.find(t=>t.magneticArmor&&!t.dead) ?? d.enemies.audioTargets[0];
    if (!target) throw Error('Production generation provided no target');
    const x=Math.floor(target.x+target.width/2), y=Math.floor(target.y+target.height/2);
    p.x=x-22;p.y=y-4;d.camera.snap(w,p.x+3,p.y+6);d.updateWindow();
    const control=target.lastFluxHit;
    // Fixture uses actual world materials, while the seeded enemy and tick pipeline remain production.
    for (let j = y - 6; j < y - 1; j++)
      for (let i = x - 2; i <= x + 2; i++) s.brush(i,j,0,51); // AC_COIL
    if (!target.magneticArmor) s.brush(x,Math.floor(target.y+target.height),0,49); // MAGNET
    const centres=[];
    const hp=target.hp;
    for(let tick=0;tick<15;tick++){
      api.stepTicks(1);
      const tx=target.x+target.width/2,ty=target.y+target.height/2;
      const {rate}=e.magnetic.flux({x0:tx-2,y0:ty-2,x1:tx+2,y1:ty+2});
      centres.push(Math.abs(rate));
      if(target.lastFluxHit>control)break;
    }
    const emTimes = [], stepFields = e.stepFields.bind(e);
    e.stepFields = sim => {
      const begin=performance.now();
      const result=stepFields(sim);
      emTimes.push(performance.now()-begin);
      return result;
    };
    const poweredStepMs=timedTicks(8);
    e.stepFields = stepFields;
    emTimes.sort((a,b)=>a-b);
    const fieldOperatorMs={p50:emTimes[emTimes.length>>1], p95:emTimes.at(-1), samples:emTimes.length};
    return { ...base, blower, sluice, idleStepMs, poweredStepMs, fieldOperatorMs,
      overload:{ hp,before:control,after:target.lastFluxHit,hpAfter:target.hp,
        sources:e.magnetic.sources, peakFlux:Math.max(...centres), fixture:'AC_COIL paint, production enemy',
        magneticArmor:target.magneticArmor } };
  });
  const f=report.fields;
  assert.ok(f.grammar && f.depth===1 && f.em && f.idleAware, JSON.stringify(f));
  assert.ok(f.blower.activate && f.blower.deactivate && f.blower.count===1 && f.blower.remaining===0 &&
    f.blower.value>.08, JSON.stringify(f.blower));
  assert.ok(f.sluice.release && f.sluice.before!==f.sluice.after && f.sluice.parcels>0, JSON.stringify(f.sluice));
  assert.ok(f.overload.sources>0 && f.overload.peakFlux>.28 &&
    f.overload.after>f.overload.before && f.overload.hpAfter<f.overload.hp, JSON.stringify(f.overload));

  const phone=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:2});
  await phone.goto(launch.resolvedUrls.local[0] + '?native=android&touch=1&skipBench=1');
  await phone.waitForFunction(() => window.__GAME_API__);
  await phone.evaluate(async () => {
    const api=window.__GAME_API__;
    await api.startRoguelike('AUDIT-PLAIN',{chooseKit:true,biomeId:'CORROSIVE'});api.chooseStarter('storm');
  });
  report.portrait=await phone.evaluate(() => {
    const w=document.querySelector('#world'), bounds=w.getBoundingClientRect();
    return { width:innerWidth, height:innerHeight, logical:[w.width,w.height],
      coverage:bounds.height/innerHeight, squares:bounds.height/w.height/(bounds.width/w.width) };
  });
  const p=report.portrait;
  assert.ok(p.coverage>.53 && Math.abs(1-p.squares)<.02 && p.logical[1]>400, JSON.stringify(p));
  console.log(JSON.stringify(report,null,2));
  if (process.argv[2]) await writeFile(process.argv[2],JSON.stringify(report,null,2)+'\n');
} finally { await browser?.close(); await new Promise(r=>launch.httpServer.close(r)); }
