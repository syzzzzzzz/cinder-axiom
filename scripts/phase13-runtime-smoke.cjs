// Smoke gate for the same TS reference and local trial that run in the production Worker.
const {readFileSync} = require('node:fs');
const assert = require('node:assert/strict');
const {runThermalTrial} = require('../.test-build/perf/ThermalTrial');
const modules = {};
for (const variant of ['scalar','simd']) {
  modules['wasm-'+variant] = readFileSync('crates/thermal/target/thermal-'+variant+'.wasm');
}
const result = runThermalTrial(modules);
console.log(JSON.stringify(result));
assert.equal(result.rows.length,3);
for(const r of result.rows) {
  assert.ok(r.exact && r.p50>0 && r.p95>=r.p50);
  if(r.mode!=='ts') assert.ok(r.nativeCalls>0);
}
