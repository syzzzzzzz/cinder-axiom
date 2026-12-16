// Software-browser E2E of real production factories with labelled assisted positioning and boss stimulus.
// Never edits the run depth, forces a boss phase, replaces a factory, swaps the renderer, or replays input to restore.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import tools from './audio-browser.cjs';

const dist = process.env.FLOW_DIST || 'dist';
// Opt in to the Depth 1–6 gear and contract journey; keep the original save gate unchanged.
const progression = process.env.FLOW_PROGRESSION === '1';
const runner = await preview({ build:{outDir:dist}, preview:{host:'127.0.0.1',port:0,open:false} });
let browser;
const results = [];
const seed = 'AUDIT-PLAIN';
async function until(check, message, timeout = 30000) {
  const end = Date.now()+timeout;
  do {
    if (await check()) return;
    await new Promise(resolve=>setTimeout(resolve,60));
  } while(Date.now()<end);
  throw new Error(message);
}
try {
  browser = await chromium.launch({executablePath:tools.audioBrowser(chromium),
    args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const ctx = await browser.newContext({viewport:{width:1280,height:780}});
  const clock = new Date('2026-01-01T00:00:00Z');
  const errors = [];
  const attach = async () => {
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(30000);
    await page.clock.install({time:clock});
    await page.clock.pauseAt(new Date(+clock+2000));
    await page.addInitScript(() => localStorage.setItem('cinder.onboarding.v1','done'));
    await page.goto(runner.resolvedUrls.local[0]+'?skipBench=1');
    await until(()=>page.evaluate(()=>!!window.__GAME_API__), 'App boot did not complete');
    return page;
  };
  let page = await attach();
  const step = async (count=1) => {
    const state = await page.evaluate(n=>window.__GAME_API__.stepTicks(n),count);
    await page.clock.fastForward(17);
    return state;
  };
  const click = async (selector, frame = true) => {
    const a = await page.locator(selector).first().boundingBox();
    assert.ok(a && a.width>0 && a.height>0,'Not visible: '+selector);
    await page.mouse.click(a.x+a.width/2,a.y+a.height/2);
    if (frame) await page.clock.fastForward(17);
  };
  async function dismissBossIntro(label) {
    const intro = page.locator('#storyScene[open]');
    await intro.waitFor({state:'visible'});
    const ticks = await page.evaluate(()=>window.__GAME_API__.getState().ticks);
    assert.equal((await step(2)).ticks,ticks,label+' freezes physics during the intro');
    await click('#skipStory');
    await intro.waitFor({state:'detached'});
    assert.equal((await step(2)).ticks,ticks+2,label+' resumes physics after Skip');
    console.log(JSON.stringify({stage:'boss intro dismissed',label,ticks,resumed:ticks+2}));
  }
  await page.evaluate(seed=>window.__GAME_API__.startRoguelike(seed,{chooseKit:true}),seed);
  await click('#runKitPicker [data-starter-kit=oil]');
  console.log(JSON.stringify({stage:'real production entry',seed}));
  await page.evaluate(()=>window.__GAME_API__.setPaused(true));
  await step(2);
  const floor = async () => page.evaluate(()=>{
    const d=window.__MININOITA__.dungeon;
    return {depth:d.run.floor, state:d.run.state, layout:d.layout.title, boss:d.boss?.snapshot(), debug:d.run.debugAssisted,
      tower:!!d.tower, devices:d.tower?.biomeDevices?.length??0};
  });
  const pose = async (x,y) => page.evaluate(({x,y})=>{
    const d=window.__MININOITA__.dungeon,p=d.wizard.player;
    p.x=x;p.y=y;p.vx=0;p.vy=0;
    d.camera.snap(d.sim.world,x+3,y+6);
    d.updateWindow();
  },{x,y});
  const press = async key => {
    await page.keyboard.press(key);
    await page.clock.fastForward(17);
  };
  let previous = '';
  function currentDigest() {
    return page.evaluate(async () => {
      const bytes = await new Promise((resolve, reject) => {
        const req = indexedDB.open('cinder-axiom-dungeon',1);
        req.onerror = () => reject(req.error);
        req.onupgradeneeded = () => req.result.createObjectStore('checkpoints');
        req.onsuccess = () => {
          const db = req.result, tx = db.transaction('checkpoints'), row = tx.objectStore('checkpoints').get('current');
          row.onerror = () => reject(row.error);
          tx.oncomplete = () => { db.close(); resolve(row.result); };
        };
      });
      if (!bytes) return '';
      const payload = await bytes.arrayBuffer();
      window.__cinderSaveProbe = payload;
      return [...new Uint8Array(await crypto.subtle.digest('SHA-256', payload))]
        .map(x => x.toString(16).padStart(2,'0')).join('');
    });
  }
  const fingerprint = () => page.evaluate(async () => {
    const d=window.__MININOITA__.dungeon, w=d.sim.world, wizard=d.wizard;
    const worldLanes=['mat','flags','burn','charge','life','moisture','acidStrength','flowDir','temp','tempFraction',
      'phaseHeat','colorRGBA','lightMetaRGBA','bgColorRGBA'];
    async function digest(v) {
      return [...new Uint8Array(await crypto.subtle.digest('SHA-256',v))]
        .map(x=>x.toString(16).padStart(2,'0')).join('');
    }
    const world={};
    for(const k of worldLanes) world[k]=await digest(w[k]);
    return { tick:d.sim.ticks, floor:d.run.floor, layout:d.layout.title, seed:d.run.seed, state:d.run.state,
      gold:d.run.gold, hp:wizard.player.hp, capacity:wizard.player.maxHp, weapon:wizard.wands.slots,
      selected:wizard.wands.selected, parts:d.run.parts, world,
      oxy:await digest(d.sim.atmosphere.oxygen), wind:await digest(d.sim.airflow.vy),
      boss:d.boss?.snapshot() ?? null, pose:[wizard.player.x,wizard.player.y],
      mutators:[...d.run.mutatorIds], blastRadiusScale:d.sim.explosions.radiusScale,
      archetype:d.run.archetype ?? null, visited:d.run.workshopVisited, debug:d.run.debugAssisted };
  });
  async function saveAndCold(label,depth) {
    await page.evaluate(()=>window.__GAME_API__.setPaused(true));
    const expected = await fingerprint();
    console.log(JSON.stringify({stage:'save requested',label,depth,tick:expected.tick}));
    assert.equal(expected.floor,depth);
    assert.ok(expected.weapon[0].rig && expected.parts && !expected.debug);
    await press('Escape'); // Production pause requests a new autosave.
    let hash='';
    await until(async () => {
      await page.clock.fastForward(85);
      hash = await currentDigest();
      return hash.length===64 && hash!==previous;
    },'No new committed PHS3 save for '+label, 45000);
    previous=hash;
    if (process.env.SAVE_PROBE_DIR) {
      const data = await page.evaluate(() => {
        const b = new Uint8Array(window.__cinderSaveProbe);
        let raw = '';
        for (let i = 0; i < b.length; i += 16384) raw += String.fromCharCode(...b.subarray(i, i + 16384));
        return btoa(raw);
      });
      await writeFile(process.env.SAVE_PROBE_DIR + '/stage-' + results.length + '.phs3', Buffer.from(data, 'base64'));
    }
    console.log(JSON.stringify({stage:'save committed',label,hash}));
    await page.close(); // A fresh page has a new host and no old simulation objects.
    page=await attach();
    await page.locator('#hubContinue').waitFor({state:'visible'}).catch(async error => {
      const status = await page.locator('#hubSaveStatus').evaluate(e=>({text:e.textContent, ...e.dataset}));
      throw new Error(JSON.stringify({label,status}),{cause:error});
    });
    await click('#hubContinue',false);
    await until(()=>page.evaluate(({depth,seed})=>{
      const d=window.__MININOITA__?.dungeon;
      return d?.run?.floor===depth && d.run.seed===seed && !!d.layout;
    },{depth,seed}), 'Continue did not restore '+label);
    assert.equal(await page.locator('#storyScene[open]').count(),0,label+' does not replay an intro');
    const observed=await fingerprint();
    assert.deepEqual(observed,expected,label);
    const result={label,depth,tick:observed.tick,layout:observed.layout,phs3Sha256:hash,
      matchingWorldLanes:Object.keys(observed.world).length,oxygenAndWindMatch:true,hostStateMatch:true,
      weapon:observed.weapon.map(a=>a.rig??a.projectile),parts:observed.parts.counts,
      ...(progression ? {mutators:observed.mutators, radius:observed.blastRadiusScale,
        affixes:observed.weapon.map(a=>a.affix??null), programs:observed.weapon.map(a=>a.program??null)} : {}),
      boss:observed.boss && {hp:observed.boss.hp,phase:observed.boss.phase}};
    results.push(result);
    console.log(JSON.stringify(result));
  }
  await click('#riggingDock [data-rig=bench]');
  await click('#rigging-bench [data-part=oil]');
  await click('#rigging-bench [data-rig-action=close]');
  assert.equal(await page.evaluate(()=>window.__MININOITA__.wizard.wands.slots[0].rig.PAYLOAD),'oil');
  await saveAndCold('first floor workshop',1);
  async function portal(key) {
    const r = await page.evaluate(key=>{
      const d=window.__MININOITA__.dungeon;
      return key?d.tower.cathedral.portals[key]:d.layout.exit;
    },key);
    await pose(r.x+3,r.y+3);
    await press('e');
    return floor();
  }
  const pactIds = () => page.evaluate(() => [...window.__MININOITA__.dungeon.run.mutatorIds]);
  const earned = [];
  async function collectRelic(name, affix) {
    const q = await page.evaluate(name => {
      const d = window.__MININOITA__.dungeon;
      const q = d.gear.items.find(item => item.beacon && item.wand?.name === name);
      return q && { x:q.x, y:q.y, affix:q.wand.affix };
    }, name);
    assert.ok(q, 'Missing real floor drop: ' + name);
    assert.equal(q.affix, affix);
    await pose(q.x-3,q.y-6);
    await press('e');
    const r = await page.evaluate(({name,affix}) => {
      const d = window.__MININOITA__.dungeon, w = d.wizard.wands;
      const slot = w.slots.findIndex(item => item.name === name && item.affix === affix);
      return {depth:d.run.floor, slot, equipped:w.selected === slot, frames:w.slots.slice(0,2).map(s=>s.rig),
        taken:!d.gear.items.some(item=>item.wand?.name === name)};
    }, {name,affix});
    assert.ok(r.slot >= 2 && r.equipped && r.taken, JSON.stringify(r));
    assert.equal(r.frames[0].CHASSIS, 'jet');
    assert.ok(r.frames[1]);
    earned.push({name,affix,...r});
    console.log(JSON.stringify({stage:'actual relic pickup',...earned.at(-1)}));
  }
  async function selectPacts(ids) {
    for (const id of ids) await click('#depthPacts [data-pact=' + id + ']');
    for (const id of ids) {
      assert.equal(await page.locator('#depthPacts [data-pact=' + id + ']').getAttribute('aria-pressed'), 'true');
    }
  }
  async function descend(ids = []) {
    assert.equal((await floor()).state,'rest');
    if (progression) await selectPacts(ids);
    await click('#rewardGrid button:not([disabled])');
    await click('#descendFloor');
    await page.locator('.floor-loading').waitFor({state:'detached'});
    await page.evaluate(()=>window.__GAME_API__.setPaused(true));
    await step(2);
    if (progression && ids.length) assert.deepEqual((await pactIds()).sort(), [...ids].sort());
  }
  await portal();
  await descend(['VOLATILE_PRESSURE']);
  if (progression) await collectRelic('油纹引火杖','OIL_SIGIL');
  await saveAndCold('second floor',2);
  await portal();
  await descend(['VOLATILE_PRESSURE']);
  const main = await floor();
  assert.equal(main.depth,3);
  assert.ok(main.tower&&!main.boss,'normal Depth 3 map must precede mandatory boss hall');
  if (progression) {
    await collectRelic('磁葬感应杖','FLUX_WAKE');
    const inspect = () => page.evaluate(() => {
      const w = window.__MININOITA__.wizard.wands;
      return { program:w.slots[3].program, donor:w.slots[2].program, affix:w.slots[3].affix, casts:w.casts };
    });
    const before = await inspect();
    await click('#riggingDock [data-rig=bench]');
    await page.locator('#rigging-bench[data-page=relics]').waitFor({state:'visible'});
    await click('#rigging-bench [data-program-preset=copy-2]');
    const borrowed = await inspect();
    assert.deepEqual(borrowed.program, before.donor);
    assert.equal(borrowed.affix, 'FLUX_WAKE');
    await click('#rigging-bench [data-program-preset=copy-3]');
    await click('#rigging-bench [data-rig-action=close]');
    assert.deepEqual(await inspect(), before);
    console.log(JSON.stringify({stage:'workshop borrows sequence without changing affix', borrowed}));
  }
  await saveAndCold('third floor route',3);
  await portal();
  await page.evaluate(()=>window.__GAME_API__.setPaused(true));
  const open = await floor();
  assert.equal(open.layout,'法拉第熔核'); assert.equal(open.boss.maxHp,330);
  await dismissBossIntro('Depth 3 Faraday');
  assert.equal((await portal('abyss')).state,'playing','boss gates closed before victory');
  const anchors=open.boss.anchors;
  for(const a of anchors) {
    await pose(a.x-18,a.y-12);
    await press('e'); // Real player interaction installs an actual coil in its socket.
  }
  const protectedHP=await page.evaluate(()=>{
    const b=window.__MININOITA__.dungeon.boss;
    b.core.hurt(500,'SPARK_BOLT');
    return b.hp;
  });
  assert.equal(protectedHP,330,'physical shield blocks a designated test attack');
  await pose(772,680);
  for(let i=0;i<12&&(await floor()).boss.phase===1;i++)await step(30);
  const storm = await floor();
  assert.equal(storm.boss.phase,2,JSON.stringify(storm.boss));
  assert.ok(storm.boss.anchors.every(a=>a.induction>0&&a.broken));
  console.log(JSON.stringify({faraday:storm.boss.anchors,heldAgainstDirectDamage:protectedHP}));
  await saveAndCold('third floor live Faraday storm',3);
  await pose(790,670);
  await press('e'); // Real magnetic return counter; no writing phase/HP.
  await pose(758,677);
  for(let i=0;i<16&&(await floor()).boss.phase===2;i++)await step(20);
  const recovered=await floor();
  assert.equal(recovered.boss.phase,3,JSON.stringify(recovered.boss));
  assert.equal(recovered.boss.recovered,'磁反制');
  await page.evaluate(()=>window.__MININOITA__.dungeon.boss.core.hurt(330,'SPARK_BOLT'));
  assert.equal((await floor()).boss.dead,true);
  await portal('abyss');
  await descend(['VOLATILE_PRESSURE']);
  await dismissBossIntro('Depth 4 Crucible');
  if (progression) await collectRelic('炽印熔心杖','CINDER_OATH');
  await saveAndCold('fourth floor active Crucible',4);
  assert.equal((await portal('victory')).state,'playing','no end branch before final boss');
  // Controlled damage stimuli use the production damage/defeat callbacks, never mutate run/phase.
  await page.evaluate(()=>{
    const b=window.__MININOITA__.dungeon.boss;
    for(let i=0;i<20&&b.shellHp;i++)b.core.hurt(12,'法杖','ACID_FLASK');
    if(b.shellHp)throw new Error('Production acid failed to strip Crucible shell');
    b.core.hurt(1300,'SPARK_BOLT');
    if(!b.dead)throw new Error('Production boss did not record defeat');
  });
  const choice=await portal('abyss');
  assert.equal(choice.depth,4);assert.equal(choice.state,'choice');
  assert.ok(await page.locator('#finishRun').isVisible()&&await page.locator('#enterAbyss').isVisible());
  assert.equal(await page.evaluate(()=>localStorage.getItem('mininoita:last-core-run')),null);
  await click('#finishRun');
  const archived=await page.evaluate(()=>JSON.parse(localStorage.getItem('mininoita:last-core-run')));
  assert.equal(archived.floor,4);
  // The genuine D4 save remains the branch point: restore once more, then choose the other button.
  await page.close(); page=await attach(); await page.locator('#hubContinue').waitFor({state:'visible'});
  await click('#hubContinue',false);
  await until(()=>page.evaluate(()=>window.__MININOITA__?.dungeon.run.floor===4),'D4 branch checkpoint not restored');
  await page.evaluate(()=>{
    const b=window.__MININOITA__.dungeon.boss;
    b.core.hurt(300,'ACID_FLASK'); b.core.hurt(1300,'SPARK_BOLT');
  });
  assert.equal((await portal('victory')).state,'choice');
  if (progression) await selectPacts(['VOLATILE_PRESSURE']);
  await click('#enterAbyss');
  await page.locator('.floor-loading').waitFor({state:'detached'});
  const abyss=await floor();
  assert.equal(abyss.depth,5);assert.equal(abyss.state,'playing');
  if (progression) {
    assert.deepEqual(await pactIds(), ['VOLATILE_PRESSURE']);
    await portal();
    await click('#depthPacts [data-pact=skip]');
    const pair = await page.locator('#depthPacts [data-pact]:not([data-pact=skip])')
      .evaluateAll(nodes => nodes.slice(0,2).map(n => n.dataset.pact));
    assert.equal(new Set(pair).size, 2);
    await descend(pair);
    await saveAndCold('sixth floor with two contracts',6);
  }
  assert.deepEqual(errors,[]);
  const report={browser:browser.version(),dist,seed,assistance:'pose and controlled combat stimuli; no factory or save mock',
    rounds:results, ...(progression ? {earned} : {}), branches:{ archived:archived.floor, abyss:abyss.depth },errors};
  if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({pass:true,floors:progression?[1,2,3,4,5,6]:[1,2,3,4],coldSaves:results.length,branches:report.branches}));
} finally {
  await browser?.close();
  await new Promise(resolve=>runner.httpServer.close(resolve));
}
