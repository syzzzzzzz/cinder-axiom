import { SpaceDSP, type SpaceId } from './SpaceDSP';
export const dbGain = (db: number) => 10 ** (db / 20);
export const KICK_DB = -5, IMPACT_DB = -7;
const key = 'mininoita.audio.v1';
export const TRACKS = ['bgm', 'sfx', 'ui'] as const;
export type AudioTrack = typeof TRACKS[number];
const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
export class AudioMixer {
  ctx: BaseAudioContext | null = null;
  musicBus: GainNode | null = null;
  sfxBus: GainNode | null = null;
  uiBus: GainNode | null = null;
  private readonly silenced = { bgm: false, sfx: false, ui: false };
  sfxWetBus: GainNode | null = null;
  private sfxWetFilter: BiquadFilterNode | null = null;
  musicFilter: BiquadFilterNode | null = null;
  duckGain: GainNode | null = null;
  masterBus: GainNode | null = null;
  bassBus: GainNode | null = null;
  subBus: GainNode | null = null;
  snareWetBus: GainNode | null = null;
  glassWetBus: GainNode | null = null;
  space: SpaceDSP | null = null;
  musicOutput: GainNode | null = null;
  private musicSpace: SpaceDSP | null = null;
  private musicReturn: GainNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private subFilter: BiquadFilterNode | null = null;
  private cleanVolume: GainNode | null = null;
  private cleanDuck: GainNode | null = null;
  private wetVolume: GainNode | null = null;
  private wetFilter: BiquadFilterNode | null = null;
  private wetDuck: GainNode | null = null;
  private tensionFilter: BiquadFilterNode | null = null;
  private heartbeat: GainNode | null = null;
  private kickEnd = -Infinity;
  private impactEnd = -Infinity;
  private impactStrength = 0;
  private pulseAt = 0;
  private tension = false;
  private underwater = false;
  private nodes = 0;
  bgmVolume = 0.45;
  sfxVolume = 0.75;
  uiVolume = 0.55;
  masterVolume = 1;
  muted = false;
  private hz = 18000;
  private pending: Promise<void> | null = null;
  private listeners = new Set<() => void>();
  constructor() {
    try {
      const s = JSON.parse(globalThis.localStorage?.getItem(key) ?? 'null');
      if (!s) return;
      for (const k of ['bgmVolume', 'sfxVolume', 'uiVolume', 'masterVolume'] as const)
        if (Number.isFinite(s[k])) this[k] = clamp(s[k]);
      this.muted = s.muted === true;
      for (const bus of TRACKS) this.silenced[bus] = s.silenced?.[bus] === true;
    } catch {
      /* Storage can be blocked in private sessions. */
    }
  }
  get activeAudioNodes() {
    return this.nodes;
  }
  get state() {
    return this.ctx?.state ?? 'locked';
  }
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }
  private notify() {
    for (const fn of this.listeners) fn();
  }
  private persist() {
    const { bgmVolume, sfxVolume, uiVolume, masterVolume, muted, silenced } = this;
    try {
      globalThis.localStorage?.setItem(
        key,
        JSON.stringify({ bgmVolume, sfxVolume, uiVolume, masterVolume, muted, silenced }),
      );
    } catch {}
    this.notify();
  }
  /** Optional same-clock diagnostic channels. Live contexts always retain their stereo graph. */
  attach(c: BaseAudioContext, capture = false) {
    if (capture && (!('startRendering' in c) || c.destination.channelCount !== 8))
      throw new RangeError('Audit requires an eight-channel offline context');
    if (this.ctx === c) return;
    if (this.ctx) throw new Error('Mixer already attached');
    this.nodes = 7;
    const music = c.createGain(),
      sfx = c.createGain(),
      ui = c.createGain(),
      filter = c.createBiquadFilter(),
      duck = c.createGain(),
      master = c.createGain(),
      lim = c.createDynamicsCompressor();
    filter.type = 'lowpass';
    filter.Q.value = 0.707;
    filter.frequency.value = Math.min(this.hz, c.sampleRate * 0.49);
    music.gain.value = this.trackLevel('bgm');
    sfx.gain.value = this.trackLevel('sfx');
    master.gain.value = this.muted ? 0 : this.masterVolume;
    // UI confirmations must not inherit underwater filtering, positional attenuation or room tails.
    this.uiBus = ui;
    ui.gain.value = this.trackLevel('ui');
    ui.connect(master);
    duck.gain.value = 1;
    lim.threshold.value = -3;
    lim.knee.value = 6;
    lim.ratio.value = 12;
    lim.attack.value = .003;
    lim.release.value = .12;
    const advanced = typeof c.createConvolver === 'function' && typeof c.createWaveShaper === 'function';
    this.musicOutput = c.createGain(); this.nodes++;
    this.musicOutput.gain.value = 1;
    this.musicOutput.connect(master);
    const world = capture ? c.createGain() : master;
    const output = capture ? c.createGain() : c.destination;
    if (capture) world.connect(master);
    if (advanced) {
      this.buildDSP(c, music, filter, duck, sfx, world);
    } else {
      music.connect(duck);
      duck.connect(filter);
      filter.connect(this.musicOutput);
      sfx.connect(world);
    }
    master.connect(lim);
    if (advanced) {
      const ceiling = c.createWaveShaper(), curve = new Float32Array(2049);
      for (let i = 0; i < curve.length; i++) {
        const x = i / 1024 - 1, a = Math.abs(x);
        curve[i] = a <= .76 ? x : Math.sign(x) * (.76 + .07 * Math.tanh((a - .76) / .07));
      }
      ceiling.curve = curve; this.nodes++;
      lim.connect(ceiling); ceiling.connect(output);
    } else lim.connect(output);
    if (capture) {
      const merger = c.createChannelMerger(8);
      [output, this.musicOutput, world, this.musicReturn].forEach((node, pair) => {
        if (!node) return;
        const split = c.createChannelSplitter(2);
        node.connect(split);
        split.connect(merger, 0, pair * 2);
        split.connect(merger, 1, pair * 2 + 1);
      });
      merger.connect(c.destination);
    }
    this.ctx = c;
    this.musicBus = music;
    this.sfxBus = sfx;
    this.musicFilter = filter;
    this.duckGain = duck;
    this.masterBus = master;
    c.onstatechange = () => this.notify();
  }
  unlock(): Promise<void> {
    if (this.pending) return this.pending;
    try {
      if (!this.ctx) {
        const C = globalThis.AudioContext ??
          (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!C) return Promise.resolve();
        this.attach(new C());
      }
      const realtime = this.ctx as AudioContext;
      if (realtime.state === 'running' || 'startRendering' in realtime) return Promise.resolve();
      this.pending = realtime.resume().catch(() => {}).finally(() => {
        this.pending = null;
        this.notify();
      });
      return this.pending;
    } catch {
      return Promise.resolve();
    }
  }
  private smooth(p: AudioParam | undefined, v: number) {
    if (p && this.ctx) p.setTargetAtTime(v, this.ctx.currentTime, 0.012);
  }
  trackMuted(bus: AudioTrack) {
    return this.silenced[bus];
  }
  trackLevel(bus: AudioTrack) {
    return this.silenced[bus] ? 0 : this[`${bus}Volume`];
  }
  private updateTrack(bus: AudioTrack) {
    const level = this.trackLevel(bus);
    if (bus === 'bgm') {
      this.smooth(this.musicBus?.gain, level);
      this.smooth(this.cleanVolume?.gain, level);
      this.smooth(this.wetVolume?.gain, level);
    } else if (bus === 'sfx') {
      this.smooth(this.sfxBus?.gain, level);
      this.smooth(this.sfxWetBus?.gain, level);
    } else this.smooth(this.uiBus?.gain, level);
    this.persist();
  }
  setTrackMuted(bus: AudioTrack, muted: boolean) {
    if (this.silenced[bus] === muted) return;
    this.silenced[bus] = muted;
    this.updateTrack(bus);
  }
  setTrackVolume(bus: AudioTrack, v: number) {
    if (!Number.isFinite(v) || this[`${bus}Volume`] === clamp(v)) return;
    this[`${bus}Volume`] = clamp(v);
    this.updateTrack(bus);
  }
  setBgmVolume(v: number) { this.setTrackVolume('bgm', v); }
  setSfxVolume(v: number) { this.setTrackVolume('sfx', v); }
  setUiVolume(v: number) { this.setTrackVolume('ui', v); }
  setMasterVolume(v: number) {
    if (!Number.isFinite(v) || this.masterVolume === clamp(v)) return;
    this.masterVolume = clamp(v);
    this.smooth(this.masterBus?.gain, this.muted ? 0 : this.masterVolume);
    this.persist();
  }
  setMuted(v: boolean) {
    if (this.muted === v) return;
    this.muted = v;
    this.smooth(this.masterBus?.gain, v ? 0 : this.masterVolume);
    this.persist();
  }
  setMusicCutoff(hz: number) {
    if (!Number.isFinite(hz)) return;
    hz = clamp(hz, 80, 18000);
    if (Math.abs(this.hz - hz) < 1) return;
    this.hz = hz;
    if (this.ctx && !this.underwater) {
      const target = Math.min(hz, this.ctx.sampleRate * .49);
      this.smooth(this.musicFilter?.frequency,target);
      this.smooth(this.wetFilter?.frequency,target);
      this.smooth(this.subFilter?.frequency,target);
    }
  }
  private buildDSP(c: BaseAudioContext, music: GainNode, filter: BiquadFilterNode, duck: GainNode,
    sfx: GainNode, master: GainNode) {
    const gain = () => { this.nodes++; return c.createGain(); };
    const lowpass = () => {
      this.nodes++;
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = Math.min(18000, c.sampleRate * .49);
      f.Q.value = .707;
      return f;
    };
    this.space = new SpaceDSP(c, master);
    this.musicReturn = gain();
    this.musicReturn.connect(this.musicOutput!);
    this.musicSpace = new SpaceDSP(c,this.musicReturn);
    this.nodes += this.space.nodeCount + this.musicSpace.nodeCount;
    const warm = c.createWaveShaper();
    this.nodes++;
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / 1024 - 1) * 1.3) / Math.tanh(1.3);
    warm.curve = curve;
    this.bassBus = gain();
    this.bassBus.connect(music);
    music.connect(duck);
    duck.connect(filter);
    this.tensionFilter = lowpass();
    this.tensionFilter.type = 'highpass';
    this.tensionFilter.frequency.value = 15;
    filter.connect(this.tensionFilter);
    this.tensionFilter.connect(warm);
    warm.connect(this.musicOutput!);
    this.tensionFilter.connect(this.musicSpace.input);
    this.ambientFilter = lowpass();
    sfx.connect(this.ambientFilter);
    this.ambientFilter.connect(master);
    this.sfxWetBus = gain();
    this.sfxWetBus.gain.value = this.trackLevel('sfx');
    this.sfxWetFilter = lowpass();
    this.sfxWetBus.connect(this.sfxWetFilter);
    this.sfxWetFilter.connect(this.space.input);
    this.subBus = gain();
    this.cleanVolume = gain();
    this.cleanVolume.gain.value = this.trackLevel('bgm');
    this.cleanDuck = gain();
    this.subFilter = lowpass();
    this.subBus.connect(this.cleanVolume);
    this.cleanVolume.connect(this.cleanDuck);
    this.cleanDuck.connect(this.subFilter);
    this.subFilter.connect(this.musicOutput!);
    this.snareWetBus = gain();
    this.glassWetBus = gain();
    this.wetVolume = gain();
    this.wetVolume.gain.value = this.trackLevel('bgm');
    this.wetDuck = gain();
    this.wetFilter = lowpass();
    this.snareWetBus.connect(this.wetVolume);
    this.glassWetBus.connect(this.wetVolume);
    this.wetVolume.connect(this.wetDuck);
    this.wetDuck.connect(this.wetFilter);
    this.wetFilter.connect(this.musicSpace.input);
    const pulse = c.createOscillator();
    this.nodes++;
    pulse.frequency.value = 52;
    this.heartbeat = gain();
    this.heartbeat.gain.value = 0;
    pulse.connect(this.heartbeat);
    this.heartbeat.connect(sfx);
    pulse.start();
  }
  triggerKickSidechain(time: number) {
    if (!this.ctx || !Number.isFinite(time)) return;
    const t = Math.max(this.ctx.currentTime, time);
    this.pump(this.bassBus, t);
    this.pump(this.subBus, t);
    this.kickEnd = t + .125;
  }
  private pump(node: GainNode | null, t: number) {
    const p = node?.gain;
    if (!p) return;
    this.hold(p, t);
    if (t >= this.kickEnd) p.setValueAtTime(1, t);
    p.linearRampToValueAtTime(dbGain(KICK_DB), t + .015);
    p.exponentialRampToValueAtTime(1, t + .125);
  }
  private hold(p: AudioParam, t: number) {
    if (typeof p.cancelAndHoldAtTime === 'function') p.cancelAndHoldAtTime(t);
    else {
      p.cancelScheduledValues(t);
      p.setValueAtTime(p.value, t);
    }
  }
  triggerImpactDuck(intensity = 1, time = this.ctx?.currentTime ?? 0, preserveStronger = false) {
    if (!this.ctx || !Number.isFinite(time) || !Number.isFinite(intensity)) return;
    const t = Math.max(time, this.ctx.currentTime), strength = clamp(intensity);
    if (preserveStronger && t < this.impactEnd && strength <= this.impactStrength) return;
    this.impactStrength = strength;
    const floor = dbGain(IMPACT_DB * strength);
    this.impact(this.duckGain, t, floor);
    this.impact(this.cleanDuck, t, floor);
    this.impact(this.wetDuck, t, floor);
    this.impactEnd = t + .533;
  }
  private impact(node: GainNode | null, t: number, floor: number) {
    if (!node) return;
    const p = node.gain;
    this.hold(p, t);
    if (t >= this.impactEnd) p.setValueAtTime(1, t);
    p.linearRampToValueAtTime(floor, t + .003);
    p.setValueAtTime(floor, t + .183);
    p.exponentialRampToValueAtTime(1, t + .533);
  }
  setUnderwater(on: boolean) {
    if (on === this.underwater || !this.ctx) return;
    this.underwater = on;
    const t = this.ctx.currentTime;
    for (const f of [this.musicFilter, this.subFilter, this.ambientFilter, this.wetFilter, this.sfxWetFilter]) {
      if (!f) continue;
      this.hold(f.frequency, t);
      const dry = f === this.musicFilter || f === this.wetFilter || f === this.subFilter ? this.hz : 18000;
      f.frequency.exponentialRampToValueAtTime(on ? 420 : Math.min(dry, this.ctx.sampleRate * .49), t + .12);
      f.Q.setTargetAtTime(on ? 1.4 : .707, t, .025);
    }
  }
  setSpace(id: SpaceId) { this.space?.setSpace(id); this.musicSpace?.setSpace(id); }
  /** Mute only the music after its returns, never the independent world/reverb and heartbeat buses. */
  scheduleMusicBreath(start: number, end: number) {
    if (!this.ctx || !this.musicOutput || !Number.isFinite(start+end) || end<=start) return;
    const t = Math.max(this.ctx.currentTime,start), resume = Math.max(t+.005,end);
    const g = this.musicOutput.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(1,t);
    g.linearRampToValueAtTime(0,t+.003); g.setValueAtTime(0,resume);
    g.linearRampToValueAtTime(1,resume+.002);
    const w = this.musicReturn?.gain;
    // Do not abruptly unmask the pre-break convolution tail underneath the incoming crash.
    if (w) {
      w.cancelScheduledValues(t); w.setValueAtTime(1,t); w.linearRampToValueAtTime(0,t+.003);
      w.setValueAtTime(0,resume); w.linearRampToValueAtTime(1,resume+.25);
    }
  }
  setTension(on: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, p = this.heartbeat?.gain;
    if (this.tension !== on) {
      this.tension = on;
      this.smooth(this.tensionFilter?.frequency, on ? 280 : 15);
      if (!on && p) {
        this.hold(p, t);
        p.setTargetAtTime(0, t, .012);
      }
      this.pulseAt = t;
    }
    if (!on || !p || t < this.pulseAt) return;
    for (let i = 0; i < 2; i++) {
      const beat = t + i * .16;
      p.setValueAtTime(.0001, beat);
      p.linearRampToValueAtTime(i ? .16 : .23, beat + .012);
      p.exponentialRampToValueAtTime(.0001, beat + .12);
    }
    this.pulseAt = t + .86;
  }
  triggerExplosionDuck(strength = 1) {
    this.triggerImpactDuck(strength);
  }
}
export const audioMixer = new AudioMixer();
