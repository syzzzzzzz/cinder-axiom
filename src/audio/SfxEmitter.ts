import { ComboPitch } from './SfxDynamics';
import { contactGate, priority, sfxBuffer, soundGap, type SfxKind } from './SfxMaterials';
import { AcousticPath, SpatialVoice } from './AcousticPath';
import type { GridWorld } from '../core/GridWorld';

type Voice={src:AudioBufferSourceNode;space:SpatialVoice;id:SfxKind;rank:number;stop:()=>void};
const preloads: SfxKind[]=['collapse','blast','backdraft','brittle','breach','chain','valve','wind'];
export class SfxEmitter {
  readonly combo=new ComboPitch();
  readonly path=new AcousticPath();
  private readonly buffers=new Map<string,AudioBuffer>();
  private readonly voices=new Set<Voice>();
  private earshot = Infinity;
  private readonly contact = new Map<SfxKind, number>();
  private readonly last=new Map<SfxKind,number>();
  private readonly timers=new Set<ReturnType<typeof setTimeout>>();
  get nodeCount(){return 5*this.voices.size;}
  setWorld(world:GridWorld|null){this.path.world=world;}
  listener(x:number,y:number,width:number,play=false){
    if(Number.isFinite(x+y+width)&&width>0){this.path.x=x;this.path.y=y;this.path.width=width;}
    this.earshot = play ? Math.min(196, width * .47) : Infinity;
  }
  audible(x?:number,y?:number){
    return x === undefined || y === undefined || (x-this.path.x)**2 + (y-this.path.y)**2 <= this.earshot**2;
  }
  proximity(x:number,y:number){
    const p=this.path,r2=((x-p.x)**2+(y-p.y)**2)/(p.width*p.width);
    return r2<1.32**2?1/(1+3*r2):0;
  }
  private cached(c:BaseAudioContext,id:SfxKind,hz:number,chime:boolean,weight:number){
    const freq=chime||id==='prism'||id==='chest'||id==='coin'||id==='discovery'||id==='breach'?hz:600;
    const grade=id==='collapse'?Math.round(weight*4)/4:1;
    const key=c.sampleRate+'/'+id+'/'+freq.toFixed(2)+'/'+Number(chime)+'/'+grade;
    let buffer=this.buffers.get(key);
    if(!buffer){
      buffer=sfxBuffer(c,id,freq,chime,grade);
      if(this.buffers.size>=80)this.buffers.delete(this.buffers.keys().next().value!);
      this.buffers.set(key,buffer);
    }
    return buffer;
  }
  warm(c:BaseAudioContext){
    // Keep the first trusted input responsive. A sound used before its turn is still cached on demand.
    let i = 0;
    const prepare = () => {
      if (i < preloads.length) this.cached(c, preloads[i], 600, false, 1);
      else this.cached(c, 'collapse', 600, false, (i - preloads.length) / 4);
      if (++i < preloads.length + 4) setTimeout(prepare, 16);
    };
    setTimeout(prepare, 0);
  }
  looping(id:SfxKind){
    for (const voice of this.voices) if (voice.id === id && voice.src.loop) return true;
    return false;
  }
  stopLoop(id:SfxKind){
    for (const v of this.voices) if (v.id === id && v.src.loop) {
      const time = v.src.context.currentTime;
      v.src.loop = false;
      v.space.dry.gain.setTargetAtTime(0, time, .012);
      v.space.wet.gain.setTargetAtTime(0, time, .012);
      v.src.stop(time + .08);
    }
  }
  valveStop(){this.stopLoop('valve');}
  play(c:BaseAudioContext,bus:AudioNode,id:SfxKind,x?:number,y?:number,hz=600,chime=false,
    loop=false,level=1,wetBus?:AudioNode|null,shape=1){
    const t = c.currentTime, gate = contactGate(id);
    if (gate?.onset) {
      const previous = this.contact.get(id) ?? -Infinity;
      this.contact.set(id, t);
      if (t - previous < gate.gap) return false;
    }
    const rank=priority(id),m=this.path.sample(x,y);
    if (gate) m.hz = Math.min(gate.hz, m.hz);
    let count=0,victim:Voice|undefined;
    for(const voice of this.voices){
      if(voice.id===id){
        count++;
        if(loop&&voice.src.loop){voice.space.apply(m,t,level,1,true);return false;}
      }
      if(voice.rank<rank && (!victim||voice.rank<victim.rank))victim=voice;
    }
    if(count>=(gate?.limit ?? 5)||(!chime&&t-(this.last.get(id)??-Infinity)<soundGap(id)))return false;
    if(this.voices.size>=16){
      if(!victim)return false;
      victim.stop();
    }
    this.last.set(id,t);
    const pure=chime||id==='heartbeat'||id==='hitstop'||id==='discovery'||id==='prism'||id==='chest'||loop;
    const src=c.createBufferSource();
    src.buffer=this.cached(c,id,hz,chime,shape);src.loop=loop;
    const blastRate=id==='blast'?Math.max(.64,Math.min(1.20,(140-(shape-10)*2.4)/124)):1;
    src.playbackRate.value=blastRate*(pure?1:.95+.10*Math.random());
    const space=new SpatialVoice(c,src,bus,wetBus);
    if (loop) space.dry.gain.value = space.wet.gain.value = 0;
    space.apply(m,t,level,pure?1:.90+.20*Math.random(),loop);
    const voice:Voice={src,space,id,rank,stop:()=>{
      if(!this.voices.delete(voice))return;
      src.onended=null;try{src.stop();}catch{/* Already ended. */}
      src.disconnect();space.disconnect();
    }};
    this.voices.add(voice);src.onended=voice.stop;src.start();return true;
  }
  audition(play:()=>void,count:number){
    for(const h of this.timers)clearTimeout(h);this.timers.clear();
    const n=Math.min(16,Math.max(0,Math.trunc(count)||0));this.combo.reset();
    for(let i=0;i<n;i++){if(!i){play();continue;}
      const h=setTimeout(()=>{this.timers.delete(h);play();},i*250);this.timers.add(h);}
    return n;
  }
  reset(){
    for(const v of this.voices)v.stop();
    for(const h of this.timers)clearTimeout(h);
    this.timers.clear();this.last.clear();this.contact.clear();this.combo.reset();
  }
}
