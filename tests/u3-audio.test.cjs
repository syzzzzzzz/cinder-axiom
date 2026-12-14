// Fake the clock and the WebAudio device, not the scheduler, signal envelopes or admission decisions.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {AudioMixer} = require('../.test-build/audio/AudioMixer');
const {SoundEngine} = require('../.test-build/audio/SoundEngine');
const {SfxEmitter} = require('../.test-build/audio/SfxEmitter');
const {MusicEngine} = require('../.test-build/audio/MusicEngine');
const {sfxBuffer} = require('../.test-build/audio/SfxMaterials');

function clock() {
  const started = [], ends = new Map(), targets = [], ramps = [];
  const c = {sampleRate: 12000, currentTime: 0, state: 'running', destination: {}, startRendering() {}};
  const param = () => ({
    value: 0,
    setTargetAtTime(v, time, tau) { targets.push({v, time, tau}); this.value = v; },
    setValueAtTime(v) { this.value = v; },
    linearRampToValueAtTime(v, time) { ramps.push({param:this, v, time}); },
    exponentialRampToValueAtTime() {}, cancelAndHoldAtTime() {},
  });
  for (const type of ['Gain','BiquadFilter','StereoPanner','Oscillator','BufferSource','WaveShaper',
    'DynamicsCompressor','Convolver','Delay']) {
    c['create' + type] = () => ({
      type, context: c, outputs: [], gain: param(), Q: param(), delayTime: param(), detune: param(),
      playbackRate: param(), pan: param(), frequency: param(), threshold: param(), ratio: param(),
      knee: param(), attack: param(), release: param(),
      connect(dst) { this.outputs.push(dst); }, disconnect() {},
      start(t = c.currentTime) { started.push({type, t, node: this, loop: this.loop}); },
      stop(t = c.currentTime) { ends.set(this,t); },
    });
  }
  c.createBuffer = (n, length) => {
    const planes = Array.from({ length: n }, () => new Float32Array(length));
    return {length, duration: length / c.sampleRate, getChannelData: i => planes[i]};
  };
  const advance = t => {
    c.currentTime = t;
    for (const [src,end] of ends) if (t >= end) { ends.delete(src); src.onended?.(); }
  };
  return { c, started, targets, ramps, advance };
}

test('U3: ten seconds of idle + low-threat exploration contain melodies, never a ticking drum clock', () => {
  const results = {};
  for (const cueId of ['title_astral','sanctum','lab_alembic','mines','frozen_crystal','corrosive_spores']) {
    for (const intensity of [.1, .42]) {
      const { c, started, advance } = clock(), music = new MusicEngine();
      music.setScene({ cueId, intensity });
      music.attach(c, c.destination);
      const percussive = [], synth = music.synth;
      for (const name of ['drum', 'marimba', 'harp', 'glass', 'crash']) {
        const play = synth[name].bind(synth);
        synth[name] = (...args) => { percussive.push(name); play(...args); };
      }
      for (let i = 0; i < 400; i++) {
        advance(i / 40);
        music.scheduleUntil(Math.min(10, c.currentTime + .12));
      }
      assert.ok(started.length > 8, cueId + ' must still play music');
      assert.equal(started.filter(s => s.type === 'BufferSource').length, 0, cueId + ': noise clicks');
      assert.deepEqual(percussive, [], cueId);
      results[cueId + '-' + intensity] = started.length;
      if (cueId === 'mines') {
        music.setScene({intensity: .91});
        advance(10);
        music.scheduleUntil(12);
        assert.ok(percussive.includes('drum'), 'combat drums must not be globally muted');
      }
      music.resetScene();
    }
  }
  console.log('U3 10 s/cue, percussive onsets 0, pitched sources:', JSON.stringify(results));
});

test('U3: 600 contact frames use two sustained beds, no recurrent fire, steam or spark clicks', async () => {
  const { c, started, advance, targets } = clock(), sound = new SoundEngine();
  sound.mixer = new AudioMixer();
  sound.mixer.attach(c);
  await sound.unlock();
  sound.setListener(100, 50, 480, true);
  const frame = {burningCount: 70, sparkCount: 20, acidDissolveCount: 3, vaporizeCount: 10,
    iceMeltCount: 1, woodBreakCount: 6, explosionCount: 0, explosionRadius: 0};
  for (let i = 0; i < 600; i++) {
    advance(i / 60);
    sound.update(frame);
    sound.structureCue('collapse', 400, 80, 1);
    sound.structureCue('stress', 400, 80, 1);
  }
  const buffers = started.filter(s => s.type === 'BufferSource');
  assert.equal(buffers.length, 2);
  assert.ok(buffers.every(b => b.loop));
  assert.deepEqual(buffers.map(b => b.node.outputs[0].type), ['bandpass', 'lowpass']);
  assert.ok(targets.some(a => a.v > 0 && a.tau >= .10));
  assert.equal(sound.renderedEvents, 0);
  assert.equal(sound.structureCue('stress', 145, 70, 1), true, 'close structural hazard still plays');
  console.log('U3 600 frames / 10 s: beds=2 one-shots=0, close structural positive control=1');
  sound.music.resetScene();
});

test('U3: critical health gives one soft double pulse, not a permanent 0.86s metronome', () => {
  const { c, advance, ramps } = clock(), mixer = new AudioMixer();
  mixer.attach(c);
  const heartbeat = () => ramps.filter(e => e.param === mixer.heartbeat.gain).map(e => e.time);
  for (let i = 0; i < 100; i++) { advance(i / 10); mixer.setTension(false); }
  assert.deepEqual(heartbeat(), []);
  for (let i = 0; i < 100; i++) { advance(10 + i / 10); mixer.setTension(true); }
  assert.deepEqual(heartbeat(), [10.012, 10.172]);
  advance(20); mixer.setTension(false);
  advance(21); mixer.setTension(true);
  assert.deepEqual(heartbeat(), [10.012, 10.172, 21.012, 21.172]);
});

