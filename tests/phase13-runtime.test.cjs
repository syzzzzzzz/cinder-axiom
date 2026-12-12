const test = require('node:test');
const assert = require('node:assert/strict');
const { chooseThermalMode, runThermalTrial } = require('../.test-build/perf/ThermalTrial');

test('unsupported or invalid production modules never alter the TS default', () => {
  assert.equal(runThermalTrial({}).mode,'ts');
  assert.equal(runThermalTrial({'wasm-simd':new Uint8Array([0])}).mode,'ts');
});

test('production selector requires byte parity, native work, >5% full-step win and no P95 regression', () => {
  const ts = { mode:'ts', p50:2, p95:4, exact:true, nativeCalls:0 };
  const scalar = { ...ts, mode:'wasm-scalar', p50:1.8, nativeCalls:72 };
  const simd = { ...scalar, mode:'wasm-simd', p50:1.68 };
  for (const bad of [{nativeCalls:0},{exact:false},{p95:4.01},{p50:1.9},{p50:NaN},{p50:0}]) {
    assert.equal(chooseThermalMode([ts,{...simd,...bad}]),'ts');
  }
  assert.equal(chooseThermalMode([ts,scalar]),'wasm-scalar');
  assert.equal(chooseThermalMode([ts,scalar,simd]),'wasm-simd');
});
