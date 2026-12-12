// Serialized by Playwright. All audio comes from the shipped engine; never synthesize test substitutes.
export async function renderFixture({clip,rate}){
  const {MusicEngine}=await import('/src/audio/MusicEngine.ts');
  const {AudioMixer}=await import('/src/audio/AudioMixer.ts');
  const {SfxEmitter}=await import('/src/audio/SfxEmitter.ts');
  const wall=clip.wall!==undefined, boss=clip.track==='boss_crucible';
  const beats=wall?.85:boss?480/144+4*240/150:clip.bars*240/clip.bpm;
  const ctx=new OfflineAudioContext(2,Math.ceil((beats+(wall?0:1.25))*rate),rate);
  const mixer=new AudioMixer(),music=new MusicEngine(),emitter=new SfxEmitter();
  const baseRandom=Math.random;let seed=421;
  Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  try{
    if(clip.stress){mixer.bgmVolume=1;mixer.sfxVolume=1;}
    mixer.attach(ctx);
    mixer.setSpace(clip.space);
    if(!wall){
      music.setScene({mode:'ROGUELIKE',trackId:clip.track,intensity:clip.intensity,bossPhase:boss?2:0});
      music.attach(ctx,mixer.musicBus,n=>music.activeAudioNodes+n<=96,{
        bassBus:mixer.bassBus,padBus:mixer.bassBus||mixer.musicBus,subBus:mixer.subBus,snareWetBus:mixer.snareWetBus,
        glassWetBus:mixer.glassWetBus,triggerKick:t=>mixer.triggerKickSidechain(t),
        setMusicCutoff:hz=>mixer.setMusicCutoff(hz),scheduleMusicBreath:(a,b)=>mixer.scheduleMusicBreath(a,b)
      });
    }
    const admissions={},states=[];
    if(wall){
      const {GridWorld}=await import('/src/core/GridWorld.ts');
      const {STONE}=await import('/src/core/materials.ts');
      const world=new GridWorld(100,52);
      for(let dx=0;dx<clip.wall;dx++)for(let y=0;y<52;y++)world.set(40+dx,y,STONE);
      emitter.setWorld(world);
    }
    emitter.listener(15,26,128);
    const play=(id,fx=0)=>{
      const ok=emitter.play(ctx,mixer.sfxBus,id,clip.stress?15:65,26,600,false,false,1,mixer.sfxWetBus,fx);
      admissions[id]=(admissions[id]||0)+(ok?1:0);
    };
    if(wall)play('spark');
    let last=-1,ending=false;
    const step=()=>{
      if(wall)return;
      if(boss&&ctx.currentTime>.7)music.setScene({bossPhase:3});
      if(clip.coda&&!ending&&ctx.currentTime>=beats-240/clip.bpm){music.stinger('victory');ending=true;}
      music.scheduleUntil(Math.min(beats+.012,ctx.currentTime+.12));
      const s=music.snapshot(),key=[s.bossPhase,s.transition,s.layer].join('/');
      if(states.at(-1)?.key!==key)states.push({key,at:ctx.currentTime,layer:s.layer,bpm:s.bpm,transpose:s.transposeSemitones});
      if(clip.stress&&s.bossPhase===3){
        mixer.setTension(true);
        if(ctx.currentTime-last>.3){
          for(const [id,amount] of [['blast',48],['collapse',1],['heartbeat',0]])play(id,amount);
          mixer.triggerImpactDuck(1);last=ctx.currentTime;
        }
      }
    };
    step();
    // Register every native suspension before rendering starts; offline rendering can outrun promise continuations.
    const pumps=[];
    for(let t=.08;!wall&&t<beats;t+=.08)pumps.push(ctx.suspend(t).then(()=>{step();return ctx.resume();}));
    const audio=await ctx.startRendering();await Promise.all(pumps);
    const frames=audio.length,l=audio.getChannelData(0),r=audio.getChannelData(1);
    const data=new Float32Array(frames*2);
    let peak=0,clipped=0,power=0;
    for(let i=0;i<frames;i++){
      for(let ch=0;ch<2;ch++){
        const v=ch?r[i]:l[i];if(!Number.isFinite(v))throw Error('Non-finite PCM');
        data[i*2+ch]=v;peak=Math.max(peak,Math.abs(v));power+=v*v;if(Math.abs(v)>=.999)clipped++;
      }
    }
    const raw=new Uint8Array(data.buffer);let binary='';
    for(let i=0;i<raw.length;i+=16384)binary+=String.fromCharCode(...raw.subarray(i,i+16384));
    return {pcm:btoa(binary),stats:{frames,seconds:frames/rate,peak,clipped,rms:Math.sqrt(power/data.length),admissions,states}};
  }finally{emitter.reset();music.resetScene();Math.random=baseRandom;}
}
