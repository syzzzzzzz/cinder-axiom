// Transient instrument graphs are owned by one envelope and disconnected after their last tail.
export interface InstrumentRouting {
  bassBus?: AudioNode;
  subBus?: AudioNode;
  padBus?: AudioNode;
  leadBus?: AudioNode;
  drumBus?: AudioNode;
  glassBus?: AudioNode;
  snareWetBus?: AudioNode;
  glassWetBus?: AudioNode;
  scheduleMusicBreath?: (start: number,end: number) => void;
  setMusicCutoff?: (hz: number) => void;
  triggerKick?: (time: number) => void;
}

const metals = [205, 304, 370, 522, 540, 800];
const curve = (asymmetry: number) => Float32Array.from({ length: 1025 }, (_, i) => {
  const x = (i - 512) / 512;
  return Math.tanh(x * (x >= 0 ? 2 : 2 + asymmetry)) * 0.85;
});
const soft = curve(0), overdrive = curve(1.5);
const floor = 0.0001;
const unit = (n: number) => Math.max(0, Math.min(1, n));
class Voice {
  nodes: AudioNode[] = [];
  sources: AudioScheduledSourceNode[] = [];
  priority = 1;
  constructor(readonly c: BaseAudioContext) {}
  wire(...path: AudioNode[]) {
    for (let i = 1; i < path.length; i++) path[i - 1].connect(path[i]);
  }
  own<T extends AudioNode>(node: T) {
    this.nodes.push(node);
    return node;
  }
  osc(type: OscillatorType, hz: number) {
    const osc = this.own(this.c.createOscillator());
    osc.type = type;
    osc.frequency.value = hz;
    this.sources.push(osc);
    return osc;
  }
  noise(buffer: AudioBuffer) {
    const n = this.own(this.c.createBufferSource());
    n.buffer = buffer;
    n.loop = true;
    this.sources.push(n);
    return n;
  }
  filter(type: BiquadFilterType, hz: number, q = 0.7) {
    const f = this.own(this.c.createBiquadFilter());
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    return f;
  }
  gain(level: number) {
    const g = this.own(this.c.createGain());
    g.gain.value = level;
    return g;
  }
  env(t: number, attack: number, end: number, level: number) {
    const g = this.gain(floor);
    g.gain.setValueAtTime(floor, t);
    g.gain.linearRampToValueAtTime(Math.max(floor, level), t + attack);
    g.gain.exponentialRampToValueAtTime(floor, t + Math.max(end, attack + 0.001));
    return g;
  }
}

