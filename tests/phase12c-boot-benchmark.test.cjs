const test=require('node:test');
const a=require('node:assert/strict');
const bench=require('../.test-build/perf/BootBenchmark');
const stress=require('../.test-build/perf/StressBenchmark');
const policy=require('../.test-build/perf/BootPolicy');
const {QUALITY_PROFILES,effectiveProfile}=require('../.test-build/perf/QualityProfiles');

test('12C warmup frames never influence the 60-sample steady trimmed mean or percentiles',()=>{
 const warmup=Array.from({length:bench.WARMUP_FRAMES},(_,i)=>200+i*15);
 const samples=Array.from({length:bench.SAMPLE_FRAMES},(_,i)=>bench.SAMPLE_FRAMES-i);
 const frames=[...warmup,...samples];
 const s=bench.measuredStats(frames);
 a.deepEqual({p50:s.p50,p75:s.p75,p95:s.p95},{p50:30,p75:45,p95:57});
 a.equal(s.steady,30.5);
 a.ok(!bench.isSampleFrame(0) && !bench.isSampleFrame(bench.WARMUP_FRAMES-1) && bench.isSampleFrame(bench.WARMUP_FRAMES));
 a.ok(bench.isSampleFrame(bench.WARMUP_FRAMES+bench.SAMPLE_FRAMES-1)
  && !bench.isSampleFrame(bench.WARMUP_FRAMES+bench.SAMPLE_FRAMES));
 a.throws(()=>bench.measuredStats(frames.slice(0,-1)),RangeError);
});

test('12C scores, jitter clamp, smooth high-end curve and short-board caps reproduce exact formulas',()=>{
 const neutral=bench.computeScores(bench.GPU_REF_MS,bench.CPU_REF_MS,10,10,false);
 a.deepEqual(neutral,{gpuScore:1000,cpuScore:1000,stabilityScore:1000,totalScore:1000,
  bottleneck:'BALANCED',grade:'A',tier:'HIGH'});
 const imbalance=bench.computeScores(bench.GPU_REF_MS*4,.5,10,20,false);
 a.equal(imbalance.gpuScore,250);
 a.equal(imbalance.stabilityScore,200);
 a.equal(imbalance.totalScore,Math.round(1.25*250));
 a.equal(imbalance.bottleneck,'GPU');
 a.equal(bench.computeScores(4,bench.CPU_REF_MS*4,5,8,false).bottleneck,'CPU');
 const mixed=bench.computeScores(15,10,16,20,false);
 a.equal(mixed.stabilityScore,800);
 a.ok(mixed.totalScore>1000&&mixed.totalScore<1600);
});

test('12C trimmed-mean + compressed curve stays tightly stable against tail spikes (fails on old P75/inverse)',()=>{
 // 20% tail spikes (12/60) are completely trimmed out of steady mean.
 const runA=Array.from({length:60},()=>7.2);
 const run20=[...Array(48).fill(7.2),...Array(12).fill(12.5)];
 const sA=bench.sampleStats(runA),s20=bench.sampleStats(run20);
 a.ok(Math.abs(sA.steady-7.2)<1e-12);
 a.ok(Math.abs(s20.steady-7.2)<1e-12);
 // Even 27% tail spikes (16/60) jump P75 by +5.3ms, while trimmed steady shifts <0.6ms and stays ULTRA.
 const run27=[...Array(44).fill(7.2),...Array(16).fill(12.5)];
 const s27=bench.sampleStats(run27);
 a.ok(s27.p75-sA.p75>5);
 a.ok(s27.steady-sA.steady<0.65);
 const scA=bench.computeScores(sA.steady,5.0,16.7,16.8,false,16.7);
 const sc20=bench.computeScores(s20.steady,5.0,16.7,16.8,false,16.7);
 const sc27=bench.computeScores(s27.steady,5.0,16.7,16.8,false,16.7);
 a.equal(scA.totalScore,sc20.totalScore);
 a.equal(scA.tier,'ULTRA');a.equal(sc27.tier,'ULTRA');
 a.ok((scA.totalScore-sc27.totalScore)/scA.totalScore<0.07,JSON.stringify({scA,sc27}));
 // High-end +/-5% clock jitter (6.9ms vs 7.5ms) changes score by less than 7%.
 const lo=bench.computeScores(7.5,5.2,16.7,16.8,false,16.7);
 const hi=bench.computeScores(6.9,4.8,16.7,16.8,false,16.7);
 a.ok((hi.totalScore-lo.totalScore)/lo.totalScore<0.07,JSON.stringify({lo,hi}));
 a.equal(lo.tier,'ULTRA');a.equal(hi.tier,'ULTRA');
});

