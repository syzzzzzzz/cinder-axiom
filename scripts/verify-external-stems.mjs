// Exercise missing-file boundaries AND successful real Ogg/Opus decoding against an isolated test origin.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {chromium} from 'playwright-core';
const out=process.argv[2]??'artifacts/phase-11';await mkdir(out,{recursive:true});
const js=(await build({entryPoints:['src/audio/ExternalTrackLoader.ts'],bundle:true,
  write:false,format:'iife',globalName:'StemTest'})).outputFiles[0].text;
const worker=await readFile('public/audio-asset-reader.js');
const audio=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=220:sample_rate=48000:duration=4',
  '-c:a','libopus','-b:a','64k','-f','opus','pipe:1']);
let mode='absent',stemRequests=0;
const manifest={enabled:true,tracks:{mines:{bpm:120,bars:2,
  stems:{explore:'tracks/base.opus',combat:'tracks/combat.opus',intense:'tracks/hot.opus'}}}};
const server=createServer((req,res)=>{
  const reply=(status,mime,bytes)=>{res.writeHead(status,{'Content-Type':mime,'Cache-Control':'no-store'});res.end(bytes);};
  if(req.url==='/audio-asset-reader.js')return reply(200,'text/javascript',worker);
  if(req.url==='/audio/manifest.json'){
    if(mode==='absent')return reply(404,'text/plain','Missing manifest');
    return reply(200,'application/json',JSON.stringify({...manifest,enabled:mode!=='disabled'}));
  }
  if(req.url.startsWith('/audio/tracks/')){
    stemRequests++;
    if(mode==='missing' && req.url.endsWith('combat.opus'))return reply(404,'text/plain','missing');
    return reply(200,'audio/ogg',mode==='corrupt'?Buffer.from('invalid container'):audio);
  }
  return reply(200,'text/html','<meta charset="utf-8"><title>Isolated optional audio check</title>');
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  const p=await browser.newPage();const errors=[];p.context().on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto('http://127.0.0.1:'+server.address().port);await p.addScriptTag({content:js});
  const results={};
  for(mode of ['absent','disabled','missing','corrupt','valid']){
    stemRequests=0;
    const metrics=await p.evaluate(async()=>{
      const loader=new StemTest.ExternalTrackLoader();
      const c=new OfflineAudioContext(2,16000,48000),starts=[];
      const original=c.createBufferSource.bind(c);
      c.createBufferSource=()=>{const s=original(),f=s.start.bind(s);
        s.start=(time,offset,...rest)=>{starts.push([time,offset]);return f(time,offset,...rest);};return s;};
      const result=await loader.prepare(c,'mines');
      const offBeat=loader.sync(c,c.destination,'mines',0,1,120,[1,0,0]);
      const bar=loader.sync(c,c.destination,'mines',.05,4,120,[.4,.4,.2]);
      const source=loader.source;
      const buffer=await c.startRendering();
      let sum=0;for(const v of buffer.getChannelData(0))sum+=v*v;
      loader.reset();return {result,offBeat,bar,source,starts,renderedRms:Math.sqrt(sum/buffer.length),
        nodesAfterReset:loader.activeAudioNodes};
    });
    results[mode]={...metrics,stemRequests};
    if(['absent','disabled'].includes(mode))assert.equal(stemRequests,0);
    assert.equal(metrics.offBeat,false);assert.equal(metrics.result,mode==='valid');
    assert.equal(metrics.bar,mode==='valid');assert.equal(metrics.nodesAfterReset,0);
    if(mode==='valid'){
      assert.equal(metrics.source,'Custom Stems');assert.equal(metrics.starts.length,3);
      assert(metrics.starts.every(([t,o])=>t===.05&&Math.abs(o-2)<.01));assert(metrics.renderedRms>.01);
    }else{assert.equal(metrics.source,'Synth Engine');assert.equal(metrics.starts.length,0);}
  }
  assert.deepEqual(errors,[]);
  const report={pass:true,fixture:'generated 220 Hz Opus loop; 48 kHz native OfflineAudioContext',results,consoleErrors:errors};
  await writeFile(out+'/external-stems-browser.json',JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));
}finally{await browser?.close();server.close();}
