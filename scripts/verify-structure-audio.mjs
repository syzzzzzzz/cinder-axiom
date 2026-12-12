// Real workshop, real Web Audio graph; no desktop rendering hardware is required.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';

const file=process.argv[2]??'artifacts/phase12b/structure-audio.json';
const server=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[
    '--no-sandbox','--autoplay-policy=no-user-gesture-required',
    '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
  ]});
  const page=await browser.newPage({viewport:{width:1200,height:850}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port);
  await page.waitForFunction(()=>!!window.__GAME_API__?.getStructureState);
  const measured=await page.evaluate(async()=>{
    const {audioMixer:m}=await import('/src/audio/AudioMixer.ts');
    const api=window.__GAME_API__,s=window.__MININOITA__.sim;
    const paths=new WeakMap(), starts=[],ramps=[];
    const connect=AudioNode.prototype.connect,start=AudioBufferSourceNode.prototype.start;
    const ramp=AudioParam.prototype.linearRampToValueAtTime;
    AudioNode.prototype.connect=function(dest,...args){
      const out=paths.get(this)??new Set();out.add(dest);paths.set(this,out);
      return connect.call(this,dest,...args);
    };
    AudioBufferSourceNode.prototype.start=function(...args){
      const d=this.buffer?.duration;
      const id=[['stress',.23],['collapse',.58],['splash',.37]].find(([,time])=>Math.abs(d-time)<.0001)?.[0];
      const chain=[this];
      while(chain.length<6 && chain.at(-1)!==m.sfxBus && paths.get(chain.at(-1))?.size===1)
        chain.push(paths.get(chain.at(-1)).values().next().value);
      if(id&&chain.at(-1)===m.sfxBus){
        const gain=chain[3],pan=chain[2],bus=chain[4];
        const wet=[...paths.get(bus)??[]].some(filter=>paths.get(filter)?.has(m.space.input));
        starts.push({id,tick:s.ticks,pan:pan.pan?.value,gain:gain.gain?.value,wet});
      }
      return start.apply(this,args);
    };
    AudioParam.prototype.linearRampToValueAtTime=function(value,time){
      if(this===m.duckGain?.gain)ramps.push({tick:s.ticks,value,time});
      return ramp.call(this,value,time);
    };
    try{
      api.loadPreset('STRUCTURE_WORKSHOP');api.setPaused(true);api.setLightingBackend('legacy');
      await api.testSfxCombo('kill',0);
      if(m.state!=='running')throw Error('Web Audio could not start');
      if(!api.triggerShowcase())throw Error('Workshop cut could not run');
      // Resolve audio from the normal game path (not a direct sound test call).
      let recovered=false;
      for(let i=0;i<105;i++){
        api.stepTicks(2);
        if(starts.some(e=>e.id==='collapse')&&starts.some(e=>e.id==='splash'))break;
        // Keep physics paused through the first envelope so the splash's quieter duck can be measured on its own.
        if(!recovered&&starts.some(e=>e.id==='collapse')){
          recovered=true;
          const until=m.ctx.currentTime+.59;
          for(let n=0;n<80 && m.ctx.currentTime<until;n++)await new Promise(resolve=>setTimeout(resolve,20));
          if(m.ctx.currentTime<until)throw Error('Web Audio clock stopped during the duck envelope');
        }else await new Promise(resolve=>setTimeout(resolve,12));
      }
      return {starts,ramps,structures:api.getStructureState(),sampleRate:m.ctx.sampleRate};
    }finally{
      AudioNode.prototype.connect=connect;
      AudioBufferSourceNode.prototype.start=start;
      AudioParam.prototype.linearRampToValueAtTime=ramp;
    }
  });
  const {starts,ramps}=measured;
  assert.equal(measured.structures.collapsedComponents,2);
  const stress=starts.find(e=>e.id==='stress'),splash=starts.find(e=>e.id==='splash');
  const collapse=starts.find(e=>e.id==='collapse');
  assert.ok(stress&&collapse&&splash,JSON.stringify(measured));
  for(const cue of [stress,collapse,splash]){
    assert.ok(cue.wet && cue.gain>0 && Math.abs(cue.pan)<=.75);
    assert.ok(ramps.some(r=>r.tick===cue.tick && r.value<1),JSON.stringify(measured));
  }
  assert.ok(stress.tick<collapse.tick&&stress.tick<splash.tick&&collapse.pan<splash.pan);
  assert.deepEqual(errors,[]);
  await mkdir(dirname(file),{recursive:true});
  await writeFile(file,JSON.stringify({passed:true,...measured,errors},null,2)+'\n');
  console.log(JSON.stringify(measured));
} finally {
  try{await browser?.close();}finally{await server.close();}
}