export class SynthInstruments {
  private voices = new Set<Voice>();
  private noiseBuffer?: AudioBuffer;
  private returns?: { left: DelayNode; right: DelayNode; nodes: AudioNode[]; delay: number };
  private n = 0;
  private disposed = false;
  constructor(
    private c: BaseAudioContext,
    private bus: AudioNode,
    private allowNodes?: (n: number) => boolean,
    private routing: InstrumentRouting = {},
  ) { this.white(); }
  get activeAudioNodes() {
    return this.n;
  }
  private white() {
    if (!this.noiseBuffer) {
      const b = this.c.createBuffer(1, this.c.sampleRate * 2, this.c.sampleRate);
      const a = b.getChannelData(0);
      let seed = 6043;
      for (let i = 0; i < a.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        a[i] = seed / 2147483648 - 1;
      }
      this.noiseBuffer = b;
    }
    return this.noiseBuffer;
  }
  private play(t: number, duration: number, budget: number, fn: (v: Voice) => void, rank = 1) {
    if (this.disposed) return;
    while (this.voices.size >= 32 || this.n + budget > 112 || this.allowNodes?.(budget) === false) {
      let oldest: Voice | undefined;
      for (const candidate of this.voices) {
        if (candidate.priority < rank && (!oldest || candidate.priority < oldest.priority)) oldest = candidate;
      }
      if (!oldest) return;
      for (const source of oldest.sources) source.stop();
      this.drop(oldest);
    }
    const v = new Voice(this.c);
    v.priority = rank;
    fn(v);
    this.voices.add(v);
    this.n += v.nodes.length;
    let pending = v.sources.length;
    for (const s of v.sources) {
      s.onended = () => {
        if (--pending === 0) this.drop(v);
      };
      s.start(t);
      s.stop(t + duration);
    }
  }
  private drop(v: Voice) {
    if (!this.voices.delete(v)) return;
    for (const s of v.sources) s.onended = null;
    for (const n of v.nodes) n.disconnect();
    this.n -= v.nodes.length;
  }
  reset() {
    if (this.returns) {
      for (const node of this.returns.nodes) node.disconnect();
      this.n -= this.returns.nodes.length;
      this.returns = undefined;
    }
    for (const v of this.voices) {
      for (const s of v.sources) {
        s.onended = null;
        try { s.stop(); } catch { /* The envelope may have just ended. */ }
      }
      this.drop(v);
    }
  }
  dispose() {
    this.reset();
    this.disposed = true;
    this.noiseBuffer = undefined;
  }
  private shape(v: Voice, asymmetric = false) {
    if (!this.c.createWaveShaper) return v.gain(1);
    const s = v.own(this.c.createWaveShaper());
    s.curve = asymmetric ? overdrive : soft;
    return s;
  }
  drum(id: string, time: number, velocity: number) {
    const key = id.toLowerCase().replace(/[-_]/g, ''), t = time, a = unit(velocity);
    const out = this.routing.drumBus ?? this.bus;
    if (!a) return;
    if (key === 'kick') {
      this.play(t, 0.144, 6, v => {
        const body = v.osc('sine', 175), shaper = this.shape(v);
        body.frequency.setValueAtTime(175, t);
        body.frequency.exponentialRampToValueAtTime(46, t + 0.034);
        v.wire(body, v.env(t, 0.002, 0.142, a * 0.57), shaper, out);
        v.wire(v.noise(this.white()), v.filter('highpass', 2500), v.env(t, 0.001, 0.008, a * 0.17), shaper);
        this.routing.triggerKick?.(t);
      }, 5);
    } else if (key === 'snare' || key === 'rim') {
      const rim = key === 'rim', ghost = a < 0.35, end = ghost || rim ? 0.045 : 0.135;
      this.play(t, end + 0.003, 11, v => {
        const drum = v.osc('triangle', 210), master = v.gain(a * (rim ? 0.19 : 0.36));
        drum.frequency.setValueAtTime(210, t);
        drum.frequency.exponentialRampToValueAtTime(155, t + 0.035);
        v.wire(drum, v.env(t, 0.001, end * 0.8, 0.72), master, out);
        const snap = v.env(t, 0.001, end, rim ? 0.34 : 1);
        v.wire(v.noise(this.white()), v.filter('bandpass', ghost ? 1400 : 2400, 0.9), snap, master);
        const fm = v.osc('sine', 850), index = v.env(t, 0.001, 0.024, 760);
        v.wire(v.osc('sine', 850 * 1.73), index);
        index.connect(fm.frequency);
        v.wire(fm, v.env(t, 0.001, 0.028, 0.26), master);
        if (!ghost && !rim && this.routing.snareWetBus) v.wire(master, v.gain(0.22), this.routing.snareWetBus);
      });
    } else if (key.endsWith('tom') || key.startsWith('tom')) {
      const high = /hi/.test(key), low = /lo/.test(key);
      const start = high ? 165 : low ? 95 : 125, end = high ? 95 : low ? 52 : 70;
      this.play(t, 0.192, 4, v => {
        const main = v.osc('sine', start), overtone = v.osc('triangle', start);
        for (const p of [main.frequency, overtone.frequency]) {
          p.setValueAtTime(start, t);
          p.exponentialRampToValueAtTime(end, t + 0.065);
        }
        const env = v.env(t, 0.002, 0.19, a * 0.37);
        v.wire(main, env, out);
        v.wire(overtone, v.gain(0.16), env);
      });
    } else if (key === 'anvil') {
      this.play(t, 0.18, 5, v => {
        const carrier = v.osc('sine', 580), mod = v.osc('sine', 580 * 2.76);
        const index = v.env(t, 0.001, 0.16, 2400);
        v.wire(mod, index);
        index.connect(carrier.frequency);
        v.wire(carrier, v.filter('bandpass', 1600, 7), v.env(t, 0.001, 0.178, a * 0.46), out);
      });
    } else if (key === 'heartbeat' || key === 'heart' || key === 'pulse') {
      this.play(t, 0.16, 2, v => v.wire(v.osc('sine', 45), v.env(t, 0.011, 0.155, a * 0.23), out));
    } else if (key.includes('hat')) {
      this.cymbal(t, a, /(^o|open)/.test(key) ? 0.21 : 0.028);
    }
  }
  private cymbal(t: number, a: number, end: number, rank = 1) {
    this.play(t, end + 0.003, 8, v => {
      const hp = v.filter('highpass', 7200);
      for (const hz of metals) v.osc('square', hz).connect(hp);
      v.wire(hp, v.env(t, 0.001, end, a * 0.12), this.routing.drumBus ?? this.bus);
    }, rank);
  }
  bass(hz: number, t: number, velocity: number, duration: number, intensity: number, fromHz?: number) {
    const a = unit(velocity), end = Math.max(0.10, duration + 0.04);
    if (!a) return;
    this.play(t, end, 7, v => {
      const sub = v.osc('sine', hz / 2), f1 = v.filter('lowpass', 1150, 1.15), f2 = v.filter('lowpass', 1800);
      const g = v.env(t, 0.005, end - 0.002, a * 0.15);
      for (const cents of [-5, 5]) {
        const osc = v.osc(cents < 0 ? 'triangle' : 'sawtooth', hz);
        osc.detune.value = cents;
        this.glide(osc, hz, fromHz, t);
        osc.connect(f1);
      }
      this.glide(sub, hz / 2, fromHz ? fromHz / 2 : undefined, t);
      const lift = unit(intensity) * 700 + Math.max(0, a - 0.85) * 1400;
      for (const filter of [f1, f2]) {
        filter.frequency.setValueAtTime(900 + lift, t);
        filter.frequency.exponentialRampToValueAtTime(210 + lift * 0.42, t + 0.095);
      }
      v.wire(f1, f2, g, this.routing.bassBus ?? this.bus);
      v.wire(sub, v.env(t, 0.007, end - 0.002, a * 0.24), this.routing.subBus ?? this.bus);
    }, 4);
  }
  private glide(osc: OscillatorNode, hz: number, fromHz: number | undefined, t: number) {
    if (fromHz && fromHz > 0) {
      osc.frequency.setValueAtTime(fromHz, t);
      osc.frequency.exponentialRampToValueAtTime(hz, t + 0.035);
    }
  }
  private echoes(t: number, bpm: number) {
    // Shared stereo ping-pong tail, not a separate infinite feedback loop for every lead note.
    const delay = Math.min(1.95, 0.75 * 60 / Math.max(40, bpm));
    if (!this.returns) {
      if (this.n + 7 > 112 || this.allowNodes?.(7) === false) return;
      const v = new Voice(this.c), left = v.own(this.c.createDelay(2)), right = v.own(this.c.createDelay(2));
      const panL = v.own(this.c.createStereoPanner()), panR = v.own(this.c.createStereoPanner());
      panL.pan.value = -0.67;
      panR.pan.value = 0.67;
      const send = v.gain(0.22), out = this.routing.leadBus ?? this.bus;
      v.wire(left, panL, send, out);
      v.wire(right, panR, send);
      v.wire(left, v.gain(0.28), right);
      v.wire(right, v.gain(0.28), left);
      left.delayTime.value = right.delayTime.value = delay;
      this.returns = { left, right, nodes: v.nodes, delay };
      this.n += v.nodes.length;
    }
    if (delay !== this.returns.delay) {
      this.returns.delay = delay;
      this.returns.left.delayTime.setTargetAtTime(delay, t, 0.05);
      this.returns.right.delayTime.setTargetAtTime(delay, t, 0.05);
    }
    return this.returns.left;
  }
  lead(hz: number, t: number, velocity: number, duration: number, bpm: number, fromHz?: number) {
    const a = unit(velocity), end = Math.max(0.05, duration + 0.035);
    if (!a) return;
    const echo = this.echoes(t, bpm);
    this.play(t, end, duration >= 0.23 ? 9 : 7, v => {
      const lo = v.osc('triangle', hz), hi = v.osc('sine', hz * 2), mod = v.osc('sine', hz * 2);
      this.glide(lo, hz, fromHz, t);
      this.glide(hi, hz * 2, fromHz ? fromHz * 2 : undefined, t);
      this.glide(mod, hz * 2, fromHz ? fromHz * 2 : undefined, t);
      const depth = v.gain(hz * 0.12);
      mod.connect(depth);
      depth.connect(lo.frequency);
      if (duration >= 0.23) {
        const amount = v.gain(0);
        amount.gain.setValueAtTime(0, t + 0.075);
        amount.gain.linearRampToValueAtTime(14, t + 0.19);
        v.wire(v.osc('sine', 5.8), amount);
        amount.connect(hi.detune);
        amount.connect(lo.detune);
      }
      const saturate = this.shape(v), filter = v.filter('lowpass', 3200);
      const amp = v.env(t, 0.009, end - 0.002, a * 0.20);
      hi.connect(saturate);
      v.wire(lo, saturate, filter, amp, this.routing.leadBus ?? this.bus);
      if (echo) amp.connect(echo);
    }, 4);
  }
  pad(hz: number, t: number, velocity: number, duration: number) {
    const end = Math.max(0.21, duration + 0.18), a = unit(velocity);
    if (!a) return;
    this.play(t, end, 10, v => {
      const out = this.routing.padBus ?? this.bus;
      for (let side = -1; side <= 1; side += 2) {
        const osc = v.osc(side < 0 ? 'sawtooth' : 'triangle', hz);
        osc.detune.value = side * 7;
        const f = v.filter('lowpass', 680, 0.6);
        f.frequency.setTargetAtTime(1280, t, 0.21);
        const amp = v.gain(floor);
        amp.gain.setValueAtTime(floor,t);
        amp.gain.linearRampToValueAtTime(a * 0.14,t + 0.13);
        amp.gain.linearRampToValueAtTime(a * 0.083,t + end * 0.77);
        amp.gain.exponentialRampToValueAtTime(floor,t + end);
        const pan = v.own(this.c.createStereoPanner());
        pan.pan.value = side * 0.54;
        v.wire(osc, f, amp, pan, out);
      }
    }, 0);
  }
  /** Keep the written melody and timbre family without the pick / hammer transient at low threat. */
  veil(color: 'glass' | 'harp' | 'marimba', hz: number, t: number, velocity: number, duration: number) {
    const end = Math.min(1.12, .4 + duration), level = unit(velocity);
    const overtone = color === 'glass' ? 2.006 : color === 'harp' ? 1.501 : 3.99;
    this.play(t, end, 6, v => {
      const filter = v.filter('lowpass', color === 'glass' ? 1670 : 1220);
      const out = this.routing.glassBus ?? this.bus;
      v.wire(v.osc('sine', hz), v.env(t, .058, end, level * .23), filter);
      v.wire(v.osc('sine', hz * overtone), v.env(t, .092, end, level * .054), filter);
      filter.connect(out);
      if (this.routing.glassWetBus) v.wire(filter, v.gain(.27), this.routing.glassWetBus);
    });
  }
  harp(hz: number, t: number, velocity: number, duration: number) {
    const end = Math.min(0.78, 0.18 + duration), level = unit(velocity);
    this.play(t, end, 5, v => {
      const out = this.routing.glassBus ?? this.bus;
      v.wire(v.osc('triangle', hz),v.env(t,0.007,end,level * 0.28),out);
      v.wire(v.osc('sine', hz * 2.005),v.env(t,0.003,0.12,level * 0.095),out);
    });
  }
  marimba(hz:number,t:number,velocity:number,duration:number){
    const end=Math.min(0.66,duration+0.19),a=unit(velocity),out=this.routing.glassBus??this.bus;
    this.play(t,end,6,v=>{
      v.wire(v.osc('sine',hz),v.env(t,0.003,end,a*0.34),out);
      v.wire(v.osc('sine',hz*3.99),v.env(t,0.002,0.072,a*0.13),out);
      v.wire(v.osc('sine',hz*9.94),v.env(t,0.001,0.019,a*0.06),out);
    },2);
  }
  spiccato(hz: number, t: number, velocity: number, duration: number) {
    const end = Math.max(0.07, Math.min(0.18, duration));
    this.play(t, end, 4, v => {
      const f = v.filter('lowpass', 2300, 0.7);
      f.frequency.setValueAtTime(2300, t);
      f.frequency.exponentialRampToValueAtTime(730, t + end);
      v.osc('triangle', hz * 1.003).connect(f);
      v.wire(v.osc('sawtooth', hz), f, v.env(t, 0.018, end, unit(velocity)*0.20), this.routing.padBus ?? this.bus);
    });
  }
  brass(hz: number, t: number, velocity: number, duration: number) {
    const end = duration + 0.09;
    this.play(t, end, 5, v => {
      const f = v.filter('lowpass', 450, 1.3);
      f.frequency.setValueAtTime(450,t);
      f.frequency.exponentialRampToValueAtTime(1850,t+0.065);
      f.frequency.setTargetAtTime(880,t+0.09,0.12);
      v.osc('sawtooth', hz*1.002).connect(f);
      v.wire(v.osc('triangle',hz/2),f,v.env(t,0.042,end,unit(velocity)*0.29),this.routing.padBus ?? this.bus);
    }, 2);
  }
  timpani(hz: number, t: number, velocity: number, duration: number) {
    const end = Math.min(duration,0.60), out=this.routing.drumBus ?? this.bus;
    this.play(t, end, 6, v => {
      for(let j=0;j<3;j++){
        const f=hz*(j===0?1:j===1?1.51:2.03), o=v.osc('sine',f);
        o.frequency.setValueAtTime(f*1.18,t);
        o.frequency.exponentialRampToValueAtTime(f,t+0.044);
        v.wire(o,v.env(t,0.004,end/(1+j*0.34),unit(velocity)*0.34/(1+j)),out);
      }
    }, 3);
  }
  glass(hz: number, t: number, velocity: number, duration: number) {
    const a = unit(velocity), release = Math.max(0.26, duration);
    if (!a) return;
    this.play(t, release + 0.003, 5, v => {
      const carrier = v.osc('sine', hz), mod = v.osc('sine', hz * 3.5), index = v.gain(hz * 3.5 * 0.58);
      index.gain.setValueAtTime(hz * 3.5 * 0.58, t);
      index.gain.exponentialRampToValueAtTime(hz * 3.5 * 0.1, t + 0.26);
      mod.connect(index);
      index.connect(carrier.frequency);
      const amp = v.gain(floor);
      amp.gain.setValueAtTime(floor, t);
      amp.gain.linearRampToValueAtTime(Math.max(floor, a * 0.24), t + 0.004);
      amp.gain.exponentialRampToValueAtTime(Math.max(floor, a * 0.012), t + 0.26);
      amp.gain.exponentialRampToValueAtTime(floor, t + release + 0.002);
      v.wire(carrier, amp, this.routing.glassBus ?? this.bus);
      if (this.routing.glassWetBus) v.wire(amp, v.gain(0.35), this.routing.glassWetBus);
    });
  }
  riser(t: number, duration: number) {
    const end = Math.max(0.06, duration);
    this.play(t, end, 3, v => {
      const f = v.filter('highpass', 400);
      f.frequency.setValueAtTime(400, t);
      f.frequency.exponentialRampToValueAtTime(8000, t + end);
      v.wire(v.noise(this.white()), f, v.env(t, end - 0.018, end, 0.32), this.routing.drumBus ?? this.bus);
    });
  }
  crash(t: number, velocity: number) {
    if (velocity > 0) this.cymbal(t, unit(velocity) * 1.15, 1.2, 4);
  }
}
