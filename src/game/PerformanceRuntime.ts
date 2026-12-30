import { AdaptiveGovernor, classifyDevice, type AdaptiveTier, type QualityMode } from './AdaptiveGovernor';
import { hotPathAllocations } from '../gameplay/ProjectileAllocations';
import type { GameSession } from './GameSession';
import type { SceneView } from './SceneView';
import { effectiveProfile, type QualityTier } from '../perf/QualityProfiles';
import './performance-runtime.css';

const qualityKey = 'mininoita.performance.v1';
const label = {auto:'自动画质',highest:'锁定最高画质',eco:'优先省电'} as const;
const isQuality = (p: unknown): p is QualityMode => p === 'auto' || p === 'highest' || p === 'eco';
export function createPerformanceRuntime(session: GameSession, view: SceneView) {
  const renderer = view.getRendererInfo()?.unmaskedRenderer ?? session.metrics.renderer;
  const mobile = (navigator as Navigator & {userAgentData?:{mobile?:boolean}}).userAgentData?.mobile ??
    (matchMedia('(pointer: coarse)').matches && Math.min(screen.width,screen.height) <= 950);
  const device = classifyDevice(renderer,mobile);
  const governor = new AdaptiveGovernor(device);
  const panel = document.createElement('section'), chooser = document.createElement('select');
  const heading = document.createElement('label'), status = document.createElement('output');
  panel.id='performanceSettings'; panel.hidden=true;
  chooser.id='qualityMode'; heading.htmlFor=chooser.id; heading.textContent='画质与性能 ';
  heading.append(chooser); panel.append(heading,status);
  document.getElementById('gpuBenchF1')?.after(panel);
  for(const value of ['auto','highest','eco'] as const) chooser.add(new Option(label[value],value));
  try {
    const saved=localStorage.getItem(qualityKey);
    if(isQuality(saved)) governor.setMode(saved);
  } catch {}
  chooser.value=governor.mode;
  chooser.onchange=()=>{setMode(chooser.value);};
  let gpu: number | null=null, nextRead=0, nextPanel=0, currentTier:AdaptiveTier=0;
  let fieldCadence:1|2=1, lastAlloc=0, frameAllocs=0, longTaskCount=0, longTaskPeakMs=0;
  const longTaskSupported=typeof PerformanceObserver!=='undefined' &&
    PerformanceObserver.supportedEntryTypes.includes('longtask');
  if(longTaskSupported) {
    const observer = new PerformanceObserver(list=>{
      for(const entry of list.getEntries()){
        longTaskCount++;longTaskPeakMs=Math.max(longTaskPeakMs,entry.duration);
      }
    });
    observer.observe({entryTypes:['longtask']});
  }
  let recommended:QualityTier|null=null, manual:QualityTier|null=null;
  let legacyListener:((mode:QualityMode)=>void)|undefined;
  let effective:QualityTier|null=null;
  function apply() {
    // Science benches and challenge reference solutions always run with the original numerical cadence.
    const authoredLab = session.isPuzzle() || session.showcaseId === 17 ||
      document.body.classList.contains('counterfactual-open');
    currentTier=authoredLab?0:governor.tier;
    const baseline=manual??recommended;
    const profile=baseline?effectiveProfile(baseline,governor.tier,manual!==null):null;
    effective=profile?.tier??null;
    fieldCadence=authoredLab?1:profile?.fieldStride??(session.isDungeon()&&currentTier>0?2:1);
    session.sim.setFieldCadence(fieldCadence);
    session.sim.airflow.stencil.enabled=session.isDungeon();
    session.sim.particles.setBudget(authoredLab?4096:profile?.particleBudget??(currentTier===2?1024:4096));
    session.sim.chunks.setSleepDelay(authoredLab?90:profile?.sleepTicks??90);
    session.structures.setRigidBudget(authoredLab?128:profile?.rigidBudget??128);
    view.setQualityProfile(authoredLab?null:profile);
    view.setAdaptiveTier(currentTier);
  }
  let lastActive = false;
  function frame(now:number,dt:number,primed:boolean) {
    if(now>=nextRead) {
      nextRead=now+250;
      const p=view.getGpuMetrics();
      gpu=p?.gpuTimingSupported?p.gpuTotalMs:null;
    }
    const active = primed && !manual && !session.isMenu() && !document.hidden && !session.paused;
    if (active && lastActive && dt >= 1) governor.observe(dt, gpu);
    else if (!active && lastActive) governor.clearSamples();
    lastActive = active;
    apply();
    const total=hotPathAllocations;
    frameAllocs=Math.max(0,total-lastAlloc);lastAlloc=total;
    panel.hidden=!session.debugBar;
    if(!panel.hidden&&now>=nextPanel) {
      nextPanel=now+200;
      status.textContent='档位 '+currentTier+' · 休眠 '+Math.round(session.sim.chunks.sleepingChunkRatio*100)+
        '% · 场 '+(60/fieldCadence)+' Hz · 池新增 '+frameAllocs+'/帧 · 倒影 '+view.reflectionSteps()+' 步';
    }
  }
  function setMode(mode:unknown) {
    if(!isQuality(mode)) throw new RangeError('性能模式须为 auto、highest 或 eco。');
    governor.setMode(mode); chooser.value=mode; nextPanel=0; apply();
    try {localStorage.setItem(qualityKey,mode);} catch {}
    legacyListener?.(mode);
    return snapshot();
  }
  function snapshot() {
    return {recommendedQuality:recommended,manualQuality:manual,effectiveQuality:effective,
      particleBudget:session.sim.particles.budget,rigidBudget:session.structures.bodies?.budget??null,
      sleepTicks:session.sim.chunks.delay,tier:currentTier,mode:governor.mode,device,fieldCadence,
      sleepingChunkRatio:session.sim.chunks.sleepingChunkRatio,activeChunks:session.sim.chunks.activeChunks,
      hotPathAllocationsPerFrame:frameAllocs,allocationScope:'projectile pool growth and hit-set creation only',
      longTaskSupported,longTaskCount,longTaskPeakMs,
      reflectionSteps:view.reflectionSteps(),
      workerStencilAccepted:session.sim.airflow.stencil.accepted,
      workerStencilDiscarded:session.sim.airflow.stencil.discarded};
  }
  function setBootQuality(base:QualityTier|null, lock:QualityTier|null) {
    if(recommended===base && manual===lock)return;
    recommended=base;manual=lock;
    governor.setMode('auto');
    governor.resetHeadroom();
    chooser.value=lock==='ULTRA'?'highest':lock==='LOW'?'eco':'auto';
    apply();nextPanel=0;
  }
  function onLegacyQualityChange(listener:(mode:QualityMode)=>void) {legacyListener=listener;}
  return {frame,setMode,snapshot,setBootQuality,onLegacyQualityChange};
}
export type PerformanceRuntime=ReturnType<typeof createPerformanceRuntime>;
