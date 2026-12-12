// npm run verify:audio -- [output directory]; CHROMIUM_PATH can pin a Chrome or Edge binary.
import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import browserTools from './audio-browser.cjs';
import {renderFixture} from './audio-pcm-browser.mjs';
import {measure,ffmpeg,db,transitionEnvelope} from './audio-pcm-meter.mjs';
const dir=resolve(process.argv[2]??'artifacts'),rate=44100;
await mkdir(dir,{recursive:true});
const mines={track:'mines',space:'MINES',bpm:122,bars:4};
const clips=[
  ...[.12,.4,.7,.97].map((intensity,i)=>({...mines,id:'mines-L'+i,intensity})),
  {id:'frozen',track:'frozen_crystal',space:'CRYSTAL_HALL',bpm:114,bars:8,intensity:.68},
  {id:'boss',track:'boss_crucible',space:'CATHEDRAL_HALL',intensity:1},
  {id:'sanctum',track:'sanctum',space:'SANCTUM',bpm:84,bars:3,intensity:0,coda:true},
  {id:'stress',track:'boss_crucible',space:'CATHEDRAL_HALL',intensity:1,stress:true},
  ...[0,1,6].map(wall=>({id:'wall-'+wall,wall,space:'MINES'}))
];
let browser;
const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error'});
try{
  const exe=browserTools.audioBrowser(chromium);
  if(!exe)throw Error('No native Chrome/Edge found; set CHROMIUM_PATH.');
  await server.listen();browser=await chromium.launch({executablePath:exe,args:['--no-sandbox']});
  const page=await browser.newPage(),origin='http://127.0.0.1:'+server.httpServer.address().port;
  await page.route('**/audio-sampler',r=>r.fulfill({contentType:'text/html',body:'<title>Audio audit</title>'}));
  await page.goto(origin+'/audio-sampler');
  const rows=[],preview=[];
  for(const clip of clips){
    const {pcm,stats}=await page.evaluate(renderFixture,{clip,rate});
    const bytes=Buffer.from(pcm,'base64');
    const row={...clip,...stats,mix:clip.stress?{master:1,bgm:1,sfx:1}:{master:1,bgm:.45,sfx:.75},samplePeakDbFS:db(stats.peak),...measure(bytes,rate)};rows.push(row);
    if(clip.id==='boss')row.transitionEnvelope=transitionEnvelope(bytes,rate);
    if(['mines-L2','frozen','boss','sanctum'].includes(clip.id))preview.push(bytes);
    console.log(clip.id,'LUFS',row.integratedLUFS,'dBTP',row.samplePeak4xDbTP.toFixed(2));
  }
  const layers=rows.slice(0,4),walls=rows.slice(-3),stress=rows.find(v=>v.stress);
  const checks={
    bossBreath:rows.find(v=>v.id==='boss').transitionEnvelope.windows
      .filter(w=>[-80,-60,-40].includes(w.relativeMs)).every(w=>w.rmsDbFS<=-70),
    active:rows.every(v=>v.rms>.00002),
    clean:rows.every(v=>v.clipped===0&&v.peak<=.96&&v.samplePeak4xDbTP<0),
    realLayers:layers.every((v,i)=>v.states.some(s=>s.layer===i)),
    layerLoudness:layers.every((v,i)=>!i||v.integratedLUFS>layers[i-1].integratedLUFS),
    wallAttenuation:walls[1].highBandRmsDbFS<walls[0].highBandRmsDbFS&&
      walls[2].highBandRmsDbFS<walls[1].highBandRmsDbFS-3,
    bossStress:stress.states.some(s=>s.transpose===1&&s.bpm===150&&s.layer===3)&&
      ['blast','collapse','heartbeat'].every(id=>stress.admissions[id]>=2)
  };
  const report={method:'Production OfflineAudioContext graph, no normalization; stereo float32 master before MP3.',
    metering:'FFmpeg EBU R128 gated I; fourfold 64-tap swresample sinc approximate dBTP; highpass 4 kHz RMS.',
    browser:browser.version(),rate,channels:2,clips:rows,checks,
    wall6pxHighBandLossDb:walls[0].highBandRmsDbFS-walls[2].highBandRmsDbFS,
    previewSeconds:preview.reduce((a,b)=>a+b.length/(8*rate),0)};
  await writeFile(resolve(dir,'phase-11-audio-audit.json'),JSON.stringify(report,null,2)+'\n');
  if(Object.values(checks).includes(false))throw Error('Audio gate failed: '+JSON.stringify(checks));
  const target=resolve(dir,'MiniNoita-晶石乐章试听.mp3');
  ffmpeg(['-v','error','-y','-f','f32le','-ac','2','-ar',String(rate),'-i','pipe:0',
    '-codec:a','libmp3lame','-b:a','192k','-metadata','title=MiniNoita | Crystal Suite',target],Buffer.concat(preview));
  console.log(checks,'preview:',report.previewSeconds.toFixed(2),'s');
}finally{await browser?.close();await server.close();}
