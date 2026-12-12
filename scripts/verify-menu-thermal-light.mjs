// Software WebGL2 regression fixture; no FPS or hardware qualification claims.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
const output=process.argv[2]??'artifacts/material-menu-optical-60f.json';
const frames=60;
const vite=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false}});
await vite.listen();
const url='http://127.0.0.1:'+vite.httpServer.address().port+'/menu-realism-fixture.html';
let browser;
try {
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[
  '--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route(url,r=>r.fulfill({contentType:'text/html',body:'<title>Menu optical readback</title>'}));
 await page.goto(url);
 const r=await page.evaluate(async frames=>{
  const {SimulationEngine}=await import('/src/core/SimulationEngine.ts');
  const {seedMenuScene,stepMenuScene}=await import('/src/ui/MenuScene.ts');
  const {LightField,lightOptions}=await import('/src/render/LightField.ts');
  const {WebGLRenderer}=await import('/src/render/WebGLRenderer.ts');
  const M=await import('/src/core/materials.ts');
  const s=new SimulationEngine(),canvas=document.createElement('canvas'),n=document.createElement('p');
  const w=480,h=270;canvas.width=w;canvas.height=h;document.body.append(canvas,n);
  seedMenuScene(s);const field=new LightField(s.world,s.particles);const render=new WebGLRenderer(canvas,field,n);
  const gl=canvas.getContext('webgl2');
  render.backend='rc';let losses=0;
  canvas.addEventListener('webglcontextlost',()=>losses++);
  const regions=[[335,206,30,9],[335,215,30,8],[325,226,56,4]];
  const pixels=regions.map(([, ,w,h])=>new Uint8Array(w*h*4)),rows=[];
  let last=s.world.mat.slice();
  for(let f=0;f<frames;f++){
   stepMenuScene(s);s.step();field.refresh();render.upload();
   render.draw(f*1000/60,{...lightOptions,heat:false});
   const signals=pixels.map((buf,i)=>{
    const [x,y,rw,rh]=regions[i];gl.readPixels(x,h-y-rh,rw,rh,gl.RGBA,gl.UNSIGNED_BYTE,buf);
    if(gl.getError())throw Error('readPixels failed');
    let sum=0,blackPixels=0;for(let i=0;i<buf.length;i+=4){
     const y=.2126*buf[i]+.7152*buf[i+1]+.0722*buf[i+2];sum+=y;if(y<12)blackPixels++;
    }
    return {mean:sum/(rw*rh),blackPixels};
   });
   let phaseChanges=0,rewrittenShells=0,hotShells=0,lava=0;
   for(let y=209;y<223;y++)for(let x=325;x<=380;x++){
    const i=y*w+x,m=s.world.mat[i];
    if((m===M.WATER||m===M.STEAM||m===M.LAVA||m===M.OBSIDIAN)&&m!==last[i])phaseChanges++;
    if(m===M.LAVA&&last[i]===M.OBSIDIAN)rewrittenShells++;
    if(m===M.OBSIDIAN&&field.meta[4*i]>6)hotShells++;
    if(m===M.LAVA)lava++;
   }
   rows.push({tick:s.ticks,phaseChanges,rewrittenShells,hotShells,lava,signals});
   last.set(s.world.mat);
  }
  const effective=render.effectiveBackend,renderer=render.getRendererInfo();
  render.dispose();
  return {effective,renderer,losses,regions,rows};
 },frames);
 const measurements=r.regions.map((region,i)=>{
  const reads=r.rows.map(row=>row.signals[i].mean);
  const jump=reads.slice(1).map((value,j)=>Math.abs(value-reads[j]));
  return {region,minLuma:Math.min(...reads),maxLuma:Math.max(...reads),maxOneFrameDelta:Math.max(...jump)};
 });
 await mkdir(dirname(output),{recursive:true});
 await writeFile(output,JSON.stringify({...r,softwareOnly:true,measurements,errors},null,2)+'\n');
 assert.equal(r.effective,'rc');assert.equal(r.losses,0);assert.deepEqual(errors,[]);
 assert.equal(r.rows.length,60);
 assert.ok(r.rows.some(row=>row.hotShells>0),'expected real luminous quenched crust');
 assert.ok(measurements.every(group=>group.minLuma>20),'a measured region blacked out');
 assert.ok(measurements.every(group=>group.maxOneFrameDelta<16),'large fixed-region luminance jump');
 console.log(JSON.stringify(measurements));
} finally {await browser?.close();await vite.close();}
