const test = require('node:test');
const assert = require('node:assert/strict');
const { speaker, nextDrama, DRAMA_HOLD_MS } = require('../.test-build/gameplay/bosses/BossDramaScript');
const { sfxBuffer } = require('../.test-build/audio/SfxMaterials');

test('C2 | monotone single-shot 100/60/25% beats even after checkpoint and recovery', () => {
  assert.equal(DRAMA_HOLD_MS, 120);
  const lines = new Set();
  for (const [physical, variant] of [[true], [false],
    [true, 'faraday_superconducting'], [false, 'crucible_fission_corona']]) {
    const id = speaker(physical, variant);
    let memory = {};
    for (const [index, hp] of [100,60,25].entries()) {
      if (hp < 100) assert.equal(nextDrama(memory, id, hp + .01, 100), undefined);
      const en = nextDrama({ ...memory }, id, hp, 100, false, true);
      const event = nextDrama(memory, id, hp, 100);
      assert.match(en.line, /[a-z]/);
      assert.match(event.line, /[\u4e00-\u9fff]/);
      assert.equal(event.beat, index);
      assert.equal(event.cue, physical ? 'coilChord' : 'coreChord');
      lines.add(event.line);
      memory = JSON.parse(JSON.stringify(memory));
      assert.equal(nextDrama(memory, id, hp, 100), undefined);
      assert.equal(nextDrama(memory, id, 100, 100), undefined);
    }
    assert.equal(nextDrama(memory, id, 0, 100), undefined);
    if (id === 'crucible') {
      assert.match(nextDrama(memory, id, 100, 100, true).line, /法则重构/);
      assert.equal(nextDrama(memory, id, 99, 100, true), undefined);
    }
  }
  assert.equal(lines.size, 12);
});

test('C2 | procedural cues produce distinct finite low metal and coil PCM', () => {
  const ctx = { sampleRate: 24000, createBuffer: (_, n) => {
    const bytes = new Float32Array(n);
    return { getChannelData: () => bytes };
  } };
  const voices = ['coreChord', 'coilChord'].map(id => sfxBuffer(ctx, id, 600).getChannelData(0));
  for (const v of voices) {
    assert.ok(v.every(x => Number.isFinite(x) && Math.abs(x) <= 1));
    assert.ok(v.some(x => Math.abs(x) > .15));
  }
  assert.notDeepEqual(voices[0].slice(0, 64), voices[1].slice(0, 64));
});
