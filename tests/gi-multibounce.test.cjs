const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const hasEgl = process.platform === 'linux' && spawnSync('python3', ['-c',
  "import ctypes,numpy,PIL;ctypes.CDLL('libEGL.so.1');ctypes.CDLL('libGLESv2.so.2')",
]).status === 0;

test('production RC shaders color a hidden L-corner, converge and leave a sealed 1px wall black', {
  skip: hasEgl ? false : 'Linux EGL + GLES3 + Python numpy/Pillow required for actual framebuffer readback',
}, () => {
  const result = spawnSync('python3', [path.join(__dirname, '../scripts/verify-gi.py'), '--frames', '1000'], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
    encoding: 'utf8', timeout: 150000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const v = JSON.parse(result.stdout.trim());
  assert.equal(v.frames, 1000);
  assert.equal(v.rho, 0.42);
  assert.ok(v.cornerGain[1] > 2.5 * v.cornerGain[0]);
  assert.ok(v.lastFrameMaxAbsDelta < 0.001);
  assert.equal(v.sealed1pxMaxBehind, 0);
});