test('12C includes both inclusive edges of each grade; all recognized software scores force D LOW',()=>{
 const ids=[[0,'D','LOW'],[379,'D','LOW'],[380,'C','LOW'],[649,'C','LOW'],[650,'B','BALANCED'],
  [999,'B','BALANCED'],[1000,'A','HIGH'],[1599,'A','HIGH'],[1600,'S','ULTRA'],[2399,'S','ULTRA'],
  [2400,'S+','ULTRA'],[35000,'S+','ULTRA']];
 for(const [n,grade,tier] of ids){
  a.deepEqual(bench.rateScore(n,false),{grade,tier});
  a.deepEqual(bench.rateScore(n,true),{grade:'D',tier:'LOW'});
 }
 const gl=renderer=>({MAX_TEXTURE_SIZE:99,getExtension:()=>({UNMASKED_RENDERER_WEBGL:40}),
  getParameter:x=>x===99?16384:renderer});
 for(const renderer of ['SwiftShader','llvmpipe','Software','Microsoft Basic Render Driver']){
  a.ok(bench.detectHardware(gl(renderer)).isSoftwareRenderer);
 }
 const hidden=bench.detectHardware({...gl('NVIDIA'),getExtension:()=>null});
 a.equal(hidden.renderer,'masked');a.equal(hidden.maxTextureSize,16384);
 a.equal(hidden.isSoftwareRenderer,false);
});

test('12C fingerprint/version reject stale or impossible cache data; skip is explicit or headless',()=>{
 const m=new Map(),store={getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v)};
 const hw=bench.detectHardware(null);
 const p={...bench.computeScores(16,9,16,20,hw.isSoftwareRenderer),
  fingerprint:hw.fingerprint,benchVersion:bench.BENCH_VERSION,isSoftwareRenderer:hw.isSoftwareRenderer,
  gpuSteadyMs:16,cpuSteadyMs:9,
  gpuP50Ms:15,gpuP75Ms:17,gpuP95Ms:18,cpuP50Ms:8,cpuP75Ms:10,cpuP95Ms:11,
  totalP50Ms:16,totalP95Ms:20,cadenceP90Ms:20,frameSamples:bench.SAMPLE_FRAMES,
  renderProxyP75Ms:null,timingSource:'gpu-query',gpuTimingSupported:true,
  validGpuSamples:bench.SAMPLE_FRAMES-1,manualLocked:true,manualTier:'HIGH',timestamp:100};
 let didWork=false;
 const hit=()=>bench.getCachedProfile(hw,store)??(didWork=true);
 bench.saveProfile(p,store);
 a.deepEqual(hit(),p);a.equal(didWork,false);
 a.equal(bench.getCachedProfile({...hw,fingerprint:'changed'},store),null);
 bench.saveProfile({...p,benchVersion:bench.BENCH_VERSION-1},store);
 a.equal(bench.getCachedProfile(hw,store),null);
 bench.saveProfile({...p,totalScore:p.totalScore+1},store);
 a.equal(bench.getCachedProfile(hw,store),null);
 for(const bad of [{cadenceP90Ms:15},{cadenceP90Ms:21},{cadenceP90Ms:null},{frameSamples:bench.SAMPLE_FRAMES-1}]){
  bench.saveProfile({...p,...bad},store);a.equal(bench.getCachedProfile(hw,store),null);
 }
 a.equal(bench.shouldSkipBenchmark('?skipBench=1&run=0',false),true);
 a.equal(bench.shouldSkipBenchmark('',true),true);
 a.equal(bench.shouldSkipBenchmark('?skipBench=0',false),false);
});

