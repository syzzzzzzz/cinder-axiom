// Verify the actual game UI and the telemetry receiver using synthetic local events only.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { makeServer } from '../server/telemetry-server.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const dir=resolve(process.argv[2]??join(root,'artifacts','phase-7d-browser'));
const scratch=await mkdtemp(join(tmpdir(),'mininoita-7d-'));
const file=join(scratch,'test.jsonl'), token=randomBytes(24).toString('hex');
const report={status:'running',fixture:'synthetic loopback QA; not real players',results:{},errors:[]};
const posts=[];
await mkdir(dir,{recursive:true});
let server,browser,page,receiver;
try{
  receiver=makeServer({file,token});
  receiver.listen(0,'127.0.0.1');await once(receiver,'listening');
  server=await createServer({root,logLevel:'error',server:{
    host:'127.0.0.1',port:0,hmr:false,headers:{'X-MiniNoita-Telemetry':'1'},
    proxy:{'/api':{target:'http://127.0.0.1:'+receiver.address().port,changeOrigin:false}},
  }});
  await server.listen();
  const url='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[
    '--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
  ]});
  page=await browser.newPage({viewport:{width:1360,height:950},acceptDownloads:true});
  page.on('pageerror',e=>report.errors.push(e.message));
  page.on('response',r=>{if(r.request().method()==='POST'&&r.url().endsWith('/api/telemetry'))posts.push(r.status());});
  await page.goto(url);
  await page.waitForFunction(()=>typeof window.__GAME_API__?.chooseStarter==='function',null,{timeout:60000});
  const api=(name,...args)=>page.evaluate(([k,v])=>window.__GAME_API__[k](...v),[name,args]);
  const privacy = page.locator('#hubTelemetry details');
  await privacy.locator('summary').click();
  const optIn = privacy.getByRole('checkbox');
  assert.equal(await optIn.isChecked(), false);
  await optIn.check();
  await privacy.locator('summary').click();
  await api('setLightingBackend','legacy');
  report.graphics=await api('getRendererInfo');
  assert.equal(report.graphics.hardwareAccelerated,false);
  const startFromMenu=async kit=>{
    await page.locator('[data-page="run"]').click({force:true,timeout:60000});
    await page.locator('#hubUtility').click();
    await page.locator('#hubSeed').fill(kit==='oil'?'PHASE7D-SYNTHETIC':'STORM-QA');
    await page.locator('#hubRun button[type=submit]').click({force:true,timeout:60000});
    assert.equal(await page.locator('#runKitPicker').isVisible(),true);
    const start=await api('getState');
    assert.equal(start.waitingForStarter,true);assert.equal(start.paused,true);
    assert.equal((await api('stepTicks',2)).ticks,start.ticks);
    if(kit==='oil')await page.screenshot({path:join(dir,'7d-starter-choice.png'),timeout:90000});
    await page.locator('[data-starter-kit="'+kit+'"]').click({force:true,timeout:60000});
    assert.equal(await page.locator('#runKitPicker').isVisible(),false);
    return page.evaluate(()=>window.__MININOITA__.wizard.wands.slots.map(w=>({
      trigger:w.modifier, carrier:w.projectile, amplifier:w.amplifier,
    })));
  };
  const oil=await startFromMenu('oil');
  assert.deepEqual(oil.map(w=>w.carrier),['SPARK_BOLT','MINING_LASER']);
  assert.ok(await page.evaluate(()=>{
    const r=window.__MININOITA__.dungeon.run;
    return r.amplifiers.includes('OVERHEAT') && r.anvil.bottles.OIL===1;
  }));
  await page.evaluate(()=>{
    const d=window.__MININOITA__.dungeon, p=d.wizard.player;
    p.x=d.layout.exit.x+1;p.y=d.layout.exit.y+1;p.vx=p.vy=0;
  });
  await page.keyboard.press('KeyE');
  await page.waitForFunction(()=>window.__GAME_API__.getState().state==='rest',null,{timeout:20000});
  for(const id of ['modSlot','spellSlot'])assert.equal(await page.locator('#'+id).count(),1);
  assert.equal(await page.locator('#ampSlot').count(),1);
  await page.locator('#rewardGrid button').first().click({force:true,timeout:60000});
  const reward=await page.evaluate(()=>{
    const r=window.__MININOITA__.dungeon.run;
    return r.choices[r.selected].id;
  });
  await page.screenshot({path:join(dir,'7d-shrine-build.png'),timeout:90000});
  await page.locator('#descendFloor').click({force:true,timeout:60000});
  await page.locator('.floor-loading').waitFor({state:'detached'});
  assert.equal((await api('getState')).depth,2);

  const incident=await page.evaluate(()=>{
    const d=window.__MININOITA__.dungeon, p=d.wizard.player;
    const api=window.__GAME_API__;
    api.setPaused(true);
    p.hp=100;
    p.hurt(500,'测试落石');
    const protection={hp:p.hp, ticks:p.immunity, saved:p.protectionTicks};
    api.stepTicks(36);
    p.hurt(20,'测试碎晶');
    api.stepTicks(1);
    return {protection, state:d.run.state, chain:d.accidentReport().causalChain};
  });
  assert.deepEqual(incident.protection,{hp:1,ticks:36,saved:36});
  assert.equal(incident.state,'dead');assert(incident.chain.some(line=>line.includes('测试碎晶')));
  await page.waitForFunction(()=>!document.querySelector('#hubDeath').hidden,null,{timeout:60000});
  await page.screenshot({path:join(dir,'7d-death-recap.png'),timeout:90000});
  const restart=await page.evaluate(()=>{
    const d=window.__MININOITA__.dungeon, previous=d.run.seed, from=performance.now();
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyR'}));
    return {
      elapsedMs:performance.now()-from, changedSeed:previous!==d.run.seed,
      state:d.run.state, slots:d.wizard.wands.slots.length,
    };
  });
  assert(restart.changedSeed);assert.equal(restart.state,'playing');assert.equal(restart.slots,2);
  await api('setMode','MENU');
  const storm=await startFromMenu('storm');
  assert.deepEqual(storm.map(w=>w.carrier),['SPARK_BOLT','MINING_LASER']);
  assert.ok(await page.evaluate(()=>{
    const r=window.__MININOITA__.dungeon.run;
    return r.projectiles.includes('WATER_FLASK') && r.anvil.bottles.CRYO_GEL===1;
  }));
  await api('setMode','MENU');
  let rows=[];
  for(let i=0;i<40;i++){
    rows=await readFile(file,'utf8').then(s=>s.trim().split('\n').map(x=>JSON.parse(x)),()=>[]);
    if(rows.some(e=>e.kit==='storm')&&rows.some(e=>e.restartedWithin30s))break;
    await new Promise(done=>setTimeout(done,100));
  }
  assert(rows.some(e=>e.type==='run_start'&&e.kit==='oil'));
  assert(rows.some(e=>e.type==='run_start'&&e.kit==='storm'));
  assert(rows.some(e=>e.type==='shrine_pick'&&e.source==='shrine'&&e.pick===reward));
  assert(rows.some(e=>e.type==='player_death'&&e.depth===2));
  assert(rows.some(e=>e.type==='run_start'&&e.restartedWithin30s===true));
  assert(!JSON.stringify(rows).includes('PHASE7D-SYNTHETIC'));
  assert(posts.every(n=>n===204));
  const anon=await fetch(url+'/api/stats');
  assert.equal(anon.status,401);
  const stats=await fetch(url+'/api/stats',{headers:{Authorization:'Bearer '+token}}).then(r=>r.json());
  assert.equal(stats.restartedWithin30s.matched,1);
  report.results={oil,storm,reward,incident,restart,posts,stats};
  assert.deepEqual(report.errors,[]);
  report.status='passed';
  console.log('Verified starter kits, three slots, protection, restart, and loopback telemetry.');
}catch(error){
  report.status='failed';report.failure=error.stack??String(error);report.posts=posts;
  if(page)report.lastState=await page.evaluate(()=>window.__GAME_API__?.getState()).catch(()=>null);
  throw error;
}finally{
  await writeFile(join(dir,'browser-7d.json'),JSON.stringify(report,null,2)+'\n');
  try{await browser?.close();}finally{await server?.close();receiver?.close();}
  await rm(scratch,{recursive:true,force:true});
}
