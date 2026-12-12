/** Assemble release evidence from measured artifacts; fail closed on missing or failed checks. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const evidence=process.argv[2];
assert.ok(evidence,'Pass directory with hygiene.log, test.log, build.log, puzzles.json and fresh RC JSON.');
const read=(name)=>readFile(join(evidence,name),'utf8');
const json=async name=>JSON.parse(await read(name));
const tests=await read('test.log'), hygiene=await read('hygiene.log'), build=await read('build.log');
const row=(key)=>{
  const n=tests.match(new RegExp(`^ℹ ${key} (\\d+)$`,'m'));
  assert.ok(n,'Missing test count: '+key);
  return Number(n[1]);
};
const series=(key)=>{
  const l=tests.split('\n').find(line=>line.startsWith(key+' '));
  assert.ok(l,'Missing measured series: '+key);
  return JSON.parse(l.slice(key.length+1));
};
const unitTests=Object.fromEntries(['tests','pass','fail','skipped'].map(key=>[key,row(key)]));
assert.ok(unitTests.pass>0 && unitTests.tests===unitTests.pass && unitTests.fail===0 && unitTests.skipped===0);
assert.ok(hygiene.includes('0 unreachable') && build.includes('built in'));
const gameAppLines=(await readFile('src/game/GameApp.ts','utf8')).trimEnd().split('\n').length;
assert.ok(gameAppLines<=120);
const puzzles=await json('puzzles.json');
assert.ok(puzzles.passed && puzzles.results.length===8 && puzzles.results.every(result=>result.pass));
const rc=await json('rc-fixture.json'), tier2=await json('rc-tier2-wall.json');
const wallChecks=rc.fixtures.filter(f=>f.signal).map(f=>({viewport:f.viewport,wallX:f.wallX,signal:f.signal.thin}));
assert.ok(wallChecks.length===6 && wallChecks.every(f=>f.signal.every(x=>x===0)));
assert.ok(tier2.relativeLeakage===0 && tier2.samples.every(f=>f.blockedMax===0));
const images=JSON.parse(await readFile('artifacts/phase9d-panorama-manifest.json','utf8'));
const ranges=series('Biometric60'), textures=series('Phase9dTexture');
assert.equal(images.results.length,6);
assert.equal(Object.keys(ranges).length,6);
const results={
  phase:'9D',status:'passed',baseCommit:'8faf264',validation:{
    gameAppLines,unitTests,hygiene:hygiene.split('\n').find(line=>line.startsWith('Hygiene:')),
    build:true,authoredPuzzles:puzzles.results,
    onePixelRadianceLeakage:{renderer:rc.renderer,hardwareAccelerated:false,highestWithJfa:wallChecks,
      reducedWithJfa:tier2.samples,relativeLeakage:0,
    },
  },
  survey:{
    maps:60,
    seedRule:'morphology- + Math.imul(i+1,0x45d9f3b).toString(36), per biome; i=0..9',
    solidRates:'raster collision cells inside outer shell; regional areas partitioned along authored main route',
    hiddenChambers:'closed before mining, enterable after mining; pressure vents reported separately',
    textureFingerprints:{metric:'max absolute Pearson r on 15 pairs of monochrome x/y gradient fields',...textures},
    blindShapeRecognition:series('Phase9dBlind'),
    biomeRanges:ranges,
  },
  images,
  buildFiles:await Promise.all((await readdir('dist',{recursive:true,withFileTypes:true}))
    .filter(x=>x.isFile()).map(async f=>{
      const path=join(f.parentPath,f.name), bytes=await readFile(path);
      return {path,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
    })),
};
await writeFile('artifacts/phase-9d-report.json',JSON.stringify(results,null,2)+'\n');
