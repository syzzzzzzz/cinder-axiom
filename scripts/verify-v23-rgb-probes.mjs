// Real RC resolve MRT, production PBO queue. No display or analytic light values substituted.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
const dev=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try {
  await dev.listen();
  const url='http://127.0.0.1:'+dev.httpServer.address().port+'/v23-probes.html';
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,
    args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(url,r=>r.fulfill({contentType:'text/html',body:'<canvas></canvas>'}));await page.goto(url);
  const data=await page.evaluate(async()=>{
    const {SimulationEngine}=await import('/src/core/SimulationEngine.ts');
    const {LightField}=await import('/src/render/LightField.ts');
    const {WebGLRenderer}=await import('/src/render/WebGLRenderer.ts');
    const {STONE}=await import('/src/core/materials.ts');
    const c=document.querySelector('canvas'),w=96,h=64; c.width=w;c.height=h;
    const sim=new SimulationEngine(w,h),field=new LightField(sim.world,sim.particles);
    for(let y=0;y<h;y++)sim.world.set(48,y,STONE);
    field.resize(w,h); field.refresh();field.point(25,26,230,120,48,64);
    const r=new WebGLRenderer(c,field,document.createElement('p')),g=c.getContext('webgl2');
    r.backend='rc';r.multiBounceGI=false;
    const info=r.getRendererInfo(),opts={mode:0,ambient:.45,rays:24,heat:false};
    const pins=[[32,26],[23,25],[29,23],[60,26],[34,23]].map(([x,y],i)=>({x,y,id:i===4?105:i+1,generation:9}));
    const read=async(tick,group=pins)=>{
      const rows=[],put=(...args)=>rows.push(args),next=()=>new Promise(requestAnimationFrame);
      r.sampleProbeLight(group,tick,0,0,put,tick);
      const start=performance.now();
      do{await next();r.sampleProbeLight(group,tick+2,0,0,put,tick);}
      while(rows.length<group.length&&performance.now()-start<8000);
      return rows;
    };
    r.draw(0,opts);const rc=await read(20);
    r.backend='legacy';r.invalidate();r.draw(16,opts);const legacy=await read(21);
    r.backend='rc';r.invalidate();r.draw(32,opts);
    const stale=[];r.sampleProbeLight(pins,32,0,0,(...x)=>stale.push(x),32);
    r.invalidate();
    for(let i=0;i<25;i++){
      await new Promise(requestAnimationFrame);
      r.sampleProbeLight([],33,0,0,(...x)=>stale.push(x),-1);
    }
    let error=g.getError();
    r.dispose();return {info,rc,legacy,stale,error};
  });
  assert.deepEqual(errors,[]);assert.equal(data.error,0);assert.deepEqual(data.stale,[]);
  assert.deepEqual(data.rc.map(s=>s[0]),[1,2,3,4,105]);assert.equal(data.legacy.length,5);
  assert.ok(data.rc.every(s=>s[10]===true&&s[1]===9&&s[2]===20&&s[4]>=20));
  assert.ok(data.legacy.every(s=>s[10]===false));
  const [,, ,lux,,,green,r,g,b]=data.rc[0];
  assert.ok(r>g&&g>b&&b>0);assert.ok(Math.abs(lux-(.2126*r+.7152*g+.0722*b))<.0001);
  assert.ok(Math.abs(green-g/(r+g+b))<1e-7);
  assert.deepEqual(data.rc[3].slice(7,10),[0,0,0]);assert.equal(data.rc[3][3],0);
  await writeFile(process.argv[2]??'artifacts/v23-probe-rgb.json',JSON.stringify({...data,errors},null,2)+'\n');
  console.log(JSON.stringify({lit:[r,g,b],lux,dark:data.rc[3].slice(7,10),fifth:data.rc[4][0],
    stale:data.stale.length,legacyIsRC:data.legacy[0][10],errors}));
} finally {await browser?.close();await dev.close();}