test('U3: fluttering wind does not audibly restart and pause cuts the loop', async () => {
  const { c, started, advance } = clock(), sound = new SoundEngine();
  sound.mixer = new AudioMixer();
  sound.mixer.attach(c);
  await sound.unlock();
  sound.setListener(100, 50, 480, true);
  const wind = () => started.filter(s => s.loop && s.node.buffer?.duration === .9);
  for (let i = 0; i < 100; i++) { advance(i / 10); sound.setWind(100,50,i % 2 ? .027 : .023); }
  assert.equal(wind().length, 0, 'small fluctuations should not start a loop');
  advance(10); sound.setWind(100,50,.10);
  for (let i = 1; i <= 100; i++) { advance(10 + i / 10); sound.setWind(100,50,i % 2 ? 0 : .08); }
  assert.equal(wind().length, 1, 'short dips should not repeatedly retrigger');
  advance(20.1); sound.setWind(100,50,0);
  advance(20.4); sound.setWind(100,50,0);
  assert.equal(wind()[0].node.loop, true);
  advance(20.5); sound.setWind(100,50,0);
  assert.equal(wind()[0].node.loop, false);
  advance(22); sound.setWind(100,50,.12);
  assert.equal(wind().length, 2);
  advance(23); sound.setWind(100,50,.12,false);
  assert.equal(wind()[1].node.loop, false);
  advance(24); sound.setWind(100,50,.12);
  assert.equal(wind().length, 3);
  sound.mixer.setTrackMuted('sfx',true);
  advance(25); sound.setWind(100,50,.12);
  assert.equal(wind()[2].node.loop, false);
  sound.music.resetScene();
});

test('U3: one onset per noisy contact stream, bounded voices, restart only after quiet', () => {
  for (const id of ['spark','pixel','acidBurst','splash','pop','wood','cryo','thermite','stress','collapse']) {
    const { c, started, advance } = clock(), e = new SfxEmitter();
    for (let i = 0; i < 600; i++) {
      advance(i / 60);
      if (i % 4 === 0) e.play(c, c.destination, id);
      for (const v of e.voices) if (c.currentTime >= v.src.buffer.duration) v.src.onended?.();
    }
    assert.equal(started.length, 1, id);
    advance(11);
    assert.ok(e.play(c, c.destination, id), id + ' resumes after silence');
    if (id === 'spark') {
      advance(12);
      assert.equal(e.play(c, c.destination, id), false, 'stale onended callback cannot open second spark');
      assert.ok(started[0].node.outputs[0].frequency.value <= 1600);
    }
  }
  for (const id of ['wind','valve']) {
    const {c} = clock(), a = sfxBuffer(c,id,600).getChannelData(0);
    const rms = i => Math.sqrt(a.slice(i, i+360).reduce((e,v) => e + v*v, 0) / 360);
    assert.ok(rms(0) > .5*rms(1200) && rms(a.length-360) > .5*rms(1200), id + ' must not gate at seam');
  }
});

test('U3: three independent tracks survive reload, UI is dry, muted SFX cannot swallow UI confirmations', async t => {
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'localStorage'), store = new Map();
  const key = 'mininoita.audio.v1';
  store.set(key, JSON.stringify({bgmVolume: .28, sfxVolume: .62, masterVolume: .84, muted:false}));
  Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: {
    getItem: k => store.get(k), setItem: (k,v) => store.set(k,v),
  }});
  t.after(() => {
    if (prev) Object.defineProperty(globalThis,'localStorage',prev);
    else delete globalThis.localStorage;
  });
  const old = new AudioMixer();
  assert.deepEqual([old.bgmVolume, old.sfxVolume, old.uiVolume], [.28,.62,.55]);
  old.setUiVolume(.16); old.setBgmVolume(.4); old.setSfxVolume(.75);
  old.setTrackMuted('sfx', true);
  const { c, advance } = clock(), sound = new SoundEngine(), m = sound.mixer = new AudioMixer();
  m.attach(c); await sound.unlock();
  assert.deepEqual([m.musicBus,m.sfxBus,m.sfxWetBus,m.uiBus,m.masterBus].map(b=>b.gain.value), [.4,0,0,.16,.84]);
  assert.deepEqual(m.uiBus.outputs, [m.masterBus]);
  assert.equal(sound.sensoryVoice('pixel',0,0,1), false);
  sound.discoveryPluck();
  const [v] = [...sound.emitter.voices];
  assert.equal(v.space.dry.outputs[0], m.uiBus);
  assert.deepEqual(v.space.wet.outputs, []);
  advance(1); sound.discoveryPluck();
  assert.equal(sound.renderedEvents, 1, 'no second discovery within ten seconds');
  m.setTrackMuted('ui',true); m.setTrackMuted('bgm',true); m.setTrackMuted('sfx',false);
  assert.equal(sound.sensoryVoice('rigClick',0,0,1), false);
  assert.ok(sound.sensoryVoice('wand',0,0,1));
  assert.deepEqual([m.musicBus,m.sfxBus,m.sfxWetBus,m.uiBus].map(b=>b.gain.value), [0,.75,.75,0]);
  const reload = new AudioMixer();
  assert.deepEqual(['bgm','sfx','ui'].map(k=>reload.trackLevel(k)), [0,.75,0]);
  reload.setTrackMuted('bgm',false); reload.setTrackMuted('ui',false);
  assert.deepEqual(['bgm','sfx','ui'].map(k=>reload.trackLevel(k)), [.4,.75,.16]);
  sound.music.resetScene();
});
