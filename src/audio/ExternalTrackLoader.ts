const slots = {
  mines:['explore','combat','intense'],frozen_crystal:['explore','combat','intense'],
  boss_crucible:['phase1','phase2','phase3'],sanctum:['explore'],
} as const;
type TrackKey=keyof typeof slots;
interface Track {bpm:number;bars:number;stems:Record<string,string>}
export interface ExternalManifest {enabled:boolean;tracks:Partial<Record<TrackKey,Track>>}
const isKey=(v:string):v is TrackKey=>Object.hasOwn(slots,v);
export function parseExternalManifest(value:unknown):ExternalManifest {
  const off:ExternalManifest={enabled:false,tracks:{}};
  if(!value||typeof value!=='object'||!('enabled' in value)||value.enabled!==true||
    !('tracks' in value)||!value.tracks||typeof value.tracks!=='object') return off;
  const tracks:ExternalManifest['tracks']={};
  for(const [id,raw] of Object.entries(value.tracks)){
    if(!isKey(id)||!raw||typeof raw!=='object')continue;
    const {bpm,bars,stems}=raw;
    if(!Number.isFinite(bpm)||bpm<40||bpm>240||!Number.isInteger(bars)||bars<1||bars>32||!stems)continue;
    const good:Record<string,string>={};
    for(const name of slots[id]){
      const p=stems[name];
      if(typeof p!=='string'||p.length>180||
        !/^tracks\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:opus|ogg|mp3)$/i.test(p))break;
      good[name]=p;
    }
    if(Object.keys(good).length===slots[id].length)tracks[id]={bpm,bars,stems:good};
  }
  return {enabled:Object.keys(tracks).length>0,tracks};
}
export interface StemIO {manifest():Promise<unknown>;audio(path:string):Promise<ArrayBuffer|null>}
function reader():StemIO {
  // The worker is mandatory program code, outside the optional /audio/ directory.
  // A missing optional recording never becomes a failed page media or module load.
  let id=0, worker:Worker|undefined, failed=false;
  const wait=new Map<number,(bytes:ArrayBuffer|null)=>void>();
  const read=(path:string)=>new Promise<ArrayBuffer|null>(done=>{
    if(failed||typeof Worker==='undefined')return done(null);
    try{
      if(!worker){
        worker=new Worker('/audio-asset-reader.js',{name:'optional-audio-reader'});
        worker.onmessage=e=>{const cb=wait.get(e.data.id);wait.delete(e.data.id);cb?.(e.data.bytes);};
        worker.onerror=e=>{e.preventDefault();failed=true;for(const cb of wait.values())cb(null);wait.clear();};
      }
      const ticket=++id;wait.set(ticket,done);worker.postMessage({id:ticket,path});
    }catch{failed=true;wait.delete(id);done(null);}
  });
  return {audio:read,manifest:async()=>{
    const b=await read('manifest.json');return b?JSON.parse(new TextDecoder().decode(b)):null;
  }};
}
type Voice={src:AudioBufferSourceNode;gain:GainNode};
type Pack={track:Track,buffers:AudioBuffer[],duration:number};
export class ExternalTrackLoader {
  private manifest?:Promise<ExternalManifest>;
  private pending?:Promise<boolean>;
  private generation=0;
  private context?:BaseAudioContext;
  private prepared='';
  private pack?:Pack;
  private playing='';
  private voices:Voice[]=[];
  private all=new Set<Voice>();
  constructor(private io:StemIO=reader()){}
  get source():'Synth Engine'|'Custom Stems' {return this.playing?'Custom Stems':'Synth Engine';}
  get activeAudioNodes(){return this.all.size*2;}
  prepare(ctx:BaseAudioContext,zone:string):Promise<boolean>{
    if(!isKey(zone))return Promise.resolve(false);
    if(this.context===ctx&&this.prepared===zone&&this.pending)return this.pending;
    if(this.context && this.context!==ctx)this.reset();
    const gen=++this.generation;this.context=ctx;this.prepared=zone;this.pack=undefined;
    this.manifest??=this.io.manifest().then(parseExternalManifest).catch(()=>parseExternalManifest(null));
    this.pending=(async()=>{
      try{
        const track=(await this.manifest!).tracks[zone];if(!track)return false;
        const duration=track.bars*240/track.bpm,buffers:AudioBuffer[]=[];
        // Sequential decode caps temporary allocations. Unfinished mixes are never started.
        if(duration>96)return false;
        for(const stem of slots[zone]){
          if(gen!==this.generation)return false;
          const bytes=await this.io.audio(track.stems[stem]);
          if(gen!==this.generation||!bytes?.byteLength||bytes.byteLength>12*1024*1024)return false;
          const b=await ctx.decodeAudioData(bytes);
          if(b.numberOfChannels>2||!Number.isFinite(b.duration)||Math.abs(b.duration-duration)>.12)return false;
          buffers.push(b);
        }
        if(gen!==this.generation)return false;
        // Avoid sampling encoder padding beyond any stem's end; playbackRate preserves the exact loop period.
        this.pack={track,buffers,duration:Math.min(duration,...buffers.map(b=>b.duration))};return true;
      }catch{return false;}
    })();
    return this.pending;
  }
  private fadeOut(t:number,seconds:number){
    for(const v of this.voices){
      const gain=v.gain.gain;
      if(typeof gain.cancelAndHoldAtTime==='function')gain.cancelAndHoldAtTime(t);
      else{gain.cancelScheduledValues(t);gain.setValueAtTime(gain.value,t);}
      gain.linearRampToValueAtTime(0,t+seconds);
      try{v.src.stop(t+seconds+.01);}catch{ /* An ended source is already silent. */ }
    }
    this.playing='';this.voices=[];
  }
  sync(c:BaseAudioContext,bus:AudioNode,zone:string,t:number,phaseBeats:number,bpm:number,
    weights:readonly number[],setSynth?:(gain:number,at:number,fade:number)=>void){
    if(![t,phaseBeats,bpm].every(Number.isFinite)||bpm<1||bpm>300)return false;
    if(Math.abs(phaseBeats/4-Math.round(phaseBeats/4))>1e-5)return !!this.playing;
    const p=this.context===c&&zone===this.prepared?this.pack:undefined;
    t=Math.max(c.currentTime,t);const fade=Math.min(.15,30/bpm);
    if(!p){if(this.playing){this.fadeOut(t,fade);setSynth?.(1,t,fade);}return false;}
    const span=p.track.bars*4,rate=p.duration*bpm/(60*span);
    if(this.playing!==zone){
      this.fadeOut(t,fade);
      try{
        const offset=((phaseBeats%span+span)%span)/span*p.duration;
        for(const b of p.buffers){
          const src=c.createBufferSource(),gain=c.createGain();src.buffer=b;src.loop=true;
          src.loopStart=0;src.loopEnd=p.duration;src.playbackRate.setValueAtTime(rate,t);
          gain.gain.value=0;src.connect(gain);gain.connect(bus);
          const v={src,gain};this.all.add(v);this.voices.push(v);
          src.onended=()=>{src.disconnect();gain.disconnect();this.all.delete(v);};
          src.start(t,offset);
        }
        this.playing=zone;setSynth?.(0,t,fade);
      }catch{this.fadeOut(t,fade);setSynth?.(1,t,fade);return false;}
    }
    for(let i=0;i<this.voices.length;i++){
      const v=this.voices[i],w=weights[i];
      v.src.playbackRate.setValueAtTime(rate,t);
      v.gain.gain.setTargetAtTime(Number.isFinite(w)?Math.max(0,Math.min(1,w)):0,t,fade/3);
    }
    return true;
  }
  reset(){
    ++this.generation;this.pending=undefined;this.pack=undefined;this.prepared='';this.playing='';
    for(const {src,gain} of this.all){src.onended=null;try{src.stop();}catch{}src.disconnect();gain.disconnect();}
    this.all.clear();this.voices=[];this.context=undefined;
  }
}
