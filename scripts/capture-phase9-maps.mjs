#!/usr/bin/env node
/** Samples the actual game entry point; the blind composite never reads biome art or colors. */
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { captureBiome, composeBlindSheets, composePhase9dSheet } from './survey-biome-grammar.mjs';

if (process.argv.includes('--boss') || process.argv.includes('--legacy')) {
  await import('./capture-phase9-legacy.mjs');
} else {
  const blindOnly=process.argv.includes('--blind');
  const dest = resolve(process.argv.slice(2).find(arg=>!arg.startsWith('--')) ?? 'artifacts');
  await mkdir(dest,{recursive:true});
  const {version}=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
  const roster = [
    ['mines','MINES','Mines'], ['flooded','FLOODED','Flooded'], ['corrosive','CORROSIVE','Corrosive'],
    ['foundry','FOUNDRY','Foundry'], ['frozen','FROZEN_VAULT','Frozen Vault'], ['crystal','CRYSTAL_HALL','Crystal Hall'],
  ];
  const only=process.argv.find(arg=>arg.startsWith('--only='))?.slice('--only='.length);
  const chosen=only?roster.filter(([,id])=>id===only):roster;
  assert.ok(chosen.length,'Unknown biome: '+only);
  const paths = [process.env.CHROMIUM_PATH, chromium.executablePath(), '/usr/bin/chromium'].filter(Boolean);
  let executablePath;
  for (const path of paths) try { await access(path); executablePath = path; break; } catch {}
  assert.ok(executablePath,'Set CHROMIUM_PATH to a Chromium browser executable.');
  const dev = await createServer({server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error'});
  const writeImage = async (filename,base64,w,h) => {
    const data=Buffer.from(base64,'base64');
    assert.deepEqual([data.readUInt32BE(16),data.readUInt32BE(20)],[w,h]);
    await writeFile(join(dest,filename),data);
    return {filename,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')};
  };
  let browser;
  try {
    await dev.listen();
    browser = await chromium.launch({executablePath,args:[
      '--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
    ]});
    const page=await browser.newPage({viewport:{width:1000,height:760}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:'+dev.httpServer.address().port);
    await page.waitForFunction(()=>window.__GAME_API__?.getMapValidationReport);
    assert.ok((await page.title()).startsWith('MiniNoita v'+version+' · '));
    const results=[];
    for(const [slug,biome,name] of chosen){
      const {color,...stats}=await page.evaluate(captureBiome,{
        biome,seed:'GRAMMAR-BLIND-9',strictSilhouette:!blindOnly,
      });
      assert.equal(stats.validation.valid,true);
      const shot=await writeImage((blindOnly?'phase9-biome-':'phase9d-biome-')+slug+'.png',color,1600,960);
      results.push({...stats,...shot,slug,biome,name,color});
      console.log(shot.filename,JSON.stringify(stats.metrics));
    }
    const artifactResults=results.map(({mask,color,...rest})=>rest);
    if (only) {
      await writeFile(join(dest,'phase9d-preview-'+only+'.json'),JSON.stringify(artifactResults[0],null,2)+'\n');
    } else if (blindOnly) {
      const indices=[0,1,2,3,4,5];
      let rng=0xa9d3d3b4;
      for(let i=indices.length-1;i>0;i--){
        rng=(Math.imul(rng,1664525)+1013904223)>>>0;
        const j=rng%(i+1);[indices[i],indices[j]]=[indices[j],indices[i]];
      }
      const slots=indices.map(i=>results[i]);
      const {image,key,width,height,keyHeight}=await page.evaluate(composeBlindSheets,slots);
      const blind=await writeImage('phase9-grayscale-blindtest.png',image,width,height);
      const answers=await writeImage('phase9-grayscale-key.png',key,width,keyHeight);
      await writeFile(join(dest,'phase9-grammar-panorama-manifest.json'),JSON.stringify({
        source:'live game: legacy light fallback and gameplay actors',
        silhouette:'binary collision solids only, no material ID, color, light, labels, or entity icons',
        slots:slots.map(({name})=>name),blind,answers,results:artifactResults,
      },null,2)+'\n');
    } else {
      const sheets=[];
      for(const grayscale of [false,true]){
        const title=grayscale?'grayscale':'color';
        const {width,height,data}=await page.evaluate(composePhase9dSheet,{tiles:results,grayscale,version});
        sheets.push(await writeImage('phase9d-biomes-'+title+'.png',data,width,height));
      }
      await writeFile(join(dest,'phase9d-panorama-manifest.json'),JSON.stringify({
        source:'live game: legacy light fallback and gameplay actors',
        silhouette:'1-bit collision solids only; measured annotations outside map tiles',
        releaseVersion:version,seed:'GRAMMAR-BLIND-9',size:[1600,960],sheets,results:artifactResults,
      },null,2)+'\n');
    }
    assert.deepEqual(errors,[]);
  } finally {try {await browser?.close();} finally {await dev.close();}}
}