test('12C manual policy overrides new recommendations and restores automatic without losing the score',()=>{
 const m=new Map(),store={getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v)};
 a.equal(policy.readManualQuality(store),undefined);
 a.equal(policy.resolveManualQuality(undefined,null,'highest'),'ULTRA');
 policy.persistManualQuality(store,'HIGH');
 a.equal(policy.resolveManualQuality(policy.readManualQuality(store),'LOW','eco'),'HIGH');
 policy.persistManualQuality(store,null);
 a.equal(policy.resolveManualQuality(policy.readManualQuality(store),'ULTRA','highest'),null);
 a.equal(effectiveProfile('HIGH',2,true).tier,'HIGH');
 a.equal(effectiveProfile('HIGH',2,false).tier,'LOW');
});

test('12C four baselines bind independent RC/SSR, field and physical budgets',()=>{
 const rows=Object.values(QUALITY_PROFILES);
 a.deepEqual(rows.map(q=>[q.rcScale,q.ssrSteps,q.fieldStride,q.rigidBudget]),[
  [1,24,1,128],[1,8,1,20],[.75,0,2,12],[.5,0,2,6],
 ]);
 a.ok(rows[0].multiBounce&&rows[1].multiBounce&&!rows[2].multiBounce&&!rows[3].postProcessing);
 a.ok(rows[3].particleBudget<rows[0].particleBudget&&rows[2].sleepTicks<rows[0].sleepTicks);
});

test('query quorum accepts half..full real rows; never scores an unmeasured renderer',()=>{
 const min=Math.ceil(bench.SAMPLE_FRAMES/2);
 for(const n of [0,1,min-1,min,bench.SAMPLE_FRAMES-1,bench.SAMPLE_FRAMES]){
  const raw=Array.from({length:n},(_,i)=>1+i);
  a.equal(bench.gpuStats(raw)?.p75??null,n<min?null:Math.ceil(n*.75));
 }
});

test('abundant absolute headroom is balanced; isolated display spike does not downgrade',()=>{
 const frames=[...Array(bench.SAMPLE_FRAMES-1).fill(16.7),180];
 const {p50,p95}=bench.sampleStats(frames),p90=bench.cadenceP90(frames);
 const score=bench.computeScores(7,4.5,p50,p95,false,p90);
 a.equal(score.bottleneck,'BALANCED');a.equal(score.tier,'ULTRA');
 a.notEqual(bench.computeScores(7,4.5,55,60,false).tier,'ULTRA');
 a.notEqual(bench.computeScores(7,4.5,16,45,false).tier,'ULTRA');
});

test('P90 scoring ignores up to 10% isolated hitches but flags persistent misses; P95 is unmodified',()=>{
 for(const hitches of [0,2,6,7,10]){
  const frames=[...Array(bench.SAMPLE_FRAMES-hitches).fill(16.7),...Array(hitches).fill(50)];
  const {p50,p95}=bench.sampleStats(frames),p90=bench.cadenceP90(frames);
  const score=bench.computeScores(7,4.5,p50,p95,false,p90);
  a.equal(p95,hitches>=4?50:16.7);
  a.equal(score.stabilityScore===1000,hitches<=6);
  a.equal(score.tier==='ULTRA',hitches<=6);
 }
});

test('20s stress test escalates draw load monotonically while preserving smooth 1x simulation steps',()=>{
 const stages=stress.STRESS_STAGES;
 a.equal(stages.length,4);
 a.equal(stages.reduce((s,x)=>s+x.durationMs,0),20000);
 a.ok(stages.every(s=>s.simSteps===1));
 for(let i=1;i<stages.length;i++) a.ok(stages[i].drawPasses>=stages[i-1].drawPasses);
 a.ok(stages[stages.length-1].drawPasses>stages[0].drawPasses);
});

test('unmeasured mobile defaults BALANCED; desktop baseline and software guard stay intact',()=>{
  a.equal(policy.unmeasuredQuality(true,false,true),'BALANCED');
  a.equal(policy.unmeasuredQuality(false,false,true),null);
  a.equal(policy.unmeasuredQuality(false,true,false),'LOW');
});
