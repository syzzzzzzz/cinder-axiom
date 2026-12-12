import {spawnSync} from 'node:child_process';
export const db=a=>20*Math.log10(Math.max(1e-12,a));
export function ffmpeg(args,input,bytes=8e6){
  const r=spawnSync('ffmpeg',['-nostdin','-hide_banner',...args],{input,maxBuffer:bytes});
  if(r.error||r.status!==0)throw Error(String(r.error??r.stderr));
  return r;
}
export function measure(pcm,rate){
  const src=['-f','f32le','-ar',String(rate),'-ac','2','-i','pipe:0'];
  const summary=String(ffmpeg([...src,'-af','ebur128=framelog=verbose','-f','null','-'],pcm).stderr);
  const m=summary.match(/Integrated loudness:\s+I:\s*(-?[\d.]+) LUFS/g)?.at(-1);
  if(!m)throw Error('Missing EBU R128 metering result');
  const lufs=Number(m.match(/(-?[\d.]+) LUFS/)[1]);
  const filter=(af,size)=>ffmpeg(['-v','error',...src,'-af',af,'-f','f32le','pipe:1'],pcm,size).stdout;
  const over=filter('aresample='+rate*4+':filter_size=64',pcm.length*4+65536);
  let max=0;for(let i=0;i<over.length;i+=4)max=Math.max(max,Math.abs(over.readFloatLE(i)));
  const hp=filter('highpass=f=4000:p=2',pcm.length+65536);
  let energy=0;for(let i=0;i<hp.length;i+=4)energy+=hp.readFloatLE(i)**2;
  return {samplePeak4xDbTP:db(max),integratedLUFS:lufs,highBandRmsDbFS:db(Math.sqrt(energy/(hp.length/4)))};
}

// The production bar line includes MusicEngine's 25 ms head start. Tails are not muted by this meter.
export function transitionEnvelope(pcm,rate){
  const crash=.025+2*240/144, windows=[];
  for(let ms=-160;ms<60;ms+=20){
    const start=Math.round((crash+ms/1000)*rate),end=Math.round((crash+(ms+20)/1000)*rate);
    let sum=0;
    for(let i=start;i<end;i++)for(let ch=0;ch<2;ch++)sum+=pcm.readFloatLE(i*8+ch*4)**2;
    windows.push({relativeMs:ms,durationMs:20,rmsDbFS:db(Math.sqrt(sum/(2*(end-start))))});
  }
  return {crashSeconds:crash,programmedBreathMs:104,
    note:'Gain-gated musical break; continuous room tails/compressor delay need not yield digital silence.',
    windows};
}
