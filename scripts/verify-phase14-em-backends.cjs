const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { GridWorld } = require('../.test-build/core/GridWorld');
const { ElectricField } = require('../.test-build/physics/ElectricField');
const { MagneticField } = require('../.test-build/physics/MagneticField');
const M = require('../.test-build/core/materials');

const wasm = new WebAssembly.Module(readFileSync(join(__dirname,
  '../crates/field-solver/target/wasm32-unknown-unknown/release/field_solver.wasm')));
const w = new GridWorld(56, 44);
for (let y = 16; y < 23; y++) for (let x = 20; x < 31; x++) w.set(x, y, M.METAL);
for (let x = 34; x <= 47; x++) w.set(x, 27, x === 34 ? M.VOLTAGE_SRC : x === 47 ? M.GROUND : M.SOLDER);
for (let y = 32; y < 36; y++) for (let x = 28; x < 32; x++) w.set(x, y, M.AC_COIL);
const eTS = new ElectricField(w, null), eWasm = new ElectricField(w, wasm);
const mTS = new MagneticField(w, null), mWasm = new MagneticField(w, wasm);
let thermal = 0;
for (let i = 0; i < 24; i++) {
  for (const e of [eTS, eWasm]) { e.setVoltage(34, 27, 6 + i * .125); e.step(); }
  assert.equal(eWasm.backend, 'wasm');
  assert.deepEqual(eWasm.snapshot(), eTS.snapshot());
  const moving = [{ x: 20 + i * .3, y: 11 + i * .25, vx: .3, vy: .25, mx: 0, my: 0, mz: .8 }];
  mTS.step(i, eTS, moving);
  mWasm.step(i, eWasm, moving);
  assert.equal(mWasm.backend, 'wasm');
  assert.deepEqual(mWasm.snapshot(), mTS.snapshot());
  assert.equal(mWasm.totalHeat, mTS.totalHeat);
  assert.equal(mWasm.eddyWork, mTS.eddyWork);
  thermal += mWasm.totalHeat;
}
assert.ok(thermal > 0);
console.log(JSON.stringify({ exactElectricTicks: 24, exactMagneticTicks: 24, backend: 'wasm', thermal }));
