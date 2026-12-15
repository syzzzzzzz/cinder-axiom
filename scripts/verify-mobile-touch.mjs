// Run real Chromium touch pointer sequences against the game, never direct function mocks.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import browserTools from './audio-browser.cjs';

const out=process.argv[2]??'artifacts/mobile-touch-browser.json';
const server=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({executablePath:browserTools.audioBrowser(chromium),args:[
    '--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader',
  ]});
  const url='http://127.0.0.1:'+server.httpServer.address().port+'/?skipBench=1';
  const mobile=await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  const page=await mobile.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  const cdp=await mobile.newCDPSession(page);
  await page.addInitScript(()=>{
    window.__touchTrace=[];
    for(const type of ['pointerdown','pointermove','pointerup','pointercancel']){
      window.addEventListener(type,e=>{
        if(e.pointerType==='touch'){
          const t=e.target;
          window.__touchTrace.push([type,e.pointerId,t.id||t.tagName,e.clientX,e.clientY,e.button]);
          if(window.__touchTrace.length>50)window.__touchTrace.shift();
        }
      },true);
    }
  });
  const snap=()=>page.evaluate(()=>{
    const {wizard,dungeon,sim}=window.__MININOITA__,p=wizard.player;
    return {x:p.x,y:p.y,jetting:p.jetting,casts:wizard.wands.casts,ticks:sim.ticks,state:dungeon.run.state,
      axis:wizard.input.touchAxis??0,left:wizard.input.left,right:wizard.input.right,thrust:wizard.input.thrust,casting:wizard.casting};
  });
  const pos=async selector=>{
    const el=page.locator(selector).first();
    await el.waitFor({state:'visible'});
    const b=await el.boundingBox();
    return {x:b.x+b.width/2,y:b.y+b.height/2};
  };
  const touches=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const touch=async p=>{await touches('touchStart',[{...p,id:1}]);await touches('touchEnd',[]);};
  const arm=(id)=>pos('#touch-controls [data-touch-id="'+id+'"]');
  const onScreen=async(w,h)=>{
    const r=await page.locator('#touch-controls [data-touch-id]').evaluateAll(es=>es.filter(e=>{
      return e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
    }).map(e=>{
      const z=e.getBoundingClientRect(),hit=document.elementFromPoint((z.left+z.right)/2,(z.top+z.bottom)/2);
      return {id:e.dataset.touchId,x:z.x,y:z.y,w:z.width,h:z.height,hit:hit===e||e.contains(hit)};
    }));
    assert.ok(r.length>=5);
    assert.ok(r.every(z=>z.x>=-1&&z.y>=-1&&z.x+z.w<=w+1&&z.y+z.h<=h+1),JSON.stringify(r));
    assert.ok(r.every(z=>z.hit),JSON.stringify(r.filter(z=>!z.hit)));
    return r;
  };

  await page.goto(url);
  await page.waitForFunction(()=>!!window.__GAME_API__);
  await page.evaluate(async ()=>{
    window.__GAME_API__.setLightingBackend('legacy');
    await window.__GAME_API__.startRoguelike('GRAMMAR-BLIND-9',{biomeId:'MINES',chooseKit:false});
    const d=window.__MININOITA__.dungeon,q=d.tower.plaque,p=d.wizard.player;
    d.enemies.audioTargets.length=0;
    if(!q)throw Error('Expected map-validated traversable plaque landing.');
    p.x=q.x-p.width/2;p.y=q.y-p.height/2;p.vx=p.vy=0;p.immunity=10000;
  });
  const before=await snap(),stick=await arm('stick'),cast=await arm('cast'),jump=await arm('jump');
  const landscape=await onScreen(844,390);
  const a={...stick,id:1},b={...jump,id:2},c={...cast,id:3};
  await touches('touchStart',[a]);
  await touches('touchStart',[a,b]);
  await touches('touchStart',[a,b,c]);
  await touches('touchMove',[{...a,x:a.x+38},b,{...c,x:c.x-35,y:c.y-32}]);
  await page.waitForFunction(({x,casts})=>{
    const {wizard}=window.__MININOITA__,p=wizard.player;
    return wizard.input.touchAxis>0&&wizard.input.thrust&&wizard.casting&&p.x>x+1&&wizard.wands.casts>casts;
  },before,{timeout:11000}).catch(async error=>{
    throw Error(JSON.stringify({before,after:await snap(),sticks:[stick,jump,cast]}),{cause:error});
  });
  const active=await snap();
  assert.ok(active.jetting||active.y<before.y);
  await touches('touchEnd',[]);
  await page.waitForFunction(()=>{
    const w=window.__MININOITA__.wizard;
    return !w.input.touchAxis&&!w.input.left&&!w.input.right&&!w.input.thrust&&!w.casting;
  },null,{timeout:5000});
  const released=await snap();

  await page.evaluate(()=>{
    const d=window.__MININOITA__.dungeon,p=d.wizard.player,q=d.tower.plaque;
    if(!q)throw Error('Real map did not generate a plaque.');
    p.x=q.x-p.width/2;p.y=q.y-p.height/2;p.vx=p.vy=0;p.immunity=10000;
  });
  await touch(await arm('interact'));
  await page.locator('.lore-plaque').waitFor({state:'visible',timeout:10000});
  assert.match(await page.locator('.lore-plaque').innerText(),/勘探残牌/);
  await page.keyboard.press('Escape');

  await page.evaluate(()=>{
    window.__GAME_API__.setMode('SANDBOX');
    window.__GAME_API__.loadPreset(0);
    window.__GAME_API__.setPaused(true);
  });
  await page.waitForFunction(()=>window.__DEBUG_METRICS__.mode==='SANDBOX');
  assert.equal(await page.locator('#touch-controls [data-touch-id="cast"]').isVisible(),false);
  const stage=await page.locator('#world').boundingBox();
  const center={x:stage.x+stage.width*.54,y:stage.y+stage.height*.42};
  const mobilePixels=()=>page.evaluate(()=>window.__MININOITA__.sim.world.mat.reduce((n,v)=>n+Number(v!==0),0));
  const empty=await mobilePixels();
  await touch(center);
  await page.waitForFunction(count=>window.__MININOITA__.sim.world.mat.reduce((n,v)=>n+Number(v!==0),0)>count,empty);
  const drawn=await mobilePixels();
  const zoom=()=>page.locator('#touch-controls').getAttribute('data-zoom').then(Number);
  const beforeZoom=await zoom();
  const p1={x:center.x-30,y:center.y,id:1},p2={x:center.x+30,y:center.y,id:2};
  await touches('touchStart',[p1]);
  await touches('touchStart',[p1,p2]);
  await touches('touchMove',[{...p1,x:p1.x-34},{...p2,x:p2.x+34}]);
  await touches('touchEnd',[]);
  await page.waitForFunction(z=>Number(document.querySelector('#touch-controls')?.dataset.zoom)>z,beforeZoom,
    {timeout:5000}).catch(async error=>{
    const debug=await page.evaluate(()=>({trace:window.__touchTrace,z:document.querySelector('#touch-controls')?.dataset.zoom,
      mode:document.querySelector('#touch-controls')?.dataset.mode, view:window.__DEBUG_METRICS__?.mode}));
    throw Error(JSON.stringify({...debug,beforeZoom,p1,p2}),{cause:error});
  });
  const afterZoom=await zoom();
  const pinchNoStroke=await mobilePixels()===drawn;
  assert.ok(pinchNoStroke,'pinch should not paint a phantom stroke');
  assert.ok(afterZoom>beforeZoom,'native two-finger gesture must zoom');

  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.locator('#world').isVisible(),true);
  await page.evaluate(async ()=>{
    await window.__GAME_API__.startRoguelike('GRAMMAR-BLIND-9',{biomeId:'MINES',chooseKit:false});
  });
  await arm('cast');
  const portrait=await onScreen(390,844);
  const desktop=await browser.newPage({viewport:{width:1280,height:800}});
  desktop.on('pageerror',e=>errors.push(e.message));
  desktop.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await desktop.goto(url);
  await desktop.waitForFunction(()=>!!window.__GAME_API__);
  assert.equal(await desktop.locator('#touch-controls').isVisible(),false);
  await desktop.evaluate(async ()=>{
    await window.__GAME_API__.startRoguelike('GRAMMAR-BLIND-9',{biomeId:'MINES',chooseKit:false});
    const d=window.__MININOITA__.dungeon,q=d.tower.plaque,p=d.wizard.player;
    d.enemies.audioTargets.length=0;
    p.x=q.x-p.width/2;p.y=q.y-p.height/2;p.vx=p.vy=0;p.immunity=10000;
  });
  const deskStart=await desktop.evaluate(()=>window.__MININOITA__.wizard.player.x);
  await desktop.keyboard.down('d');
  await desktop.waitForFunction(x=>window.__MININOITA__.wizard.player.x>x+1,deskStart);
  await desktop.keyboard.up('d');
  assert.deepEqual(errors,[]);
  await mkdir(dirname(out),{recursive:true});
  const result={passed:true,browser:browser.version(),viewports:[[844,390],[390,844]],
    before,active,released,plaqueRead:true,sandboxPaintedCells:drawn-empty,beforeZoom,afterZoom,pinchNoStroke,landscape,portrait,desktopMove:true,errors};
  await writeFile(out,JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result));
}finally{await browser?.close();await server.close();}
