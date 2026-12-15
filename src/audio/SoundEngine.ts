import { SpatialVoice } from './AcousticPath';
import type { GridWorld } from '../core/GridWorld';
import { SfxEmitter } from './SfxEmitter';
import { isUiCue, materialId, signatureId, soundGap, type SfxKind } from './SfxMaterials';
export { ComboPitch, SfxVoiceGuard, positionalPan } from './SfxDynamics';
import { MusicEngine } from './MusicEngine';
import { audioMixer } from './AudioMixer';
import { WindGate } from './WindGate';
import type { AudioFrame } from './AudioFrame';
export type { AudioFrame } from './AudioFrame';
export type Effect = 'dash' | 'iceMelt' | 'iceBreak' | 'crystalBreak' | 'woodBreak' | 'chest';
export type Stinger = 'holy' | 'envKill' | 'breachKill' | 'puzzleWin' | 'death' | 'victory';
export const blastPitch = (radius: number) => Math.max(85, Math.min(140, 140 - (radius - 10) * 2.4));
export const audioUnit = (n: number) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));
export function makeNoise(out: Float32Array) {
  let state = 0x5f3759df;
  for (let i = 0; i < out.length; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    out[i] = ((state >>> 0) / 2147483648 - 1) * 0.82;
  }
}
// Each motif is a single continuously running oscillator, not a graph per note.
const motifs: Record<Stinger, readonly number[]> = {
  holy: [293.66, 440, 587.33, 739.99],
  envKill: [554.37, 830.61],
  breachKill: [392, 587.33, 783.99],
  puzzleWin: [392, 493.88, 587.33, 783.99],
  death: [220, 196, 155.56, 110],
  victory: [293.66, 369.99, 440, 587.33, 739.99, 880],
};
export class SoundEngine {
  private readonly emitter=new SfxEmitter();
  readonly mixer = audioMixer;
  readonly music = new MusicEngine();
  private noise: AudioBuffer | null = null;
  private unavailable = false;
  private flame: GainNode | null = null;
  private hiss: GainNode | null = null;
  private bedSpaces:SpatialVoice[]=[];
  private nextSpace=0;
  private readonly wind=new WindGate();
  private nextBlast = 0;
  private nextPickup = 0;
  private lastCoin = -99;
  private streak = 0;
  private readonly cooldown = new Map<string, number>();
  private voiceNodeCount = 0;
  private readonly voices = new Map<AudioScheduledSourceNode, { cost: number; release: () => void }>();
  renderedEvents = 0;
  get state() {
    return this.unavailable
      ? 'unavailable'
      : !this.mixer.ctx
        ? 'locked'
        : this.mixer.ctx.state === 'running'
          ? 'running'
          : 'suspended';
  }
  get activeAudioNodes() {
    return this.mixer.activeAudioNodes + (this.flame ? 6 : 0) + this.music.activeAudioNodes + this.voiceNodeCount
      + this.emitter.nodeCount+this.bedSpaces.length*4;
  }
  async unlock() {
    try {
      await this.mixer.unlock();
      const c = this.mixer.ctx;
      if (!c) {
        this.unavailable = true;
        return;
      }
      if (this.noise) return;
      this.noise = c.createBuffer(1, Math.ceil(c.sampleRate * 1.25), c.sampleRate);
      makeNoise(this.noise.getChannelData(0));
      if(this.modern)this.emitter.warm(c);
      this.flame = this.loop('bandpass', 570, 0.85);
      this.hiss = this.loop('lowpass', 1390, 0.65);
      const m=this.mixer;
      this.music.attach(c,m.musicBus!,n=>this.music.activeAudioNodes+n<=96,{
        scheduleMusicBreath:(a,b)=>m.scheduleMusicBreath(a,b),
        padBus:m.bassBus??m.musicBus??undefined,setMusicCutoff:hz=>m.setMusicCutoff(hz),
        bassBus:m.bassBus??undefined,subBus:m.subBus??undefined,snareWetBus:m.snareWetBus??undefined,
        glassWetBus:m.glassWetBus??undefined,triggerKick:t=>m.triggerKickSidechain(t),
      });
    } catch {
      this.unavailable = true;
    }
  }
  setMuted(v: boolean) {
    this.mixer.setMuted(v);
  }
  setVolume(v: number) {
    this.mixer.setMasterVolume(audioUnit(v));
  }
  resetScene() {
    this.emitter.reset();
    for (const v of this.voices.values()) v.release();
    // Score keeps its clock, shared budget and reverb tails across scene crossfades.
    this.cooldown.clear();
    this.nextSpace=0;
    this.wind.reset();
    this.nextBlast = this.nextPickup = 0;
    this.lastCoin = -99;
    this.streak = 0;
    const t = this.mixer.ctx?.currentTime ?? 0;
    this.flame?.gain.setTargetAtTime(0, t, 0.024);
    this.hiss?.gain.setTargetAtTime(0, t, 0.024);
    this.lastFlame = this.lastHiss = 0;
  }
  private loop(style: BiquadFilterType, hz: number, q: number) {
    const c = this.mixer.ctx!,
      s = c.createBufferSource(),
      f = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = this.noise;
    s.loop = true;
    f.type = style;
    f.frequency.value = hz;
    f.Q.value = q;
    g.gain.value = 0;
    s.connect(f);
    f.connect(g);
    if(this.modern)this.bedSpaces.push(new SpatialVoice(c,g,this.mixer.sfxBus!,this.mixer.sfxWetBus));
    else g.connect(this.mixer.sfxBus!);
    s.start();
    return g;
  }
  private can(cost: number, limit = 39, ui = false) {
    return (
      this.state === 'running' &&
      !!this.noise &&
      !this.mixer.muted &&
      (ui ? this.mixer.uiVolume : this.mixer.sfxVolume) > 0 &&
      !this.mixer.trackMuted?.(ui ? 'ui' : 'sfx') &&
      (this.modern ? this.voiceNodeCount+cost<=limit : this.activeAudioNodes+cost<=limit)
    );
  }
  private track(src: AudioScheduledSourceNode, g: GainNode, f?: BiquadFilterNode) {
    const c = this.mixer.ctx!;
    const cost = f ? 3 : 2;
    let releasing = false;
    const cleanup = () => {
      if (!this.voices.delete(src)) return;
      this.voiceNodeCount -= cost;
      src.onended = null;
      src.disconnect();
      f?.disconnect();
      g.disconnect();
    };
    src.onended = cleanup;
    this.voiceNodeCount += cost;
    this.voices.set(src, {
      cost,
      release: () => {
        if (releasing) return;
        releasing = true;
        const t = c.currentTime;
        if (typeof g.gain.cancelAndHoldAtTime === 'function') g.gain.cancelAndHoldAtTime(t);
        else {
          const v = g.gain.value;
          g.gain.cancelScheduledValues(t);
          g.gain.setValueAtTime(v, t);
        }
        g.gain.linearRampToValueAtTime(0, t + 0.014);
        src.stop(t + 0.016);
      },
    });
  }
  syllable(hz:number,metal:boolean) {
    this.tone(this.mixer.ctx?.currentTime??0,.053,.016,hz,hz*.78,metal?'triangle':'sine',30,true);
  }
  private tone(t:number,d:number,amount:number,hi:number,lo:number,shape:OscillatorType,limit=39,ui=false) {
    if (!this.can(2,limit,ui)) return;
    const c = this.mixer.ctx!,
      o = c.createOscillator(),
      g = c.createGain();
    o.type = shape;
    o.frequency.setValueAtTime(hi, t);
    o.frequency.exponentialRampToValueAtTime(lo, t + d);
    this.envelope(g, t, d, amount);
    o.connect(g);
    g.connect(ui?this.mixer.uiBus!:this.mixer.sfxBus!);
    this.track(o, g);
    o.start(t);
    o.stop(t + d + 0.012);
  }
  private envelope(g: GainNode, t: number, d: number, amplitude: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(amplitude, t + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  }
  private hit(
    t: number,
    d: number,
    amount: number,
    style: BiquadFilterType,
    hz: number,
    to = hz,
    limit = 39,
  ) {
    if (!this.can(3, limit)) return;
    const c = this.mixer.ctx!,
      s = c.createBufferSource(),
      f = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = this.noise;
    f.type = style;
    f.frequency.setValueAtTime(hz, t);
    f.frequency.exponentialRampToValueAtTime(to, t + d);
    f.Q.value = 0.85;
    this.envelope(g, t, d, amount);
    s.connect(f);
    f.connect(g);
    g.connect(this.mixer.sfxBus!);
    this.track(s, g, f);
    s.start(t, Math.random() * 0.3);
    s.stop(t + d + 0.012);
  }
  private melody(notes: readonly number[], beat: number, vol: number, shape: OscillatorType, ui=false) {
    if (!this.can(2, 39, ui)) return;
    const c = this.mixer.ctx!,
      t = c.currentTime,
      o = c.createOscillator(),
      g = c.createGain();
    o.type = shape;
    notes.forEach((hz, i) => {
      const at = t + i * beat;
      o.frequency.setValueAtTime(hz, at);
      this.envelope(g, at, beat - 0.012, vol);
    });
    o.connect(g);
    g.connect(ui ? this.mixer.uiBus! : this.mixer.sfxBus!);
    this.track(o, g);
    o.start(t);
    o.stop(t + beat * notes.length);
  }
  private get modern(){return typeof this.mixer.ctx?.createStereoPanner==='function';}
  setAcousticWorld(w:GridWorld|null){this.emitter.setWorld(w);}
  setListener(x:number,y:number,width:number,play=false){this.emitter.listener(x,y,width,play);}
  private emit(id:SfxKind,x?:number,y?:number,chime=false,loop=false,level=1,shape=1){
    const c = this.mixer.ctx, ui = isUiCue(id), b = ui ? this.mixer.uiBus : this.mixer.sfxBus;
    if (!this.modern || !c || !b || c.state !== 'running' || this.mixer.muted) return false;
    if (!this.mixer.trackLevel(ui ? 'ui' : 'sfx')) return false;
    if (!ui && !chime && !id.endsWith('Warning') && !this.emitter.audible(x, y)) return false;
    if (ui) x = y = undefined;
    const interval=chime?this.emitter.combo.next(c.currentTime):0;
    const track=this.music.trackId,phrygian=track==='mines'||track==='boss_crucible';
    let degree:number=interval;
    if(phrygian&&(degree===2||degree===14))degree--;
    if(track==='boss_crucible'&&degree===3)degree=4;
    const freq=(this.music.tonicHz?.(5)??587.33)*2**(degree/12);
    const ok=this.emitter.play(c,b,id,x,y,freq,chime,loop,level,ui ? null : this.mixer.sfxWetBus,shape);
    if(ok)this.renderedEvents++;return ok;
  }
  signature(type:string,x?:number,y?:number){
    const id=signatureId(type),ok=this.emit(id,x,y,true);
    if(ok&&id==='backdraft')this.mixer.triggerImpactDuck(.95);return ok;
  }
  sensoryVoice(id:SfxKind,x:number,y:number,level:number){return this.emit(id,x,y,false,false,level);}
  kill(x?:number,y?:number){return this.emit('kill',x,y,true);}
  structureCue(id:'stress'|'collapse'|'splash',x:number,y:number,strength:number) {
    const proximity=this.emitter.proximity(x,y);
    if(!proximity||!Number.isFinite(strength)||strength<=0)return false;
    strength=Math.min(strength,1);
    const gain=.25+strength*.75;
    if(!this.emit(id,x,y,false,false,gain,strength))return false;
    const depth=id==='stress'?.16:id==='splash'?.64:1;
    this.mixer.triggerImpactDuck(depth*strength*proximity,undefined,true);
    return true;
  }
  pressureBurst(x:number,y:number){
    const ok=this.emit('breach',x,y);if(ok)this.mixer.triggerImpactDuck(1);return ok;
  }
  backdraftWave(x:number,y:number){
    const ok=this.emit('backdraft',x,y);if(ok)this.mixer.triggerImpactDuck(.95);return ok;
  }
  setValve(x:number,y:number,audible:boolean){
    if(!audible||!this.emitter.audible(x,y)||!this.sfxEnabled){this.emitter.valveStop();return;}
    this.emit('valve',x,y,false,true);
  }
  private get sfxEnabled(){return !this.mixer.muted&&this.mixer.trackLevel('sfx')>0;}
  setWind(x:number,y:number,level:number,running=true){
    const c=this.mixer.ctx;
    if(!running||!c||!this.sfxEnabled){this.emitter.stopLoop('wind');this.wind.reset();return;}
    if(this.wind.keep(c.currentTime,level,this.emitter.looping('wind')))
      this.emit('wind',x,y,false,true,Math.max(0,Math.min(.55,level*.6)));
    else this.emitter.stopLoop('wind');
  }
  element(id:string,x?:number,y?:number){return this.emit(materialId(id),x,y);}
  hitStop(x?:number,y?:number){const ok=this.emit('hitstop',x,y);if(ok)this.mixer.triggerImpactDuck(.72);return ok;}
  testSfxCombo(type:string,count:number){return this.emitter.audition(()=>this.signature(type),count);}
  warning(cue: import('../gameplay/IncidentTrail').DangerCue,x?:number,y?:number) {
    if(this.modern){
      this.emit(`${cue}Warning`,x,y);return;
    }
    if (!this.can(2)) return;
    const t = this.mixer.ctx!.currentTime;
    if ((this.cooldown.get(cue) ?? -1) > t) return;
    this.cooldown.set(cue, t + 0.23);
    this.renderedEvents++;
    if (cue === 'oil') this.hit(t, 0.12, 0.045, 'highpass', 2700, 1700);
    else if (cue === 'flood') this.hit(t, 0.19, 0.075, 'lowpass', 520, 160);
    else if (cue === 'stone') {
      this.hit(t, 0.43, 0.075, 'lowpass', 490, 140);
      this.tone(t, 0.55, 0.055, 102, 70, 'triangle');
    } else if (cue === 'frost') {
      this.tone(t, 0.22, 0.043, 1200, 1730, 'sine');
      this.tone(t + 0.14, 0.27, 0.037, 1630, 2110, 'sine');
    } else if (cue === 'hiss') this.hit(t, 0.48, 0.07, 'highpass', 1400, 4300);
    else this.tone(t, 0.16, 0.075, 650, 980, 'triangle');
  }
  stinger(id: Stinger) {
    if (this.modern && (id === 'death' || id === 'victory')) {
      this.music.stinger(id);
      return;
    }
    const ui = id === 'holy' || id === 'puzzleWin';
    if (!this.can(2, 39, ui)) return;
    this.renderedEvents++;
    this.melody(
      motifs[id],
      id === 'death' ? 0.22 : id === 'holy' ? 0.24 : 0.115,
      id === 'death' ? 0.12 : 0.1,
      id === 'death' ? 'triangle' : 'sine', ui,
    );
  }
  playEffect(id: Effect,x?:number,y?:number) {
    if (id === 'iceMelt') return; // Aggregated into the hiss bed, not a per-pixel bell.
    if(this.modern){this.emit(materialId(id),x,y);return;}
    if (!this.can(2)) return;
    const t = this.mixer.ctx!.currentTime;
    const next = this.cooldown.get(id) ?? -1;
    this.cooldown.set(id, t + Math.max(.065, soundGap(materialId(id))));
    if (next > t) return;
    this.renderedEvents++;
    switch (id) {
      case 'dash':
        this.hit(t, 0.12, 0.21, 'bandpass', 2450, 330);
        break;
      case 'iceBreak':
        this.hit(t, 0.11, 0.2, 'highpass', 1900, 3400);
        this.tone(t, 0.14, 0.048, 1860, 1230, 'triangle');
        break;
      case 'crystalBreak':
        for (const hz of [2200, 3210, 4800])
          this.tone(t, 0.2 + Math.random() * 0.14, 0.044, hz, hz * 0.998, 'sine');
        break;
      case 'woodBreak':
        this.hit(t, 0.075, 0.23, 'bandpass', 950, 370);
        this.tone(t + 0.024, 0.09, 0.09, 210, 85, 'triangle');
        break;
      case 'chest':
        this.melody([440, 554.37, 659.25, 880], 0.066, 0.09, 'triangle');
        break;
    }
  }
  private nextNote = 0;
  essence(charge: number) {
    if (!this.can(4)) return;
    const now = this.mixer.ctx!.currentTime;
    const t = Math.max(now, Math.min(this.nextNote, now + .21));
    this.nextNote = t + .052;
    const step = Math.min(5, charge);
    const degree = step < 2 ? 0 : step === 2 ? 3 : step === 3 ? 5 : step === 4 ? 7 : 12;
    const hz = (this.music.tonicHz?.(5) ?? 587.33) * 2 ** (degree / 12);
    this.tone(t, .17, .055, hz, hz, 'sine');
    this.tone(t + .012, .095, .027, hz * 2.01, hz * 2, 'sine');
    this.renderedEvents++;
  }
  discoveryPluck() {
    if(this.modern){this.emit('discovery');return;}
    if (!this.can(2, 39, true)) return;
    const t = this.mixer.ctx!.currentTime;
    if ((this.cooldown.get('discovery') ?? -1) > t) return;
    this.cooldown.set('discovery', t + soundGap('discovery'));
    this.melody([660, 990], .135, .05, 'sine', true);
    this.renderedEvents++;
  }
  pickup(amount: number,x?:number,y?:number) {
    if(this.modern){if(amount)this.emit('coin',x,y);return;}
    if (!amount || !this.can(2)) return;
    const t = this.mixer.ctx!.currentTime;
    if (t < this.nextPickup) return;
    this.nextPickup = t + 0.065;
    this.streak = t - this.lastCoin < 0.48 ? Math.min(7, this.streak + 1) : 0;
    this.lastCoin = t;
    const hz = 1046.5 * 2 ** (this.streak / 12);
    this.tone(t, 0.105, 0.09, hz, hz * 0.99, 'sine');
    this.tone(t + 0.018, 0.14, 0.042, hz * 1.503, hz * 1.499, 'triangle');
    this.renderedEvents++;
  }
  private lastFlame = 0;
  private lastHiss = 0;
  update(e: AudioFrame, scorePlaying = false) {
    const c = this.mixer.ctx;
    if (!c || c.state !== 'running' || !this.flame || !this.hiss) return;
    this.music.tick(c as AudioContext, this.mixer.musicBus!, scorePlaying);
    const t = c.currentTime, steam = e.vaporizeCount + e.acidDissolveCount;
    const sparks = e.sparkCount || 0, melt = e.iceMeltCount || 0;
    const f = Math.min(.15, Math.sqrt(e.burningCount) * .011);
    const h = Math.min(.12, Math.sqrt(steam + .55 * sparks + .35 * melt) * .018);
    if(t>=this.nextSpace && this.bedSpaces.length===2 && (f||h)){
      this.nextSpace=t+.075;
      this.bedSpaces[0].apply(this.emitter.path.sample(e.burnX,e.burnY),t,1,1,true);
      const ice = e.materialPoints?.iceMelt;
      const x = steam ? e.vaporX : sparks ? e.sparkX : ice?.x;
      const y = steam ? e.vaporY : sparks ? e.sparkY : ice?.y;
      this.bedSpaces[1].apply(this.emitter.path.sample(x,y),t,1,1,true);
    }
    if (f !== this.lastFlame) {
      this.flame.gain.setTargetAtTime(f, t, f > 0.02 ? 0.10 : 0.24);
      this.lastFlame = f;
    }
    if (h !== this.lastHiss) {
      this.hiss.gain.setTargetAtTime(h, t, h > 0.01 ? 0.12 : 0.29);
      this.lastHiss = h;
    }
    if (this.mixer.muted || this.mixer.trackMuted?.('sfx')) return;
    if (e.explosionCount && t >= this.nextBlast && this.emitter.audible(e.explosionX, e.explosionY)) {
      this.nextBlast = t + 0.085;
      if(!this.modern)this.renderedEvents++;
      const r = e.explosionRadius || 12,
        d = Math.min(0.84, 0.3 + r * 0.009),
        loud = Math.min(0.61, 0.21 + r * 0.012 + Math.sqrt(e.explosionCount) * 0.035);
      if (r >= 12 || e.explosionCount >= 3)
        this.mixer.triggerExplosionDuck(Math.min(1, Math.max(r / 24, e.explosionCount / 12)));
      if(this.modern)this.emit('blast',e.explosionX,e.explosionY,false,false,loud*1.55,r);
      else {this.tone(t, d, loud, blastPitch(r), 30, 'sine', 37);
      this.hit(t, d * 0.59, loud * 0.59, 'lowpass', 390 + r * 21, 260, 37);}
    }
    if (e.dashCount) this.playEffect('dash',e.dashX,e.dashY);
    const m=e.materialPoints;
    if (e.iceMeltCount) this.playEffect('iceMelt',m?.iceMelt.x,m?.iceMelt.y);
    if (e.iceBreakCount) this.playEffect('iceBreak',m?.iceShatter.x,m?.iceShatter.y);
    if (e.crystalBreakCount) this.playEffect('crystalBreak',m?.crystalShatter.x,m?.crystalShatter.y);
    if (e.woodBreakCount) {
      const wood = m?.woodBreak;
      const localBurn = e.burningCount && (!wood || e.burnX === undefined || e.burnY === undefined ||
        Math.abs(e.burnX - wood.x) + Math.abs(e.burnY - wood.y) < 20);
      if (!localBurn) this.playEffect('woodBreak',wood?.x,wood?.y);
    }
    if (e.chestCount) this.playEffect('chest',e.chestX,e.chestY);
  }
}
