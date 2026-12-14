import { IntensityDirector, intensityLayer, type SceneThreat } from './IntensityDirector';
import { SCORES, SEQUENCES, TRACK_IDS, humanTime, stepTime, type TrackId, type NoteStep } from './ScoreLibrary';
import { SynthInstruments, type InstrumentRouting } from './SynthInstruments';
import { ExternalTrackLoader } from './ExternalTrackLoader';
import type { CueReason } from './StoryMusic';
import { backingTrack, cueInfo, cueScore } from './MusicAlbum';
import { midiToHz } from './MusicTheory';

export interface ScoreScene extends SceneThreat {
  mode?:string; biomeId?:string|null; depth?:number; mutators?:readonly string[]; hp?:number;
  cueReason?:CueReason;cueId?:string|null; albumAuto?:boolean; deathColor?:'stone'|'ember'|'abyss'|'still';
  trackId?:TrackId|null; underwater?:boolean; combatEvent?:number; transposeSemitones?:number;
}
type Timbre = 'bass'|'lead'|'pad'|'glass'|'harp'|'brass'|'timpani'|'spiccato'|'marimba';
const zones=new Set(['MINES','FLOODED','CORROSIVE','FOUNDRY','FROZEN_VAULT','CRYSTAL_HALL']);
const scales={mines:'D_PHRYGIAN',frozen_crystal:'F_SHARP_NATURAL_MINOR',
  boss_crucible:'E_PHRYGIAN_DOMINANT',sanctum:'D_MINOR_9'};
