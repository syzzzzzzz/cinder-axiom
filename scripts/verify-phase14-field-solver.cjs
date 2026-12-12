const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { CoarsePoisson } = require('../.test-build/physics/CoarsePoisson');

const wasmPath = join(__dirname, '../crates/field-solver/target/wasm32-unknown-unknown/release/field_solver.wasm');
const wasm = new WebAssembly.Module(readFileSync(wasmPath));
const ts = new CoarsePoisson(7, 9, null), native = new CoarsePoisson(7, 9, wasm);
assert.equal(native.backend, 'wasm');
let seed = 8923, comparisons = 0;
const rand = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
for (let sample = 0; sample < 64; sample++) {
  for (let i = 0; i < ts.potential.length; i++) {
    ts.status[i] = Math.floor(rand() * 3);
    ts.potential[i] = rand() * 18 - 9;
    ts.kx[i] = rand() * 3;
    ts.ky[i] = rand() * 3;
    ts.rhs[i] = rand() - .5;
  }
  for (const prop of ['status', 'potential', 'kx', 'ky', 'rhs']) native[prop].set(ts[prop]);
  const sweeps = sample % 23 + 1, omega = 1 + (sample % 4) * .1;
  assert.equal(native.solve(sweeps, omega), ts.solve(sweeps, omega));
  assert.deepEqual(native.potential, ts.potential);
  comparisons += ts.potential.length + 1;
}
console.log(JSON.stringify({ builds: ['ts', 'wasm'], cases: 64, bitExactComparisons: comparisons }));
