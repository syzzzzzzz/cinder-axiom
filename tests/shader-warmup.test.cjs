const test = require('node:test');
const assert = require('node:assert/strict');
const { warmPrograms, takeWarmProgram, discardWarmPrograms } = require('../.test-build/render/ShaderWarmup');

test('KHR waits for every program across false, false, true polls before handing off exactly once', async t => {
  const frames = [];
  const previous = global.requestAnimationFrame;
  global.requestAnimationFrame = cb => frames.push(cb);
  t.after(() => {
    if (previous) global.requestAnimationFrame = previous;
    else delete global.requestAnimationFrame;
  });
  const linked = [], deleted = [];
  const g = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, LINK_STATUS: 3, isContextLost: () => false,
    getExtension(name) {
      assert.equal(name, 'KHR_parallel_shader_compile');
      return { COMPLETION_STATUS_KHR: 0x91b1 };
    },
    createShader: () => ({}), shaderSource() {}, compileShader() {}, deleteShader() {},
    createProgram: () => ({ polls: 0 }), attachShader() {}, linkProgram: p => linked.push(p),
    deleteProgram: p => deleted.push(p),
    getProgramParameter(p, name) {
      assert.equal(name, 0x91b1, 'no blocking LINK_STATUS before completion');
      assert.equal(linked.length, 13);
      return ++p.polls === 3;
    },
  };
  const sources = Array.from({ length: 13 }, (_, n) => 'pass-' + n);
  const ready = warmPrograms(g, 'vertex', sources, () => true);
  for (let i = 0; i < 15; i++) {
    assert.equal(frames.length, 1);
    assert.equal(takeWarmProgram(g, sources[12]), undefined);
    frames.shift()();
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  await ready;
  assert.equal(frames.length, 0);
  assert.ok(linked.every(p => p.polls === 3));
  assert.equal(takeWarmProgram({}, sources[12]), undefined);
  assert.equal(takeWarmProgram(g, sources[12]), linked[12]);
  assert.equal(takeWarmProgram(g, sources[12]), undefined);
  discardWarmPrograms(g);
  assert.deepEqual(deleted, linked.slice(0, 12));
});