const routeKeys=['bassBus','subBus','padBus','leadBus','drumBus','glassBus','snareWetBus','glassWetBus'] as const;
const mineRoots=[73.416,87.307,73.416,58.270];
const roots=[92.49861,73.41619,61.73541,69.29566];
const sanctumBass=[146.83238,116.54094,97.99886,110];
export class MusicEngine {
  private scheduleBreath?: (cutAt:number,resumeAt:number)=>void;
  private cutoffSink?: (hz:number)=>void;
  private cutoffValue=18000;
  private syncCutoff(){
    const s=this.scene,base=s.paused||s.rest?650:s.mutators?.includes('PERPETUAL_DARKNESS')?1050:18000;
    if(this.cutoffValue!==base){this.cutoffValue=base;this.cutoffSink?.(base);}
  }
  private audible=true;
  get enabled(){return this.audible;}
  set enabled(value:boolean){
    if(this.audible===value)return;
    this.audible=value;
    if(!value){
      this.external.reset();this.prepared='';this.synthetic=true;
      if(this.ctx)this.fade(0,this.ctx.currentTime,0.035);
    }else{
      if(this.ctx)this.fade(1,this.ctx.currentTime,0.050);
      this.prepare();
    }
  }
  readonly director=new IntensityDirector();
  private readonly scene:ScoreScene={mode:'MENU'};
  private ctx?:BaseAudioContext; private bus?:AudioNode; private admission?:(n:number)=>boolean;
  private readonly gates:GainNode[]=[];
  private synth?:SynthInstruments;
  private readonly external=new ExternalTrackLoader();
  private readonly weights=[1,0,0];
  private readonly simple=new Map<OscillatorNode,GainNode>();
  private synthetic=true;
  private timer?:ReturnType<typeof setInterval>;
  private selected:TrackId='sanctum'; private phase=0;
  private desired:TrackId='sanctum'; private desiredPhase=0;
  private bpm=84; private section=0; private origin=0; private anchor=0; private index=0;
  private roll=false; private transpose=0; private lastBass=0; private lastLead=0;
  private legacy='MENU'; private voices=0; private pumping=false; private prepared='';
  private lastUpdate=-1; private layer=0;
  private ending:'victory'|'death'|null=null;
  get activeAudioNodes(){
    return this.gates.length+2*this.simple.size+(this.synth?.activeAudioNodes||0)+this.external.activeAudioNodes;
  }
  private cueReason:CueReason='biome';
  private cue='sanctum';private desiredCue='sanctum';
  private score=cueScore('sanctum');
  private steps=16;
  get cueId(){return this.cue;}
  get cueTitle(){return cueInfo(this.cue)?.title||this.cue;}
  get trackId(){return this.selected;}
  get tempo(){return this.bpm;}
  get currentLayer(){return this.layer;}
  get source(){return this.external.source;}
  tonicHz(octave=4){
    const pitch=this.score?.pitch??(this.selected==='boss_crucible'?4:this.selected==='frozen_crystal'?6:2);
    return midiToHz((octave+1)*12+pitch+this.transpose);
  }
  stinger(kind:'victory'|'death'){this.ending=kind;}
  snapshot(){
    const s=this.scene, quiet=!!(s.paused||s.rest), threat=s.combat||0;
    const danger=['PUZZLE','SANDBOX','MENU'].includes(this.legacy)?0:threat;
    const tension=['PUZZLE','SANDBOX','MENU'].includes(this.legacy)?0:
      Math.max((0.55-(s.hp??1))/0.55,(s.depth||0)>=5?0.3:0,0);
    return {mode:s.mode,biomeId:this.legacy,cueId:this.cue,cueTitle:this.cueTitle,
      cueReason:this.cueReason,pendingCueId:this.desiredCue,pendingCueReason:this.scene.cueReason??'biome',
      scale:this.score?.mode??(this.phase===3?'F_PHRYGIAN_DOMINANT':scales[this.selected]),
      meter:cueInfo(this.cue)?.meter??'4/4',stepsPerBar:this.steps,bpm:this.bpm,step:this.index,
      activeAudioNodes:this.activeAudioNodes,
      layerGains:[quiet?0.6:0.83,this.legacy==='PUZZLE'?0.19:quiet?0.3:0.69,quiet?0:danger,quiet?0:tension],
      cutoff:s.underwater?420:this.cutoffValue,
      scheduledVoices:this.voices,trackId:this.selected,layer:this.layer,source:this.external.source,
      intensity:this.director.value,bossPhase:this.phase,transposeSemitones:this.transpose,
      transition:this.roll?'riser':null};
  }
  setBiome(id:string){this.setScene({mode:'ROGUELIKE',biomeId:id});}
  setScene(input:ScoreScene){
    const s=this.scene; Object.assign(s,input);this.syncCutoff();
    const mode=(s.mode||'MENU').toUpperCase();
    this.legacy=mode==='MENU'||mode==='PUZZLE'||mode==='SANDBOX'?mode:
      s.biomeId && zones.has(s.biomeId)?s.biomeId:'MINES';
    this.desired=s.trackId && TRACK_IDS.includes(s.trackId)?s.trackId:
      s.rest?'sanctum':(s.bossPhase||0)>0?'boss_crucible':
      this.legacy==='MENU'||this.legacy==='PUZZLE'||this.legacy==='SANDBOX'?'sanctum':
      this.legacy==='FROZEN_VAULT'||this.legacy==='CRYSTAL_HALL'?'frozen_crystal':'mines';
    const request=s.cueId?cueInfo(s.cueId):undefined;
    this.desiredCue=request?.id??this.desired;
    this.desired=request?backingTrack(request.zone):this.desired;
    this.desiredPhase=this.desired==='boss_crucible'?Math.max(1,Math.min(3,Math.floor(s.bossPhase||1))):0;
    if (input.combatEvent) this.director.impact(input.combatEvent);
    if (!this.ctx && this.index===0) this.select(this.desired,this.desiredPhase===3?2:this.desiredPhase,0);
    if (typeof s.intensity==='number') {
      this.director.update(0,s); if(!this.ctx)this.layer=this.director.layer;
    }
    this.prepare();
  }
  private prepare(){
    if (!this.audible || !this.ctx || this.prepared===this.desiredCue || !this.synth) return;
    this.prepared=this.desiredCue;
    if(cueScore(this.desiredCue))return;
    void this.external.prepare(this.ctx,this.desired);
  }
  private select(id:TrackId,phase:number,t:number){
    this.cueReason=this.scene.cueReason??'biome';
    this.cue=this.desiredCue;this.score=cueScore(this.cue);
    this.selected=id;this.phase=phase;this.bpm=this.score?.bpm??(phase===3?150:phase===2?144:SCORES[id].bpm);
    this.steps=this.score?.steps??16;
    if(this.cue==='boss_omen'&&phase===2)this.bpm=144;
    this.transpose=(phase===3?1:0)+(this.scene.transposeSemitones||0);
    this.anchor=this.section=this.index;this.origin=t;this.lastBass=this.lastLead=0;
  }
  attach(c:BaseAudioContext,bus:AudioNode,allowNodes?:(n:number)=>boolean,routing:InstrumentRouting={}){
    if(this.ctx===c && this.bus===bus)return;
    this.resetScene();
    this.ctx=c;this.bus=bus;this.admission=allowNodes;
    this.scheduleBreath=routing.scheduleMusicBreath;
    this.cutoffSink=routing.setMusicCutoff;this.cutoffSink?.(this.cutoffValue);
    const gate=(dest:AudioNode)=>{
      const g=c.createGain();g.connect(dest);g.gain.value=1;this.gates.push(g);return g;
    };
    const dry=gate(bus);
    if(typeof c.createWaveShaper==='function'){
      const routed:InstrumentRouting={triggerKick:routing.triggerKick};
      for(const key of routeKeys)
        if(routing[key])routed[key]=gate(routing[key]!);
      this.synth=new SynthInstruments(c,dry,allowNodes,routed);
    }
    this.select(this.desired,this.desiredPhase===3?2:this.desiredPhase,c.currentTime+0.025);
    this.prepare();
    if(!('startRendering' in c)){
      const poll=()=>{if(this.enabled&&c.state==='running')this.scheduleUntil(c.currentTime+0.120);};
      this.timer=setInterval(poll,25);poll();
    }
  }
  tick(c:BaseAudioContext,bus:AudioNode,playing:boolean){
    if(this.enabled&&playing&&!this.ctx)this.attach(c,bus,this.admission);
  }
  private fade=(amount:number,t:number,duration:number)=>{
    for(const g of this.gates)g.gain.setTargetAtTime(amount,t,Math.max(0.003,duration/4));
  };
  private simpleTone(hz:number,t:number,v:number,d:number,dest?:AudioNode){
    const c=this.ctx;
    if(!c||this.activeAudioNodes+2>(this.synth?110:22)||this.admission?.(2)===false)return;
    const a=c.createOscillator(),g=c.createGain();
    a.frequency.setValueAtTime(hz,t); a.connect(g);g.connect(dest||this.gates[0]);
    g.gain.setValueAtTime(0.0001,t);g.gain.linearRampToValueAtTime(Math.max(0.001,v*0.055),t+0.003);
    g.gain.exponentialRampToValueAtTime(0.0001,t+d);
    this.simple.set(a,g);a.onended=()=>{this.simple.delete(a);a.disconnect();g.disconnect();};
    a.start(t);a.stop(t+d+0.004);
  }
  private tone(kind:Timbre,hz:number,t:number,v:number,d:number,from?:number){
    this.voices++;
    if(!this.synth){this.simpleTone(hz,t,v,d);return;}
    if (!this.phase && this.layer < 2 && (kind === 'glass' || kind === 'harp' || kind === 'marimba')) {
      this.synth.veil(kind, hz, t, v, d);
      return;
    }
    if(kind==='bass')this.synth.bass(hz,t,v,d,this.director.value,from);
    else if(kind==='lead')this.synth.lead(hz,t,v,d,this.bpm,from);
    else this.synth[kind](hz,t,v,d);
  }
  private strike(id:string,t:number,v:number){
    this.voices++;
    if(this.synth)this.synth.drum(id,t,v);else this.simpleTone(id==='Kick'?80:175,t,v,0.09);
  }
  private drums(pat:string,t:number,s:number){
    const rows=SEQUENCES[this.selected].drums[pat];
    if(!rows)return;
    for(let k=0;k<rows.length;k++){
      const row=rows[k],id=row.id,v=row.values[s];
      if(v)this.strike(id,t+(id==='CHat'||id==='OHat'||(id==='Snare'&&v<0.35)?humanTime(this.index,k):0),v);
    }
  }
  private melodic(n:NoteStep|null,kind:Timbre,t:number,oct=1,volume=0.72){
    if(!n)return;
    const hz=n.hz*oct*2**(this.transpose/12), d=n.length*15/this.bpm*0.985;
    const from=n.slide?(kind==='bass'?this.lastBass:this.lastLead)||undefined:undefined;
    this.tone(kind,hz,t,n.accent?Math.min(1,volume*1.3):volume,d,from);
    if(kind==='bass')this.lastBass=hz;
    if(kind==='lead')this.lastLead=hz;
  }
  private boundary(t:number){
    const changed=this.desiredCue!==this.cue||this.desired!==this.selected || this.phase!==this.desiredPhase;
    this.cueReason=this.scene.cueReason??'biome';
    if(this.roll){
      this.roll=false;this.select(this.desired,this.desiredPhase,t);
      if(this.phase===3){
        this.fade(1,t,0.006);
        this.synth?.crash(t,1);this.voices++;
      }
    }else if(this.desired==='boss_crucible'&&this.desiredPhase===3&&this.phase!==3){
      const previous=this.cue;
      this.select('boss_crucible',2,t);this.roll=true;this.synthetic=true;
      if(previous==='boss_omen'){this.cue=previous;this.score=cueScore(previous);}
      this.bpm=144;this.steps=16;
      this.external.reset();this.prepared='';this.prepare();this.fade(1,t,0.05);
      const downbeat=t+240/this.bpm;
      // Mute returns as well as sends. Enqueue at bar start, not at the final sixteenth.
      this.scheduleBreath?.(downbeat-0.104,downbeat);
      this.synth?.riser(t,240/this.bpm-0.1);this.voices++;
    }else if(changed)this.select(this.desired,this.desiredPhase,t);
    if(!this.roll&&this.synth && this.ctx && this.bus){
      const w=this.weights;
      w[0]=this.phase?+(this.phase===1):this.layer<=1?1:0;
      w[1]=this.phase?+(this.phase===2):+(this.layer===2);
      w[2]=this.phase?+(this.phase===3):+(this.layer===3);
      if(this.selected==='sanctum')w[0]=1;
      const ext=this.external.sync(this.ctx,this.bus,this.cue,t,(this.index-this.section)/4,this.bpm,w);
      if(this.synthetic===ext)this.fade(ext?0:1,t,0.10);
      this.synthetic=!ext;
    }
  }
  private albumPart(t:number,s:number,bar:number){
    const a=this.score!;
    const l=this.layer,beat=60/this.bpm,m=a.melody[bar][s],b=a.bass[bar%a.bass.length][s];
    const soft=a.zone==='LAB'||a.zone==='SANCTUM'||a.zone==='DEATH';
    const color=a.color==='glass'?'glass':a.color==='marimba'?'marimba':a.color==='lead'&&l>0?'lead':'harp';
    if(a.id==='epitaph_elegy'&&bar===7&&s===this.steps-3){
      const k=this.scene.deathColor,root=this.tonicHz(3);
      if(k==='stone')this.tone('timpani',root/2,t,0.5,0.45);
      else if(k==='ember')this.tone('glass',root*1.5,t,0.43,0.58);
      else if(k==='abyss')this.tone('pad',root/2,t,0.48,beat*2);
    }
    this.melodic(m,color,
      t,1,0.43+0.04*l);
    if(!s){
      const chord=a.roots[bar%a.roots.length];
      this.tone('pad',chord*2,t,0.34,beat*this.steps*0.21);
    }
    if(l>=1)this.melodic(b,'bass',t,1,l===1?0.35:0.47);
    if(l>=2){
      const triple=a.meter==='3/4',compound=a.meter==='6/8';
      const waltz=a.pattern==='waltz',broken=a.pattern==='broken',march=a.pattern==='procession';
      const second=compound?6:triple?8:this.steps===20?12:waltz?6:broken?10:march?8:12;
      if(s===0||s===second)this.strike(soft?'Rim':'Kick',t,soft?0.27:0.59);
      if(s===(compound?9:triple?4:waltz?12:broken?7:8)||s===this.steps-2&&bar%2===1)
        this.strike(soft?'CHat':'Snare',t,0.39);
      if(s%4===2)this.melodic(m,'spiccato',t,0.5,0.38);
    }
    if(l===3){
      if(s%4===0)this.melodic(m,'glass',t,2,0.43);
      if(!s||s===12&&bar===7)this.tone('timpani',this.tonicHz(2),t,soft?0.30:0.50,0.28);
      if(s%4===2)this.strike('CHat',t,0.31);
    }
  }
  private perform(t:number,s:number,bar:number){
    const id=this.selected,seq=SEQUENCES[id].notes,l=this.layer,beat=60/this.bpm;
    if(this.ending && s%8===0){
      const last=this.ending==='victory'?1.5:0.667,root=this.tonicHz(3);
      if(this.synthetic){
        this.tone('pad',root,t,0.56,beat);this.tone('glass',root*last,t+beat/2,0.8,beat);
      }else{
        this.simpleTone(root,t,0.56,beat,this.bus);
        this.simpleTone(root*last,t+beat/2,0.8,beat,this.bus);
      }
      this.ending=null;
    }
    if(this.roll){
      this.drums('p3roll',t,s);
      if(s===15)this.fade(0,t+Math.max(0,beat/4-0.104),0.004);
      return;
    }
    if(!this.synthetic)return;
    if(s===0)this.fade(1,t,0.015);
    if(this.score){this.albumPart(t,s,bar);return;}
    const chord=bar%4,answer=bar>=4;
    const phrase=answer?1:0;
    const breath=t+(s?humanTime(this.index,41):0);
    if(id==='sanctum'){
      const note=seq.arp[bar][s];
      this.melodic(note,s===8||s===12?'glass':'harp',breath,1,0.62);
      if(!s){
        this.tone('pad',sanctumBass[chord],t,0.56,beat*3.65);
      }
    }else if(id==='mines'||id==='frozen_crystal'){
      const mine=id==='mines',root=mine?mineRoots[chord]:roots[chord];
      const motif=mine?seq.lead[bar][s]:seq.arp[bar][s];
      if(!s)this.tone('pad',root*2,t,0.48+l*0.055,beat*(answer?3.0:3.6));
      if(l===0){
        if(s===4||s===10||(answer&&s===14))this.melodic(motif,'glass',breath,mine?2:1,0.47);
      }else{
        // L1: let the pitched bass imply the pulse. Reserve hats/rims and kick clicks for actual battle.
        if (l >= 2) this.drums(mine && chord===3 ? 'fill' : mine && l===3 ? 'L3' : 'L2', t, s);
        if(mine)this.melodic(seq.bass[chord][s],'bass',t,1,0.62);
        else if(s===0||s===6||s===10)this.tone('bass',root,t,0.66,beat*0.65);
        if(l===1&&s%4===0)this.melodic(motif,'harp',breath,mine?2:1,0.50);
        if(l>=2){
          this.melodic(motif,mine?'lead':'harp',breath,1,0.68);
          if(s%4===2)this.tone('spiccato',root*(s===6?6:4),breath,0.66,beat*0.35);
        }
        if(l===3){
          if(s===0||s===8)this.tone('brass',root*(s?3:2),t,0.82,beat*1.35);
          if(!s||s===14&&chord===3)this.tone('timpani',root,t,0.86,0.38);
          if(s%4===phrase*2)this.melodic(motif,'glass',breath,2,0.62);
        }
      }
    }else{
      const fill=this.phase===3&&bar%2===1&&s>=12;
      this.drums(fill?'fill':this.phase===1?'p1':'p2',t,s);
      this.melodic(seq.theme[chord][s],'bass',t);
      this.melodic(seq.theme[chord][s],this.phase===1?'pad':'brass',t,2,0.64);
      if(s===0||fill&&s===14)this.tone('timpani',this.tonicHz(2),t,0.9,0.43);
      if(this.phase>=2)this.melodic(seq.lead[bar][s],'lead',breath);
      if(this.phase===3&&s%2===0)this.melodic(seq.lead[bar][s],'glass',breath,2,0.70);
    }
  }
  scheduleUntil(limit:number){
    const c=this.ctx;if(!c||!this.enabled||!Number.isFinite(limit)||this.pumping)return;
    this.pumping=true;
    try{
      let t=stepTime(this.origin,this.index-this.anchor,this.bpm);
      if(t<c.currentTime-0.003){this.origin+=c.currentTime+0.012-t;t=c.currentTime+0.012;}
      while(t<limit){
        const s=(this.index-this.section)%this.steps,dt=this.lastUpdate<0?0.125:t-this.lastUpdate;
        this.director.update(dt,this.scene);this.lastUpdate=t;
        if(s%8===0)this.layer=intensityLayer(this.director.value);
        if(!s)this.boundary(t);
        const bar=Math.floor((this.index-this.section)/this.steps)%8;
        this.perform(t+(s%2?SCORES[this.selected].swing*15/this.bpm:0),s,bar);
        this.index++;t=stepTime(this.origin,this.index-this.anchor,this.bpm);
      }
    }finally{this.pumping=false;}
  }
  resetScene(){
    if(this.timer!==undefined)clearInterval(this.timer);this.timer=undefined;
    this.external.reset();this.synth?.dispose();this.synth=undefined;
    for(const [a,g] of this.simple){a.onended=null;try{a.stop();}catch{}a.disconnect();g.disconnect();}
    this.simple.clear();for(const n of this.gates)n.disconnect();this.gates.length=0;
    this.cutoffSink=undefined;this.scheduleBreath=undefined;
    this.ctx=undefined;this.bus=undefined;this.prepared='';this.synthetic=true;this.roll=false;
    this.lastUpdate=-1;this.index=this.voices=this.section=this.anchor=0;this.director.reset();
  }
}
