import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import tools from './audio-browser.cjs';

const server = await preview({ build:{outDir:process.env.FLOW_DIST || 'dist'},
  preview:{ host:'127.0.0.1', port:0, open:false } });
let browser;
const audit = [];
try {
  browser = await chromium.launch({ executablePath:tools.audioBrowser(chromium),
    args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  for (const [width,height] of [[1280,720],[844,390],[915,412],[390,844]]) {
    const mobile = width < 1000;
    const ctx = await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,
      deviceScaleFactor:mobile?2:1});
    try {
      const page = await ctx.newPage(), errors = [];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
      const clockStart = new Date('2026-01-01T00:00:00Z');
      await page.clock.install({ time: clockStart });
      await page.clock.pauseAt(new Date(+clockStart + 1000));
      await page.addInitScript(() => localStorage.setItem('cinder.onboarding.v1','done'));
      await page.goto(server.resolvedUrls.local[0] + '?skipBench=1' + (mobile?'&native=android&touch=1':''));
      await page.waitForFunction(() => !!window.__GAME_API__);
      await page.evaluate(() => window.__GAME_API__.setLightingBackend('legacy'));
      const tap = async selector => {
        const box = await page.locator(selector).boundingBox();
        assert.ok(box, 'Missing visible ' + selector);
        const x=box.x+box.width/2,y=box.y+box.height/2;
        const hit = await page.evaluate(({x,y,selector})=>!!document.elementFromPoint(x,y)?.closest(selector),
          {x,y,selector});
        assert.ok(hit,'Intercepted '+selector);
        if(mobile) await page.touchscreen.tap(x,y); else await page.mouse.click(x,y);
      };
      await page.evaluate(() =>
        window.__GAME_API__.startRoguelike('AUDIT-PLAIN',{biomeId:'CORROSIVE',chooseKit:true}));
      await page.locator('#runKitPicker[open] [data-starter-kit=oil]').waitFor({state:'visible'});
      await tap('#runKitPicker [data-starter-kit=oil]');
      await page.clock.fastForward(51);
      assert.equal(await page.locator('body').getAttribute('data-mode'),'ROGUELIKE');
      // Fixed game clock for the labelled test fixture. Controls remain real DOM input.
      const fixture = await page.evaluate(() => {
        const d=window.__MININOITA__.dungeon, {player:p,wands}=d.wizard;
        const w=d.sim.world;
        const slot = wands.slots[0]; wands.select(0);
        if (!wands.setRig(0,{...slot.rig,PAYLOAD:'oil'})) throw Error('oil fixture');
        p.growHealth(24); p.hurt(30,'落石');
        wands.slots[0].heat=77;
        // Place a real 5x4 patch in existing empty air on the settled player's adjacent floor.
        // Never paint through a wall, alter support masonry, or give the test free tank contents.
        const foot=Math.round(p.y+12),cx=Math.floor(p.x+3),oy=foot-4;
        const support=new Set([1,9,15,32,54]);
        const ox=[cx+7,cx-11,cx+10,cx-14].find(a=>{
          for(let x=a;x<a+5;x++){
            if(!support.has(w.mat[foot*w.width+x]))return false;
            for(let y=oy;y<foot;y++)if(w.mat[y*w.width+x]!==0)return false;
          }
          return true;
        });
        if(ox===undefined)throw Error('Missing accessible floor for oil fixture');
        let created=0;
        for(let y=oy;y<foot;y++)for(let x=ox;x<ox+5;x++){
          w.set(x,y,5);if(w.mat[y*w.width+x]===5)created++;
        }
        window.qaOilFixture={ox,oy};
        return {max:p.maxHp,hp:p.hp,wound:p.resources.wound,player:[p.x,p.y],grounded:p.grounded,
          patch:{ox,oy,foot,created,support:w.mat[foot*w.width+ox]}};
      });
      const compact = mobile && width > height;
      for (let i=0; i<9; i++) await page.clock.fastForward(17);
      const fill=compact?'#touch-controls [data-touch-id=interact][data-field=fill]':'#riggingDock [data-rig=fill]';
      const tank = () => page.evaluate(() => {
        const d=window.__MININOITA__.dungeon,{player:p,wands}=d.wizard,w=d.sim.world,slot=wands.slots[0];
        let oil=0;for(let i=0;i<w.mat.length;i++)if(w.mat[i]===5)oil++;
        const meter=document.getElementById('payloadLevel'),reserve=slot.oilReserve??0,aliquot=slot.aliquot??0;
        return {tick:d.sim.ticks,oil,reserve,aliquot,total:reserve+aliquot,level:meter.value,capacity:meter.max,
          casts:wands.casts,selected:wands.selected,payload:slot.rig?.PAYLOAD,player:[p.x,p.y]};
      });
      const before=await tank();
      assert.equal(fixture.grounded,true);assert.equal(fixture.patch.created,20);
      assert.equal(before.selected,0);assert.equal(before.payload,'oil');
      assert.equal(before.reserve,12);assert.equal(before.aliquot,0);assert.equal(before.level,before.total);
      assert.equal(before.capacity,24);
      await tap(fill);
      const filled=await tank(),delta=filled.aliquot-before.aliquot;
      // The clock is paused: no CA tick can move, evaporate, ignite or otherwise consume oil.
      assert.equal(filled.tick,before.tick);assert.equal(filled.reserve,before.reserve);
      assert.ok(delta>0);assert.equal(before.oil-filled.oil,delta);
      assert.equal(filled.total-before.total,delta);assert.equal(filled.total,before.capacity);
      assert.equal(filled.casts,before.casts);
      // A repeated real pointer action at full capacity must neither vacuum material nor increase the tank.
      // On compact touch the still-visible action is revalidated by the normal context dispatcher.
      await tap(fill);
      const repeated=await tank();
      assert.equal(repeated.tick,filled.tick);assert.equal(repeated.oil,filled.oil);
      assert.equal(repeated.aliquot,filled.aliquot);assert.equal(repeated.reserve,filled.reserve);
      assert.equal(repeated.total,filled.total);assert.equal(repeated.level,filled.level);
      assert.equal(repeated.casts,filled.casts);
      await page.clock.fastForward(34);
      const synced=await tank();assert.equal(synced.level,filled.total);assert.equal(synced.total,filled.total);
      // If the refreshed full-tank action is still visible, use its real button once more at HUD 24.
      // Compact touch may instead replace the stale fill action with another context; do not activate that.
      const fillStillVisible=await page.locator(fill).isVisible();let syncedRepeat=null;
      if(fillStillVisible){
        await tap(fill);syncedRepeat=await tank();
        assert.equal(syncedRepeat.tick,synced.tick);assert.equal(syncedRepeat.oil,synced.oil);
        assert.equal(syncedRepeat.total,synced.total);assert.equal(syncedRepeat.level,synced.level);
        assert.equal(syncedRepeat.aliquot,synced.aliquot);assert.equal(syncedRepeat.reserve,synced.reserve);
        assert.equal(syncedRepeat.casts,synced.casts);
      }
      const result = await page.evaluate(() => {
        const {dungeon:d}=window.__MININOITA__, {player:p,wands}=d.wizard, w=d.sim.world;
        const hud=document.querySelector('#wizardHUD'), r=hud.getBoundingClientRect();
        const box=e=>e.getBoundingClientRect();
        const overlaps=(a,b)=>a.width&&a.height&&b.width&&b.height&&a.left<b.right-1&&
          a.right>b.left+1&&a.bottom>b.top+1&&a.top<b.bottom-1;
        const clashes=[...document.querySelectorAll('#tacticalMapDock,#dungeonBar,#touch-controls button')]
          .filter(e=>!e.hidden&&overlaps(r,box(e))).map(e=>e.id||e.dataset.touchId);
        const ids=innerWidth>innerHeight && document.querySelector('#touch-controls').dataset.compact==='true'
          ? ['hpText','mobileGold'] : ['hpText','staminaText','manaText','energyLabel'];
        const text=ids.map(id=>{
          const e=document.getElementById(id);
          return {id,size:parseFloat(getComputedStyle(e).fontSize),excess:e.scrollWidth-e.clientWidth};
        });
        const {ox,oy}=window.qaOilFixture;
        let oil=0;
        for(let y=oy;y<oy+4;y++) for(let x=ox;x<ox+5;x++) if(w.mat[y*w.width+x]===5)oil++;
        const meter=id=>document.getElementById(id);
        return { clashes,text,oil,fill:wands.slots[0].aliquot,level:meter('payloadLevel').value,
          label:meter('energyLabel').textContent,hp:meter('hpText').textContent,heat:meter('rigHeat').value,
          wound:box(meter('recoverableWound')).width,activeWound:p.resources.wound,
          visible:[r.x,r.y,r.right,r.bottom],levelsInside:box(meter('payloadLevel')).bottom<=innerHeight };
      });
      assert.equal(fixture.max,124);
      assert.ok(fixture.wound>0&&result.wound>0&&result.activeWound>0);
      assert.ok(result.fill>0&&result.level===filled.total);
      assert.equal(result.fill,filled.aliquot);
      assert.ok(result.heat>40&&result.label==='蓄能'&&result.hp.endsWith('/124'));
      assert.ok(result.text.every(n=>n.size>=13&&n.excess<=2),JSON.stringify(result));
      assert.deepEqual(result.clashes,[],JSON.stringify(result));
      assert.ok(result.visible[0]>=0&&result.visible[1]>=0&&result.visible[2]<=width&&result.visible[3]<=height);
      assert.ok(result.levelsInside);
      assert.deepEqual(errors,[]);
      audit.push({viewport:[width,height],...result,fixture,before,filled,repeated,synced,
        fillStillVisible,syncedRepeat,errors});
      console.log(JSON.stringify(audit.at(-1)));
    } finally { await ctx.close(); }
  }
  if(process.argv[2]) await writeFile(process.argv[2],JSON.stringify(audit,null,2)+'\n');
} finally {
  await browser?.close();
  await new Promise(resolve=>server.httpServer.close(resolve));
}
