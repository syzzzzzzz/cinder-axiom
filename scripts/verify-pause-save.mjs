// Production IndexedDB/Continue round-trip. Delay or reject the actual encoder reply, not game state.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { writeFile } from 'node:fs/promises';
import tools from './audio-browser.cjs';
import { waitForGame } from './browser-ready.mjs';

const server = await preview({build:{outDir:process.env.FLOW_DIST||'dist'},
  preview:{host:'127.0.0.1',port:0}});
const browser = await chromium.launch({executablePath:tools.audioBrowser(chromium),
  args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const spin = async (predicate,label,seconds=80) => {
  const end = Date.now()+seconds*1000;
  do {
    if (await predicate()) return;
    await new Promise(resolve => setTimeout(resolve,90));
  } while(Date.now()<end);
  throw Error(label);
};
const rows = [];
async function sample(mode) {
  const ctx = await browser.newContext({viewport:{width:1280,height:720}}), errors = [];
  try {
    async function open() {
      const page = await ctx.newPage();
      page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(hold => {
        localStorage.setItem('cinder.onboarding.v1','done');
        const RealWorker = window.Worker;
        window.__pauseSaveProbe = { created:0, received:0, hold, delayed:null };
        window.Worker = class extends RealWorker {
          constructor(source,options) {
            super(source,options);
            if (!String(source).includes('DungeonEncoder.worker')) return;
            const p=window.__pauseSaveProbe, prop=Object.getOwnPropertyDescriptor(RealWorker.prototype,'onmessage');
            p.created++;
            Object.defineProperty(this,'onmessage',{
              get:()=>prop.get.call(this),
              set:handler=>prop.set.call(this,event=>{
                p.received++;
                if (p.hold && !p.delayed) {
                  p.delayed=(reject=false)=>{
                    p.delayed=null;
                    p.hold=false;
                    handler.call(this,reject?new MessageEvent('message',{data:new Uint8Array(0)}):event);
                  };
                } else handler.call(this,event);
              }),
            });
          }
        };
      },mode!=='normal');
      const time=new Date('2026-01-02T00:00:00Z');
      await page.clock.install({time});
      await page.clock.pauseAt(new Date(+time+1000));
      await page.goto(server.resolvedUrls.local[0]+'?skipBench=1');
      await waitForGame(page);
      return page;
    }
    let page = await open();
    const advance = async n => {
      for(let i=0;i<n;i++) await page.clock.fastForward(18);
    };
    const act = async selector => {
      const box=await page.locator(selector).boundingBox();
      assert.ok(box&&box.width&&box.height,selector);
      await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
    };
    const snap=()=>page.evaluate(()=>{
      const d=window.__MININOITA__.dungeon,w=d.wizard;
      return {seed:d.run.seed,run:d.run.campaign?.id,depth:d.run.floor,tick:d.sim.ticks,x:w.player.x,y:w.player.y,
        casts:w.wands.casts,hp:w.player.hp};
    });
    const info=()=>page.evaluate(()=>{
      const p=window.__pauseSaveProbe;
      const status=document.querySelector('#pauseCheckpointStatus')?.dataset.saveState;
      return {created:p.created,received:p.received,held:!!p.delayed,status};
    });
    const committed=()=>page.evaluate(async()=>{
      const blob=await new Promise((resolve,reject)=>{
        const req=indexedDB.open('cinder-axiom-dungeon',1);
        req.onupgradeneeded=()=>req.result.createObjectStore('checkpoints');
        req.onerror=()=>reject(req.error);
        req.onsuccess=()=>{
          const db=req.result,read=db.transaction('checkpoints').objectStore('checkpoints').get('current');
          read.onsuccess=()=>{db.close();resolve(read.result);};
          read.onerror=()=>{db.close();reject(read.error);};
        };
      });
      if(!blob)return '';
      return [...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))]
        .map(c=>c.toString(16).padStart(2,'0')).join('');
    });
    async function pause() {
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#hubPauseLayer').isVisible(),true);
      assert.equal((await info()).status,'saving');
    }
    await act('#hubUtility');
    await page.locator('#hubSeed').fill('AUDIT-PLAIN');
    await act('#hubRun button[type=submit]');
    for(let i=0;i<90&&!(await page.locator('#runKitPicker[open]').count());i++){
      await page.clock.fastForward(17);
      await new Promise(resolve=>setTimeout(resolve,90));
    }
    await act('#runKitPicker [data-starter-kit=oil]');
    await advance(16);
    await page.evaluate(()=>window.__GAME_API__.setLightingBackend('legacy'));
    const first=await snap();
    await pause();
    await spin(async()=>{
      await advance(3);
      const x=await info();
      return mode==='normal'?x.status==='saved':x.held;
    },'first real encoder reply');
    const firstHash=await committed();
    await act('#hubResume');
    await page.clock.fastForward(250);
    await page.keyboard.down('d');
    await advance(10);
    await page.keyboard.up('d');
    await page.keyboard.press('c');
    await spin(async()=>{await advance(1);return (await snap()).casts>first.casts;},'real cast');
    const second=await snap();
    await pause();
    const overlapping=await info();
    let expected=second, abandoned=null;
    if(mode==='restart'){
      // Both in-flight and trailing old intents must be rejected, even if the seed is the same.
      await act('#hubRestart');
      await spin(async()=>{
        await advance(2);
        return page.evaluate(id=>{
          const d=window.__MININOITA__.dungeon,s=window.__GAME_API__.getState();
          return d.run.campaign?.id && d.run.campaign.id!==id && s.state==='playing' && !s.loading;
        },second.run);
      },'fresh same-seed restart');
      assert.equal((await info()).created,1);
      await page.evaluate(()=>window.__pauseSaveProbe.delayed(false));
      await spin(async()=>{await advance(3);return (await info()).status==='idle';},'reject abandoned trailing save');
      abandoned={writer:await info(),hash:await committed()};
      assert.equal(abandoned.writer.created,1);
      assert.equal(abandoned.hash,firstHash,'old encoder reply committed after restart');
      await advance(16);
      expected=await snap();
      assert.notEqual(expected.run,second.run);
      await pause();
    }else if(mode!=='normal') {
      assert.equal(overlapping.created,1,'two encoder workers at once');
      await page.evaluate(reject=>window.__pauseSaveProbe.delayed(reject),mode==='reject');
    }
    await spin(async()=>{
      await advance(3);
      const x=await info();
      return x.status==='saved'&&x.created>=2&&x.received>=2;
    },'latest explicit pause commit');
    const hash=await committed(), writer=await info();
    assert.ok(hash&&hash!==firstHash);
    // New document and real Continue; the encoder worker and in-memory world have been destroyed.
    await page.close();
    page=await open();
    await page.locator('#hubContinue').waitFor({state:'visible',timeout:80000});
    await act('#hubContinue');
    await spin(()=>page.evaluate(()=>window.__MININOITA__.dungeon.run.seed==='AUDIT-PLAIN'&&
      window.__MININOITA__.dungeon.layout?.spawn),'cold Continue');
    const restored=await snap();
    const row={mode,first,second,expected,abandoned,overlapping,writer,hash,restored,errors};
    console.log('PAUSE_SERIAL',JSON.stringify(row));
    return row;
  } finally {
    await ctx.close();
  }
}
try {
  for(const mode of ['normal','hold','reject','restart'])rows.push(await sample(mode));
  if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(rows,null,2));
  for(const row of rows){
    assert.deepEqual(row.errors,[]);
    assert.ok(row.second.tick>row.first.tick&&row.second.casts>row.first.casts);
    assert.notEqual(row.second.x,row.first.x);
    assert.equal(row.writer.status,'saved');
    assert.deepEqual(row.restored,row.expected,'last explicit pause must be cold-restorable');
  }
}finally{
  await browser.close();
  await new Promise(resolve=>server.httpServer.close(resolve));
}
