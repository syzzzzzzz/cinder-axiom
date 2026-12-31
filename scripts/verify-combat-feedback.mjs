// Generated production map and actual cast inputs.
// Position-assist a single opponent to make the paired test reproducible.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { audioBrowser } from './audio-browser.cjs';
const before = process.env.BASELINE === '1';
const server = await preview({ build: { outDir: before ? 'dist-before' : 'dist' },
  preview: { host: '127.0.0.1', port: 0, open:false } });
let browser;
try {
  browser = await chromium.launch({ executablePath:audioBrowser(chromium),
    args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  for (const mobile of [false,true]) {
    const viewport = mobile ? {width:844,height:390} : {width:1280,height:720};
    const page = await browser.newPage({ viewport, hasTouch:mobile, isMobile:mobile });
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const start=new Date('2026-01-01T00:00:00Z');
    await page.clock.install({time:start}); await page.clock.pauseAt(new Date(+start+1000));
    if(mobile)await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto(server.resolvedUrls.local[0]+'?skipBench=1'+(mobile?'&native=android&touch=1':''));
    await page.waitForFunction(()=>!!window.__GAME_API__,null,{polling:100});
    const click=async selector=>{ const r=await page.locator(selector).boundingBox();assert.ok(r);
      if(mobile)await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);
      else await page.mouse.click(r.x+r.width/2,r.y+r.height/2); };
    await click('#hubUtility'); await page.locator('#hubSeed').fill('AUDIT-PLAIN');
    await click('#hubRun button[type=submit]'); await click('[data-starter-kit="oil"]');
    await page.clock.fastForward(250);
    // Use real generated cells and AI. No direct damage, cooldown edits, fake hit or kill callback.
    const setup=await page.evaluate(()=>{
      window.__GAME_API__.setLightingBackend('legacy'); // Same real low-end visualization for both arms.
      const d=window.__MININOITA__.dungeon,p=d.wizard.player,s=d.sim,w=s.world;
      const was=d.onAudioCue;const cues=[];window.combatProof={cues};
      d.onAudioCue=(kind,x,y)=>{ if(cues.length<250)cues.push({kind,x,y,t:s.ticks});was?.(kind,x,y); };
      const ss=d.layout.spawn;
      const free=(xx,yy,ww,hh)=>{for(let b=Math.floor(yy);b<Math.ceil(yy+hh);b++)
        for(let a=Math.floor(xx);a<Math.ceil(xx+ww);a++)if(w.mat[b*w.width+a])return false; return true;};
      // Find two grounded, genuinely clear positions on the generated starting gallery, without carving.
      let pair;
      for(let offset=0;offset<90&&!pair;offset++)for(let dy=-14;dy<15&&!pair;dy++){
        const x=ss.x+offset,y=ss.y+dy;
        if(!free(x,y,6,12)||free(x,y+12,6,1))continue;
        for(let distance=22;distance<=42;distance++){
          const tx=x+distance,ty=y+4;
          if(free(tx,ty,8,8)&&!free(tx,ty+8,8,1)&&free(x+3,y+5,tx-x+5,4)){
            pair={x,y,tx,ty};break;
          }
        }
      }
      if(!pair)throw Error('Missing clear generated gallery');
      p.reset(pair.x,pair.y);
      d.enemies.reset([{kind:'MIST_DAMPENER',x:pair.tx,y:pair.ty}], 'FEEDBACK-CONTROL',1);
      const e=d.enemies.audioTargets[0];window.combatProof.target=e;
      return {spawn:ss,hero:[p.x,p.y],target:[e.x,e.y],hp:e.hp,layout:!!d.tower?.grammar};
    });
    console.log('SETUP',JSON.stringify({before,mobile,setup}));
    await page.clock.fastForward(50);
    const snap=()=>page.evaluate(()=>{
      const d=window.__MININOITA__.dungeon,p=d.wizard.player,e=window.combatProof.target;
      const audio=window.__DEBUG_METRICS__.audio;
      const values=d.enemies.pickups.value.slice(0,d.enemies.coinCount);
      const currency=d.enemies.gold+Array.from(values).reduce((a,b)=>a+b,0);
      return {audio:audio.renderedEvents,audioState:audio.state,
        motion:document.documentElement.dataset.motion,tick:d.sim.ticks,
        casts:d.wizard.wands.casts,shots:d.wizard.wands.shots,enemyHp:e.hp,x:e.x,y:e.y,
        vx:e.vx,vy:e.vy,stun:e.stains.stunTicks,cast:p.hp,kill:d.enemies.kills,coins:d.enemies.coinCount,
        gold:d.run.gold,currency,
        orbs:d.run.ascension.orbs.length,cues:window.combatProof.cues.slice(),
        labels:[...document.querySelectorAll('.world-lettering [data-kind=damage]')].filter(el=>!el.hidden&&
          el.getClientRects().length).map(el=>el.textContent)};});
    // A real click at empty space first; mobile uses manual drag outside target selection.
    const aim=async(target)=>{const a=await page.evaluate(({mobile,target})=>{
      const d=window.__MININOITA__.dungeon,e=window.combatProof.target,p=d.wizard.player;
      const r=document.querySelector('#world').getBoundingClientRect(),v=window.__GAME_API__.getState();
      const c=v.viewport, x=target? e.x+e.width*.5:p.x+3, y=target?e.y+e.height*.5:p.y-60;
      const t=document.querySelector('#touch-controls [data-touch-id=cast]')?.getBoundingClientRect();
      return {x:r.x+(x-c.x)*r.width/c.width,y:r.y+(y-c.y)*r.height/c.height,
        touch:t?{x:t.x+t.width/2,y:t.y+t.height/2}:null};},{mobile,target});
      if(mobile){
        if(target)await page.touchscreen.tap(a.touch.x,a.touch.y);
        else {const cdp=await page.context().newCDPSession(page);const {x,y}=a.touch;
          await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
          await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-42,id:1}]});
          await page.clock.runFor(34);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
          await cdp.detach(); }
      } else await page.mouse.click(a.x,a.y);
    };
    const initial=await snap();await aim(false);
    for(let i=0;i<7;i++)await page.clock.fastForward(51);const miss=await snap();
    console.log('MISS',JSON.stringify({before,mobile,tick:miss.tick,casts:miss.casts,enemyHp:miss.enemyHp}));
    assert.ok(miss.casts>initial.casts&&miss.enemyHp===initial.enemyHp,JSON.stringify({initial,miss}));
    let last=miss, first, hitSeries=[];
    for(let i=0;i<13&&!last.kill;i++) {
      await aim(true);
      for(let j=0;j<7;j++) {
        await page.clock.fastForward(51);const q=await snap();
        if(q.enemyHp<last.enemyHp) {first??=q;hitSeries.push(q);
          console.log('HIT',JSON.stringify({before,mobile,tick:q.tick,hp:q.enemyHp,vx:q.vx,stun:q.stun}));}
        last=q;if(q.kill)break;
      }
    }
    assert.ok(first&&last.kill===1,JSON.stringify({initial,miss,first,last}));
    if(!before){assert.ok(first.stun>0&&first.vx>.1,JSON.stringify(first));
      assert.ok(last.cues.some(q=>q.kind==='strike'));assert.ok(!miss.cues.some(q=>q.kind==='strike'));}
    assert.ok(last.coins>0||last.gold>0); assert.deepEqual(errors,[]);
    const finished=last; await page.clock.fastForward(51);const settled=await snap();
    assert.equal(settled.kill,1);assert.equal(settled.currency,finished.currency);
    console.log('BATTLE',JSON.stringify({before,mobile,viewport,initial,miss,first,last,hitSeries,settled,errors}));
    // Same physical floor. A real immune opponent now verifies a guard vs a missed shot.
    const guardStage=await page.evaluate(()=>{
      const d=window.__MININOITA__.dungeon,p=d.wizard.player;
      p.reset(120,196);d.enemies.reset([], 'ARMOR-CONTROL',1);
      // Prior corpse parcels are real. Use the same legal clearance search rather than deleting them.
      let admitted=false;
      for(const x of [142,140,138,144,146,148,150,152,154]) {
        if(d.enemies.spawnOne(d.sim,'rock_shell_carrier',x,200)){admitted=true;break;}
      }
      if(!admitted)return false;
      window.combatProof.target=d.enemies.audioTargets[0];window.combatProof.cues.length=0;
      window.combatProof.target.lastSide=-1;return true;
    });
    if(!guardStage){
      // Earlier real corpses sometimes obstruct the old baseline. Never erase them or invent a verdict.
      assert.ok(before,'Missing armor-control clearance in acceptance candidate');
      console.log('ARMOR_UNAVAILABLE',JSON.stringify({before,mobile,reason:'real corpse terrain obstructs admission'}));
      await page.close();continue;
    }
    for(let i=0;i<5;i++)await page.clock.fastForward(51);
    const armorBefore=await snap();await aim(true);
    for(let i=0;i<5;i++)await page.clock.fastForward(34);
    const armorAfter=await snap();assert.ok(armorAfter.casts>armorBefore.casts);
    assert.equal(armorAfter.enemyHp,armorBefore.enemyHp);
    assert.equal(armorAfter.stun,0);
    if(!before){assert.ok(armorAfter.cues.some(q=>q.kind==='guard'));
      assert.ok(!armorAfter.cues.some(q=>q.kind==='strike'));}
    console.log('ARMOR',JSON.stringify({before,mobile,armorBefore,armorAfter,errors}));
    await page.close();
  }
} finally { await browser?.close(); await new Promise(done=>server.httpServer.close(done)); }
