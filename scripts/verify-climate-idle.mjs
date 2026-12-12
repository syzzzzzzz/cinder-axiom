// Fixed-tick Node comparison against another checkout. No GPU or browser FPS claims.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const old=resolve(process.argv[2]??'.'), out=resolve(process.argv[3]??'artifacts/climate-idle-comparison.json');
const staging=mkdtempSync(join(tmpdir(),'mininoita-p0-'));
const driver=`
import {SimulationEngine} from './src/core/SimulationEngine';
import {configureDepthGradient} from './src/gameplay/BiomeClimate';
import {generateMacroTower} from './src/gameplay/MacroTower';
const key=process.argv[2], mode=process.argv[3];
const [depth,biome]=key==='mines'?[1,'MINES']:[5,'FOUNDRY'];
const sim=new SimulationEngine(1600,960);
const draft=generateMacroTower(sim,'LOCAL-QA-V220',depth,biome,[],false);
configureDepthGradient(sim,depth,biome);
if(mode==='viewport'){
 const {x,y}=draft.spawn, l=Math.max(0,x-240), t=Math.max(0,y-135);
 sim.setActiveWindow(l,t,l+479,t+269);
}
const v=[];
for(let tick=1;tick<=360;tick++){
 const t=performance.now();sim.step();
 if(tick>240)v.push({fullMs:performance.now()-t,thermalMs:sim.phaseMs.thermal,
   visitedCells:sim.thermal.visitedCells??null,updatedCells:sim.thermal.updatedCells,
   sleepingRatio:sim.chunks.sleepingChunkRatio,
   awakeChunks:sim.chunks.activeChunks});
}
const stats={};
for(const k of Object.keys(v[0])){
 const a=v.map(x=>x[k]).filter(x=>x!==null).sort((a,b)=>a-b);
 stats[k]=a.length?{p50:a[Math.ceil(a.length*.5)-1],p95:a[Math.ceil(a.length*.95)-1]}:null;
}
console.log(JSON.stringify({key,depth,biome,mode,ticks:360,measured:120,stats,spawn:draft.spawn}));
`;
try{
 const results=[];
 for(const [label,root] of [['baseline',old],['candidate',process.cwd()]]){
   const p=join(staging,label+'.cjs');
   await build({stdin:{contents:driver,loader:'ts',resolveDir:root},bundle:true,platform:'node',outfile:p});
   for(const [key,mode] of [['mines','viewport'],['foundry','viewport'],['mines','full']]){
     const r=spawnSync(process.execPath,[p,key,mode],{encoding:'utf8',timeout:210000});
     assert.equal(r.status,0,r.error?.message??r.stderr);
     const row={label,...JSON.parse(r.stdout)};results.push(row);
     console.log(label,key,mode,JSON.stringify(row.stats));
   }
 }
 writeFileSync(out,JSON.stringify({node:process.version,seed:'LOCAL-QA-V220',
   description:'Generated dungeon stationary 60 Hz ticks, both CPU-only; no actors, mouse input, player or GPU.',results},null,2)+'\n');
} finally {rmSync(staging,{recursive:true,force:true});}
